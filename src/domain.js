export const languages = {
  'en-si': 'English → Sinhala',
  'en-ta': 'English → Tamil',
  'ta-si': 'Tamil → Sinhala',
};
export const categories = [
  'Addition',
  'Omission',
  'Mistranslation',
  'Do not translate',
  'Over-translation',
  'Under-translation',
  'Real world knowledge',
  'Wrong language',
  'Fluency errors',
  'Terminology errors',
  'Style errors',
  'Locale convention errors',
  'Source errors',
  'Untranslated',
];
export const colors = [
  '#fed7aa',
  '#ddd6fe',
  '#fecaca',
  '#fbcfe8',
  '#fde68a',
  '#d9f99d',
  '#a5f3fc',
  '#c7d2fe',
  '#bfdbfe',
  '#bbf7d0',
  '#e9d5ff',
  '#99f6e4',
  '#e2e8f0',
  '#fda4af',
];
export const severity = ['Minor', 'Major', 'Critical'];
export const defaultSeverityByCategory = Object.freeze({
  Addition: 'Major',
  Omission: 'Major',
  Mistranslation: 'Major',
  'Do not translate': 'Major',
  'Over-translation': 'Major',
  'Under-translation': 'Major',
  'Real world knowledge': 'Critical',
  'Wrong language': 'Critical',
  'Fluency errors': 'Minor',
  'Terminology errors': 'Major',
  'Style errors': 'Minor',
  'Locale convention errors': 'Minor',
  'Source errors': 'Minor',
  Untranslated: 'Critical',
});
export function defaultSeverity(category) {
  return defaultSeverityByCategory[category] ?? '';
}

export function kappa(ids, a, b) {
  let n = 0,
    agree = 0,
    pa = 0,
    pb = 0;
  for (const id of ids)
    for (const c of categories) {
      const x = Number((a[id]?.errors || []).some((e) => e.category === c)),
        y = Number((b[id]?.errors || []).some((e) => e.category === c));
      n++;
      agree += Number(x === y);
      pa += x;
      pb += y;
    }
  if (!n) return null;
  const pe = (pa * pb + (n - pa) * (n - pb)) / (n * n);
  return pe === 1 ? null : (agree / n - pe) / (1 - pe);
}
export function validateAnnotation(pair, record, allowFlag = false) {
  if (
    !['pass', 'no_error', 'discarded', 'annotated', ...(allowFlag ? ['flagged'] : [])].includes(
      record.status,
    ) ||
    !Array.isArray(record.errors)
  )
    throw Error('Invalid annotation status');
  if (['pass', 'no_error', 'discarded'].includes(record.status) && record.errors.length)
    throw Error('Remove errors before choosing this outcome');
  if (record.status === 'annotated' && !record.errors.length) throw Error('Add at least one error');
  const used = { source: [], target: [] };
  for (const e of record.errors) {
    if (
      !categories.includes(e.category) ||
      e.severity !== defaultSeverity(e.category) ||
      !Array.isArray(e.spans) ||
      !e.spans.length ||
      e.spans.length > 2
    )
      throw Error('Invalid error');
    const sides = new Set();
    for (const s of e.spans) {
      if (
        !['source', 'target'].includes(s.side) ||
        sides.has(s.side) ||
        !Number.isInteger(s.start) ||
        !Number.isInteger(s.end) ||
        s.start < 0 ||
        s.end <= s.start ||
        s.end > pair[s.side].length ||
        pair[s.side].slice(s.start, s.end) !== s.text
      )
        throw Error('Invalid span');
      if (used[s.side].some((t) => s.start < t.end && s.end > t.start)) throw Error('Overlapping spans');
      used[s.side].push(s);
      sides.add(s.side);
    }
    if (e.category === 'Omission' && (!sides.has('source') || sides.size !== 1))
      throw Error('Omission requires source only');
    if (e.category === 'Addition' && (!sides.has('target') || sides.size !== 1))
      throw Error('Addition requires translation only');
  }
  return record;
}

// Evaluation counts exclude reserved training and agreement pairs.
export function evaluationMetrics(pairs, records) {
  const rows = ['A', 'B', 'C', 'D'].map((dataset) => {
    const items = pairs.filter((p) => p.dataset === dataset);
    const row = { dataset, total: items.length, finished: 0, uncertain: 0, remaining: 0 };
    for (const p of items) {
      const s = records[p.id]?.status;
      if (s === 'flagged') row.uncertain++;
      else if (['pass', 'no_error', 'discarded', 'annotated'].includes(s)) row.finished++;
      else row.remaining++;
    }
    return row;
  });
  const overall = rows.reduce(
    (a, r) => {
      for (const k of ['total', 'finished', 'uncertain', 'remaining']) a[k] += r[k];
      return a;
    },
    { total: 0, finished: 0, uncertain: 0, remaining: 0 },
  );
  return { rows, overall };
}

export function categoryFromFilename(filename) {
  const n = filename.toLowerCase().replace(/[^a-z]/g, '');
  const aliases = [
    ['Untranslated', 'untranslated', 'untranslatedtext'],
    ['Do not translate', 'donottranslate', 'dnt'],
    ['Addition', 'addition'],
    ['Omission', 'omission'],
    ['Mistranslation', 'mistranslation'],
    ['Over-translation', 'overtranslation'],
    ['Under-translation', 'undertranslation'],
    ['Real world knowledge', 'realworldknowledge'],
    ['Wrong language', 'wronglanguage'],
    ['Fluency errors', 'fluency'],
    ['Terminology errors', 'terminology'],
    ['Style errors', 'style'],
    ['Locale convention errors', 'localeconvention', 'localconvention'],
    ['Source errors', 'sourceerror'],
  ];
  return aliases.find(([c, ...keys]) => keys.some((k) => n.includes(k)))?.[0] ?? null;
}
