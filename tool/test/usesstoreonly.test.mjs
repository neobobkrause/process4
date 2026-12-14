// The uses data in the store only, U2 (process/research/uses-store-only-09dec.md): store mode in the accessor and the writers.
// A product is in store mode once its store records `uses.migrated`; there every reader reads the store's rows (filling the
// folders it reads from them), a store that cannot be read stops the command, push/test/close send, for the branch, the rows
// of the uses data they compute that differ from what the store holds, and commit no file, `uses <m>` prints it, a merge
// makes the branch's rows current and reads at the merge commit only the modules it changed with no rows on the branch (a
// drop's among them). The fake service (usesservice.mjs) folds the events through the service's own reducer and keeps the
// rows with its own table code, so the tool is tested against the real store semantics.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { close, drop, merge, push } from '../lib/commands.mjs';
import { checkCmd, noticeOfMerge, notifyCmd, relatedCmd } from '../lib/notify.mjs';
import { sendMergedUses, usesCmd, writeUsesFiles } from '../lib/usescmd.mjs';
import { testCmd } from '../lib/testrun.mjs';
import { allDirectUsesAt } from '../lib/uses.mjs';
import { fillFolder, fillSide, storeMode, storeUses, usesDiffer, usesFor, usesNaming, usesReader } from '../lib/usesread.mjs';
import { providersOnly, readUses, usersMap, usesText } from '../lib/usesfile.mjs';
import { loadTree } from '../lib/notice/model.mjs';
import { sendRows } from '../lib/usesstore.mjs';
import { loadConfig } from '../lib/config.mjs';
import { entryRows, fileOf } from '../../service/src/usesrows.mjs';
import { block } from '../lib/github.mjs';
import { JOB_MARK } from '../lib/round.mjs';
import { create } from '../lib/state.mjs';
import { git } from '../lib/util.mjs';
import { commit, config, converted, ctxFor, fakeGitHub, makeRepo, write } from './helpers.mjs';
import { withUsesFiles } from './usesfiles.mjs';
import { memoryStore } from './usesservice.mjs';


const STATE = { state: { url: 'https://svc.example', product: 'proddy' } };
const READER = { language_reader: { name: 'typescript', version: '5.6.3', source: ['**/*.mjs'] } };
const P = (n) => `/p/proddy/${n}`;
const MODULES = ['dates', 'orders', 'report', 'misc'];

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
const product = (over = {}) => {
  const f = withUsesFiles({
    'process.json': config({ ...READER, ...over }),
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
  });
  return Object.fromEntries(Object.entries(f).map(([k, v]) => [k, k.endsWith('.uses.json') ? usesText(v) : v]));
};
// a test of orders that uses dates itself: it changes what orders' uses say
const MORE = "import { parseDay } from '../../src/dates/index.mjs';\nparseDay('4');\n";
const usesFiles = MODULES.map((m) => `process/modules/${m}.uses.json`);

// Each module's uses file at HEAD sent as its current rows (as `uses migrate` sends them).
function sendAll(ctx, root) {
  sendRows(ctx, loadConfig(root), { line: '', sets: new Map(MODULES.map((m) => [m, readUses(root, m)])) });
}

/**
 * A product migrated to store mode: each module's uses file sent as its current rows, `uses.migrated` recorded, and the files
 * deleted from git (ARCH's pull request after the migration), so nothing but the store holds the data. With `keep`, git
 * keeps the files (the migration's window before that pull request), each made to say something the store does not, to show
 * no reader reads them. Returns { root, svc, ctx, out, data } (`data`: the files as sent, by module).
 */
function migrated({ keep = false, over = {} } = {}) {
  const root = makeRepo(product({ ...STATE, ...over }));
  const svc = memoryStore({ product: 'proddy' });
  const gh = fakeGitHub();
  const { ctx, out } = ctxFor(root, gh, { serviceCall: svc.call });
  const tip = git(['rev-parse', 'HEAD'], { cwd: root });
  sendAll(ctx, root);
  const data = Object.fromEntries(MODULES.map((m) => [m, readUses(root, m)]));
  svc.call(null, P('events'), { method: 'POST', body: { key: `uses.migrated:${tip}`, kind: 'uses.migrated', body: { tip, main: null, modules: MODULES.length } } });
  if (keep) commit(root, Object.fromEntries(MODULES.map((m) => [`process/modules/${m}.uses.json`, usesText({ ...data[m], providers: ['misc'], uses: [] })])), 'stale uses files');
  else { git(['rm', '-q', ...usesFiles], { cwd: root }); git(['commit', '-q', '-m', 'the uses files deleted: the store holds them'], { cwd: root }); }
  git(['branch', '-q', 'tranche'], { cwd: root });
  git(['push', '-q', 'origin', 'main', 'tranche'], { cwd: root });
  return { root, svc, gh, ctx: ctxFor(root, gh, { serviceCall: svc.call }).ctx, out, data, tip };
}
// Two modules' uses alike, as the store keeps them (their rows: no written stamp, no takesIn, each list in key order)
const same = (a, b) => !!a && !!b && JSON.stringify(fileOf(a.module, entryRows(a))) === JSON.stringify(fileOf(b.module, entryRows(b)));
// The rows of `after` that `before` does not hold as they are, and the keys of `before` that `after` holds no more: a change by key
const byKey = (before, after) => {
  const had = new Map(entryRows(before ?? {}).map((r) => [r.key, JSON.stringify(r.v)]));
  const now = entryRows(after);
  return { put: now.filter((r) => had.get(r.key) !== JSON.stringify(r.v)).map((r) => r.key).sort(), del: [...had.keys()].filter((k) => !now.some((r) => r.key === k)).sort() };
};
const fresh = (x, gh = x.gh) => ctxFor(x.root, gh, { serviceCall: x.svc.call });
// the uses writes the store took (its routes and bodies), and a module's uses on a line as the store's rows put them together
const usesPosts = (posted) => posted.filter((e) => e.route && e.route.startsWith('/uses'));
const wholeOf = (svc, module, line = '') => {
  const r = svc.call(null, `${P('uses/of')}?modules=${module}&line=${encodeURIComponent(line)}&cap=8388608`);
  return r.none.includes(module) ? null : fileOf(module, r.rows);
};

test('store mode: on once the store records uses.migrated, read once for a command; off with no service, before the mark, or on a store from before store mode', () => {
  const root = makeRepo(product(STATE));
  const svc = memoryStore({ product: 'proddy' });
  const at = () => ctxFor(root, fakeGitHub(), { serviceCall: svc.call }).ctx;
  sendAll(at(), root);
  assert.equal(storeMode(at()), false, 'not migrated: the files are the data');
  svc.call(null, P('events'), { method: 'POST', body: { key: 'uses.migrated:x', kind: 'uses.migrated', body: { tip: 'a'.repeat(40), main: null, modules: 4 } } });
  const ctx = at();
  const asked = () => svc.reads.filter((r) => r === 'GET /uses').length;
  const n = asked();
  assert.equal(storeMode(ctx), true);
  assert.equal(storeMode(ctx), true);
  assert.equal(asked(), n + 1, 'the index is read once for the command');
  svc.o.noCaps = true;
  assert.equal(storeMode(at()), false, 'a store from before store mode holds no product in it');
  svc.o.noCaps = false;
  write(root, { 'process.json': config(READER) });
  assert.equal(storeMode(at()), false, 'no state service');
  git(['checkout', '-q', '--', 'process.json'], { cwd: root });
});

test('a store that cannot say: a checkout that still holds uses files is not migrated and reads them as before; one that holds none stops with the reason', () => {
  // not migrated, the uses files in the checkout: the store unreachable changes nothing (file mode, as before)
  const root = makeRepo(product(STATE));
  const svc = memoryStore({ product: 'proddy' });
  svc.o.down = true;
  const a = ctxFor(root, fakeGitHub(), { serviceCall: svc.call });
  assert.equal(storeMode(a.ctx), false);
  assert.ok(same(usesFor(a.ctx, ['orders'], { current: true }).get('orders'), readUses(root, 'orders')), 'the file is read');
  assert.equal(checkCmd(ctxFor(root, fakeGitHub(), { serviceCall: svc.call }).ctx, 'orders', {}), 0);
  // migrated, the files deleted: the store unreachable stops the command (fail closed)
  const x = migrated();
  x.svc.o.down = true;
  assert.throws(() => storeMode(fresh(x).ctx), /the store's uses index could not be read .*cannot be told, and this checkout holds no uses file/);
  assert.throws(() => checkCmd(fresh(x).ctx, 'orders', {}), /the store's uses index could not be read/);
  x.svc.o.down = false;
});

test('store mode fails closed: a store reached and then lost stops the command with its reason, and no uses file is read in its place', () => {
  const x = migrated({ keep: true });
  // a store reached once, then lost: the read stops, never falling back to the file git still holds
  const { ctx } = fresh(x);
  assert.equal(storeMode(ctx), true);
  x.svc.o.down = true;
  assert.throws(() => usesFor(ctx, ['orders'], { current: true }), /the store's uses could not be read for orders .*nothing is read in its place/);
  x.svc.o.down = false;
  assert.ok(same(usesFor(fresh(x).ctx, ['orders'], { current: true }).get('orders'), x.data.orders));
});

test('store mode: every form is read from the store\'s rows, never from the uses files git holds; a branch with no rows of its own reads the current rows; usesDiffer asks whether the branch holds rows of its own', () => {
  const x = migrated({ keep: true });
  const { ctx } = fresh(x);
  // git's files say misc and no use; the store's sets are read
  const cur = usesFor(ctx, MODULES, { current: true, commit: 'HEAD' });
  for (const m of MODULES) assert.ok(same(cur.get(m), x.data[m]), m);
  assert.ok(same(usesReader(ctx, { current: true, dir: x.root })('orders'), x.data.orders));
  assert.equal(usesFor(ctx, ['nobody'], { current: true }).get('nobody'), null, 'a module with no set reads as none');
  // a prefetching reader asks the store once for every module it names
  const before = x.svc.reads.filter((r) => r.startsWith('GET /uses/of')).length;
  const read = usesReader(ctx, { current: true }, { prefetch: MODULES });
  for (const m of MODULES) read(m);
  assert.equal(x.svc.reads.filter((r) => r.startsWith('GET /uses/of')).length, before + 1);
  // a branch's set (push sends it: below) is read on the branch; a module it has none of reads the current set
  git(['checkout', '-q', '-b', 'job/orders.3'], { cwd: x.root });
  commit(x.root, { 'test/orders/more.test.mjs': MORE });
  assert.deepEqual(writeUsesFiles(ctx, 'job/orders.3', { job: 'orders' }), ['orders']);
  const head = git(['rev-parse', 'HEAD'], { cwd: x.root });
  const on = usesFor(ctx, ['orders', 'report'], { branch: 'job/orders.3', head });
  assert.ok(!same(on.get('orders'), x.data.orders) && on.get('orders').uses.some((u) => u.where.some((w) => w.file === 'test/orders/more.test.mjs')));
  assert.ok(same(on.get('report'), x.data.report));
  assert.equal(usesDiffer(ctx, 'orders', { current: true, commit: x.tip }, { branch: 'job/orders.3', head, commit: head }), true);
  assert.equal(usesDiffer(ctx, 'report', { current: true, commit: x.tip }, { branch: 'job/orders.3', head, commit: head }), false);
  // a written-out side's folder takes the store's set (related's side)
  const dir = mkdtempSync(join(tmpdir(), 'p4-side-'));
  write(dir, { 'process.json': readFileSync(join(x.root, 'process.json'), 'utf8'), 'process/modules/orders.uses.json': '{"module":"orders","stale":true}\n' });
  assert.deepEqual(fillSide(ctx, dir, ['orders', 'nobody'], { branch: 'job/orders.3', head, commit: head }), { store: ['orders'], files: [] });
  assert.ok(same(readUses(dir, 'orders'), on.get('orders')));
  // read in pages of a few hundred bytes (each module's rows over several pages), every module put together here is the very
  // object its whole rows give, current and on the branch (store-stalls-09dec: no module is asked whole)
  const small = (cfg, path, o) => x.svc.call(cfg, path.replace(/cap=\d+/, 'cap=300'), o);
  const sc = ctxFor(x.root, x.gh, { serviceCall: small }).ctx;
  const pagesBefore = x.svc.reads.length;
  const paged = usesFor(sc, MODULES, { current: true });
  assert.ok(x.svc.reads.slice(pagesBefore).filter((p) => /^GET \/uses\/of\?/.test(p)).length > 3, 'several pages');
  for (const m of MODULES) assert.deepEqual(paged.get(m), wholeOf(x.svc, m), m);
  assert.deepEqual(usesFor(sc, ['orders'], { branch: 'job/orders.3', head }).get('orders'), wholeOf(x.svc, 'orders', 'job/orders.3'));
  git(['checkout', '-q', 'main'], { cwd: x.root });
});

test('store mode: push sends, for the branch, only the rows of the uses it computes that differ from the store\'s, and commits no uses file; pushed again unchanged, nothing; uses <m> prints it and writes nothing', () => {
  const x = migrated();
  const { ctx, out } = fresh(x);
  git(['checkout', '-q', '-b', 'job/orders.4'], { cwd: x.root });
  const sha = commit(x.root, { 'test/orders/more.test.mjs': MORE });
  let n = x.svc.posted.length;
  const was = wholeOf(x.svc, 'orders');
  assert.equal(push(ctx, { _: [] }), 0);
  assert.equal(git(['rev-parse', 'HEAD'], { cwd: x.root }), sha, 'no commit of a uses file');
  assert.equal(git(['ls-remote', '--heads', 'origin', 'refs/heads/job/orders.4'], { cwd: x.root }).split(/\s/)[0], sha);
  assert.ok(!existsSync(join(x.root, 'process/modules/orders.uses.json')), 'no uses file in the checkout');
  const sent = usesPosts(x.svc.posted.slice(n));
  // the rows its test's uses of dates changed or added, and those alone, sent and kept as the branch's
  const held = wholeOf(x.svc, 'orders', 'job/orders.4');
  const change = byKey(was, held);
  assert.ok(change.put.length && change.put.length < entryRows(held).length, JSON.stringify(change));
  assert.deepEqual(sent.map((e) => [e.route, e.body.module, e.body.line, e.body.put.map((r) => r.key).sort(), e.body.del]), [['/uses/put', 'orders', 'job/orders.4', change.put, change.del]]);
  assert.deepEqual(x.svc.tables().rows.filter((r) => r.line).map((r) => r.key).sort(), change.put);
  assert.equal(held.written, undefined);
  assert.ok(held.outside.every((o) => 'tests' in o), 'a place keeps its tests');
  assert.ok(held.uses.some((u) => u.where.some((w) => w.file === 'test/orders/more.test.mjs' && w.side === 'test')));
  // the module's providers for the merge gate, read from the branch's set
  assert.ok(x.svc.posted.slice(n).some((e) => e.kind === 'module.declared' && e.body.modules[0].name === 'orders'));
  assert.ok(out.some((l) => /^sent the uses of orders to the store as job\/orders\.4's at /.test(l)), out.join('\n'));
  // pushed again with nothing changed: the store holds that very data, nothing more is sent
  n = x.svc.posted.length;
  assert.equal(push(ctx, { _: [] }), 0);
  assert.deepEqual(usesPosts(x.svc.posted.slice(n)), []);
  // uses <m>: prints the reading, says how it stands against the branch's set, writes and sends nothing
  const u = fresh(x);
  n = x.svc.posted.length;
  assert.equal(usesCmd(u.ctx, 'orders'), 0);
  assert.ok(u.out.some((l) => l.startsWith('Uses of orders')));
  assert.ok(u.out.some((l) => /^the same as the uses the store holds for orders, .*nothing written/.test(l)), u.out.join('\n'));
  assert.ok(!existsSync(join(x.root, 'process/modules/orders.uses.json')));
  assert.equal(x.svc.posted.length, n);
  commit(x.root, { 'test/orders/third.test.mjs': "import { formatDay } from '../../src/dates/index.mjs';\nformatDay({ n: 5 });\n" });
  const v = fresh(x);
  assert.equal(usesCmd(v.ctx, 'orders'), 0);
  assert.ok(v.out.some((l) => /^differs from the uses the store holds for orders/.test(l)), v.out.join('\n'));
  git(['checkout', '-q', 'main'], { cwd: x.root });
});

test('store mode: push puts the commits on GitHub before it sends the uses, so a store that does not answer leaves the work on the branch; pushed again, the uses are sent', () => {
  const x = migrated();
  let down = true;
  const call = (cfg, path, o = {}) => { if (down && o.method === 'POST' && /\/(events|uses\/put)/.test(path)) { const e = new Error('the state service did not answer: TimeoutError'); e.unreachable = true; throw e; } return x.svc.call(cfg, path, o); };
  const { ctx } = ctxFor(x.root, x.gh, { serviceCall: call });
  git(['checkout', '-q', '-b', 'job/orders.5'], { cwd: x.root });
  const sha = commit(x.root, { 'test/orders/more.test.mjs': MORE });
  const n = x.svc.posted.length;
  assert.throws(() => push(ctx, { _: [] }), new RegExp(`pushed ${sha.slice(0, 10)} to job/orders\\.5, but the store did not record the uses of orders on job/orders\\.5 .*run the same command again`));
  assert.equal(git(['ls-remote', '--heads', 'origin', 'refs/heads/job/orders.5'], { cwd: x.root }).split(/\s/)[0], sha, 'the commits are on the branch');
  assert.deepEqual(usesPosts(x.svc.posted.slice(n)), []);
  down = false;
  assert.equal(push(ctx, { _: [] }), 0);
  assert.equal(usesPosts(x.svc.posted.slice(n)).at(-1).body.line, 'job/orders.5');
  git(['checkout', '-q', 'main'], { cwd: x.root });
});

test('store mode: a merge makes the branch\'s rows current, by key, and reads at the merge commit, from its code, a module the merge changed with no rows on its branch, its rows that differ sent as current', () => {
  const x = migrated();
  const { ctx } = fresh(x);
  git(['checkout', '-q', '-b', 'job/orders.5', 'tranche'], { cwd: x.root });
  commit(x.root, { 'test/orders/more.test.mjs': MORE });
  assert.deepEqual(writeUsesFiles(ctx, 'job/orders.5', { job: 'orders' }), ['orders']);
  const branchOrders = wholeOf(x.svc, 'orders', 'job/orders.5');
  // the same merge also changes report's code (no rows on the branch for it: say, a mechanical edit carried along)
  commit(x.root, { 'src/report/index.mjs': "import { formatDay, parseDay } from '../dates/index.mjs';\n/** @param {number} n @returns {string} */\nexport const show = (n) => formatDay(parseDay(String(n)));\n" });
  const h2 = git(['rev-parse', 'HEAD'], { cwd: x.root });
  git(['checkout', '-q', 'tranche'], { cwd: x.root });
  git(['merge', '-q', '--no-ff', '-m', 'Merge job/orders.5', 'job/orders.5'], { cwd: x.root });
  const sha = git(['rev-parse', 'HEAD'], { cwd: x.root });
  git(['checkout', '-q', 'main'], { cwd: x.root });
  const n = x.svc.posted.length;
  const reportWas = wholeOf(x.svc, 'report');
  const r = sendMergedUses(ctx, { branch: 'job/orders.5', pr: 5, commit: sha, head: h2 });
  assert.deepEqual(r, { merged: true, sent: ['report'] });
  const sent = usesPosts(x.svc.posted.slice(n));
  assert.deepEqual(sent.map((e) => [e.route, e.body.line, e.body.module ?? null]), [['/uses/merge', 'job/orders.5', null], ['/uses/put', '', 'report']]);
  // report's rows its new code changed, and those alone, written
  const change = byKey(reportWas, wholeOf(x.svc, 'report'));
  assert.deepEqual([sent[1].body.put.map((r) => r.key).sort(), sent[1].body.del.sort()], [change.put, change.del]);
  assert.ok(change.put.length < entryRows(wholeOf(x.svc, 'report')).length + change.del.length);
  assert.deepEqual(wholeOf(x.svc, 'orders'), branchOrders, 'orders: its branch rows made current');
  assert.deepEqual(x.svc.tables().rows.filter((r) => r.line), [], 'no row kept as the branch\'s');
  assert.deepEqual(x.svc.tables().held.filter((h) => h.line), []);
  const report = wholeOf(x.svc, 'report');
  assert.ok(report.uses.some((u) => u.item === 'parseDay'), 'report\'s rows as its code at the merge says');
  // a re-run: nothing more
  const m = x.svc.posted.length;
  sendMergedUses(fresh(x).ctx, { branch: 'job/orders.5', pr: 5, commit: sha, head: h2 });
  assert.equal(x.svc.posted.length, m);
});

test('store mode: notify reads the store\'s rows alone — the rows naming the changed module among the current rows — and tells as the store says, not as git\'s files', () => {
  const x = migrated({ keep: true });
  const { ctx } = fresh(x);
  // a job of dates (its bound narrowed) whose branch also changes orders' tests; pushed in store mode, then merged
  git(['checkout', '-q', '-b', 'job/dates.7', 'tranche'], { cwd: x.root });
  commit(x.root, { 'src/dates/index.mjs': DATES('1 to 30'), 'test/orders/more.test.mjs': MORE });
  writeUsesFiles(ctx, 'job/dates.7', { job: null, base: x.tip });
  const head = git(['rev-parse', 'HEAD'], { cwd: x.root });
  assert.ok(x.svc.tables().held.some((h) => h.line === 'job/dates.7' && h.module === 'orders'), 'orders\' rows on the branch');
  git(['checkout', '-q', 'tranche'], { cwd: x.root });
  git(['merge', '-q', '--no-ff', '-m', 'Merge job/dates.7', 'job/dates.7'], { cwd: x.root });
  const sha = git(['rev-parse', 'HEAD'], { cwd: x.root });
  git(['push', '-q', 'origin', 'tranche'], { cwd: x.root });
  git(['checkout', '-q', 'main'], { cwd: x.root });
  sendMergedUses(ctx, { branch: 'job/dates.7', pr: 7, commit: sha, head });
  const run = (svcCall) => {
    const gh = fakeGitHub(); converted(gh, MODULES);
    gh.s.prs.push({ number: 7, state: 'closed', merged_at: '2026-11-20T10:00:00Z', merge_commit_sha: sha, head: { ref: 'job/dates.7', sha: head }, base: { ref: 'tranche' } });
    const { ctx: c, out } = ctxFor(x.root, gh, svcCall ? { serviceCall: svcCall } : {});
    if (!svcCall) create(gh, 'o/product', ['waiting-work'], () => {});
    // (with a store, the merge command sends what this works out with the merge itself)
    if (svcCall) noticeOfMerge(c, 7, gh.getPR('o/product', 7), { store: true }); else assert.equal(notifyCmd(c, 7), 0);
    return { out, told: out.filter((l) => /TOLD/.test(l)) };
  };
  const reads = x.svc.reads.length;
  const fromStore = run(x.svc.call);
  const asked = x.svc.reads.slice(reads);
  assert.ok(asked.some((p) => /^GET \/uses\/users\?names=dates/.test(p)), asked.join('\n'));
  assert.match(fromStore.out.join('\n'), /TOLD orders/);
  assert.match(fromStore.out.join('\n'), /TOLD report/);
  assert.ok(fromStore.out.some((l) => /^the uses of \d+ of 4 module\(s\) read, \d+ from the store$/.test(l)), fromStore.out.join('\n'));
  // git's files (kept, but saying misc and no use) would tell no one: the GitHub backend reads them
  write(x.root, { 'process.json': config(READER) });
  const files = run(null);
  git(['checkout', '-q', '--', 'process.json'], { cwd: x.root });
  assert.doesNotMatch(files.out.join('\n'), /TOLD orders|TOLD report/);
  // the store says report names no dates item (its current rows so read at the merge): it is not told, whatever the files say
  sendRows(ctx, loadConfig(x.root), { line: '', sets: new Map([['report', { ...x.data.report, providers: [], uses: [] }]]) });
  const again = run(x.svc.call);
  assert.match(again.out.join('\n'), /TOLD orders/);
  assert.doesNotMatch(again.out.join('\n'), /TOLD report/);
});

test('store mode: the notice with a store that cannot be read stops, telling no one, and reads no file', () => {
  const x = migrated({ keep: true });
  git(['checkout', '-q', '-b', 'job/dates.8', 'tranche'], { cwd: x.root });
  commit(x.root, { 'src/dates/index.mjs': DATES('1 to 30') });
  git(['checkout', '-q', 'tranche'], { cwd: x.root });
  git(['merge', '-q', '--no-ff', '-m', 'Merge job/dates.8', 'job/dates.8'], { cwd: x.root });
  const sha = git(['rev-parse', 'HEAD'], { cwd: x.root });
  git(['checkout', '-q', 'main'], { cwd: x.root });
  const gh = fakeGitHub(); converted(gh, MODULES);
  gh.s.prs.push({ number: 8, state: 'closed', merged_at: '2026-11-20T10:00:00Z', merge_commit_sha: sha, head: { ref: 'job/dates.8', sha }, base: { ref: 'tranche' } });
  let down = false;
  const call = (cfg, path, o = {}) => { if (down && /\/uses\/(users|of)/.test(path)) { const e = new Error('the state service did not answer'); e.unreachable = true; throw e; } return x.svc.call(cfg, path, o); };
  const { ctx } = ctxFor(x.root, gh, { serviceCall: call });
  down = true;
  assert.throws(() => noticeOfMerge(ctx, 8, gh.getPR('o/product', 8), { store: true }), /the store's uses could not be read .*nothing is read in its place/);
});

test('store mode: related and check read the told module\'s rows from the store, as the branch holds them', () => {
  const x = migrated();
  const { ctx } = fresh(x);
  git(['checkout', '-q', '-b', 'job/orders.9', 'tranche'], { cwd: x.root });
  commit(x.root, { 'test/orders/index.test.mjs': "import { orderDay } from '../../src/orders/index.mjs';\norderDay('4');\n" });
  writeUsesFiles(ctx, 'job/orders.9', { job: 'orders' });
  git(['push', '-q', 'origin', 'job/orders.9'], { cwd: x.root });
  // check, in the checkout on the job's branch: its declared uses from the branch's rows (no file is there)
  const c = fresh(x);
  assert.equal(checkCmd(c.ctx, 'orders', {}), 0);
  assert.ok(c.out.some((l) => /^Check of orders: no disagreement found/.test(l)), c.out.join('\n'));
  git(['checkout', '-q', 'main'], { cwd: x.root });
  const gh = fakeGitHub();
  const pr = gh.createPR('o/product', { head: 'job/orders.9', base: 'tranche', draft: false });
  gh.addComment('o/product', pr.number, block(JOB_MARK, { module: 'orders', kind: 'told', work: ['notice'], uses: [{ module: 'dates', item: 'parseDay', places: ['src/orders/index.mjs:6 orderDay'] }] }));
  const r = fresh(x, gh);
  const reads = x.svc.reads.length;
  assert.equal(relatedCmd(r.ctx, pr.number), 0);
  assert.ok(x.svc.reads.slice(reads).some((p) => /^GET \/uses\/of\?modules=orders&line=job%2Forders\.9&cap=\d+$/.test(p)), x.svc.reads.slice(reads).join('\n'));
  assert.ok(r.out.some((l) => /test\/orders\/index\.test\.mjs/.test(l)), r.out.join('\n'));
  assert.ok(!r.out.some((l) => /has no uses file yet/.test(l)), 'the rows are read: not the whole module for want of a file');
});

test('store mode: close --nothing-to-change sends the job\'s rows and asks the store whether the branch holds rows of its own; nothing is committed or pushed', () => {
  const x = migrated();
  const gh = fakeGitHub();
  git(['checkout', '-q', '-b', 'job/orders.10', 'tranche'], { cwd: x.root });
  const sha = commit(x.root, { 'test/orders/more.test.mjs': MORE });
  git(['push', '-q', 'origin', 'job/orders.10'], { cwd: x.root });
  const pr = gh.createPR('o/product', { head: 'job/orders.10', base: 'tranche', draft: true });
  pr.head.sha = sha;
  gh.addComment('o/product', pr.number, block(JOB_MARK, { module: 'orders', kind: 'told', work: ['notice'], uses: [] }));
  const { ctx, out } = fresh(x, gh);
  const n = x.svc.posted.length;
  // it differs, so close goes on to mark it ready (with no test), which here wants the test record a changed test file needs
  assert.throws(() => close(ctx, pr.number, { _: [], 'nothing-to-change': 'nothing to do' }), /not marked ready/);
  assert.equal(git(['rev-parse', 'HEAD'], { cwd: x.root }), sha, 'no commit');
  assert.equal(git(['ls-remote', '--heads', 'origin', 'refs/heads/job/orders.10'], { cwd: x.root }).split(/\s/)[0], sha, 'nothing pushed');
  assert.ok(usesPosts(x.svc.posted.slice(n)).some((e) => e.route === '/uses/put' && e.body.line === 'job/orders.10'));
  assert.ok(out.some((l) => /the uses file of orders differs from tranche's: pull request \d+ merges, with no test/.test(l)), out.join('\n'));
  git(['checkout', '-q', 'main'], { cwd: x.root });
  // a job whose code says what the current rows say: no row differs, and it closes
  git(['checkout', '-q', '-b', 'job/misc.11', 'tranche'], { cwd: x.root });
  const s2 = commit(x.root, { 'src/misc/index.mjs': '/** @param {number} n @returns {number} */\nexport const twice = (n) => n + n;\n' });
  git(['push', '-q', 'origin', 'job/misc.11'], { cwd: x.root });
  const pr2 = gh.createPR('o/product', { head: 'job/misc.11', base: 'tranche', draft: true });
  pr2.head.sha = s2;
  gh.addComment('o/product', pr2.number, block(JOB_MARK, { module: 'misc', kind: 'told', work: ['notice'], uses: [] }));
  const c2 = fresh(x, gh);
  assert.equal(close(c2.ctx, pr2.number, { _: [], 'nothing-to-change': 'nothing to do' }), 0);
  assert.ok(c2.out.some((l) => /^closed pull request \d+ unmerged/.test(l)), c2.out.join('\n'));
  git(['checkout', '-q', 'main'], { cwd: x.root });
});

test('store mode: a tranche\'s merge into main sends no uses; a drop sends none either, and its merge reads the modules it restores at the merge commit, from their code, as current', () => {
  const x = migrated();
  const gh = fakeGitHub();
  git(['checkout', '-q', 'tranche'], { cwd: x.root });
  commit(x.root, { 'src/misc/extra.mjs': 'export const e = 1;\n' }, 'tranche work');
  git(['push', '-q', 'origin', 'tranche'], { cwd: x.root });
  git(['checkout', '-q', 'main'], { cwd: x.root });
  const tm = gh.createPR('o/product', { head: 'tranche', base: 'main', draft: false });
  tm.head.sha = git(['rev-parse', 'tranche'], { cwd: x.root });
  const intoMain = git(['commit-tree', git(['rev-parse', 'tranche^{tree}'], { cwd: x.root }), '-p', 'main', '-p', 'tranche', '-m', 'Merge tranche'], { cwd: x.root });
  gh.mergePR = (slug, n, head) => { gh.s.calls.push(['merge', n, head]); return { merged: true, sha: intoMain }; };
  let n = x.svc.posted.length;
  assert.equal(merge(fresh(x, gh).ctx, tm.number), 0);
  assert.deepEqual(usesPosts(x.svc.posted.slice(n)), []);
  git(['push', '-q', 'origin', `${intoMain}:refs/heads/main`], { cwd: x.root });
  git(['fetch', '-q', 'origin'], { cwd: x.root });
  git(['reset', '-q', '--hard', intoMain], { cwd: x.root });
  const mainOrders = wholeOf(x.svc, 'orders');
  // the next tranche changes orders and adds pricing (a module main lacks); their rows go current by merges
  git(['checkout', '-q', '-B', 'tranche', intoMain], { cwd: x.root });
  commit(x.root, {
    'test/orders/more.test.mjs': MORE,
    'process/modules/order.txt': 'dates\norders\nreport\nmisc\npricing\n',
    'process/modules/pricing.json': entry('pricing'),
    'src/pricing/index.mjs': "import { parseDay } from '../dates/index.mjs';\n/** @param {string} t @returns {number} */\nexport const price = (t) => parseDay(t).n;\n",
  }, 'tranche two');
  const t2 = git(['rev-parse', 'HEAD'], { cwd: x.root });
  git(['push', '-q', '--force', 'origin', 'tranche'], { cwd: x.root });
  git(['checkout', '-q', 'main'], { cwd: x.root });
  sendMergedUses(fresh(x).ctx, { branch: 'job/t2', pr: 40, commit: t2, head: t2 });
  assert.notDeepEqual(wholeOf(x.svc, 'orders'), mainOrders);
  assert.ok(wholeOf(x.svc, 'pricing').uses.length);
  // the drop: orders and pricing restored; nothing sent
  const d = fresh(x, gh);
  n = x.svc.posted.length;
  assert.equal(drop(d.ctx, { _: [], tranche: 't2' }), 0);
  assert.deepEqual(usesPosts(x.svc.posted.slice(n)), []);
  const tip = git(['ls-remote', '--heads', 'origin', 'refs/heads/drop/t2'], { cwd: x.root }).split(/\s/)[0];
  git(['fetch', '-q', 'origin', 'drop/t2'], { cwd: x.root });
  assert.ok(!git(['diff', '--name-only', t2, tip], { cwd: x.root }).split('\n').some((f) => f.endsWith('.uses.json')), 'no uses file restored');
  // its merge reads them at its commit: orders as main's code says, pricing (its files gone, the module list kept) with none
  const dm = git(['commit-tree', git(['rev-parse', `${tip}^{tree}`], { cwd: x.root }), '-p', t2, '-p', tip, '-m', 'Merge drop/t2'], { cwd: x.root });
  sendMergedUses(fresh(x).ctx, { branch: 'drop/t2', pr: 41, commit: dm, head: tip });
  assert.deepEqual(wholeOf(x.svc, 'orders'), mainOrders);
  assert.deepEqual(wholeOf(x.svc, 'pricing').uses, []);
});

test('outside store mode nothing is sent of the uses at a merge into main', () => {
  const root = makeRepo(product(STATE));
  const svc = memoryStore({ product: 'proddy' });
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  const gh = fakeGitHub();
  const tm = gh.createPR('o/product', { head: 'tranche', base: 'main', draft: false });
  const { ctx } = ctxFor(root, gh, { serviceCall: svc.call });
  assert.equal(storeMode(ctx), false);
  assert.equal(merge(ctx, tm.number), 0);
  assert.deepEqual(usesPosts(svc.posted), []);
});

test('store mode: p4 test, bringing its base in, sends the branch\'s rows at the head it tests (as push does) and commits no uses file', () => {
  const x = migrated();
  const gh = fakeGitHub();
  const branch = 'job/orders.12';
  git(['checkout', '-q', '-b', branch, 'tranche'], { cwd: x.root });
  const sha = commit(x.root, { 'test/orders/more.test.mjs': MORE });
  assert.equal(push(fresh(x, gh).ctx, { _: [] }), 0);
  const pr = gh.createPR('o/product', { head: branch, base: 'tranche', draft: true });
  gh.addComment('o/product', pr.number, block(JOB_MARK, { module: 'orders', work: ['R2'], kind: 'ordinary' }));
  pr.head.sha = sha;
  assert.ok(wholeOf(x.svc, 'orders', branch).uses.some((u) => u.where.some((w) => w.file === 'test/orders/more.test.mjs')));
  // the tranche moves on with another use of dates in orders' tests: the base brought in changes orders' uses
  git(['checkout', '-q', 'tranche'], { cwd: x.root });
  commit(x.root, { 'test/orders/base.test.mjs': "import { formatDay } from '../../src/dates/index.mjs';\nformatDay({ n: 2 });\n" });
  git(['push', '-q', 'origin', 'tranche'], { cwd: x.root });
  git(['checkout', '-q', branch], { cwd: x.root });
  const runner = () => [{ name: 'orders', ok: true, passed: 1, failed: 0, code: 0, check: { code: 0, out: '' } }];
  assert.equal(testCmd(fresh(x, gh).ctx, pr.number, { runner }), 0);
  const head = git(['rev-parse', 'HEAD'], { cwd: x.root });
  assert.notEqual(head, sha);
  assert.equal(git(['rev-parse', 'HEAD^'], { cwd: x.root }), sha, 'the base merged in, and no commit of a uses file after it');
  assert.ok(!git(['diff', '--name-only', sha, head], { cwd: x.root }).split('\n').some((f) => f.endsWith('.uses.json')));
  const now = wholeOf(x.svc, 'orders', branch);
  for (const f of ['test/orders/more.test.mjs', 'test/orders/base.test.mjs']) assert.ok(now.uses.some((u) => u.where.some((w) => w.file === f)), f);
  git(['checkout', '-q', 'main'], { cwd: x.root });
});

test('store mode: import and reconcile\'s module list reads each module\'s providers from the store, not from git\'s files', () => {
  const x = migrated({ keep: true });
  const { ctx } = fresh(x);
  const direct = allDirectUsesAt(ctx, git(['rev-parse', 'HEAD'], { cwd: x.root }));
  assert.deepEqual(direct.get('orders'), ['dates']);
  assert.deepEqual(direct.get('report'), ['dates']);
  // git's files say misc (later in the order): read from them, neither has an earlier provider
  write(x.root, { 'process.json': config(READER) });
  const files = allDirectUsesAt(ctxFor(x.root, fakeGitHub()).ctx, git(['rev-parse', 'HEAD'], { cwd: x.root }));
  git(['checkout', '-q', '--', 'process.json'], { cwd: x.root });
  assert.deepEqual(files.get('orders'), []);
});

// Forty modules to a question of the store (usesread.mjs storeUses): with modules past forty (those with no set, `ghost-n`),
// the sets are read in two questions, and a caller that takes them as they arrive holds no more than one question's.
const GHOSTS = Array.from({ length: 41 }, (_, i) => `ghost-${i}`);
const moduleReads = (svc) => svc.reads.filter((r) => r.startsWith('GET /uses/of?')).length;

test('store mode: storeUses with `each` hands each module\'s set on as its question of forty is answered, keeping none, each module once', () => {
  const x = migrated();
  const { ctx } = fresh(x);
  const want = [...MODULES, ...GHOSTS];
  const first = moduleReads(x.svc);
  const seen = [];
  const got = storeUses(ctx, want, { current: true }, { each: (m, d) => seen.push({ m, d, asked: moduleReads(x.svc) - first }) });
  assert.deepEqual([...got].sort(), [...want].sort(), 'the answer names the modules handed, not their sets');
  assert.deepEqual(seen.map((e) => e.m).sort(), [...want].sort(), 'each module once');
  // the sets of the first question's modules are handed on before the second question is asked (a module the store does not
  // know, none on any side, is handed as none once every question is answered)
  assert.equal(moduleReads(x.svc) - first, 2, 'two questions');
  assert.ok(seen.filter((e) => MODULES.includes(e.m)).every((e) => e.asked === 1), JSON.stringify(seen.map((e) => [e.m, e.asked])));
  for (const e of seen) assert.deepEqual(e.d, MODULES.includes(e.m) ? wholeOf(x.svc, e.m) : null, e.m);
  // without `each`, the same sets in a map, as before
  const all = storeUses(ctx, want, { current: true });
  for (const m of want) assert.deepEqual(all.get(m), seen.find((e) => e.m === m).d, m);
});

test('store mode: a folder filled from the store (notify\'s sides, push\'s head) has each question\'s files written before the next question is asked', () => {
  const x = migrated();
  const dir = mkdtempSync(join(tmpdir(), 'p4-fill-'));
  write(dir, { 'process.json': readFileSync(join(x.root, 'process.json'), 'utf8') });
  const atAsk = [];
  const call = (cfg, path, o) => {
    if (/\/uses\/of\?/.test(path) && !/after=/.test(path)) atAsk.push(MODULES.filter((m) => existsSync(join(dir, `process/modules/${m}.uses.json`))));
    return x.svc.call(cfg, path, o);
  };
  const { ctx } = ctxFor(x.root, x.gh, { serviceCall: call });
  assert.deepEqual(fillFolder(ctx, dir, loadTree(x.root).cfg, [...MODULES, ...GHOSTS], { current: true }), [...MODULES].sort());
  assert.deepEqual(atAsk, [[], MODULES], 'the first question\'s files are written before the second is asked');
  for (const m of MODULES) assert.ok(same(readUses(dir, m), x.data[m]), m);
});

test('store mode: walk areas\' users (usersMap) keep only each set\'s providers, read forty to a question, and say what the whole sets say', () => {
  const x = migrated();
  const { ctx } = fresh(x);
  const tree = loadTree(x.root);
  const before = moduleReads(x.svc);
  const read = usesReader(ctx, { current: true, dir: tree.root, cfg: tree.cfg }, { prefetch: tree.modules.map((m) => m.id), keep: providersOnly });
  const users = usersMap(tree, { read });
  assert.equal(moduleReads(x.svc), before + 1, 'one question for the four modules');
  assert.deepEqual(read('orders'), { providers: x.data.orders.providers, orderFaults: [] }, 'only the providers kept');
  assert.deepEqual(users, usersMap(tree, { read: usesReader(ctx, { current: true }) }));
  assert.deepEqual(users.get('dates'), ['orders', 'report']);
});

test('store mode: the users of a changed module list are found from the store\'s rows naming its modules, not from every module\'s rows', () => {
  const x = migrated();
  const { ctx } = fresh(x);
  const reads = x.svc.reads.length;
  assert.deepEqual([...usesNaming(ctx, ['dates'], MODULES)], ['orders', 'report']);
  assert.deepEqual([...usesNaming(ctx, ['misc', 'report'], MODULES)], []);
  const asked = x.svc.reads.slice(reads);
  assert.ok(asked.some((r) => /^GET \/uses\/users\?names=dates&kinds=use%2Cmock%2Corder-fault/.test(r)), asked.join('\n'));
  assert.ok(!asked.some((r) => r.startsWith('GET /uses/of')), asked.join('\n'));
  // the same as reading each module's whole set
  const whole = usesFor(ctx, MODULES, { current: true });
  const names = (d, t) => [...(d?.providers ?? []), ...(d?.uses ?? []).map((u) => u.provider), ...(d?.orderFaults ?? []).map((o) => o.provider)].includes(t);
  for (const t of MODULES) assert.deepEqual([...usesNaming(ctx, [t], MODULES)], MODULES.filter((m) => names(whole.get(m), t)), t);
  // push on a branch that changes the module list (dates' entry): its users found by the rows naming dates, and misc, which
  // names none of the modules it touches, is never asked of the store
  git(['checkout', '-q', '-b', 'work/list', 'tranche'], { cwd: x.root });
  commit(x.root, { 'process/modules/dates.json': { ...entry('dates'), public: ['src/dates/index.mjs', 'src/dates/more.mjs'] } });
  const n = x.svc.reads.length;
  writeUsesFiles(ctx, 'work/list', { base: x.tip });
  const push = x.svc.reads.slice(n);
  assert.ok(push.some((r) => /^GET \/uses\/users\?names=dates&/.test(r)), push.join('\n'));
  const named = push.filter((r) => r.startsWith('GET /uses/of?')).map((r) => decodeURIComponent(new URL(`https://x${r.slice(4)}`).searchParams.get('modules')));
  assert.ok(named.length && named.every((ms) => !ms.split(',').includes('misc')), named.join('\n'));
  assert.ok(named.some((ms) => ms.split(',').includes('orders')) && named.some((ms) => ms.split(',').includes('report')), named.join('\n'));
  git(['checkout', '-q', 'main'], { cwd: x.root });
});

test('a uses entry of about 3 MB is sent in pieces, one to a request, each well under the store\'s bound, and read back whole', () => {
  const svc = memoryStore({ product: 'proddy' });
  const root = makeRepo(product(STATE));
  const { ctx } = ctxFor(root, fakeGitHub(), { serviceCall: svc.call });
  const where = Array.from({ length: 42000 }, (_, i) => ({ file: `src/orders/part-${i % 9}.mjs`, side: 'code', line: i + 1, in: `f${i}` }));
  const data = { module: 'orders', uses: [{ provider: 'dates', item: `Expanded<${'x'.repeat(4000)}>`, itemKind: 'type', type: 'read', route: 'direct', standard: true, where }, { provider: 'dates', item: 'parseDay', itemKind: 'function', type: 'call', route: 'direct', standard: true, where: [] }] };
  const r = sendRows(ctx, loadConfig(root), { line: 'job/orders.1', sets: new Map([['orders', data]]) });
  assert.deepEqual(r.sent, ['orders']);
  const sizes = usesPosts(svc.posted).map((e) => JSON.stringify(e.body).length);
  assert.ok(sizes.length > 6 && sizes.every((n) => n < 1024 * 1024), JSON.stringify(sizes));
  assert.deepEqual(wholeOf(svc, 'orders', 'job/orders.1'), fileOf('orders', entryRows(data)));
});

test('a large entry with a character outside the basic plane on the cut of a piece and of a row reads back whole; a send begun again after a broken one is taken', () => {
  const svc = memoryStore({ product: 'proddy' });
  const root = makeRepo(product(STATE));
  const { ctx } = ctxFor(root, fakeGitHub(), { serviceCall: svc.call });
  const head = JSON.stringify({ provider: 'dates', item: 'Long', where: [''] }).indexOf('""') + 1; // where the text in `where` begins
  // the astral character's halves straddle the tool's piece cut (400 K) and the store's row cut (600 K)
  const at = (n) => 'a'.repeat(n - head - 1);
  const text = `${at(400 * 1024)}\u{1F600}${'b'.repeat(200 * 1024 - 2)}\u{1F600}${'c'.repeat(300 * 1024)}`;
  const data = { module: 'orders', uses: [{ provider: 'dates', item: 'Long', where: [text] }] };
  const [row] = entryRows(data);
  assert.equal(JSON.stringify(row.v).codePointAt(400 * 1024 - 1), 0x1f600, 'on the piece cut');
  assert.equal(JSON.stringify(row.v).codePointAt(600 * 1024 - 1), 0x1f600, 'on the row cut');
  // a broken send left two of five pieces under the staging line: the send begun again starts clean
  for (const piece of [0, 1]) svc.call(null, P('uses/put'), { method: 'POST', body: { module: 'orders', line: 'job/orders.2', put: [{ key: row.key, k: 'use', piece, of: 5, text: 'x' }] } });
  sendRows(ctx, loadConfig(root), { line: 'job/orders.2', sets: new Map([['orders', data]]) });
  assert.equal(wholeOf(svc, 'orders', 'job/orders.2').uses[0].where[0], text);
  // its last piece sent again (its answer lost): done, nothing written
  const last = usesPosts(svc.posted).at(-1).body;
  assert.equal(svc.call(null, P('uses/put'), { method: 'POST', body: last }).written, 0);
  svc.call(null, P('uses/merge'), { method: 'POST', body: { line: 'job/orders.2' } });
  assert.equal(wholeOf(svc, 'orders').uses[0].where[0], text);
  assert.deepEqual(svc.q("SELECT line FROM use_rows WHERE line <> ''"), [], 'nothing staged or on the line left');
});
