import test from 'node:test';
import assert from 'node:assert/strict';
import { comparePairs } from './src/metrics.js';
import { checkRecord } from './backend/records.js';
import { decodeBackup, archive } from './backend/archive.js';
const pair = { source: 'abc', target: 'බලන්න' };
const a = {
  status: 'annotated',
  confidence: 30,
  errors: [
    { category: 'Omission', severity: 'Major', spans: [{ side: 'source', start: 0, end: 2, text: 'ab' }] },
  ],
};
const clean = { status: 'no_error', confidence: 91, errors: [] };
const discarded = { status: 'discarded', confidence: null, errors: [] };
const compare = (one, two) => comparePairs([{ ...pair, one, two }]);
test('a score is mandatory except on discarded rows', () => {
  for (const bad of [null, undefined, '80', 0, 101, 5.5])
    assert.throws(() => checkRecord(pair, { ...clean, confidence: bad }));
  for (const confidence of [1, 100]) checkRecord(pair, { ...clean, confidence });
  checkRecord(pair, discarded);
  assert.throws(() => checkRecord(pair, { ...discarded, confidence: 50 }));
  assert.throws(() => checkRecord(pair, { ...clean, errors: a.errors }));
  assert.throws(() => checkRecord(pair, { ...clean, status: 'pass' }));
});
test('category match, span F1 and MAE measure different properties', () => {
  const b = structuredClone(a);
  b.confidence = 85;
  b.errors[0].spans = [{ side: 'source', start: 1, end: 3, text: 'bc' }];
  const m = compare(a, b);
  assert.equal(m.kappa, 1);
  assert.equal(m.spanF1, 0.5);
  assert.equal(m.exact, 1);
  assert.equal(m.mae, 55);
  assert.equal(m.categories.length, 14);
  assert.equal(m.categories.find((t) => t.category === 'Omission').both, 1);
});
test('category and sentence side must match for span credit', () => {
  const b = structuredClone(a);
  b.errors[0].category = 'Mistranslation';
  assert.equal(compare(a, b).spanF1, 0);
  assert.equal(compare(a, b).exact, 0);
  const c = structuredClone(b);
  c.errors[0].spans[0].side = 'target';
  assert.equal(compare(b, c).spanF1, 0);
});
test('discards drop paired observations and missing values stay undefined', () => {
  for (const [x, y] of [
    [discarded, clean],
    [a, discarded],
    [discarded, discarded],
  ]) {
    const m = compare(x, y);
    assert.equal(m.excluded, 1);
    assert.equal(m.compared, 0);
    assert.equal(m.kappa, null);
    assert.equal(m.mae, null);
    assert.equal(m.exact, null);
  }
  const m = compare(clean, clean);
  assert.equal(m.kappa, null);
  assert.equal(m.exact, 1);
  assert.equal(m.spanF1, null);
});
test('flag reason is scoped and optional', () => {
  assert.throws(() => checkRecord(pair, { ...clean, status: 'flagged' }));
  assert.equal(checkRecord(pair, { ...clean, status: 'flagged', flag_reason: '  verify  ' }, true), 'verify');
  assert.equal(checkRecord(pair, { ...clean, flag_reason: 'text' }, true), null);
  assert.throws(() =>
    checkRecord(pair, { ...clean, status: 'flagged', flag_reason: 'x'.repeat(1001) }, true),
  );
});
test('backup checks reject a different language, empty dataset or malformed archive', () => {
  const x = archive(
    {
      format: 'parallel-studio-9',
      project: { language: 'en-si', ira_threshold: 0.65 },
      datasets: [],
      pairs: [],
      annotations: [],
      attempts: [],
      history: [],
      samples: [],
    },
    'backup',
  );
  assert.throws(() => decodeBackup(x, 'ta-si'), /different language/);
  assert.throws(() => decodeBackup(x, 'en-si'), /empty/);
  assert.throws(() => decodeBackup(x.slice(0, 45), 'en-si'));
});

import { gunzipSync } from 'node:zlib';
function exported(stage, annotations, kind = stage) {
  const data = {
    project: { language: 'en-si' },
    datasets: [{ stage, id: 'd', sample_count: 3 }],
    pairs: ['1', '2', '3'].map((id, seq) => ({
      id,
      seq,
      dataset_id: 'd',
      source: 'sentence ' + id,
      target: 'translation ' + id,
    })),
    attempts: ['a', 'b'].map((id) => ({ id, dataset_id: 'd' })),
    samples: [
      { attempt_id: 'a', pair_id: '2', seq: 1 },
      { attempt_id: 'a', pair_id: '1', seq: 2 },
      { attempt_id: 'b', pair_id: '1', seq: 1 },
    ],
    annotations,
    history: [],
  };
  return JSON.parse(gunzipSync(Buffer.from(archive(data, kind), 'base64')));
}
for (const stage of ['trial', 'agreement']) {
  test(stage + ' omits empty attempts and unsent pairs, keeps independently submitted work', () => {
    assert.deepEqual(exported(stage, []).attempts, []);
    const one = { ...a, attempt_id: 'a', pair_id: '1', actor: 'one' };
    const two = { ...clean, attempt_id: 'a', pair_id: '1', actor: 'two' };
    for (const responses of [[one], [two], [one, two]]) {
      const doc = exported(stage, responses);
      assert(!('source_pool' in doc));
      assert.equal(doc.attempts.length, 1);
      assert.equal(doc.attempts[0].pairs.length, 1);
      const row = doc.attempts[0].pairs[0];
      assert.equal(row.position, 2);
      for (const response of responses)
        assert.equal(row[response.actor].translation_score, response.confidence);
      assert(!JSON.stringify(doc).includes('sentence 2'));
      assert(!JSON.stringify(doc).includes('sentence 3'));
    }
  });
}
test('Evaluation completion uses all uploaded pairs even when incomplete rows are omitted', () => {
  const records = [clean, discarded, a].map((r, i) => ({
    ...r,
    id: String(i + 11),
    attempt_id: null,
    pair_id: String(i + 1),
    actor: 'team',
  }));
  const partial = exported('evaluation', records.slice(0, 1));
  assert.equal(partial.pairs.length, 1);
  assert.equal(partial.finalized, false);
  assert.equal(partial.pairs[0].annotation_id, '11');
  assert(!JSON.stringify(partial).includes('sentence 2'));
  assert.deepEqual(exported('evaluation', []).pairs, []);
  const complete = exported('evaluation', records);
  assert.equal(complete.finalized, true);
  assert.deepEqual(complete.benchmark_pair_ids, ['1', '3']);
  assert.equal(
    exported('evaluation', [...records.slice(0, 2), { ...records[2], status: 'flagged' }]).finalized,
    false,
  );
  assert.equal(exported('evaluation', records.slice(0, 1), 'backup').data.pairs.length, 3);
});
