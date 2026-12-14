// civicsmith's log as a fixed test case (the owner's "Decision: B; pause in an outage; keep the trimmed copy", 7 Dec 2026;
// process/decisions/build-plan-redesign.md, decision 6). fixtures/civicsmith-trimmed.json.gz is civicsmith's store log to
// seq 5325 (7 Dec ~06:00Z) with only the facts that drive the build state: job.*, module.declared, charter.set, plan.set,
// walk.flaw, notify.done, and record.put for stop, round (scope's requirement list dropped) and standing-notes. Every prose
// field (words, why, title, a flaw's work) is blanked; the uses events and the roles' handovers are left out. When it was
// cut it folded to the same module and job states, slots, round and frontier as the whole log.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { apply, initial } from '../../service/src/reducer.mjs';

const events = JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/civicsmith-trimmed.json.gz', import.meta.url))));
const fold = () => { const s = initial(); for (const e of events) apply(s, { ...e, actor: null }); return s; };
const count = (xs, f) => xs.reduce((n, x) => ({ ...n, [f(x)]: (n[f(x)] || 0) + 1 }), {});

test('civicsmith\'s trimmed log folds with no error, and a refold gives the same state (guarantee 8)', () => {
  const a = fold();
  assert.equal(JSON.stringify(a), JSON.stringify(fold()));
  assert.equal(Object.keys(a.modules).length, 203);
  // a merged or closed job owed nothing has its row deleted, and is counted (service/src/reducer.mjs release)
  assert.deepEqual(count(Object.values(a.jobs), (j) => j.state), { merged: 134, closed: 7, open: 7 });
  assert.deepEqual(a.gone, { merged: 395 - 134, closed: 247 - 7 });
});

test('civicsmith\'s trimmed log: the round, the slots and the re-entry as civicsmith\'s store held them when cut', () => {
  const s = fold();
  assert.deepEqual({ tranche: s.round.tranche, round: s.round.round }, { tranche: 't4', round: 1 });
  assert.deepEqual(Object.keys(s.slot_holders).sort(), ['calculations', 'inquiry-grammar', 'retrieval', 'retrieval-browse', 'workbooks']);
  assert.equal(s.modules.credentials.reentry_pending, true, 'the walk flaw on credentials marks it for the next round');
});
