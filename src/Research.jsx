import React, { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { languages } from './domain.js';
import Icon from './ui/Icon.jsx';
const titles = {
  trial: 'Trial',
  agreement: 'IRA TASK',
  evaluation: 'Evaluation',
  adjudication: 'Adjudication',
  history: 'Edit history',
};
const pct = (x) => (x == null ? '—' : Number((100 * x).toFixed(1)) + '%');
const decimal = (x) => (x == null ? '—' : Number(x).toFixed(3));
function Live({ data }) {
  const rows = (data?.live || []).flatMap((x) =>
    ['one', 'two'].map((role, i) => ({
      stage: titles[x.stage],
      actor: 'Annotator 0' + (i + 1),
      count: x[role],
      total: x.total,
    })),
  );
  const batches = data?.progress || [];
  if (batches.length)
    rows.push({
      stage: 'Evaluation',
      actor: 'Evaluation team',
      count: batches.reduce((n, x) => n + x.finished + x.flagged, 0),
      total: batches.reduce((n, x) => n + x.total, 0),
    });
  return (
    <section className="panel research">
      <div className="split">
        <h2>
          <Icon name="ChartNoAxesColumn" />
          Live progress
        </h2>
        <small>Updates every 10 seconds</small>
      </div>
      {!rows.length ? (
        <p>No active datasets yet.</p>
      ) : (
        <>
          <p>Current submissions include discarded pairs and flags awaiting review.</p>
          {rows.map((r) => (
            <div className="live-row" key={r.stage + r.actor}>
              <strong>{r.stage}</strong>
              <span>{r.actor}</span>
              <progress aria-label={r.stage + ' ' + r.actor} value={r.count} max={r.total} />
              <span>
                {r.count} / {r.total} · {pct(r.count / r.total)}
              </span>
            </div>
          ))}
        </>
      )}
    </section>
  );
}
function Threshold({ current, save, busy }) {
  const [value, set] = useState(String(current));
  return (
    <section className="panel research">
      <h2>
        <Icon name="Scale" />
        IRA approval threshold
      </h2>
      <p>Applies to pending and future attempts in this language pair. Existing decisions stay in place.</p>
      <form
        className="threshold"
        onSubmit={(e) => {
          e.preventDefault();
          save(Number(value));
        }}
      >
        <label>
          Minimum Cohen’s κ
          <input
            type="number"
            min="0"
            max="1"
            step="0.01"
            required
            value={value}
            onChange={(e) => set(e.target.value)}
          />
        </label>
        <button disabled={busy || value === '' || Number(value) === current}>Save threshold</button>
      </form>
    </section>
  );
}
function fileSave(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export function Management({ lang, data, api, refresh }) {
  const [busy, setBusy] = useState(false),
    [message, msg] = useState(''),
    [error, fail] = useState(''),
    [file, pick] = useState(null);
  const [action, ask] = useState(null),
    [phrase, type] = useState('');
  const dialog = useRef(null),
    fileBox = useRef(null);
  const call = (path, body) => api(lang + '/' + path, body);
  const [chosen, choose] = useState('');
  const options = (data?.datasets || []).flatMap((d) => [
    {
      stage: d.stage,
      id: d.id,
      name: titles[d.stage] + (d.stage === 'evaluation' ? ' · all batches' : '') + ' (' + d.total + ' pairs)',
    },
    ...(d.stage === 'evaluation'
      ? data.progress.map((p) => ({
          stage: d.stage,
          id: d.id,
          batch: p.batch,
          name: 'Evaluation · Dataset ' + p.batch + ' (' + p.total + ' pairs)',
        }))
      : []),
  ]);
  const getKey = (x) => x.id + '-' + (x.batch || '');
  const target = options.find((x) => getKey(x) === chosen);
  async function run(fn) {
    if (busy) return;
    setBusy(true);
    fail('');
    msg('Working…');
    try {
      msg(await fn());
    } catch (e) {
      fail(e.message);
      msg('');
    } finally {
      setBusy(false);
    }
  }
  async function download(kind) {
    const path = kind === 'agreement' ? 'ira-task' : kind;
    msg('Preparing ' + (titles[kind] || 'backup') + '…');
    const { uploadId, count, content } = await call('download', { kind });
    const decode = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const bytes = [decode(content)];
    try {
      for (let i = 1; i < count; i++) {
        msg('Downloading part ' + (i + 1) + ' of ' + count + '…');
        bytes.push(decode((await call('download/' + uploadId + '/' + i)).content));
      }
    } finally {
      if (uploadId) await call('finish-transfer', { uploadId }).catch(() => {});
    }
    const zipped = new Blob(bytes, { type: 'application/gzip' });
    const backup = kind === 'backup';
    const blob = backup
      ? zipped
      : new Blob(
          [await new Response(zipped.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()],
          { type: 'application/json' },
        );
    const time = new Date().toISOString().slice(0, 19).replaceAll(':', '-');
    fileSave(blob, lang + '-' + path + '-' + time + '.json' + (backup ? '.gz' : ''));
    return backup ? 'Backup download started. Keep this file private.' : 'JSON download started.';
  }
  async function restore(confirmation) {
    if (!file || file.size > 96000000) throw Error('Select a backup of up to 96 MB.');
    const uploadId = crypto.randomUUID(),
      chunkCount = Math.ceil(file.size / 750000);
    try {
      for (let i = 0; i < chunkCount; i++) {
        msg('Uploading backup · ' + (i + 1) + ' / ' + chunkCount);
        const content = await new Promise((resolve, reject) => {
          const f = new FileReader();
          f.onload = () => resolve(f.result.split(',')[1]);
          f.onerror = () => reject(Error('Cannot read this backup.'));
          f.readAsDataURL(file.slice(i * 750000, (i + 1) * 750000));
        });
        await call('upload-chunk', { uploadId, index: i, content });
      }
      msg('Checking and restoring backup…');
      const result = await call('restore', { uploadId, chunkCount, confirmation });
      pick(null);
      fileBox.current.value = '';
      choose('');
      await refresh();
      return 'Restored ' + result.count + ' pairs for ' + languages[lang] + '.';
    } finally {
      await call('finish-transfer', { uploadId }).catch(() => {});
    }
  }
  function confirmAction(deleting) {
    const text = deleting
      ? 'DELETE ' + lang + ' ' + target.stage + (target.batch ? ' ' + target.batch : '')
      : 'RESTORE ' + lang;
    type('');
    ask({ deleting, text, target });
    dialog.current.showModal();
  }
  const status = (
    <>
      {message && (
        <p role="status" className="research-message">
          {message}
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </>
  );
  return (
    <>
      <Live data={data} />
      {data && (
        <Threshold
          key={lang + data.threshold}
          current={data.threshold}
          busy={busy}
          save={(threshold) =>
            run(async () => {
              await call('threshold', { threshold });
              await refresh();
              return 'Threshold saved.';
            })
          }
        />
      )}
      <div className="research-status">{status}</div>
      <section className="panel research">
        <h2>
          <Icon name="Download" />
          Research exports
        </h2>
        <p>
          Trial, IRA TASK and Evaluation JSON files include only submitted work for {languages[lang]}. Trial
          and IRA TASK keep pairs submitted by either annotator, in their original order. Use Edit history for
          earlier versions or Download backup for the full datasets.
        </p>
        <div className="export-buttons">
          {Object.entries(titles).map(([k, title]) => (
            <button
              key={k}
              disabled={
                busy ||
                (!['history', 'adjudication'].includes(k) && !data?.datasets.some((d) => d.stage === k))
              }
              onClick={() => run(() => download(k))}
            >
              <Icon name="Download" size={16} />
              {title} JSON
            </button>
          ))}
        </div>
      </section>
      <section className="panel research">
        <h2>Backup and restore</h2>
        <p>
          Back up all stages, annotations, attempts, decisions, history and the threshold for{' '}
          <strong>{languages[lang]}</strong>. Use the compressed file to restore this language only.
        </p>
        <button
          className="primary"
          onClick={() => run(() => download('backup'))}
          disabled={busy || !data?.datasets.length}
        >
          <Icon name="Download" />
          Download backup
        </button>
        <div className="restore-row">
          <input
            type="file"
            aria-label="Choose backup"
            accept=".gz"
            disabled={busy}
            ref={fileBox}
            onChange={(e) => pick(e.target.files[0])}
          />
          <button disabled={busy || !file} onClick={() => confirmAction(false)}>
            Restore backup
          </button>
        </div>
      </section>
      <section className="panel research">
        <h2>Delete one dataset</h2>
        <p>
          Only the selected data and its submissions will be deleted. Download a backup first. Deleting IRA
          TASK locks Evaluation until a new approval.
        </p>
        <div className="restore-row">
          <select
            aria-label="Dataset to delete"
            disabled={busy}
            value={chosen}
            onChange={(e) => choose(e.target.value)}
          >
            <option value="">Choose a dataset</option>
            {options.map((x) => (
              <option value={getKey(x)} key={getKey(x)}>
                {x.name}
              </option>
            ))}
          </select>
          <button disabled={busy || !target} className="danger" onClick={() => confirmAction(true)}>
            Delete dataset
          </button>
        </div>
      </section>
      <dialog ref={dialog} className="confirm-research" aria-label="Confirm data change">
        {action && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (phrase !== action.text) return;
              dialog.current.close();
              run(async () => {
                if (!action.deleting) return restore(phrase);
                const { stage, id, batch } = action.target;
                await call('delete-dataset', { stage, id, batch, confirmation: phrase });
                choose('');
                await refresh();
                return 'Deleted ' + action.target.name + '.';
              });
            }}
          >
            <h2>
              {action.deleting
                ? 'Delete ' + action.target.name + '?'
                : 'Replace all stages for this language?'}
            </h2>
            <p>
              {languages[lang]} ·{' '}
              {action.deleting
                ? 'This permanently removes the selected data, annotations and history.'
                : 'This will replace current research data with ' + file?.name + '.'}
            </p>
            <label>
              Type <strong>{action.text}</strong> to confirm
              <input required autoComplete="off" value={phrase} onChange={(e) => type(e.target.value)} />
            </label>
            <div className="export-buttons">
              <button type="button" onClick={() => dialog.current.close()}>
                Cancel
              </button>
              <button disabled={busy || phrase !== action.text} className="destructive">
                {action.deleting ? 'Delete permanently' : 'Restore and replace'}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </>
  );
}

export function Comparison({ api, lang, attempt, highlight }) {
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: [lang, 'comparison', attempt.id, attempt.revision, page],
    queryFn: () => api(lang + '/compare/' + attempt.id + '?page=' + page),
  });
  if (q.error) return <p className="error">{q.error.message}</p>;
  if (!q.data) return <p>Loading comparisons…</p>;
  if (q.data.revision !== attempt.revision) return <p>Review changed. Refreshing…</p>;
  const { metrics: m, total, rows } = q.data;
  return (
    <div className="comparison">
      <div className="metric-cards">
        {[
          ['Exact categories', pct(m.exact)],
          ['Span F1', decimal(m.spanF1)],
          ['Score MAE', m.mae == null ? '—' : m.mae.toFixed(2)],
          ['Compared', m.compared + ' / ' + total],
        ].map(([k, v]) => (
          <div key={k}>
            <small>{k}</small>
            <strong>{v}</strong>
          </div>
        ))}
      </div>
      <p>
        {m.excluded} excluded because either annotator discarded the pair.{' '}
        {m.legacy > 0 && m.legacy + ' pairs include a legacy decision.'} A dash means the metric is undefined.
      </p>
      <button
        type="button"
        onClick={() =>
          fileSave(
            new Blob(
              [
                JSON.stringify(
                  {
                    language: lang,
                    attempt: attempt.id,
                    threshold: attempt.threshold,
                    decision: attempt.decision,
                    ...m,
                  },
                  null,
                  2,
                ),
              ],
              { type: 'application/json' },
            ),
            lang + '-ira-metrics-' + attempt.id + '.json',
          )
        }
      >
        <Icon name="Download" size={16} />
        IRA metrics JSON
      </button>
      <details>
        <summary>Agreement by category</summary>
        <p>
          Agreement counts both presence and absence. Span F1 measures matching characters on the same side
          and in the same category. MAE is the average absolute score gap in points.
        </p>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                {['Category', 'A1', 'A2', 'Both', 'Agree', 'κ'].map((x) => (
                  <th key={x}>{x}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {m.categories.map((t) => (
                <tr key={t.category}>
                  <td>{t.category}</td>
                  <td>{t.one}</td>
                  <td>{t.two}</td>
                  <td>{t.both}</td>
                  <td>{pct(t.rate)}</td>
                  <td>{decimal(t.kappa)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      <h3>Side-by-side comparison</h3>
      {rows.map((p) => (
        <section key={p.id} className="compare-pair">
          <strong>
            Pair {p.seq} · {p.external_id}
            {[p.one, p.two].some((r) => r?.status === 'discarded') ? ' · Excluded' : ''}
          </strong>
          <div className="compare-columns">
            {[p.one, p.two].map((r, i) => (
              <div key={i}>
                <div className="eyebrow">Annotator 0{i + 1}</div>
                {r ? (
                  <>
                    <small>
                      {
                        {
                          pass: 'Legacy discard',
                          annotated: 'Annotated',
                          no_error: 'No Error',
                          discarded: 'Discarded',
                        }[r.status]
                      }{' '}
                      · Score {r.confidence ?? '—'}
                    </small>
                    {['source', 'target'].map((side, j) => (
                      <p key={side} lang={lang.split('-')[j]}>
                        {highlight(p[side], r.errors, side)}
                      </p>
                    ))}
                    {r.errors.map((e, j) => (
                      <small key={j}>
                        {e.category} · {e.severity}
                        <br />
                      </small>
                    ))}
                  </>
                ) : (
                  <p>No submission</p>
                )}
              </div>
            ))}
          </div>
        </section>
      ))}
      <div className="task-actions">
        <button disabled={page === 1} onClick={() => setPage(page - 1)}>
          Previous pairs
        </button>
        Page {page} of {Math.ceil(total / 5)}
        <button disabled={page * 5 >= total} onClick={() => setPage(page + 1)}>
          Next pairs
        </button>
      </div>
    </div>
  );
}
