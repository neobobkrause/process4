// A record that more than one writer changes is written with the version it was read at (recordstore.mjs update; state write):
// a write made from a copy that is no longer the record is refused, and a command makes its change again to the record as it
// stands. Against the simulator's store, which answers the routes as the Worker does (sim/store.mjs; service/test/service.test.mjs
// holds the same cases against the Worker itself), and against a store from before versions.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { stateRead, stateWrite } from '../lib/commands.mjs';
import { RECORD_TRIES, recordStore } from '../lib/recordstore.mjs';
import { serviceReadRecords, serviceWriteRecord } from '../lib/stateservice.mjs';
import { Fail } from '../lib/util.mjs';
import { config, ctxFor, fakeGitHub, makeRepo, productFiles } from './helpers.mjs';
import { makeClock } from './sim/product.mjs';
import { simStore } from './sim/store.mjs';
import { memoryStore } from './usesservice.mjs';

const CFG = { state: { url: 'https://svc.example', product: 'proddy' } };
const product = (svc = simStore({ clock: makeClock(), product: 'proddy' })) => {
  const root = makeRepo({ ...productFiles(), 'process.json': config(CFG) });
  const machine = () => ctxFor(root, fakeGitHub(), { serviceCall: svc.call });
  const work = () => serviceReadRecords(CFG, { call: svc.call }).records['waiting-work']?.data?.work;
  const file = (v) => { const f = join(mkdtempSync(join(tmpdir(), 'p4-cas-')), 'r.json'); writeFileSync(f, JSON.stringify(v)); return f; };
  return { svc, machine, work, file };
};
const add = (...entries) => (had) => ({ ...had, work: [...(had.work || []), ...entries] });

test('the simulator\'s store answers a record write as the Worker does: versions on a read, a base taken or refused (409, the present version), no base as before', () => {
  const { svc } = product();
  const opt = { call: svc.call };
  let got;
  serviceWriteRecord(CFG, 'waiting-work', { work: [1] }, '', { ...opt, took: (a) => { got = a; } });
  const one = serviceReadRecords(CFG, opt).records['waiting-work'];
  assert.deepEqual([one.seq, one.at, one.by], [got.seq, got.at, null]);
  assert.deepEqual(svc.call(CFG, '/p/proddy/records'), { 'waiting-work': { data: { work: [1] }, words: '' } }, 'the plain read is as before');
  serviceWriteRecord(CFG, 'waiting-work', { work: [1, 2] }, '', { ...opt, prev: one, base: one.seq });
  assert.throws(() => serviceWriteRecord(CFG, 'waiting-work', { work: [1, 3] }, '', { ...opt, prev: one, base: one.seq }), (e) => {
    assert.ok(e instanceof Fail);
    assert.deepEqual({ ...e.conflict, error: null, at: null }, { error: null, conflict: true, record: 'waiting-work', base: one.seq, seq: one.seq + 1, at: null, by: null });
    assert.match(e.message, /^the waiting-work record changed since it was read \(at 2026-12-01T09:00:00Z\); nothing is written$/);
    return true;
  });
  assert.throws(() => serviceWriteRecord(CFG, 'lanes', {}, '', { ...opt, base: 'x' }), /answered 400/);
  serviceWriteRecord(CFG, 'waiting-work', { work: [] }, '', { ...opt, prev: one }); // no base
  assert.deepEqual(serviceReadRecords(CFG, opt).records['waiting-work'].data, { work: [] });
  // a record never written is version 0: the first of two writers that both read none is taken, the second refused
  serviceWriteRecord(CFG, 'round', { round: 1 }, '', { ...opt, base: 0 });
  assert.throws(() => serviceWriteRecord(CFG, 'round', { round: 2 }, '', { ...opt, base: 0 }), (e) => e.conflict?.seq > 0);
});

test('two commands change one record at once: each makes its change to the record as it stands, and both changes stand', () => {
  const { svc, machine, work } = product();
  const a = recordStore(machine().ctx);
  const b = recordStore(machine().ctx);
  a.update('waiting-work', add('seed'));
  // a has read the record (as `open --module` reads it at its start); b writes; a's write is refused once and made again
  const first = a.readRecords();
  b.update('waiting-work', add('b1', 'b2'));
  a.update('waiting-work', (had) => ({ ...had, work: [...had.work.filter((w) => w !== 'seed'), 'a1'] }), { first });
  assert.deepEqual(work(), ['b1', 'b2', 'a1']);
  // b's write lands between a's own read and write, inside update
  const { ctx } = machine();
  let once = 0;
  ctx.serviceCall = (cfg, path, o = {}) => { if (o.method === 'POST' && !once) { once = 1; b.update('waiting-work', add('b3')); } return svc.call(cfg, path, o); };
  recordStore(ctx).update('waiting-work', add('a2'));
  assert.deepEqual(work(), ['b1', 'b2', 'a1', 'b3', 'a2']);
  // a change that finds nothing to do writes nothing
  const calls = svc.o.calls;
  assert.equal(a.update('waiting-work', () => null).data, null);
  assert.equal(svc.o.calls, calls + 1, 'one read, no write');
});

test('a record that another writer changes at every try: the command gives up after its bound, plainly, and its change is not written', () => {
  const { svc, machine, work } = product();
  const other = recordStore(machine().ctx);
  other.update('waiting-work', add('seed'));
  const { ctx } = machine();
  let n = 0;
  ctx.serviceCall = (cfg, path, o = {}) => { if (o.method === 'POST') { n += 1; other.update('waiting-work', add(`other${n}`)); } return svc.call(cfg, path, o); };
  assert.throws(() => recordStore(ctx).update('waiting-work', add('mine'), { did: 'opened pull request 9 for orders' }), (e) => e instanceof Fail
    && e.message === `opened pull request 9 for orders, but the waiting-work record was changed by another writer at each of ${RECORD_TRIES} tries to write it; this command's change to it is not written; run the same command again`);
  assert.equal(n, RECORD_TRIES);
  assert.deepEqual(work(), ['seed', ...Array.from({ length: RECORD_TRIES }, (_, i) => `other${i + 1}`)]);
});

test('state write: a copy read before another write is refused, by the read made as it is run or by the store where the write lands in between; stop is written whole; a store from before versions is written as before', () => {
  const { svc, machine, work, file } = product();
  const arch = machine();
  const tool = recordStore(machine().ctx);
  tool.update('waiting-work', add('seed'));
  tool.update('standing-notes', () => ({ notes: [] }));
  stateRead(arch.ctx, [], {}); // every record printed is remembered
  tool.update('waiting-work', add('notice'));
  const refused = /waiting-work is not written: the record changed since you read it \(at 2026-12-01T09:00:00Z\)\. Read it again \(p4 state read waiting-work\), make your change to that copy, and write it\.$/;
  assert.throws(() => stateWrite(arch.ctx, 'waiting-work', { _: [], from: file({ work: ['seed', 'flaw'] }) }), refused);
  assert.deepEqual(work(), ['seed', 'notice']);
  // read again; the other write lands after state write's own read: the store refuses it, the same words
  stateRead(arch.ctx, ['waiting-work'], {});
  const call = arch.ctx.serviceCall;
  let once = 0;
  arch.ctx.serviceCall = (cfg, path, o = {}) => { if (o.body?.kind === 'record.put' && !once) { once = 1; tool.update('waiting-work', add('notice2')); } return call(cfg, path, o); };
  assert.throws(() => stateWrite(arch.ctx, 'waiting-work', { _: [], from: file({ work: ['seed', 'notice', 'flaw'] }) }), refused);
  arch.ctx.serviceCall = call;
  assert.deepEqual(work(), ['seed', 'notice', 'notice2']);
  stateRead(arch.ctx, ['waiting-work'], {});
  assert.equal(stateWrite(arch.ctx, 'waiting-work', { _: [], from: file({ work: ['seed', 'notice', 'notice2', 'flaw'] }) }), 0);
  assert.deepEqual(work(), ['seed', 'notice', 'notice2', 'flaw']);
  // a record the session read and no one changed since is written, however long ago it read it
  assert.equal(stateWrite(arch.ctx, 'standing-notes', { _: [], from: file({ notes: [{ kind: 'slot-number', number: 4, written: '2026-12-01T09:00Z', words: 'Instruction: four' }] }) }), 0);
  // the stop record is the owner's present word, never an edited copy: written whole though it changed since it was read
  serviceWriteRecord(CFG, 'stop', { stopped: true, words: 'Instruction: stop' }, '', { call: svc.call });
  stateRead(arch.ctx, ['stop'], {});
  serviceWriteRecord(CFG, 'stop', { stopped: false }, '', { call: svc.call });
  assert.equal(stateWrite(arch.ctx, 'stop', { _: [], from: file({ stopped: true, words: 'Instruction: stop all work' }) }), 0);
  assert.equal(serviceReadRecords(CFG, { call: svc.call }).records.stop.data.words, 'Instruction: stop all work');

  // a store from before versions: nothing is remembered, no base is sent, the write is taken as it always was
  const old = memoryStore({ product: 'proddy' });
  old.o.noVersions = true;
  const p = product(old);
  const m = p.machine();
  serviceWriteRecord(CFG, 'lanes', { lanes: [] }, '', { call: old.call });
  stateRead(m.ctx, [], {});
  serviceWriteRecord(CFG, 'lanes', { lanes: [{ name: 'ux', session: null, live: true }] }, '', { call: old.call });
  assert.equal(stateWrite(m.ctx, 'lanes', { _: [], from: p.file({ lanes: [] }) }), 0);
  assert.equal(old.posted.at(-1).base, undefined);
  recordStore(m.ctx).update('lanes', () => ({ lanes: [1] }));
  assert.equal(old.posted.at(-1).base, undefined);
});

// The cases a hand write meets across separate commands: each `p4` command is its own run, and what carries a read to a later
// write is the machine's reads file (recordstore.mjs READS_FILE), here one shared file per test.
const run = (root, svc, readsFile, over = {}) => ctxFor(root, fakeGitHub(), { serviceCall: svc.call, readsFile, ...over }).ctx;
const versionOf = (svc, key) => serviceReadRecords(CFG, { call: svc.call }).records[key]?.seq ?? 0;

test('state write, across separate commands: a record never read and never written is written with no base; one read absent is written at version 0, and refused once another made it', () => {
  const { svc, file } = product();
  const root = makeRepo({ ...productFiles(), 'process.json': config(CFG) });
  const readsFile = join(mkdtempSync(join(tmpdir(), 'p4-reads-')), 'reads.json');
  const posted = [];
  const watch = (c) => ({ ...c, serviceCall: (cfg, path, o = {}) => { if (o.method === 'POST') posted.push(o.body); return svc.call(cfg, path, o); } });
  // never read, never written: no base, taken
  assert.equal(stateWrite(watch(run(root, svc, readsFile)), 'lanes', { _: [], from: file({ lanes: [] }) }), 0);
  assert.equal(posted.at(-1).base, undefined);
  // read while absent (version 0), in one command; written in the next: base 0, taken
  stateRead(run(root, svc, readsFile), ['handover-arch'], {});
  assert.equal(stateWrite(watch(run(root, svc, readsFile)), 'handover-arch', { _: [], from: file({ next: 'a' }) }), 0);
  assert.equal(posted.at(-1).base, 0);
  // read while absent; another writer makes it before the write: refused, nothing written
  stateRead(run(root, svc, readsFile), ['handover-watcher'], {});
  serviceWriteRecord(CFG, 'handover-watcher', { next: 'theirs' }, '', { call: svc.call });
  assert.throws(() => stateWrite(run(root, svc, readsFile), 'handover-watcher', { _: [], from: file({ next: 'mine' }) }), /handover-watcher is not written: the record changed since you read it/);
  assert.deepEqual(serviceReadRecords(CFG, { call: svc.call }).records['handover-watcher'].data, { next: 'theirs' });
});

test('state write --create: the records it makes are no change since a read, so a write in the same command is taken', () => {
  const { svc, file } = product();
  const root = makeRepo({ ...productFiles(), 'process.json': config(CFG) });
  const readsFile = join(mkdtempSync(join(tmpdir(), 'p4-reads-')), 'reads.json');
  stateRead(run(root, svc, readsFile), ['waiting-work'], {}); // read before the records exist: version 0 remembered
  assert.equal(stateWrite(run(root, svc, readsFile), 'waiting-work', { _: [], create: true, from: file({ work: ['first'] }) }), 0);
  assert.deepEqual(serviceReadRecords(CFG, { call: svc.call }).records['waiting-work'].data, { work: ['first'] });
});

test('state write: a read remembered by one command is the base of a write in a later one; another checkout or role on the same machine keeps its own', () => {
  const { svc, file } = product();
  const root = makeRepo({ ...productFiles(), 'process.json': config(CFG) });
  const other = makeRepo({ ...productFiles(), 'process.json': config(CFG) });
  const readsFile = join(mkdtempSync(join(tmpdir(), 'p4-reads-')), 'reads.json');
  serviceWriteRecord(CFG, 'waiting-work', { work: ['seed'] }, '', { call: svc.call });
  stateRead(run(root, svc, readsFile, { role: 'arch' }), ['waiting-work'], {}); // ARCH's copy: ['seed']
  serviceWriteRecord(CFG, 'waiting-work', { work: ['seed', 'notice'] }, '', { call: svc.call, prev: { data: { work: ['seed'] } } });
  // a second session on this machine, another checkout, reads the newer record: ARCH's memory is not moved by it
  stateRead(run(other, svc, readsFile, { role: 'arch' }), ['waiting-work'], {});
  // nor by another role in ARCH's own checkout
  stateRead(run(root, svc, readsFile, { role: 'coordinator' }), ['waiting-work'], {});
  assert.throws(() => stateWrite(run(root, svc, readsFile, { role: 'arch' }), 'waiting-work', { _: [], from: file({ work: ['seed', 'flaw'] }) }), /waiting-work is not written/);
  assert.deepEqual(serviceReadRecords(CFG, { call: svc.call }).records['waiting-work'].data, { work: ['seed', 'notice'] });
  // the other checkout, which read the record as it stands, writes
  assert.equal(stateWrite(run(other, svc, readsFile, { role: 'arch' }), 'waiting-work', { _: [], from: file({ work: ['seed', 'notice', 'flaw'] }) }), 0);
});

test('state write run again after its answer was lost: the store holds that write already, so the re-run is taken and writes nothing more', () => {
  const { svc, file } = product();
  const root = makeRepo({ ...productFiles(), 'process.json': config(CFG) });
  const readsFile = join(mkdtempSync(join(tmpdir(), 'p4-reads-')), 'reads.json');
  serviceWriteRecord(CFG, 'waiting-work', { work: ['seed'] }, '', { call: svc.call });
  stateRead(run(root, svc, readsFile), ['waiting-work'], {});
  const f = file({ work: ['seed', 'flaw'] });
  const lossy = run(root, svc, readsFile);
  lossy.serviceCall = (cfg, path, o = {}) => {
    const answer = svc.call(cfg, path, o);
    if (o.body?.kind === 'record.put') { const e = new Error('the state service did not answer'); e.unreachable = true; throw e; }
    return answer;
  };
  assert.throws(() => stateWrite(lossy, 'waiting-work', { _: [], from: f }), /did not record the waiting-work record/);
  const at = versionOf(svc, 'waiting-work');
  assert.equal(stateWrite(run(root, svc, readsFile), 'waiting-work', { _: [], from: f }), 0);
  assert.equal(versionOf(svc, 'waiting-work'), at, 'no second write');
  // and the copy is now this session's: a further change from it is taken with no read between
  assert.equal(stateWrite(run(root, svc, readsFile), 'waiting-work', { _: [], from: file({ work: ['seed', 'flaw', 'two'] }) }), 0);
});

test('the GitHub backend: no versions, nothing remembered, every write as before (update reads and writes once, state write names no base)', () => {
  const root = makeRepo(productFiles());
  const gh = fakeGitHub();
  const readsFile = join(mkdtempSync(join(tmpdir(), 'p4-reads-')), 'reads.json');
  const { ctx } = ctxFor(root, gh, { readsFile });
  const f = (v) => { const p = join(mkdtempSync(join(tmpdir(), 'p4-cas-')), 'r.json'); writeFileSync(p, JSON.stringify(v)); return p; };
  assert.equal(stateWrite(ctx, 'waiting-work', { _: [], create: true, from: f({ work: ['seed'] }) }), 0);
  stateRead(ctx, [], {});
  const store = recordStore(ctx);
  assert.equal(store.versioned(store.readRecords().records), false);
  store.update('waiting-work', add('tool'));
  // a hand write from the copy read before the tool's write: the GitHub backend has no version, so it is taken (as today)
  assert.equal(stateWrite(ctx, 'waiting-work', { _: [], from: f({ work: ['seed', 'hand'] }) }), 0);
  assert.deepEqual(store.readRecords().records['waiting-work'].data, { work: ['seed', 'hand'] });
  assert.throws(() => readFileSync(readsFile), /ENOENT/, 'nothing remembered');
});
