// A round's records when the round ends (reducer.mjs roundEnded): a merged or closed job's row is kept until the round it
// ended in ends, then goes where nothing is owed on it (its module keeping its last passing run), and an archived session no
// job and no archive names goes with it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fold as foldRaw, repeated } from '../src/reducer.mjs';
import { withNotices } from './told.mjs';

const fold = (events) => foldRaw(withNotices(events));
import { dashboard, ledger } from '../src/views.mjs';

let seq = 0;
const ev = (m, kind, body, key = `k${seq + 1}`) => ({ seq: ++seq, at: `2026-12-14T10:${String(m).padStart(2, '0')}:00.000Z`, kind, body, key, actor: null });
const decl = ev(0, 'module.declared', { modules: [{ name: 'a', order: 1, converted: false }, { name: 'b', order: 2, converted: true, uses: ['a'] }] });
const round = (m, n) => ev(m, 'record.put', { key: 'round', data: { data: { tranche: 't', round: n, since: `2026-12-14T10:${String(m).padStart(2, '0')}:00.000Z` } } });

test('a merged job\'s row is kept until its round ends, then goes where nothing is owed on it; its session with it; a re-send is a duplicate', () => {
  const job = [decl, round(0, 1), ev(1, 'session.created', { session: 'S' }), ev(2, 'job.opened', { pr: 5, module: 'b' }), ev(3, 'job.session', { pr: 5, session: 'S' }),
    ev(4, 'job.tests', { pr: 5, passed: true, run: 'run-0005' }), ev(5, 'job.merged', { pr: 5 })];
  const kept = fold([...job, ev(7, 'session.archived', { session: 'S' })]);
  assert.deepEqual([kept.jobs['5'].state, typeof kept.sessions.S.archived], ['merged', 'string'], 'owed nothing, but its round goes on: kept');
  assert.deepEqual([ledger(kept).totals.merged, dashboard(kept, {}).jobs.merged], [1, 1]);
  const owed = fold([...job, round(8, 2)]);
  assert.deepEqual([owed.jobs['5'].state, owed.sessions.S != null], ['merged', true], 'owed its session\'s archive at the round\'s end: kept');
  const done = fold([...job, ev(7, 'session.archived', { session: 'S' }), round(8, 2)]);
  assert.deepEqual([done.jobs['5'], done.sessions.S], [undefined, undefined], 'the round ended: its row went, and its session\'s');
  assert.deepEqual([done.modules.b.passed, done.modules.b.done_pr, done.modules.b.build_state], ['2026-12-14T10:04:00.000Z', 5, 'settled']);
  for (const kind of ['job.opened', 'job.merged', 'job.tests']) assert.equal(repeated(done, { key: 'another', kind, body: { pr: 5, module: 'b', passed: true, run: 'run-0005' } }), true, kind);
  assert.deepEqual([ledger(done).totals.jobs, dashboard(done, {}).jobs.merged], [0, 0], 'the counts are the round\'s');
});
