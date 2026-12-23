import { createHash } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import { checkRecord, comparison } from './records.js';
import { categories } from '../src/domain.js';
const digest = (data) => createHash('sha256').update(JSON.stringify(data)).digest('hex');
const capacity = 256 * 1024 * 1024;
const ensure = (condition, message = 'Invalid or incomplete backup') => {
  if (!condition) throw Object.assign(Error(message), { statusCode: 400 });
};
// Fetch only submitted sentences for task exports. Backups and audit exports
// continue to use their full, language-scoped snapshot.
async function readTask(q, language, stage) {
  const [dataset] = await q`select * from studio.datasets where language=${language} and stage=${stage}`;
  ensure(dataset, 'No dataset uploaded for this stage.');
  const id = dataset.id;
  const assessment = stage !== 'evaluation';
  const pairs = await q`select p.* from studio.pairs p where p.dataset_id=${id}
    and exists (select 1 from studio.annotations n where n.pair_id=p.id)`;
  const annotations = await q`select n.* from studio.annotations n join studio.pairs p on p.id=n.pair_id
    where p.dataset_id=${id} order by n.id`;
  const attempts = assessment
    ? await q`select id, dataset_id, decision, created_at, threshold
    from studio.attempts where dataset_id=${id} order by id`
    : [];
  const samples = assessment
    ? await q`select s.* from studio.samples s join studio.attempts a on a.id=s.attempt_id
    where a.dataset_id=${id} and exists (select 1 from studio.annotations n
      where n.attempt_id=s.attempt_id and n.pair_id=s.pair_id)
    order by s.attempt_id,s.seq`
    : [];
  return {
    created: new Date().toISOString(),
    project: { language },
    datasets: [dataset],
    pairs,
    attempts,
    samples,
    annotations,
    history: [],
  };
}

export async function readProject(q, language, kind) {
  if (['trial', 'agreement', 'evaluation'].includes(kind)) return readTask(q, language, kind);
  const [project] = await q`select * from studio.projects where language=${language}`;
  const datasets = await q`select * from studio.datasets where language=${language} order by id`;
  const pairs =
    await q`select p.* from studio.pairs p join studio.datasets d on d.id=p.dataset_id where d.language=${language} order by p.id`;
  const attempts =
    await q`select a.id,a.dataset_id,a.decision,a.calculated,a.created_at,a.threshold from studio.attempts a join studio.datasets d on d.id=a.dataset_id where d.language=${language} order by a.id`;
  const samples =
    await q`select s.* from studio.samples s join studio.attempts a on a.id=s.attempt_id join studio.datasets d on d.id=a.dataset_id where d.language=${language} order by s.attempt_id,s.seq`;
  const annotations =
    await q`select n.* from studio.annotations n join studio.pairs p on p.id=n.pair_id join studio.datasets d on d.id=p.dataset_id where d.language=${language} order by n.id`;
  const history =
    await q`select h.* from studio.history h join studio.pairs p on p.id=h.pair_id join studio.datasets d on d.id=p.dataset_id where d.language=${language} order by h.id`;
  return {
    format: 'parallel-studio-9',
    created: new Date().toISOString(),
    project,
    datasets,
    pairs,
    attempts,
    samples,
    annotations,
    history,
  };
}
export function archive(data, kind) {
  const body = kind === 'backup' ? { data, sha256: digest(data) } : report(data, kind);
  const bytes = Buffer.from(JSON.stringify(body, null, kind === 'backup' ? 0 : 2));
  ensure(bytes.length <= capacity, 'Archive exceeds 256 MiB');
  const content = gzipSync(bytes, { level: 4 }).toString('base64');
  ensure(content.length <= 128000000, 'Compressed archive exceeds the transfer limit');
  return content;
}
function report(data, kind) {
  const { project, datasets, pairs, attempts, samples, annotations, history } = data;
  const header = {
    version: 9,
    language: project.language,
    exported_at: data.created,
    kind,
    span_offsets: 'UTF-16 code units, start inclusive, end exclusive',
    status_key: {
      annotated: 'Errors recorded',
      no_error: 'No Error',
      discarded: 'Unusable, excluded',
      pass: 'Legacy Discard, no recorded errors',
      flagged: 'Pending adjudication',
    },
  };
  const byID = new Map(pairs.map((p) => [p.id, p]));
  const byStage = new Map(datasets.map((d) => [d.id, d.stage]));
  const records = new Map();
  for (const r of annotations) {
    const key = [r.attempt_id, r.pair_id].join('/');
    if (!records.has(key)) records.set(key, {});
    records.get(key)[r.actor] = { ...r, translation_score: r.confidence, excluded: r.status === 'discarded' };
  }
  const team = (id) => records.get('/' + id)?.team;
  const audit = history.map((h) => {
    const p = byID.get(h.pair_id);
    return {
      ...h,
      stage: byStage.get(p.dataset_id),
      external_id: p.external_id,
      source: p.source,
      target: p.target,
    };
  });
  if (kind === 'history') return { ...header, history: audit };
  if (kind === 'adjudication') {
    // Each subsequent edit records the state immediately after the preceding decision.
    const next = new Map(),
      resolutions = [];
    for (const h of [...audit].reverse()) {
      if (h.actor === 'adjudicator')
        resolutions.push({ ...h, resolution: next.get(h.pair_id) || team(h.pair_id) });
      next.set(h.pair_id, h.previous);
    }
    return {
      ...header,
      resolutions: resolutions.reverse(),
      pending: pairs
        .filter((p) => team(p.id)?.status === 'flagged')
        .map((p) => ({ ...p, annotation: team(p.id) })),
    };
  }
  const dataset = datasets.find((d) => d.stage === kind);
  ensure(dataset, 'No dataset uploaded for this stage.');
  if (kind === 'evaluation') {
    const rows = pairs
      .filter((p) => p.dataset_id === dataset.id && team(p.id))
      .sort((a, b) => a.seq - b.seq)
      .map((p) => ({ ...p, ...team(p.id), id: p.id, annotation_id: team(p.id).id }));
    return {
      ...header,
      dataset,
      pairs: rows,
      // The upload size remains the completion denominator even for a partial export.
      finalized:
        rows.length > 0 && rows.length === dataset.sample_count && rows.every((p) => p.status !== 'flagged'),
      benchmark_pair_ids: rows.filter((p) => ['annotated', 'no_error'].includes(p.status)).map((p) => p.id),
    };
  }
  const groups = new Map();
  for (const s of samples) {
    const p = byID.get(s.pair_id);
    const record = records.get([s.attempt_id, s.pair_id].join('/'));
    if (!record?.one && !record?.two) continue;
    if (!groups.has(s.attempt_id)) groups.set(s.attempt_id, []);
    groups.get(s.attempt_id).push({
      position: s.seq,
      pair_id: p.id,
      external_id: p.external_id,
      source: p.source,
      target: p.target,
      one: record?.one ?? null,
      two: record?.two ?? null,
    });
  }
  return {
    ...header,
    dataset,
    stage: kind,
    annotators: { one: 'ANNOTATOR 01', two: 'ANNOTATOR 02' },
    attempts: attempts
      .filter((a) => a.dataset_id === dataset.id && groups.has(a.id))
      .map(({ id, decision, created_at, threshold }) => ({
        id,
        decision,
        created_at,
        threshold: kind === 'agreement' ? threshold : undefined,
        pairs: groups.get(id),
      })),
  };
}
export function decodeBackup(content, lang) {
  let archive;
  try {
    archive = JSON.parse(
      gunzipSync(Buffer.from(content, 'base64'), { maxOutputLength: capacity }).toString('utf8'),
    );
  } catch {
    ensure(false, 'Choose an intact Parallel Studio .json.gz backup.');
  }
  const d = archive?.data;
  ensure(
    d?.format === 'parallel-studio-9' && digest(d) === archive.sha256,
    'Backup format or checksum is invalid.',
  );
  ensure(d.project?.language === lang, 'Backup belongs to a different language pair.');
  ensure(
    Number.isFinite(d.project.ira_threshold) && d.project.ira_threshold >= 0 && d.project.ira_threshold <= 1,
  );
  for (const k of ['datasets', 'attempts', 'pairs', 'samples', 'annotations', 'history'])
    ensure(Array.isArray(d[k]));
  ensure(d.datasets.length > 0 && d.datasets.length <= 3, 'Cannot restore an empty backup.');
  const index = (rows) => {
    let last = 0n;
    for (const r of rows) {
      ensure(/^[1-9]\d*$/.test(r.id) && BigInt(r.id) > last);
      last = BigInt(r.id);
    }
    return new Map(rows.map((r) => [r.id, r]));
  };
  const ds = index(d.datasets),
    ps = index(d.pairs),
    ats = index(d.attempts);
  index(d.annotations);
  index(d.history);
  const valid = new Set(),
    counts = new Map(),
    sizes = new Map();
  for (const p of d.pairs) {
    ensure(
      ds.has(p.dataset_id) &&
        typeof p.source === 'string' &&
        typeof p.target === 'string' &&
        p.source &&
        p.target,
    );
    if (ds.get(p.dataset_id).stage === 'evaluation')
      ensure(['A', 'B', 'C', 'D'].includes(p.batch) && categories.includes(p.category));
    counts.set(p.dataset_id, (counts.get(p.dataset_id) || 0) + 1);
  }
  for (const x of d.datasets) {
    ensure(
      x.language === lang &&
        ['trial', 'agreement', 'evaluation'].includes(x.stage) &&
        x.sample_count > 0 &&
        x.sample_count <= counts.get(x.id),
    );
    if (x.stage === 'evaluation') ensure(counts.get(x.id) === x.sample_count);
    else ensure(d.attempts.some((a) => a.dataset_id === x.id));
  }
  for (const s of d.samples) {
    ensure(ats.has(s.attempt_id) && ats.get(s.attempt_id).dataset_id === ps.get(s.pair_id)?.dataset_id);
    valid.add(s.attempt_id + '/' + s.pair_id);
    sizes.set(s.attempt_id, (sizes.get(s.attempt_id) || 0) + 1);
  }
  for (const a of d.attempts)
    ensure(
      ds.has(a.dataset_id) &&
        ds.get(a.dataset_id).stage !== 'evaluation' &&
        sizes.has(a.id) &&
        ['pending', 'approved', 'reset', 'rejected'].includes(a.decision),
    );
  for (const r of [...d.annotations, ...d.history]) {
    const pair = ps.get(r.pair_id);
    ensure(pair);
    const team = ds.get(pair.dataset_id).stage === 'evaluation';
    ensure(team ? r.attempt_id === null : valid.has(r.attempt_id + '/' + r.pair_id));
    const record = r.previous || r;
    ensure(team ? record.actor === 'team' : ['one', 'two'].includes(record.actor));
    try {
      checkRecord(pair, record, team, true);
    } catch {
      ensure(false, 'Backup contains an invalid annotation.');
    }
  }
  return d;
}
// Assign fresh identity values. No reused annotation ID can accept an edit from an old tab.
export async function restore(q, d) {
  const lang = d.project.language;
  await q`select * from studio.projects where language=${lang} for update`;
  await q`delete from studio.datasets where language=${lang}`;
  await q`update studio.projects set ira_threshold=${d.project.ira_threshold} where language=${lang}`;
  const maps = {};
  async function insert(table, fields, transform) {
    const map = (maps[table] = new Map());
    for (let i = 0; i < d[table].length; i += 500) {
      const rows = d[table].slice(i, i + 500);
      const values = rows.map((row) => {
        const obj = transform(row);
        return Object.fromEntries(fields.split(' ').map((k) => [k, obj[k]]));
      });
      const ids =
        await q`insert into studio.${q(table)} ${q(values)} returning ${table === 'samples' ? q`seq` : q`id`}`;
      rows.forEach((r, j) => {
        if (r.id != null) map.set(r.id, ids[j].id);
      });
    }
  }
  await insert('datasets', 'language stage sample_count', (r) => ({ ...r, language: lang }));
  const parent = (r) => ({ ...r, dataset_id: maps.datasets.get(r.dataset_id) });
  await insert('pairs', 'dataset_id seq external_id source target batch category', parent);
  await insert('attempts', 'dataset_id decision calculated created_at threshold', parent);
  const ref = (r) => ({
    ...r,
    pair_id: maps.pairs.get(r.pair_id),
    attempt_id: r.attempt_id == null ? null : maps.attempts.get(r.attempt_id),
  });
  await insert('samples', 'attempt_id pair_id seq', ref);
  await insert(
    'annotations',
    'attempt_id pair_id actor status confidence errors updated_at flag_reason',
    (r) => ({ ...ref(r), errors: q.json(r.errors) }),
  );
  await insert('history', 'pair_id attempt_id actor previous created_at', (r) => {
    const old = {
      ...r.previous,
      pair_id: maps.pairs.get(r.pair_id),
      attempt_id: r.attempt_id == null ? null : maps.attempts.get(r.attempt_id),
    };
    old.id = maps.annotations.get(String(old.id)) || old.id;
    return { ...ref(r), previous: q.json(old) };
  });
  // The administrator's backup contains the underlying annotations, not adjudicator-only scores.
  for (const a of d.attempts) {
    if (!a.calculated) {
      ensure(a.decision !== 'approved');
      continue;
    }
    const id = maps.attempts.get(a.id);
    const { rows, metrics } = await comparison(q, id);
    ensure(rows.length && rows.every((r) => r.one && r.two), 'Incomplete IRA attempt in backup.');
    if (a.decision === 'approved')
      ensure(metrics.kappa != null && metrics.kappa >= a.threshold, 'Invalid approval in backup.');
    await q`update studio.attempts set score=${metrics.kappa} where id=${id}`;
  }
}
