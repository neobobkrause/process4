// A notice answered in the store (noticeanswer.mjs; process/research/notice-answer-design-12dec.md §1, PR 3; a ready job's, last). Where the store
// counts an open job's notices (caps.notice_answered), notify runs each told module's related tests, as a told job's p4 test
// would pick them, on the tranche's newest commit, in a worktree with the checkout's node_modules folders linked in: a pass is
// `notice.answered`, with no reasons set, no waiting-work entry and no notice.arrived; a failure, tests that cannot run, or the
// time running out, take today's path. Each run also sweeps the waiting notices of modules with no open job.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { block } from '../lib/github.mjs';
import { notifyCmd } from '../lib/notify.mjs';
import { CHECK_SAID, answerBudget, checkSaid, linkModules } from '../lib/noticeanswer.mjs';
import { noticeOrphans } from '../lib/noticemigrate.mjs';
import { recordStore } from '../lib/recordstore.mjs';
import { JOB_MARK } from '../lib/round.mjs';
import { TEST_MARK, noticeAfterTests, recordStands } from '../lib/testrecord.mjs';
import { recordsOf } from '../lib/testrun.mjs';
import { runModules } from '../lib/scope.mjs';
import { git, sleep } from '../lib/util.mjs';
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
 * A product on its tranche branch, its store counting an open job's notices (`answered`, else a store from before), every
 * module converted and none with an open job; pull request 7, a change of dates' bound, merged, which tells orders, report
 * and audit. The checkout holds node_modules/leftpad and test/orders/node_modules/near, never committed.
 */
function product({ answered = true, runner = checked } = {}) {
  const root = makeRepo(files);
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
  svc.o.answered = answered;
  send(svc, 'module.declared', { modules: MODULES.map((name, i) => ({ name, order: i + 1, uses: i ? ['dates'] : [], converted: true })) });
  const call = (cfg, path, o = {}) => {
    if (/\/build-(states|plan)$/.test(path) || (/\/build-states\?/.test(path) && !svc.o.answered)) { const e = new Error('the state service answered 404: no such view'); e.status = 404; throw e; }
    return svc.call(cfg, path, o);
  };
  const { ctx, out } = ctxFor(root, gh, { serviceCall: call, answerRunner: runner });
  return { root, gh, svc, ctx, out };
}

const posted = (svc, kind) => svc.posted.filter((e) => e.kind === kind).map((e) => e.body);
const waiting = (p) => p.svc.call(null, '/p/proddy/records')['waiting-work']?.data?.work || [];
const tranche = (p) => git(['ls-remote', 'origin', 'refs/heads/tranche'], { cwd: p.root }).split('\t')[0];
const worktrees = (p) => git(['worktree', 'list', '--porcelain'], { cwd: p.root }).split('\n').filter((l) => l.startsWith('worktree ')).length;
const text = (p) => p.out.join('\n');

test('a told module whose related tests pass is answered in the store; one whose tests fail, or cannot run, waits as before', () => {
  const p = product();
  assert.equal(notifyCmd(p.ctx, 7), 0);
  const T = tranche(p);
  // orders: answered, its related test alone run (the other is not related), the node_modules folders linked in
  assert.deepEqual(posted(p.svc, 'notice.answered'), [{ pr: 7, provider: 'dates', module: 'orders', commit: T, files: ['test/orders/index.test.mjs'], passed: true, count: 1 }]);
  assert.match(text(p), /2 node_modules folder\(s\) linked in/);
  assert.match(text(p), /orders answered in the store the notice from dates \(pull request 7\): its 1 related test file\(s\) passed on [0-9a-f]{10}; no job/);
  // no set, no waiting entry and no notice.arrived for orders
  assert.ok(!posted(p.svc, 'notice.reasons').some((b) => b.module === 'orders'), 'no reasons set is sent for an answered module');
  assert.deepEqual(waiting(p).map((w) => [w.module, w.from, w.merged, w.store]).sort(), [['audit', 'dates', 7, true], ['report', 'dates', 7, true]]);
  assert.deepEqual(posted(p.svc, 'notice.arrived').map((b) => b.module).sort(), ['audit', 'report']);
  assert.match(text(p), /report: its 1 related test file\(s\) failed on [0-9a-f]{10}: [^\n]*; the notice waits for its next job/);
  assert.match(text(p), /audit: its 1 related test file\(s\) failed[^\n]*; the notice waits for its next job/);
  assert.match(text(p), /answered in the store: 1 of 3 told module\(s\) with no open job; the rest wait for their next job/);
  // the store holds orders answered; the merge's fan-out is closed; the worktree is gone
  assert.deepEqual(p.svc.s.notice_answered['7:dates:orders'].commit, T);
  assert.equal(posted(p.svc, 'notify.done').length, 1);
  assert.equal(worktrees(p), 1);
  // a run again: orders is answered already, and is not told again; nothing more is answered
  p.out.length = 0;
  assert.equal(notifyCmd(p.ctx, 7), 0);
  assert.match(text(p), /orders answered the notice from dates \(pull request 7\) already, in the store/);
  assert.equal(posted(p.svc, 'notice.answered').length, 1);
  assert.equal(worktrees(p), 1);
});

test('a store that does not count an open job\'s notices: notify does exactly as before, and answers nothing', () => {
  const p = product({ answered: false });
  assert.equal(notifyCmd(p.ctx, 7), 0);
  assert.deepEqual(posted(p.svc, 'notice.answered'), []);
  assert.deepEqual(waiting(p).map((w) => w.module).sort(), ['audit', 'orders', 'report']);
  assert.deepEqual(posted(p.svc, 'notice.arrived').map((b) => b.module).sort(), ['audit', 'orders', 'report']);
  assert.doesNotMatch(text(p), /answered in the store|related tests of told modules/);
});

test('tests that cannot run take today\'s path: a run that throws, and a tranche that cannot be set out', () => {
  const p = product({ runner: () => { throw new Error('no test program'); } });
  assert.equal(notifyCmd(p.ctx, 7), 0);
  assert.deepEqual(posted(p.svc, 'notice.answered'), []);
  assert.deepEqual(waiting(p).map((w) => w.module).sort(), ['audit', 'orders', 'report']);
  assert.match(text(p), /orders: its related tests could not run \(no test program\); the notice waits for its next job/);
  assert.match(text(p), /answered in the store: 0 of 3 told module\(s\) with no open job/);
  assert.equal(worktrees(p), 1);
  const q = product();
  git(['push', '-q', 'origin', ':refs/heads/tranche'], { cwd: q.root });
  assert.equal(notifyCmd(q.ctx, 7), 0);
  assert.deepEqual(posted(q.svc, 'notice.answered'), []);
  assert.deepEqual(waiting(q).map((w) => w.module).sort(), ['audit', 'orders', 'report']);
  assert.match(text(q), /orders: the tranche's newest commit could not be set out \([^)]*\); the notice waits for its next job/);
  assert.equal(worktrees(q), 1);
});

test('the time for answering: once it has run out, the modules left take today\'s path', () => {
  const pass = (root, scope) => { sleep(40); return scope.modules.map((m) => ({ name: m.name, ok: true, passed: 1, check: { code: 0 } })); };
  const p = product({ runner: pass });
  p.ctx.answerBudgetMs = 20;
  assert.equal(notifyCmd(p.ctx, 7), 0);
  // the first module began within the time and passed; the two after it wait
  assert.equal(posted(p.svc, 'notice.answered').length, 1);
  assert.equal(waiting(p).length, 2);
  assert.match(text(p), /the time for answering ran out: 2 told module\(s\) wait for their next job/);
  const q = product({ runner: pass });
  q.ctx.answerBudgetMs = 0;
  assert.equal(notifyCmd(q.ctx, 7), 0);
  assert.deepEqual(posted(q.svc, 'notice.answered'), []);
  assert.equal(waiting(q).length, 3);
  // the budget: the context's, else P4_ANSWER_BUDGET_MS, else twenty minutes
  const was = process.env.P4_ANSWER_BUDGET_MS;
  try {
    delete process.env.P4_ANSWER_BUDGET_MS;
    assert.equal(answerBudget({}), 20 * 60 * 1000);
    process.env.P4_ANSWER_BUDGET_MS = '5000';
    assert.equal(answerBudget({}), 5000);
    assert.equal(answerBudget({ answerBudgetMs: 7 }), 7);
  } finally { if (was === undefined) delete process.env.P4_ANSWER_BUDGET_MS; else process.env.P4_ANSWER_BUDGET_MS = was; }
});

test('the sweep: a later notify answers the waiting notices of modules with no open job, oldest first, and takes their entries out', () => {
  // the first run answers nothing (its tests cannot run), so all three wait in the store form
  let runner = () => { throw new Error('not now'); };
  const p = product({ runner: (...a) => runner(...a) });
  assert.equal(notifyCmd(p.ctx, 7), 0);
  assert.equal(waiting(p).length, 3);
  // audit's notice is answered in the store meanwhile; report gets an open job (its entry is left)
  send(p.svc, 'notice.answered', { pr: 7, provider: 'dates', module: 'audit', commit: 'a'.repeat(40), files: [], passed: true, count: 0 });
  // a merge that changes no module's files: nobody is told, and the sweep runs
  mergePR(p.root, p.gh, 8, 'work/readme', { 'README.md': 'more\n' });
  runner = checked;
  p.out.length = 0;
  assert.equal(notifyCmd(p.ctx, 8), 0);
  assert.match(text(p), /The merge changed no module's files/);
  // orders' tests pass: answered, its entry taken out; audit's taken out with nothing run; report's fails and waits on
  assert.deepEqual(posted(p.svc, 'notice.answered').at(-1), { pr: 7, provider: 'dates', module: 'orders', commit: tranche(p), files: ['test/orders/index.test.mjs'], passed: true, count: 1 });
  assert.deepEqual(waiting(p).map((w) => w.module), ['report']);
  assert.match(text(p), /waiting work: orders answered in the store the notice from dates \(pull request 7\): its 1 related test file\(s\) passed/);
  assert.match(text(p), /report: its 1 related test file\(s\) failed[^\n]*; its waiting notice\(s\) wait on/);
  assert.match(text(p), /waiting work: 2 of 3 waiting notice\(s\) of modules with no open job answered in the store/);
  assert.equal(p.svc.s.notice_reasons['7:dates:orders'], undefined, 'the answered set is retired and leaves the index');
  assert.equal(worktrees(p), 1);
});

test('the sweep leaves a module with an open job, and an entry its job took meanwhile', () => {
  let runner = () => { throw new Error('not now'); };
  const p = product({ runner: (...a) => runner(...a) });
  assert.equal(notifyCmd(p.ctx, 7), 0);
  send(p.svc, 'job.opened', { pr: 40, module: 'report' });
  mergePR(p.root, p.gh, 8, 'work/readme', { 'README.md': 'more\n' });
  // orders' job is opened while its tests run: open takes its entry out of the waiting work
  runner = (root, scope, o) => {
    if (scope.modules[0].name === 'orders') recordStore(p.ctx).update('waiting-work', (had) => ({ ...had, work: had.work.filter((w) => w.module !== 'orders') }));
    return checked(root, scope, o);
  };
  p.out.length = 0;
  assert.equal(notifyCmd(p.ctx, 8), 0);
  // audit's tests cannot run, so its notice waits on; report's, its job open, is not swept
  assert.deepEqual(waiting(p).map((w) => w.module).sort(), ['audit', 'report']);
  assert.match(text(p), /orders: 1 answered notice\(s\) were no longer waiting \(its job took them meanwhile\)/);
  assert.match(text(p), /waiting work: 0 of 2 waiting notice\(s\) of modules with no open job answered in the store/);
  assert.doesNotMatch(text(p), /^report: /m, 'a module with an open job is not swept');
});

test('linkModules links each node_modules folder of the checkout where the worktree holds its folder, and none it holds itself', () => {
  const root = makeRepo({ '.gitignore': 'node_modules/\n', 'a/x.txt': 'x\n', 'b/y.txt': 'y\n' });
  for (const d of ['node_modules/p', 'a/node_modules/q', 'b/node_modules/s', 'gone/node_modules/r']) { mkdirSync(join(root, d), { recursive: true }); writeFileSync(join(root, d, 'index.js'), '1\n'); }
  const dir = makeRepo({ 'a/x.txt': 'x\n', 'b/y.txt': 'y\n' });
  mkdirSync(join(dir, 'b/node_modules'), { recursive: true });
  assert.deepEqual(linkModules(root, dir).sort(), ['a/node_modules', 'node_modules']);
});

test('notice orphans lists the sets nothing names, and with --clear the store retires them', () => {
  const p = product({ runner: () => { throw new Error('not now'); } });
  assert.equal(notifyCmd(p.ctx, 7), 0);
  // a hand write of the waiting work that tells the store nothing: audit's set is named by nothing; orders' is answered
  recordStore(p.ctx).update('waiting-work', (had) => ({ ...had, work: had.work.filter((w) => w.module === 'report') }));
  send(p.svc, 'notice.answered', { pr: 7, provider: 'dates', module: 'orders', commit: 'a'.repeat(40), files: [], passed: true, count: 0 });
  assert.ok(p.svc.s.notice_reasons['7:dates:orders'] === undefined, 'an answered set leaves the index');
  p.out.length = 0;
  assert.equal(noticeOrphans(p.ctx, {}), 0);
  assert.match(text(p), /notice orphans: 2 set\(s\) in the store's index; 1 named by nothing/);
  assert.match(text(p), /the reasons from dates to audit \(pull request 7\): \d+ reason\(s\)/);
  assert.deepEqual(posted(p.svc, 'notice.cleared'), [], 'only listed');
  assert.equal(noticeOrphans(p.ctx, { clear: true }), 0);
  assert.deepEqual(posted(p.svc, 'notice.cleared'), [{ module: 'audit', notices: [{ from: 'dates', merged: 7 }] }]);
  assert.equal(p.svc.s.notice_reasons['7:dates:audit'], undefined, 'retired, and gone from the index');
  assert.ok(p.svc.s.notice_reasons['7:dates:report'], 'a set a waiting entry names stays');
});

// A notice that reaches a ready job (the owner's decision of 12 Dec 2026, option B; process/research/ready-job-notices-12dec.md).

/**
 * `product()` with an open job of orders, pull request 20, on a branch made before pull request 7 merged (a function no test
 * reaches added), its test record a pass at its head. `ready`: marked ready on GitHub and in the store, whose build state for
 * orders is then ready-to-merge; else a draft still at work. `kind`: its job block's kind.
 */
function withJob({ ready = true, kind = 'ordinary', runner = checked } = {}) {
  const p = product({ runner });
  const before = git(['rev-parse', 'HEAD^1'], { cwd: p.root });
  git(['checkout', '-q', '-b', 'job/orders.2', before], { cwd: p.root });
  const head = commit(p.root, { 'src/orders/extra.mjs': '/** @returns {number} */\nexport function extra() { return 3; }\n' }, 'the job');
  git(['push', '-q', 'origin', 'job/orders.2'], { cwd: p.root });
  git(['checkout', '-q', 'main'], { cwd: p.root });
  p.gh.s.prs.push({ number: 20, state: 'open', draft: !ready, head: { ref: 'job/orders.2', sha: head }, base: { ref: 'tranche' } });
  p.gh.addComment('o/product', 20, block(JOB_MARK, { module: 'orders', work: ['its work'], kind }, 'words'));
  p.gh.addComment('o/product', 20, block(TEST_MARK, { commit: head, notice_seq: 0, scope: 'whole module', modules: ['orders'], files: [], passed: 1, failed: 0, result: 'pass', fails_total: 0, written: '2026-11-20T09:00Z' }, ''));
  send(p.svc, 'job.opened', { pr: 20, module: 'orders' });
  send(p.svc, 'job.head', { pr: 20, head });
  send(p.svc, 'job.tests', { pr: 20, passed: true, commit: head });
  if (ready) send(p.svc, 'job.ready', { pr: 20 });
  return { ...p, head };
}
const stateOf = (p, m) => p.svc.call(null, '/p/proddy/build-states?open_job=on')[m];
const jobRow = (p) => p.svc.call(null, '/p/proddy/job-notices?pr=20');
const carried = (p) => posted(p.svc, 'notice.carried');

test('a notice that reaches a ready job: its related tests pass on its head merged with the tip, and it is answered in the store, the job not told', () => {
  const p = withJob();
  assert.equal(stateOf(p, 'orders').build_state, 'ready-to-merge');
  assert.equal(notifyCmd(p.ctx, 7), 0);
  // answered at the job's head, a commit GitHub holds; the related test alone ran, in a worktree of the merged commit
  assert.deepEqual(posted(p.svc, 'notice.answered'), [{ pr: 7, provider: 'dates', module: 'orders', commit: p.head, files: ['test/orders/index.test.mjs'], passed: true, count: 1 }]);
  assert.match(text(p), new RegExp(`orders \\(pull request 20, ready\\): the notice from dates \\(pull request 7\\) answered in the store by its 1 related test file\\(s\\), which passed on its head ${p.head.slice(0, 10)} merged with ${tranche(p).slice(0, 10)}; the job is not told and stays ready`));
  // not carried: no notice.carried, no set, no notice.arrived and no waiting entry for orders
  assert.deepEqual(carried(p), []);
  assert.ok(!posted(p.svc, 'notice.reasons').some((b) => b.module === 'orders'));
  assert.deepEqual(posted(p.svc, 'notice.arrived').map((b) => b.module).sort(), ['audit', 'report']);
  assert.deepEqual(waiting(p).map((w) => w.module).sort(), ['audit', 'report']);
  // the job's count and the store's notice time did not move: it stays ready, and merge's check does not trip
  assert.deepEqual([jobRow(p).notice_seq, jobRow(p).notices], [0, []]);
  assert.equal(p.svc.s.jobs['20'].notice_at, null);
  assert.equal(stateOf(p, 'orders').build_state, 'ready-to-merge');
  const { jobBlock, jobRecord, record } = recordsOf(p.ctx, 20);
  assert.equal(noticeAfterTests(record.data, jobBlock, jobRecord), false);
  assert.equal(recordStands(record.data, p.head, jobBlock, { jobRecord }).ok, true);
  assert.equal(worktrees(p), 1, 'the worktree of the merged commit is removed');
  // a run again: answered already, nothing run, nothing more sent for orders
  p.out.length = 0;
  assert.equal(notifyCmd(p.ctx, 7), 0);
  assert.match(text(p), /orders answered the notice from dates \(pull request 7\) already, in the store/);
  assert.equal(posted(p.svc, 'notice.answered').length, 1);
  assert.deepEqual(carried(p), []);
  assert.deepEqual(posted(p.svc, 'notice.arrived').map((b) => b.module).filter((m) => m === 'orders'), []);
  assert.equal(jobRow(p).notice_seq, 0);
});

test('a ready job whose related tests fail on the merged code, or whose head does not merge with the tip, is told as before', () => {
  const failing = (root, scope, o) => (scope.modules[0].name === 'orders' ? [{ name: 'orders', ok: false, check: { code: 0 }, failed: 1, code: 1 }] : checked(root, scope, o));
  const p = withJob({ runner: failing });
  assert.equal(notifyCmd(p.ctx, 7), 0);
  assert.deepEqual(posted(p.svc, 'notice.answered'), []);
  assert.match(text(p), /orders \(pull request 20, ready\): its 1 related test file\(s\) failed on its head [0-9a-f]{10} merged with [0-9a-f]{10}: 1 failed \(exit 1\); the job is told of the notice from dates \(pull request 7\)/);
  assert.deepEqual(carried(p), [{ job: 20, module: 'orders', notices: [{ from: 'dates', merged: 7 }], seq: 1 }]);
  assert.match(text(p), /message the job of orders \(pull request 20\): a notice from dates reached it; its reasons are in the store \(notice 1\)/);
  assert.deepEqual(posted(p.svc, 'notice.arrived').map((b) => b.module).sort(), ['audit', 'orders', 'report']);
  assert.equal(jobRow(p).notice_seq, 1);
  assert.ok(p.svc.s.jobs['20'].notice_at);
  const { jobBlock, jobRecord, record } = recordsOf(p.ctx, 20);
  assert.equal(noticeAfterTests(record.data, jobBlock, jobRecord), true, 'its pass no longer stands');
  assert.equal(worktrees(p), 1);
  // a check that did not exit 0 is said as what it did, with the last line it said: not always a disagreement
  const stopped = (root, scope, o) => (scope.modules[0].name === 'orders' ? [{ name: 'orders', ok: false, check: { code: 2, out: 'reading\nrefused: no such module: orders\n' }, failed: 0, code: 0 }] : checked(root, scope, o));
  const c = withJob({ runner: stopped });
  assert.equal(notifyCmd(c.ctx, 7), 0);
  assert.match(text(c), /orders \(pull request 20, ready\): its 1 related test file\(s\) failed on its head [0-9a-f]{10} merged with [0-9a-f]{10}: its check exited 2: refused: no such module: orders; the job is told/);
  assert.equal(checkSaid({ code: 1, out: 'Check of orders: 1 disagreement(s)\n  src/a.mjs:3 kind: text\n\n' }), 'its check exited 1: src/a.mjs:3 kind: text');
  assert.equal(checkSaid({ code: null, out: '' }), 'its check did not exit, saying nothing');
  assert.equal(checkSaid({ code: 134 }), 'its check exited 134, saying nothing');
  assert.equal(checkSaid({ code: 1, out: 'x'.repeat(5000) }), `its check exited 1: ${'x'.repeat(CHECK_SAID)} …`);
  // a head that conflicts with the tip: nothing runs, and the job is told
  const q = withJob({ runner: () => { throw new Error('never run'); } });
  git(['checkout', '-q', 'job/orders.2'], { cwd: q.root });
  const head = commit(q.root, { 'src/dates/index.mjs': DATES('1 to 29') }, 'a clash');
  git(['push', '-q', 'origin', 'job/orders.2'], { cwd: q.root });
  git(['checkout', '-q', 'main'], { cwd: q.root });
  Object.assign(q.gh.getPR('o/product', 20).head, { sha: head });
  q.gh.s.comments.find((c) => c.on === 20 && c.body.includes(TEST_MARK)).body = block(TEST_MARK, { commit: head, notice_seq: 0, scope: 'whole module', modules: ['orders'], files: [], passed: 1, failed: 0, result: 'pass', fails_total: 0, written: '2026-11-20T09:30Z' }, '');
  send(q.svc, 'job.head', { pr: 20, head });
  send(q.svc, 'job.tests', { pr: 20, passed: true, commit: head });
  assert.equal(stateOf(q, 'orders').build_state, 'ready-to-merge');
  assert.equal(notifyCmd(q.ctx, 7), 0);
  assert.match(text(q), /orders \(pull request 20, ready\): its head [0-9a-f]{10} does not merge cleanly into tranche at [0-9a-f]{10}; the job is told/);
  assert.deepEqual(carried(q).map((b) => [b.job, b.seq]), [[20, 1]]);
  assert.equal(worktrees(q), 1);
});

test('an open job that is not ready, a told job, and a job whose head moved while its tests ran are told as before', () => {
  // still at work: a draft, the store's state in-progress; GitHub is not read for it before the carry, and no test runs for it
  const ran = [];
  const watching = (root, scope, o) => { ran.push(scope.modules[0].name); return checked(root, scope, o); };
  const p = withJob({ ready: false, runner: watching });
  assert.equal(stateOf(p, 'orders').build_state, 'in-progress');
  assert.equal(notifyCmd(p.ctx, 7), 0);
  assert.deepEqual(posted(p.svc, 'notice.answered'), []);
  assert.deepEqual(carried(p), [{ job: 20, module: 'orders', notices: [{ from: 'dates', merged: 7 }], seq: 1 }]);
  assert.ok(!ran.includes('orders'));
  assert.doesNotMatch(text(p), /\(pull request 20, ready\)/);
  // ready in the store, a draft on GitHub: told
  const d = withJob({ runner: watching });
  d.gh.getPR('o/product', 20).draft = true;
  assert.equal(notifyCmd(d.ctx, 7), 0);
  assert.deepEqual(carried(d).map((b) => b.seq), [1]);
  // ready, but its record is for another commit than its head: told
  const r = withJob({ runner: watching });
  r.gh.getPR('o/product', 20).head.sha = git(['rev-parse', 'HEAD'], { cwd: r.root });
  assert.equal(notifyCmd(r.ctx, 7), 0);
  assert.deepEqual(carried(r).map((b) => b.seq), [1]);
  // a told job, ready: its own related tests answer its notices, so it is told
  const t = withJob({ kind: 'told', runner: watching });
  assert.equal(notifyCmd(t.ctx, 7), 0);
  assert.deepEqual(posted(t.svc, 'notice.answered'), []);
  assert.deepEqual(carried(t).map((b) => b.seq), [1]);
  assert.ok(!ran.includes('orders'), 'no related test of orders ran for any of them');
  // a job that took a new head while its related tests ran: the pass is not recorded, and it is told
  let m;
  m = withJob({ runner: (root, scope, o) => { if (scope.modules[0].name === 'orders') m.gh.getPR('o/product', 20).head.sha = 'c'.repeat(40); return checked(root, scope, o); } });
  assert.equal(notifyCmd(m.ctx, 7), 0);
  assert.deepEqual(posted(m.svc, 'notice.answered'), []);
  assert.match(text(m), /orders \(pull request 20\): its job did not stay ready at [0-9a-f]{10} while its related tests ran; the job is told/);
  assert.deepEqual(carried(m).map((b) => b.seq), [1]);
});

test('the time for answering spent: a ready job is told as before', () => {
  const p = withJob();
  p.ctx.answerBudgetMs = 0;
  assert.equal(notifyCmd(p.ctx, 7), 0);
  assert.deepEqual(posted(p.svc, 'notice.answered'), []);
  assert.deepEqual(carried(p).map((b) => [b.job, b.seq]), [[20, 1]]);
  assert.match(text(p), /orders \(pull request 20, ready\): the time for answering ran out; the job is told/);
});
