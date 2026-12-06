// The bulk move of the converted modules' uses data into the store (build-plan redesign PR 11, migrate.mjs usesMigrate):
// one run, at the tranche tip, sends each module's uses file as uses.projected under the merge path's natural key, through the
// outage spool, and (with --write-copies) writes the copies file of each module whose uses file holds hand-written copies and
// has none yet, so the uses file stays byte for byte the same. The fake service folds the events through the service's own
// reducer and answers /uses with its own views, as usesstore.test.mjs does.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { initial, apply, validate } from '../../service/src/reducer.mjs';
import { usesIndex, usesRead } from '../../service/src/views.mjs';
import { copiesText, usesMigrate } from '../lib/migrate.mjs';
import { loadTree } from '../lib/notice/model.mjs';
import { usesData } from '../lib/usescmd.mjs';
import { authoredCopies, readUses, usesText } from '../lib/usesfile.mjs';
import { readerPin } from '../lib/usesstore.mjs';
import { clearSpool, readSpool } from '../lib/spool.mjs';
import { git } from '../lib/util.mjs';
import { commit, config, ctxFor, fakeGitHub, makeRepo } from './helpers.mjs';
import { withUsesFiles } from './usesfiles.mjs';

process.env.P4_SPOOL_DIR = mkdtempSync(join(tmpdir(), 'p4-usesmigrate-spool-'));

const STATE = { state: { url: 'https://svc.example', product: 'migry' } };
const READER = { language_reader: { name: 'typescript', version: '5.6.3', source: ['**/*.mjs'] } };

// A state service in memory, its events folded by the service's reducer and /uses answered by its views.
function store() {
  const s = initial();
  const log = new Map(); const keys = new Map(); const posted = []; const calls = [];
  const o = { down: false, noUses: false, refuse: false };
  const call = (_cfg, path, { method = 'GET', body } = {}) => {
    calls.push(`${method} ${path}`);
    if (o.down) { const e = new Error('the state service did not answer'); e.unreachable = true; throw e; }
    if (method === 'POST' && /\/events$/.test(path)) {
      if (o.refuse) throw new Error('the state service answered 400: unknown kind uses.projected');
      validate(body.kind, body.body);
      if (keys.has(body.key)) return { seq: keys.get(body.key), duplicate: true };
      const seq = log.size + 1;
      log.set(seq, JSON.stringify(body.body)); keys.set(body.key, seq); posted.push(body);
      apply(s, { seq, at: '2026-12-06T00:00:00Z', kind: body.kind, actor: null, body: body.body });
      return { seq, at: '2026-12-06T00:00:00Z', duplicate: false };
    }
    const u = /\/uses(?:\?modules=([^&]*))?$/.exec(path);
    if (method === 'GET' && u) {
      if (o.noUses) throw new Error('the state service answered 404');
      return u[1] ? usesRead(s, decodeURIComponent(u[1]).split(','), (seq) => log.get(seq)) : usesIndex(s);
    }
    throw new Error(`fake service: no ${method} ${path}`);
  };
  return { call, posted, calls, s, o };
}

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

test('uses migrate sends every module\'s uses file at the tranche tip, once, under the natural key; a re-run collapses; a changed one is sent as new', () => {
  const root = product();
  const tip = tipOf(root);
  assert.deepEqual(readUses(root, 'u').copies, [COPY], 'the uses file carries the hand-written copy');
  const svc = store();
  const r1 = run(root, svc);
  assert.equal(r1.code, 0);
  assert.deepEqual(svc.posted.map((e) => e.key), ['p', 'u', 'w'].map((m) => `uses.projected:${m}:${tip}:${readerPin()}`));
  for (const e of svc.posted) {
    assert.equal(e.kind, 'uses.projected');
    assert.deepEqual(e.body.uses, readUses(root, e.body.module, { ref: tip }));
    assert.equal(e.body.blob, git(['rev-parse', `${tip}:process/modules/${e.body.module}.uses.json`], { cwd: root }));
  }
  assert.deepEqual(Object.keys(svc.s.uses_projected).sort(), ['p', 'u', 'w']);
  assert.ok(r1.out.includes('projections: 3 sent, 0 duplicate, 0 spooled, 0 failed'), r1.out.join('\n'));
  assert.ok(r1.out.some((l) => /copies files: 0 written, 2 skipped .*1 to write with --write-copies \(u\)/.test(l)), r1.out.join('\n'));
  assert.ok(!existsSync(join(root, 'process/modules/u.copies.json')), 'nothing written without --write-copies');
  // a re-run: the store holds each at the same uses file, so nothing is sent again
  const r2 = run(root, svc);
  assert.equal(r2.code, 0);
  assert.equal(svc.posted.length, 3);
  assert.ok(r2.out.includes('projections: 0 sent, 3 duplicate, 0 spooled, 0 failed'), r2.out.join('\n'));
  // ... and where the index cannot be read, the natural keys collapse them in the service
  svc.o.noUses = true;
  const r3 = run(root, svc);
  assert.equal(r3.code, 0);
  assert.equal(svc.posted.length, 3);
  assert.ok(r3.out.includes('projections: 0 sent, 3 duplicate, 0 spooled, 0 failed'), r3.out.join('\n'));
  svc.o.noUses = false;
  // w's uses file changes at a new tip: w alone is sent, under the new commit, and the store's latest is it
  const wUses = readUses(root, 'w');
  const tip2 = commit(root, { 'process/modules/w.uses.json': usesText({ ...wUses, written: { commit: 'f'.repeat(40), tool: 'x' } }) });
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  const r4 = run(root, svc);
  assert.equal(r4.code, 0);
  assert.deepEqual(svc.posted.slice(3).map((e) => e.key), [`uses.projected:w:${tip2}:${readerPin()}`]);
  assert.equal(svc.s.uses_projected.w.commit, tip2);
  assert.equal(svc.s.uses_projected.u.commit, tip);
  assert.ok(r4.out.includes('projections: 1 sent, 2 duplicate, 0 spooled, 0 failed'), r4.out.join('\n'));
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
  assert.ok(r.out.includes('projections: 3 to send, 0 already held'), r.out.join('\n'));
});

test('uses migrate spools the projections in an outage, waiting on the service once; a refusal is a failure (exit 1)', () => {
  const root = product();
  clearSpool('migry');
  const svc = store();
  svc.o.down = true;
  const r = run(root, svc);
  assert.equal(r.code, 0);
  assert.deepEqual(readSpool('migry').map((e) => [e.kind, e.body.module]), [['uses.projected', 'p'], ['uses.projected', 'u'], ['uses.projected', 'w']]);
  assert.equal(svc.calls.filter((c) => c.startsWith('POST')).length, 1, 'once the service cannot be reached, the rest are spooled at once');
  assert.ok(r.out.includes('projections: 0 sent, 0 duplicate, 3 spooled, 0 failed'), r.out.join('\n'));
  // on the service's return, the next send flushes them in order; a re-run then finds every one held
  svc.o.down = false;
  const back = run(root, svc);
  assert.equal(readSpool('migry').length, 0);
  assert.equal(svc.posted.length, 3);
  assert.ok(back.out.includes('projections: 0 sent, 3 duplicate, 0 spooled, 0 failed'), back.out.join('\n'));
  // a service that refuses the kind (one too old): each is a failure, exit 1
  const old = store();
  old.o.refuse = true;
  const bad = run(root, old);
  assert.equal(bad.code, 1);
  assert.ok(bad.out.includes('projections: 0 sent, 0 duplicate, 0 spooled, 3 failed'), bad.out.join('\n'));
  assert.ok(bad.out.some((l) => /^p: the projection was refused/.test(l)));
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
