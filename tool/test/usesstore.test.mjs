// The rich uses data in the store (build-plan redesign PR 9, tool/lib/usesstore.mjs and jobevents.mjs sendUsesProjections):
// a merge into the tranche branch sends the store each uses file it changed, once, keyed by module + commit + reader version;
// notify and related, on the service backend, read a module's uses from the store's projection where it is the very file
// their commit holds, else the uses file — the same content, so the same notices and the same related list. On the GitHub
// backend nothing changes. The fake service here folds the events through the service's own reducer and answers /uses with
// its own views, so the tool is tested against the real store semantics.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { initial, apply, validate } from '../../service/src/reducer.mjs';
import { usesIndex, usesRead } from '../../service/src/views.mjs';
import { merge } from '../lib/commands.mjs';
import { sendUsesProjections } from '../lib/jobevents.mjs';
import { notifyCmd, relatedCmd } from '../lib/notify.mjs';
import { readStoreUses, readerPin, usesProjection, USES_PROJECTION_CAP } from '../lib/usesstore.mjs';
import { readUses } from '../lib/usesfile.mjs';
import { block } from '../lib/github.mjs';
import { JOB_MARK } from '../lib/round.mjs';
import { create } from '../lib/state.mjs';
import { readSpool, clearSpool } from '../lib/spool.mjs';
import { git } from '../lib/util.mjs';
import { commit, config, converted, ctxFor, fakeGitHub, makeRepo, write } from './helpers.mjs';
import { withUsesFiles } from './usesfiles.mjs';

process.env.P4_SPOOL_DIR = mkdtempSync(join(tmpdir(), 'p4-usesstore-spool-'));

const STATE = { state: { url: 'https://svc.example', product: 'proddy' } };
const READER = { language_reader: { name: 'typescript', version: '5.6.3', source: ['**/*.mjs'] } };

// A state service in memory: events folded by the service's reducer, /uses answered by its views, the content read back
// from the event log by seq, as the worker does.
function store({ down = false, noUses = false } = {}) {
  const s = initial();
  const log = new Map(); const keys = new Map(); const posted = []; const reads = [];
  const call = (_cfg, path, { method = 'GET', body } = {}) => {
    if (down) { const e = new Error('the state service did not answer'); e.unreachable = true; throw e; }
    if (method === 'POST' && /\/events$/.test(path)) {
      validate(body.kind, body.body);
      if (keys.has(body.key)) return { seq: keys.get(body.key), duplicate: true };
      const seq = log.size + 1;
      log.set(seq, JSON.stringify(body.body)); keys.set(body.key, seq); posted.push(body);
      apply(s, { seq, at: '2026-12-06T00:00:00Z', kind: body.kind, actor: null, body: body.body });
      return { seq, at: '2026-12-06T00:00:00Z', duplicate: false };
    }
    const u = /\/uses(?:\?modules=([^&]*))?$/.exec(path);
    if (method === 'GET' && u) {
      reads.push(path);
      if (noUses) { const e = new Error('the state service answered 404: no GET /uses'); throw e; }
      return u[1] ? usesRead(s, decodeURIComponent(u[1]).split(','), (seq) => log.get(seq)) : usesIndex(s);
    }
    throw new Error(`fake service: no ${method} ${path}`);
  };
  const put = (body) => call(null, '/p/proddy/events', { method: 'POST', body: { key: `uses.projected:${body.module}:${body.commit}:${body.reader_version}:${posted.length}`, kind: 'uses.projected', body } });
  return { call, posted, reads, put, s };
}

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
const product = (over = {}) => withUsesFiles({
  'process.json': config({ ...READER, ...over }),
  'process/modules/order.txt': 'dates\norders\nreport\n',
  'process/modules/dates.json': entry('dates'),
  'process/modules/orders.json': entry('orders'),
  'process/modules/report.json': entry('report'),
  'src/dates/index.mjs': DATES(),
  'src/orders/index.mjs': "import { parseDay } from '../dates/index.mjs';\n/**\n * @param {string} t\n * @returns {number}\n */\nexport function orderDay(t) { return parseDay(t).n; }\n",
  'src/report/index.mjs': "import { formatDay } from '../dates/index.mjs';\n/** @param {number} n @returns {string} */\nexport const show = (n) => formatDay({ n });\n",
  'test/orders/index.test.mjs': "import { orderDay } from '../../src/orders/index.mjs';\norderDay('3');\n",
});

// A branch with `files`, merged into `into` with --no-ff; returns the merge commit.
function mergeIn(root, branch, files, into = 'main') {
  git(['checkout', '-q', '-b', branch], { cwd: root });
  commit(root, files, 'the job');
  git(['checkout', '-q', into], { cwd: root });
  git(['merge', '-q', '--no-ff', '-m', `Merge ${branch}`, branch], { cwd: root });
  return git(['rev-parse', 'HEAD'], { cwd: root });
}

test('a merge sends each uses file it changed, once, as uses.projected keyed by module, commit and reader version; none without a service', () => {
  const root = makeRepo(product(STATE));
  const cfg = JSON.parse(readFileSync(join(root, 'process.json'), 'utf8'));
  const orders = readUses(root, 'orders', { ref: 'HEAD' });
  const sha = mergeIn(root, 'job/orders.2', { 'process/modules/orders.uses.json': { ...orders, providers: ['dates'], written: { commit: 'e'.repeat(40), tool: 't' } }, 'src/orders/x.mjs': 'export const x = 1;\n' });
  const svc = store();
  const { ctx } = ctxFor(root, fakeGitHub(), { serviceCall: svc.call });
  assert.deepEqual(sendUsesProjections(ctx, sha), { sent: ['orders'] });
  assert.equal(svc.posted.length, 1);
  const [ev] = svc.posted;
  assert.equal(ev.kind, 'uses.projected');
  assert.equal(ev.key, `uses.projected:orders:${sha}:${readerPin()}`);
  assert.equal(ev.body.commit, sha);
  assert.equal(ev.body.reader_version, readerPin());
  assert.equal(ev.body.blob, git(['rev-parse', `${sha}:process/modules/orders.uses.json`], { cwd: root }));
  assert.deepEqual(ev.body.uses, readUses(root, 'orders', { ref: sha }), 'the projection is the uses file as the merge holds it');
  // a re-send collapses on its key; the store holds the module's latest
  sendUsesProjections(ctx, sha);
  assert.equal(svc.posted.length, 1);
  assert.equal(svc.s.uses_projected.orders.commit, sha);
  // a commit the checkout cannot have sends nothing; nor does the GitHub backend
  assert.deepEqual(sendUsesProjections(ctx, 'f'.repeat(40)), { skipped: true });
  write(root, { 'process.json': config(READER) });
  assert.deepEqual(sendUsesProjections(ctx, sha), { skipped: true });
  // too large a file is sent without its content (its readers read the file)
  git(['checkout', '-q', '--', 'process.json'], { cwd: root });
  const big = mergeIn(root, 'job/orders.9', { 'process/modules/orders.uses.json': { ...orders, pad: 'x'.repeat(USES_PROJECTION_CAP) } });
  const p = usesProjection(root, { process_folder: 'process/', ...cfg }, big, 'orders');
  assert.equal(p.uses, null);
  assert.match(p.blob, /^[0-9a-f]{40}$/);
});

test('an outage spools the projection; it never fails the merge', () => {
  const root = makeRepo(product(STATE));
  const sha = mergeIn(root, 'job/report.2', { 'process/modules/report.uses.json': { ...readUses(root, 'report', { ref: 'HEAD' }), providers: [] } });
  clearSpool('proddy');
  const { ctx } = ctxFor(root, fakeGitHub(), { serviceCall: store({ down: true }).call });
  assert.deepEqual(sendUsesProjections(ctx, sha), { sent: ['report'] });
  assert.deepEqual(readSpool('proddy').map((e) => e.kind), ['uses.projected']);
  clearSpool('proddy');
});

test('merge into the tranche branch sends the projection of the uses files the merge changed', () => {
  const root = makeRepo(product(STATE));
  const sha = mergeIn(root, 'job/orders.3', { 'process/modules/orders.uses.json': { ...readUses(root, 'orders', { ref: 'HEAD' }), providers: [] } });
  const gh = fakeGitHub();
  gh.mergePR = (slug, n, head) => { gh.s.calls.push(['merge', n, head]); return { merged: true, sha }; };
  const pr = gh.createPR('o/product', { head: 'job/orders.3', base: 'tranche', draft: false });
  const svc = store();
  const call = (cfg, path, o = {}) => (/\/merge-queue/.test(path) ? { ready: [{ pr: pr.number, module: 'orders', verdict: 'merges', uses_known: true, holders: [] }], not_ready: [] }
    : /\/records$/.test(path) ? { 'standing-notes': { data: { notes: [] }, words: '' } } : svc.call(cfg, path, o));
  const { ctx } = ctxFor(root, gh, { serviceCall: call });
  assert.equal(merge(ctx, pr.number), 0);
  const ev = svc.posted.find((e) => e.kind === 'uses.projected');
  assert.ok(ev, svc.posted.map((e) => e.kind).join(', '));
  assert.equal(ev.body.module, 'orders');
  assert.equal(ev.body.commit, sha);
});

test('readStoreUses: nothing on the GitHub backend; the store\'s projection only where it is the file the commit holds, of this reader', () => {
  const root = makeRepo(product(STATE));
  const sha = git(['rev-parse', 'HEAD'], { cwd: root });
  const out = mkdtempSync(join(tmpdir(), 'p4-side-'));
  write(out, product(STATE));
  const svc = store();
  const cfg = JSON.parse(readFileSync(join(root, 'process.json'), 'utf8'));
  const p = usesProjection(root, { process_folder: 'process/', ...cfg }, sha, 'orders');
  // a projection of the very file the commit holds, tampered with here only to see which one is read
  svc.put({ ...p, uses: { ...p.uses, providers: ['FROM-THE-STORE'] } });
  // one of another object (a stale projection), and one of another reader: neither is read
  const r = usesProjection(root, { process_folder: 'process/', ...cfg }, sha, 'report');
  svc.put({ ...r, blob: '0'.repeat(40) });
  const d = usesProjection(root, { process_folder: 'process/', ...cfg }, sha, 'dates');
  svc.put({ ...d, reader_version: 'typescript 0.0.0' });
  const { ctx } = ctxFor(root, fakeGitHub(), { serviceCall: svc.call });
  const got = readStoreUses(ctx, [{ dir: out, commit: sha }]);
  assert.deepEqual(got, { store: ['orders'], files: ['dates', 'report'] });
  assert.deepEqual(readUses(out, 'orders').providers, ['FROM-THE-STORE']);
  assert.deepEqual(readUses(out, 'report'), readUses(root, 'report', { ref: sha }));
  assert.deepEqual(readUses(out, 'dates'), readUses(root, 'dates', { ref: sha }));
  // an older service without the view: a note, and the files as written out
  const old = store({ noUses: true });
  const o2 = mkdtempSync(join(tmpdir(), 'p4-side-'));
  write(o2, product(STATE));
  const c2 = ctxFor(root, fakeGitHub(), { serviceCall: old.call });
  assert.deepEqual(readStoreUses(c2.ctx, [{ dir: o2, commit: sha }]), { store: [], files: [] });
  assert.match(c2.out.join('\n'), /note: the store's uses could not be read .*404/);
  // the GitHub backend: nothing is read
  write(root, { 'process.json': config(READER) });
  const c3 = ctxFor(root, fakeGitHub(), { serviceCall: () => { throw new Error('reached the service'); } });
  assert.equal(readStoreUses(c3.ctx, [{ dir: o2, commit: sha }]), null);
});

test('notify tells the same from the store\'s projections as from the uses files, on either backend', () => {
  const root = makeRepo(product(STATE));
  const sha = mergeIn(root, 'job/dates/7', { 'src/dates/index.mjs': DATES('1 to 30') });
  const cfg = { process_folder: 'process/', ...JSON.parse(readFileSync(join(root, 'process.json'), 'utf8')) };
  const run = (serviceCall, backend = 'service') => {
    write(root, { 'process.json': config(backend === 'service' ? { ...READER, ...STATE } : READER) });
    const gh = fakeGitHub(); converted(gh, ['dates', 'orders', 'report']);
    create(gh, 'o/product', ['waiting-work'], () => {});
    gh.s.prs.push({ number: 7, state: 'closed', merged_at: '2026-11-20T10:00:00Z', merge_commit_sha: sha, head: { ref: 'job/dates/7', sha: 'h'.repeat(40) }, base: { ref: 'main' } });
    const { ctx, out } = ctxFor(root, gh, serviceCall ? { serviceCall } : {});
    assert.equal(notifyCmd(ctx, 7), 0);
    git(['checkout', '-q', '--', 'process.json'], { cwd: root });
    return { out, comments: gh.s.comments.map((c) => c.body) };
  };
  const github = run(null, 'github');
  const files = run(store().call);
  const full = store();
  for (const m of ['dates', 'orders', 'report']) full.put(usesProjection(root, cfg, sha, m));
  const fromStore = run(full.call);
  assert.ok(full.reads.some((p) => /modules=/.test(p)), 'the store\'s content was read');
  assert.match(fromStore.out.join('\n'), /the uses of 3 module\(s\) read from the store/);
  const same = (o) => o.out.filter((l) => !/read from the store/.test(l));
  assert.deepEqual(same(fromStore), same(files));
  assert.deepEqual(fromStore.comments, files.comments);
  assert.deepEqual(files.out, github.out);
  assert.deepEqual(files.comments, github.comments);
  assert.match(github.out.join('\n'), /TOLD orders/);
});

test('related lists the same from the store\'s projection as from the uses file', () => {
  const root = makeRepo(product(STATE));
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  git(['checkout', '-q', '-b', 'job/orders/2'], { cwd: root });
  commit(root, { 'test/orders/index.test.mjs': "import { orderDay } from '../../src/orders/index.mjs';\norderDay('4');\n" });
  git(['push', '-q', 'origin', 'job/orders/2'], { cwd: root });
  git(['checkout', '-q', 'main'], { cwd: root });
  const cfg = { process_folder: 'process/', ...JSON.parse(readFileSync(join(root, 'process.json'), 'utf8')) };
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
  full.put(usesProjection(root, cfg, tip, 'orders'));
  const fromStore = run(full.call);
  assert.ok(full.reads.some((p) => /modules=orders/.test(p)), 'the store\'s content was read');
  assert.deepEqual(fromStore, files);
  assert.match(files.join('\n'), /related tests of orders/);
});
