// Interface records in the store (iface.mjs; design part 2 §10, rule 6): `iface.record` folds into a small index of each
// module's newest IFACE_KEEP records, GET /iface answers one only for the digest, means version and reader asked, a record the
// index keeps no longer has its body retired to a stub that folds the same, and a log without the kind folds as before.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startService } from '../lib/local.mjs';
import { connect } from '../lib/client.mjs';
import { IFACE_KEEP, applyIface, ifaceValid } from '../src/iface.mjs';
import { apply, initial, validate } from '../src/reducer.mjs';

let svc; let w;
before(async () => {
  svc = await startService();
  w = (product) => connect({ url: svc.url, key: svc.keys.writer, product });
});
after(() => svc.stop());

const D = (c) => c.repeat(64);
const body = (digest, commit, n = 1) => ({ module: 'dates', digest: D(digest), means_version: 'a'.repeat(32), reader: 'typescript 5.6.3', commit: commit.repeat(40), bytes: 20 + n, record: { form: 1, parts: [{ n }], top: 0 } });
const get = async (product, q) => (await fetch(`${svc.url}/p/${product}/iface?${new URLSearchParams(q)}`, { headers: { authorization: `Bearer ${svc.keys.reader}` } })).json();

test('validation: a record names its module, digest, means version, reader, commit and size', () => {
  assert.doesNotThrow(() => validate('iface.record', body('1', 'a')));
  for (const bad of [{ module: 'Bad Name' }, { digest: 'abc' }, { means_version: 'x' }, { reader: '' }, { commit: 'nope' }, { bytes: -1 }, { record: [1] }]) {
    assert.throws(() => ifaceValid({ ...body('1', 'a'), ...bad }), /iface\.record: \{module, digest/);
  }
});

test('the fold keeps the newest records of a module, one for each digest and version; a log without one has no index', () => {
  const s = initial();
  assert.equal('iface' in s, false);
  let seq = 0;
  const put = (b) => apply(s, { seq: ++seq, at: '2026-12-09T00:00:00Z', kind: 'iface.record', body: b });
  put(body('1', 'a'));
  put(body('2', 'b'));
  put(body('1', 'c'));
  assert.deepEqual(s.iface.dates.map((e) => [e.digest[0], e.commit[0], e.seq]), [['2', 'b', 2], ['1', 'c', 3]], 'the same digest made again takes its place');
  put(body('3', 'd'));
  assert.equal(s.iface.dates.length, IFACE_KEEP);
  const t = initial();
  applyIface(t, { seq: 1, at: 'x', body: { ...body('1', 'a'), record: undefined, retired: true } });
  assert.equal(t.iface.dates[0].bytes, 21, 'a stub folds as its record did');
});

test('on workerd: GET /iface answers the record asked for, none for another digest or version; the record no longer kept is retired to a stub; a rebuild folds the same', async () => {
  const c = w('ifc');
  await c.append('iface.record', body('1', 'a', 1));
  const one = await get('ifc', { module: 'dates', digest: D('1'), means_version: 'a'.repeat(32), reader: 'typescript 5.6.3' });
  assert.deepEqual([one.commit, one.record], ['a'.repeat(40), { form: 1, parts: [{ n: 1 }], top: 0 }]);
  assert.equal((await get('ifc', { module: 'dates', digest: D('9'), means_version: 'a'.repeat(32), reader: 'typescript 5.6.3' })).none, true);
  assert.equal((await get('ifc', { module: 'dates', digest: D('1'), means_version: 'b'.repeat(32), reader: 'typescript 5.6.3' })).none, true);
  assert.equal((await fetch(`${svc.url}/p/ifc/iface?module=dates`, { headers: { authorization: `Bearer ${svc.keys.reader}` } })).status, 400);
  await c.append('iface.record', body('2', 'b', 2));
  await c.append('iface.record', body('3', 'c', 3));
  const events = await (await fetch(`${svc.url}/p/ifc/events`, { headers: { authorization: `Bearer ${svc.keys.reader}` } })).json();
  const first = events.find((e) => e.kind === 'iface.record' && e.body.commit === 'a'.repeat(40));
  assert.equal(first.body.retired, true);
  assert.equal('record' in first.body, false);
  assert.equal((await get('ifc', { module: 'dates', digest: D('1'), means_version: 'a'.repeat(32), reader: 'typescript 5.6.3' })).none, true);
  const state = async () => (await (await fetch(`${svc.url}/p/ifc/state`, { headers: { authorization: `Bearer ${svc.keys.reader}` } })).json()).iface;
  const was = await state();
  assert.deepEqual(was.dates.map((e) => e.commit[0]), ['b', 'c']);
  const rb = await (await fetch(`${svc.url}/p/ifc/admin/rebuild`, { method: 'POST', headers: { authorization: `Bearer ${svc.keys.import}` } })).json();
  assert.equal(rb.rebuilt, true);
  assert.deepEqual(await state(), was);
  // the same record sent again under another key: the index holds it already, so it is a duplicate, and the index keeps the same two
  const again = await c.append('iface.record', body('3', 'c', 3), { key: 'iface.record:dates:again-key' });
  assert.equal(again.duplicate, true);
  assert.deepEqual((await state()).dates.map((e) => e.commit[0]), ['b', 'c']);
});
