// The bulk move of the modules' uses data into the store (build-plan redesign PR 11, migrate.mjs usesMigrate): one run, at the
// tranche tip, sends each module's uses file as its current rows, those that differ from the store's (a write not recorded
// fails the run, to be run again), and (with --write-copies) writes the copies file of each module whose uses file holds
// hand-written copies and has none yet, so the uses file stays byte for byte the same. The fake service keeps the rows with
// the service's own table code (usesservice.mjs).
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { copiesText, usesMigrate } from '../lib/migrate.mjs';
import { loadTree } from '../lib/notice/model.mjs';
import { usesData } from '../lib/usescmd.mjs';
import { authoredCopies, readUses, usesText } from '../lib/usesfile.mjs';
import { entryRows, fileOf } from '../../service/src/usesrows.mjs';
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

// the store's current uses of a module, put together from its rows; and the same of a uses file
const held = (svc, m) => { const r = svc.call(null, `/p/migry/uses/of?modules=${m}`); return r.none.includes(m) ? null : fileOf(m, r.rows); };
const asRows = (d) => fileOf(d.module, entryRows(d));
const puts = (svc, from = 0) => svc.posted.slice(from).filter((e) => e.route === '/uses/put');

test('uses migrate sends every module\'s uses at the tranche tip as its current rows; a re-run sends nothing; a changed one sends the rows that changed', () => {
  const root = product();
  assert.deepEqual(readUses(root, 'u').copies, [COPY], 'the uses file carries the hand-written copy');
  const svc = store();
  const r1 = run(root, svc);
  assert.equal(r1.code, 0, r1.out.join('\n'));
  assert.deepEqual(puts(svc).map((e) => [e.body.module, e.body.line]), [['p', ''], ['u', ''], ['w', '']]);
  for (const m of ['p', 'u', 'w']) assert.deepEqual(held(svc, m), asRows(readUses(root, m)), m);
  assert.ok(r1.out.some((l) => /^uses: 3 module\(s\) sent \(\d+ row\(s\) written\), 0 held already$/.test(l)), r1.out.join('\n'));
  assert.ok(r1.out.some((l) => /copies files: 0 written, 2 skipped .*1 to write with --write-copies \(u\)/.test(l)), r1.out.join('\n'));
  assert.ok(!existsSync(join(root, 'process/modules/u.copies.json')), 'nothing written without --write-copies');
  // a re-run: the store holds every row, so nothing is sent again
  const n = svc.posted.length;
  const r2 = run(root, svc);
  assert.equal(r2.code, 0);
  assert.equal(svc.posted.length, n);
  assert.ok(r2.out.some((l) => /^uses: 0 module\(s\) sent \(0 row\(s\) written\), 3 held already$/.test(l)), r2.out.join('\n'));
  // w's uses file changes at a new tip (a use gains a place): w alone is sent, that one row
  const wUses = readUses(root, 'w');
  const more = { ...wUses, uses: wUses.uses.map((u, i) => (i ? u : { ...u, where: [...u.where, { file: 'src/w/more.mjs', side: 'code', line: 9 }] })) };
  commit(root, { 'process/modules/w.uses.json': usesText(more) });
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  const r4 = run(root, svc);
  assert.equal(r4.code, 0);
  assert.deepEqual(puts(svc, n).map((e) => [e.body.module, e.body.put.length, e.body.del.length]), [['w', 1, 0]]);
  assert.deepEqual(held(svc, 'w'), asRows(more));
  assert.ok(r4.out.some((l) => /^uses: 1 module\(s\) sent \(1 row\(s\) written\), 2 held already$/.test(l)), r4.out.join('\n'));
});

// The cleanup of the superseded whole-block projections (PR 9's uses.projected, the owner's request of 6 Dec 2026): retired by
// a tombstone once the module is held as rows, key and stored hash kept.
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
  assert.ok(r.out.includes('uses: 3 module(s) to send'), r.out.join('\n'));
});

test('uses migrate stops at an outage and fails, nothing spooled, to be run again (decision 6); a refusal fails it too', () => {
  const root = product();
  clearSpool('migry');
  const svc = store();
  svc.o.down = true;
  const { ctx } = ctxFor(root, fakeGitHub(), { serviceCall: svc.call });
  const slept = []; ctx.wait = (ms) => slept.push(ms);
  assert.throws(() => usesMigrate(ctx, { _: [] }), (e) => e.notRecorded && /did not record the uses of p, u, w .*run the same command again once the store answers/.test(e.message));
  assert.deepEqual(readSpool('migry'), []);
  // run again once the service answers: every module is sent
  svc.o.down = false;
  const back = run(root, svc);
  assert.equal(back.code, 0);
  for (const m of ['p', 'u', 'w']) assert.deepEqual(held(svc, m), asRows(readUses(root, m)), m);
  // a service that refuses (one too old): the run fails, naming the refusal
  const old = store();
  old.o.noUses = true;
  assert.throws(() => run(root, old), /refused the uses of p, u, w/);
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

test('uses rows: ARCH\'s step asked of the store until it is done, where it stands printed each time', async () => {
  const { usesRowsMove } = await import('../lib/migrate.mjs');
  const root = product();
  const answers = [{ form: 'moving', modules: 2, rows: 40, left: 1 }, { form: 'rows', done: true, modules: 3, rows: 61 }];
  const asked = [];
  const call = (cfg, path, o) => { asked.push(`${o.method} ${path}`); return answers.shift(); };
  const { ctx, out } = ctxFor(root, fakeGitHub(), { serviceCall: call });
  ctx.wait = () => {};
  assert.equal(usesRowsMove(ctx), 0);
  assert.deepEqual(asked, ['POST /p/migry/uses/move', 'POST /p/migry/uses/move']);
  assert.deepEqual(out, ['uses rows (migry): 2 module(s) moved to plain rows, 40 row(s) written; 1 module(s) still held as sets',
    'uses rows (migry): the uses are plain rows (3 module(s), 61 row(s)); the set tables are dropped']);
});
