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
  assert.equal(s.jobs['5'].state, 'merged');
  // a record written again with the same value is the same write, answered with the record's version
  const w1 = await c.writeRecord('round', { round: 1 });
  const w2 = await c.writeRecord('round', { round: 1 });
  assert.deepEqual([w2.duplicate, w2.seq], [true, w1.seq]);
});
