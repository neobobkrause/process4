// ARCH's block in the round record (reducer.mjs archBlocks): an entry `blocked` with no `by` for a module's open, running job
// frees its slot (held-flaw), as the tool reads the entry (round.mjs archBlocked); the job goes on when the entry goes or
// names another state, when ARCH restarts it, or on its own unblock; entries that are not ARCH's change nothing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apply, initial } from '../src/reducer.mjs';
import { buildPlan } from '../src/views.mjs';

function store() {
  const s = initial();
  let seq = 0;
  let t = Date.parse('2026-12-10T20:00:00Z');
  const put = (kind, body, key) => { seq += 1; t += 60000; apply(s, { seq, key: key || `k${seq}`, at: new Date(t).toISOString(), kind, body, actor: null }); };
  const round = (...modules) => put('record.put', { key: 'round', data: { data: { tranche: 't3', round: 1, modules }, words: '' } });
  put('module.declared', { modules: ['dates', 'plane', 'report'].map((name, i) => ({ name, order: i + 1, uses: [], converted: true })) });
  return { s, put, round, bs: (m) => s.modules[m].build_state, holders: () => Object.keys(s.slot_holders).sort() };
}
const parked = (extra = {}) => ({ module: 'plane', state: 'blocked', pull_request: 2204, why: 'waits for a later purpose', ...extra });

test('an ARCH block frees the running slot and shows held-flaw; the entry gone, the job goes on', () => {
  const x = store();
  x.put('job.opened', { pr: 2204, module: 'plane' });
  assert.deepEqual([x.bs('plane'), x.holders()], ['in-progress', ['plane']]);
  x.round(parked());
  assert.deepEqual([x.bs('plane'), x.holders()], ['held-flaw', []]);
  assert.equal(buildPlan(x.s).slots.holders.length, 0);
  x.round(parked()); // written again unchanged: nothing moves
  x.round(parked({ why: 'a later purpose: refactor' })); // its words changed: still held
  assert.deepEqual([x.bs('plane'), x.s.jobs['2204'].arch_held.why], ['held-flaw', 'a later purpose: refactor']);
  x.round({ module: 'plane', state: 'open', pull_request: 2204 });
  assert.deepEqual([x.bs('plane'), x.holders(), 'arch_held' in x.s.jobs['2204']], ['in-progress', ['plane'], false]);
});

test('a job whose pass stands goes back to ready-to-merge; ARCH\'s restart and the job\'s own unblock end the hold too', () => {
  const x = store();
  x.put('job.opened', { pr: 2204, module: 'plane' });
  x.put('job.tests', { pr: 2204, passed: true });
  assert.equal(x.bs('plane'), 'ready-to-merge');
  x.round(parked());
  assert.equal(x.bs('plane'), 'held-flaw');
  x.round();
  assert.equal(x.bs('plane'), 'ready-to-merge');
  // restart: ARCH opens the job again; the same entry written again does not hold it once more
  x.round(parked());
  x.put('job.opened', { pr: 2204, module: 'plane' });
  assert.equal(x.bs('plane'), 'in-progress');
  x.round(parked());
  assert.equal(x.bs('plane'), 'in-progress');
  // the job's own unblock (push --unblocked)
  x.round();
  x.round(parked({ why: 'again' }));
  assert.equal(x.bs('plane'), 'held-flaw');
  x.put('job.unblocked', { pr: 2204 });
  assert.equal(x.bs('plane'), 'ready-to-merge', 'its pass stands');
});

test('entries that are not ARCH blocks change nothing: a `by`, another pull request, a job whose own block holds, a held-flaw the store already holds', () => {
  const x = store();
  x.put('job.opened', { pr: 2204, module: 'plane' });
  x.put('job.opened', { pr: 7, module: 'report' });
  x.put('job.blocked', { pr: 7, by: 'dates', why: 'w' });
  x.round(parked({ by: 'dates' }), parked({ pull_request: 2100 }), { module: 'report', state: 'blocked', pull_request: 7, why: 'echo' });
  assert.deepEqual([x.bs('plane'), x.bs('report')], ['in-progress', 'blocked-provider']);
  assert.ok(!('arch_held' in x.s.jobs['2204']) && !('arch_held' in x.s.jobs['7']));
  // the third failed run: held-flaw by the machine; the tool's echo of it, and the unblock that ends it, are not ARCH's hold
  const y = store();
  y.put('job.opened', { pr: 2204, module: 'plane' });
  for (let i = 0; i < 3; i++) y.put('job.tests', { pr: 2204, passed: false, cause: 'own-instability' });
  assert.equal(y.bs('plane'), 'held-flaw');
  y.round(parked({ why: 'held-flaw: a design question is with ARCH' }));
  y.round();
  assert.equal(y.bs('plane'), 'held-flaw', 'an entry gone does not end a hold it did not make');
});

test('the tool\'s echo of the store\'s own block, written after the job unblocked, is not ARCH\'s block (civicsmith machinery-producers, 12 Dec)', () => {
  const x = store();
  x.put('job.opened', { pr: 7, module: 'report' });
  x.put('job.blocked', { pr: 7, by: 'dates', why: 'w' });
  x.put('job.unblocked', { pr: 7 });
  // the tool read blocked-provider before the unblock and writes the round record after it
  x.round({ module: 'report', state: 'blocked', pull_request: 7, why: 'the store holds its job blocked on a provider', from: 'store' });
  assert.equal(x.bs('report'), 'in-progress');
  assert.ok(!('arch_held' in x.s.jobs['7']));
  // the same entry without the mark is ARCH's own block, as before
  x.round({ module: 'report', state: 'blocked', pull_request: 7, why: 'ARCH parks it' });
  assert.equal(x.bs('report'), 'held-flaw');
});

test('a round record with no such entry adds no field to any job: a log without one folds as before', () => {
  const x = store();
  x.put('job.opened', { pr: 2204, module: 'plane' });
  const before = JSON.stringify(x.s.jobs);
  x.round({ module: 'plane', state: 'open', pull_request: 2204 }, { module: 'dates', state: 'finished' });
  assert.equal(JSON.stringify(x.s.jobs), before);
});
