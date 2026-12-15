// A job's own commands on a product's store (tool/lib/build/jobs.mjs, jobtest.mjs; the design of 14 December 2026, section 3
// "Hand-out", "Push", "Test", "Told"; section 4 for repeats). Real paths: real git repositories with a bare origin, the fake
// GitHub of helpers.mjs, and the new store on workerd through Miniflare (service/lib/store-local.mjs), reached by the tool's
// own synchronous client (tool/lib/store.mjs). Each test names the requirement of process/build-management-design.md, or the
// finding of an audit (design section 8), it encodes.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readAll } from '../lib/mergeread.mjs';
import { runModules } from '../lib/scope.mjs';
import { git } from '../lib/util.mjs';
import { close, failedRuns, open, push, ready, results } from '../lib/build/jobs.mjs';
import { relatedCmd, testCmd } from '../lib/build/jobtest.mjs';
import { VERDICT_MARK } from '../lib/build/verdict.mjs';
import { parseBlock } from '../lib/github.mjs';
import { commit, config, ctxFor, fakeGitHub, makeRepo } from './helpers.mjs';

const repoRoot = fileURLToPath(new URL('../../', import.meta.url));
const served = existsSync(`${repoRoot}service/node_modules/miniflare`);
let S = null;
let seq = 0;
before(async () => {
  if (!served) return;
  const { startStore } = await import(pathToFileURL(`${repoRoot}service/lib/store-local.mjs`).href);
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
  const { settleAll } = await import(pathToFileURL(`${repoRoot}service/lib/store-local.mjs`).href);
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

test('26: open is refused while the stop stands, and no pull request is opened', { skip: !served }, async () => {
  const p = await product();
  jobBranch(p, 'orders');
  await p.post('/stop', { stopped: true, words: 'Decision: stop' });
  throwsSaying(() => open(p.ctx, { _: [], module: 'orders' }), /stop stands/);
  assert.equal(p.gh.s.prs.length, 0);
  await p.post('/stop', { stopped: false, words: 'Decision: go' });
  assert.equal(open(p.ctx, { _: [], module: 'orders' }), 0);
  assert.equal(p.gh.s.prs.length, 1);
});

test('Hand-out (44): open records the job with the store\'s work and prints it, no job block; a repeat opens nothing; 41: a replaced session is written on the row', { skip: !served }, async () => {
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

test('36: push sends only the rows that differ from the branch\'s rows the store holds, naming no shared commit, and shows preflight', { skip: !served }, async () => {
  const p = await product();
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

test('The job\'s own facts are on its row, not on GitHub: --blocked, --unblocked, --meaning, --same', { skip: !served }, async () => {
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

test('13, 14, 19: test takes in the newest shared code, sends its rows with that commit, runs once, records the run and the verdict; a pass deletes the notice rows it covered', { skip: !served }, async () => {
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

test('32: where the shared code holds a merge the store has not recorded, test stops and names it', { skip: !served }, async () => {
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

test('12, 25: a told job (its work only notices whose check failed) runs the related tests of its notice rows, not the whole module', { skip: !served }, async () => {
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

test('12: no running code changed and no notice waits: test runs nothing, and the verdict is none', { skip: !served }, async () => {
  const p = await product();
  jobBranch(p, 'orders');
  open(p.ctx, { _: [], module: 'orders' });
  commit(p.root, { 'src/orders/index.mjs': `// a comment only\n${ORDERS}` }, 'orders: a comment');
  push(p.ctx, { _: [] });
  assert.equal(testCmd(p.ctx, 1, { runner: (r, s, o) => { assert.equal(s.scope, 'nothing'); return runner(r, s, o); } }), 0);
  assert.deepEqual(verdictOf(p, 1).map((v) => v.result), ['none']);
});

test('7: test --provider records a failed run as the provider\'s, not counted; failed-runs reads the module\'s count', { skip: !served }, async () => {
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

test('12: ready marks a job ready only on a pass at its head, and the store records it; a pull request that is not a job\'s and needs no tests gets the verdict none', { skip: !served }, async () => {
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

test('25: close --nothing-to-change deletes the notice rows it names, with no test, and closes the job; a pull request closed outside the tool is recorded by close', { skip: !served }, async () => {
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

test('15: a version move brought onto the branch at a restart carries the pass to the new commit', { skip: !served }, async () => {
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

test('the owner\'s "Decision: A, allow the fix now" (conversion-purpose.md: "where ARCH names the correction in the conversion\'s work"): open --correction names it in a conversion\'s work, adds it once to an open one, shows it; refused for another job', { skip: !served }, async () => {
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
