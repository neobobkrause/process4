// The shared-state records of Process4's own repository, on its GitHub issue (state.mjs): `state read` and `state write`.
// Its records are handover-process, lanes and changes (state.mjs PROCESS_RECORDS); it has no store (the store and notice
// design of 14 December 2026, section 5).
import { existsSync, readFileSync } from 'node:fs';
import { HANDOVER_MAX, PROCESS_RECORDS, checkProcessKey, create, isProcessKey, laneRefusal, parseRecordFile, readRecords, writeRecord } from '../state.mjs';
import { fail } from '../util.mjs';

/**
 * state read [<record> ...] [--repository <owner/name>]: prints the records named, or all of Process4's own (handover-process,
 * lanes, changes and the lanes' handovers; any other record the issue holds is not printed), of this repository or the one named.
 */
export function stateRead(ctx, keys, a = {}) {
  const slug = typeof a.repository === 'string' ? a.repository.replace(/^https:\/\/github\.com\//, '').replace(/\.git$/, '') : ctx.slug;
  const named = (Array.isArray(keys) ? keys : [keys]).filter(Boolean);
  for (const k of named) checkProcessKey(k);
  const { issue, records } = readRecords(ctx.gh, slug);
  ctx.log(`issue ${issue.number} of ${slug}`);
  for (const k of named.length ? named : Object.keys(records).filter(isProcessKey)) {
    const r = records[k] || { data: {}, words: '' };
    ctx.log(`== ${k}\n${JSON.stringify(r.data, null, 2)}${r.words ? `\n\n${r.words}` : ''}`);
  }
  return 0;
}

/** state write <record> --from <file> [--create]: rewrites one record in place; --create makes the issue and its records once. */
export function stateWrite(ctx, key, a = {}) {
  let issue;
  let records;
  if (a.create) {
    ({ issue, records } = create(ctx.gh, ctx.slug, PROCESS_RECORDS, ctx.log));
    if (!key) { ctx.log(`records made in issue ${issue.number}`); return 0; }
  }
  checkProcessKey(key);
  if (typeof a.from !== 'string' || !existsSync(a.from)) fail('say --from <file>');
  const { data, words } = parseRecordFile(readFileSync(a.from, 'utf8'));
  if (key.startsWith('handover-')) {
    const size = Buffer.byteLength(JSON.stringify(data), 'utf8') + Buffer.byteLength(words, 'utf8');
    if (size > HANDOVER_MAX) fail(`the ${key} record is ${size} bytes (its JSON and words), over the ${HANDOVER_MAX}-byte handover cap; fold it — keep what the next session must act on, and point to the rest`);
  }
  if (!issue) ({ issue, records } = readRecords(ctx.gh, ctx.slug));
  if (key === 'lanes') { const why = laneRefusal(records.lanes?.data, data); if (why) fail(why); }
  const body = writeRecord(ctx.gh, ctx.slug, issue, records, key, data, words);
  ctx.log(`wrote ${key} in issue ${issue.number}: ${Buffer.byteLength(body)} bytes`);
  return 0;
}
