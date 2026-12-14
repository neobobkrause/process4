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
  // a run sent before 7 Dec named neither its id nor its time (its key the commit alone): the rows cannot tell it from another
  assert.deepEqual(unknown, { 'job.tests': events.filter((e) => e.kind === 'job.tests' && !e.body.run && !e.body.ran_at).length });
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
  assert.equal(s.modules.orders.ended[0].state, 'merged', 'owed nothing, its row went; its module keeps it');
  // a record written again with the same value is the same write, answered with the record's version
  const w1 = await c.writeRecord('round', { round: 1 });
  const w2 = await c.writeRecord('round', { round: 1 });
  assert.deepEqual([w2.duplicate, w2.seq], [true, w1.seq]);
});

test('a job released at its end that its module keeps no more: its opening and merge sent again (an older tool\'s reconcile) are duplicates; nothing reopens', () => {
  let n = 0;
  const ev = (kind, body) => ({ seq: ++n, at: new Date(Date.UTC(2026, 11, 14, 10, n)).toISOString(), key: `k${n}`, kind, body, actor: null });
  const s = R.initial();
  const take = (kind, body) => { const e = ev(kind, body); if (!R.repeated(s, e)) R.apply(s, e); };
  take('module.declared', { modules: [{ name: 'orders', order: 1, converted: true }] });
  for (const pr of [1, 2, 3, 4]) { take('job.opened', { pr, module: 'orders' }); take('job.merged', { pr }); }
  assert.deepEqual(s.jobs, {});
  assert.deepEqual(s.modules.orders.ended.map((x) => x.pr), [4]);
  assert.deepEqual(s.modules.orders.released, { 1: 'merged', 2: 'merged', 3: 'merged' });
  const seq = s.seq;
  for (const [kind, body] of [['job.opened', { pr: 1, module: 'orders' }], ['job.merged', { pr: 1 }], ['job.tests', { pr: 2, passed: true, run: 'late-0001' }], ['job.closed', { pr: 3, nothing_to_change: true }]]) {
    assert.equal(R.repeated(s, ev(kind, body)), true, kind);
  }
  R.apply(s, ev('job.opened', { pr: 1, module: 'orders' })); // applied anyway, it changes nothing
  assert.deepEqual([s.jobs['1'], s.modules.orders.build_state], [undefined, s.modules.orders.build_state]);
  assert.ok(s.seq > seq);
});

test('a late head for a commit the job had before is a duplicate: the head, and the pass at it, stand', () => {
  let n = 0;
  const ev = (kind, body) => ({ seq: ++n, at: new Date(Date.UTC(2026, 11, 14, 10, n)).toISOString(), key: `k${n}`, kind, body, actor: null });
  const s = R.initial();
  const take = (kind, body) => { const e = ev(kind, body); if (!R.repeated(s, e)) R.apply(s, e); };
  const A = 'a'.repeat(40); const B = 'b'.repeat(40);
  take('module.declared', { modules: [{ name: 'orders', order: 1, converted: true }] });
  take('job.opened', { pr: 9, module: 'orders' });
  take('job.head', { pr: 9, head: A });
  take('job.head', { pr: 9, head: B });
  take('job.ready', { pr: 9 });
  take('job.tests', { pr: 9, passed: true, run: 'run-at-b' });
  const state = s.modules.orders.build_state;
  assert.equal(R.repeated(s, ev('job.head', { pr: 9, head: A })), true);
  R.apply(s, ev('job.head', { pr: 9, head: A }));
  assert.deepEqual([s.jobs['9'].head, s.modules.orders.build_state], [B, state]);
});
