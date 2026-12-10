// The records-store seam (design part 3 §3): the service client round-trips a record through an injected transport, its
// idempotency key is content-addressed, and recordStore picks the backend by the product's config. No network, no child.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { recordStore } from '../lib/recordstore.mjs';
import { serviceCreate, serviceReadRecords, serviceWriteRecord } from '../lib/stateservice.mjs';
import { config, ctxFor, fakeGitHub, makeRepo, productFiles, write } from './helpers.mjs';

// The state service held in memory: it keeps records by key and remembers every event's idempotency key, as the real
// service does. `call(cfg, path, { method, body })` stands in for the spawnSync child, so the client touches no network.
function fakeService() {
  const records = {};
  const posted = [];
  const events = new Set();
  const call = (cfg, path, { method = 'GET', body } = {}) => {
    if (method === 'POST' && path.endsWith('/events')) {
      posted.push(body);
      const duplicate = events.has(body.key);
      if (!duplicate && body.kind === 'record.put') records[body.body.key] = body.body.data;
      events.add(body.key);
      return { seq: events.size, duplicate };
    }
    if (method === 'GET' && path.split('?')[0].endsWith('/records')) return { ...records };
    throw new Error(`fake service: no ${method} ${path}`);
  };
  return { call, records, posted };
}

const CFG = { state: { url: 'https://svc.example/', product: 'proddy' } };

test('the service backend round-trips a record, words and all', () => {
  const svc = fakeService();
  const opt = { call: svc.call };
  const value = serviceWriteRecord(CFG, 'handover-arch', { role: 'arch' }, 'Round 2 is open.', opt);
  assert.deepEqual(value, { data: { role: 'arch' }, words: 'Round 2 is open.' });
  const { issue, records } = serviceReadRecords(CFG, opt);
  assert.equal(issue, null);
  // the same shape state.mjs's readAll hands back, so the call sites are unchanged
  assert.deepEqual(records['handover-arch'], { id: null, data: { role: 'arch' }, words: 'Round 2 is open.', more: {}, body: null, bodies: {} });
});

test('the idempotency key is content-addressed: stable for the same content, different when it changes', () => {
  const svc = fakeService();
  const opt = { call: svc.call };
  serviceWriteRecord(CFG, 'round', { n: 1 }, '', opt);
  serviceWriteRecord(CFG, 'round', { n: 1 }, '', opt); // identical -> same key, a duplicate
  serviceWriteRecord(CFG, 'round', { n: 2 }, '', opt); // changed -> a new key, a new event
  const keys = svc.posted.map((b) => b.key);
  assert.equal(keys[0], keys[1]);
  assert.notEqual(keys[0], keys[2]);
  assert.ok(keys[0].startsWith('record.put:round:'));
  assert.deepEqual(serviceReadRecords(CFG, opt).records.round.data, { n: 2 });
});

test('serviceCreate makes each record once, empty and idempotent', () => {
  const svc = fakeService();
  const opt = { call: svc.call };
  const records = serviceCreate(CFG, ['roles', 'lanes'], opt);
  assert.deepEqual(records.roles.data, {});
  assert.deepEqual(records.lanes.data, {});
  const again = serviceCreate(CFG, ['roles', 'lanes'], opt);
  assert.deepEqual(Object.keys(again).sort(), ['lanes', 'roles']);
  // the four writes (two keys, twice) all carried the empty-content key, so the second run only made duplicates
  assert.equal(new Set(svc.posted.map((b) => b.key)).size, 2);
});

test('recordStore picks GitHub by default and the service when process.json names state.url', () => {
  const svc = fakeService();
  const root = makeRepo(productFiles()); // process.json names no state service
  const gh = fakeGitHub();
  const { ctx } = ctxFor(root, gh, { serviceCall: svc.call });
  // GitHub backend: findIssue consults gh (no issue yet -> null)
  assert.equal(recordStore(ctx).findIssue(), null);
  // name the service in process.json -> the service backend, driven by the injected transport
  write(root, { 'process.json': config({ state: { url: 'https://svc.example', product: 'proddy' } }) });
  const store = recordStore(ctx);
  assert.deepEqual(store.findIssue(), { service: true });
  store.create(['wakes']);
  store.writeRecord(store.findIssue(), {}, 'wakes', { root_last_woke: '2026-11-20T10:00Z' }, '');
  assert.deepEqual(store.readRecords(), { issue: { service: true }, records: store.readRecords().records });
  assert.deepEqual(store.readRecords().records.wakes.data, { root_last_woke: '2026-11-20T10:00Z' });
  assert.equal(gh.s.issues.length, 0); // the service path never touched GitHub
});

// civicsmith, 4 Dec 2026: the coordinator's `state write stop` of { stopped: false } printed "wrote" but the record still
// read stopped: true, because a key made from the content alone folded the write into an earlier lift's event. An update
// that knows the record it read is written as a fresh event, so a record can return to any value it held before.
test('an update returns a record to a value it held before (stop lifted, set, lifted again; a note removed)', () => {
  const svc = fakeService();
  const opt = { call: svc.call };
  const put = (key, data) => {
    const { records } = serviceReadRecords(CFG, opt);
    serviceWriteRecord(CFG, key, data, '', { ...opt, prev: records[key] });
    return serviceReadRecords(CFG, opt).records[key].data;
  };
  assert.deepEqual(put('stop', { stopped: true, since: 'a' }), { stopped: true, since: 'a' });
  assert.deepEqual(put('stop', { stopped: false }), { stopped: false });
  assert.deepEqual(put('stop', { stopped: true, since: 'a' }), { stopped: true, since: 'a' });
  assert.deepEqual(put('stop', { stopped: false }), { stopped: false }, 'the second lift lands');
  assert.deepEqual(put('standing-notes', { notes: [] }), { notes: [] });
  assert.deepEqual(put('standing-notes', { notes: [{ kind: 'slot-number', n: 0 }] }), { notes: [{ kind: 'slot-number', n: 0 }] });
  assert.deepEqual(put('standing-notes', { notes: [] }), { notes: [] }, 'removing the note back to the earlier list lands');
});

test('an update the same as the record it read writes nothing; making the records stays idempotent by content', () => {
  const svc = fakeService();
  const opt = { call: svc.call };
  serviceWriteRecord(CFG, 'stop', { stopped: false }, '', opt);
  const n = svc.posted.length;
  const { records } = serviceReadRecords(CFG, opt);
  serviceWriteRecord(CFG, 'stop', { stopped: false }, '', { ...opt, prev: records.stop });
  assert.equal(svc.posted.length, n, 'an identical rewrite is not sent (K1)');
  serviceWriteRecord(CFG, 'stop', { stopped: false }, '', opt);
  assert.equal(svc.posted.at(-1).key, svc.posted[0].key, 'without the record read, the key is the content hash, as before');
});

test('the service backend of recordStore passes the record it read, so a lift through state write lands', () => {
  const svc = fakeService();
  const opt = { call: svc.call };
  serviceWriteRecord(CFG, 'stop', { stopped: false }, '', opt);
  serviceWriteRecord(CFG, 'stop', { stopped: true, since: 'x' }, '', { ...opt, prev: serviceReadRecords(CFG, opt).records.stop });
  const root = makeRepo(productFiles());
  write(root, { 'process.json': config({ state: { url: 'https://svc.example/', product: 'proddy' } }) });
  const { ctx } = ctxFor(root, fakeGitHub(), { serviceCall: svc.call });
  const store = recordStore(ctx);
  const { issue, records } = store.readRecords();
  store.writeRecord(issue, records, 'stop', { stopped: false }, '');
  assert.deepEqual(serviceReadRecords(CFG, opt).records.stop.data, { stopped: false });
});
