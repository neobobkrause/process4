// Rows deleted when their need ends (reducer.mjs release, endJobRow; process/research/store-cleanup-13dec/20-the-plan-to-the-rule.md):
// a merged or closed job's row once nothing is owed on it (its module keeps what is read of it), and an archived session no
// job and no archive names.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { endedJob, fold as foldRaw, repeated } from '../src/reducer.mjs';
import { withNotices } from './told.mjs';

const fold = (events) => foldRaw(withNotices(events));
import { dashboard, ledger } from '../src/views.mjs';

let seq = 0;
const ev = (m, kind, body, key = `k${seq + 1}`) => ({ seq: ++seq, at: `2026-12-14T10:${String(m).padStart(2, '0')}:00.000Z`, kind, body, key, actor: null });
const decl = ev(0, 'module.declared', { modules: [{ name: 'a', order: 1, converted: false }, { name: 'b', order: 2, converted: true, uses: ['a'] }] });

test('a merged job\'s row goes once nothing is owed on it: its session archived; its module keeps it, a re-send is a duplicate, the counts go on', () => {
  const s = fold([decl, ev(1, 'session.created', { session: 'S' }), ev(2, 'job.opened', { pr: 5, module: 'b' }), ev(3, 'job.session', { pr: 5, session: 'S' }),
    ev(4, 'job.tests', { pr: 5, passed: true, run: 'run-0005' }), ev(5, 'job.merged', { pr: 5 }, 'import:job.merged:5')]);
  assert.equal(s.jobs['5'].state, 'merged', 'owed its archive: kept');
  const done = fold([decl, ev(1, 'session.created', { session: 'S' }), ev(2, 'job.opened', { pr: 5, module: 'b' }), ev(3, 'job.session', { pr: 5, session: 'S' }),
    ev(4, 'job.tests', { pr: 5, passed: true, run: 'run-0005' }), ev(5, 'job.merged', { pr: 5 }), ev(7, 'session.archived', { session: 'S' })]);
  assert.equal(done.jobs['5'], undefined, 'owed nothing: its row went');
  assert.equal(done.sessions.S, undefined, 'its session, archived and named by no job, went too');
  assert.deepEqual([endedJob(done, 5).state, endedJob(done, 5).tests.map((t) => t.run)], ['merged', ['run-0005']], 'its module keeps it, with its last run');
  for (const kind of ['job.opened', 'job.merged', 'job.tests']) assert.equal(repeated(done, { key: 'another', kind, body: { pr: 5, module: 'b', passed: true, run: 'run-0005' } }), true, kind);
  assert.deepEqual([ledger(done).totals.jobs, ledger(done).totals.merged], [1, 1], 'counted still');
  assert.equal(dashboard(done, {}).jobs.merged, 1);
});
