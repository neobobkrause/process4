// Migration between the two records-store backends (design part 3 §3, "Coexistence with today's GitHub shared state"):
// `state export` moves the state service's records (and, as a backup, its event log) back out to the GitHub issue, so the
// GitHub backend can resume. The GitHub→service direction (`state import`) and `reconcile` build on this in their own units.
// Every service call goes through an injectable transport (ctx.serviceCall) so tests drive it with no network or child.
import { writeFileSync } from 'node:fs';
import { loadConfig } from './config.mjs';
import { checkKey, create, writeRecord } from './state.mjs';
import { base, serviceEvents, serviceReadRecords } from './stateservice.mjs';
import { fail } from './util.mjs';

// state export [--to-issue] [--out <file>]
// Reads the current product's state service (named by process.json's state.url / state.product, or the environment). With
// --to-issue it writes each of the service's records into this repository's GitHub shared-state issue (making the issue and
// the records where they are missing, as `state write --create` does), rewritten in place, so a product can move its config
// back to the GitHub backend and resume with no loss. Without it, it writes a backup of the records and the whole event log
// as JSON to --out <file>, or prints it. It reads the service; it never writes to the service.
export function exportState(ctx, a) {
  const cfg = loadConfig(ctx.root);
  const { product } = base(cfg); // fails plainly if no service is configured
  const opt = { call: ctx.serviceCall };
  const { records } = serviceReadRecords(cfg, opt);
  const keys = Object.keys(records);
  if (a['to-issue']) {
    if (!keys.length) fail('the state service holds no records to write to the issue');
    keys.forEach(checkKey);
    const { issue, records: have } = create(ctx.gh, ctx.slug, keys, ctx.log);
    for (const [key, rec] of Object.entries(records)) writeRecord(ctx.gh, ctx.slug, issue, have, key, rec.data, rec.words);
    ctx.log(`wrote ${keys.length} record(s) from the ${product} state service into issue ${issue.number} of ${ctx.slug}`);
    return 0;
  }
  const events = serviceEvents(cfg, opt);
  const dump = JSON.stringify({
    product,
    records: Object.fromEntries(keys.map((k) => [k, { data: records[k].data, words: records[k].words }])),
    events,
  }, null, 2);
  if (typeof a.out === 'string') {
    writeFileSync(a.out, `${dump}\n`);
    ctx.log(`wrote ${events.length} event(s) and ${keys.length} record(s) of ${product} to ${a.out}`);
  } else {
    ctx.log(dump);
  }
  return 0;
}
