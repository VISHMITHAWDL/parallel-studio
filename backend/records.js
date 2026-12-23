import { validateAnnotation } from '../src/domain.js';
import { comparePairs } from '../src/metrics.js';
export function checkRecord(pair, record, allowFlag, legacy = false) {
  validateAnnotation(pair, record, allowFlag);
  if (record.status === 'pass' && !legacy) throw Error('Choose No Error or Discard.');
  if (record.status === 'discarded') {
    if (record.confidence !== null) throw Error('Discarded pairs cannot have scores.');
  } else if (!Number.isInteger(record.confidence) || record.confidence < 1 || record.confidence > 100)
    throw Error('Enter a translation score from 1 to 100.');
  if (
    record.flag_reason != null &&
    (typeof record.flag_reason !== 'string' || record.flag_reason.length > 1000)
  )
    throw Error('Flag reasons can contain up to 1,000 characters.');
  return record.status === 'flagged' ? record.flag_reason?.trim() || null : null;
}
export async function comparison(q, id) {
  const rows = await q`select s.seq,p.id,p.external_id,p.source,p.target,
 to_jsonb(x) as one,to_jsonb(y) as two
 from studio.samples s join studio.pairs p on p.id=s.pair_id
 left join studio.annotations x on x.attempt_id=s.attempt_id and x.pair_id=p.id and x.actor='one'
 left join studio.annotations y on y.attempt_id=s.attempt_id and y.pair_id=p.id and y.actor='two'
 where s.attempt_id=${id} order by s.seq`;
  return { rows, metrics: comparePairs(rows) };
}
