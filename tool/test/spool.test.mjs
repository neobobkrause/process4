// The outage spool (design part 3 §3): events bound for the state service are kept on this machine when it cannot be
// reached and flushed, in order, on the next contact. An isolated spool directory (P4_SPOOL_DIR) keeps the test off the
// home directory; each test uses its own product so the files never collide.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

process.env.P4_SPOOL_DIR = mkdtempSync(join(tmpdir(), 'p4-spool-'));

const { clearSpool, flushSpool, readSpool, refusedPath, spoolEvent } = await import('../lib/spool.mjs');
const { serviceSend, serviceWriteRecord } = await import('../lib/stateservice.mjs');

const cfg = (product) => ({ state: { url: 'https://svc.example', product } });
const down = () => { const e = new Error('the state service did not answer'); e.unreachable = true; throw e; };

test('spool: append, read, flush oldest-first, and clear', () => {
  const P = 'unit-flush';
  clearSpool(P);
  spoolEvent(P, { key: 'a', kind: 'x', body: {} });
  spoolEvent(P, { key: 'b', kind: 'y', body: {} });
  assert.equal(readSpool(P).length, 2);
  const sent = [];
  const n = flushSpool(P, (e) => sent.push(e.key));
  assert.equal(n, 2);
  assert.deepEqual(sent, ['a', 'b']);
  assert.equal(readSpool(P).length, 0);
});

const outage = () => Object.assign(new Error('down'), { unreachable: true });

test('spool flush stops at the first that cannot reach the service and keeps it and the rest, in order', () => {
  const P = 'unit-partial';
  clearSpool(P);
  for (const k of ['a', 'b', 'c']) spoolEvent(P, { key: k });
  const sent = [];
  const n = flushSpool(P, (e) => { if (e.key === 'b') throw outage(); sent.push(e.key); });
  assert.equal(n, 1);
  assert.deepEqual(sent, ['a']);
  assert.deepEqual(readSpool(P).map((e) => e.key), ['b', 'c']);
});

test('spool flush moves an event the service refuses aside and goes on: one refusal no longer holds the rest (audit 2, 6)', () => {
  const P = 'unit-refused';
  clearSpool(P);
  rmSync(refusedPath(P), { force: true });
  for (const k of ['a', 'b', 'c']) spoolEvent(P, { key: k, kind: 'record.put' });
  const sent = [];
  const n = flushSpool(P, (e) => { if (e.key === 'b') throw new Error('the state service answered 409'); sent.push(e.key); });
  assert.equal(n, 2);
  assert.deepEqual(sent, ['a', 'c']);
  assert.deepEqual(readSpool(P), []);
  const refused = readFileSync(refusedPath(P), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(refused.map((r) => [r.event.key, /409/.test(r.refused)]), [['b', true]]);
  rmSync(refusedPath(P), { force: true });
});

test('serviceSend spools an event on an outage and returns { spooled: true }', () => {
  const product = 'send-outage';
  clearSpool(product);
  const r = serviceSend(cfg(product), { key: 'e1', kind: 'record.put', body: { key: 'roles', data: {} } }, { call: down });
  assert.deepEqual(r, { spooled: true });
  assert.equal(readSpool(product).length, 1);
});

test('serviceSend flushes the spool first on the next contact, then sends the new event, and clears', () => {
  const product = 'send-recover';
  clearSpool(product);
  serviceSend(cfg(product), { key: 'e1', kind: 'record.put', body: { key: 'roles', data: {} } }, { call: down });
  assert.equal(readSpool(product).length, 1);
  const posted = [];
  const up = (_c, _p, { body } = {}) => { posted.push(body); return { seq: posted.length, duplicate: false }; };
  const r = serviceSend(cfg(product), { key: 'e2', kind: 'record.put', body: { key: 'stop', data: {} } }, { call: up });
  assert.deepEqual(posted.map((b) => b.key), ['e1', 'e2']); // the spooled one first, then the new one
  assert.equal(r.duplicate, false);
  assert.equal(readSpool(product).length, 0);
});

test('a refusal (the service answered, not an outage) is not spooled: it throws', () => {
  const product = 'send-refuse';
  clearSpool(product);
  const refuse = () => { throw new Error('the state service answered 409'); }; // no .unreachable flag
  assert.throws(() => serviceSend(cfg(product), { key: 'e', kind: 'record.put', body: { key: 'roles', data: {} } }, { call: refuse }));
  assert.equal(readSpool(product).length, 0);
});

test('serviceWriteRecord spools the record on an outage and still returns its value', () => {
  const product = 'write-outage';
  clearSpool(product);
  const v = serviceWriteRecord(cfg(product), 'round', { n: 1 }, 'words', { call: down });
  assert.deepEqual(v, { data: { n: 1 }, words: 'words' });
  const spooled = readSpool(product);
  assert.equal(spooled.length, 1);
  assert.equal(spooled[0].kind, 'record.put');
  assert.equal(spooled[0].body.key, 'round');
  assert.deepEqual(spooled[0].body.data, { data: { n: 1 }, words: 'words' });
});
