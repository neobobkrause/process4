// The uses data in the store only, U2 (process/research/uses-store-only-09dec.md): store mode in the accessor and the writers.
// A product is in store mode once its store records `uses.migrated`; there every reader reads the store's sets (filling the
// folders it reads from them), a store that cannot be read stops the command, push/test/close send the uses data they compute
// as the branch's sets and commit no file, `uses <m>` prints it, a merge reads at the merge commit only the modules whose set
// it does not make current, a drop points its branch at main's sets, and a tranche's merge into main points main at the
// current sets. The fake service (usesservice.mjs) folds the events through the service's own reducer and keeps the rows
// with its own table code, so the tool is tested against the real store semantics.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { close, drop, merge, push } from '../lib/commands.mjs';
import { sendUsesProjections } from '../lib/jobevents.mjs';
import { checkCmd, notifyCmd, relatedCmd } from '../lib/notify.mjs';
import { sendMergedUses, usesCmd, writeUsesFiles } from '../lib/usescmd.mjs';
import { testCmd } from '../lib/testrun.mjs';
import { allDirectUsesAt } from '../lib/uses.mjs';
import { fillFolder, fillSide, storeMode, storeUses, usesDiffer, usesFor, usesNaming, usesReader } from '../lib/usesread.mjs';
import { providersOnly, readUses, sameUses, usersMap, usesText } from '../lib/usesfile.mjs';
import { loadTree } from '../lib/notice/model.mjs';
import { branchSet } from '../lib/usesstore.mjs';
import { block } from '../lib/github.mjs';
import { JOB_MARK } from '../lib/round.mjs';
import { create } from '../lib/state.mjs';
import { git } from '../lib/util.mjs';
import { commit, config, converted, ctxFor, fakeGitHub, makeRepo, write } from './helpers.mjs';
import { withUsesFiles } from './usesfiles.mjs';
import { memoryStore } from './usesservice.mjs';

process.env.P4_SPOOL_DIR = mkdtempSync(join(tmpdir(), 'p4-storeonly-spool-'));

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

/**
 * A product migrated to store mode: each module's uses file sent as its current set, `uses.migrated` recorded, and the files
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
  sendUsesProjections(ctx, tip);
  const data = Object.fromEntries(MODULES.map((m) => [m, readUses(root, m)]));
  svc.call(null, P('events'), { method: 'POST', body: { key: `uses.migrated:${tip}`, kind: 'uses.migrated', body: { tip, main: null, modules: MODULES.length } } });
  if (keep) commit(root, Object.fromEntries(MODULES.map((m) => [`process/modules/${m}.uses.json`, usesText({ ...data[m], providers: ['misc'], uses: [] })])), 'stale uses files');
  else { git(['rm', '-q', ...usesFiles], { cwd: root }); git(['commit', '-q', '-m', 'the uses files deleted: the store holds them'], { cwd: root }); }
  git(['branch', '-q', 'tranche'], { cwd: root });
  git(['push', '-q', 'origin', 'main', 'tranche'], { cwd: root });
  return { root, svc, gh, ctx: ctxFor(root, gh, { serviceCall: svc.call }).ctx, out, data, tip };
}
const fresh = (x, gh = x.gh) => ctxFor(x.root, gh, { serviceCall: x.svc.call });
const usesEvents = (posted) => posted.filter((e) => e.kind.startsWith('uses.'));
const wholeOf = (svc, module, q = '') => svc.call(null, `${P('uses/module')}?modules=${module}&whole=on${q}`).files[module] ?? null;

test('store mode: on once the store records uses.migrated, read once for a command; off with no service, before the mark, or on a store from before store mode', () => {
  const root = makeRepo(product(STATE));
  const svc = memoryStore({ product: 'proddy' });
  const at = () => ctxFor(root, fakeGitHub(), { serviceCall: svc.call }).ctx;
  sendUsesProjections(at(), git(['rev-parse', 'HEAD'], { cwd: root }));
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
  assert.ok(sameUses(usesFor(a.ctx, ['orders'], { current: true }).get('orders'), readUses(root, 'orders')), 'the file is read');
  assert.equal(checkCmd(ctxFor(root, fakeGitHub(), { serviceCall: svc.call }).ctx, 'orders', {}), 0);
  // migrated, the files deleted: the store unreachable stops the command (fail closed)
  const x = migrated();
  x.svc.o.down = true;
  assert.throws(() => storeMode(fresh(x).ctx), /the store's uses index could not be read .*cannot be told, and this checkout holds no uses file/);
  assert.throws(() => checkCmd(fresh(x).ctx, 'orders', {}), /the store's uses index could not be read/);
  x.svc.o.down = false;
});

test('store mode fails closed: a store reached and then lost, or one rebuilding, stops the command with its reason, and no uses file is read in its place', () => {
  const x = migrated({ keep: true });
  // a store reached once, then lost: the read stops, never falling back to the file git still holds
  const { ctx } = fresh(x);
  assert.equal(storeMode(ctx), true);
  x.svc.o.down = true;
  assert.throws(() => usesFor(ctx, ['orders'], { current: true }), /the store's uses could not be read for orders .*nothing is read in its place/);
  x.svc.o.down = false;
  // rebuilding: the index still says the uses data is held there (the fold says it); its reads stop with the reason
  x.svc.o.rebuilding = true;
  const r = fresh(x).ctx;
  assert.equal(storeMode(r), true);
  assert.throws(() => usesFor(r, ['orders'], { current: true }), /the store's uses could not be read for orders \(.*rebuilding/);
  x.svc.o.rebuilding = false;
  assert.ok(sameUses(usesFor(fresh(x).ctx, ['orders'], { current: true }).get('orders'), x.data.orders));
});

test('store mode: every form is read from the store\'s sets, never from the uses files git holds; a branch with no set of its own reads the current set; usesDiffer compares the sets', () => {
  const x = migrated({ keep: true });
  const { ctx } = fresh(x);
  // git's files say misc and no use; the store's sets are read
  const cur = usesFor(ctx, MODULES, { current: true, commit: 'HEAD' });
  for (const m of MODULES) assert.ok(sameUses(cur.get(m), x.data[m]), m);
  assert.ok(sameUses(usesReader(ctx, { current: true, dir: x.root })('orders'), x.data.orders));
  assert.equal(usesFor(ctx, ['nobody'], { current: true }).get('nobody'), null, 'a module with no set reads as none');
  // a prefetching reader asks the store once for every module it names
  const before = x.svc.reads.filter((r) => r.startsWith('GET /uses/module')).length;
  const read = usesReader(ctx, { current: true }, { prefetch: MODULES });
  for (const m of MODULES) read(m);
  assert.equal(x.svc.reads.filter((r) => r.startsWith('GET /uses/module')).length, before + 1);
  // a branch's set (push sends it: below) is read on the branch; a module it has none of reads the current set
  git(['checkout', '-q', '-b', 'job/orders.3'], { cwd: x.root });
  commit(x.root, { 'test/orders/more.test.mjs': MORE });
  assert.deepEqual(writeUsesFiles(ctx, 'job/orders.3', { job: 'orders' }), ['orders']);
  const head = git(['rev-parse', 'HEAD'], { cwd: x.root });
  const on = usesFor(ctx, ['orders', 'report'], { branch: 'job/orders.3', head });
  assert.ok(!sameUses(on.get('orders'), x.data.orders) && on.get('orders').uses.some((u) => u.where.some((w) => w.file === 'test/orders/more.test.mjs')));
  assert.ok(sameUses(on.get('report'), x.data.report));
  assert.equal(usesDiffer(ctx, 'orders', { current: true, commit: x.tip }, { branch: 'job/orders.3', head, commit: head }), true);
  assert.equal(usesDiffer(ctx, 'report', { current: true, commit: x.tip }, { branch: 'job/orders.3', head, commit: head }), false);
  // a written-out side's folder takes the store's set (related's side)
  const dir = mkdtempSync(join(tmpdir(), 'p4-side-'));
  write(dir, { 'process.json': readFileSync(join(x.root, 'process.json'), 'utf8'), 'process/modules/orders.uses.json': '{"module":"orders","stale":true}\n' });
  assert.deepEqual(fillSide(ctx, dir, ['orders', 'nobody'], { branch: 'job/orders.3', head, commit: head }), { store: ['orders'], files: [] });
  assert.ok(sameUses(readUses(dir, 'orders'), on.get('orders')));
  // read in pages of a few hundred bytes (each set over several pages, the modules' rows interleaved), every set put together
  // here is the very object the store's whole answer gives, current and on the branch (store-stalls-09dec: no set is asked whole)
  const small = (cfg, path, o) => x.svc.call(cfg, path.replace(/cap=\d+/, 'cap=300'), o);
  const sc = ctxFor(x.root, x.gh, { serviceCall: small }).ctx;
  const pagesBefore = x.svc.reads.length;
  const paged = usesFor(sc, MODULES, { current: true });
  assert.ok(x.svc.reads.slice(pagesBefore).filter((p) => /^GET \/uses\/module\?/.test(p)).length > 3, 'several pages');
  for (const m of MODULES) assert.deepEqual(paged.get(m), wholeOf(x.svc, m), m);
  assert.deepEqual(usesFor(sc, ['orders'], { branch: 'job/orders.3', head }).get('orders'), wholeOf(x.svc, 'orders', '&branch=job%2Forders.3'));
  // a set that changes between its pages (made current meanwhile) is read again from its start, never put together from two sets
  let flip = 0;
  const changing = (cfg, path, o) => {
    const r = small(cfg, path, o);
    if (/^\/p\/proddy\/uses\/module\?/.test(path) && /after=0&/.test(path) && flip++ === 0) return { ...r, sets: { ...r.sets, orders: { ...r.sets.orders, set: 'f'.repeat(24) } } };
    return r;
  };
  assert.deepEqual(usesFor(ctxFor(x.root, x.gh, { serviceCall: changing }).ctx, ['orders'], { current: true }).get('orders'), wholeOf(x.svc, 'orders'));
  assert.ok(flip > 1, 'read again');
  git(['checkout', '-q', 'main'], { cwd: x.root });
});

test('store mode: push sends the uses it computes as the branch\'s set, whole but the written stamp and takesIn, and commits no uses file; pushed again unchanged, nothing; uses <m> prints it and writes nothing', () => {
  const x = migrated();
  const { ctx, out } = fresh(x);
  git(['checkout', '-q', '-b', 'job/orders.4'], { cwd: x.root });
  const sha = commit(x.root, { 'test/orders/more.test.mjs': MORE });
  let n = x.svc.posted.length;
  assert.equal(push(ctx, { _: [] }), 0);
  assert.equal(git(['rev-parse', 'HEAD'], { cwd: x.root }), sha, 'no commit of a uses file');
  assert.equal(git(['ls-remote', '--heads', 'origin', 'refs/heads/job/orders.4'], { cwd: x.root }).split(/\s/)[0], sha);
  assert.ok(!existsSync(join(x.root, 'process/modules/orders.uses.json')), 'no uses file in the checkout');
  const sent = usesEvents(x.svc.posted.slice(n));
  const head = sent.at(-1);
  assert.deepEqual([head.kind, head.body.branch, head.body.commit, 'blob' in head.body], ['uses.set', 'job/orders.4', sha, false]);
  assert.ok(!head.body.head.keys.includes('written'), 'no written stamp');
  assert.ok(head.body.head.keys.includes('packages') && !head.body.head.keys.includes('takesIn'), 'whole (G3) but takesIn, which no reader reads from the store');
  const held = wholeOf(x.svc, 'orders', '&branch=job/orders.4');
  assert.equal(held.written, undefined);
  assert.ok(held.outside.every((o) => 'tests' in o), 'a place keeps its tests');
  assert.ok(held.uses.some((u) => u.where.some((w) => w.file === 'test/orders/more.test.mjs' && w.side === 'test')));
  // the module's providers for the merge gate, read from the branch's set
  assert.ok(x.svc.posted.slice(n).some((e) => e.kind === 'module.declared' && e.body.modules[0].name === 'orders'));
  assert.ok(out.some((l) => /^sent the uses of orders to the store as job\/orders\.4's set at /.test(l)), out.join('\n'));
  // pushed again with nothing changed: the store holds that very data, nothing more is sent
  n = x.svc.posted.length;
  assert.equal(push(ctx, { _: [] }), 0);
  assert.deepEqual(usesEvents(x.svc.posted.slice(n)), []);
  // uses <m>: prints the reading, says how it stands against the branch's set, writes and sends nothing
  const u = fresh(x);
  n = x.svc.posted.length;
  assert.equal(usesCmd(u.ctx, 'orders'), 0);
  assert.ok(u.out.some((l) => l.startsWith('Uses of orders')));
  assert.ok(u.out.some((l) => /^the same as the set the store holds for orders, .*nothing written/.test(l)), u.out.join('\n'));
  assert.ok(!existsSync(join(x.root, 'process/modules/orders.uses.json')));
  assert.equal(x.svc.posted.length, n);
  commit(x.root, { 'test/orders/third.test.mjs': "import { formatDay } from '../../src/dates/index.mjs';\nformatDay({ n: 5 });\n" });
  const v = fresh(x);
  assert.equal(usesCmd(v.ctx, 'orders'), 0);
  assert.ok(v.out.some((l) => /^differs from the set the store holds for orders/.test(l)), v.out.join('\n'));
  git(['checkout', '-q', 'main'], { cwd: x.root });
});

test('store mode: push puts the commits on GitHub before it sends the uses, so a store that does not answer leaves the work on the branch; pushed again, the uses are sent', () => {
  const x = migrated();
  let down = true;
  const call = (cfg, path, o = {}) => { if (down && o.method === 'POST' && /\/events/.test(path)) { const e = new Error('the state service did not answer: TimeoutError'); e.unreachable = true; throw e; } return x.svc.call(cfg, path, o); };
  const { ctx } = ctxFor(x.root, x.gh, { serviceCall: call });
  git(['checkout', '-q', '-b', 'job/orders.5'], { cwd: x.root });
  const sha = commit(x.root, { 'test/orders/more.test.mjs': MORE });
  const n = x.svc.posted.length;
  assert.throws(() => push(ctx, { _: [] }), new RegExp(`pushed ${sha.slice(0, 10)} to job/orders\\.5, but the store did not record the uses set of orders .*run the same command again`));
  assert.equal(git(['ls-remote', '--heads', 'origin', 'refs/heads/job/orders.5'], { cwd: x.root }).split(/\s/)[0], sha, 'the commits are on the branch');
  assert.deepEqual(usesEvents(x.svc.posted.slice(n)), []);
  down = false;
  assert.equal(push(ctx, { _: [] }), 0);
  assert.equal(usesEvents(x.svc.posted.slice(n)).at(-1).body.branch, 'job/orders.5');
  git(['checkout', '-q', 'main'], { cwd: x.root });
});

test('store mode: a merge makes the branch\'s sets current, and reads at the merge commit, from its code, a module the merge changed with no set on its branch, sent as current with no blob', () => {
  const x = migrated();
  const { ctx } = fresh(x);
  git(['checkout', '-q', '-b', 'job/orders.5', 'tranche'], { cwd: x.root });
  commit(x.root, { 'test/orders/more.test.mjs': MORE });
  assert.deepEqual(writeUsesFiles(ctx, 'job/orders.5', { job: 'orders' }), ['orders']);
  const head = git(['rev-parse', 'HEAD'], { cwd: x.root });
  const set = x.svc.s.uses_branch['job/orders.5'].orders.set;
  // the same merge also changes report's code (no set on the branch for it: say, a mechanical edit carried along)
  commit(x.root, { 'src/report/index.mjs': "import { formatDay, parseDay } from '../dates/index.mjs';\n/** @param {number} n @returns {string} */\nexport const show = (n) => formatDay(parseDay(String(n)));\n" });
  const h2 = git(['rev-parse', 'HEAD'], { cwd: x.root });
  git(['checkout', '-q', 'tranche'], { cwd: x.root });
  git(['merge', '-q', '--no-ff', '-m', 'Merge job/orders.5', 'job/orders.5'], { cwd: x.root });
  const sha = git(['rev-parse', 'HEAD'], { cwd: x.root });
  git(['checkout', '-q', 'main'], { cwd: x.root });
  const n = x.svc.posted.length;
  const r = sendMergedUses(ctx, { branch: 'job/orders.5', pr: 5, commit: sha, head: h2 });
  assert.deepEqual(r, { merged: true, sent: ['report'] });
  const sent = usesEvents(x.svc.posted.slice(n));
  assert.deepEqual(sent[0].body, { branch: 'job/orders.5', pr: 5, commit: sha, head: h2 });
  const reread = sent.filter((e) => e.kind === 'uses.set');
  assert.deepEqual(reread.map((e) => [e.body.module, e.body.commit, 'blob' in e.body, 'branch' in e.body]), [['report', sha, false, false]]);
  assert.equal(x.svc.s.uses_index.orders.set, set, 'orders: its branch set made current');
  assert.equal(x.svc.s.uses_index.report.commit, sha);
  const report = wholeOf(x.svc, 'report');
  assert.ok(report.uses.some((u) => u.item === 'parseDay'), 'report\'s set as its code at the merge says');
  assert.equal(report.written, undefined);
  assert.ok(head !== h2, 'the branch\'s head moved past the set it sent');
  // a re-run: duplicates, nothing more
  const m = x.svc.posted.length;
  sendMergedUses(fresh(x).ctx, { branch: 'job/orders.5', pr: 5, commit: sha, head: h2 });
  assert.equal(x.svc.posted.length, m);
});

test('store mode: a module the store flags stale at a merge is read at the merge commit and sent whole, which clears the flag, keeping a conversion\'s cleared mark', () => {
  const x = migrated();
  const { ctx } = fresh(x);
  const work = (b, file) => {
    git(['checkout', '-q', '-b', b, 'tranche'], { cwd: x.root });
    commit(x.root, { [file]: MORE });
    writeUsesFiles(ctx, b, { job: 'orders', conversion: true });
    return git(['rev-parse', 'HEAD'], { cwd: x.root });
  };
  // b and c both change orders from the current set; b merges first, so c's set (formed from the set b replaced) is stale
  const hb = work('job/orders.6', 'test/orders/b.test.mjs');
  const hc = work('job/orders.7', 'test/orders/c.test.mjs');
  git(['checkout', '-q', 'tranche'], { cwd: x.root });
  git(['merge', '-q', '--no-ff', '-m', 'Merge job/orders.6', 'job/orders.6'], { cwd: x.root });
  const mb = git(['rev-parse', 'HEAD'], { cwd: x.root });
  git(['merge', '-q', '--no-ff', '-m', 'Merge job/orders.7', 'job/orders.7'], { cwd: x.root });
  const mc = git(['rev-parse', 'HEAD'], { cwd: x.root });
  git(['checkout', '-q', 'main'], { cwd: x.root });
  // each branch's set went as a change against the current set, so the store knows what it was formed from
  assert.equal(x.svc.s.uses_branch['job/orders.7'].orders.root, x.svc.s.uses_index.orders.set);
  sendMergedUses(ctx, { branch: 'job/orders.6', pr: 6, commit: mb, head: hb });
  const n = x.svc.posted.length;
  const r = sendMergedUses(fresh(x).ctx, { branch: 'job/orders.7', pr: 7, commit: mc, head: hc });
  assert.deepEqual(r.sent, ['orders'], 'stale: read at the merge commit');
  const sent = usesEvents(x.svc.posted.slice(n));
  assert.deepEqual(sent.filter((e) => e.kind === 'uses.set').map((e) => [e.body.module, e.body.commit, e.body.base]), [['orders', mc, undefined]], 'whole');
  assert.deepEqual(x.svc.s.uses_stale, {});
  assert.equal(x.svc.s.uses_past.orders.find((p) => p.pr === 7).after, x.svc.s.uses_index.orders.set, 'the merge\'s after set');
  // the current set is what the code at c's merge says: both tests
  const now = wholeOf(x.svc, 'orders');
  for (const f of ['test/orders/b.test.mjs', 'test/orders/c.test.mjs']) assert.ok(now.uses.some((u) => u.where.some((w) => w.file === f)), f);
  assert.equal(now.cleared, true, 'a converted module keeps its cleared mark when read again at the merge');
  // uses <m> on the converted module at that code: the same as the store's set (the mark is not a difference; civicsmith, 12 Dec)
  git(['checkout', '-q', 'tranche'], { cwd: x.root });
  const u = fresh(x);
  assert.equal(usesCmd(u.ctx, 'orders'), 0);
  assert.ok(u.out.some((l) => /^the same as the set the store holds for orders/.test(l)), u.out.join('\n'));
  git(['checkout', '-q', 'main'], { cwd: x.root });
});

test('store mode: notify reads the store\'s sets alone — the rows naming the changed module among the current sets, and the before sets of the modules the merge replaced — and tells as the store says, not as git\'s files', () => {
  const x = migrated({ keep: true });
  const { ctx } = fresh(x);
  // a job of dates (its bound narrowed) whose branch also changes orders' tests; pushed in store mode, then merged
  git(['checkout', '-q', '-b', 'job/dates.7', 'tranche'], { cwd: x.root });
  commit(x.root, { 'src/dates/index.mjs': DATES('1 to 30'), 'test/orders/more.test.mjs': MORE });
  writeUsesFiles(ctx, 'job/dates.7', { job: null, base: x.tip });
  const head = git(['rev-parse', 'HEAD'], { cwd: x.root });
  assert.ok(x.svc.s.uses_branch['job/dates.7'].orders, 'orders\' set on the branch');
  git(['checkout', '-q', 'tranche'], { cwd: x.root });
  git(['merge', '-q', '--no-ff', '-m', 'Merge job/dates.7', 'job/dates.7'], { cwd: x.root });
  const sha = git(['rev-parse', 'HEAD'], { cwd: x.root });
  git(['push', '-q', 'origin', 'tranche'], { cwd: x.root });
  git(['checkout', '-q', 'main'], { cwd: x.root });
  sendMergedUses(ctx, { branch: 'job/dates.7', pr: 7, commit: sha, head });
  assert.ok(x.svc.s.uses_past.orders.some((p) => p.pr === 7), 'the merge replaced orders\' set');
  const run = (svcCall) => {
    const gh = fakeGitHub(); converted(gh, MODULES);
    gh.s.prs.push({ number: 7, state: 'closed', merged_at: '2026-11-20T10:00:00Z', merge_commit_sha: sha, head: { ref: 'job/dates.7', sha: head }, base: { ref: 'tranche' } });
    const { ctx: c, out } = ctxFor(x.root, gh, svcCall ? { serviceCall: svcCall } : {});
    if (!svcCall) create(gh, 'o/product', ['waiting-work'], () => {});
    assert.equal(notifyCmd(c, 7), 0);
    return { out, told: out.filter((l) => /TOLD/.test(l)) };
  };
  const reads = x.svc.reads.length;
  const fromStore = run(x.svc.call);
  const asked = x.svc.reads.slice(reads);
  assert.ok(asked.some((p) => /^GET \/uses\/rows\?names=dates/.test(p)), asked.join('\n'));
  // the set read a page of rows at a time, bounded by bytes, and put together here: never asked for whole (store-stalls-09dec)
  assert.ok(asked.some((p) => /^GET \/uses\/module\?modules=orders&pr=7&side=before&after=0&cap=4194304&paged=on$/.test(p)), asked.join('\n'));
  assert.ok(!asked.some((p) => /whole=on/.test(p)), asked.join('\n'));
  assert.match(fromStore.out.join('\n'), /TOLD orders/);
  assert.match(fromStore.out.join('\n'), /TOLD report/);
  assert.ok(fromStore.out.some((l) => /^the uses of \d+ of 4 module\(s\) read, \d+ from the store$/.test(l)), fromStore.out.join('\n'));
  // git's files (kept, but saying misc and no use) would tell no one: the GitHub backend reads them
  write(x.root, { 'process.json': config(READER) });
  const files = run(null);
  git(['checkout', '-q', '--', 'process.json'], { cwd: x.root });
  assert.doesNotMatch(files.out.join('\n'), /TOLD orders|TOLD report/);
  // the store says report names no dates item (its current set so read at the merge): it is not told, whatever the files say
  const none = branchSet('report', { branch: null, commit: sha, data: { ...x.data.report, providers: [], uses: [] }, store: true });
  for (const e of none.events) x.svc.call(null, P('events'), { method: 'POST', body: e });
  const again = run(x.svc.call);
  assert.match(again.out.join('\n'), /TOLD orders/);
  assert.doesNotMatch(again.out.join('\n'), /TOLD report/);
});

test('store mode: notify with a store that cannot be read stops, telling no one, and reads no file', () => {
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
  const call = (cfg, path, o = {}) => { if (down && /\/uses\/(rows|module)/.test(path)) { const e = new Error('the state service did not answer'); e.unreachable = true; throw e; } return x.svc.call(cfg, path, o); };
  const { ctx } = ctxFor(x.root, gh, { serviceCall: call });
  down = true;
  assert.throws(() => notifyCmd(ctx, 8), /the store's uses could not be read .*nothing is read in its place/);
  assert.ok(!x.svc.posted.some((e) => e.kind === 'notify.done'), 'no fan-out recorded');
});

test('store mode: related and check read the told module\'s set from the store, as the branch holds it', () => {
  const x = migrated();
  const { ctx } = fresh(x);
  git(['checkout', '-q', '-b', 'job/orders.9', 'tranche'], { cwd: x.root });
  commit(x.root, { 'test/orders/index.test.mjs': "import { orderDay } from '../../src/orders/index.mjs';\norderDay('4');\n" });
  writeUsesFiles(ctx, 'job/orders.9', { job: 'orders' });
  git(['push', '-q', 'origin', 'job/orders.9'], { cwd: x.root });
  // check, in the checkout on the job's branch: its declared uses from the branch's set (no file is there)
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
  assert.ok(x.svc.reads.slice(reads).some((p) => /^GET \/uses\/module\?modules=orders&branch=job%2Forders\.9&after=0&cap=\d+&paged=on$/.test(p)), x.svc.reads.slice(reads).join('\n'));
  assert.ok(!x.svc.reads.slice(reads).some((p) => /whole=on/.test(p)), x.svc.reads.slice(reads).join('\n'));
  assert.ok(r.out.some((l) => /test\/orders\/index\.test\.mjs/.test(l)), r.out.join('\n'));
  assert.ok(!r.out.some((l) => /has no uses file yet/.test(l)), 'the set is read: not the whole module for want of a file');
});

test('store mode: close --nothing-to-change sends the job\'s set and asks the store whether it differs from the current set; nothing is committed or pushed', () => {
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
  assert.ok(usesEvents(x.svc.posted.slice(n)).some((e) => e.kind === 'uses.set' && e.body.branch === 'job/orders.10'));
  assert.ok(out.some((l) => /the uses file of orders differs from tranche's: pull request \d+ merges, with no test/.test(l)), out.join('\n'));
  git(['checkout', '-q', 'main'], { cwd: x.root });
  // a job whose code says what the current set says: no set differs, and it closes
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

test('store mode: a drop points its branch at main\'s sets of the modules it restores (none where main has none), restoring no uses file; a tranche\'s merge into main points main at the current sets', () => {
  const x = migrated();
  // the tranche's merge into main (p4 merge of the tranche's pull request): main's sets are the current ones
  const gh = fakeGitHub();
  git(['checkout', '-q', 'tranche'], { cwd: x.root });
  commit(x.root, { 'src/misc/extra.mjs': 'export const e = 1;\n' }, 'tranche work');
  git(['push', '-q', 'origin', 'tranche'], { cwd: x.root });
  git(['checkout', '-q', 'main'], { cwd: x.root });
  const tm = gh.createPR('o/product', { head: 'tranche', base: 'main', draft: false });
  tm.head.sha = git(['rev-parse', 'tranche'], { cwd: x.root });
  const intoMain = git(['commit-tree', git(['rev-parse', 'tranche^{tree}'], { cwd: x.root }), '-p', 'main', '-p', 'tranche', '-m', 'Merge tranche'], { cwd: x.root });
  gh.mergePR = (slug, n, head) => { gh.s.calls.push(['merge', n, head]); return { merged: true, sha: intoMain }; };
  const { ctx } = fresh(x, gh);
  assert.equal(merge(ctx, tm.number), 0);
  const copy = x.svc.posted.filter((e) => e.kind === 'uses.copy');
  assert.deepEqual(copy.map((e) => e.body), [{ from: null, to: 'main', commit: intoMain, modules: [...MODULES].sort() }]);
  for (const m of MODULES) assert.equal(x.svc.s.uses_branch.main[m].set, x.svc.s.uses_index[m].set, m);
  git(['push', '-q', 'origin', `${intoMain}:refs/heads/main`], { cwd: x.root });
  git(['fetch', '-q', 'origin'], { cwd: x.root });
  git(['reset', '-q', '--hard', intoMain], { cwd: x.root });
  // the next tranche changes orders and adds pricing (a module main lacks); its sets go current by merges
  git(['checkout', '-q', '-B', 'tranche', intoMain], { cwd: x.root });
  commit(x.root, {
    'test/orders/more.test.mjs': MORE,
    'process/modules/order.txt': 'dates\norders\nreport\nmisc\npricing\n',
    'process/modules/pricing.json': entry('pricing'),
    'src/pricing/index.mjs': '/** @param {number} n @returns {number} */\nexport const price = (n) => n;\n',
  }, 'tranche two');
  const t2 = git(['rev-parse', 'HEAD'], { cwd: x.root });
  git(['push', '-q', '--force', 'origin', 'tranche'], { cwd: x.root });
  git(['checkout', '-q', 'main'], { cwd: x.root });
  const mainOrders = x.svc.s.uses_branch.main.orders.set;
  sendMergedUses(fresh(x).ctx, { branch: 'job/t2', pr: 40, commit: t2, head: t2 });
  assert.notEqual(x.svc.s.uses_index.orders.set, mainOrders);
  assert.ok(x.svc.s.uses_index.pricing);
  // the drop: orders and pricing restored; orders to main's set, pricing to none
  const d = fresh(x, gh);
  const n = x.svc.posted.length;
  assert.equal(drop(d.ctx, { _: [], tranche: 't2' }), 0);
  const tip = git(['ls-remote', '--heads', 'origin', 'refs/heads/drop/t2'], { cwd: x.root }).split(/\s/)[0];
  const sent = usesEvents(x.svc.posted.slice(n));
  assert.deepEqual(sent.map((e) => [e.kind, e.body]), [['uses.copy', { from: 'main', to: 'drop/t2', commit: tip, modules: ['orders', 'pricing'] }]]);
  assert.equal(x.svc.s.uses_branch['drop/t2'].orders.set, mainOrders);
  assert.equal(x.svc.s.uses_branch['drop/t2'].pricing.none, true);
  git(['fetch', '-q', 'origin', 'drop/t2'], { cwd: x.root });
  assert.ok(!git(['diff', '--name-only', t2, tip], { cwd: x.root }).split('\n').some((f) => f.endsWith('.uses.json')), 'no uses file restored');
  // its merge makes them current: orders main's again, pricing none
  sendMergedUses(fresh(x).ctx, { branch: 'drop/t2', pr: 41, commit: tip, head: tip });
  assert.equal(x.svc.s.uses_index.orders.set, mainOrders);
  assert.equal(x.svc.s.uses_index.pricing, undefined);
});

test('outside store mode nothing changes: no uses.copy at a merge into main, and a drop restores the uses files', () => {
  const root = makeRepo(product(STATE));
  const svc = memoryStore({ product: 'proddy' });
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  const gh = fakeGitHub();
  const tm = gh.createPR('o/product', { head: 'tranche', base: 'main', draft: false });
  const { ctx } = ctxFor(root, gh, { serviceCall: svc.call });
  assert.equal(storeMode(ctx), false);
  assert.equal(merge(ctx, tm.number), 0);
  assert.ok(!svc.posted.some((e) => e.kind === 'uses.copy'));
});

test('store mode: p4 test, bringing its base in, sends the branch\'s set at the head it tests (as push does) and commits no uses file', () => {
  const x = migrated();
  const gh = fakeGitHub();
  const branch = 'job/orders.12';
  git(['checkout', '-q', '-b', branch, 'tranche'], { cwd: x.root });
  const sha = commit(x.root, { 'test/orders/more.test.mjs': MORE });
  assert.equal(push(fresh(x, gh).ctx, { _: [] }), 0);
  const pr = gh.createPR('o/product', { head: branch, base: 'tranche', draft: true });
  gh.addComment('o/product', pr.number, block(JOB_MARK, { module: 'orders', work: ['R2'], kind: 'ordinary' }));
  pr.head.sha = sha;
  assert.equal(x.svc.s.uses_branch[branch].orders.commit, sha);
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
  assert.equal(x.svc.s.uses_branch[branch].orders.commit, head, 'the branch\'s set at the head tested');
  const now = wholeOf(x.svc, 'orders', `&branch=${branch}`);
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
const moduleReads = (svc) => svc.reads.filter((r) => r.startsWith('GET /uses/module?')).length;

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
    if (/\/uses\/module\?/.test(path) && /after=0&/.test(path)) atAsk.push(MODULES.filter((m) => existsSync(join(dir, `process/modules/${m}.uses.json`))));
    return x.svc.call(cfg, path, o);
  };
  const { ctx } = ctxFor(x.root, x.gh, { serviceCall: call });
  assert.deepEqual(fillFolder(ctx, dir, loadTree(x.root).cfg, [...MODULES, ...GHOSTS], { current: true }), [...MODULES].sort());
  assert.deepEqual(atAsk, [[], MODULES], 'the first question\'s files are written before the second is asked');
  for (const m of MODULES) assert.ok(sameUses(readUses(dir, m), x.data[m]), m);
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

test('store mode: the users of a changed module list are found from the store\'s rows naming its modules, not from every module\'s set', () => {
  const x = migrated();
  const { ctx } = fresh(x);
  const reads = x.svc.reads.length;
  assert.deepEqual([...usesNaming(ctx, ['dates'], MODULES)], ['orders', 'report']);
  assert.deepEqual([...usesNaming(ctx, ['misc', 'report'], MODULES)], []);
  const asked = x.svc.reads.slice(reads);
  assert.ok(asked.some((r) => /^GET \/uses\/rows\?names=dates&kinds=use%2Cmock%2Corder-fault/.test(r)), asked.join('\n'));
  assert.ok(!asked.some((r) => r.startsWith('GET /uses/module')), asked.join('\n'));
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
  assert.ok(push.some((r) => /^GET \/uses\/rows\?names=dates&/.test(r)), push.join('\n'));
  const named = push.filter((r) => r.startsWith('GET /uses/module?')).map((r) => decodeURIComponent(new URL(`https://x${r.slice(4)}`).searchParams.get('modules')));
  assert.ok(named.length && named.every((ms) => !ms.split(',').includes('misc')), named.join('\n'));
  assert.ok(named.some((ms) => ms.split(',').includes('orders')) && named.some((ms) => ms.split(',').includes('report')), named.join('\n'));
  git(['checkout', '-q', 'main'], { cwd: x.root });
});
