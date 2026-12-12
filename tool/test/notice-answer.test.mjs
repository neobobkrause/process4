// A notice answered in the store (noticeanswer.mjs; process/research/notice-answer-design-12dec.md §1; a ready job's, last),
// in two steps (the owner's decision of 12 Dec 2026, option B; process/research/notify-run-cost-12dec.md). Where the store
// counts an open job's notices (caps.notice_answered), `notify <pr>` runs no test for a told module with no open job: its set
// is sent and its waiting-work entry marked untried, with no notice.arrived, so no job is handed out for it and its round is
// not done. `notify --sweep` then tries each such module once, as a told job's p4 test would pick its related tests, on the
// tranche's newest commit, in a worktree with the checkout's node_modules folders linked in: a pass is `notice.answered` and
// the entries taken out; a failure, or tests that cannot run, is the notice.arrived and the entries marked failed, never
// tried again; the time running out leaves the rest untried.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { block } from '../lib/github.mjs';
import { notifyCmd, notifySweepCmd } from '../lib/notify.mjs';
import { CHECK_SAID, answerBudget, checkSaid, linkModules, sweepLockFile } from '../lib/noticeanswer.mjs';
import { noticeOrphans } from '../lib/noticemigrate.mjs';
import { recordStore } from '../lib/recordstore.mjs';
import { JOB_MARK } from '../lib/round.mjs';
import { TEST_MARK, noticeAfterTests, recordStands } from '../lib/testrecord.mjs';
import { recordsOf } from '../lib/testrun.mjs';
import { runModules } from '../lib/scope.mjs';
import { finishedCmd, nextJob, open, roundDoneCmd, roundOpenCmd } from '../lib/commands.mjs';
import { Fail, git, sleep } from '../lib/util.mjs';
import { buildPlan, buildStates } from '../../service/src/views.mjs';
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
function product({ answered = true, runner = checked, repo = files } = {}) {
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
  svc.o.answered = answered;
  send(svc, 'module.declared', { modules: MODULES.map((name, i) => ({ name, order: i + 1, uses: i ? ['dates'] : [], converted: true })) });
  // the store's build states and plan, as next-job and round-done read them, and its /next (no charter recorded)
  const call = (cfg, path, o = {}) => {
    if (/\/build-states\?/.test(path) && !svc.o.answered) { const e = new Error('the state service answered 404: no such view'); e.status = 404; throw e; }
    if (/\/build-states$/.test(path)) return buildStates(svc.s);
    if (/\/build-plan$/.test(path)) return buildPlan(svc.s);
    if (/\/next(\?|$)/.test(path)) return { charter: { kind: 'ordinary', fed: false } };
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
const stateOf = (p, m) => p.svc.call(null, '/p/proddy/build-states?open_job=on')[m];
const carried = (p) => posted(p.svc, 'notice.carried');

const untriedOf = (p) => waiting(p).filter((w) => w.untried === true).map((w) => w.module).sort();
const failedOf = (p) => waiting(p).filter((w) => w.failed).map((w) => w.module).sort();
/** Runs a command of the round (next-job, round-done, finished), and gives what it printed. */
const said = (p, cmd, ...a) => { p.out.length = 0; assert.equal(cmd(p.ctx, ...a), 0); const t = text(p); p.out.length = 0; return t; };
/** A round record, so next-job and round-done have a round to read. */
// (each module settled in the store, as one with no work is: a notice that arrives takes it back into the plan)
const withRound = (p) => { send(p.svc, 'job.opened', { pr: 7, module: 'dates' }); send(p.svc, 'job.merged', { pr: 7 }); for (const m of MODULES) p.svc.s.modules[m].build_state = 'settled'; recordStore(p.ctx).update('round', () => ({ tranche: 't1', round: 1, modules: [] })); recordStore(p.ctx).update('standing-notes', () => ({ notes: [] })); return p; };

test('notify <pr> runs no test for a told module with no open job: it waits untried, no job is handed out for it, and its round is not done', () => {
  const ran = [];
  const p = withRound(product({ runner: (root, scope, o) => { ran.push(scope.modules[0].name); return checked(root, scope, o); } }));
  assert.equal(notifyCmd(p.ctx, 7), 0);
  // no test ran, and no worktree was made
  assert.deepEqual(ran, []);
  assert.doesNotMatch(text(p), /related tests of told modules/);
  assert.equal(worktrees(p), 1);
  // each told module's set is in the store, and its waiting-work entry names it, marked untried
  assert.deepEqual([...new Set(posted(p.svc, 'notice.reasons').map((b) => b.module))].sort(), ['audit', 'orders', 'report']);
  assert.deepEqual(waiting(p).map((w) => [w.module, w.from, w.merged, w.store, w.untried]).sort(), [['audit', 'dates', 7, true, true], ['orders', 'dates', 7, true, true], ['report', 'dates', 7, true, true]]);
  // nothing that gives a module work: no notice.arrived, no answer; the merge's fan-out is closed
  assert.deepEqual(posted(p.svc, 'notice.arrived'), []);
  assert.deepEqual(posted(p.svc, 'notice.answered'), []);
  assert.equal(posted(p.svc, 'notify.done').length, 1);
  for (const m of ['orders', 'report', 'audit']) assert.equal(stateOf(p, m).build_state, 'settled');
  // what ARCH does next is the run's last line
  assert.match(text(p), /waiting work: orders \(notice from dates\), report \(notice from dates\), audit \(notice from dates\); each waits to be tried/);
  assert.equal(p.out.at(-1), '3 told module(s) wait to be tried: run p4 notify --sweep (in the background, unless one is running)');
  // next-job hands out no told job for them
  const next = said(p, nextJob);
  assert.match(next, /none ready/);
  assert.doesNotMatch(next, /^module: /m);
  // round-done is not done, and says why and what to run; finished says the same of one of them
  const done = said(p, roundDoneCmd);
  assert.match(done, /^not done/);
  for (const m of ['orders', 'report', 'audit']) assert.match(done, new RegExp(`  ${m}: 1 notice\\(s\\) wait to be tried: run p4 notify --sweep`));
  assert.match(said(p, finishedCmd, 'orders'), /^not finished: .*1 notice\(s\) wait to be tried: run p4 notify --sweep/);
  // the next round too: an entry that outlives `round open` keeps its round not done
  assert.match(said(p, roundOpenCmd, {}), /opened t1 round 2/);
  const next2 = said(p, roundDoneCmd);
  assert.match(next2, /^not done/);
  assert.match(next2, /  orders: 1 notice\(s\) wait to be tried: run p4 notify --sweep/);
  // a later run that tells nobody (a merge that changes no module's files) still ends on the line, counted from the record
  mergePR(p.root, p.gh, 8, 'work/readme', { 'README.md': 'more\n' });
  p.out.length = 0;
  assert.equal(notifyCmd(p.ctx, 8), 0);
  assert.match(text(p), /The merge changed no module's files/);
  assert.equal(p.out.at(-1), '3 told module(s) wait to be tried: run p4 notify --sweep (in the background, unless one is running)');
  // (a module with an open job is not counted: its notice is tried once the job ends)
  send(p.svc, 'job.opened', { pr: 41, module: 'audit' });
  assert.equal(notifyCmd(p.ctx, 8), 0);
  assert.equal(p.out.at(-1), '2 told module(s) wait to be tried: run p4 notify --sweep (in the background, unless one is running)');
  send(p.svc, 'job.closed', { pr: 41 });
  // a run again writes the same entries, and tells the store nothing more
  assert.equal(notifyCmd(p.ctx, 7), 0);
  assert.deepEqual(untriedOf(p), ['audit', 'orders', 'report']);
  assert.equal(waiting(p).length, 3);
  assert.deepEqual(posted(p.svc, 'notice.arrived'), []);
});

test('notify --sweep answers a passing module, takes its entry out, and a second pass does nothing; a failing one has work and is not tried again', () => {
  const ran = [];
  const p = withRound(product({ runner: (root, scope, o) => { ran.push(scope.modules[0].name); return checked(root, scope, o); } }));
  assert.equal(notifyCmd(p.ctx, 7), 0);
  p.out.length = 0;
  assert.equal(notifySweepCmd(p.ctx), 0);
  const T = tranche(p);
  // orders: answered, its related test alone run (the other is not related), the node_modules folders linked in
  assert.deepEqual(posted(p.svc, 'notice.answered'), [{ pr: 7, provider: 'dates', module: 'orders', commit: T, files: ['test/orders/index.test.mjs'], passed: true, count: 1 }]);
  assert.match(text(p), /2 node_modules folder\(s\) linked in/);
  assert.match(text(p), /waiting work: orders answered in the store the notice from dates \(pull request 7\): its 1 related test file\(s\) passed on [0-9a-f]{10}; no job/);
  assert.deepEqual(p.svc.s.notice_answered['7:dates:orders'].commit, T);
  assert.equal(p.svc.s.notice_reasons['7:dates:orders'], undefined, 'the answered set is retired and leaves the index');
  assert.equal(stateOf(p, 'orders').build_state, 'settled');
  // report's test fails and audit's cannot run (a missing dependency): each is told the store, marked failed at T, and has work
  assert.deepEqual(posted(p.svc, 'notice.arrived').map((b) => [b.module, b.provider, b.pr]).sort(), [['audit', 'dates', 7], ['report', 'dates', 7]]);
  assert.ok(posted(p.svc, 'notice.arrived').every((b) => b.items.length), 'with the items of its reasons, as notify sent them before');
  assert.deepEqual(waiting(p).map((w) => [w.module, w.untried, w.failed]).sort(), [['audit', undefined, T.slice(0, 10)], ['report', undefined, T.slice(0, 10)]]);
  assert.match(text(p), /report: its 1 related test file\(s\) failed on [0-9a-f]{10}: [^\n]*; the notice from dates \(pull request 7\) failed: its told job answers them \(next-job hands it out\), and no later pass tries them/);
  for (const m of ['report', 'audit']) assert.equal(stateOf(p, m).build_state, 'needs-work');
  assert.match(text(p), /notify --sweep: 3 module\(s\) tried: 1 answered in the store, 2 failed \(each has work now: next-job hands out its told job\)/);
  assert.equal(p.out.at(-1), 'no told module with no open job waits to be tried');
  assert.equal(worktrees(p), 1);
  assert.ok(!existsSync(sweepLockFile(p.ctx)), 'the lock is released');
  // the store's record of who was told: orders answered, report and audit told
  const told = p.svc.s.history.merges['7'].told;
  assert.deepEqual(Object.keys(told).sort(), ['audit', 'orders', 'report']);
  assert.equal(told.orders.answered.by, 'notice-answered');
  // a second pass runs nothing: the failed ones are not tried again, and nothing else waits
  const before = ran.length;
  assert.deepEqual(ran.sort(), ['audit', 'orders', 'report']);
  p.out.length = 0;
  assert.equal(notifySweepCmd(p.ctx), 0);
  assert.equal(ran.length, before);
  assert.match(text(p), /notify --sweep: 0 module\(s\) tried: 0 answered in the store, 0 failed/);
  assert.equal(posted(p.svc, 'notice.answered').length, 1);
  assert.equal(posted(p.svc, 'notice.arrived').length, 2);
  // next-job hands out the told job of the earlier failed module; round-done names the work, with no notice untried
  const next = said(p, nextJob);
  assert.match(next, /^module: report$/m);
  assert.match(next, /^work: notice from dates \(pull request 7\)$/m);
  assert.match(next, /^kind: told$/m);
  assert.doesNotMatch(said(p, roundDoneCmd), /wait to be tried/);
  // notify 7 run again leaves a failed entry failed (the same set), and orders answered
  assert.equal(notifyCmd(p.ctx, 7), 0);
  assert.match(text(p), /orders answered the notice from dates \(pull request 7\) already, in the store/);
  assert.deepEqual([untriedOf(p), failedOf(p)], [[], ['audit', 'report']]);
});

test('notify --sweep runs a module\'s related tests once for its waiting notices from several merges; a later notice of a failed module joins it untested', () => {
  const ran = [];
  const p = withRound(product({ runner: (root, scope, o) => { ran.push([scope.modules[0].name, scope.modules[0].files.length]); return checked(root, scope, o); } }));
  assert.equal(notifyCmd(p.ctx, 7), 0);
  // a second merge changes the bound again: the same three modules are told, and wait untried twice
  mergePR(p.root, p.gh, 8, 'job/dates.8', { 'src/dates/index.mjs': DATES('1 to 29') });
  assert.equal(notifyCmd(p.ctx, 8), 0);
  assert.deepEqual(waiting(p).map((w) => [w.module, w.merged, w.untried]).sort(), [['audit', 7, true], ['audit', 8, true], ['orders', 7, true], ['orders', 8, true], ['report', 7, true], ['report', 8, true]]);
  assert.equal(p.out.at(-1), '3 told module(s) wait to be tried: run p4 notify --sweep (in the background, unless one is running)');
  p.out.length = 0;
  assert.equal(notifySweepCmd(p.ctx), 0);
  // one run for each module, for both its notices; orders' pass answers both, on the tip
  assert.deepEqual(ran.map((r) => r[0]).sort(), ['audit', 'orders', 'report']);
  const T = tranche(p);
  assert.deepEqual(posted(p.svc, 'notice.answered').map((b) => [b.pr, b.module, b.commit]).sort(), [[7, 'orders', T], [8, 'orders', T]]);
  assert.match(text(p), /waiting work: orders answered in the store the notice from dates \(pull request 7\), notice from dates \(pull request 8\): its 1 related test file\(s\) passed/);
  assert.deepEqual(waiting(p).map((w) => [w.module, w.merged, !!w.failed]).sort(), [['audit', 7, true], ['audit', 8, true], ['report', 7, true], ['report', 8, true]]);
  assert.match(text(p), /notify --sweep: 3 module\(s\) tried: 1 answered in the store, 2 failed/);
  // a third merge tells them again: orders is tried and passes; report and audit, whose failure stands, are not run again:
  // their new notice joins the failed ones, and the store is told it arrived
  mergePR(p.root, p.gh, 9, 'job/dates.9', { 'src/dates/index.mjs': DATES('1 to 28') });
  assert.equal(notifyCmd(p.ctx, 9), 0);
  assert.deepEqual(untriedOf(p), ['audit', 'orders', 'report']);
  ran.length = 0;
  p.out.length = 0;
  assert.equal(notifySweepCmd(p.ctx), 0);
  assert.deepEqual(ran.map((r) => r[0]), ['orders']);
  assert.match(text(p), /report: an earlier notice of its failed and stands, so no test is run; the notice from dates \(pull request 9\) failed: its told job answers them/);
  assert.deepEqual([untriedOf(p), failedOf(p)], [[], ['audit', 'audit', 'audit', 'report', 'report', 'report']]);
  assert.deepEqual(posted(p.svc, 'notice.arrived').filter((b) => b.pr === 9).map((b) => b.module).sort(), ['audit', 'report']);
  assert.match(text(p), /notify --sweep: 3 module\(s\) tried: 1 answered in the store, 2 failed/);
});

// The owner's decision B, 12 Dec 2026: which modules are converted is the store's word (its build states), not a mark in
// the module's uses set.
test('the store holds a module converted and its uses carry no cleared mark: its place naming no module tells no one; held needs-conversion, it is left untold as before', () => {
  const loose = { ...files, 'process/modules/audit.uses.json': { module: 'audit', providers: [], uses: [], outside: [{ rule: 'R1', file: 'src/audit/index.mjs', side: 'code', line: 1, mayRefer: ['^'] }], orderFaults: [], copies: [] } };
  const p = product({ repo: loose });
  assert.equal(notifyCmd(p.ctx, 7), 0);
  assert.deepEqual(waiting(p).map((w) => w.module).sort(), ['orders', 'report']);
  assert.match(text(p), /2 module\(s\) told\. 1 converted module\(s\) not told: only place\(s\) naming no module reach it\./);
  assert.doesNotMatch(text(p), /left untold/);
  const q = product({ repo: loose });
  q.svc.s.modules.audit.build_state = 'needs-conversion';
  assert.equal(notifyCmd(q.ctx, 7), 0);
  assert.deepEqual(waiting(q).map((w) => w.module).sort(), ['orders', 'report']);
  assert.match(text(q), /1 module\(s\) left untold, as their conversion has not merged: audit/);
  assert.doesNotMatch(text(q), /converted module\(s\) not told/);
});

test('a store that does not count an open job\'s notices: notify does exactly as before, and answers nothing', () => {
  const p = product({ answered: false });
  assert.equal(notifyCmd(p.ctx, 7), 0);
  assert.deepEqual(posted(p.svc, 'notice.answered'), []);
  assert.deepEqual(waiting(p).map((w) => w.module).sort(), ['audit', 'orders', 'report']);
  assert.deepEqual(posted(p.svc, 'notice.arrived').map((b) => b.module).sort(), ['audit', 'orders', 'report']);
  assert.doesNotMatch(text(p), /answered in the store|related tests of told modules/);
});

test('tests that cannot run: a run that throws fails the module; a tranche that cannot be set out stops the pass and marks nothing', () => {
  const p = product({ runner: () => { throw new Error('no test program'); } });
  assert.equal(notifyCmd(p.ctx, 7), 0);
  assert.equal(notifySweepCmd(p.ctx), 0);
  assert.deepEqual(posted(p.svc, 'notice.answered'), []);
  assert.deepEqual(failedOf(p), ['audit', 'orders', 'report']);
  assert.deepEqual(posted(p.svc, 'notice.arrived').map((b) => b.module).sort(), ['audit', 'orders', 'report']);
  assert.match(text(p), /orders: its related tests could not run \(no test program\); the notice from dates \(pull request 7\) failed: its told job answers them/);
  assert.match(text(p), /notify --sweep: 3 module\(s\) tried: 0 answered in the store, 3 failed/);
  assert.equal(worktrees(p), 1);
  const q = product();
  assert.equal(notifyCmd(q.ctx, 7), 0);
  git(['push', '-q', 'origin', ':refs/heads/tranche'], { cwd: q.root });
  q.out.length = 0;
  assert.equal(notifySweepCmd(q.ctx), 0);
  assert.deepEqual(posted(q.svc, 'notice.answered'), []);
  assert.deepEqual(posted(q.svc, 'notice.arrived'), []);
  assert.deepEqual([untriedOf(q), failedOf(q)], [['audit', 'orders', 'report'], []]);
  assert.match(text(q), /the pass stopped: the tranche's newest commit could not be set out \([^)]*\); the waiting notices wait on as they are/);
  assert.equal(q.out.at(-1), '3 told module(s) still wait to be tried: run p4 notify --sweep again');
  assert.equal(worktrees(q), 1);
});

test('the time for the pass: once it has run out, the modules left wait untried, and the pass says so', () => {
  const pass = (root, scope) => { sleep(40); return scope.modules.map((m) => ({ name: m.name, ok: true, passed: 1, check: { code: 0 } })); };
  const p = product({ runner: pass });
  assert.equal(notifyCmd(p.ctx, 7), 0);
  p.ctx.answerBudgetMs = 20;
  p.out.length = 0;
  assert.equal(notifySweepCmd(p.ctx), 0);
  // the first module began within the time and passed; the two after it wait untried, and nothing is told of them
  assert.equal(posted(p.svc, 'notice.answered').length, 1);
  assert.deepEqual([untriedOf(p), failedOf(p)], [['audit', 'report'], []]);
  assert.deepEqual(posted(p.svc, 'notice.arrived'), []);
  assert.match(text(p), /notify --sweep: 1 module\(s\) tried: 1 answered in the store, 0 failed/);
  assert.match(text(p), /the time for the pass ran out \(0 minute\(s\), P4_ANSWER_BUDGET_MS\)/);
  assert.equal(p.out.at(-1), '2 told module(s) still wait to be tried: run p4 notify --sweep again');
  // a pass with more time tries them
  p.ctx.answerBudgetMs = 60000;
  assert.equal(notifySweepCmd(p.ctx), 0);
  assert.equal(posted(p.svc, 'notice.answered').length, 3);
  assert.deepEqual(waiting(p), []);
  // no time at all: nothing is tried
  const q = product({ runner: pass });
  assert.equal(notifyCmd(q.ctx, 7), 0);
  q.ctx.answerBudgetMs = 0;
  assert.equal(notifySweepCmd(q.ctx), 0);
  assert.deepEqual(posted(q.svc, 'notice.answered'), []);
  assert.deepEqual(untriedOf(q), ['audit', 'orders', 'report']);
  // a run the time stopped: the pass's first had its whole time, so it fails (a told job); a later one waits for the next pass
  const slow = (root, scope) => { sleep(40); return scope.modules.map((m) => ({ name: m.name, ok: m.name === 'orders', passed: 1, failed: 1, code: 1, check: { code: 0 } })); };
  const r = product({ runner: slow });
  assert.equal(notifyCmd(r.ctx, 7), 0);
  r.ctx.answerBudgetMs = 60;
  r.out.length = 0;
  assert.equal(notifySweepCmd(r.ctx), 0);
  assert.equal(posted(r.svc, 'notice.answered').length, 1, 'orders, the first, passed');
  assert.deepEqual([untriedOf(r), failedOf(r)], [['audit', 'report'], []], 'report was stopped by the time, not the first run: it waits');
  const f = product({ runner: slow });
  recordStore(f.ctx).update('waiting-work', () => ({ work: [] }));
  assert.equal(notifyCmd(f.ctx, 7), 0);
  recordStore(f.ctx).update('waiting-work', (had) => ({ ...had, work: had.work.filter((w) => w.module !== 'orders') }));
  f.ctx.answerBudgetMs = 20;
  f.out.length = 0;
  assert.equal(notifySweepCmd(f.ctx), 0);
  assert.match(text(f), /report: its tests did not end within the pass's whole time; the notice from dates \(pull request 7\) failed/);
  assert.deepEqual([untriedOf(f), failedOf(f)], [['audit'], ['report']]);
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

test('a waiting notice whose reasons the store does not give is tried by the module\'s whole tests, once for all its notices; a pass answers them', () => {
  // every run passes here; what ran is kept
  const ran = [];
  const passing = (root, scope) => scope.modules.map((m) => { ran.push([m.name, m.files.slice().sort()]); return { name: m.name, ok: true, passed: m.files.length, check: { code: 0 } }; });
  const WHOLE = ['test/orders/index.test.mjs', 'test/orders/other.test.mjs'];
  // (a) the entry names another set than the store holds: orders' whole tests run, pass, and answer it; no told job
  const p = withRound(product({ runner: passing }));
  assert.equal(notifyCmd(p.ctx, 7), 0);
  recordStore(p.ctx).update('waiting-work', (had) => ({ ...had, work: had.work.map((w) => (w.module === 'orders' ? { ...w, digest: 'e'.repeat(64) } : w)) }));
  p.out.length = 0;
  assert.equal(notifySweepCmd(p.ctx), 0);
  assert.deepEqual(ran.find((r) => r[0] === 'orders'), ['orders', WHOLE]);
  // (d) report and audit, their reasons read: their related tests alone, as before
  assert.deepEqual(ran.filter((r) => r[0] !== 'orders').map((r) => r[1].length), [1, 1]);
  assert.match(text(p), /waiting work: orders answered in the store the notice from dates \(pull request 7\): its whole tests, 2 file\(s\), passed on [0-9a-f]{10}: the reasons of the notice from dates \(pull request 7\) could not be read from the store \(the store holds another set than the entry names\); no job/);
  assert.match(text(p), /waiting work: report answered in the store the notice from dates \(pull request 7\): its 1 related test file\(s\) passed/);
  assert.deepEqual(posted(p.svc, 'notice.answered').find((b) => b.module === 'orders').files.slice().sort(), WHOLE);
  assert.deepEqual(waiting(p), []);
  assert.deepEqual(posted(p.svc, 'notice.arrived'), []);
  assert.equal(stateOf(p, 'orders').build_state, 'settled');
  assert.match(text(p), /notify --sweep: 3 module\(s\) tried: 3 answered in the store, 0 failed/);
  assert.match(said(p, nextJob), /none ready/);
  // (c) one notice read and one the store holds no set of (an old one): one whole run answers both
  const m = product({ runner: passing });
  assert.equal(notifyCmd(m.ctx, 7), 0);
  send(m.svc, 'job.opened', { pr: 5, module: 'dates' });
  send(m.svc, 'job.merged', { pr: 5 });
  recordStore(m.ctx).update('waiting-work', (had) => ({ ...had, work: [...had.work.filter((w) => w.module === 'orders'), { module: 'orders', kind: 'notice', from: 'dates', merged: 5, store: true, reasons: 2, digest: 'f'.repeat(64) }] }));
  ran.length = 0;
  m.out.length = 0;
  assert.equal(notifySweepCmd(m.ctx), 0);
  assert.deepEqual(ran, [['orders', WHOLE]], 'one run, the whole module');
  assert.deepEqual(posted(m.svc, 'notice.answered').map((b) => [b.pr, b.module, b.files.length]).sort(), [[5, 'orders', 2], [7, 'orders', 2]]);
  assert.match(text(m), /orders answered in the store the notice from dates \(pull request 7\), notice from dates \(pull request 5\): its whole tests, 2 file\(s\), passed on [0-9a-f]{10}: the reasons of the notice from dates \(pull request 5\) could not be read from the store \(the store holds none\); no job/);
  assert.deepEqual(waiting(m), []);
  assert.deepEqual(posted(m.svc, 'notice.arrived'), []);
  // (b) the whole tests fail (orders' other test file throws): failed as any failure, the store told, a told job to come
  const f = withRound(product());
  assert.equal(notifyCmd(f.ctx, 7), 0);
  recordStore(f.ctx).update('waiting-work', (had) => ({ ...had, work: had.work.filter((w) => w.module === 'orders').map((w) => ({ ...w, digest: 'e'.repeat(64) })) }));
  f.out.length = 0;
  assert.equal(notifySweepCmd(f.ctx), 0);
  assert.match(text(f), /orders: its 2 related test file\(s\) failed on [0-9a-f]{10}: 1 failed \(exit 1\) \(its whole tests ran: the reasons of the notice from dates \(pull request 7\) could not be read from the store \(the store holds another set than the entry names\)\); the notice from dates \(pull request 7\) failed: its told job answers them/);
  assert.deepEqual(posted(f.svc, 'notice.answered'), []);
  assert.deepEqual(posted(f.svc, 'notice.arrived').map((b) => b.module), ['orders']);
  assert.deepEqual([untriedOf(f), failedOf(f)], [[], ['orders']]);
  assert.match(said(f, nextJob), /^module: orders$/m);
});

test('the pass also tries, once, the waiting notices from before this form; one the store holds answered is taken out with nothing run', () => {
  const p = product();
  assert.equal(notifyCmd(p.ctx, 7), 0);
  // as an earlier tool left them: not marked, their modules told (notice.arrived) and so with work already
  recordStore(p.ctx).update('waiting-work', (had) => ({ ...had, work: had.work.map(({ untried, ...w }) => w) }));
  for (const m of ['orders', 'report', 'audit']) send(p.svc, 'notice.arrived', { module: m, provider: 'dates', pr: 7, items: ['parseDay'], places: [] });
  send(p.svc, 'notice.answered', { pr: 7, provider: 'dates', module: 'audit', commit: 'a'.repeat(40), files: [], passed: true, count: 0 });
  const arrived = posted(p.svc, 'notice.arrived').length;
  p.out.length = 0;
  assert.equal(notifySweepCmd(p.ctx), 0);
  // orders' tests pass: answered, its entry taken out; audit's taken out with nothing run; report's fails and is marked,
  // with no second notice.arrived (the store was told when it arrived)
  assert.deepEqual(posted(p.svc, 'notice.answered').at(-1), { pr: 7, provider: 'dates', module: 'orders', commit: tranche(p), files: ['test/orders/index.test.mjs'], passed: true, count: 1 });
  assert.deepEqual(waiting(p).map((w) => [w.module, !!w.failed]), [['report', true]]);
  assert.equal(posted(p.svc, 'notice.arrived').length, arrived);
  assert.match(text(p), /notify --sweep: 3 module\(s\) tried: 2 answered in the store, 1 failed/);
  assert.equal(worktrees(p), 1);
});

test('the pass leaves a module with an open job, and an entry its job took meanwhile', () => {
  const p = product();
  assert.equal(notifyCmd(p.ctx, 7), 0);
  send(p.svc, 'job.opened', { pr: 40, module: 'report' });
  // orders' job is opened while its tests run: open takes its entry out of the waiting work
  p.ctx.answerRunner = (root, scope, o) => {
    if (scope.modules[0].name === 'orders') recordStore(p.ctx).update('waiting-work', (had) => ({ ...had, work: had.work.filter((w) => w.module !== 'orders') }));
    return checked(root, scope, o);
  };
  p.out.length = 0;
  assert.equal(notifySweepCmd(p.ctx), 0);
  // audit's tests cannot run, so it fails; report's, its job open, is not tried and still waits untried
  assert.deepEqual(waiting(p).map((w) => [w.module, !!w.untried, !!w.failed]).sort(), [['audit', false, true], ['report', true, false]]);
  assert.match(text(p), /waiting work: 1 of the 2 notice\(s\) settled were no longer waiting \(a job took them meanwhile\)/);
  assert.doesNotMatch(text(p), /^report: /m, 'a module with an open job is not tried');
  assert.equal(p.out.at(-1), 'no told module with no open job waits to be tried; 1 more wait(s) with an open job, tried once it ends');
});

test('the pass rewrites the waiting-work record once, at its end, on the record as it stands then: what others wrote meanwhile stays', () => {
  const p = product();
  assert.equal(notifyCmd(p.ctx, 7), 0);
  const puts = () => posted(p.svc, 'record.put').filter((b) => b.key === 'waiting-work').length;
  const before = puts();
  // while the pass runs, ARCH places a flaw and a notify run adds an entry: each a write of the record of its own
  let during = null;
  p.ctx.answerRunner = (root, scope, o) => {
    const m = scope.modules[0].name;
    if (m === 'orders') recordStore(p.ctx).update('waiting-work', (had) => ({ ...had, work: [...had.work, { module: 'report', kind: 'flaw', text: 'a flaw ARCH placed' }] }));
    if (m === 'report') recordStore(p.ctx).update('waiting-work', (had) => ({ ...had, work: [...had.work, { module: 'orders', kind: 'notice', from: 'dates', merged: 8, store: true, reasons: 1, digest: 'd'.repeat(64), untried: true }] }));
    if (m === 'audit') during = waiting(p);
    return checked(root, scope, o);
  };
  p.out.length = 0;
  assert.equal(notifySweepCmd(p.ctx), 0);
  // the record was not rewritten by the pass while it ran: at the last module's run every first entry still stood, untried
  assert.deepEqual(during.filter((w) => w.merged === 7).map((w) => [w.module, w.untried]).sort(), [['audit', true], ['orders', true], ['report', true]]);
  assert.equal(puts() - before, 3, 'the two writes of the others, and one of the pass');
  // the one rewrite: orders\' answered entry out, report\'s and audit\'s marked failed; the flaw and the new entry kept
  const now = recordStore(p.ctx).readRecords().records['waiting-work'].data.work;
  assert.deepEqual(now.map((w) => [w.module, w.kind, w.merged ?? null, !!w.untried, !!w.failed]).sort(), [
    ['audit', 'notice', 7, false, true], ['orders', 'notice', 8, true, false], ['report', 'flaw', null, false, false], ['report', 'notice', 7, false, true]]);
  assert.equal(p.out.at(-1), '1 told module(s) still wait to be tried: run p4 notify --sweep again');
  // a write the store refuses because the record moved is made again on the record read afresh
  const q = product();
  assert.equal(notifyCmd(q.ctx, 7), 0);
  let moved = false;
  const call = q.ctx.serviceCall;
  q.ctx.serviceCall = (cfg, path, o = {}) => {
    if (o.method === 'POST' && o.body?.kind === 'record.put' && o.body.body?.key === 'waiting-work' && !moved) {
      moved = true; // another writer gets in first
      const had = q.svc.call(null, '/p/proddy/records')['waiting-work'].data;
      send(q.svc, 'record.put', { key: 'waiting-work', data: { data: { ...had, work: [...had.work, { module: 'audit', kind: 'flaw', text: 'placed between the read and the write' }] }, words: '' } });
    }
    return call(cfg, path, o);
  };
  assert.equal(notifySweepCmd(q.ctx), 0);
  assert.ok(moved);
  assert.deepEqual(waiting(q).map((w) => [w.module, w.kind, !!w.failed]).sort(), [['audit', 'flaw', false], ['audit', 'notice', true], ['report', 'notice', true]]);
  // with no time between rewrites (sweepWriteMs 0) each module's result is written as it comes
  const r = product();
  assert.equal(notifyCmd(r.ctx, 7), 0);
  r.ctx.sweepWriteMs = 0;
  const had = posted(r.svc, 'record.put').length;
  assert.equal(notifySweepCmd(r.ctx), 0);
  assert.equal(posted(r.svc, 'record.put').length - had, 3);
});

test('an entry that lost its untried mark and fails: the store is told it arrived where it does not hold the module as having work, once', () => {
  const p = withRound(product());
  assert.equal(notifyCmd(p.ctx, 7), 0);
  // a hand rewrite of the waiting work took the marks off: the store still holds each module settled, told of nothing
  recordStore(p.ctx).update('waiting-work', (had) => ({ ...had, work: had.work.map(({ untried, ...w }) => w) }));
  assert.deepEqual(posted(p.svc, 'notice.arrived'), []);
  assert.equal(notifySweepCmd(p.ctx), 0);
  // report and audit fail: each is told the store, so it has work there too, and next-job hands out its told job
  assert.deepEqual(posted(p.svc, 'notice.arrived').map((b) => b.module).sort(), ['audit', 'report']);
  for (const m of ['report', 'audit']) assert.equal(stateOf(p, m).build_state, 'needs-work');
  assert.deepEqual(failedOf(p), ['audit', 'report']);
  const next = said(p, nextJob);
  assert.match(next, /^module: report$/m);
  assert.doesNotMatch(next, /held: the store holds/);
  // the same failure again (the marks lost once more): the store holds them as having work, and nothing more is sent;
  // and where it did not, the same reasons give the same key, which collapses
  recordStore(p.ctx).update('waiting-work', (had) => ({ ...had, work: had.work.map(({ failed, ...w }) => w) }));
  assert.equal(notifySweepCmd(p.ctx), 0);
  assert.equal(posted(p.svc, 'notice.arrived').length, 2);
  recordStore(p.ctx).update('waiting-work', (had) => ({ ...had, work: had.work.map(({ failed, ...w }) => w) }));
  for (const m of ['report', 'audit']) p.svc.s.modules[m].build_state = 'settled';
  const events = p.svc.log.filter((e) => e.kind === 'notice.arrived').length;
  assert.equal(notifySweepCmd(p.ctx), 0);
  assert.equal(p.svc.log.filter((e) => e.kind === 'notice.arrived').length, events, 'sent again under the same keys: no new event');
  assert.deepEqual(failedOf(p), ['audit', 'report']);
});

test('open takes out the notice it carries though the pass marked it failed between its read and its write: no failed copy stays', () => {
  const p = withRound(product());
  assert.equal(notifyCmd(p.ctx, 7), 0);
  send(p.svc, 'walk.flaw', { module: 'orders', flaw: 'a flaw' });
  recordStore(p.ctx).update('waiting-work', (had) => ({ ...had, work: [...had.work, { module: 'orders', kind: 'flaw', text: 'a flaw' }] }));
  git(['checkout', '-q', '-b', 'job/orders.2'], { cwd: p.root });
  git(['push', '-q', 'origin', 'job/orders.2'], { cwd: p.root });
  // the pass's rewrite lands after open has read the waiting work and before it writes it: orders' entry is failed by then
  const call = p.ctx.serviceCall;
  let marked = false;
  p.ctx.serviceCall = (cfg, path, o = {}) => {
    if (o.method === 'POST' && o.body?.kind === 'job.opened' && !marked) {
      marked = true;
      recordStore({ ...p.ctx, serviceCall: call }).update('waiting-work', (had) => ({ ...had, work: had.work.map((w) => { if (!(w.module === 'orders' && w.kind === 'notice')) return w; const { untried, ...rest } = w; return { ...rest, failed: 'abcdef0123' }; }) }));
    }
    return call(cfg, path, o);
  };
  assert.equal(open(p.ctx, { _: [], module: 'orders' }), 0);
  git(['checkout', '-q', 'main'], { cwd: p.root });
  assert.ok(marked);
  const job = p.gh.s.prs.find((x) => x.head.ref === 'job/orders.2');
  assert.deepEqual(recordsOf(p.ctx, job.number).jobBlock.notices.map((x) => [x.from, x.merged]), [['dates', 7]]);
  assert.deepEqual(waiting(p).filter((w) => w.module === 'orders'), [], 'the carried notice is gone from the waiting work, failed mark and all; the flaw too');
  assert.deepEqual(waiting(p).map((w) => w.module).sort(), ['audit', 'report']);
});

test('several passes that find one stale lock at once: one alone takes it', async () => {
  const p = product();
  const lib = fileURLToPath(new URL('../lib/noticeanswer.mjs', import.meta.url));
  // each taker waits for one moment, takes the lock, and holds it long enough for the others to have tried
  const child = `import { takeSweepLock } from ${JSON.stringify(lib)};
    const [file, start] = process.argv.slice(1);
    while (Date.now() < Number(start)) {}
    try { const l = takeSweepLock({ sweepLockFile: file, root: '/x', log: () => {} }); console.log('GOT'); const end = Date.now() + 600; while (Date.now() < end) {} l.release(); } catch (e) { console.log(/runs already|could not be taken/.test(e.message) ? 'REFUSED' : e.message); }`;
  for (let round = 0; round < 6; round += 1) {
    const file = `${sweepLockFile(p.ctx)}.${round}`;
    writeFileSync(file, JSON.stringify({ pid: spawnSync(process.execPath, ['-e', '']).pid, at: new Date().toISOString(), root: '/x' }));
    const start = Date.now() + 400;
    const outs = await Promise.all([0, 1, 2, 3, 4].map(() => new Promise((res) => {
      let o = '';
      const c = spawn(process.execPath, ['--input-type=module', '-e', child, file, String(start)]);
      c.stdout.on('data', (d) => { o += d; });
      c.on('close', () => res(o.trim()));
    })));
    assert.deepEqual(outs.slice().sort(), ['GOT', 'REFUSED', 'REFUSED', 'REFUSED', 'REFUSED'], `round ${round}: ${outs.join(',')}`);
    assert.ok(!existsSync(file), 'released');
  }
});

test('two passes at once: the second is refused, naming the lock; a stale lock is taken over', () => {
  const p = product();
  assert.equal(notifyCmd(p.ctx, 7), 0);
  const file = sweepLockFile(p.ctx);
  // a pass that runs (this very process), begun now
  writeFileSync(file, JSON.stringify({ pid: process.pid, at: new Date().toISOString(), root: p.root }));
  assert.throws(() => notifySweepCmd(p.ctx), (e) => e instanceof Fail && e.message.includes('a pass of notify --sweep runs already on this machine') && e.message.includes(file) && e.message.includes(`process ${process.pid}`));
  assert.deepEqual(untriedOf(p), ['audit', 'orders', 'report'], 'the refused pass tried nothing');
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).pid, process.pid, 'and left the lock as it was');
  // a pass run from inside a pass (the same machine, while the first holds the lock) is refused too
  let inner = null;
  p.ctx.answerRunner = (root, scope, o) => { if (!inner) { try { notifySweepCmd(p.ctx); inner = 'ran'; } catch (e) { inner = e.message; } } return checked(root, scope, o); };
  // the lock of a process that no longer runs is stale
  const gone = spawnSync(process.execPath, ['-e', '']).pid;
  writeFileSync(file, JSON.stringify({ pid: gone, at: new Date().toISOString(), root: p.root }));
  p.out.length = 0;
  assert.equal(notifySweepCmd(p.ctx), 0);
  assert.match(text(p), new RegExp(`the lock of an earlier pass \\(.*\\) is stale: its process ${gone} no longer runs; taken over`));
  assert.match(String(inner), /a pass of notify --sweep runs already on this machine/);
  assert.equal(posted(p.svc, 'notice.answered').length, 1);
  assert.ok(!existsSync(file), 'released at its end');
  // so is one older than twice the pass's time and the slack, whatever its process; and one that cannot be read
  const q = product();
  assert.equal(notifyCmd(q.ctx, 7), 0);
  const qf = sweepLockFile(q.ctx);
  writeFileSync(qf, JSON.stringify({ pid: process.pid, at: new Date(Date.now() - 51 * 60 * 1000).toISOString(), root: q.root }));
  q.out.length = 0;
  assert.equal(notifySweepCmd(q.ctx), 0);
  assert.match(text(q), /is stale: it is 51 minute\(s\) old, past twice the pass's time; taken over/);
  writeFileSync(qf, 'not json');
  assert.equal(notifySweepCmd(q.ctx), 0);
  assert.match(text(q), /is stale: it cannot be read; taken over/);
  // a failure of the pass releases the lock too
  q.svc.o.down = true;
  assert.throws(() => notifySweepCmd(q.ctx));
  assert.ok(!existsSync(qf));
});

test('an ordinary job opened on a module with notices that wait untried carries them, and the store is told they arrived', () => {
  const p = withRound(product());
  assert.equal(notifyCmd(p.ctx, 7), 0);
  // orders gets other work (a flaw ARCH placed), so next-job hands out its job: an ordinary one, the untried notice among its work
  send(p.svc, 'walk.flaw', { module: 'orders', flaw: 'a flaw' });
  recordStore(p.ctx).update('waiting-work', (had) => ({ ...had, work: [...had.work, { module: 'orders', kind: 'flaw', text: 'a flaw' }] }));
  const next = said(p, nextJob);
  assert.match(next, /^module: orders$/m);
  assert.match(next, /^kind: ordinary$/m);
  assert.match(next, /^work: .*notice from dates \(pull request 7\)/m);
  git(['checkout', '-q', '-b', 'job/orders.2'], { cwd: p.root });
  git(['push', '-q', 'origin', 'job/orders.2'], { cwd: p.root });
  assert.equal(open(p.ctx, { _: [], module: 'orders' }), 0);
  git(['checkout', '-q', 'main'], { cwd: p.root });
  const job = p.gh.s.prs.find((x) => x.head.ref === 'job/orders.2');
  // the job carries the notice: its block names the set, and the store holds the job as its carrier
  const { jobBlock } = recordsOf(p.ctx, job.number);
  assert.deepEqual(jobBlock.notices.map((x) => [x.from, x.merged, x.store]), [['dates', 7, true]]);
  assert.equal(jobBlock.kind, 'ordinary');
  assert.deepEqual(carried(p).map((b) => [b.job, b.module, b.notices]), [[job.number, 'orders', [{ from: 'dates', merged: 7 }]]]);
  // the store is told the notice arrived, before the opening: the job's row holds no notice time
  assert.deepEqual(posted(p.svc, 'notice.arrived').map((b) => [b.module, b.provider, b.pr]), [['orders', 'dates', 7]]);
  assert.equal(p.svc.s.jobs[String(job.number)].notice_at, null);
  assert.ok(p.svc.s.history.merges['7'].told.orders);
  // its entries are out of the waiting work; the others still wait untried, and the pass leaves orders to its job
  assert.deepEqual(waiting(p).map((w) => w.module).sort(), ['audit', 'report']);
  p.out.length = 0;
  assert.equal(notifySweepCmd(p.ctx), 0);
  assert.deepEqual(posted(p.svc, 'notice.answered'), []);
  assert.doesNotMatch(text(p), /^orders: /m);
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
const jobRow = (p) => p.svc.call(null, '/p/proddy/job-notices?pr=20');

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
  assert.deepEqual(posted(p.svc, 'notice.arrived'), []);
  assert.deepEqual(untriedOf(p), ['audit', 'report']);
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
  assert.deepEqual(posted(p.svc, 'notice.arrived').map((b) => b.module), ['orders'], 'the job is told; the two with no job wait untried');
  assert.deepEqual(untriedOf(p), ['audit', 'report']);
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
