// A job's own commands on a product's store (tool/lib/build/jobs.mjs, jobtest.mjs; the design of 14 December 2026, section 3
// "Hand-out", "Push", "Test", "Told"; section 4 for repeats). Real paths: real git repositories with a bare origin, the fake
// GitHub of helpers.mjs, and the new store on workerd through Miniflare (service/test/store-local.mjs), reached by the tool's
// own synchronous client (tool/lib/store.mjs). Each test names the requirement of process/build-management-design.md, or the
// finding of an audit (design section 8), it encodes.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { readAll } from '../lib/mergeread.mjs';
import { runModules } from '../lib/scope.mjs';
import { git } from '../lib/util.mjs';
import { close, failedRuns, open, push, ready, results } from '../lib/build/jobs.mjs';
import { relatedCmd, testCmd } from '../lib/build/jobtest.mjs';
import { roundOpenCmd } from '../lib/build/controls.mjs';
import { askCmd } from '../lib/build/views.mjs';
import { VERDICT_MARK } from '../lib/build/verdict.mjs';
import { parseBlock } from '../lib/github.mjs';
import { commit, config, ctxFor, fakeGitHub, makeRepo } from './helpers.mjs';
import { settleAll, startStore } from './build-records-helpers.mjs';

// The store runs in every run of the tool's suite: no test here is skipped where service's packages are missing (the suite
// installs them first, tool/lib/selftest.mjs).
let S = null;
let seq = 0;
before(async () => {
  S = await startStore();
  process.env.P4_STATE_KEY = S.keys.writer;
});
after(async () => { if (S) await S.stop(); });

const entry = (name) => ({ name, files: [`src/${name}/`], tests: [`test/${name}/`], public: [`src/${name}/index.mjs`] });
const DATES = (param = '@param {string} text') => `/**
 * A day of the calendar.
 * @typedef {Object} Day
 * @property {number} year
 * @property {number} month
 * @property {number} day
 */
/**
 * ${param}
 * @returns {Day}
 */
export function parseDay(text) { const [year, month, day] = text.split('-').map(Number); return { year, month, day }; }
/**
 * @param {Day} d
 * @returns {string}
 */
export function formatDay(d) { return \`\${d.year}-\${d.month}-\${d.day}\`; }
`;
const ORDERS = `import { parseDay } from '../dates/index.mjs';
/** @param {string} t @returns {number} */
export function orderYear(t) { return parseDay(t).year; }
/** @param {number} a @param {number} b @returns {number} */
export function total(a, b) { return a + b; }
`;
const REPORT = `import { parseDay } from '../dates/index.mjs';
/** @param {string} t @returns {number} */
export function yearOf(t) { return parseDay(t).year; }
`;
const REQS = `Length: 10 lines. Last section: "Requirements".\n\n# orders: requirements\n\nNext number: 3\n\n## Requirements\n\n- **R1** [met] one\n- **R2** [not yet met] two\n`;
const files = (url, product) => ({
  'process.json': config({ state: { url, product }, language_reader: { name: 'typescript', version: '5.6.3', source: ['**/*.mjs'] } }),
  'process/modules/order.txt': 'dates\norders\nreport\n',
  'process/modules/dates.json': entry('dates'),
  'process/modules/orders.json': entry('orders'),
  'process/modules/report.json': entry('report'),
  'process/modules/orders.md': REQS,
  'src/dates/index.mjs': DATES(),
  'src/orders/index.mjs': ORDERS,
  'src/report/index.mjs': REPORT,
  'src/report/twice.mjs': '/** @param {number} a @returns {number} */\nexport function twice(a) { return a * 2; }\n',
  'test/orders/year.test.mjs': "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\nimport { orderYear } from '../../src/orders/index.mjs';\ntest('R1 year', () => assert.equal(orderYear('2026-1-2'), 2026));\n",
  'test/report/year.test.mjs': "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\nimport { yearOf } from '../../src/report/index.mjs';\ntest('R1 year', () => assert.equal(yearOf('2026-1-2'), 2026));\n",
  'test/report/twice.test.mjs': "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\nimport { twice } from '../../src/report/twice.mjs';\ntest('R2 twice', () => assert.equal(twice(2), 4));\n",
});

// The tool's own check (requirement 1) runs before each module's tests; here it is stood in for, as these tests narrow
// parseDay on purpose and the check rightly finds its callers disagree with it. The check itself is tested on the real
// path in build-check.test.mjs.
const runner = (root, scope, o) => runModules(root, scope, { ...o, check: () => ({ code: 0, stdout: '', stderr: '' }) });
const sh = (root, args) => git(args, { cwd: root });
const tipOn = (root, b) => sh(root, ['ls-remote', 'origin', `refs/heads/${b}`]).split(/\s/)[0];

/**
 * A product on a tranche branch, its store filled from the tranche's tip (every module converted, orders' R2 unmet), the
 * full round's notices checked; a fake GitHub whose pull requests' heads are their branches on origin.
 */
async function product({ unconverted = [] } = {}) {
  const name = `p${++seq}`;
  const root = makeRepo(files(S.url, name));
  sh(root, ['push', '-q', 'origin', 'main:refs/heads/tranche']);
  const c0 = sh(root, ['rev-parse', 'HEAD']);
  const all = readAll({ repoDir: root, commit: c0, readers: 1 });
  for (const [m, r] of Object.entries(all.rows)) await S.post(name, '/fill/rows', { module: m, uses: { put: r.uses }, interface: { put: r.interface } });
  await S.post(name, '/fill', { commit: c0, modules: ['dates', 'orders', 'report'].map((n, place) => ({ name: n, place, converted: !unconverted.includes(n) })), round: { tranche: 't1', number: 1 } });
  await settleAll(S, name);
  await S.post(name, '/scope', { scope: null, requirements: [{ module: 'orders', number: 'R2' }] });
  const gh = fakeGitHub();
  const plain = gh.getPR;
  gh.getPR = (slug, n) => { const p = plain(slug, n); if (p && p.state === 'open') p.head.sha = tipOn(root, p.head.ref) || p.head.sha; return p; };
  const c = ctxFor(root, gh, { role: 'arch' });
  return { name, root, c0, all, gh, ctx: c.ctx, out: c.out, get: (path, q) => S.get(name, path, q), post: (path, b) => S.post(name, path, b) };
}

/** A job branch of `module` made from the tranche's tip, checked out. */
function jobBranch(p, module, k = 2) {
  const b = `job/${module}.${k}`;
  sh(p.root, ['fetch', '-q', 'origin', 'tranche']);
  sh(p.root, ['checkout', '-q', '-B', b, 'FETCH_HEAD']);
  sh(p.root, ['push', '-q', 'origin', `HEAD:refs/heads/${b}`]);
  return b;
}

/** A merge on the tranche branch that changes dates' parseDay (it accepts less), made on origin; its commit. */
function datesMerge(p, param = '@param {"2026-01-01"} text') {
  const here = sh(p.root, ['rev-parse', '--abbrev-ref', 'HEAD']);
  sh(p.root, ['fetch', '-q', 'origin', 'tranche']);
  sh(p.root, ['checkout', '-q', '-B', 'work/dates-fix', 'FETCH_HEAD']);
  commit(p.root, { 'src/dates/index.mjs': DATES(param) }, 'dates: parseDay');
  sh(p.root, ['checkout', '-q', '-B', 'tr', 'FETCH_HEAD']);
  sh(p.root, ['merge', '-q', '--no-ff', '-m', 'Merge work/dates-fix', 'work/dates-fix']);
  sh(p.root, ['push', '-q', 'origin', 'HEAD:refs/heads/tranche']);
  const m = sh(p.root, ['rev-parse', 'HEAD']);
  sh(p.root, ['checkout', '-q', here]);
  return m;
}
const PARSE_DAY = [{ module: 'dates', files: true, items: [{ item: 'parseDay', parts: [{ part: '', text: 'accepts less' }] }] }];
const verdictOf = (p, n) => p.gh.s.comments.filter((c) => c.on === n && parseBlock(c.body, VERDICT_MARK)).map((c) => parseBlock(c.body, VERDICT_MARK).data);
const throwsSaying = (fn, re) => assert.throws(fn, (e) => re.test(e.message), re.toString());

test('26: open --module is refused while the stop stands, and no pull request is opened; open --title still opens one', async () => {
  const p = await product();
  jobBranch(p, 'orders');
  await p.post('/stop', { stopped: true, words: 'Decision: stop' });
  throwsSaying(() => open(p.ctx, { _: [], module: 'orders' }), /stop stands/);
  assert.equal(p.gh.s.prs.length, 0);
  // a pull request that is not a job's (a version move, a record of his words) is opened under the stop (his answer to
  // point 7 of 15 Dec 2026, "7. as recommended": PROCESS's recommendation)
  assert.equal(open(p.ctx, { _: [], branch: 'work/version-move', title: 'Move to the new process version' }), 0);
  assert.deepEqual(p.gh.s.prs.map((x) => x.head.ref), ['work/version-move']);
  p.gh.s.prs.length = 0;
  await p.post('/stop', { stopped: false, words: 'Decision: go' });
  assert.equal(open(p.ctx, { _: [], module: 'orders' }), 0);
  assert.equal(p.gh.s.prs.length, 1);
});

test('audit round 4, jobs new 2, R11 ("Nothing is stranded"): open --module refuses --into-main and --into before anything is opened (a job goes into the tranche\'s branch, where its merge is recorded); its pull request goes into the tranche', async () => {
  const p = await product();
  jobBranch(p, 'orders');
  throwsSaying(() => open(p.ctx, { _: [], module: 'orders', 'into-main': true }), /--into-main or --into <branch> only with --title/);
  throwsSaying(() => open(p.ctx, { _: [], module: 'orders', into: 'main' }), /only with --title/);
  assert.equal(p.gh.s.prs.length, 0, 'no pull request opened');
  await assert.rejects(p.get('/job', { pr: '1' }), (e) => e.status === 404, 'no job recorded');
  assert.equal(open(p.ctx, { _: [], module: 'orders' }), 0);
  assert.equal(p.gh.s.prs[0].base.ref, 'tranche');
});

test('Hand-out (44): open records the job with the store\'s work and prints it, no job block; a repeat opens nothing; 41: a replaced session is written on the row', async () => {
  const p = await product();
  jobBranch(p, 'orders');
  open(p.ctx, { _: [], module: 'orders', session: 'job-1' });
  const job = await p.get('/job', { pr: '1' });
  assert.deepEqual([job.kind, job.session, job.work.requirements], ['ordinary', 'job-1', ['R2']]);
  assert.ok(p.out.some((l) => l.includes('requirements R2')), p.out.join('\n'));
  assert.ok(p.out.some((l) => l.includes('You are the job for the module orders')), 'the job text is printed');
  assert.equal(p.gh.s.comments.length, 0, 'nothing of the job is written to GitHub');
  open(p.ctx, { _: [], module: 'orders', session: 'job-2' });
  assert.equal(p.gh.s.prs.length, 1, 'the repeat opens no second pull request');
  assert.equal((await p.get('/job', { pr: '1' })).session, 'job-2');
});

test('36: push sends only the rows that differ from the branch\'s rows the store holds, naming no shared commit, and shows preflight', async () => {
  const p = await product();
  await p.post('/flaw', { module: 'dates', words: 'dates reads one day only' }); // its work: a job opens only on a module with work
  jobBranch(p, 'dates');
  open(p.ctx, { _: [], module: 'dates' });
  commit(p.root, { 'src/dates/index.mjs': DATES('@param {"2026-01-01"} text') }, 'dates: narrower');
  p.out.length = 0;
  assert.equal(push(p.ctx, { _: [] }), 0);
  const rows = await p.get('/rows', { module: 'dates', line: '1' });
  assert.ok(rows.interface.length > 0, 'the branch\'s interface rows are recorded');
  assert.ok(p.out.some((l) => /preflight .* would change/.test(l)), p.out.join('\n'));
  assert.ok(p.out.some((l) => /would tell .*orders/.test(l) && /report/.test(l)), p.out.join('\n'));
  p.out.length = 0;
  push(p.ctx, { _: [] });
  assert.ok(p.out.some((l) => /rows in the store are those of/.test(l)), `a second push sends nothing new: ${p.out.join('\n')}`);
});

test('The job\'s own facts are on its row, not on GitHub: --blocked, --unblocked, --meaning, --same', async () => {
  const p = await product();
  jobBranch(p, 'orders');
  open(p.ctx, { _: [], module: 'orders' });
  push(p.ctx, { _: ['parseDay is wrong'], blocked: 'dates' });
  assert.deepEqual((await p.get('/job', { pr: '1' })).block, { words: 'dates: parseDay is wrong', cause: ['dates'] });
  push(p.ctx, { _: [], unblocked: 'ARCH said go on' });
  assert.equal((await p.get('/job', { pr: '1' })).block, null);
  push(p.ctx, { _: ['counts from 1', 'only reworded'], meaning: 'orderYear', same: 'total' });
  assert.deepEqual((await p.get('/job', { pr: '1' })).declared, { meanings: { orderYear: 'counts from 1' }, same: ['total'] });
  assert.equal(p.gh.s.comments.length, 0);
});

test('13, 14, 19: test takes in the newest shared code, sends its rows with that commit, runs once, records the run and the verdict; a pass deletes the notice rows it covered', async () => {
  const p = await product();
  jobBranch(p, 'orders');
  open(p.ctx, { _: [], module: 'orders' });
  commit(p.root, { 'src/orders/index.mjs': ORDERS.replace('a + b', 'b + a') }, 'orders: R2');
  push(p.ctx, { _: [] });
  const m1 = datesMerge(p);
  await p.post('/merge', { commit: m1, compared: p.c0, kind: 'other', changed: PARSE_DAY });
  const told = (await p.get('/job', { pr: '1' })).notices;
  assert.ok(told.some((r) => r.provider === 'dates' && r.item === 'parseDay'), JSON.stringify(told));
  p.out.length = 0;
  assert.equal(testCmd(p.ctx, 1, { runner }), 0, p.out.join('\n'));
  const head = tipOn(p.root, 'job/orders.2');
  sh(p.root, ['merge-base', '--is-ancestor', m1, head]); // the head holds the merge (git fails otherwise)
  const job = await p.get('/job', { pr: '1' });
  assert.deepEqual([job.run.commit, job.run.result], [head, 'pass']);
  assert.deepEqual(job.notices, [], 'the pass deleted the rows it covered');
  assert.deepEqual(verdictOf(p, 1), [{ commit: head, result: 'pass' }]);
  assert.ok(p.out.some((l) => /scope: whole module/.test(l)), p.out.join('\n'));
  // a repeat at the same head runs nothing again (design section 4)
  p.out.length = 0;
  assert.equal(testCmd(p.ctx, 1, { runner: () => assert.fail('no second run') }), 0);
});

test('32: where the shared code holds a merge the store has not recorded, test stops and names it', async () => {
  const p = await product();
  jobBranch(p, 'orders');
  open(p.ctx, { _: [], module: 'orders' });
  const m1 = datesMerge(p);
  throwsSaying(() => testCmd(p.ctx, 1, { runner }), new RegExp(`merge\\(s\\) the store has not recorded.*${m1.slice(0, 10)}`));
  assert.equal((await p.get('/job', { pr: '1' })).run, null, 'nothing is run or recorded');
  // once ARCH records it, test goes on
  await p.post('/merge', { commit: m1, compared: p.c0, kind: 'other', changed: PARSE_DAY });
  assert.equal(testCmd(p.ctx, 1, { runner }), 0);
});

test('12, 25: a told job (its work only notices whose check failed) runs the related tests of its notice rows, not the whole module', async () => {
  const p = await product();
  await p.post('/scope', { scope: null, requirements: [] });
  const m1 = datesMerge(p);
  await p.post('/merge', { commit: m1, compared: p.c0, kind: 'other', changed: PARSE_DAY });
  await p.post('/session', { id: 'chk', role: 'check' });
  let t;
  while ((t = await p.post('/check/take', { session: 'chk' })).module && t.module !== 'report') await p.post('/check/result', { session: 'chk', module: t.module, pass: true, rows: t.rows.map(({ provider, item, part, count }) => ({ provider, item, part, count })) });
  assert.equal(t.module, 'report');
  await p.post('/check/result', { session: 'chk', module: 'report', pass: false, rows: t.rows.map(({ provider, item, part, count }) => ({ provider, item, part, count })) });
  jobBranch(p, 'report');
  open(p.ctx, { _: [], module: 'report' });
  assert.equal((await p.get('/job', { pr: '1' })).kind, 'told');
  // related <pr> lists the related tests, with each file's rule, and runs nothing
  p.out.length = 0;
  assert.equal(relatedCmd(p.ctx, 1), 0);
  assert.match(p.out.join('\n'), /related tests of report for pull request 1: related[\s\S]*test\/report\/year\.test\.mjs: [\s\S]*left out: /);
  p.out.length = 0;
  let ran = null;
  assert.equal(testCmd(p.ctx, 1, { runner: (root, scope, o) => { ran = scope; return runner(root, scope, o); } }), 0, p.out.join('\n'));
  assert.equal(ran.scope, 'related', p.out.join('\n'));
  assert.deepEqual(ran.modules[0].files, ['test/report/year.test.mjs'], JSON.stringify(ran.modules[0].related));
});

test('audit round 4, N41, N15, jobs new 3, R25 ("save for a notice of the whole module or one whose check failed"), job-tests.md point 3 ("where no list can be made at all ... its whole tests run"), R11 ("Nothing is stranded"): a told job whose change leaves the failed row\'s related list empty runs the whole module, sends no run of none, and its pass clears the row', async () => {
  const p = await product();
  await p.post('/scope', { scope: null, requirements: [] });
  const m1 = datesMerge(p);
  await p.post('/merge', { commit: m1, compared: p.c0, kind: 'other', changed: PARSE_DAY });
  await p.post('/session', { id: 'chk', role: 'check' });
  let t;
  while ((t = await p.post('/check/take', { session: 'chk' })).module && t.module !== 'report') await p.post('/check/result', { session: 'chk', module: t.module, pass: true, rows: t.rows.map(({ provider, item, part, count }) => ({ provider, item, part, count })) });
  await p.post('/check/result', { session: 'chk', module: 'report', pass: false, rows: t.rows.map(({ provider, item, part, count }) => ({ provider, item, part, count })) });
  jobBranch(p, 'report');
  open(p.ctx, { _: [], module: 'report' });
  const failed = (await p.get('/job', { pr: '1' })).notices;
  assert.ok(failed.length && failed.every((r) => r.failed), JSON.stringify(failed));
  // the job's fix stops using parseDay, keeps a use of dates' formatDay, and drops the test that reached yearOf: no test
  // reaches the failed row's item or the lines it changed, so its related list is empty
  sh(p.root, ['rm', '-q', 'test/report/year.test.mjs']);
  commit(p.root, { 'src/report/index.mjs': "import { formatDay } from '../dates/index.mjs';\n/** @param {string} t @returns {number} */\nexport function yearOf(t) { return Number(String(t).split('-')[0]); }\n/** @param {import('../dates/index.mjs').Day} d @returns {string} */\nexport function show(d) { return formatDay(d); }\n" }, 'report: the year read without parseDay');
  push(p.ctx, { _: [] });
  p.out.length = 0;
  let ran = null;
  assert.equal(testCmd(p.ctx, 1, { runner: (root, scope, o) => { ran = scope; return runner(root, scope, o); } }), 0, p.out.join('\n'));
  assert.equal(ran.scope, 'whole module', p.out.join('\n'));
  assert.match(ran.why, /a notice whose check failed waits and its related list is empty/);
  assert.deepEqual(ran.modules[0].files, ['test/report/twice.test.mjs']);
  const job = await p.get('/job', { pr: '1' });
  assert.equal(job.run.result, 'pass', 'a pass, not none');
  assert.deepEqual(job.notices, [], 'the failed row is cleared by that pass');
  assert.deepEqual((await p.get('/merge-check', { pr: '1' })).notices, []);
  assert.deepEqual(verdictOf(p, 1).map((v) => v.result), ['pass']);
});

test('12: no running code changed and no notice waits: test runs nothing, and the verdict is none', async () => {
  const p = await product();
  jobBranch(p, 'orders');
  open(p.ctx, { _: [], module: 'orders' });
  commit(p.root, { 'src/orders/index.mjs': `// a comment only\n${ORDERS}` }, 'orders: a comment');
  push(p.ctx, { _: [] });
  assert.equal(testCmd(p.ctx, 1, { runner: (r, s, o) => { assert.equal(s.scope, 'nothing'); return runner(r, s, o); } }), 0);
  assert.deepEqual(verdictOf(p, 1).map((v) => v.result), ['none']);
});

test('7: test --provider records a failed run as the provider\'s, not counted; failed-runs reads the module\'s count', async () => {
  const p = await product();
  jobBranch(p, 'orders');
  open(p.ctx, { _: [], module: 'orders' });
  commit(p.root, { 'test/orders/year.test.mjs': "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\ntest('R1 fails', () => assert.equal(1, 2));\n" }, 'orders: a failing test');
  push(p.ctx, { _: [] });
  assert.equal(testCmd(p.ctx, 1, { runner }), 1);
  assert.equal((await p.get('/module', { name: 'orders' })).fails, 1);
  assert.deepEqual(verdictOf(p, 1).map((v) => v.result), ['fail']);
  // the same head again, traced to the provider: the run is not run again, and the count is taken off
  assert.equal(testCmd(p.ctx, 1, { runner, provider: { module: 'dates', why: 'parseDay narrowed' } }), 1);
  assert.equal((await p.get('/module', { name: 'orders' })).fails, 0);
  assert.equal((await p.get('/job', { pr: '1' })).run.result, 'provider');
  p.out.length = 0;
  failedRuns(p.ctx, 1);
  assert.ok(p.out.some((l) => l.startsWith('0 failed test run(s) of orders')), p.out.join('\n'));
  p.out.length = 0;
  results(p.ctx, 1);
  assert.ok(p.out.some((l) => /last run: fail, traced to a provider/.test(l)), p.out.join('\n'));
});

test('12: ready marks a job ready only on a pass at its head, and the store records it; a pull request that is not a job\'s and needs no tests gets the verdict none', async () => {
  const p = await product();
  jobBranch(p, 'orders');
  open(p.ctx, { _: [], module: 'orders' });
  commit(p.root, { 'src/orders/index.mjs': ORDERS.replace('a + b', 'b + a') }, 'orders: R2');
  push(p.ctx, { _: [] });
  throwsSaying(() => ready(p.ctx, 1), /not marked ready: no run is recorded; run p4 test/);
  assert.equal(p.gh.s.prs[0].draft, true);
  testCmd(p.ctx, 1, { runner });
  assert.equal(ready(p.ctx, 1), 0);
  assert.equal(p.gh.s.prs[0].draft, false);
  assert.equal((await p.get('/job', { pr: '1' })).ready, true);
  // ARCH's own pull request of requirement text: no file under a module's code or tests
  sh(p.root, ['fetch', '-q', 'origin', 'tranche']);
  sh(p.root, ['checkout', '-q', '-B', 'work/reqs', 'FETCH_HEAD']);
  commit(p.root, { 'process/modules/orders.md': REQS.replace('two', 'two, reworded') }, 'orders: reword R2');
  sh(p.root, ['push', '-q', 'origin', 'HEAD:refs/heads/work/reqs']);
  open(p.ctx, { _: [], title: 'orders: reword R2' });
  assert.equal(ready(p.ctx, 2), 0);
  assert.deepEqual(verdictOf(p, 2), [{ commit: tipOn(p.root, 'work/reqs'), result: 'none' }]);
});

test('25: close --nothing-to-change deletes the notice rows it names, with no test, and closes the job; a pull request closed outside the tool is recorded by close', async () => {
  const p = await product();
  jobBranch(p, 'orders');
  open(p.ctx, { _: [], module: 'orders' });
  const m1 = datesMerge(p);
  await p.post('/merge', { commit: m1, compared: p.c0, kind: 'other', changed: PARSE_DAY });
  assert.ok((await p.get('/job', { pr: '1' })).notices.length);
  assert.equal(close(p.ctx, 1, { 'nothing-to-change': 'orderYear reads only the year' }), 0);
  assert.deepEqual((await p.get('/module', { name: 'orders' })).notices, []);
  assert.equal(p.gh.s.prs[0].state, 'closed');
  await assert.rejects(p.get('/job', { pr: '1' }), (e) => e.status === 404);
  // closed on GitHub by hand: close records it
  jobBranch(p, 'orders', 3);
  open(p.ctx, { _: [], module: 'orders' });
  p.gh.s.prs[1].state = 'closed';
  assert.equal(close(p.ctx, 2, {}), 0);
  await assert.rejects(p.get('/job', { pr: '2' }), (e) => e.status === 404);
});

test('15: a version move brought onto the branch at a restart carries the pass to the new commit', async () => {
  const p = await product();
  jobBranch(p, 'orders');
  open(p.ctx, { _: [], module: 'orders' });
  commit(p.root, { 'src/orders/index.mjs': ORDERS.replace('a + b', 'b + a') }, 'orders: R2');
  push(p.ctx, { _: [] });
  testCmd(p.ctx, 1, { runner });
  const passed = tipOn(p.root, 'job/orders.2');
  // the tranche moves to a new process version: only process.json's `process` changes
  sh(p.root, ['fetch', '-q', 'origin', 'tranche']);
  sh(p.root, ['checkout', '-q', '-B', 'tr', 'FETCH_HEAD']);
  commit(p.root, { 'process.json': config({ state: { url: S.url, product: p.name }, language_reader: { name: 'typescript', version: '5.6.3', source: ['**/*.mjs'] }, process: { repository: 'https://github.com/o/process4', version: '4.0.1', commit: 'b'.repeat(40) } }) }, 'version move');
  sh(p.root, ['push', '-q', 'origin', 'HEAD:refs/heads/tranche']);
  open(p.ctx, { _: [], module: 'orders', branch: 'job/orders.2' });
  const now = tipOn(p.root, 'job/orders.2');
  assert.notEqual(now, passed);
  assert.deepEqual([(await p.get('/job', { pr: '1' })).run.commit, (await p.get('/job', { pr: '1' })).run.result], [now, 'pass']);
  assert.deepEqual(verdictOf(p, 1), [{ commit: now, result: 'pass' }]);
});

test('the owner\'s "Decision: A, allow the fix now" (conversion-purpose.md: "where ARCH names the correction in the conversion\'s work"): open --correction names it in a conversion\'s work, adds it once to an open one, shows it; refused for another job', async () => {
  const p = await product({ unconverted: ['report'] });
  jobBranch(p, 'report');
  open(p.ctx, { _: [], module: 'report', correction: 'its memory bound test already fails on the tranche' });
  const job = await p.get('/job', { pr: '1' });
  assert.equal(job.kind, 'conversion');
  assert.deepEqual(job.work.corrections, ['its memory bound test already fails on the tranche']);
  assert.match(p.out.join('\n'), /the correction ARCH names, of a test of report's own that already fails: its memory bound test/);
  open(p.ctx, { _: [], module: 'report', correction: 'its memory bound test already fails on the tranche' });
  assert.match(p.out.join('\n'), /names that correction already/);
  open(p.ctx, { _: [], module: 'report', correction: 'and its time bound' });
  assert.deepEqual((await p.get('/job', { pr: '1' })).work.corrections.length, 2);
  p.out.length = 0;
  results(p.ctx, 1);
  assert.match(p.out.join('\n'), /the correction ARCH named: and its time bound/);
  jobBranch(p, 'orders');
  throwsSaying(() => open(p.ctx, { _: [], module: 'orders', correction: 'x' }), /only in a conversion's work/);
});

// ---- PROCESS's rulings on the first audit of the store build (15 Dec 2026) ----

const failing = (root, scope) => scope.modules.map((m) => ({ name: m.name, ok: false, check: { code: 0, out: '' }, code: 1, passed: 0, failed: 1, out: 'a test failed' }));

test('audit 34, R14 ("the required check only reads the pass or fail the tool wrote from the data store\'s test run"), design Told ("a fail gives it the change to make"), his answer to point 8 (15 Dec 2026, "8. as recommended": PROCESS\'s recommendation, the design as written): a recorded fail is never turned into a passing check: ready writes no verdict over it; the job\'s own failed run marks no row "check failed", so the row it covered may be answered "nothing to change"', async () => {
  const p = await product();
  jobBranch(p, 'orders');
  open(p.ctx, { _: [], module: 'orders' });
  const m1 = datesMerge(p);
  await p.post('/merge', { commit: m1, compared: p.c0, kind: 'other', changed: PARSE_DAY });
  commit(p.root, { 'src/orders/index.mjs': `// a comment only\n${ORDERS}` }, 'orders: a comment');
  push(p.ctx, { _: [] });
  assert.equal(testCmd(p.ctx, 1, { runner: failing }), 1);
  const head = tipOn(p.root, 'job/orders.2');
  assert.deepEqual(verdictOf(p, 1), [{ commit: head, result: 'fail' }]);
  p.out.length = 0;
  push(p.ctx, { _: [], 'notice-nothing': 'orderYear reads only the year' });
  assert.match(p.out.join('\n'), /recorded for pull request 1 that 1 notice\(s\) need no change \(orderYear reads only the year\); 1 deleted/);
  assert.equal((await p.get('/job', { pr: '1' })).notices.length, 0, 'the row the job\'s failed run covered was not marked: it is answered');
  throwsSaying(() => ready(p.ctx, 1), /not marked ready: the store's run at the head [0-9a-f]{10} is a fail; make the change, commit, and run p4 test again/);
  assert.deepEqual(verdictOf(p, 1), [{ commit: head, result: 'fail' }], 'the fail stands on GitHub');
  assert.equal((await p.get('/job', { pr: '1' })).run.result, 'fail');
});

test('audit 37, 48, design Told ("A pass leaves a ready job ready; a fail gives it the change to make"): a ready job\'s failed run sets it not ready in the store and its pull request back to draft, in the same command; ready marks it again after a pass', async () => {
  const p = await product();
  jobBranch(p, 'orders');
  open(p.ctx, { _: [], module: 'orders' });
  commit(p.root, { 'src/orders/index.mjs': ORDERS.replace('a + b', 'b + a') }, 'orders: R2');
  push(p.ctx, { _: [] });
  testCmd(p.ctx, 1, { runner });
  ready(p.ctx, 1);
  assert.deepEqual([(await p.get('/job', { pr: '1' })).ready, p.gh.s.prs[0].draft], [true, false]);
  const m1 = datesMerge(p);
  await p.post('/merge', { commit: m1, compared: p.c0, kind: 'other', changed: PARSE_DAY });
  assert.equal(testCmd(p.ctx, 1, { runner: failing }), 1);
  assert.deepEqual([(await p.get('/job', { pr: '1' })).ready, p.gh.s.prs[0].draft], [false, true]);
  assert.match(p.out.join('\n'), /pull request 1 is put back to draft/);
  commit(p.root, { 'src/orders/index.mjs': ORDERS.replace('a + b', 'b + a + 0') }, 'orders: the change');
  push(p.ctx, { _: [] });
  assert.equal(testCmd(p.ctx, 1, { runner }), 0);
  assert.equal(ready(p.ctx, 1), 0);
  assert.deepEqual([(await p.get('/job', { pr: '1' })).ready, p.gh.s.prs[0].draft], [true, false]);
});

test('audit 46, design section 5 ("Pass or fail of a commit | the store\'s record of the run | the same command writes both, for that commit"): where ready writes "none" for a job, the job\'s row records it', async () => {
  const p = await product();
  jobBranch(p, 'orders');
  open(p.ctx, { _: [], module: 'orders' });
  commit(p.root, { 'src/orders/index.mjs': `// a comment only\n${ORDERS}` }, 'orders: a comment');
  push(p.ctx, { _: [] });
  assert.equal(ready(p.ctx, 1), 0);
  const head = tipOn(p.root, 'job/orders.2');
  assert.deepEqual(verdictOf(p, 1), [{ commit: head, result: 'none' }]);
  assert.deepEqual((await p.get('/job', { pr: '1' })).run, { commit: head, result: 'none', rows: [] });
});

test('audit 50, design section 2 ("conversion reports | what a conversion changed, for ARCH"): the report holds what the conversion changed, no constant cost and no time read from GitHub', async () => {
  const p = await product({ unconverted: ['report'] });
  jobBranch(p, 'report');
  open(p.ctx, { _: [], module: 'report' });
  commit(p.root, { 'test/report/more.test.mjs': "import { test } from 'node:test';\ntest('R1 more', () => {});\n" }, 'report: converted');
  push(p.ctx, { _: [] });
  testCmd(p.ctx, 1, { runner });
  ready(p.ctx, 1);
  const { text } = await p.get('/reports', { module: 'report' });
  assert.deepEqual(Object.keys(JSON.parse(text)).sort(), ['converted', 'copies', 'waits']);
});

test('audit 94, arch.md rule 3: ARCH\'s push --meaning on its own work branch, which has no job row, is refused naming where it is named: merge <pr> --meaning', async () => {
  const p = await product();
  sh(p.root, ['fetch', '-q', 'origin', 'tranche']);
  sh(p.root, ['checkout', '-q', '-B', 'work/parse', 'FETCH_HEAD']);
  commit(p.root, { 'src/dates/index.mjs': DATES('@param {"2026-01-01"} text') }, 'dates: the first day only');
  throwsSaying(() => push(p.ctx, { _: ['any day; the first day only'], meaning: 'parseDay' }), /work\/parse is not a job's branch: it has no job row to hold a meaning; name it at the merge: p4 merge <pr> --meaning <item> "<was; is now>"/);
});

test('audit 70, R16 ("No other tests, gates or reviews"), R14: a job\'s tests run once, in its own session; ready runs none and asks no review; the required run reads the verdict and runs none', async () => {
  const p = await product();
  jobBranch(p, 'orders');
  open(p.ctx, { _: [], module: 'orders' });
  commit(p.root, { 'src/orders/index.mjs': ORDERS.replace('a + b', 'b + a') }, 'orders: R2');
  push(p.ctx, { _: [] });
  let runs = 0;
  testCmd(p.ctx, 1, { runner: (r, sc, o) => { runs++; return runner(r, sc, o); } });
  ready(p.ctx, 1);
  assert.equal(runs, 1);
  assert.deepEqual(p.gh.s.calls.filter(([k]) => !['draft'].includes(k)), [], 'no review is asked of GitHub, nor any other act');
  const { verdict } = await import('../lib/build/verdict.mjs');
  const { mkdtempSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const f = `${mkdtempSync(`${tmpdir()}/p4-v-`)}/v.txt`;
  writeFileSync(f, p.gh.s.comments.find((c) => c.on === 1).body);
  assert.equal(verdict({ head: tipOn(p.root, 'job/orders.2'), verdictFile: f, log: () => {}, summary: null }), 0);
});

test('audit 70, R31 ("one source of truth"; "Everything else about each module is in the data store"): a job\'s facts are on its row; GitHub holds the pull request and its one verdict comment alone', async () => {
  const p = await product();
  jobBranch(p, 'orders');
  open(p.ctx, { _: [], module: 'orders', session: 'job-1' });
  commit(p.root, { 'src/orders/index.mjs': ORDERS.replace('a + b', 'b + a') }, 'orders: R2');
  push(p.ctx, { _: ['parseDay is wrong'], blocked: 'dates' });
  push(p.ctx, { _: [], unblocked: 'go on' });
  push(p.ctx, { _: ['counts from 1'], meaning: 'orderYear' });
  testCmd(p.ctx, 1, { runner });
  ready(p.ctx, 1);
  const job = await p.get('/job', { pr: '1' });
  assert.deepEqual([job.session, job.declared.meanings, job.run.result, job.ready], ['job-1', { orderYear: 'counts from 1' }, 'pass', true]);
  assert.equal(p.gh.s.comments.length, 1, 'one comment: the verdict');
  assert.ok(parseBlock(p.gh.s.comments[0].body, VERDICT_MARK));
});

test('audit 70, R28 ("A version move ... never changes whether development is running or stopped"), R29 ("loses no work"): a job restarted onto a new process version under the owner\'s stop keeps its work, its commits and its pass, and the stop still stands', async () => {
  const p = await product();
  jobBranch(p, 'orders');
  open(p.ctx, { _: [], module: 'orders', session: 'job-1' });
  commit(p.root, { 'src/orders/index.mjs': ORDERS.replace('a + b', 'b + a') }, 'orders: R2');
  push(p.ctx, { _: [] });
  testCmd(p.ctx, 1, { runner });
  const before = tipOn(p.root, 'job/orders.2');
  const work = (await p.get('/job', { pr: '1' })).work;
  await p.post('/stop', { stopped: true, words: 'Instruction: stop' });
  sh(p.root, ['fetch', '-q', 'origin', 'tranche']);
  sh(p.root, ['checkout', '-q', '-B', 'tr', 'FETCH_HEAD']);
  commit(p.root, { 'process.json': config({ state: { url: S.url, product: p.name }, language_reader: { name: 'typescript', version: '5.6.3', source: ['**/*.mjs'] }, process: { repository: 'https://github.com/o/process4', version: '4.0.1', commit: 'b'.repeat(40) } }) }, 'version move');
  sh(p.root, ['push', '-q', 'origin', 'HEAD:refs/heads/tranche']);
  open(p.ctx, { _: [], module: 'orders', branch: 'job/orders.2', session: 'job-2' });
  const now = tipOn(p.root, 'job/orders.2');
  sh(p.root, ['fetch', '-q', 'origin', 'job/orders.2']);
  sh(p.root, ['merge-base', '--is-ancestor', before, now]); // the branch's commits are kept (git fails otherwise)
  const job = await p.get('/job', { pr: '1' });
  assert.deepEqual([job.work, job.session, job.run.commit, job.run.result], [work, 'job-2', now, 'pass']);
  assert.deepEqual((await p.get('/settings')).stop, { stopped: true, words: 'Instruction: stop' }, 'the stop stands as it stood');
});

// ---- PROCESS's rulings on the second audit of the store build (15 Dec 2026) ----

test('audit 35 (round 2), process/decisions/job-tests.md points 1 and 5 (on main): only the tranche\'s own pull request into main needs no tests; any other pull request into main that changes running code needs a run, and ready writes no "none" for it', async () => {
  const p = await product();
  sh(p.root, ['fetch', '-q', 'origin', 'tranche']);
  sh(p.root, ['checkout', '-q', '-B', 'work/hotfix', 'FETCH_HEAD']);
  commit(p.root, { 'src/orders/index.mjs': ORDERS.replace('parseDay(t).year;', 'parseDay(t).year + 0;') }, 'orders: an urgent fix');
  sh(p.root, ['push', '-q', 'origin', 'HEAD:refs/heads/work/hotfix']);
  const fix = p.gh.createPR('o/product', { head: 'work/hotfix', base: 'main', draft: true });
  // his "10. as recommended" (audit N20): ready marks it only on a pass or none at its head, as for a job
  throwsSaying(() => ready(p.ctx, fix.number), /not marked ready: no run is recorded; run p4 test \d+ \(scope whole module, because branch work\/hotfix is not a job's: each module touched\)/);
  assert.deepEqual(verdictOf(p, fix.number), [], 'no "none" is written: the verdict is the one p4 test writes');
  assert.equal(p.gh.getPR('o/product', fix.number).draft, true);
  const own = p.gh.createPR('o/product', { head: 'tranche', base: 'main', draft: true });
  p.out.length = 0;
  assert.equal(ready(p.ctx, own.number), 0);
  assert.match(p.out.join('\n'), /no tests needed: the tranche's own pull request into main/);
  assert.deepEqual(verdictOf(p, own.number).map((v) => v.result), ['none']);
});

test('audit 53 (round 2), R3 ("frozen until the round ends"), R2, R9 ("only your word puts one ahead"); round 3 N3, N17: open --module refuses a frozen module and one with no work the purpose allows, before GitHub is asked, and the owner\'s module-first note does not change that', async () => {
  const p = await product();
  await p.post('/flaw', { module: 'report', words: 'report rounds the year' });
  await p.post('/job/open', { pr: '50', module: 'report', kind: 'ordinary' });
  await p.post('/merge', { commit: 'm1', compared: p.c0, pr: '50', changed: [] });
  assert.equal((await p.get('/module', { name: 'orders' })).frozen, true);
  jobBranch(p, 'orders');
  throwsSaying(() => open(p.ctx, { _: [], module: 'orders' }), /orders is frozen until the round ends \(requirement 3\)/);
  jobBranch(p, 'dates');
  await p.post('/round', { tranche: 't1', number: 2 });
  throwsSaying(() => open(p.ctx, { _: [], module: 'dates' }), /dates has no work the current purpose and scope allow \(requirement 2\)/);
  await p.post('/records', { key: 'standing-notes', data: { data: { notes: [{ kind: 'module-first', module: 'dates', words: 'Instruction: dates now' }] }, words: '' } });
  throwsSaying(() => open(p.ctx, { _: [], module: 'dates' }), /dates has no work the current purpose and scope allow \(requirement 2\)/);
  assert.equal(p.gh.s.prs.length, 0, 'no pull request is opened');
});

// ---- PROCESS's rulings on the third audit of the store build (15 Dec 2026; round-3-open.txt, N<n>) ----

test('round 3 N4, N18, R25 ("only a failure makes a told job"), design Told ("Where notices are its only work, it is given to a check session"): open --module refuses a module whose only work is notices no check has failed, before GitHub is asked', async () => {
  const p = await product();
  await p.post('/scope', { scope: null, requirements: [] });
  await p.post('/merge', { commit: 'm1', compared: p.c0, kind: 'other', changed: PARSE_DAY });
  assert.equal((await p.get('/module', { name: 'orders' })).work_for, 'check');
  jobBranch(p, 'orders');
  throwsSaying(() => open(p.ctx, { _: [], module: 'orders' }), /orders's only work is notices no check has failed: it is given to a check session/);
  assert.equal(p.gh.s.prs.length, 0);
});

test('round 3 N2, N22, R7 ("kept until its job merges or ARCH settles the design question"), design/04 l.41: after three failed runs, a close and a reopen keep the job blocked by its module\'s third failed run; failed-runs, push --unblocked and test --provider say so', async () => {
  const p = await product();
  jobBranch(p, 'orders');
  open(p.ctx, { _: [], module: 'orders' });
  const failing = (k) => commit(p.root, { 'test/orders/year.test.mjs': `import { test } from 'node:test';\nimport assert from 'node:assert/strict';\ntest('R1 fails ${k}', () => assert.equal(1, 2));\n` }, `orders: failing ${k}`);
  for (const k of [1, 2, 3]) { failing(k); push(p.ctx, { _: [] }); assert.equal(testCmd(p.ctx, 1, { runner }), 1); }
  assert.equal(close(p.ctx, 1, {}), 0);
  assert.equal((await p.get('/module', { name: 'orders' })).state, 'blocked', 'the close keeps the question');
  jobBranch(p, 'orders', 3);
  assert.equal(open(p.ctx, { _: [], module: 'orders' }), 0);
  assert.equal((await p.get('/job', { pr: '2' })).question, true, 'the reopened job is blocked by the question');
  assert.equal((await p.get('/slots')).jobs_blocked, 1, 'and uses no slot');
  p.out.length = 0;
  failedRuns(p.ctx, 2);
  assert.match(p.out.join('\n'), /for ARCH: orders has failed three runs; the store records its job blocked by its module's third failed run/);
  p.out.length = 0;
  push(p.ctx, { _: [], unblocked: 'ARCH said go on' });
  assert.match(p.out.join('\n'), /has no block on a provider[\s\S]*still blocked by orders's third failed run: a design question for ARCH; it ends with question settle orders, with the merge of orders's job, or where a run recorded as a provider's takes the count under three/);
  failing(4);
  push(p.ctx, { _: [] });
  p.out.length = 0;
  assert.equal(testCmd(p.ctx, 2, { runner, provider: { module: 'dates', why: 'parseDay narrowed' } }), 1);
  assert.match(p.out.join('\n'), /orders has 3 failed run\(s\) counted[\s\S]*orders's count is still three or more: the store holds this job blocked by its module's third failed run/);
});

test('round 3 N19, R25 ("An open job gets a notice at once and its earlier pass no longer counts"), design section 4 (a repeated run: "the job\'s last run holds that commit"): ready refuses a pass at the head that a later notice voids; a re-test at the same head covers the new row as a new run (the notice here is the full round\'s, which comes with no new shared commit)', async () => {
  const p = await product();
  jobBranch(p, 'orders');
  open(p.ctx, { _: [], module: 'orders' });
  commit(p.root, { 'src/orders/index.mjs': ORDERS.replace('a + b', 'b + a') }, 'orders: R2');
  push(p.ctx, { _: [] });
  assert.equal(testCmd(p.ctx, 1, { runner }), 0);
  const head = tipOn(p.root, 'job/orders.2');
  // a purpose that sends no notices, then one that does: the full round's whole-module notice reaches orders at the same
  // shared commit, so the job's head does not move (design "A full round")
  await p.post('/purposes', { purposes: [{ name: 'quiet', kind: 'refactoring', notices: false }, { name: 'loud', kind: 'default', notices: true }] });
  assert.equal((await p.post('/purposes/advance', { leaves: 0 })).full_round, true);
  assert.equal((await p.get('/job', { pr: '1' })).notices.length, 1);
  throwsSaying(() => ready(p.ctx, 1), /not marked ready: 1 notice\(s\) reached orders after the run at the head .*; run p4 test/);
  assert.equal((await p.get('/job', { pr: '1' })).ready, false);
  let ran = 0;
  assert.equal(testCmd(p.ctx, 1, { runner: (r, sc, o) => { ran++; return runner(r, sc, o); } }), 0);
  assert.equal(ran, 1, 'not taken as a repeat: the run covers the new row');
  const job = await p.get('/job', { pr: '1' });
  assert.deepEqual([job.run.commit, job.notices.length], [head, 0]);
  assert.equal(ready(p.ctx, 1), 0);
});

test('round 3 N21, process/decisions/job-tests.md point 1 (only "the tranche\'s own pull request into main"), scope.mjs decideScope: the tranche branch is read from the base\'s process.json, not from the pull request\'s own head', async () => {
  const p = await product();
  sh(p.root, ['fetch', '-q', 'origin', 'tranche']);
  sh(p.root, ['checkout', '-q', '-B', 'work/sneaky', 'FETCH_HEAD']);
  const cfg = JSON.parse(sh(p.root, ['show', 'HEAD:process.json']));
  commit(p.root, { 'process.json': `${JSON.stringify({ ...cfg, tranche_branch: 'work/sneaky' }, null, 2)}\n`, 'src/orders/index.mjs': ORDERS.replace('a + b', 'b + a') }, 'orders: a change naming its own branch the tranche');
  sh(p.root, ['push', '-q', 'origin', 'HEAD:refs/heads/work/sneaky']);
  const pr = p.gh.createPR('o/product', { head: 'work/sneaky', base: 'main', draft: true });
  // ready refuses without a run at its head (his "10. as recommended", audit N20), naming the scope it read
  const said = (() => { try { ready(p.ctx, pr.number); } catch (e) { return e.message; } return assert.fail('not refused'); })();
  assert.doesNotMatch(said, /the tranche's own pull request into main/);
  assert.match(said, /not marked ready: .*scope whole module/);
  assert.deepEqual(verdictOf(p, pr.number), [], 'no "none" is written');
});

test('audit round 2 (a told module with no uses rows), process/decisions/job-tests.md point 3 (on main: "the whole-module run is kept only as a defensive fallback where the module\'s uses file is missing or unreadable"): where the store holds no uses rows of a told module, no related list can be made and its whole tests run', async () => {
  const p = await product();
  jobBranch(p, 'orders');
  open(p.ctx, { _: [], module: 'orders' });
  const m1 = datesMerge(p);
  await p.post('/merge', { commit: m1, compared: p.c0, kind: 'other', changed: PARSE_DAY });
  assert.ok((await p.get('/job', { pr: '1' })).notices.length, 'orders is told');
  const keys = (await p.get('/rows', { module: 'orders' })).uses.map(([k]) => k);
  await p.post('/rows', { module: 'orders', uses: { del: keys } });
  p.out.length = 0;
  assert.equal(relatedCmd(p.ctx, 1), 0);
  assert.match(p.out.join('\n'), /related tests of orders for pull request 1: whole module, because the store holds no uses rows of orders, so no related list can be made/);
  assert.ok(p.out.some((l) => /test\/orders\/year\.test\.mjs/.test(l)), p.out.join('\n'));
});

// ---- the owner's fixes of 15 December 2026 ("build 1, 10, 17 and 25 as described") ----

test('process/decisions/round.md point 4 ("the module that handed it back is finished for the round"), his "1. as recommended", audit N23: a job closed unmerged hands its flaw back; open --module refuses the module in the same round, whatever other work it has, before GitHub is asked; ask says why it waits; after round open it is offered again', async () => {
  const p = await product();
  const id = (await p.post('/flaw', { module: 'orders', words: 'orders rounds the total' })).id;
  jobBranch(p, 'orders');
  assert.equal(open(p.ctx, { _: [], module: 'orders' }), 0);
  assert.equal(close(p.ctx, 1, {}), 0);
  const m = await p.get('/module', { name: 'orders' });
  assert.deepEqual([m.state, m.finished, m.requirements], ['finished for the round', true, ['R2']], 'its requirement does not override it');
  jobBranch(p, 'orders', 3);
  throwsSaying(() => open(p.ctx, { _: [], module: 'orders' }), /orders handed a flaw back in this round: it is finished for the round/);
  assert.equal(p.gh.s.prs.length, 1, 'no pull request is opened');
  p.out.length = 0;
  askCmd(p.ctx, { _: ['ahead'] });
  askCmd(p.ctx, { _: ['why', 'orders'] });
  const said = p.out.join('\n');
  assert.match(said, /finished for the round \(a job of it handed a flaw back in this round\): offered again when the next round opens: orders/);
  assert.match(said, new RegExp(`open flaw ${id}: orders rounds the total; handed back in this round, so orders is finished for the round`));
  roundOpenCmd(p.ctx, {});
  assert.equal((await p.get('/module', { name: 'orders' })).finished, false);
  assert.equal(open(p.ctx, { _: [], module: 'orders' }), 0);
  assert.deepEqual((await p.get('/job', { pr: '2' })).work.flaws, [id]);
});

test('his "10. as recommended" ("we don\'t rerun tests that might have already passed"), audit N20: ARCH\'s pull request that is not a job\'s: a second test at the same commit runs nothing after a pass and after a fail; ready refuses after a fail; the run the store keeps is gone after its merge and after a close', async () => {
  const p = await product();
  const work = (name, files) => {
    sh(p.root, ['fetch', '-q', 'origin', 'tranche']);
    sh(p.root, ['checkout', '-q', '-B', name, 'FETCH_HEAD']);
    commit(p.root, files, name);
    sh(p.root, ['push', '-q', 'origin', `HEAD:refs/heads/${name}`]);
    return p.gh.createPR(p.ctx.slug, { head: name, base: 'tranche', title: name, draft: true }).number;
  };
  let runs = 0;
  const counted = (root, scope, o) => { runs += 1; return runner(root, scope, o); };
  const kept = async (n) => (await p.get('/pr-run', { pr: String(n) })).run;
  // a pass, then the same commit again: nothing runs
  const a = work('work/total', { 'src/orders/index.mjs': `${ORDERS}// a note\nexport const one = 1;\n` });
  assert.equal(testCmd(p.ctx, a, { runner: counted }), 0);
  const head = p.gh.getPR(p.ctx.slug, a).head.sha;
  assert.deepEqual([runs, await kept(a)], [1, { commit: head, result: 'pass' }]);
  const verdicts = verdictOf(p, a).length;
  p.out.length = 0;
  assert.equal(testCmd(p.ctx, a, { runner: counted }), 0);
  assert.equal(runs, 1, 'nothing runs');
  assert.match(p.out.join('\n'), /the store holds a run of pull request \d+ at [0-9a-f]{10} already: pass; nothing is run again/);
  assert.equal(verdictOf(p, a).length, verdicts, 'the verdict is not rewritten');
  assert.equal(ready(p.ctx, a), 0);
  // its merge's step deletes the run kept
  await p.post('/merge', { commit: 'ma', compared: p.c0, pr: String(a), kind: 'other', changed: [] });
  assert.equal(await kept(a), null);
  // a fail, then the same commit again: nothing runs; ready refuses; close deletes the run kept
  sh(p.root, ['checkout', '-q', 'main']);
  const b = work('work/broken', { 'test/orders/year.test.mjs': "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\ntest('R1 fails', () => assert.equal(1, 2));\n" });
  assert.equal(testCmd(p.ctx, b, { runner: counted }), 1);
  assert.equal(runs, 2);
  assert.equal(testCmd(p.ctx, b, { runner: counted }), 1);
  assert.equal(runs, 2, 'nothing runs after a fail either');
  throwsSaying(() => ready(p.ctx, b), /not marked ready: the store's run of pull request \d+ at the head [0-9a-f]{10} is a fail/);
  assert.equal((await kept(b)).result, 'fail', 'ready wrote no none over the fail');
  // his "C: build as you're now recommending" (audit round 6 jobs new 2): closed, then reopened on GitHub at the same head,
  // the fail stands: test runs nothing and ready refuses; a run at a new commit replaces it
  const failHead = p.gh.getPR(p.ctx.slug, b).head.sha;
  assert.equal(close(p.ctx, b, {}), 0);
  assert.deepEqual(await kept(b), { commit: failHead, result: 'fail' }, 'the close keeps the run');
  p.gh.getPR(p.ctx.slug, b).state = 'open';
  assert.equal(testCmd(p.ctx, b, { runner: counted }), 1);
  assert.equal(runs, 2, 'nothing runs at the head of the fail');
  throwsSaying(() => ready(p.ctx, b), /not marked ready: the store's run of pull request \d+ at the head [0-9a-f]{10} is a fail/);
  commit(p.root, { 'test/orders/year.test.mjs': "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\ntest('R1 holds', () => assert.equal(1, 1));\n" }, 'fix');
  sh(p.root, ['push', '-q', 'origin', 'HEAD:refs/heads/work/broken']);
  assert.equal(testCmd(p.ctx, b, { runner: counted }), 0);
  assert.deepEqual(await kept(b), { commit: p.gh.getPR(p.ctx.slug, b).head.sha, result: 'pass' }, 'replaced at the new commit');
});

test('build-plan-redesign.md point 7 (the system does not run on a store not yet filled), audit round 6 jobs new 3: test and ready of a pull request that is not a job\'s say the fill comes first, and the store keeps no run', async () => {
  const name = `p${++seq}`;
  const root = makeRepo(files(S.url, name));
  sh(root, ['push', '-q', 'origin', 'main:refs/heads/tranche']);
  const gh = fakeGitHub();
  const plain = gh.getPR;
  gh.getPR = (slug, n) => { const x = plain(slug, n); if (x && x.state === 'open') x.head.sha = tipOn(root, x.head.ref) || x.head.sha; return x; };
  const { ctx } = ctxFor(root, gh, { role: 'arch' });
  sh(root, ['checkout', '-q', '-B', 'work/early', 'origin/tranche']);
  commit(root, { 'src/orders/early.mjs': 'export const e = 1;\n' }, 'early');
  sh(root, ['push', '-q', 'origin', 'HEAD:refs/heads/work/early']);
  const n = gh.createPR(ctx.slug, { head: 'work/early', base: 'tranche', title: 'early', draft: true }).number;
  let runs = 0;
  throwsSaying(() => testCmd(ctx, n, { runner: (...x) => { runs += 1; return runner(...x); } }), /the fill comes first/);
  throwsSaying(() => ready(ctx, n), /the fill comes first/);
  assert.equal(runs, 0);
  assert.equal((await S.get(name, '/pr-run', { pr: String(n) })).run, null);
  assert.equal(gh.s.prs[0].draft, true);
});

test('audit round 6 jobs new 4: where the store holds a pass or none at the head and the pull request is ready, a repeat test, and ready, ask GitHub for a run (draft, then ready again), storing nothing; a job\'s ready on a ready pull request too', async () => {
  const p = await product();
  sh(p.root, ['fetch', '-q', 'origin', 'tranche']);
  sh(p.root, ['checkout', '-q', '-B', 'work/note', 'FETCH_HEAD']);
  commit(p.root, { 'src/orders/note.mjs': 'export const note = 1;\n' }, 'note');
  sh(p.root, ['push', '-q', 'origin', 'HEAD:refs/heads/work/note']);
  const n = p.gh.createPR(p.ctx.slug, { head: 'work/note', base: 'tranche', title: 'note', draft: false }).number;
  assert.equal(testCmd(p.ctx, n, { runner }), 0);
  const asks = () => p.gh.s.calls.filter((c) => c[0] === 'draft' && c[1] === n).length;
  const before = asks();
  const kept = (await p.get('/pr-run', { pr: String(n) })).run;
  assert.equal(testCmd(p.ctx, n, { runner }), 0);
  assert.equal(asks(), before + 1, 'the repeat test asks for a run');
  assert.equal(p.gh.getPR(p.ctx.slug, n).draft, false);
  assert.equal(ready(p.ctx, n), 0);
  assert.equal(asks(), before + 2, 'ready on a ready pull request asks for a run');
  assert.deepEqual((await p.get('/pr-run', { pr: String(n) })).run, kept, 'nothing stored');
  // a job's
  sh(p.root, ['checkout', '-q', 'main']);
  jobBranch(p, 'orders');
  open(p.ctx, { _: [], module: 'orders' });
  commit(p.root, { 'src/orders/index.mjs': ORDERS.replace('a + b', 'b + a') }, 'orders: R2');
  push(p.ctx, { _: [] });
  const j = p.gh.s.prs.find((x) => x.head.ref === 'job/orders.2').number;
  testCmd(p.ctx, j, { runner });
  assert.equal(ready(p.ctx, j), 0);
  const jb = p.gh.s.calls.filter((c) => c[0] === 'draft' && c[1] === j).length;
  assert.equal(ready(p.ctx, j), 0);
  assert.equal(p.gh.s.calls.filter((c) => c[0] === 'draft' && c[1] === j).length, jb + 1);
});
