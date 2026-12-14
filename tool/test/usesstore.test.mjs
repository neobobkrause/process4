// The uses data in the store as a targeted reference index (the owner's Decision C; tool/lib/usesstore.mjs, jobevents.mjs
// sendUsesProjections, service/src/usesrows.mjs and usestable.mjs): a merge into the tranche branch sends the store each uses
// file it changed, once, as its uses set — rows in bounded slices and a header — however large; notify, on the service
// backend, reads the uses of only the modules whose rows name a changed module, put together from the store's rows where it
// holds the file each side's commit holds, else from the files; related reads the told module's rows. The same notices and
// the same related list either way, and on the GitHub backend nothing changes. The fake service (usesservice.mjs) folds the
// events through the service's own reducer and keeps the rows with its own table code, so the tool is tested against the
// real store semantics.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { close, merge } from '../lib/commands.mjs';
import { sendBranchUses, sendUsesClosed, sendUsesMerged, sendUsesProjections } from '../lib/jobevents.mjs';
import { testCmd } from '../lib/testrun.mjs';
import { TEST_MARK } from '../lib/testrecord.mjs';
import { notifyCmd, relatedCmd } from '../lib/notify.mjs';
import { blobId, branchSet, readStoreUses, readerPin, sentForm, usesSet } from '../lib/usesstore.mjs';
import { readUses, usesText } from '../lib/usesfile.mjs';
import { reassemble, rowNames, usesRows, usesSlices } from '../../service/src/usesrows.mjs';
import { block, parseBlock } from '../lib/github.mjs';
import { JOB_MARK } from '../lib/round.mjs';
import { create, mark } from '../lib/state.mjs';
import { readSpool, clearSpool } from '../lib/spool.mjs';
import { git } from '../lib/util.mjs';
import { commit, config, converted, ctxFor, fakeGitHub, makeRepo, write } from './helpers.mjs';
import { withUsesFiles, writeAllUses } from './usesfiles.mjs';
import { memoryStore } from './usesservice.mjs';

process.env.P4_SPOOL_DIR = mkdtempSync(join(tmpdir(), 'p4-usesstore-spool-'));

const STATE = { state: { url: 'https://svc.example', product: 'proddy' } };
const READER = { language_reader: { name: 'typescript', version: '5.6.3', source: ['**/*.mjs'] } };
const CFG = { process_folder: 'process/' };
const EVENT_MAX = 256 * 1024; // the service's one-event limit (service/src/worker.js MAX_BODY)
const store = () => memoryStore({ product: 'proddy' });
const sendSet = (svc, set, skip = -1) => set.events.forEach((e, i) => { if (i !== skip) svc.call(null, '/p/proddy/events', { method: 'POST', body: e }); });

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
// Four modules: orders and report use dates; misc uses none of them. Each uses file as the tool writes it (usesText).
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
// orders' uses file made far larger than PR 9's old 200 KB cap (over 1 MB): its use of parseDay at 16,000 more places.
const bigOrders = (root) => {
  const o = readUses(root, 'orders');
  const uses = o.uses.map((u) => (u.provider === 'dates' && u.item === 'parseDay' && u.type === 'call'
    ? { ...u, where: [...u.where, ...Array.from({ length: 16000 }, (_, i) => ({ file: `src/orders/gen${i % 40}.mjs`, side: 'code', line: i + 1, in: `f${i}` }))] } : u));
  return usesText({ ...o, uses });
};

// A branch with `files`, merged into `into` with --no-ff; returns the merge commit.
function mergeIn(root, branch, files, into = 'main') {
  git(['checkout', '-q', '-b', branch], { cwd: root });
  commit(root, files, 'the job');
  git(['checkout', '-q', into], { cwd: root });
  git(['merge', '-q', '--no-ff', '-m', `Merge ${branch}`, branch], { cwd: root });
  return git(['rev-parse', 'HEAD'], { cwd: root });
}

test('a merge sends each uses file it changed, once, as its uses set (slices of rows and a header) under natural keys; none without a service', () => {
  const root = makeRepo(product(STATE));
  const orders = readUses(root, 'orders', { ref: 'HEAD' });
  const sha = mergeIn(root, 'job/orders.2', { 'process/modules/orders.uses.json': usesText({ ...orders, written: { commit: 'e'.repeat(40), tool: 't' } }), 'src/orders/x.mjs': 'export const x = 1;\n' });
  const svc = store();
  const { ctx } = ctxFor(root, fakeGitHub(), { serviceCall: svc.call });
  assert.deepEqual(sendUsesProjections(ctx, sha), { sent: ['orders'] });
  const set = usesSet(root, CFG, sha, 'orders');
  assert.deepEqual(svc.posted.map((e) => e.key), set.events.map((e) => e.key));
  const head = svc.posted.at(-1);
  assert.equal(head.kind, 'uses.set');
  assert.equal(head.key, `uses.set:orders:${set.set}`);
  assert.deepEqual([head.body.commit, head.body.reader_version, head.body.blob], [sha, readerPin(), git(['rev-parse', `${sha}:process/modules/orders.uses.json`], { cwd: root })]);
  assert.ok(svc.posted.slice(0, -1).every((e, i) => e.kind === 'uses.slice' && e.key === `uses.slice:orders:${set.set}:${i}`));
  assert.deepEqual(svc.s.uses_index.orders, { commit: sha, reader_version: readerPin(), blob: head.body.blob, set: set.set, slices: set.events.length - 1, rows: set.rows, seq: svc.posted.length, at: '2026-12-06T00:00:00Z', complete: true });
  // a re-send collapses on its keys
  const n = svc.posted.length;
  sendUsesProjections(ctx, sha);
  assert.equal(svc.posted.length, n);
  // a commit the checkout cannot have sends nothing; nor does the GitHub backend
  assert.deepEqual(sendUsesProjections(ctx, 'f'.repeat(40)), { skipped: true });
  write(root, { 'process.json': config(READER) });
  assert.deepEqual(sendUsesProjections(ctx, sha), { skipped: true });
  git(['checkout', '-q', '--', 'process.json'], { cwd: root });
  // no size limit: a uses file over 1 MB is sent whole, as many slices, each well under the one-event limit
  const big = mergeIn(root, 'job/orders.9', { 'process/modules/orders.uses.json': bigOrders(root) });
  assert.ok(readFileSync(join(root, 'process/modules/orders.uses.json')).length > 1024 * 1024);
  assert.deepEqual(sendUsesProjections(ctx, big), { sent: ['orders'] });
  const sent = svc.posted.slice(n);
  assert.ok(sent.length > 8, `${sent.length} events`);
  assert.ok(sent.every((e) => JSON.stringify(e.body).length < EVENT_MAX / 2), 'each event well under the limit');
  assert.equal(svc.s.uses_index.orders.commit, big);
  const whole = svc.call(null, '/p/proddy/uses/module?modules=orders&whole=on');
  assert.equal(usesText(whole.files.orders), readFileSync(join(root, 'process/modules/orders.uses.json'), 'utf8'));
});

test('a set not recorded in an outage fails the merge command, nothing spooled; a re-send completes it (decision 6)', () => {
  const root = makeRepo(product(STATE));
  const sha = mergeIn(root, 'job/report.2', { 'process/modules/report.uses.json': usesText({ ...readUses(root, 'report', { ref: 'HEAD' }), providers: [] }) });
  clearSpool('proddy');
  const svc = store();
  svc.o.down = true;
  const { ctx } = ctxFor(root, fakeGitHub(), { serviceCall: svc.call });
  assert.throws(() => sendUsesProjections(ctx, sha, { did: 'merged pull request 2 on GitHub' }), (e) => e.notRecorded && /^merged pull request 2 on GitHub, but the store did not record the uses set of report/.test(e.message));
  assert.deepEqual(readSpool('proddy'), []);
  svc.o.down = false;
  assert.deepEqual(sendUsesProjections(ctx, sha), { sent: ['report'] });
  assert.equal(svc.s.uses_index.report.commit, sha);
});

test('merge into the tranche branch sends the uses sets of the uses files the merge changed', () => {
  const root = makeRepo(product(STATE));
  const sha = mergeIn(root, 'job/orders.3', { 'process/modules/orders.uses.json': usesText({ ...readUses(root, 'orders', { ref: 'HEAD' }), providers: [] }) });
  const gh = fakeGitHub();
  gh.mergePR = (slug, n, head) => { gh.s.calls.push(['merge', n, head]); return { merged: true, sha }; };
  const pr = gh.createPR('o/product', { head: 'job/orders.3', base: 'tranche', draft: false });
  const svc = store();
  const call = (cfg, path, o = {}) => (/\/merge-queue/.test(path) ? { ready: [{ pr: pr.number, module: 'orders', verdict: 'merges', uses_known: true, holders: [] }], not_ready: [] }
    : /\/records(\?|$)/.test(path) ? { 'standing-notes': { data: { notes: [] }, words: '' } } : svc.call(cfg, path, o));
  const { ctx } = ctxFor(root, gh, { serviceCall: call });
  assert.equal(merge(ctx, pr.number), 0);
  const ev = svc.posted.find((e) => e.kind === 'uses.set');
  assert.ok(ev, svc.posted.map((e) => e.kind).join(', '));
  assert.equal(ev.body.module, 'orders');
  assert.equal(ev.body.commit, sha);
  assert.equal(svc.s.uses_index.orders.commit, sha);
});

test('the row form: every uses file of the notice proof\'s product, and one over 1 MB, is put together again byte for byte; its slices stay under the event limit', () => {
  const dir = mkdtempSync(join(tmpdir(), 'p4-rows-'));
  cpSync(new URL('./fixtures/notice-proof/product', import.meta.url).pathname, dir, { recursive: true });
  try {
    const files = writeAllUses(dir);
    assert.ok(Object.keys(files).length >= 10);
    const big = { ...files.front, uses: Array.from({ length: 6000 }, (_, i) => ({ ...files.front.uses[i % files.front.uses.length], where: Array.from({ length: i % 9 ? 2 : 300 }, (_, j) => ({ file: 'front/src/x.mjs', side: 'code', line: j + 1, in: `f${i}` })) })) };
    for (const [m, data] of [...Object.entries(files), ['big', big]]) {
      const text = usesText(data);
      const { head, rows } = usesRows(JSON.parse(text));
      const slices = usesSlices(rows);
      assert.equal(slices.flat().length, rows.length);
      assert.ok(slices.every((sl) => JSON.stringify(sl).length < EVENT_MAX / 2), m);
      // in any order, the rows give back the very file
      assert.equal(usesText(reassemble(head, slices.flat().reverse())), text, m);
      if (m === 'big') { assert.ok(text.length > 1024 * 1024); assert.ok(slices.length > 10); }
      // a row missing is refused, never put together short
      if (rows.length) assert.throws(() => reassemble(head, rows.slice(1)), /missing|out of place/);
      const cut = rows.findIndex((r) => r.p != null);
      if (m === 'big') assert.ok(cut >= 0, 'a use at 300 places is cut into parts');
      if (cut >= 0) assert.throws(() => reassemble(head, rows.filter((_, i) => i !== cut)), /missing/);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  // the object id of a text, as git writes it, checks the reassembly against the commit's file
  const root = makeRepo(product(STATE));
  assert.equal(blobId(readFileSync(join(root, 'process/modules/orders.uses.json'), 'utf8')), git(['rev-parse', 'HEAD:process/modules/orders.uses.json'], { cwd: root }));
});

test('a set is read only once complete: with a slice missing the module is read from its file; the provider query names only rows naming it', () => {
  const root = makeRepo(product(STATE));
  const sha = mergeIn(root, 'job/orders.4', { 'process/modules/orders.uses.json': bigOrders(root) });
  const svc = store();
  const set = usesSet(root, CFG, sha, 'orders');
  sendSet(svc, set, 1); // every part but slice 1
  assert.equal(svc.s.uses_index.orders, undefined, 'an incomplete set is not the module\'s');
  assert.deepEqual(svc.call(null, '/p/proddy/uses').pending.orders.map((p) => p.got), [set.events.length - 2]);
  const { ctx } = ctxFor(root, fakeGitHub(), { serviceCall: svc.call });
  const out = mkdtempSync(join(tmpdir(), 'p4-side-'));
  write(out, Object.fromEntries(['process.json', 'process/modules/orders.uses.json'].map((f) => [f, readFileSync(join(root, f), 'utf8')])));
  assert.deepEqual(readStoreUses(ctx, [{ dir: out, commit: sha }], { modules: ['orders'] }), { store: [], files: ['orders'] });
  // the last slice arrives: the set is complete, and read from the store
  svc.call(null, '/p/proddy/events', { method: 'POST', body: set.events[1] });
  assert.equal(svc.s.uses_index.orders.set, set.set);
  assert.deepEqual(readStoreUses(ctx, [{ dir: out, commit: sha }], { modules: ['orders'] }), { store: ['orders'], files: [] });
  assert.equal(readFileSync(join(out, 'process/modules/orders.uses.json'), 'utf8'), readFileSync(join(root, 'process/modules/orders.uses.json'), 'utf8'));
  // the provider query: every row it answers names dates; and every row naming dates is answered, paged
  for (const m of ['dates', 'report', 'misc']) sendSet(svc, usesSet(root, CFG, sha, m));
  const asked = [];
  let after = 0;
  for (;;) {
    const r = svc.call(null, `/p/proddy/uses/rows?names=dates&after=${after}`);
    asked.push(...r.rows);
    if (r.next == null) break;
    after = r.next;
  }
  assert.ok(asked.length > 0 && asked.every((x) => rowNames(x.row).some((n) => n.name === 'dates')));
  const local = ['orders', 'report', 'misc', 'dates'].flatMap((m) => usesRows(readUses(root, m)).rows.filter((r) => rowNames(r).some((n) => n.name === 'dates')).map((row) => ({ module: m, row })));
  assert.equal(asked.length, local.length);
  assert.deepEqual(new Set(asked.map((x) => x.module)), new Set(['orders', 'report']));
  assert.ok(asked.some((x) => JSON.stringify(x.row).length > 1000), 'the big use is answered in parts');
  // with items, a provider's item names only its own uses
  const only = svc.call(null, '/p/proddy/uses/rows?names=dates&items=formatDay').rows;
  assert.ok(only.length > 0 && only.every((x) => x.module === 'report'));
  // the tables are a function of the events: a refold rebuilds them exactly
  const t1 = svc.tables(); const s1 = JSON.parse(JSON.stringify(svc.s));
  svc.refold();
  assert.deepEqual(svc.tables(), t1);
  assert.deepEqual(JSON.parse(JSON.stringify(svc.s)), s1);
});

test('notify tells the same from the store\'s rows as from the uses files, on either backend; from the store it reads the uses of only the modules that name the provider', () => {
  const root = makeRepo(product(STATE));
  // a store that does not take a notice's reasons, so every backend writes them on GitHub and the three are compared whole
  // (the store form is compared with this one in noticestore.test.mjs)
  const store = () => { const s = memoryStore({ product: 'proddy' }); s.o.noReasons = true; return s; };
  // orders' uses file over 1 MB (PR 9 held no body over 200 KB), merged; then dates changes
  const base = mergeIn(root, 'job/orders/6', { 'process/modules/orders.uses.json': bigOrders(root) });
  const sha = mergeIn(root, 'job/dates/7', { 'src/dates/index.mjs': DATES('1 to 30') });
  const run = (serviceCall, backend = 'service') => {
    write(root, { 'process.json': config(backend === 'service' ? { ...READER, ...STATE } : READER) });
    const gh = fakeGitHub(); converted(gh, ['dates', 'orders', 'report', 'misc']);
    create(gh, 'o/product', ['waiting-work'], () => {});
    gh.s.prs.push({ number: 7, state: 'closed', merged_at: '2026-11-20T10:00:00Z', merge_commit_sha: sha, head: { ref: 'job/dates/7', sha: 'h'.repeat(40) }, base: { ref: 'main' } });
    const { ctx, out } = ctxFor(root, gh, serviceCall ? { serviceCall } : {});
    assert.equal(notifyCmd(ctx, 7), 0);
    git(['checkout', '-q', '--', 'process.json'], { cwd: root });
    // the waiting work is where the backend keeps the records (recordStore): the GitHub issue, or the store
    const waiting = serviceCall ? serviceCall(null, '/p/proddy/records')['waiting-work'].data : parseBlock(gh.s.comments.find((c) => parseBlock(c.body, mark('waiting-work'))).body, mark('waiting-work')).data;
    return { out, waiting, comments: gh.s.comments.filter((c) => !parseBlock(c.body, mark('waiting-work'))).map((c) => c.body) };
  };
  const github = run(null, 'github');
  const files = run(store().call);
  const full = store();
  for (const m of ['dates', 'orders', 'report', 'misc']) sendSet(full, usesSet(root, CFG, base, m));
  const fromStore = run(full.call);
  // the store was asked which rows name dates, and only orders' and report's uses were read, put together from its rows
  assert.ok(full.reads.some((p) => /^GET \/uses\/rows\?names=dates/.test(p)), full.reads.join('\n'));
  assert.ok(full.reads.some((p) => /^GET \/uses\/module\?modules=orders%2Creport/.test(p)), full.reads.join('\n'));
  assert.ok(fromStore.out.includes('the uses of 2 of 4 module(s) read, 2 from the store'), fromStore.out.join('\n'));
  assert.ok(files.out.includes('the uses of 4 of 4 module(s) read'), files.out.join('\n'));
  const same = (o) => o.out.filter((l) => !/^the uses of \d+ of \d+ module/.test(l));
  assert.deepEqual(same(fromStore), same(files));
  assert.deepEqual(fromStore.comments, files.comments);
  assert.deepEqual(same(files), github.out);
  assert.deepEqual(files.comments, github.comments);
  assert.deepEqual(fromStore.waiting, github.waiting);
  assert.deepEqual(files.waiting, github.waiting);
  assert.deepEqual(github.waiting.work.map((w) => w.module), ['orders', 'report']);
  assert.match(github.out.join('\n'), /TOLD orders/);
  // a set missing a slice is not read: that module comes from its file, and the notices are the same
  const part = store();
  for (const m of ['dates', 'report', 'misc']) sendSet(part, usesSet(root, CFG, base, m));
  sendSet(part, usesSet(root, CFG, base, 'orders'), 0);
  const partial = run(part.call);
  assert.ok(partial.out.includes('the uses of 2 of 4 module(s) read, 1 from the store'), partial.out.join('\n'));
  assert.deepEqual(same(partial), same(files));
  assert.deepEqual(partial.comments, files.comments);
});

test('related lists the same from the store\'s rows as from the uses file', () => {
  const root = makeRepo(product(STATE));
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  git(['checkout', '-q', '-b', 'job/orders/2'], { cwd: root });
  commit(root, { 'test/orders/index.test.mjs': "import { orderDay } from '../../src/orders/index.mjs';\norderDay('4');\n" });
  git(['push', '-q', 'origin', 'job/orders/2'], { cwd: root });
  git(['checkout', '-q', 'main'], { cwd: root });
  const tip = git(['rev-parse', 'main'], { cwd: root });
  const run = (serviceCall) => {
    const gh = fakeGitHub();
    const pr = gh.createPR('o/product', { head: 'job/orders/2', base: 'tranche', draft: false });
    gh.addComment('o/product', pr.number, block(JOB_MARK, { module: 'orders', kind: 'told', work: ['notice'], uses: [{ module: 'dates', item: 'parseDay', places: ['src/orders/index.mjs:6 orderDay'] }] }));
    const { ctx, out } = ctxFor(root, gh, { serviceCall });
    assert.equal(relatedCmd(ctx, pr.number), 0);
    return out;
  };
  const files = run(store().call);
  const full = store();
  sendSet(full, usesSet(root, CFG, tip, 'orders'));
  const fromStore = run(full.call);
  assert.ok(full.reads.some((p) => /^GET \/uses\/module\?modules=orders/.test(p)), 'the told module\'s rows were read');
  assert.ok(!full.reads.some((p) => /\/uses\/rows/.test(p)), 'no other module\'s');
  assert.deepEqual(fromStore, files);
  assert.match(files.join('\n'), /related tests of orders/);
});

// ---- the owner's three corrections (6 Dec 2026): superseded sets retired, the tables' own form rebuilt in bounded steps, and
// a changed module's rows sent as a change against the store's current set ----

// orders' uses file with `n` more uses of dates (one row each), and with `at` set, one more inserted at that place (every
// entry after it moves one place on)
const ORDERS0 = new Map();
const manyOrders = (root, n, at = null, tag = 'added') => {
  if (!ORDERS0.has(root)) ORDERS0.set(root, readUses(root, 'orders'));
  const o = ORDERS0.get(root);
  const u0 = o.uses.find((u) => u.provider === 'dates');
  const gen = (i, item = `gen${String(i).padStart(5, '0')}`) => ({ ...u0, item, where: [{ file: `src/orders/g${i % 40}.mjs`, side: 'code', line: i + 1, in: `f${i}` }] });
  const uses = [...o.uses, ...Array.from({ length: n }, (_, i) => gen(i))];
  if (at != null) uses.splice(at, 0, gen(99999, tag));
  return usesText({ ...o, uses });
};
// a set's events as another set's (another id and commit), for sets that only arrive in part
const variant = (set, tag) => {
  const id = createHash('sha256').update(tag).digest('hex').slice(0, 24);
  const commit = createHash('sha1').update(tag).digest('hex');
  return { ...set, set: id, events: set.events.map((e) => ({ ...e, key: e.key.replace(set.set, id), body: { ...e.body, set: id, commit } })) };
};
const isStub = (e) => { const b = JSON.parse(e.body); return b.retired === true && !('rows' in b && Array.isArray(b.rows)) && !('head' in b); };

test('correction (1): a superseded set\'s events are retired to stubs as the newer set becomes current, and sets dropped while arriving too; a replay of a retired event is still a duplicate; a refold over the stubs gives the same state and tables', () => {
  const root = makeRepo(product(STATE));
  const c1 = mergeIn(root, 'job/orders.11', { 'process/modules/orders.uses.json': manyOrders(root, 300) });
  const c2 = mergeIn(root, 'job/orders.12', { 'process/modules/orders.uses.json': manyOrders(root, 310) });
  const svc = store();
  const a = usesSet(root, CFG, c1, 'orders'); const b = usesSet(root, CFG, c2, 'orders');
  sendSet(svc, usesSet(root, CFG, c1, 'dates'));
  sendSet(svc, a);
  const bytes = () => svc.log.reduce((t, e) => t + e.body.length, 0);
  const before = bytes();
  sendSet(svc, b); // whole: the older set is superseded at once
  assert.equal(svc.s.uses_index.orders.set, b.set);
  const keyed = (set) => svc.log.filter((e) => set.events.some((x) => x.key === e.key));
  assert.ok(keyed(a).length === a.events.length && keyed(a).every(isStub), 'every event of the superseded set is a stub');
  assert.ok(keyed(b).every((e) => !isStub(e)), 'the current set is whole');
  const stub = JSON.parse(keyed(a).find((e) => e.kind === 'uses.slice').body);
  assert.deepEqual(Object.keys(stub).sort(), ['commit', 'module', 'of', 'reader_version', 'retired', 'set', 'slice', 'superseded_by']);
  assert.equal(stub.superseded_by, b.set);
  const sentB = b.events.reduce((t, e) => t + JSON.stringify(e.body).length, 0);
  assert.ok(bytes() < before + sentB - 0.9 * a.events.reduce((t, e) => t + JSON.stringify(e.body).length, 0), 'the log holds the live set, not both');
  // a replay of the retired events (the spool, a re-run) still collapses on their keys: the stored hash is the old body's
  assert.ok(a.events.every((e) => svc.call(null, '/p/proddy/events', { method: 'POST', body: e }).duplicate));
  assert.equal(svc.s.uses_index.orders.set, b.set);
  // sets dropped while arriving (the fifth for a module) are retired too; the four still arriving stay whole
  const parts = [1, 2, 3, 4, 5].map((i) => variant(usesSet(root, CFG, c2, 'report'), `report-${i}`));
  for (const p of parts) sendSet(svc, p, p.events.length - 1);
  assert.equal(svc.call(null, '/p/proddy/uses').pending.report.length, 4);
  assert.ok(keyed(parts[0]).every(isStub), 'the dropped set is retired');
  assert.ok(parts.slice(1).every((p) => keyed(p).every((e) => !isStub(e))));
  // the fold reads a stub as the part it stands for: a refold (fold alone, or with the tables) gives the same state and rows
  const s1 = JSON.parse(JSON.stringify(svc.s)); const t1 = svc.tables();
  svc.refoldFold();
  assert.deepEqual(JSON.parse(JSON.stringify(svc.s)), s1);
  svc.refold();
  assert.deepEqual(JSON.parse(JSON.stringify(svc.s)), s1);
  assert.deepEqual(svc.tables(), t1);
  const whole = svc.call(null, '/p/proddy/uses/module?modules=orders&whole=on');
  assert.equal(usesText(whole.files.orders), manyOrders(root, 310));
});

test('correction (3): a merge changing one reference sends a change against the store\'s set, tiny beside the whole; the store forms it, checks it, makes it current, and the uses file is put together again byte for byte', () => {
  const root = makeRepo(product(STATE));
  const svc = store();
  const { ctx } = ctxFor(root, fakeGitHub(), { serviceCall: svc.call });
  const c1 = mergeIn(root, 'job/orders.21', { 'process/modules/orders.uses.json': manyOrders(root, 3000) });
  assert.deepEqual(sendUsesProjections(ctx, c1), { sent: ['orders'] });
  const a = svc.s.uses_index.orders;
  assert.equal(a.base, undefined, 'the first set is sent whole');
  const n = svc.posted.length;
  // one reference added near the front: every later entry moves one place, yet only the one row goes
  const c2 = mergeIn(root, 'job/orders.22', { 'process/modules/orders.uses.json': manyOrders(root, 3000, 2) });
  assert.deepEqual(sendUsesProjections(ctx, c2), { sent: ['orders'] });
  const change = svc.posted.slice(n);
  const whole = usesSet(root, CFG, c2, 'orders');
  const bytesOf = (evs) => evs.reduce((t, e) => t + JSON.stringify(e.body).length, 0);
  assert.deepEqual(change.map((e) => e.kind), ['uses.slice', 'uses.set']);
  assert.deepEqual([change[0].body.rows.length, change[0].body.gone.length, change[1].body.base, change[1].body.rows], [1, 0, a.set, whole.rows]);
  assert.ok(bytesOf(change) * 50 < whole.bytes, `the change ${bytesOf(change)} bytes, the whole ${whole.bytes}`);
  // the store formed it from its set, checked it against the header, and made it current by its own uses.current
  const d = svc.s.uses_index.orders;
  assert.deepEqual([d.commit, d.set, d.base, d.chain, d.rows, d.complete], [c2, change[1].body.set, a.set, [a.set], whole.rows, true]);
  const own = svc.log.at(-1);
  assert.deepEqual([own.kind, own.key, own.actor, JSON.parse(own.body)], ['uses.current', `uses.current:orders:${d.set}`, 'p4-state', { module: 'orders', set: d.set, base: a.set }]);
  assert.throws(() => svc.call(null, '/p/proddy/events', { method: 'POST', body: { key: 'uses.current:x:1', kind: 'uses.current', body: { module: 'orders', set: d.set } } }), /403/);
  // the base is kept whole in the log (the set is formed from it on a rebuild); the uses file reassembles byte for byte
  assert.ok(svc.log.filter((e) => e.key.startsWith(`uses.slice:orders:${a.set}:`)).every((e) => !isStub(e)));
  assert.equal(usesText(svc.call(null, '/p/proddy/uses/module?modules=orders&whole=on').files.orders), readFileSync(join(root, 'process/modules/orders.uses.json'), 'utf8'));
  const out = mkdtempSync(join(tmpdir(), 'p4-side-'));
  write(out, Object.fromEntries(['process.json', 'process/modules/orders.uses.json'].map((f) => [f, readFileSync(join(root, f), 'utf8')])));
  assert.deepEqual(readStoreUses(ctx, [{ dir: out, commit: c2 }], { modules: ['orders'] }), { store: ['orders'], files: [] });
  assert.equal(readFileSync(join(out, 'process/modules/orders.uses.json'), 'utf8'), readFileSync(join(root, 'process/modules/orders.uses.json'), 'utf8'));
  // a second change (one reference removed, another changed) chains on it; a re-send collapses
  const c3 = mergeIn(root, 'job/orders.23', { 'process/modules/orders.uses.json': manyOrders(root, 2999, 1500, 'other') });
  sendUsesProjections(ctx, c3);
  assert.deepEqual(svc.s.uses_index.orders.chain, [a.set, d.set]);
  assert.equal(usesText(svc.call(null, '/p/proddy/uses/module?modules=orders&whole=on').files.orders), readFileSync(join(root, 'process/modules/orders.uses.json'), 'utf8'));
  const m = svc.posted.length;
  sendUsesProjections(ctx, c3);
  assert.equal(svc.posted.length, m);
  // the tables are a function of the log: a refold forms each change again, to the same rows
  const t1 = svc.tables(); const s1 = JSON.parse(JSON.stringify(svc.s));
  svc.refold();
  assert.deepEqual(svc.tables(), t1);
  assert.deepEqual(JSON.parse(JSON.stringify(svc.s)), s1);
  // a whole set (past the chain's length, or as here sent whole) supersedes the chain, which is then retired
  const c4 = mergeIn(root, 'job/orders.24', { 'process/modules/orders.uses.json': manyOrders(root, 10) });
  sendSet(svc, usesSet(root, CFG, c4, 'orders'));
  assert.equal(svc.s.uses_index.orders.chain, undefined);
  for (const x of [a.set, d.set]) assert.ok(svc.log.filter((e) => e.key.includes(`:orders:${x}`) && e.kind !== 'uses.current').every(isStub), x);
});

test('correction (3): a change set that arrives in part, or does not form the rows its header names, stays pending and the old set stays current; the next send then goes whole', () => {
  const root = makeRepo(product(STATE));
  const svc = store();
  const { ctx } = ctxFor(root, fakeGitHub(), { serviceCall: svc.call });
  const c1 = mergeIn(root, 'job/orders.31', { 'process/modules/orders.uses.json': manyOrders(root, 400) });
  sendUsesProjections(ctx, c1);
  const a = svc.s.uses_index.orders;
  const c2 = mergeIn(root, 'job/orders.32', { 'process/modules/orders.uses.json': manyOrders(root, 400, 7) });
  const held = () => ({ held: svc.s.uses_index.orders, pending: svc.call(null, '/p/proddy/uses').pending.orders });
  const change = usesSet(root, CFG, c2, 'orders', held());
  assert.ok(change.delta && change.events.length === 2);
  // in part: not ready, not current
  sendSet(svc, change, 0);
  assert.equal(svc.s.uses_index.orders.set, a.set);
  assert.deepEqual(svc.call(null, '/p/proddy/uses').pending.orders.map((p) => [p.base, p.ready]), [[a.set, false]]);
  // a corrupted change (an added row not as the header's digest says; another removing a row the base does not hold): ready,
  // but the formed set does not match, so it stays pending and the old set stays current
  const bad = variant(change, 'bad');
  bad.events[0].body = { ...bad.events[0].body, rows: [{ ...bad.events[0].body.rows[0], v: { ...bad.events[0].body.rows[0].v, item: 'tampered' } }] };
  const odd = variant(change, 'odd');
  odd.events[0].body = { ...odd.events[0].body, gone: ['0123456789abcdef'] };
  sendSet(svc, bad); sendSet(svc, odd);
  assert.equal(svc.s.uses_index.orders.set, a.set);
  assert.deepEqual(svc.call(null, '/p/proddy/uses').pending.orders.filter((p) => p.ready).length, 2);
  assert.ok(!svc.log.some((e) => e.kind === 'uses.current'), 'no set was made current');
  // its readers read the file (the store's set is not the commit's file)
  const out = mkdtempSync(join(tmpdir(), 'p4-side-'));
  write(out, Object.fromEntries(['process.json', 'process/modules/orders.uses.json'].map((f) => [f, readFileSync(join(root, f), 'utf8')])));
  assert.deepEqual(readStoreUses(ctx, [{ dir: out, commit: c2 }], { modules: ['orders'] }), { store: [], files: ['orders'] });
  // with a change set the store could not form, the next send goes whole, and completes
  const next = usesSet(root, CFG, c2, 'orders', held());
  assert.equal(next.delta, null);
  sendUsesProjections(ctx, c2);
  assert.equal(svc.s.uses_index.orders.set, next.set);
  assert.deepEqual(readStoreUses(ctx, [{ dir: out, commit: c2 }], { modules: ['orders'] }), { store: ['orders'], files: [] });
});

test('correction (2): a reducer version change refolds the fold alone and leaves the tables; a form rebuild goes in bounded steps to the same tables, its readers reading the files meanwhile', () => {
  const root = makeRepo(product(STATE));
  const svc = store();
  const { ctx } = ctxFor(root, fakeGitHub(), { serviceCall: svc.call });
  const c1 = mergeIn(root, 'job/orders.41', { 'process/modules/orders.uses.json': manyOrders(root, 2000) });
  for (const m of ['dates', 'report', 'misc']) sendSet(svc, usesSet(root, CFG, c1, m));
  sendUsesProjections(ctx, c1);
  const c2 = mergeIn(root, 'job/orders.42', { 'process/modules/orders.uses.json': manyOrders(root, 2000, 3) });
  sendUsesProjections(ctx, c2); // a change set, formed and current
  sendSet(svc, variant(usesSet(root, CFG, c2, 'misc'), 'misc-part'), 0); // a set still arriving
  assert.ok(svc.s.uses_index.orders.base);
  const s0 = JSON.parse(JSON.stringify(svc.s)); const t0 = svc.tables();
  const rows0 = svc.q('SELECT id, sid, data FROM uses_rows ORDER BY id');
  // a reducer version change: the fold alone, from the log; the tables are not touched (the same rows, the same ids)
  svc.refoldFold();
  assert.deepEqual(JSON.parse(JSON.stringify(svc.s)), s0);
  assert.deepEqual(svc.q('SELECT id, sid, data FROM uses_rows ORDER BY id'), rows0);
  // a form change: the tables rebuilt from the log a bounded step at a time
  svc.rebuild();
  const out = mkdtempSync(join(tmpdir(), 'p4-side-'));
  write(out, Object.fromEntries(['process.json', 'process/modules/orders.uses.json'].map((f) => [f, readFileSync(join(root, f), 'utf8')])));
  const steps = [];
  for (;;) {
    // meanwhile the index says it is rebuilding and holds nothing: its readers read the uses files
    assert.deepEqual(svc.call(null, '/p/proddy/uses').modules, {});
    assert.throws(() => svc.call(null, '/p/proddy/uses/rows?names=dates'), /503/);
    assert.deepEqual(readStoreUses(ctx, [{ dir: out, commit: c2 }], { modules: ['orders'] }), { store: [], files: ['orders'] });
    const r = svc.step(64 * 1024);
    steps.push(r.seq);
    if (r.done) break;
  }
  assert.ok(steps.length > 5, `${steps.length} steps`);
  assert.deepEqual(svc.tables(), t0);
  assert.deepEqual(JSON.parse(JSON.stringify(svc.s)), s0);
  assert.deepEqual(readStoreUses(ctx, [{ dir: out, commit: c2 }], { modules: ['orders'] }), { store: ['orders'], files: [] });
});

// ---- the uses data out of GitHub, part 3: a branch's sets, sent at `p4 test`, made merged by uses.merged ----

const P = (n) => '/p/proddy/' + n;
// orders' uses file with many references, a package and a taken-in part (kinds a branch's set does not send)
const branchOrders = (root, n, at = null, tag = 'added') => {
  const o = JSON.parse(manyOrders(root, n, at, tag));
  return usesText({ ...o, packages: [{ package: 'node:fs', facility: 'readFileSync' }], takesIn: [{ item: 'orderDay', part: 'n', provider: 'dates', providerItem: 'Day' }] });
};
// a branch off `from` with the files committed; back on `from` after. Returns the branch's head.
function onBranch(root, branch, files, from = 'main') {
  const had = git(['rev-parse', '-q', '--verify', `refs/heads/${branch}`], { cwd: root, allowFail: true }).code === 0;
  git(['checkout', '-q', ...(had ? [] : ['-b']), branch, ...(had ? [] : [from])], { cwd: root });
  commit(root, files, `work on ${branch}`);
  const head = git(['rev-parse', 'HEAD'], { cwd: root });
  git(['checkout', '-q', from], { cwd: root });
  return head;
}
const cutRows = (evs) => evs.filter((e) => e.kind === 'uses.slice').flatMap((e) => e.body.rows);
const fileAt = (root, ref) => JSON.parse(git(['show', `${ref}:process/modules/orders.uses.json`], { cwd: root }));

test('part 3: a branch\'s set at a tested head is sent in the form a command reads, whole where the store holds no smaller base; then as a change against the branch\'s own set; unchanged, nothing', () => {
  const root = makeRepo(product(STATE));
  const svc = store();
  const { ctx } = ctxFor(root, fakeGitHub(), { serviceCall: svc.call });
  const c0 = git(['rev-parse', 'HEAD'], { cwd: root });
  sendUsesProjections(ctx, c0); // the merged sets, read at a commit of the main line: whole files
  const merged = svc.s.uses_index.orders;
  const branch = 'job/orders.40';
  const h1 = onBranch(root, branch, { 'process/modules/orders.uses.json': branchOrders(root, 300) });
  let n = svc.posted.length;
  assert.deepEqual(sendBranchUses(ctx, { branch, head: h1, modules: ['orders'] }), { sent: ['orders'], unchanged: [], none: [] });
  const first = svc.posted.slice(n);
  const head = first.at(-1);
  assert.equal(head.kind, 'uses.set');
  assert.deepEqual([head.body.branch, head.body.commit, 'blob' in head.body, head.body.base, typeof head.body.digest], [branch, h1, false, undefined, 'string'], 'whole, on the branch, with no blob and its digest');
  // surgical: the kinds and fields no command reads are not sent; the file keeps them
  const rows = cutRows(first);
  assert.ok(rows.length > 300);
  assert.ok(!rows.some((r) => r.k === 'package' || r.k === 'takes-in'), 'no package or taken-in row');
  const uses = rows.filter((r) => r.k === 'use' || r.k === 'mock').map((r) => r.v);
  assert.ok(uses.every((u) => !('itemKind' in u) && !('standard' in u) && u.where.every((w) => !('side' in w))));
  assert.ok(uses.every((u) => u.provider && u.item && u.type && u.route && u.where.every((w) => w.file && w.line)));
  assert.ok(rows.filter((r) => r.k === 'outside').every((r) => !('tests' in r.v) && !('side' in r.v)));
  assert.ok(rows.filter((r) => r.k === 'order-fault').every((r) => !('itemKind' in r.v)));
  assert.deepEqual(head.body.head.keys, ['module', 'providers', 'uses', 'outside', 'orderFaults', 'copies'], 'no written, packages or takesIn in the header');
  assert.ok(fileAt(root, h1).packages.length && fileAt(root, h1).written, 'the file is as it was');
  // the store holds it as the branch's set; the merged set is untouched
  assert.equal(svc.s.uses_index.orders.set, merged.set);
  const own = svc.s.uses_branch[branch].orders;
  assert.deepEqual([own.set, own.complete, own.blob, own.digest], [head.body.set, true, null, head.body.digest]);
  assert.deepEqual(svc.call(null, `${P('uses/module')}?modules=orders&branch=${branch}&whole=on`).files.orders, sentForm(fileAt(root, h1)));
  // the same head again (a re-run of test): the store holds that very set, so nothing is sent
  n = svc.posted.length;
  assert.deepEqual(sendBranchUses(ctx, { branch, head: h1, modules: ['orders'] }), { sent: [], unchanged: ['orders'], none: [] });
  assert.equal(svc.posted.length, n);
  // a later head with one reference added near the front: a change against the branch's set, from the store's identities
  const h2 = onBranch(root, branch, { 'process/modules/orders.uses.json': branchOrders(root, 300, 2) });
  sendBranchUses(ctx, { branch, head: h2, modules: ['orders'] });
  const change = svc.posted.slice(n);
  assert.deepEqual(change.map((e) => e.kind), ['uses.slice', 'uses.set']);
  assert.deepEqual([change[0].body.rows.length, change[0].body.gone.length, change[1].body.base, change[1].body.branch], [1, 0, own.set, branch]);
  const bytesOf = (evs) => evs.reduce((t, e) => t + JSON.stringify(e.body).length, 0);
  assert.ok(bytesOf(change) * 20 < bytesOf(first), `the change ${bytesOf(change)} bytes, the whole ${bytesOf(first)}`);
  assert.ok(!svc.reads.some((r) => /cat-file/.test(r)));
  const formed = svc.s.uses_branch[branch].orders;
  assert.deepEqual([formed.set, formed.base, formed.chain], [change[1].body.set, own.set, [own.set]]);
  assert.deepEqual(svc.call(null, `${P('uses/module')}?modules=orders&branch=${branch}&whole=on`).files.orders, sentForm(fileAt(root, h2)));
  // a head whose uses file is unchanged (its code changed only): nothing
  const h3 = onBranch(root, branch, { 'src/orders/y.mjs': 'export const y = 1;\n' });
  n = svc.posted.length;
  assert.deepEqual(sendBranchUses(ctx, { branch, head: h3, modules: ['orders'] }).unchanged, ['orders']);
  assert.equal(svc.posted.length, n);
  // another branch whose orders file is the merged one: unchanged against the merged set, nothing sent
  const h4 = onBranch(root, 'job/report.3', { 'src/report/z.mjs': 'export const z = 1;\n' });
  assert.deepEqual(sendBranchUses(ctx, { branch: 'job/report.3', head: h4, modules: ['orders', 'report'] }).unchanged, ['orders', 'report']);
  assert.equal(svc.posted.length, n);
  // a store from before a branch's sets: nothing is sent
  svc.o.noCaps = true;
  const h5 = onBranch(root, branch, { 'process/modules/orders.uses.json': branchOrders(root, 301) });
  assert.deepEqual(sendBranchUses(ctx, { branch, head: h5, modules: ['orders'] }), { skipped: true });
  assert.equal(svc.posted.length, n);
});

test('part 3: p4 test sends the job\'s set at the head it tests, before the run; a store that does not record it fails the command before any test runs; a re-run at the head sends nothing more', () => {
  const root = makeRepo(product(STATE));
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  const gh = fakeGitHub();
  const svc = store();
  let writes = true;
  const call = (cfg, path, o = {}) => {
    if (!writes && o.method === 'POST') { const e = new Error('the state service did not answer'); e.unreachable = true; throw e; }
    return svc.call(cfg, path, o);
  };
  const { ctx } = ctxFor(root, gh, { serviceCall: call });
  const branch = 'job/orders.51';
  git(['checkout', '-q', '-b', branch], { cwd: root });
  const sha = commit(root, { 'process/modules/orders.uses.json': branchOrders(root, 20), 'src/orders/x.mjs': 'export const x = 1;\n' });
  git(['push', '-q', 'origin', `HEAD:refs/heads/${branch}`], { cwd: root });
  const pr = gh.createPR('o/product', { head: branch, base: 'tranche', draft: true });
  gh.addComment('o/product', pr.number, block(JOB_MARK, { module: 'orders', work: ['R2'], kind: 'ordinary' }));
  pr.head.sha = sha;
  let ran = 0;
  const runner = () => { ran += 1; return [{ name: 'orders', ok: true, passed: 1, failed: 0, code: 0, check: { code: 0, out: '' } }]; };
  writes = false;
  assert.throws(() => testCmd(ctx, pr.number, { runner }), (e) => e.notRecorded && /^the store did not record the uses set of orders on job\/orders\.51 at /.test(e.message));
  assert.equal(ran, 0, 'no test ran');
  assert.ok(!gh.s.comments.some((c) => parseBlock(c.body, TEST_MARK)), 'no test record written');
  writes = true;
  assert.equal(testCmd(ctx, pr.number, { runner }), 0);
  assert.equal(ran, 1);
  const kinds = svc.posted.map((e) => `${e.kind}${e.body.branch ? `@${e.body.branch}` : ''}`);
  assert.ok(kinds.indexOf(`uses.set@${branch}`) >= 0 && kinds.indexOf(`uses.set@${branch}`) < kinds.indexOf('job.head'), kinds.join(', '));
  assert.equal(svc.s.uses_branch[branch].orders.commit, sha);
  const n = svc.posted.length;
  assert.equal(testCmd(ctx, pr.number, { runner }), 0);
  assert.equal(ran, 2);
  assert.ok(!svc.posted.slice(n).some((e) => e.kind.startsWith('uses.')), 'nothing more of the uses');
  // a store without branch sets: test sends no uses
  svc.o.noCaps = true;
  const m = svc.posted.length;
  const s2 = commit(root, { 'process/modules/orders.uses.json': branchOrders(root, 21) });
  git(['push', '-q', 'origin', `HEAD:refs/heads/${branch}`], { cwd: root });
  pr.head.sha = s2;
  assert.equal(testCmd(ctx, pr.number, { runner }), 0);
  assert.ok(!svc.posted.slice(m).some((e) => e.kind.startsWith('uses.')));
});

test('part 3: a merge sends uses.merged in place of the re-send; the branch\'s set is merged and the replaced set kept; a module whose merged set is not the merged file, or flagged stale, is read at the merge commit', () => {
  const root = makeRepo(product(STATE));
  git(['checkout', '-q', '-b', 'tranche'], { cwd: root });
  git(['checkout', '-q', 'main'], { cwd: root });
  const svc = store();
  const gh = fakeGitHub();
  const { ctx } = ctxFor(root, gh, { serviceCall: svc.call });
  sendUsesProjections(ctx, git(['rev-parse', 'HEAD'], { cwd: root }));
  const x0 = svc.s.uses_index.orders.set;
  // branch a: tested, merged (a real merge commit on the tranche branch)
  const ha = onBranch(root, 'job/orders.60', { 'process/modules/orders.uses.json': branchOrders(root, 300) }, 'tranche');
  sendBranchUses(ctx, { branch: 'job/orders.60', head: ha, modules: ['orders'] });
  const a = svc.s.uses_branch['job/orders.60'].orders.set;
  git(['checkout', '-q', 'tranche'], { cwd: root });
  git(['merge', '-q', '--no-ff', '-m', 'Merge job/orders.60', 'job/orders.60'], { cwd: root });
  const ma = git(['rev-parse', 'HEAD'], { cwd: root });
  git(['checkout', '-q', 'main'], { cwd: root });
  gh.mergePR = (slug, n, head) => { gh.s.calls.push(['merge', n, head]); return { merged: true, sha: ma }; };
  const pa = gh.createPR('o/product', { head: 'job/orders.60', base: 'tranche', draft: false });
  pa.head.sha = ha;
  const q = { ready: [{ pr: pa.number, module: 'orders', verdict: 'merges', uses_known: true, holders: [] }], not_ready: [] };
  const mergeCall = (cfg, path, o = {}) => (/\/merge-queue/.test(path) ? q : /\/records(\?|$)/.test(path) ? { 'standing-notes': { data: { notes: [] }, words: '' } } : svc.call(cfg, path, o));
  let n = svc.posted.length;
  assert.equal(merge({ ...ctx, serviceCall: mergeCall }, pa.number), 0);
  const sent = svc.posted.slice(n).filter((e) => e.kind.startsWith('uses.'));
  assert.deepEqual(sent.map((e) => [e.kind, e.body]), [['uses.merged', { branch: 'job/orders.60', pr: pa.number, commit: ma, head: ha }]], 'no set re-sent: the branch\'s set is the merged file');
  assert.deepEqual([svc.s.uses_index.orders.set, svc.s.uses_index.orders.merged, svc.s.uses_past.orders.map((p) => [p.set, p.after, p.pr])], [a, ma, [[x0, a, pa.number]]]);
  assert.equal(svc.s.uses_branch['job/orders.60'], undefined);
  // the merged set has no blob: readers read the uses file (the rows do not put it together again)
  const out = mkdtempSync(join(tmpdir(), 'p4-side-'));
  write(out, { 'process.json': readFileSync(join(root, 'process.json'), 'utf8'), 'process/modules/orders.uses.json': git(['show', `${ma}:process/modules/orders.uses.json`], { cwd: root }) + '\n' });
  assert.deepEqual(readStoreUses(ctx, [{ dir: out, commit: ma }], { modules: ['orders'] }), { store: [], files: ['orders'] });
  // a re-run of the merge: a duplicate, nothing more
  n = svc.posted.length;
  sendUsesMerged(ctx, { branch: 'job/orders.60', pr: pa.number, commit: ma, head: ha });
  assert.equal(svc.posted.length, n);
  // branches b and c both change orders from a; b merges first, so c's set, formed from a, is stale at c's merge: the store
  // keeps b's and flags orders; the tool reads orders at c's merge commit and sends it, which clears the flag
  const hb = onBranch(root, 'job/orders.61', { 'process/modules/orders.uses.json': branchOrders(root, 300, 5, 'b') }, 'tranche');
  const hc = onBranch(root, 'job/orders.62', { 'process/modules/orders.uses.json': branchOrders(root, 300, 9, 'c') }, 'tranche');
  sendBranchUses(ctx, { branch: 'job/orders.61', head: hb, modules: ['orders'] });
  sendBranchUses(ctx, { branch: 'job/orders.62', head: hc, modules: ['orders'] });
  assert.equal(svc.s.uses_branch['job/orders.62'].orders.root, a);
  git(['checkout', '-q', 'tranche'], { cwd: root });
  git(['merge', '-q', '--no-ff', '-m', 'Merge job/orders.61', 'job/orders.61'], { cwd: root });
  const mb = git(['rev-parse', 'HEAD'], { cwd: root });
  const mc = commit(root, { 'process/modules/orders.uses.json': branchOrders(root, 300, 9, 'c') }, 'Merge job/orders.62 (as merged)');
  git(['checkout', '-q', 'main'], { cwd: root });
  sendUsesMerged(ctx, { branch: 'job/orders.61', pr: 61, commit: mb, head: hb });
  const b = svc.s.uses_index.orders.set;
  n = svc.posted.length;
  sendUsesMerged(ctx, { branch: 'job/orders.62', pr: 62, commit: mc, head: hc });
  const after = svc.posted.slice(n);
  assert.equal(after[0].kind, 'uses.merged');
  const reread = after.find((e) => e.kind === 'uses.set');
  assert.deepEqual([reread.body.module, reread.body.commit, reread.body.blob, reread.body.branch], ['orders', mc, git(['rev-parse', `${mc}:process/modules/orders.uses.json`], { cwd: root }), undefined]);
  assert.deepEqual(svc.s.uses_stale, {});
  assert.equal(svc.s.uses_index.orders.commit, mc);
  assert.deepEqual(svc.s.uses_past.orders.filter((p) => p.pr === 62).map((p) => [p.set, p.after]), [[b, svc.s.uses_index.orders.set]]);
  // a merge with no branch set for a module whose file it changed (no test ran): read at the merge commit
  git(['checkout', '-q', 'tranche'], { cwd: root });
  const md = commit(root, { 'process/modules/report.uses.json': usesText({ ...readUses(root, 'report'), providers: [] }) }, 'Merge job/report.7');
  git(['checkout', '-q', 'main'], { cwd: root });
  n = svc.posted.length;
  sendUsesMerged(ctx, { branch: 'job/report.7', pr: 7, commit: md, head: md });
  assert.deepEqual(svc.posted.slice(n).map((e) => e.kind).filter((k) => k !== 'uses.slice'), ['uses.merged', 'uses.set']);
  assert.equal(svc.s.uses_index.report.commit, md);
  // a store without branch sets: the merge re-sends each changed file as before, and no uses.merged
  svc.o.noCaps = true;
  git(['checkout', '-q', 'tranche'], { cwd: root });
  const me = commit(root, { 'process/modules/report.uses.json': usesText({ ...readUses(root, 'report'), providers: ['dates'] }) }, 'Merge job/report.8');
  git(['checkout', '-q', 'main'], { cwd: root });
  n = svc.posted.length;
  sendUsesMerged(ctx, { branch: 'job/report.8', pr: 8, commit: me, head: me });
  const plain = svc.posted.slice(n);
  assert.ok(!plain.some((e) => e.kind === 'uses.merged') && plain.some((e) => e.kind === 'uses.set' && e.body.commit === me && !e.body.branch));
  assert.equal(svc.s.uses_index.report.commit, me);
});

test('part 3: close sends uses.closed where the store holds the branch\'s sets, and they go; with none held, or no branch sets, nothing', () => {
  const root = makeRepo(product(STATE));
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  const svc = store();
  const gh = fakeGitHub();
  const { ctx } = ctxFor(root, gh, { serviceCall: svc.call });
  const branch = 'job/orders.70';
  const h = onBranch(root, branch, { 'process/modules/orders.uses.json': branchOrders(root, 10) });
  sendBranchUses(ctx, { branch, head: h, modules: ['orders'] });
  assert.ok(svc.s.uses_branch[branch].orders);
  const pr = gh.createPR('o/product', { head: branch, base: 'tranche', draft: true });
  pr.head.sha = h;
  assert.equal(close(ctx, pr.number, { _: [] }), 0);
  const ev = svc.posted.find((e) => e.kind === 'uses.closed');
  assert.deepEqual([ev.key, ev.body], [`uses.closed:${branch}:${pr.number}`, { branch }]);
  assert.equal(svc.s.uses_branch[branch], undefined);
  assert.equal(svc.posted.indexOf(ev), svc.posted.length - 1, 'after the job\'s close');
  // a re-run (closed already): the job's close and the branch's again, each a duplicate where held; none held now: nothing
  const n = svc.posted.length;
  assert.equal(close(ctx, pr.number, { _: [] }), 0);
  assert.equal(svc.posted.length, n);
  assert.deepEqual(sendUsesClosed(ctx, 'job/misc.1', 99), { skipped: true });
  svc.o.noCaps = true;
  assert.deepEqual(sendUsesClosed(ctx, branch, pr.number), { skipped: true });
});

// The owner's ruling, 14 Dec 2026: ARCH's `uses drop-unnamed` has the store drop the rows an earlier tool sent for places that
// name no module (indexed under `^` and `*`), asking until it is done.
test('uses drop-unnamed: the store drops the rows of places that name no module, and the command says how many', async () => {
  const { usesDropUnnamed } = await import('../lib/migrate.mjs');
  const root = makeRepo(product(STATE));
  const svc = store();
  const data = { ...readUses(root, 'orders'), outside: [{ rule: 'R1', file: 'src/orders/index.mjs', side: 'code', line: 1, mayRefer: ['^'], waitsOn: 'this module', tests: [] },
    { rule: 'S5', file: 'src/orders/index.mjs', side: 'code', line: 2, mayRefer: ['dates'], waitsOn: 'this module', tests: [] }] };
  sendSet(svc, branchSet('orders', { branch: null, commit: 'c'.repeat(40), data, store: true }));
  // the index an earlier tool made: the place naming no module under `^`
  for (const r of svc.q("SELECT id, module, sid, data FROM uses_rows WHERE kind = 'outside' AND data LIKE '%\"^\"%'")) svc.q('INSERT INTO uses_names (row, module, sid, name, item) VALUES (?, ?, ?, ?, NULL)', r.id, r.module, r.sid, '^');
  const { ctx, out } = ctxFor(root, fakeGitHub(), { serviceCall: svc.call });
  assert.equal(usesDropUnnamed(ctx), 0);
  assert.deepEqual(out, ['uses drop-unnamed (proddy): 1 row(s) of places that name no module dropped from 1 set(s)']);
  assert.deepEqual(svc.q("SELECT data FROM uses_rows WHERE kind = 'outside'").map((r) => JSON.parse(r.data).v.rule), ['S5']);
});
