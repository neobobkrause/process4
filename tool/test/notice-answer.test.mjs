// A notice tried by the tool itself (noticeanswer.mjs; the owner's design of 14 Dec 2026). Where the product has a store, the
// merge records itself and writes its notice rows in one request (POST /merge): a told module's open job carries its notice at
// once; a module with no open job, or with a ready one, waits, and the merge starts the runner (`notify --sweep`), which runs
// that module's related tests once for each notice on the tranche's newest commit (a ready job's: on its head merged into
// it), in a worktree with the checkout's node_modules folders linked in: a pass deletes the row; a failure, or tests that
// cannot run, gives the module work (its job carries it, or next-job hands out its told job).
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { existsSync, mkdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { block } from '../lib/github.mjs';
import { notifySweepCmd, pushChanges } from '../lib/notify.mjs';
import { CHECK_SAID, checkSaid, linkModules, sweepLockFile } from '../lib/noticeanswer.mjs';
import { recordStore } from '../lib/recordstore.mjs';
import { JOB_MARK } from '../lib/round.mjs';
import { TEST_MARK, noticeAfterTests, recordStands } from '../lib/testrecord.mjs';
import { recordsOf } from '../lib/testrun.mjs';
import { runModules } from '../lib/scope.mjs';
import { merge, nextJob, open, roundDoneCmd } from '../lib/commands.mjs';
import { Fail, git, sleep } from '../lib/util.mjs';
import { buildPlan, buildStates, mergeQueue } from '../../service/src/views.mjs';
import { commit, config, converted, ctxFor, fakeGitHub, makeRepo } from './helpers.mjs';
import { withUsesFiles } from './usesfiles.mjs';
import { memoryStore } from './usesservice.mjs';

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
const user = (name, fn) => `import { ${fn} } from '../dates/index.mjs';\n/**\n * @param {string} t\n * @returns {string}\n */\nexport function ${name}Of(t) { return String(${fn === 'parseDay' ? 'parseDay(t).n' : 'formatDay({ n: Number(t) })'}); }\n`;
const entry = (name, uses = []) => ({ name, files: [`src/${name}/`], tests: [`test/${name}/`], public: [`src/${name}/index.mjs`], uses });
const READER = { language_reader: { name: 'typescript', version: '5.6.3', source: ['**/*.mjs'] } };
const STATE = { state: { url: 'https://svc.example', product: 'proddy' } };
const MODULES = ['dates', 'orders', 'report', 'audit'];
const files = withUsesFiles({
  '.gitignore': 'node_modules/\n',
  'process.json': config({ ...READER, ...STATE }),
  'process/modules/order.txt': `${MODULES.join('\n')}\n`,
  'process/modules/dates.json': entry('dates'),
  'process/modules/orders.json': entry('orders', ['dates']),
  'process/modules/report.json': entry('report', ['dates']),
  'process/modules/audit.json': entry('audit', ['dates']),
  'src/dates/index.mjs': DATES(),
  'src/orders/index.mjs': user('orders', 'parseDay'),
  'src/report/index.mjs': user('report', 'formatDay'),
  'src/audit/index.mjs': user('audit', 'parseDay'),
  // orders' test needs a package of the checkout's node_modules and one of a nested node_modules folder: it passes only linked
  'test/orders/index.test.mjs': `import { ordersOf } from '../../src/orders/index.mjs';\nimport pad from 'leftpad';\nimport near from 'near';\nif (pad(ordersOf('3')) !== '03' || near !== 1) throw new Error('wrong');\n`,
  'test/orders/other.test.mjs': `throw new Error('not related: never run');\n`,
  'test/report/index.test.mjs': `import { reportOf } from '../../src/report/index.mjs';\nreportOf('3');\nthrow new Error('report fails');\n`,
  // audit's test needs a package the checkout does not hold: it cannot run, and audit takes today's path
  'test/audit/index.test.mjs': `import { auditOf } from '../../src/audit/index.mjs';\nimport x from 'missing-dep';\nauditOf(x);\n`,
});

const send = (svc, kind, body) => svc.call(null, '/p/proddy/events', { method: 'POST', body: { key: `${kind}:${JSON.stringify(body)}`, kind, body } });

/** Merges a branch with `change` into main as pull request `n` and pushes main to the tranche branch. */
function mergePR(root, gh, n, branch, change) {
  git(['checkout', '-q', '-b', branch], { cwd: root });
  commit(root, change, `the change of ${n}`);
  git(['checkout', '-q', 'main'], { cwd: root });
  git(['merge', '-q', '--no-ff', '-m', `Merge pull request #${n}`, branch], { cwd: root });
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  gh.s.prs.push({ number: n, state: 'closed', merged_at: `2026-11-20T10:0${n % 10}:00Z`, closed_at: `2026-11-20T10:0${n % 10}:00Z`, merge_commit_sha: git(['rev-parse', 'HEAD'], { cwd: root }), head: { ref: branch, sha: 'h'.repeat(40) }, base: { ref: 'tranche' } });
}

// The check of a module (p4 check) asks nothing of the store here: the tests are what is answered.
const checked = (root, scope, o) => runModules(root, scope, { ...o, check: () => ({ code: 0, stdout: '', stderr: '' }) });

/**
 * A product on its tranche branch, its store keeping the notices, every module converted and none with an open job but
 * dates', pull request 7, a change of dates' bound, merged on GitHub (its merge not yet recorded: `merge 7` records it), which
 * tells orders, report and audit. The checkout holds node_modules/leftpad and test/orders/node_modules/near, never committed.
 * The runner the merge starts runs here, at once, in this process (`started` counts its starts).
 */
function product({ runner = checked, repo = files } = {}) {
  const root = makeRepo(repo);
  for (const [dir, text] of [['node_modules/leftpad', "export default (s) => String(s).padStart(2, '0');\n"], ['test/orders/node_modules/near', 'export default 1;\n']]) {
    mkdirSync(join(root, dir), { recursive: true });
    writeFileSync(join(root, dir, 'package.json'), JSON.stringify({ name: dir.split('/').pop(), type: 'module', main: 'index.js' }));
    writeFileSync(join(root, dir, 'index.js'), text);
  }
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  const gh = fakeGitHub();
  converted(gh, MODULES);
  mergePR(root, gh, 7, 'job/dates.7', { 'src/dates/index.mjs': DATES('1 to 30') });
  gh.s.next = 30;
  const svc = memoryStore({ product: 'proddy' });
  send(svc, 'module.declared', { modules: MODULES.map((name, i) => ({ name, order: i + 1, uses: i ? ['dates'] : [], converted: true })) });
  send(svc, 'job.opened', { pr: 7, module: 'dates' });
  // (report and audit settled in the store, as a module with no work is: a failed try takes one back into the plan)
  for (const m of ['report', 'audit']) svc.s.modules[m].build_state = 'settled';
  // the store's build states and plan, as next-job and round-done read them, and its /next (no charter recorded)
  const call = (cfg, path, o = {}) => {
    if (/\/build-states$/.test(path)) return buildStates(svc.s);
    if (/\/build-plan$/.test(path)) return buildPlan(svc.s);
    if (/\/merge-queue(\?|$)/.test(path)) return mergeQueue(svc.s, {});
    if (/\/next(\?|$)/.test(path)) return { charter: { kind: 'ordinary', fed: false } };
    return svc.call(cfg, path, o);
  };
  // job 7's last push: what its merge changes, as the push stores it (notify.mjs pushChanges)
  const merge7 = gh.s.prs.find((x) => x.number === 7).merge_commit_sha;
  const atPush = (ctx2) => { const pc = pushChanges(ctx2, 'job/dates.7', 'dates', { tip: git(['rev-parse', `${merge7}^1`], { cwd: root }), head: git(['rev-parse', `${merge7}^2`], { cwd: root }) }); svc.call(null, '/p/proddy/iface/put', { method: 'POST', body: { module: 'dates', line: 'job/dates.7', record: {}, changed: pc.changed } }); };
  const started = [];
  const { ctx, out } = ctxFor(root, gh, { serviceCall: call, answerRunner: runner, startRunner: (c) => { started.push(1); notifySweepCmd(c); } });
  atPush(ctx);
  recordStore(ctx).update('round', () => ({ tranche: 't1', round: 1, modules: [] }));
  recordStore(ctx).update('standing-notes', () => ({ notes: [] }));
  return { root, gh, svc, ctx, out, started };
}

const text = (p) => p.out.join('\n');
const tranche = (p) => git(['ls-remote', 'origin', 'refs/heads/tranche'], { cwd: p.root }).split('\t')[0];
const worktrees = (p) => git(['worktree', 'list', '--porcelain'], { cwd: p.root }).split('\n').filter((l) => l.startsWith('worktree ')).length;
const rows = (p) => p.svc.call(null, '/p/proddy/notices').notices.map((n) => [n.module, n.provider, n.pr, n.job, n.failed ? 'failed' : null]).sort();
const stateOf = (p, m) => p.svc.call(null, '/p/proddy/build-states?open_job=on')[m];
const posted = (p, kind) => p.svc.posted.filter((e) => e.kind === kind).map((e) => e.body);

test('the merge records itself and its notice in one request; the runner it starts deals with a pass and gives a failure work; next-job hands out the told job, which carries it', () => {
  const p = product();
  assert.equal(merge(p.ctx, 7), 0);
  // one request: the merge and its three notices
  const req = p.svc.posted.filter((e) => e.route === '/merge');
  assert.equal(req.length, 1);
  assert.deepEqual(req[0].body.notices.map((n) => [n.module, n.provider, n.items]).sort(), [['audit', 'dates', ['Day', 'parseDay']], ['orders', 'dates', ['Day', 'parseDay']], ['report', 'dates', ['Day', 'formatDay']]]);
  assert.match(text(p), /3 told module\(s\) with no open job, or a ready one, are tried by the runner: /);
  // the runner ran: orders' related test passed (the node_modules folders linked in), its row gone; report's failed and audit's
  // could not run: their rows wait for their modules' next jobs, and the modules have work
  assert.equal(p.started.length, 1);
  assert.match(text(p), /2 node_modules folder\(s\) linked in/);
  assert.match(text(p), /orders: the notice from dates \(pull request 7\) dealt with: its 1 related test file\(s\) passed on [0-9a-f]{10}/);
  assert.deepEqual(rows(p), [['audit', 'dates', 7, null, 'failed'], ['report', 'dates', 7, null, 'failed']]);
  assert.deepEqual(['report', 'audit'].map((m) => stateOf(p, m).build_state), ['needs-work', 'needs-work']);
  assert.equal(worktrees(p), 1, 'the worktree is removed');
  // the merge run again is a duplicate, and writes nothing
  p.out.length = 0;
  assert.equal(merge(p.ctx, 7), 0);
  assert.equal(p.svc.posted.filter((e) => e.route === '/merge').length, 1);
  // next-job hands out report's told job; open puts its notice on the job (the store does, as it opens)
  const next = (p.out.length = 0, nextJob(p.ctx), text(p));
  assert.match(next, /module: report/);
  assert.match(next, /kind: told/);
  const pr = 40;
  send(p.svc, 'job.opened', { pr, module: 'report' });
  assert.deepEqual(rows(p).find((r) => r[0] === 'report'), ['report', 'dates', 7, pr, null]);
  assert.deepEqual(p.svc.call(null, `/p/proddy/job-notices?pr=${pr}`).notices.map((n) => [n.from, n.merged]), [['dates', 7]]);
  // its pass deals with it
  send(p.svc, 'job.tests', { pr, passed: true, run: 'run-report-1', notice_seq: 1 });
  assert.deepEqual(rows(p).map((r) => r[0]), ['audit']);
  // the runner started by hand finds nothing it can try (audit's failed): it tries nothing
  p.out.length = 0;
  assert.equal(notifySweepCmd(p.ctx), 0);
  assert.match(text(p), /0 notice\(s\) tried/);
});

test('an open job that is not ready carries its notice from the merge; a module\'s conversion takes away what waited for it', () => {
  const p = product();
  send(p.svc, 'job.opened', { pr: 20, module: 'orders' });
  assert.equal(merge(p.ctx, 7), 0);
  assert.match(text(p), /message the job of orders \(pull request 20\): a notice from dates reached it/);
  assert.equal(rows(p).find((r) => r[0] === 'orders')[3], 20);
  assert.equal(stateOf(p, 'orders').build_state, 'in-progress');
  // its close unmerged: the notice waits again, for orders' next job
  send(p.svc, 'job.closed', { pr: 20 });
  assert.deepEqual(rows(p).find((r) => r[0] === 'orders'), ['orders', 'dates', 7, null, 'failed']);
  // report's conversion merges: the notices waiting for report go
  send(p.svc, 'job.opened', { pr: 21, module: 'report', kind: 'conversion' });
  p.svc.call(null, '/p/proddy/merge', { method: 'POST', body: { key: 'merge.recorded:21:report', pr: 21, module: 'report', notices: [] } });
  assert.ok(!rows(p).some((r) => r[0] === 'report'));
});

// A notice that reaches a ready job (the owner's decision of 12 Dec 2026, option B; process/research/ready-job-notices-12dec.md).

/**
 * `product()` with an open job of orders, pull request 20, on a branch made before pull request 7 merged (a function no test
 * reaches added), its test record a pass at its head, marked ready on GitHub and in the store.
 */
function withJob({ runner = checked } = {}) {
  const p = product({ runner });
  const before = git(['rev-parse', 'HEAD^1'], { cwd: p.root });
  git(['checkout', '-q', '-b', 'job/orders.2', before], { cwd: p.root });
  const head = commit(p.root, { 'src/orders/extra.mjs': '/** @returns {number} */\nexport function extra() { return 3; }\n' }, 'the job');
  git(['push', '-q', 'origin', 'job/orders.2'], { cwd: p.root });
  git(['checkout', '-q', 'main'], { cwd: p.root });
  p.gh.s.prs.push({ number: 20, state: 'open', draft: false, head: { ref: 'job/orders.2', sha: head }, base: { ref: 'tranche' } });
  p.gh.addComment('o/product', 20, block(JOB_MARK, { module: 'orders', work: ['its work'], kind: 'ordinary' }, 'words'));
  p.gh.addComment('o/product', 20, block(TEST_MARK, { commit: head, notice_seq: 0, scope: 'whole module', modules: ['orders'], files: [], passed: 1, failed: 0, result: 'pass', fails_total: 0, written: '2026-11-20T09:00Z' }, ''));
  send(p.svc, 'job.opened', { pr: 20, module: 'orders' });
  send(p.svc, 'job.head', { pr: 20, head });
  send(p.svc, 'job.tests', { pr: 20, passed: true, commit: head });
  send(p.svc, 'job.ready', { pr: 20 });
  return { ...p, head };
}

test('a notice that reaches a ready job waits and holds its merge; the runner tries it on its head merged with the tip: a pass deals with it, the job not told', () => {
  const ran = [];
  const p = withJob({ runner: (root, scope, o) => { ran.push(scope.modules[0].name); return checked(root, scope, o); } });
  p.ctx.startRunner = () => {}; // the runner not yet started
  assert.equal(stateOf(p, 'orders').build_state, 'ready-to-merge');
  assert.equal(merge(p.ctx, 7), 0);
  assert.deepEqual(rows(p).find((r) => r[0] === 'orders'), ['orders', 'dates', 7, null, null]);
  // the job does not merge meanwhile: refused, exit 1
  assert.throws(() => merge(p.ctx, 20), (e) => e instanceof Fail && /pull request 20 not merged: the notice of dates \(pull request 7\), waiting to be tried/.test(e.message));
  p.out.length = 0;
  assert.equal(notifySweepCmd(p.ctx), 0);
  assert.match(text(p), new RegExp(`orders: the notice from dates \\(pull request 7\\) dealt with: its 1 related test file\\(s\\) passed on ${p.head.slice(0, 10)} \\(its ready job's head merged with ${tranche(p).slice(0, 10)}\\)`));
  assert.ok(!rows(p).some((r) => r[0] === 'orders'));
  assert.equal(stateOf(p, 'orders').build_state, 'ready-to-merge');
  const { jobBlock, jobRecord, record } = recordsOf(p.ctx, 20);
  assert.equal(noticeAfterTests(record.data, jobBlock, jobRecord), false);
  assert.equal(recordStands(record.data, p.head, jobBlock, { jobRecord }).ok, true);
  assert.equal(worktrees(p), 1, 'the worktrees are removed');
});

test('a ready job whose related tests fail on its head merged with the tip carries the notice: it is no longer ready', () => {
  const failing = (root, scope, o) => (scope.modules[0].name === 'orders' ? [{ name: 'orders', ok: false, check: { code: 0 }, failed: 1, code: 1 }] : checked(root, scope, o));
  const p = withJob({ runner: failing });
  assert.equal(merge(p.ctx, 7), 0);
  assert.deepEqual(rows(p).find((r) => r[0] === 'orders'), ['orders', 'dates', 7, 20, null]);
  assert.equal(stateOf(p, 'orders').build_state, 'in-progress');
  assert.equal(p.svc.call(null, '/p/proddy/job-notices?pr=20').notice_seq, 1);
});

test('two runners at once: the second is refused, naming the lock; a stale lock is taken over', () => {
  const p = product();
  p.ctx.startRunner = () => {};
  assert.equal(merge(p.ctx, 7), 0);
  const file = sweepLockFile(p.ctx);
  writeFileSync(file, JSON.stringify({ pid: process.pid, at: new Date().toISOString(), root: p.root }));
  assert.throws(() => notifySweepCmd(p.ctx), (e) => e instanceof Fail && e.message.includes('the runner runs already on this machine') && e.message.includes(file));
  assert.equal(rows(p).length, 3, 'the refused runner tried nothing');
  const gone = spawnSync(process.execPath, ['-e', '']).pid;
  writeFileSync(file, JSON.stringify({ pid: gone, at: new Date().toISOString(), root: p.root }));
  p.out.length = 0;
  assert.equal(notifySweepCmd(p.ctx), 0);
  assert.match(text(p), new RegExp(`the lock of an earlier runner \\(.*\\) is stale: its process ${gone} no longer runs; taken over`));
  assert.ok(!existsSync(file), 'released at its end');
});

test('linkModules links each node_modules folder of the checkout where the worktree holds its folder, and none it holds itself', () => {
  const root = makeRepo({ '.gitignore': 'node_modules/\n', 'a/x.txt': 'x\n', 'b/y.txt': 'y\n' });
  for (const d of ['node_modules/p', 'a/node_modules/q', 'b/node_modules/s', 'gone/node_modules/r']) { mkdirSync(join(root, d), { recursive: true }); writeFileSync(join(root, d, 'index.js'), '1\n'); }
  const dir = makeRepo({ 'a/x.txt': 'x\n', 'b/y.txt': 'y\n' });
  mkdirSync(join(dir, 'b/node_modules'), { recursive: true });
  assert.deepEqual(linkModules(root, dir).sort(), ['a/node_modules', 'node_modules']);
});

test('several passes that find one stale lock at once: one alone takes it', async () => {
  const p = product();
  const lib = fileURLToPath(new URL('../lib/noticeanswer.mjs', import.meta.url));
  // each taker, once loaded, says so and waits for the go file; the one that takes the lock holds it until every other has
  // said what it found (a taker that came late, after the holder had let go, would take a lock no one holds)
  const child = `import { takeSweepLock } from ${JSON.stringify(lib)};
    import { existsSync, readdirSync, writeFileSync } from 'node:fs';
    import { basename, dirname } from 'node:path';
    const [file, i] = process.argv.slice(1);
    console.log('READY');
    while (!existsSync(file + '.go')) {}
    const said = (what) => writeFileSync(file + '.said.' + i, what);
    const others = () => readdirSync(dirname(file)).filter((f) => f.startsWith(basename(file) + '.said.')).length;
    try { const l = takeSweepLock({ sweepLockFile: file, root: '/x', log: () => {} }); said('GOT'); const end = Date.now() + 20000; while (others() < 5 && Date.now() < end) {} console.log('GOT'); l.release(); } catch (e) { said('REFUSED'); console.log(/runs already|could not be taken/.test(e.message) ? 'REFUSED' : e.message); }`;
  for (let round = 0; round < 6; round += 1) {
    const file = `${sweepLockFile(p.ctx)}.${round}`;
    writeFileSync(file, JSON.stringify({ pid: spawnSync(process.execPath, ['-e', '']).pid, at: new Date().toISOString(), root: '/x' }));
    let ready = 0;
    const outs = await Promise.all([0, 1, 2, 3, 4].map((i) => new Promise((res) => {
      let o = '';
      const c = spawn(process.execPath, ['--input-type=module', '-e', child, file, String(i)]);
      c.stdout.on('data', (d) => { o += d; if (/READY/.test(d) && ++ready === 5) writeFileSync(`${file}.go`, ''); });
      c.on('close', () => res(o.replace('READY', '').trim()));
    })));
    assert.deepEqual(outs.slice().sort(), ['GOT', 'REFUSED', 'REFUSED', 'REFUSED', 'REFUSED'], `round ${round}: ${outs.join(',')}`);
    assert.ok(!existsSync(file), 'released');
  }
});

test('checkSaid: what a check that did not exit 0 did, in a failure\'s words, cut', () => {
  assert.equal(checkSaid({ code: 1, out: 'Check of orders: 1 disagreement(s)\n  src/a.mjs:3 kind: text\n\n' }), 'its check exited 1: src/a.mjs:3 kind: text');
  assert.equal(checkSaid({ code: null, out: '' }), 'its check did not exit, saying nothing');
  assert.equal(checkSaid({ code: 134 }), 'its check exited 134, saying nothing');
  assert.equal(checkSaid({ code: 1, out: 'x'.repeat(5000) }), `its check exited 1: ${'x'.repeat(CHECK_SAID)} …`);
});

