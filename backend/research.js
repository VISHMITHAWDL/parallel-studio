import { randomUUID } from 'node:crypto';
import { comparison } from './records.js';
import { archive, readProject, restore, decodeBackup } from './archive.js';

export function registerResearch({ app, sql, check, fail, latest, stageCheck }) {
  app.get('/api/:lang/compare/:id', async (r) => {
    check(r, 'adjudicator');
    const { lang, id } = r.params;
    if (!/^[1-9]\d{0,18}$/.test(id)) fail('Invalid attempt');
    return sql.begin('isolation level repeatable read read only', async (q) => {
      const [a] =
        await q`select a.calculated,a.xmin::text revision from studio.attempts a join studio.datasets d on d.id=a.dataset_id where a.id=${id} and d.language=${lang} and d.stage='agreement'`;
      if (!a?.calculated) fail('Complete both submissions first.', 409);
      const { rows, metrics } = await comparison(q, id);
      const page = Number(r.query.page || 1);
      if (!Number.isInteger(page) || page < 1) fail('Invalid page');
      return {
        metrics,
        revision: a.revision,
        total: rows.length,
        rows: rows.slice((page - 1) * 5, page * 5),
      };
    });
  });
  app.post('/api/:lang/threshold', async (r) => {
    check(r, 'admin');
    const l = r.params.lang,
      t = r.body.threshold;
    if (!Number.isFinite(t) || t < 0 || t > 1) fail('Enter a threshold between 0 and 1.');
    await sql.begin(async (q) => {
      await q`update studio.projects set ira_threshold=${t} where language=${l}`;
      const [d] =
        await q`select id from studio.datasets where language=${l} and stage='agreement' for update`;
      const a = d && (await latest(q, d.id));
      if (a?.decision === 'pending') await q`update studio.attempts set threshold=${t} where id=${a.id}`;
    });
    return { ok: true };
  });
  app.post('/api/:lang/delete-dataset', async (r) => {
    check(r, 'admin');
    const l = r.params.lang,
      { stage, id, batch, confirmation } = r.body;
    stageCheck(stage);
    if (batch != null && (stage !== 'evaluation' || !['A', 'B', 'C', 'D'].includes(batch)))
      fail('Invalid batch');
    if (confirmation !== 'DELETE ' + l + ' ' + stage + (batch ? ' ' + batch : ''))
      fail('Type the confirmation exactly.');
    return sql.begin(async (q) => {
      await q`select language from studio.projects where language=${l} for update`;
      const [d] = await q`select id from studio.datasets where stage=${stage} and language=${l} for update`;
      if (!d || d.id !== String(id)) fail('Dataset changed. Refresh and try again.', 409);
      if (batch) {
        const rows =
          await q`delete from studio.pairs where dataset_id=${d.id} and batch=${batch} returning id`;
        if (!rows.length) fail('Batch unavailable', 409);
        const [{ n }] = await q`select count(*)::int n from studio.pairs where dataset_id=${d.id}`;
        if (n) {
          await q`update studio.datasets set sample_count=${n} where id=${d.id}`;
          return { ok: true };
        }
      }
      await q`delete from studio.datasets where id=${d.id}`;
      return { ok: true };
    });
  });
  // A repeatable-read snapshot keeps the exported pages consistent during live annotation.
  app.post('/api/:lang/download', async (r) => {
    check(r, 'admin');
    const { kind } = r.body,
      lang = r.params.lang;
    if (!['backup', 'trial', 'agreement', 'evaluation', 'history', 'adjudication'].includes(kind))
      fail('Invalid export');
    const data = await sql.begin('isolation level repeatable read read only', (q) =>
      readProject(q, lang, kind),
    );
    if (!data.datasets.length) fail('Upload a dataset first');
    const content = archive(data, kind);
    const chunks = [];
    for (let i = 0; i < content.length; i += 900000) chunks.push(content.slice(i, i + 900000));
    if (chunks.length === 1) return { content };
    const uploadId = randomUUID();
    await sql.begin(async (q) => {
      await q`delete from studio.upload_chunks where created_at < now()-interval '1 day'`;
      const parts = chunks
        .slice(1)
        .map((content, i) => ({ upload_id: uploadId, language: lang, seq: -(i + 1), content }));
      for (let i = 0; i < parts.length; i += 4)
        await q`insert into studio.upload_chunks ${q(parts.slice(i, i + 4))}`;
    });
    return { content: chunks[0], uploadId, count: chunks.length };
  });
  app.get('/api/:lang/download/:id/:part', async (r) => {
    check(r, 'admin');
    const { lang, id, part } = r.params;
    if (!/^[a-f0-9-]{36}$/.test(id) || !/^\d{1,3}$/.test(part) || +part < 1) fail('Invalid part');
    const [row] =
      await sql`select content from studio.upload_chunks where language=${lang} and upload_id=${id} and seq=${-Number(part)}`;
    if (!row) fail('Export expired. Download again.', 410);
    return row;
  });
  app.post('/api/:lang/finish-transfer', async (r) => {
    check(r, 'admin');
    if (!/^[a-f0-9-]{36}$/.test(r.body.uploadId)) fail('Invalid transfer');
    await sql`delete from studio.upload_chunks where language=${r.params.lang} and upload_id=${r.body.uploadId}`;
    return { ok: true };
  });
  app.post('/api/:lang/restore', async (r) => {
    check(r, 'admin');
    const lang = r.params.lang,
      { uploadId, chunkCount, confirmation } = r.body;
    if (confirmation !== 'RESTORE ' + lang) fail('Type the confirmation exactly.');
    if (
      !/^[a-f0-9-]{36}$/.test(uploadId) ||
      !Number.isInteger(chunkCount) ||
      chunkCount < 1 ||
      chunkCount > 128
    )
      fail('Invalid upload');
    const chunks =
      await sql`select seq,content from studio.upload_chunks where language=${lang} and upload_id=${uploadId} order by seq`;
    if (chunks.length !== chunkCount || chunks.some((c, i) => c.seq !== i)) fail('Incomplete backup upload');
    const data = decodeBackup(chunks.map((c) => c.content).join(''), lang);
    await sql.begin(async (q) => {
      await q`set local lock_timeout='5s'`;
      await restore(q, data);
      await q`delete from studio.upload_chunks where language=${lang} and upload_id=${uploadId}`;
    });
    return { ok: true, count: data.pairs.length };
  });
}
