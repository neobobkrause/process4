// Rows deleted when their need ends (reducer.mjs release, endJobRow; process/research/store-cleanup-13dec/20-the-plan-to-the-rule.md):
// a merged or closed job's row once nothing is owed on it (its module keeps what is read of it), an archived session no job
// and no archive names, and the sets a conversion's merge replaced.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { endedJob, fold, repeated } from '../src/reducer.mjs';
import { dashboard, ledger } from '../src/views.mjs';
import { C, memStore, usesFile, wholeSet } from './usesmem.mjs';

let seq = 0;
const ev = (m, kind, body, key = `k${seq + 1}`) => ({ seq: ++seq, at: `2026-12-14T10:${String(m).padStart(2, '0')}:00.000Z`, kind, body, key, actor: null });
const decl = ev(0, 'module.declared', { modules: [{ name: 'a', order: 1, converted: false }, { name: 'b', order: 2, converted: true, uses: ['a'] }] });

test('a merged job\'s row goes once nothing is owed on it: its session archived, its notices sent; its module keeps it, a re-send is a duplicate, the counts go on', () => {
  const s = fold([decl, ev(1, 'session.created', { session: 'S' }), ev(2, 'job.opened', { pr: 5, module: 'b' }), ev(3, 'job.session', { pr: 5, session: 'S' }),
    ev(4, 'job.tests', { pr: 5, passed: true, run: 'run-0005' }), ev(5, 'job.merged', { pr: 5 }, 'import:job.merged:5')]);
  assert.equal(s.jobs['5'].state, 'merged', 'owed its archive and its notices: kept');
  const notified = fold([...[decl, ev(1, 'session.created', { session: 'S' }), ev(2, 'job.opened', { pr: 5, module: 'b' }), ev(3, 'job.session', { pr: 5, session: 'S' }),
    ev(4, 'job.tests', { pr: 5, passed: true, run: 'run-0005' }), ev(5, 'job.merged', { pr: 5 })], ev(6, 'notify.done', { pr: 5 })]);
  assert.ok(notified.jobs['5'], 'still owed its archive');
  const done = fold([decl, ev(1, 'session.created', { session: 'S' }), ev(2, 'job.opened', { pr: 5, module: 'b' }), ev(3, 'job.session', { pr: 5, session: 'S' }),
    ev(4, 'job.tests', { pr: 5, passed: true, run: 'run-0005' }), ev(5, 'job.merged', { pr: 5 }), ev(6, 'notify.done', { pr: 5 }), ev(7, 'session.archived', { session: 'S' })]);
  assert.equal(done.jobs['5'], undefined, 'owed nothing: its row went');
  assert.equal(done.sessions.S, undefined, 'its session, archived and named by no job, went too');
  assert.deepEqual([endedJob(done, 5).state, endedJob(done, 5).tests.map((t) => t.run)], ['merged', ['run-0005']], 'its module keeps it, with its last run');
  for (const kind of ['job.opened', 'job.merged', 'job.tests']) assert.equal(repeated(done, { key: 'another', kind, body: { pr: 5, module: 'b', passed: true, run: 'run-0005' } }), true, kind);
  assert.deepEqual([ledger(done).totals.jobs, ledger(done).totals.merged], [1, 1], 'counted still');
  assert.equal(dashboard(done, {}).jobs.merged, 1);
});

test('a conversion\'s merge, owing no notice, releases at once the set its merge replaced, rows and all; a closed job owed nothing goes at its close', () => {
  const x = memStore();
  x.send('module.declared', { modules: [{ name: 'orders', order: 1, converted: false }] });
  const a = wholeSet('orders', C('1'), C('a'), usesFile('orders', 3));
  x.sendAll(a.events);
  x.send('job.opened', { pr: 7, module: 'orders' }, 'import:job.opened:7');
  const b = wholeSet('orders', C('2'), null, usesFile('orders', 4), { branch: 'job/orders.7' });
  x.sendAll(b.events);
  x.send('job.merged', { pr: 7 }, 'import:job.merged:7');
  x.send('uses.merged', { branch: 'job/orders.7', pr: 7, commit: C('e'), head: C('f') });
  const s = x.st.s;
  assert.equal(s.uses_index.orders.set, b.set);
  assert.deepEqual(s.uses_past, {}, 'no notice is owed for a conversion: its replaced set is not kept');
  assert.deepEqual([...x.held()], [b.set], 'the replaced set\'s rows are gone');
  assert.equal(s.jobs['7'], undefined);
  assert.equal(endedJob(s, 7).kind, 'conversion');
  x.send('job.opened', { pr: 8, module: 'orders' });
  x.send('job.closed', { pr: 8 });
  assert.equal(s.jobs['8'], undefined);
  assert.equal(x.send('job.closed', { pr: 8 }).duplicate, true);
});
