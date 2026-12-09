// The bulk move of the converted modules' uses data into the store (build-plan redesign PR 11, migrate.mjs usesMigrate):
// one run, at the tranche tip, sends each module's uses file as uses.projected under the merge path's natural key (a set not
// recorded fails the run, to be run again), and (with --write-copies) writes the copies file of each module whose uses file
// holds hand-written copies and has none yet, so the uses file stays byte for byte the same. Since the owner's Decision C a module's uses go as its uses set
// (bounded slices of rows and a header), and the superseded whole-block projections are retired by tombstones. The fake
// service folds the events through the service's own reducer and keeps the rows with its own table code (usesservice.mjs).
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { copiesText, usesMigrate } from '../lib/migrate.mjs';
import { loadTree } from '../lib/notice/model.mjs';
import { usesData } from '../lib/usescmd.mjs';
import { authoredCopies, readUses, usesText } from '../lib/usesfile.mjs';
import { readerPin, usesSet } from '../lib/usesstore.mjs';
import { memoryStore } from './usesservice.mjs';
import { clearSpool, readSpool } from '../lib/spool.mjs';
import { git } from '../lib/util.mjs';
import { commit, config, ctxFor, fakeGitHub, makeRepo } from './helpers.mjs';
import { withUsesFiles } from './usesfiles.mjs';

process.env.P4_SPOOL_DIR = mkdtempSync(join(tmpdir(), 'p4-usesmigrate-spool-'));

const STATE = { state: { url: 'https://svc.example', product: 'migry' } };
const READER = { language_reader: { name: 'typescript', version: '5.6.3', source: ['**/*.mjs'] } };

const store = () => memoryStore({ product: 'migry' });

// Three converted modules: u copies p's LIMIT into a JSON file by hand (its uses file carries the copy, as every uses file
// written before PR 9 does, with no copies file yet); p and w hold none.
const COPY = { provider: 'p', item: 'LIMIT', file: 'test/u/limits.json', pointer: '/max' };
const entry = (name) => ({ name, files: [`src/${name}/`], tests: [`test/${name}/`], public: [`src/${name}/index.mjs`] });
function product(over = {}) {
  const files = withUsesFiles({
    'process.json': config({ ...READER, ...STATE, ...over }),
    'process/modules/order.txt': 'p\nu\nw\n',
    'process/modules/p.json': entry('p'),
    'process/modules/u.json': entry('u'),
    'process/modules/w.json': entry('w'),
    'process/modules/u.copies.json': [COPY],
    'src/p/index.mjs': '/** @type {number} */\nexport const LIMIT = 5;\n',
    'src/u/index.mjs': "import { LIMIT } from '../p/index.mjs';\n/** @returns {number} */\nexport function max() { return LIMIT; }\n",
    'src/w/index.mjs': "import { LIMIT } from '../p/index.mjs';\n/** @returns {number} */\nexport const twice = () => LIMIT * 2;\n",
    'test/u/limits.json': '{ "max": 7 }\n',
  });
  delete files['process/modules/u.copies.json'];
  for (const f of Object.keys(files)) if (f.endsWith('.uses.json')) files[f] = usesText(files[f]); // as the tool writes them
  const root = makeRepo(files);
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  return root;
}
const tipOf = (root) => git(['rev-parse', 'main'], { cwd: root });
const run = (root, svc, a = {}) => { const { ctx, out } = ctxFor(root, fakeGitHub(), { serviceCall: svc.call }); return { code: usesMigrate(ctx, { _: [], ...a }), out }; };

const setKeys = (root, tip, m) => usesSet(root, { process_folder: 'process/' }, tip, m).events.map((e) => e.key);
// main's line (U3): each module's file at main as its set on the branch `main`
const mainKeys = (root, main, m) => usesSet(root, { process_folder: 'process/' }, main, m, { branch: 'main' }).events.map((e) => e.key);

test('uses migrate sends every module\'s uses set at the tranche tip, once, under natural keys; a re-run collapses; a changed one is sent as new', () => {
  const root = product();
  const tip = tipOf(root);
  assert.deepEqual(readUses(root, 'u').copies, [COPY], 'the uses file carries the hand-written copy');
  const svc = store();
  const r1 = run(root, svc);
  assert.equal(r1.code, 0, r1.out.join('\n'));
  assert.deepEqual(svc.posted.map((e) => e.key), [...['p', 'u', 'w'].flatMap((m) => setKeys(root, tip, m)), ...['p', 'u', 'w'].flatMap((m) => mainKeys(root, tip, m))]);
  for (const m of ['p', 'u', 'w']) {
    const head = svc.posted.find((e) => e.kind === 'uses.set' && e.body.module === m).body;
    assert.equal(head.commit, tip);
    assert.equal(head.reader_version, readerPin());
    assert.equal(head.blob, git(['rev-parse', `${tip}:process/modules/${m}.uses.json`], { cwd: root }));
    // the store's rows put together again are the uses file, exactly
    const whole = svc.call(null, `/p/migry/uses/module?modules=${m}&whole=on`);
    assert.equal(usesText(whole.files[m]), readFileSync(join(root, `process/modules/${m}.uses.json`), 'utf8'));
  }
  assert.deepEqual(Object.keys(svc.s.uses_index).sort(), ['p', 'u', 'w']);
  assert.ok(Object.values(svc.s.uses_index).every((e) => e.complete && e.commit === tip));
  assert.ok(r1.out.some((l) => /^uses sets: 3 sent \(\d+ slice\(s\)\), 0 duplicate, 0 not sent, 0 failed$/.test(l)), r1.out.join('\n'));
  assert.ok(r1.out.some((l) => /copies files: 0 written, 2 skipped .*1 to write with --write-copies \(u\)/.test(l)), r1.out.join('\n'));
  assert.ok(!existsSync(join(root, 'process/modules/u.copies.json')), 'nothing written without --write-copies');
  // a re-run: the store holds each at the same uses file, so nothing is sent again
  const n = svc.posted.length;
  const r2 = run(root, svc);
  assert.equal(r2.code, 0);
  assert.equal(svc.posted.length, n);
  assert.ok(r2.out.some((l) => /^uses sets: 0 sent \(0 slice\(s\)\), 3 duplicate/.test(l)), r2.out.join('\n'));
  // ... and where the index cannot be read, the natural keys collapse every event in the service (all duplicates)
  svc.o.noUses = true;
  const r3 = run(root, svc);
  assert.equal(r3.code, 0);
  assert.equal(svc.posted.length, n);
  assert.ok(r3.out.some((l) => /^uses sets: 0 sent \(\d+ slice\(s\)\), 3 duplicate, 0 not sent, 0 failed$/.test(l)), r3.out.join('\n'));
  svc.o.noUses = false;
  // w's uses file changes at a new tip: w alone is sent, under the new commit, and the store's current set is it — as a
  // change against the set the store holds (here only its header changes: no row is added or removed, so no slice goes)
  const wUses = readUses(root, 'w');
  const wHeld = { ...svc.s.uses_index.w };
  const wSet = wHeld.set;
  const tip2 = commit(root, { 'process/modules/w.uses.json': usesText({ ...wUses, written: { commit: 'f'.repeat(40), tool: 'x' } }) });
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  const r4 = run(root, svc);
  assert.equal(r4.code, 0);
  const change = usesSet(root, { process_folder: 'process/' }, tip2, 'w', { held: wHeld });
  assert.ok(change.delta);
  assert.deepEqual(svc.posted.slice(n).map((e) => e.key), change.events.map((e) => e.key));
  assert.deepEqual(svc.posted.slice(n).map((e) => [e.kind, e.body.base, e.body.slices]), [['uses.set', wSet, 0]]);
  assert.equal(svc.s.uses_index.w.commit, tip2);
  assert.deepEqual(svc.s.uses_index.w.chain, [wSet], 'the set it was formed from is kept');
  assert.equal(svc.s.uses_index.u.commit, tip);
  assert.equal(usesText(svc.call(null, '/p/migry/uses/module?modules=w&whole=on').files.w), readFileSync(join(root, 'process/modules/w.uses.json'), 'utf8'));
  assert.ok(r4.out.some((l) => /^uses sets: 1 sent/.test(l)), r4.out.join('\n'));
  assert.ok(r4.out.some((l) => /^1 of them sent as changes against the store's sets \(\d+ bytes; whole, \d+\)$/.test(l)), r4.out.join('\n'));
  // a re-run: all duplicates, nothing sent
  const n4 = svc.posted.length;
  const r5 = run(root, svc);
  assert.equal(svc.posted.length, n4);
  assert.ok(r5.out.some((l) => /^uses sets: 0 sent \(0 slice\(s\)\), 3 duplicate/.test(l)), r5.out.join('\n'));
  // the superseded set's rows are gone from the store's tables; only the current sets' remain
  assert.deepEqual(svc.tables().current.map((x) => x.module), ['p', 'u', 'w']);
  // (and main's line, U3: each module's set on main, a set of its own kept while main keeps it)
  assert.ok(svc.tables().rows.every((r) => r.sid === svc.s.uses_index[r.module].set || r.sid === svc.s.uses_branch.main[r.module].set));
  assert.ok(!svc.tables().rows.some((r) => r.sid === wSet), 'the superseded set of w is gone');
  assert.deepEqual(Object.keys(svc.s.uses_branch.main).sort(), ['p', 'u', 'w']);
});

// The cleanup of the superseded whole-block projections (PR 9's uses.projected, the owner's request of 6 Dec 2026): retired by
// a tombstone once the module is held as rows, key and stored hash kept.
test('uses migrate retires the superseded whole-block projections: a tombstone per block, idempotent, refused without a complete set; a replay of the old event is still a duplicate; a refold gives the same state', () => {
  const root = product();
  const tip = tipOf(root);
  const svc = store();
  // the earlier migration's blocks (PR 11): one per module, at the tip, as they were sent
  const old = {};
  for (const m of ['p', 'u', 'w']) {
    old[m] = { key: `uses.projected:${m}:${tip}:${readerPin()}`, kind: 'uses.projected', body: { module: m, commit: tip, reader_version: readerPin(), blob: git(['rev-parse', `${tip}:process/modules/${m}.uses.json`], { cwd: root }), uses: readUses(root, m) } };
    svc.call(null, '/p/migry/events', { method: 'POST', body: old[m] });
  }
  const bytesOf = () => svc.log.reduce((t, e) => t + e.body.length, 0);
  // no module is held as rows yet: the service refuses to retire any block
  assert.throws(() => svc.call(null, '/p/migry/uses/retire', { method: 'POST', body: { modules: ['p', 'u', 'w'] } }), /409/);
  const stateBefore = JSON.parse(JSON.stringify(svc.s.uses_projected));
  const before = bytesOf();
  const r = run(root, svc);
  assert.equal(r.code, 0, r.out.join('\n'));
  const line = r.out.find((l) => /superseded block\(s\) retired/.test(l));
  const freed = Number(/^3 superseded block\(s\) retired \((\d+) bytes freed\)$/.exec(line ?? '')?.[1]);
  assert.ok(freed > 0, r.out.join('\n'));
  // each block's body is now a tombstone naming the set's commit; the bytes freed are the log's
  for (const m of ['p', 'u', 'w']) {
    const e = svc.log.find((x) => x.key === old[m].key);
    assert.deepEqual(JSON.parse(e.body), { module: m, commit: tip, reader_version: readerPin(), blob: old[m].body.blob, superseded_by: tip, had_uses: true });
  }
  const sliced = svc.log.filter((e) => e.kind !== 'uses.projected').reduce((t, e) => t + e.body.length, 0);
  assert.equal(before + sliced - bytesOf(), freed);
  // a replay of the old event (the spool, an import) still collapses on its key: the stored hash is the old body's
  assert.equal(svc.call(null, '/p/migry/events', { method: 'POST', body: old.u }).duplicate, true);
  // the fold reads the tombstones as the blocks: a refold gives the same state, the uses rows' tables included
  const s1 = JSON.parse(JSON.stringify(svc.s)); const t1 = svc.tables();
  svc.refold();
  assert.deepEqual(JSON.parse(JSON.stringify(svc.s)), s1);
  assert.deepEqual(svc.tables(), t1);
  assert.deepEqual(svc.s.uses_projected, stateBefore);
  // a re-run retires nothing more
  const again = run(root, svc);
  assert.ok(again.out.includes('0 superseded block(s) retired (0 bytes freed)'), again.out.join('\n'));
  // a module with no complete set is refused by name; the others are retired
  const part = svc.call(null, '/p/migry/uses/retire', { method: 'POST', body: { modules: ['u', 'nobody'] } });
  assert.deepEqual(part.refused, ['nobody']);
  assert.equal(part.retired, 0);
});

test('uses migrate --write-copies writes a copies file only where one is needed, and every uses file stays byte for byte the same', () => {
  const root = product();
  const svc = store();
  const usesBefore = Object.fromEntries(['p', 'u', 'w'].map((m) => [m, readFileSync(join(root, `process/modules/${m}.uses.json`), 'utf8')]));
  const copiesBefore = authoredCopies(root, 'u');
  const r = run(root, svc, { 'write-copies': true });
  assert.equal(r.code, 0, r.out.join('\n'));
  assert.ok(r.out.some((l) => l.startsWith('copies files: 1 written (u), 2 skipped (0 already have one, 2 hold no hand-written copies)')), r.out.join('\n'));
  // only u's copies file, holding the uses file's copies as they are
  assert.deepEqual(git(['status', '--porcelain'], { cwd: root }).split('\n'), ['?? process/modules/u.copies.json']);
  assert.equal(readFileSync(join(root, 'process/modules/u.copies.json'), 'utf8'), copiesText([COPY]));
  assert.deepEqual(authoredCopies(root, 'u'), copiesBefore);
  // each uses file, written afresh from the code and the copies' authored home, is the one the module already has
  const tree = loadTree(root);
  for (const m of ['p', 'u', 'w']) assert.equal(usesText(usesData(tree, m, 'test')), usesBefore[m], m);
  // a re-run writes nothing more
  const again = run(root, svc, { 'write-copies': true });
  assert.ok(again.out.some((l) => l.startsWith('copies files: 0 written, 3 skipped (1 already have one, 2 hold no hand-written copies)')), again.out.join('\n'));
  // a `p4 branch` work branch (an empty first commit on the tip) has the tip's files: the write runs there
  git(['commit', '-q', '--allow-empty', '-m', 'Start work/copies'], { cwd: root });
  assert.equal(run(root, svc, { 'write-copies': true }).code, 0);
  // the checkout's files must be the tip's to write into it
  commit(root, { 'notes.txt': 'x\n' });
  assert.throws(() => run(root, svc, { 'write-copies': true }), /must be tranche's tip/);
});

test('uses migrate --dry-run sends and writes nothing, and says what a run would do', () => {
  const root = product();
  const svc = store();
  const r = run(root, svc, { 'dry-run': true, 'write-copies': true });
  assert.equal(r.code, 0);
  assert.equal(svc.posted.length, 0);
  assert.ok(!svc.calls.some((c) => c.startsWith('POST')), svc.calls.join('\n'));
  assert.equal(git(['status', '--porcelain'], { cwd: root }), '');
  assert.ok(r.out.some((l) => /dry run, nothing sent or written/.test(l)));
  assert.ok(r.out.some((l) => l.startsWith('copies files: 1 to write (u)')), r.out.join('\n'));
  assert.ok(r.out.includes('uses sets: 3 to send, 0 already held'), r.out.join('\n'));
});

test('uses migrate stops at an outage and fails, nothing spooled, to be run again (decision 6); a refusal is a failure (exit 1)', () => {
  const root = product();
  const tip = tipOf(root);
  clearSpool('migry');
  const svc = store();
  svc.o.down = true;
  const { ctx, out } = ctxFor(root, fakeGitHub(), { serviceCall: svc.call });
  const slept = []; ctx.sleep = (ms) => slept.push(ms);
  assert.throws(() => usesMigrate(ctx, { _: [] }), (e) => e.notRecorded && /did not record 3 uses set\(s\) .*run the same command again once the store answers/.test(e.message));
  assert.deepEqual(readSpool('migry'), []);
  assert.deepEqual(slept, [5000, 10000, 20000, 40000], 'a send that does not answer is waited on and sent again, four times');
  assert.equal(svc.calls.filter((c) => c.startsWith('POST')).length, 5, 'once the service cannot be reached after the waits, the rest are not tried');
  assert.ok(out.some((l) => /^uses sets: 0 sent \(\d+ slice\(s\)\), 0 duplicate, 3 not sent, 0 failed$/.test(l)), out.join('\n'));
  assert.ok(!out.some((l) => /retired/.test(l)), 'nothing is retired while the sets are not sent');
  // run again once the service answers: every set is sent
  svc.o.down = false;
  const back = run(root, svc);
  assert.equal(back.code, 0);
  assert.deepEqual(svc.posted.map((e) => e.key), [...['p', 'u', 'w'].flatMap((m) => setKeys(root, tip, m)), ...['p', 'u', 'w'].flatMap((m) => mainKeys(root, tip, m))]);
  assert.ok(back.out.some((l) => /^uses sets: 3 sent \(\d+ slice\(s\)\), 0 duplicate, 0 not sent, 0 failed$/.test(l)), back.out.join('\n'));
  assert.ok(Object.values(svc.s.uses_index).every((e) => e.complete));
  // a service that refuses the kind (one too old): each is a failure, exit 1
  const old = store();
  old.o.refuse = true;
  const bad = run(root, old);
  assert.equal(bad.code, 1);
  assert.ok(bad.out.some((l) => /^uses sets: 0 sent \(0 slice\(s\)\), 0 duplicate, 0 not sent, 3 failed$/.test(l)), bad.out.join('\n'));
  assert.ok(bad.out.some((l) => /^p: its uses set was refused/.test(l)));
  clearSpool('migry');
});

test('uses migrate needs a state service, and says so', () => {
  const root = product({ state: undefined });
  assert.throws(() => run(root, store()), /no state service is configured/);
});

test('uses migrate --write-copies takes back a copies file that would change what a uses file says (exit 1)', () => {
  const root = product();
  // the checkout's uses file says other copies than the tip's: the copies file made from the tip's would change it
  const u = readUses(root, 'u');
  writeFileSync(join(root, 'process/modules/u.uses.json'), usesText({ ...u, copies: [] }));
  const r = run(root, store(), { 'write-copies': true });
  assert.equal(r.code, 1);
  assert.ok(!existsSync(join(root, 'process/modules/u.copies.json')));
  assert.ok(r.out.some((l) => /^u: the copies file would change what its uses file says/.test(l)), r.out.join('\n'));
  assert.ok(r.out.some((l) => /copies files: 0 written, .*1 failed/.test(l)), r.out.join('\n'));
});
