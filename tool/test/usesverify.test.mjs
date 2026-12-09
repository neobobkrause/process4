// The uses data in the store only, U3 (process/research/uses-store-only-09dec.md, "The migration (the decided safe shape)"):
// `uses migrate` sends both lines (the tranche tip as current, main as the branch `main`); `uses verify` checks them byte for
// byte against git and works recent merges' notices, related and check out both ways; `uses migrate --mark` records the
// migration only where that check still holds; `state export --uses` and `uses migrate --unmark` are the way back; and an
// un-migrated product on a store that takes the uses data alone runs only the migration's commands and the reads of its state.
// The fake service (usesservice.mjs) folds the events through the service's own reducer and keeps the rows with its own
// table code, so the tool is tested against the real store semantics.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { main } from '../p4.mjs';
import { exportState, usesMigrate } from '../lib/migrate.mjs';
import { mergeNotices } from '../lib/notify.mjs';
import { RUN_UNMIGRATED, refuseUnmigrated } from '../lib/unmigrated.mjs';
import { usesData } from '../lib/usescmd.mjs';
import { readUses, usesText } from '../lib/usesfile.mjs';
import { storeMode } from '../lib/usesread.mjs';
import { branchSet, usesSet } from '../lib/usesstore.mjs';
import { usesVerify } from '../lib/usesverify.mjs';
import { loadTree } from '../lib/notice/model.mjs';
import { serviceReadRecords } from '../lib/stateservice.mjs';
import { git } from '../lib/util.mjs';
import { commit, config, converted, ctxFor, fakeGitHub, makeRepo, write } from './helpers.mjs';
import { withUsesFiles } from './usesfiles.mjs';
import { memoryStore } from './usesservice.mjs';

process.env.P4_SPOOL_DIR = mkdtempSync(join(tmpdir(), 'p4-usesverify-spool-'));

const STATE = { state: { url: 'https://svc.example', product: 'proddy' } };
const READER = { language_reader: { name: 'typescript', version: '5.6.3', source: ['**/*.mjs'] } };
const P = (n) => `/p/proddy/${n}`;
const MODULES = ['dates', 'misc', 'orders', 'report'];
const CFG = { process_folder: 'process/' };

const DATES = (bound = '1 to 31') => `/**
 * @typedef {Object} Day
 * @property {number} n
 * @bound n: whole number, ${bound}
 */
/**
 * @param {string} text
 * @returns {Day}
 */
export function parseDay(text) { return { n: Number(text) }; }
/**
 * @param {Day} d
 * @returns {string}
 */
export function formatDay(d) { return String(d.n); }
`;
const entry = (name) => ({ name, files: [`src/${name}/`], tests: [`test/${name}/`], public: [`src/${name}/index.mjs`] });
// Four modules: orders and report use dates; misc uses none of them. Each uses file as the tool writes it.
const product = () => {
  const f = withUsesFiles({
    'process.json': config({ ...READER, ...STATE }),
    'process/modules/order.txt': 'dates\norders\nreport\nmisc\n',
    'process/modules/dates.json': entry('dates'),
    'process/modules/orders.json': entry('orders'),
    'process/modules/report.json': entry('report'),
    'process/modules/misc.json': entry('misc'),
    'src/dates/index.mjs': DATES(),
    'src/orders/index.mjs': "import { parseDay } from '../dates/index.mjs';\n/**\n * @param {string} t\n * @returns {number}\n */\nexport function orderDay(t) { return parseDay(t).n; }\n",
    'src/report/index.mjs': "import { formatDay } from '../dates/index.mjs';\n/** @param {number} n @returns {string} */\nexport const show = (n) => formatDay({ n });\n",
    'src/misc/index.mjs': '/** @param {number} n @returns {number} */\nexport const twice = (n) => n * 2;\n',
    'test/orders/index.test.mjs': "import { orderDay } from '../../src/orders/index.mjs';\norderDay('3');\n",
    'test/report/index.test.mjs': "import { show } from '../../src/report/index.mjs';\nshow(3);\n",
  });
  return Object.fromEntries(Object.entries(f).map(([k, v]) => [k, k.endsWith('.uses.json') ? usesText(v) : v]));
};
const usesFile = (m) => `process/modules/${m}.uses.json`;

/**
 * A product ready for its migration: the tranche branch holds every module's uses file and the merge of pull request 7 (a
 * job of dates narrowing its bound, so orders and report are told); main has gone on without misc's uses file (so main lacks
 * it). The checkout is on the tranche branch at its tip, as ARCH's is. Returns { root, svc, gh, tip, main, ctx() }.
 */
function ready() {
  const root = makeRepo(product());
  git(['branch', '-q', 'tranche'], { cwd: root });
  git(['rm', '-q', usesFile('misc')], { cwd: root });
  git(['commit', '-q', '-m', 'main without misc\'s uses file'], { cwd: root });
  const mainTip = git(['rev-parse', 'HEAD'], { cwd: root });
  git(['checkout', '-q', 'tranche'], { cwd: root });
  git(['checkout', '-q', '-b', 'job/dates.7'], { cwd: root });
  commit(root, { 'src/dates/index.mjs': DATES('1 to 30') });
  const head = git(['rev-parse', 'HEAD'], { cwd: root });
  git(['checkout', '-q', 'tranche'], { cwd: root });
  git(['merge', '-q', '--no-ff', '-m', 'Merge job/dates.7', 'job/dates.7'], { cwd: root });
  const tip = git(['rev-parse', 'HEAD'], { cwd: root });
  git(['push', '-q', 'origin', 'main', 'tranche'], { cwd: root });
  const svc = memoryStore({ product: 'proddy' });
  const gh = fakeGitHub();
  converted(gh, ['dates', 'orders', 'report', 'misc']);
  gh.s.prs.push({ number: 7, state: 'closed', merged_at: '2026-11-20T10:00:00Z', closed_at: '2026-11-20T10:00:00Z', merge_commit_sha: tip, head: { ref: 'job/dates.7', sha: head }, base: { ref: 'tranche' } });
  return { root, svc, gh, tip, head, main: mainTip, run: () => ctxFor(root, gh, { serviceCall: svc.call }) };
}
const migrate = (x, a = {}) => { const { ctx, out } = x.run(); return { code: usesMigrate(ctx, { _: [], ...a }), out }; };
const verify = (x, a = {}) => { const { ctx, out } = x.run(); return { code: usesVerify(ctx, { _: [], ...a }), out }; };
const record = (x) => serviceReadRecords({ state: STATE.state }, { call: x.svc.call }).records['uses-verify']?.data ?? null;
const send = (x, body) => x.svc.call(null, P('events'), { method: 'POST', body });
// ARCH's pull request after a clean check: the uses files deleted from the tranche branch, nothing else
const deleteFiles = (x) => {
  git(['rm', '-q', ...MODULES.map(usesFile)], { cwd: x.root });
  git(['commit', '-q', '-m', 'the uses files deleted: the store holds them'], { cwd: x.root });
  git(['push', '-q', 'origin', 'tranche'], { cwd: x.root });
  return git(['rev-parse', 'HEAD'], { cwd: x.root });
};

test('uses migrate sends both lines: each module\'s file at the tip as its current set, and at main as its set on main (whole, its blob kept); a module main lacks has none there; a re-run sends nothing', () => {
  const x = ready();
  const r = migrate(x);
  assert.equal(r.code, 0, r.out.join('\n'));
  const mainSets = x.svc.posted.filter((e) => e.kind === 'uses.set' && e.body.branch === 'main');
  assert.deepEqual(mainSets.map((e) => e.body.module).sort(), ['dates', 'orders', 'report']);
  for (const e of mainSets) {
    assert.equal(e.body.commit, x.main);
    assert.equal(e.body.blob, git(['rev-parse', `${x.main}:${usesFile(e.body.module)}`], { cwd: x.root }), 'its blob kept');
    assert.equal(e.body.base, undefined, 'whole');
  }
  assert.deepEqual(x.svc.posted.filter((e) => e.kind === 'uses.none').map((e) => e.body), [{ module: 'misc', branch: 'main' }]);
  assert.deepEqual(Object.keys(x.svc.s.uses_index).sort(), MODULES);
  assert.ok(Object.values(x.svc.s.uses_index).every((e) => e.commit === x.tip));
  assert.equal(x.svc.s.uses_branch.main.misc.none, true);
  // main's sets put together again are main's files, exactly; the current ones the tip's
  for (const m of ['dates', 'orders', 'report']) {
    const onMain = x.svc.call(null, `${P('uses/module')}?modules=${m}&whole=on&branch=main`).files[m];
    assert.equal(usesText(onMain), git(['show', `${x.main}:${usesFile(m)}`], { cwd: x.root }) + '\n');
  }
  assert.ok(r.out.some((l) => /^main's sets \(main [0-9a-f]{10}\): 3 sent, 1 none, 0 duplicate, 0 not sent, 0 failed$/.test(l)), r.out.join('\n'));
  // a re-run: every set held on both lines, nothing sent
  const n = x.svc.posted.length;
  const again = migrate(x);
  assert.equal(again.code, 0);
  assert.equal(x.svc.posted.length, n);
  assert.ok(again.out.some((l) => /^main's sets \(main [0-9a-f]{10}\): 0 sent, 0 none, 4 duplicate/.test(l)), again.out.join('\n'));
  assert.ok(again.out.some((l) => /^uses sets: 0 sent \(0 slice\(s\)\), 4 duplicate/.test(l)), again.out.join('\n'));
});

test('mergeNotices works a merge\'s notices out and writes nothing: no comment, no record, no store event', () => {
  const x = ready();
  migrate(x);
  const { ctx } = x.run();
  const comments = x.gh.s.comments.length;
  const posted = x.svc.posted.length;
  const r = mergeNotices(ctx, 7, x.gh.getPR('o/product', 7));
  assert.deepEqual(r.told.map((t) => t.module).sort(), ['orders', 'report']);
  assert.ok(r.told.every((t) => t.from === 'dates' && t.merged === 7 && t.uses.length));
  assert.equal(x.gh.s.comments.length, comments);
  assert.equal(x.svc.posted.length, posted);
  assert.ok(!x.gh.s.issues.length, 'no record written');
});

test('uses verify, clean: both lines the same as git\'s files byte for byte, the last merges told the same both ways; it writes the uses-verify record', () => {
  const x = ready();
  migrate(x);
  const n = x.svc.posted.length;
  const r = verify(x);
  assert.equal(r.code, 0, r.out.join('\n'));
  assert.ok(r.out.some((l) => /^uses verify at tranche [0-9a-f]{10} and main [0-9a-f]{10} \(proddy\): 4 current set\(s\), 4 on main; 1 merge\(s\), 2 told module\(s\), 2 checked, both ways$/.test(l)), r.out.join('\n'));
  const rec = record(x);
  assert.deepEqual({ ...rec, at: null }, {
    tip: x.tip, main: x.main, at: null, passed: true, merges: [7],
    sets: Object.fromEntries(MODULES.map((m) => [m, x.svc.s.uses_index[m].set])),
    mainSets: { dates: x.svc.s.uses_branch.main.dates.set, misc: null, orders: x.svc.s.uses_branch.main.orders.set, report: x.svc.s.uses_branch.main.report.set },
  });
  // its record alone is written
  assert.deepEqual(x.svc.posted.slice(n).map((e) => [e.kind, e.body.key]), [['record.put', 'uses-verify']]);
  assert.equal(x.gh.s.comments.length, 0);
});

test('uses verify finds a set that is not git\'s file byte for byte (here only its written stamp left out): exit 1, nothing recorded', () => {
  const x = ready();
  migrate(x);
  // a current set of orders that says what its file says, but has no `written` stamp: not the file's bytes
  const data = readUses(x.root, 'orders');
  for (const e of branchSet('orders', { branch: null, commit: x.tip, data, store: true }).events) send(x, e);
  const r = verify(x);
  assert.equal(r.code, 1);
  assert.ok(r.out.some((l) => /^ {2}differs: orders: the store's set at tranche's tip, put together again, is not git's file byte for byte \(from line \d+\)$/.test(l)), r.out.join('\n'));
  assert.equal(r.out.filter((l) => /differs:/.test(l)).length, 1, 'what it says is the same both ways: only the bytes differ');
  assert.equal(record(x), null, 'nothing is recorded');
});

test('uses verify finds a module with a file in git and no set in the store, and one with a set and no file', () => {
  const x = ready();
  migrate(x);
  // main's orders said to have none; main's misc given a set it has no file for
  send(x, { key: 'uses.none:orders:main:x', kind: 'uses.none', body: { module: 'orders', branch: 'main' } });
  for (const e of usesSet(x.root, CFG, x.tip, 'misc', { branch: 'main' }).events) send(x, e);
  const r = verify(x);
  assert.equal(r.code, 1);
  const said = r.out.filter((l) => /differs:/.test(l));
  assert.ok(said.some((l) => /orders: git holds its uses file at main \([0-9a-f]{10}\), the store no set there/.test(l)), said.join('\n'));
  assert.ok(said.some((l) => /misc: the store holds a set at main, git no uses file there/.test(l)), said.join('\n'));
  assert.equal(record(x), null);
});

test('uses verify, a merge whose notify is done: the users\' uses read at the tip both ways, so a user whose uses changed since is no difference; a store set that says otherwise than git\'s file still is', () => {
  const x = ready();
  // after the merge, report stops using dates (its code and uses file at the tip say so): read at the merge, the files would
  // tell report and the current sets would not; read at the tip both ways, neither does
  commit(x.root, { 'src/report/index.mjs': '/** @param {number} n @returns {string} */\nexport const show = (n) => String(n);\n' });
  const tree = loadTree(x.root);
  commit(x.root, { [usesFile('report')]: usesText(usesData(tree, 'report', 'test')) });
  git(['push', '-q', 'origin', 'tranche'], { cwd: x.root });
  migrate(x);
  const r = verify(x);
  assert.equal(r.code, 0, r.out.join('\n'));
  assert.ok(r.out.includes('pull request 7: compared with the users\' uses read at the tip both ways (its notify is done: the store keeps no set it replaced)'), r.out.join('\n'));
  assert.ok(r.out.some((l) => /1 merge\(s\), 1 told module\(s\), 1 checked, both ways$/.test(l)), r.out.join('\n'));
  // a current set of orders that names no use of dates, unlike git's file: a byte difference, and orders is told reading the
  // files, not reading the store
  const data = readUses(x.root, 'orders');
  for (const e of branchSet('orders', { branch: null, commit: x.tip, data: { ...data, providers: [], uses: [] }, store: true }).events) send(x, e);
  const bad = verify(x);
  assert.equal(bad.code, 1);
  const said = bad.out.filter((l) => /differs:/.test(l));
  assert.ok(said.some((l) => /orders: the store's set at tranche's tip, put together again, is not git's file byte for byte/.test(l)), said.join('\n'));
  assert.ok(said.includes('  differs: pull request 7: orders is told of dates reading the files, not reading the store'), said.join('\n'));
  // --merges 0 leaves the merges out: the lines alone, still the byte difference
  const lines = verify(x, { merges: '0' });
  assert.equal(lines.code, 1);
  assert.equal(lines.out.filter((l) => /differs:/.test(l)).length, 1);
});

test('uses verify, a merge whose notify is not done: its true before and after compared both ways', () => {
  const x = ready();
  migrate(x);
  // the merge replaced dates' set (sent from its job branch, made current by uses.merged), and its notify is not done
  for (const e of usesSet(x.root, CFG, x.tip, 'dates', { branch: 'job/dates.7' }).events) send(x, e);
  send(x, { key: 'uses.merged:job/dates.7:7', kind: 'uses.merged', body: { branch: 'job/dates.7', pr: 7, commit: x.tip, head: x.head } });
  assert.ok(x.svc.s.uses_past.dates.some((p) => p.pr === 7));
  const r = verify(x);
  assert.equal(r.code, 0, r.out.join('\n'));
  assert.ok(r.out.includes('pull request 7: compared at its merge (the store keeps the sets it replaced)'), r.out.join('\n'));
  assert.ok(r.out.some((l) => /1 merge\(s\), 2 told module\(s\), 2 checked, both ways$/.test(l)), r.out.join('\n'));
  assert.equal(record(x).sets.dates, x.svc.s.uses_index.dates.set);
});

test('uses migrate --mark is refused with no passed uses verify, before the files are deleted, with more than the files changed, once the store\'s sets changed, and once main moved; accepted where all hold', () => {
  const x = ready();
  migrate(x);
  const mark = () => migrate(x, { mark: true });
  // (a) no record
  assert.throws(mark, /--mark refused: the store records no passed uses verify/);
  assert.equal(verify(x).code, 0);
  // (b) the files not deleted yet
  assert.throws(mark, /--mark refused: HEAD [0-9a-f]{10} still holds the uses file of dates, misc, orders, report$/);
  // (b) the files deleted, and something else changed too
  git(['rm', '-q', ...MODULES.map(usesFile)], { cwd: x.root });
  write(x.root, { 'notes.txt': 'x\n' });
  git(['add', 'notes.txt'], { cwd: x.root });
  git(['commit', '-q', '-m', 'deleted, and a note'], { cwd: x.root });
  assert.throws(mark, /--mark refused: HEAD [0-9a-f]{10} differs from the verified tip [0-9a-f]{10} by more than deleted uses files \(A notes\.txt\)$/);
  git(['reset', '-q', '--hard', x.tip], { cwd: x.root });
  const tip2 = deleteFiles(x);
  // (c) a current set changed since the check
  const data = readUses(x.root, 'orders', { ref: x.tip });
  const other = branchSet('orders', { branch: null, commit: x.tip, data: { ...data, providers: [] }, store: true });
  const held = { ...x.svc.s.uses_index };
  for (const e of other.events) send(x, e);
  assert.throws(mark, /--mark refused: the store's current sets differ from those checked for orders$/);
  // back as checked (the checked set re-sent whole under its own keys is a duplicate: send its events as a new set instead)
  for (const e of usesSet(x.root, CFG, x.tip, 'orders').events) send(x, { ...e, key: `${e.key}:again` });
  assert.equal(x.svc.s.uses_index.orders.set, held.orders.set);
  // (d) main moved
  git(['checkout', '-q', 'main'], { cwd: x.root });
  commit(x.root, { 'notes.txt': 'main moved\n' });
  git(['push', '-q', 'origin', 'main'], { cwd: x.root });
  const moved = git(['rev-parse', 'HEAD'], { cwd: x.root });
  git(['checkout', '-q', 'tranche'], { cwd: x.root });
  assert.throws(mark, new RegExp(`--mark refused: main is ${moved.slice(0, 10)}, not the main checked \\(${x.main.slice(0, 10)}\\)$`));
  git(['--git-dir', git(['remote', 'get-url', 'origin'], { cwd: x.root }), 'update-ref', 'refs/heads/main', x.main], { cwd: x.root });
  // all hold: the mark, its tip the commit after the deletion
  assert.equal(storeMode(x.run().ctx), false);
  const r = migrate(x, { mark: true });
  assert.equal(r.code, 0, r.out.join('\n'));
  assert.deepEqual(x.svc.posted.filter((e) => e.kind === 'uses.migrated').map((e) => e.body), [{ tip: tip2, main: x.main, modules: 4 }]);
  assert.equal(storeMode(x.run().ctx), true);
  // a re-run collapses on its key
  const n = x.svc.posted.length;
  assert.equal(migrate(x, { mark: true }).code, 0);
  assert.equal(x.svc.posted.length, n);
});

test('the way back: state export --uses writes every current set (and with --main, main\'s) as files byte for byte the same as git\'s; committed, --unmark takes the mark away and the tool reads the files again', () => {
  const x = ready();
  migrate(x);
  assert.equal(verify(x).code, 0);
  deleteFiles(x);
  assert.equal(migrate(x, { mark: true }).code, 0);
  // into folders of their own: the tip's files and main's, exactly
  const out = mkdtempSync(join(tmpdir(), 'p4-export-cur-'));
  const mainOut = mkdtempSync(join(tmpdir(), 'p4-export-main-'));
  const e = x.run();
  assert.equal(exportState(e.ctx, { _: [], uses: true, out, main: mainOut }), 0);
  assert.deepEqual(readdirSync(out).sort(), MODULES.map((m) => `${m}.uses.json`));
  for (const m of MODULES) assert.equal(readFileSync(join(out, `${m}.uses.json`), 'utf8'), git(['show', `${x.tip}:${usesFile(m)}`], { cwd: x.root }) + '\n', m);
  assert.deepEqual(readdirSync(mainOut).sort(), ['dates.uses.json', 'orders.uses.json', 'report.uses.json'], 'main has no set of misc');
  for (const m of ['dates', 'orders', 'report']) assert.equal(readFileSync(join(mainOut, `${m}.uses.json`), 'utf8'), git(['show', `${x.main}:${usesFile(m)}`], { cwd: x.root }) + '\n', m);
  assert.ok(e.out.some((l) => /^wrote 4 uses file\(s\) of proddy's current sets into /.test(l)), e.out.join('\n'));
  assert.ok(e.out.some((l) => /^wrote 3 uses file\(s\) of main's sets into /.test(l)), e.out.join('\n'));
  // into the checkout's modules folder: the files the verified tip held, again
  assert.equal(exportState(x.run().ctx, { _: [], uses: true }), 0);
  git(['add', 'process/modules'], { cwd: x.root });
  assert.equal(git(['diff', '--cached', '--name-only', x.tip, '--', 'process/modules'], { cwd: x.root }), '', 'the folder is the verified tip\'s again');
  git(['commit', '-q', '-m', 'the uses files written back'], { cwd: x.root });
  const back = git(['rev-parse', 'HEAD'], { cwd: x.root });
  // --unmark: the mark goes, and the tool is in file mode
  const u = migrate(x, { unmark: true });
  assert.equal(u.code, 0, u.out.join('\n'));
  assert.deepEqual(x.svc.posted.filter((ev) => ev.kind === 'uses.unmigrated').map((ev) => ev.body), [{ tip: back }]);
  assert.equal(x.svc.call(null, P('uses')).migrated, null);
  assert.equal(storeMode(x.run().ctx), false);
  const again = migrate(x, { unmark: true });
  assert.equal(again.code, 0);
  assert.ok(again.out.includes('the store records no migration: there is no mark to take away'), again.out.join('\n'));
  assert.equal(x.svc.posted.filter((ev) => ev.kind === 'uses.unmigrated').length, 1);
  assert.throws(() => migrate(x, { mark: true, unmark: true }), /say --mark or --unmark, not both/);
  assert.throws(() => exportState(x.run().ctx, { _: [], uses: true, out: true }), /say --out <dir>/);
});

test('the refusal: on a store that takes the uses data alone and has not recorded the migration, every command but the migration\'s and the reads of the state is refused, naming uses migrate; once marked, none is; the GitHub backend never', () => {
  const x = ready();
  migrate(x);
  const refused = /refused: this product's uses data has not been moved into its store.*`uses migrate`/;
  for (const name of ['push', 'test', 'merge', 'notify', 'check', 'uses', 'related', 'next-job', 'close', 'drop', 'open', 'listing', 'walk open', 'charter set', 'plan set']) {
    assert.throws(() => refuseUnmigrated(x.run().ctx, name), refused, name);
  }
  for (const name of ['uses migrate', 'uses verify', 'state read', 'state write', 'state export', 'state import', 'reconcile', 'compare',
    'latest-version', 'brief', 'next-work', 'owed', 'anomalies', 'merge-queue', 'ledger', 'statuses', 'dashboard', 'ask', 'charter', 'plan',
    'sessions', 'words', 'doc map', 'doc check', 'doc home', 'doc update', 'doc archive', 'self-test', 'sizes', 'walk read', 'failed-runs',
    'run verdict', 'self-test verdict']) {
    assert.ok(RUN_UNMIGRATED.has(name), name);
    assert.doesNotThrow(() => refuseUnmigrated(x.run().ctx, name), name);
  }
  // the migration's own pull requests (ARCH's, on work/ branches) are made, pushed, opened, tested and merged; a job's or a
  // drop's are refused with the same reason
  const ctx = () => x.run().ctx;
  const work = x.gh.createPR('o/product', { head: 'work/uses-files-deleted', base: 'tranche', draft: true });
  const drop = x.gh.createPR('o/product', { head: 'drop/dates', base: 'tranche', draft: true });
  for (const [name, a] of [['branch', { _: ['work/copies'] }], ['open', { _: [], branch: 'work/copies' }], ['merge', { _: [String(work.number)] }],
    ['ready', { _: [String(work.number)] }], ['test', { _: [String(work.number)] }], ['results', { _: [], branch: 'work/copies' }]]) {
    assert.doesNotThrow(() => refuseUnmigrated(ctx(), name, a), name);
  }
  for (const [name, a] of [['branch', { _: ['job/dates.8'] }], ['open', { _: [], branch: 'job/dates.8' }], ['open', { _: [], module: 'dates' }],
    ['merge', { _: ['7'] }], ['merge', { _: [String(drop.number)] }], ['ready', { _: [String(drop.number)] }], ['test', { _: ['7'] }], ['results', { _: [] }]]) {
    assert.throws(() => refuseUnmigrated(ctx(), name, a), refused, `${name} ${JSON.stringify(a)}`);
  }
  git(['checkout', '-q', '-b', 'work/copies'], { cwd: x.root });
  assert.doesNotThrow(() => refuseUnmigrated(ctx(), 'push', { _: [] }));
  assert.doesNotThrow(() => refuseUnmigrated(ctx(), 'results', { _: [] }));
  git(['checkout', '-q', 'job/dates.7'], { cwd: x.root });
  assert.throws(() => refuseUnmigrated(ctx(), 'push', { _: [] }), refused);
  git(['checkout', '-q', 'tranche'], { cwd: x.root });
  // through the command line: refused before it runs, exit 1, the one line
  const said = [];
  const log = console.log;
  console.log = (l) => said.push(String(l));
  let code;
  try { code = main(['check', 'orders'], { root: x.root, slug: 'o/product', gh: x.gh, serviceCall: x.svc.call, log: (l) => said.push(String(l)) }); } finally { console.log = log; }
  assert.equal(code, 1);
  assert.deepEqual(said.filter((l) => /^p4 check: refused: /.test(l)).length, 1, said.join('\n'));
  assert.ok(!said.some((l) => /^Check of orders/.test(l)), 'the command did not run');
  // a store that cannot be reached: the tree decides (the checkout still holds uses files: not migrated, refused)
  x.svc.o.down = true;
  assert.throws(() => refuseUnmigrated(x.run().ctx, 'check'), refused);
  assert.doesNotThrow(() => refuseUnmigrated(x.run().ctx, 'brief'));
  // ... and with none (deleted: migrated), not refused
  x.svc.o.down = false;
  assert.equal(verify(x).code, 0);
  deleteFiles(x);
  x.svc.o.down = true;
  assert.doesNotThrow(() => refuseUnmigrated(x.run().ctx, 'check'));
  x.svc.o.down = false;
  // marked: nothing is refused
  assert.equal(migrate(x, { mark: true }).code, 0);
  assert.doesNotThrow(() => refuseUnmigrated(x.run().ctx, 'check'));
  // a store from before store mode (no caps.store_only): never refused
  const y = ready();
  y.svc.o.noCaps = true;
  assert.doesNotThrow(() => refuseUnmigrated(y.run().ctx, 'check'));
  // the GitHub backend: never refused
  write(y.root, { 'process.json': config(READER) });
  y.svc.o.noCaps = false;
  assert.doesNotThrow(() => refuseUnmigrated(y.run().ctx, 'check'));
});
