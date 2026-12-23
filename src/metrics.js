import { categories, kappa } from './domain.js';

// Score only matched pairs. Stored span offsets are UTF-16 [start,end).
// A matched character must belong to the same sentence, side and category.
const ratio = (a, b) => (b ? a / b : null);
function binaryKappa(n, matches, a, b) {
  const expected = a * b + (n - a) * (n - b);
  return ratio(n * matches - expected, n * n - expected);
}
export function comparePairs(rows) {
  const counts = categories.map((category) => ({ category, one: 0, two: 0, both: 0, agree: 0 }));
  let n = 0,
    excluded = 0,
    exact = 0,
    diff = 0,
    first = 0,
    second = 0,
    overlap = 0,
    legacy = 0;
  const a = {},
    b = {};
  for (const { one, two, source, target } of rows) {
    if (!one || !two) continue;
    if ([one, two].some((r) => r.status === 'discarded')) {
      excluded++;
      continue;
    }
    if ([one, two].some((r) => r.status === 'pass')) legacy++;
    a[n] = one;
    b[n] = two;
    n++;
    diff += Math.abs(one.confidence - two.confidence);
    const sets = [one, two].map((r) => new Set(r.errors.map((e) => e.category)));
    if (sets[0].size === sets[1].size && [...sets[0]].every((c) => sets[1].has(c))) exact++;
    for (const t of counts) {
      const x = sets[0].has(t.category),
        y = sets[1].has(t.category);
      t.one += +x;
      t.two += +y;
      t.both += +(x && y);
      t.agree += +(x === y);
    }
    for (const [side, text] of Object.entries({ source, target })) {
      const marks = [one, two].map((record) => {
        const map = new Map();
        for (const e of record.errors)
          for (const s of e.spans)
            if (s.side === side) {
              for (let i = s.start; i < s.end; i += text.codePointAt(i) > 65535 ? 2 : 1)
                map.set(i, e.category);
            }
        return map;
      });
      first += marks[0].size;
      second += marks[1].size;
      for (const [i, c] of marks[0]) if (marks[1].get(i) === c) overlap++;
    }
  }
  return {
    compared: n,
    excluded,
    legacy,
    kappa: kappa(Object.keys(a), a, b),
    exact: ratio(exact, n),
    spanF1: ratio(2 * overlap, first + second),
    mae: ratio(diff, n),
    categories: counts.map((t) => ({
      ...t,
      rate: ratio(t.agree, n),
      kappa: binaryKappa(n, t.agree, t.one, t.two),
    })),
  };
}
