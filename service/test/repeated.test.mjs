// A message received twice is known by the rows it would change (reducer.mjs repeated), not by a log of the messages taken.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import * as R from '../src/reducer.mjs';
import { startService } from '../lib/local.mjs';
import { connect } from '../lib/client.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const events = JSON.parse(gunzipSync(readFileSync(join(repo, 'tool/test/fixtures/civicsmith-trimmed.json.gz'))));

test('civicsmith\'s log: each message sent again a minute after it was taken is known by the rows; one called repeated changes nothing', () => {
  const s = R.initial();
  const unknown = {};
  for (const e of events) {
    if (R.repeated(s, e) && e.kind !== 'record.put') {
      const c = structuredClone(s);
      R.apply(c, e);
      assert.deepEqual({ ...c, seq: 0, last_at: 0 }, { ...s, seq: 0, last_at: 0 }, `${e.kind} ${e.key} was called repeated and changed the state`);
    }
    R.apply(s, { ...e, actor: null });
    const again = { ...e, at: new Date(Date.parse(e.at) + 60000).toISOString() };
    if (!R.repeated(s, again, { record: e.kind === 'record.put' ? JSON.stringify(e.body.data ?? null) : null })) unknown[e.kind] = (unknown[e.kind] || 0) + 1;
  }
  // a run sent before 7 Dec named neither its id nor its time (its key the commit alone): the rows cannot tell it from another;
  // a change-signal sent again is taken again (it moves its module as the first did: nothing is kept to know it by); the end
  // of a separate notice run, of before 14 Dec 2026, the object refuses (worker.js OLD_NOTICE)
  assert.deepEqual(unknown, { 'job.tests': events.filter((e) => e.kind === 'job.tests' && !e.body.run && !e.body.ran_at).length, 'notify.done': 9, 'walk.flaw': 1 });
});

let svc;
before(async () => { svc = await startService(); });
after(() => svc.stop());

test('on workerd: a job opening sent again for a merged pull request, under another key, is a duplicate and the job stays merged', async () => {
  const c = connect({ url: svc.url, key: svc.keys.writer, product: 'twice' });
  await c.append('module.declared', { modules: [{ name: 'orders', order: 1, converted: true }] });
  await c.append('job.opened', { pr: 5, module: 'orders' }, { key: 'import:job.opened:5' });
  await c.append('job.merged', { pr: 5 }, { key: 'import:job.merged:5' });
  const a = await c.append('job.opened', { pr: 5, module: 'orders' }, { key: 'another-key-for-the-opening' });
  assert.equal(a.duplicate, true);
  const b = await c.append('job.merged', { pr: 5 }, { key: 'another-key-for-the-merge' });
  assert.equal(b.duplicate, true);
  const s = await (await fetch(`${svc.url}/p/twice/state`, { headers: { authorization: `Bearer ${svc.keys.reader}` } })).json();
  assert.equal(s.jobs['5'].state, 'merged', 'its row is kept until its round ends');
  // a record written again with the same value is the same write, answered with the record's version
  const w1 = await c.writeRecord('round', { round: 1 });
  const w2 = await c.writeRecord('round', { round: 1 });
  assert.deepEqual([w2.duplicate, w2.seq], [true, w1.seq]);
});

test('a job whose row went at its round\'s end: its opening sent again (an older tool\'s reconcile) is a duplicate, by its module\'s highest ended pull request; its other facts change no row', () => {
  let n = 0;
  const ev = (kind, body) => ({ seq: ++n, at: new Date(Date.UTC(2026, 11, 14, 10, n)).toISOString(), key: `k${n}`, kind, body, actor: null });
  const s = R.initial();
  const take = (kind, body) => { const e = ev(kind, body); if (!R.repeated(s, e)) R.apply(s, e); };
  take('module.declared', { modules: [{ name: 'orders', order: 1, converted: true }] });
  for (const pr of [1, 2, 3, 4]) { take('job.opened', { pr, module: 'orders' }); take('job.merged', { pr }); }
  take('record.put', { key: 'round', data: { data: { tranche: 't', round: 1 } } });
  assert.deepEqual([s.jobs, s.modules.orders.ended, s.modules.orders.done_pr], [{}, undefined, 4]);
  assert.equal(R.repeated(s, ev('job.opened', { pr: 1, module: 'orders' })), true);
  const state = s.modules.orders.build_state;
  for (const [kind, body] of [['job.merged', { pr: 1 }], ['job.tests', { pr: 2, passed: true, run: 'late-0001' }], ['job.closed', { pr: 3, nothing_to_change: true }]]) take(kind, body);
  assert.deepEqual([s.jobs, s.modules.orders.build_state], [{}, state]);
});
