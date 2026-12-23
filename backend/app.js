import { isDeepStrictEqual } from 'node:util';
import Fastify from 'fastify';
import postgres from 'postgres';
import { createClient } from '@supabase/supabase-js';
import Papa from 'papaparse';
import JSZip from 'jszip';
import { categories, languages, categoryFromFilename, validateAnnotation } from '../src/domain.js';
import { checkRecord, comparison } from './records.js';
import { registerResearch } from './research.js';
const app = Fastify({ logger: true, bodyLimit: 25 * 1024 * 1024 });
const sql = postgres(process.env.DATABASE_URL, {
  max: process.env.VERCEL ? 2 : 8,
  prepare: false,
  idle_timeout: 20,
  connect_timeout: 10,
  ssl: 'require',
});
const auth = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, {
  auth: { persistSession: false },
});
const emails = {
  admin: process.env.ADMIN_EMAIL,
  adjudicator: process.env.ADJUDICATOR_EMAIL,
  one: process.env.ANNOTATOR1_EMAIL,
  two: process.env.ANNOTATOR2_EMAIL,
  team: process.env.EVALUATION_EMAIL,
};
const fail = (message, statusCode = 400) => {
  throw Object.assign(Error(message), { statusCode });
};
const check = (r, ...roles) => {
  if (!roles.includes(r.role)) fail('Access denied', 403);
};
const stageCheck = (s) => {
  if (!['trial', 'agreement', 'evaluation'].includes(s)) fail('Invalid stage');
};
app.addHook('preHandler', async (r, reply) => {
  reply.header('Cache-Control', 'no-store');
  const route = r.routeOptions.url;
  if (route === '/api/health' || route === '/api/auth-config') return;
  const token = r.headers.authorization?.replace(/^Bearer /, '');
  if (!token) fail('Sign in required', 401);
  const { data, error } = await auth.auth.getUser(token);
  if (error) fail('Session expired', 401);
  r.role = Object.keys(emails).find(
    (k) => emails[k] && emails[k].toLowerCase() === data.user.email?.toLowerCase(),
  );
  if (!r.role) fail('Account not assigned', 403);
  if (r.params.lang && !languages[r.params.lang]) fail('Invalid language');
});
app.get('/api/health', () => ({ ok: true, version: '9.0' }));
app.get('/api/session', (r) => ({ role: r.role }));
app.get('/api/auth-config', () => ({
  url: process.env.SUPABASE_URL,
  key: process.env.SUPABASE_ANON_KEY,
}));
app.post('/api/admin/clear-all', async (r) => {
  check(r, 'admin');
  if (r.body?.confirmation !== 'CLEAR ALL') fail('Type CLEAR ALL exactly to confirm.');

  await sql.begin(async (q) => {
    await q`set local lock_timeout = '5s'`;
    // Serialize with uploads. The projects table holds only the language options.
    await q`lock table studio.projects in exclusive mode`;
    // Keep IDs increasing so older tabs and local drafts cannot target new pairs.
    // RESTRICT makes an unexpected external dependency abort the whole reset.
    await q`truncate table studio.datasets, studio.pairs, studio.attempts,
            studio.samples, studio.annotations, studio.history
            continue identity restrict`;
    // Local installations may not have the Vercel upload extension.
    const [uploads] = await q`select to_regclass('studio.upload_chunks') is not null as installed`;
    if (uploads.installed) await q`truncate table studio.upload_chunks continue identity restrict`;
  });
  return { ok: true, cleared: 'all-languages' };
});
const latest = async (q, d) =>
  (await q`select * from studio.attempts where dataset_id=${d} order by id desc limit 1`)[0];
const dataset = async (q, l, s) =>
  (await q`select * from studio.datasets where language=${l} and stage=${s}`)[0];
async function restart(q, d) {
  await q`update studio.attempts set decision='reset' where dataset_id=${d.id} and decision in ('pending','approved','rejected')`;
  const [a] =
    await q`insert into studio.attempts(dataset_id,threshold) select ${d.id},ira_threshold from studio.projects where language=${d.language} returning id`;
  await q`insert into studio.samples(attempt_id,pair_id,seq) select ${a.id},id,row_number() over (order by random()) from (select id from studio.pairs where dataset_id=${d.id} order by random() limit ${d.sample_count}) x`;
  return a.id;
}
async function completion(q, a, actor) {
  if (!a) return false;
  const [x] =
    await q`select count(*)::int n,count(b.id)::int done from studio.samples s left join studio.annotations b on b.attempt_id=s.attempt_id and b.pair_id=s.pair_id and b.actor=${actor} where s.attempt_id=${a.id}`;
  return x.n > 0 && x.n === x.done;
}
async function gate(q, l, s, role) {
  const d = await dataset(q, l, s);
  if (s === 'evaluation') {
    const ad = await dataset(q, l, 'agreement');
    const a = ad && (await latest(q, ad.id));
    return {
      d,
      locked: a?.decision !== 'approved' ? 'Waiting for approval' : null,
    };
  }
  const a = d && (await latest(q, d.id));
  if (s === 'agreement') {
    const t = await dataset(q, l, 'trial');
    if (!t || !(await completion(q, await latest(q, t.id), role)))
      return { d, a, locked: 'Please complete the Trial.' };
    if (a?.decision === 'rejected') return { d, a, locked: 'Waiting for a new assessment' };
  }
  return { d, a };
}
app.get('/api/:lang/overview', async (r) => {
  const l = r.params.lang;
  const ds =
    await sql`select d.*, (select count(*)::int from studio.pairs p where p.dataset_id=d.id) total from studio.datasets d where language=${l}`;
  const progress =
    await sql`select p.batch,count(*)::int total,count(*) filter(where a.status='flagged')::int flagged,count(*) filter(where a.status='discarded')::int discarded,count(*) filter(where a.status in ('pass','annotated','no_error','discarded'))::int finished from studio.pairs p join studio.datasets d on d.id=p.dataset_id left join studio.annotations a on a.pair_id=p.id and a.actor='team' and a.attempt_id is null where d.language=${l} and d.stage='evaluation' group by p.batch order by p.batch`;
  if (r.role !== 'admin') return { datasets: ds, progress };
  const [project] = await sql`select ira_threshold from studio.projects where language=${l}`;
  const live = await sql`select d.stage, a.id, a.decision, d.sample_count as total,
      count(n.id) filter(where n.actor='one')::int as one,
      count(n.id) filter(where n.actor='two')::int as two
      from studio.datasets d join lateral (select * from studio.attempts where dataset_id=d.id order by id desc limit 1) a on true
      left join studio.annotations n on n.attempt_id=a.id
      where d.language=${l} group by d.id,a.id,a.decision order by d.stage desc`;
  return { datasets: ds, progress, live, threshold: project.ira_threshold };
});
app.post('/api/:lang/upload-chunk', async (r) => {
  check(r, 'admin');
  const { uploadId, index, content } = r.body;
  if (
    !/^[a-f0-9-]{36}$/.test(uploadId) ||
    !Number.isInteger(index) ||
    index < 0 ||
    index >= 128 ||
    typeof content !== 'string' ||
    content.length > 1000000 ||
    !/^[A-Za-z0-9+/=]+$/.test(content)
  )
    fail('Invalid chunk');
  await sql`delete from studio.upload_chunks where created_at < now()-interval '1 day'`;
  await sql`insert into studio.upload_chunks(language,upload_id,seq,content) values(${r.params.lang},${uploadId},${index},${content}) on conflict(language,upload_id,seq) do update set content=excluded.content`;
  return { ok: true };
});
app.post('/api/:lang/upload', async (r) => {
  check(r, 'admin');
  const l = r.params.lang,
    { stage, uploadId, chunkCount } = r.body;
  let { content } = r.body;
  stageCheck(stage);
  if (uploadId) {
    if (
      !/^[a-f0-9-]{36}$/.test(uploadId) ||
      !Number.isInteger(chunkCount) ||
      chunkCount < 1 ||
      chunkCount > 40
    )
      fail('Invalid upload');
    const chunks =
      await sql`select seq,content from studio.upload_chunks where language=${l} and upload_id=${uploadId} order by seq`;
    if (chunks.length !== chunkCount || chunks.some((c, i) => c.seq !== i)) fail('Incomplete upload');
    content = chunks.map((c) => c.content).join('');
  }
  if (typeof content !== 'string' || content.length > 40000000) fail('Invalid upload');
  const [sl, tl] = l.split('-');
  const rows = [],
    warnings = [];
  function parse(text, batch, category) {
    const p = Papa.parse(text, {
      header: true,
      skipEmptyLines: 'greedy',
      transformHeader: (s) => s.trim().replace(/^\uFEFF/, ''),
    });
    if (p.errors.length) fail('Invalid CSV: ' + p.errors[0].message);
    for (const x of p.data) {
      const source = x['source_' + sl] ?? x.source ?? x.source_sentence,
        target = x['target_' + tl] ?? x.target ?? x.target_sentence;
      if (!source || !target) fail('Missing sentence');
      rows.push({
        external_id: x.pair_id || String(rows.length + 1),
        source,
        target,
        batch,
        category,
      });
      if (rows.length > 100000) fail('Too many pairs');
    }
  }
  if (stage === 'evaluation') {
    const z = await JSZip.loadAsync(Buffer.from(content, 'base64'));
    for (const f of Object.values(z.files)) {
      if (f.dir || !f.name.toLowerCase().endsWith('.csv')) continue;
      const parts = f.name.split('/'),
        b = parts.at(-2),
        c = categoryFromFilename(parts.at(-1));
      if (!'ABCD'.split('').includes(b) || !c) {
        warnings.push(f.name);
        continue;
      }
      parse(await f.async('string'), b, c);
    }
    rows.sort(
      (a, b) =>
        a.batch.localeCompare(b.batch) || categories.indexOf(a.category) - categories.indexOf(b.category),
    );
  } else parse(Buffer.from(content, 'base64').toString('utf8'), null, null);
  if (!rows.length) fail('No valid pairs');
  await sql.begin(async (q) => {
    await q`select language from studio.projects where language=${l} for update`;
    if (await dataset(q, l, stage)) fail('Dataset already exists');
    const [d] =
      await q`insert into studio.datasets(language,stage,sample_count) values(${l},${stage},${Math.min(rows.length, stage === 'trial' ? 15 : stage === 'agreement' ? 50 : rows.length)}) returning *`;
    for (let i = 0; i < rows.length; i += 500) {
      const batch = rows.slice(i, i + 500).map((x, j) => ({ ...x, dataset_id: d.id, seq: i + j }));
      await q`insert into studio.pairs ${q(batch)}`;
    }
    if (stage !== 'evaluation') await restart(q, d);
  });
  if (uploadId) await sql`delete from studio.upload_chunks where language=${l} and upload_id=${uploadId}`;
  return { count: rows.length, warnings };
});
app.post('/api/:lang/configure', async (r) => {
  check(r, 'admin');
  const { stage, count, clear } = r.body;
  if (!['trial', 'agreement'].includes(stage)) fail('Invalid stage');
  await sql.begin(async (q) => {
    const d = await dataset(q, r.params.lang, stage);
    if (!d) fail('Upload first');
    await q`select id from studio.datasets where id=${d.id} for update`;
    const [{ n }] = await q`select count(*)::int n from studio.pairs where dataset_id=${d.id}`;
    const c = count ?? d.sample_count;
    if (!Number.isInteger(c) || c < 1 || c > n) fail('Invalid count');
    if (clear && stage === 'agreement') await q`delete from studio.attempts where dataset_id=${d.id}`;
    await q`update studio.datasets set sample_count=${c} where id=${d.id}`;
    await restart(q, { ...d, sample_count: c });
  });
  return { ok: true };
});
app.get('/api/:lang/:stage/work', async (r) => {
  const { lang: l, stage: s } = r.params;
  stageCheck(s);
  check(r, ...(s === 'evaluation' ? ['team'] : ['one', 'two']));
  const { d, a, locked } = await gate(sql, l, s, r.role);
  if (locked) return { locked };
  if (!d || (s !== 'evaluation' && !a)) return { locked: 'Dataset not uploaded' };
  const actor = r.role;
  const rows =
    s === 'evaluation'
      ? await sql`select p.* from studio.pairs p where p.dataset_id=${d.id} and not exists(select 1 from studio.annotations n where n.pair_id=p.id and n.actor='team' and n.attempt_id is null) order by p.seq limit 5`
      : await sql`select p.id,p.source,p.target,p.external_id,s.seq from studio.samples s join studio.pairs p on p.id=s.pair_id where s.attempt_id=${a.id} and not exists(select 1 from studio.annotations n where n.attempt_id=s.attempt_id and n.pair_id=p.id and n.actor=${actor}) order by s.seq limit 5`;
  const [{ n, previous }] =
    s === 'evaluation'
      ? await sql`select count(*)::int n, max(n.id) as previous from studio.annotations n join studio.pairs p on p.id=n.pair_id where p.dataset_id=${d.id} and n.actor='team' and n.attempt_id is null`
      : await sql`select count(*)::int n, max(id) as previous from studio.annotations where attempt_id=${a.id} and actor=${actor}`;
  return {
    pairs: rows,
    attempt: a?.id ?? null,
    previous,
    done: n,
    total: d.sample_count,
  };
});
// The annotation ID defines submission order. Editing a row keeps its place.
app.get('/api/:lang/:stage/completed', async (r) => {
  const { lang: l, stage: s } = r.params;
  stageCheck(s);
  check(r, ...(s === 'evaluation' ? ['team'] : ['one', 'two']));
  const { page = '1', edit, search = '', status = '', category = '' } = r.query;
  if (
    typeof search !== 'string' ||
    search.length > 180 ||
    (status && !['annotated', 'flagged', 'pass', 'discarded', 'no_error'].includes(status)) ||
    (category && !categories.includes(category))
  )
    fail('Invalid filters');
  if (!/^[1-9]\d{0,5}$/.test(page) || (edit !== undefined && !/^[1-9]\d{0,18}$/.test(edit)))
    fail('Invalid annotation or page');
  const { d, a, locked } = await gate(sql, l, s, r.role);
  if (locked) fail(locked, 409);
  if (!d || (s !== 'evaluation' && !a)) fail('Dataset not uploaded', 409);
  const aid = a?.id ?? null;
  const size = 10;
  const rows = await sql`
    select n.id as annotation_id, n.xmin::text as revision, n.status,
           n.errors, n.confidence,n.flag_reason,p.external_id, p.id, p.source, p.target, p.batch,
           coalesce(sample.seq, p.seq + 1) as position
    from studio.annotations n join studio.pairs p on p.id = n.pair_id
    left join studio.samples sample on sample.attempt_id=n.attempt_id and sample.pair_id=p.id
    where p.dataset_id=${d.id} and n.actor=${r.role}
      and n.attempt_id is not distinct from ${aid}::bigint
      ${!edit && search ? sql`and (strpos(lower(p.external_id),lower(${search}))>0 or p.id::text=${search} or coalesce(sample.seq,p.seq+1)::text=${search} or strpos(lower(p.source),lower(${search}))>0 or strpos(lower(p.target),lower(${search}))>0)` : sql``}
      ${!edit && status ? sql`and n.status=${status}` : sql``}
      ${!edit && category ? sql`and n.errors @> ${sql.json([{ category }])}::jsonb` : sql``}
      ${edit ? sql`and n.id <= ${edit}::bigint` : sql``}
    order by n.id desc limit ${edit ? 2 : size + 1} offset ${edit ? 0 : (Number(page) - 1) * size}`;
  if (edit) {
    if (String(rows[0]?.annotation_id) !== edit)
      fail('Annotation unavailable. Check the current attempt.', 404);
    return {
      pair: rows[0],
      previous: rows[1]?.annotation_id ?? null,
      attempt: aid,
      approved: s === 'agreement' && a.decision === 'approved',
    };
  }
  return { rows: rows.slice(0, size), more: rows.length > size };
});

async function updateAgreement(q, a) {
  if (!(await completion(q, a, 'one')) || !(await completion(q, a, 'two'))) return;
  const {
    metrics: { kappa: score },
  } = await comparison(q, a.id);
  await q`update studio.attempts set score=${score}, calculated=true, decision='pending',
  threshold=(select p.ira_threshold from studio.projects p join studio.datasets d on d.language=p.language where d.id=${a.dataset_id})
  where id=${a.id}`;
}

app.post('/api/:lang/:stage/save', (r) => writeAnnotation(r, false));
app.post('/api/:lang/:stage/edit', (r) => writeAnnotation(r, true));
async function writeAnnotation(r, editing) {
  const { lang: l, stage: s } = r.params;
  stageCheck(s);
  check(r, ...(s === 'evaluation' ? ['team'] : ['one', 'two']));
  const { id, attempt, record } = r.body;
  return sql.begin(async (q) => {
    const d0 = await dataset(q, l, s);
    if (!d0) fail('No dataset');
    await q`select id from studio.datasets where id=${d0.id} for update`;
    const { d, a, locked } = await gate(q, l, s, r.role);
    if (locked) fail(locked, 409);
    if (s !== 'evaluation' && (!a || String(a.id) !== String(attempt))) fail('Assessment reset', 409);
    const [p] = await q`select * from studio.pairs where id=${id} and dataset_id=${d.id}`;
    if (!p) fail('Unknown pair');
    if (a && !(await q`select 1 from studio.samples where attempt_id=${a.id} and pair_id=${id}`).length)
      fail('Not sampled');
    let reason;
    try {
      reason = checkRecord(p, record, s === 'evaluation');
    } catch (error) {
      fail(error.message);
    }
    const actor = r.role,
      aid = a?.id ?? null;
    const [old] = await q`
      select n.*, n.xmin::text as revision from studio.annotations n
      where pair_id=${id} and actor=${actor}
        and attempt_id is not distinct from ${aid}::bigint for update`;
    if (editing) {
      if (!old || String(old.id) !== String(r.body.annotationId))
        fail('Annotation unavailable. Open the completed list again.', 404);
      if (r.body.revision !== old.revision)
        fail('This annotation has changed. Reopen it to load the latest version.', 409);
      if (
        old.status === record.status &&
        old.confidence === record.confidence &&
        old.flag_reason === reason &&
        isDeepStrictEqual(old.errors, record.errors)
      )
        return { ok: true, unchanged: true };
      if (s === 'agreement' && a.decision === 'approved' && r.body.reopen !== true)
        fail('This IRA TASK was just approved. Reopen it to confirm a new review.', 409);
      await q`insert into studio.history(pair_id,attempt_id,actor,previous)
              values(${id},${aid},${actor},${q.json(old)})`;
      await q`update studio.annotations set status=${record.status}, errors=${q.json(record.errors)},
              confidence=${record.confidence},flag_reason=${reason}, updated_at=clock_timestamp() where id=${old.id}`;
      if (s === 'agreement') await updateAgreement(q, a);
      return { ok: true, reopened: s === 'agreement' && a.decision === 'approved' };
    }
    if (old) return { ok: true, duplicate: true, annotationId: old.id };
    if (s === 'evaluation') {
      const [first] =
        await q`select p.id from studio.pairs p where dataset_id=${d.id} and not exists(select 1 from studio.annotations n where n.pair_id=p.id and n.actor='team' and n.attempt_id is null) order by seq limit 1`;
      if (String(first?.id) !== String(id)) fail('Submit in sequence', 409);
    }
    const [created] =
      await q`insert into studio.annotations(attempt_id,pair_id,actor,status,confidence,errors,flag_reason) values(${aid},${id},${actor},${record.status},${record.confidence},${q.json(record.errors)},${reason}) returning id`;
    if (s === 'agreement') await updateAgreement(q, a);
    return { ok: true, annotationId: created.id };
  });
}
app.get('/api/:lang/review', async (r) => {
  check(r, 'adjudicator');
  const l = r.params.lang;
  const attempts =
    await sql`select a.*,a.xmin::text as revision,(select count(*)::int from studio.samples sm where sm.attempt_id=a.id) sample_count,(select count(*)::int from studio.annotations where attempt_id=a.id and actor='one') one,(select count(*)::int from studio.annotations where attempt_id=a.id and actor='two') two from studio.attempts a join studio.datasets d on d.id=a.dataset_id where d.language=${l} and d.stage='agreement' order by a.id desc`;
  const flagged =
    await sql`select p.*,a.errors,a.confidence,a.flag_reason,a.xmin::text as revision from studio.pairs p join studio.datasets d on d.id=p.dataset_id join studio.annotations a on a.pair_id=p.id where d.language=${l} and d.stage='evaluation' and a.actor='team' and a.status='flagged' order by p.seq limit 100`;
  return { attempts, flagged };
});
app.post('/api/:lang/decision', async (r) => {
  check(r, 'adjudicator');
  await sql.begin(async (q) => {
    const d = await dataset(q, r.params.lang, 'agreement');
    if (!d) fail('No agreement');
    await q`select id from studio.datasets where id=${d.id} for update`;
    const a = await latest(q, d.id);
    if (!a || a.decision !== 'pending' || !a.calculated || String(a.id) !== String(r.body.id))
      fail('Not ready');
    const [current] = await q`select xmin::text as revision from studio.attempts where id=${a.id}`;
    if (typeof r.body.approve !== 'boolean' || r.body.revision !== current.revision)
      fail('Review changed. Refresh and review again.', 409);
    if (r.body.approve && (a.score === null || a.score < a.threshold)) fail('Threshold not met');
    await q`update studio.attempts set decision=${r.body.approve ? 'approved' : 'rejected'} where id=${a.id}`;
  });
  return { ok: true };
});
app.post('/api/:lang/adjudicate', async (r) => {
  check(r, 'adjudicator');
  const { id, record } = r.body;
  await sql.begin(async (q) => {
    const [p] =
      await q`select p.* from studio.pairs p join studio.datasets d on d.id=p.dataset_id where p.id=${id} and d.language=${r.params.lang} and d.stage='evaluation'`;
    if (!p) fail('Unknown pair');
    const [a] =
      await q`select *, xmin::text as revision from studio.annotations where pair_id=${id} and actor='team' and status='flagged' for update`;
    if (!a) fail('Not flagged');
    if (r.body.revision !== a.revision) fail('This pair was edited. Reopen it before adjudicating.', 409);
    try {
      checkRecord(p, record, false);
    } catch (e) {
      fail(e.message);
    }
    await q`insert into studio.history(pair_id,actor,previous) values(${id},'adjudicator',${q.json(a)})`;
    await q`update studio.annotations set status=${record.status},errors=${q.json(record.errors)},confidence=${record.confidence},flag_reason=null,updated_at=now() where id=${a.id}`;
  });
  return { ok: true };
});
app.get('/api/:lang/export', async (r) => {
  check(r, 'admin');
  const { kind = 'pairs', after = '0' } = r.query;
  if (!['pairs', 'history'].includes(kind) || !/^\d+$/.test(after)) fail('Invalid export cursor');
  const rows =
    kind === 'pairs'
      ? await sql`select p.*,a.status,a.errors,a.confidence,a.flag_reason from studio.pairs p join studio.datasets d on d.id=p.dataset_id join studio.annotations a on a.pair_id=p.id and a.actor='team' and a.attempt_id is null where d.language=${r.params.lang} and d.stage='evaluation' and p.id>${after}::bigint order by p.id limit 100`
      : await sql`select h.* from studio.history h join studio.pairs p on p.id=h.pair_id join studio.datasets d on d.id=p.dataset_id where d.language=${r.params.lang} and h.id>${after}::bigint order by h.id limit 100`;
  return { rows, next: rows.length === 100 ? String(rows.at(-1).id) : null };
});
registerResearch({ app, sql, check, fail, dataset, latest, stageCheck });
export default app;
