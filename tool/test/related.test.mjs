import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { relatedList, noticePlaces } from '../lib/notice/related.mjs';
import { ITEM_CHARS, cutItem } from '../lib/noticestore.mjs';
import { relatedCmd } from '../lib/notify.mjs';
import { block } from '../lib/github.mjs';
import { JOB_MARK } from '../lib/round.mjs';
import { decideScope, runModules } from '../lib/scope.mjs';
import { git } from '../lib/util.mjs';
import { commit, config, ctxFor, fakeGitHub, makeRepo } from './helpers.mjs';

// A made-up told module, orders, which uses dates.
const entry = (name, uses = []) => ({ name, files: [`src/${name}/`], tests: [`test/${name}/`], public: [`src/${name}/index.mjs`], uses });
const INDEX = `import { parseDay } from '../dates/index.mjs';
import { total } from './sum.mjs';
/** @param {string} t */
export function dayOf(t) {
  return parseDay(t).n;
}
/** @param {number[]} xs */
export function bill(xs) {
  return total(xs);
}
export function plain() {
  return 1;
}
export function lonely() {
  return 2;
}
`;
const SUM = `/** @param {number[]} xs */
export function total(xs) {
  return xs.reduce((a, b) => a + b, 0);
}
`;
const APPLY = `/**
 * @param {(x: number) => number} f
 * @param {number} x
 */
export function apply(f, x) { return f(x); }
/** @param {number} x */
export function half(x) {
  return x / 2;
}
export const run2 = () => apply(half, 4);
`;
// orders' uses file, as its last job left it: parseDay used in dayOf, line 5 (and any more places given).
const usesFile = (...more) => ({ module: 'orders', written: { commit: 'x', tool: 'test' }, providers: ['dates'], outside: [], orderFaults: [], copies: [],
  uses: [{ provider: 'dates', item: 'parseDay', itemKind: 'function', type: 'call', route: 'direct', standard: true, where: [{ file: 'src/orders/index.mjs', side: 'code', line: 5, in: 'dayOf' }, ...more] }] });
const t = (imp, body) => `import { test } from 'node:test';\nimport { ${imp} } from '../../src/orders/${imp === 'run2' ? 'apply' : 'index'}.mjs';\ntest('it', () => { ${body}; });\n`;
const product = () => ({
  'process.json': config({ language_reader: { name: 'typescript', version: '5.6.3', source: ['**/*.mjs'] } }),
  'process/modules/order.txt': 'dates\norders\n',
  'process/modules/dates.json': entry('dates'),
  'process/modules/orders.json': entry('orders', ['dates']),
  'process/modules/orders.uses.json': usesFile(),
  'src/dates/index.mjs': '/** @param {string} s */\nexport function parseDay(s) { return { n: Number(s) }; }\n',
  'src/orders/index.mjs': INDEX,
  'src/orders/sum.mjs': SUM,
  'src/orders/apply.mjs': APPLY,
  'test/orders/day.test.mjs': t('dayOf', "dayOf('1')"),
  'test/orders/bill.test.mjs': t('bill', 'bill([1])'),
  'test/orders/plain.test.mjs': t('plain', 'plain()'),
  'test/orders/apply.test.mjs': t('run2', 'run2()'),
  'test/orders/walk/internal/day.test.mjs': t('dayOf', "dayOf('2')").replace('../../src', '../../../../src'),
});

// GitHub's merge of a job branch into the tranche, checked out, as the run sees it.
function merged(files, branch = 'job/orders/2') {
  const root = makeRepo(product());
  const base = git(['rev-parse', 'HEAD'], { cwd: root });
  git(['checkout', '-q', '-b', branch], { cwd: root });
  commit(root, files);
  git(['checkout', '-q', '--detach', base], { cwd: root });
  git(['merge', '-q', '--no-ff', '--no-edit', branch], { cwd: root });
  return { root, base };
}
const list = (root, base, notices) => relatedList({ dir: root, gitRoot: root, base, after: 'HEAD', module: 'orders', notices });
const files = (r) => Object.fromEntries(r.files.map((f) => [f.file, f.reasons]));
// A notice of a change to dates' parseDay (the places are the told module's own uses rows').
const place = () => [{ from: 'dates', merged: 4, items: ['parseDay'], line: 'dates parseDay: bound changed' }];
const HOLDS = 'holds a place its uses file names for a changed item';
const REACHES = 'reaches a piece that holds a place its uses file names for a changed item';

test('a test file that reaches a place its uses file names for a changed item is related; one that holds a place is related; the rest are left out', () => {
  const { root, base } = merged({ 'process/modules/orders.uses.json': usesFile({ file: 'test/orders/plain.test.mjs', side: 'test', line: 3, test: 'it' }) });
  // The uses file names every place, not only the first six a notice carries.
  const r = list(root, base, place('src/orders/index.mjs:5'));
  assert.deepEqual(files(r), {
    'test/orders/day.test.mjs': [REACHES],
    'test/orders/plain.test.mjs': [HOLDS],
  });
  assert.deepEqual(r.leftOut, ['test/orders/apply.test.mjs', 'test/orders/bill.test.mjs']);
});

test('the uses file of the merged result gives the places as they stand now; where it no longer names the item, the whole module runs', () => {
  // The job put two lines above dayOf, and its push rewrote its uses file: the place is now line 7, still in dayOf.
  const moved = usesFile();
  moved.uses[0].where[0].line = 7;
  const a = merged({ 'src/orders/index.mjs': `// one\n// two\n${INDEX}`, 'process/modules/orders.uses.json': moved });
  const r = list(a.root, a.base, place('src/orders/index.mjs:5'));
  // (The two new lines are comments: a line whose change is comments or layout only is not a changed line, so no test
  // file reaches a changed line.)
  assert.deepEqual(files(r)['test/orders/day.test.mjs'], [REACHES]);
  assert.equal(files(r)['test/orders/plain.test.mjs'], undefined);
  // Its uses file names parseDay nowhere now: nothing says which tests touch the change, so the whole module runs
  const gone = { ...usesFile(), uses: [] };
  const b = merged({ 'src/orders/index.mjs': `// one\n// two\n${INDEX}`, 'process/modules/orders.uses.json': gone });
  assert.equal(list(b.root, b.base, place()).whole, true);
  // two lines of code above it: top-level code of index.mjs, which runs on import, so every test file importing it
  // reaches a changed line
  const c = merged({ 'src/orders/index.mjs': `const one = 1;\nconst two = one;\n${INDEX}`, 'process/modules/orders.uses.json': moved });
  const rc = list(c.root, c.base, place('src/orders/index.mjs:5'));
  assert.deepEqual(files(rc)['test/orders/day.test.mjs'], [REACHES, 'reaches a piece with a line this pull request changed']);
  assert.deepEqual(files(rc)['test/orders/plain.test.mjs'], ['reaches a piece with a line this pull request changed']);
});

test('a line whose change is comments or layout only is not a changed line; a test file changed only so is not changed', () => {
  const { root, base } = merged({
    'src/orders/sum.mjs': SUM.replace('/** @param {number[]} xs */', '/** @param {number[]} xs the amounts, in cents */').replace('a + b, 0', 'a  +  b,  0'),
    'test/orders/plain.test.mjs': `// plain, once\n${t('plain', 'plain()')}`,
  });
  assert.deepEqual(list(root, base, []).files, []);
});

test('a test file that reaches a changed line, or was itself added or changed, is related', () => {
  const { root, base } = merged({
    'src/orders/sum.mjs': SUM.replace('a + b, 0', 'b + a, 0'),
    'test/orders/plain.test.mjs': t('plain', 'plain(); plain()'),
    'test/orders/new.test.mjs': t('lonely', 'lonely()'),
  });
  const r = list(root, base, []);
  assert.deepEqual(files(r), {
    'test/orders/bill.test.mjs': ['reaches a piece with a line this pull request changed'],
    'test/orders/new.test.mjs': ['added or changed by this pull request'],
    'test/orders/plain.test.mjs': ['added or changed by this pull request'],
  });
});

test('step 1: a needed piece handed on as a value: every test file whose imports lead to its file', () => {
  const { root, base } = merged({ 'src/orders/apply.mjs': APPLY.replace('x / 2', 'x * 0.5') });
  const r = list(root, base, []);
  assert.deepEqual(Object.keys(files(r)), ['test/orders/apply.test.mjs']);
  assert.match(files(r)['test/orders/apply.test.mjs'][0], /^lost the thread, step 1: its imports lead to src\/orders\/apply\.mjs, whose piece at line 7 is named at src\/orders\/apply\.mjs:10/);
});

test('step 2: a test file with an import the reader cannot resolve is related', () => {
  const { root, base } = merged({
    'test/orders/odd.test.mjs': "import { x } from './nowhere.mjs';\nx();\n",
    'test/orders/later.test.mjs': 'const n = "./a.mjs";\nawait import(n);\n',
  });
  git(['commit', '-q', '--allow-empty', '-m', 'x'], { cwd: root });
  // The two files are new, so they are related anyway: ask about the merged result as the base too.
  const r = list(root, 'HEAD', []);
  assert.deepEqual(files(r), {
    'test/orders/later.test.mjs': ['lost the thread, step 2: an import the reader cannot resolve: import() of a computed name at test/orders/later.test.mjs:2'],
    'test/orders/odd.test.mjs': ['lost the thread, step 2: an import the reader cannot resolve: ./nowhere.mjs at test/orders/odd.test.mjs:1'],
  });
});

test('the whole module: uses rows that name nothing the notice names, or a module with no uses file yet; walk folders are never in the list', () => {
  const { root, base } = merged({ 'README.md': 'x\n' });
  const all = ['test/orders/apply.test.mjs', 'test/orders/bill.test.mjs', 'test/orders/day.test.mjs', 'test/orders/plain.test.mjs'];
  const r = list(root, base, [{ from: 'dates', merged: 4, items: ['formatDay'] }]);
  assert.equal(r.whole, true);
  assert.deepEqual(r.files.map((f) => f.file), all);
  assert.deepEqual(r.files[0].reasons, ['the whole module: its uses rows name nothing the notice from dates names']);
  assert.equal(r.files.some((f) => /walk/.test(f.file)), false);
  // a notice written before 14 Dec 2026 names no items: every use of its provider picks the tests
  assert.deepEqual(files(list(root, base, [{ from: 'dates', merged: 4 }]))['test/orders/day.test.mjs'], [REACHES]);
  // a mock is a use: its places pick the tests that mock the member, not the whole module
  const mocked = merged({ 'process/modules/orders.uses.json': { ...usesFile(), uses: [{ provider: 'dates', item: 'parseDay', itemKind: 'function', type: 'mock', route: 'direct', standard: true, where: [{ file: 'test/orders/apply.test.mjs', side: 'test', line: 3, test: 'orders > applies a price' }] }] } });
  const mock = list(mocked.root, mocked.base, place());
  assert.equal(mock.whole, false);
  assert.deepEqual(mock.files.map((f) => f.file), ['test/orders/apply.test.mjs']);
  assert.match(mock.files[0].reasons[0], /holds a place/);
  const none = merged({ 'process/modules/orders.uses.json': 'not json' });
  const n = list(none.root, none.base, place('src/orders/index.mjs:5'));
  assert.deepEqual(n.files.map((f) => f.file), all);
  assert.match(n.files[0].reasons[0], /^the whole module: orders has no uses file yet/);
});

const told = (notices) => ({ module: 'orders', work: ['notice from dates (pull request 4)'], kind: 'told', notices });
const scopeOf = (root, base, jobBlock) => decideScope(root, { base, baseRef: 'tranche', branch: 'job/orders/2', draft: false, jobBlock });

test('decideScope: a told job runs its related list; an ordinary one, or one with no job block, its whole module', () => {
  const { root, base } = merged({ 'src/orders/sum.mjs': SUM.replace('a + b, 0', 'b + a, 0') });
  const s = scopeOf(root, base, told(place('src/orders/index.mjs:5')));
  assert.equal(s.scope, 'related');
  assert.deepEqual(s.modules.map((m) => [m.name, m.files, m.left_out]), [['orders', ['test/orders/bill.test.mjs', 'test/orders/day.test.mjs'], ['test/orders/apply.test.mjs', 'test/orders/plain.test.mjs']]]);
  assert.deepEqual(s.modules[0].related.map((r) => r.reasons), [['reaches a piece with a line this pull request changed'], [REACHES]]);
  const o = scopeOf(root, base, { ...told(place('src/orders/index.mjs:5')), kind: 'ordinary' });
  assert.equal(o.scope, 'whole module');
  assert.match(o.why, /its job block says ordinary/);
  assert.equal(o.modules[0].files.length, 4);
  assert.match(scopeOf(root, base, null).why, /no job block was read/);
});

test('decideScope: an empty related list passes at once and says so', () => {
  // The told job changed a line of lonely, which no test reaches, and its notices name nothing it holds.
  const { root, base } = merged({ 'src/orders/index.mjs': INDEX.replace('return 2;', 'return 3;') });
  const s = scopeOf(root, base, told([]));
  assert.equal(s.scope, 'nothing');
  assert.match(s.why, /told job of orders, and its related list is empty: it passes at once/);
  assert.equal(s.left_out.length, 4);
});

test('the related scope gives each related file\'s rule and the files left out, and runs only the related files', () => {
  const { root, base } = merged({ 'src/orders/sum.mjs': SUM.replace('a + b, 0', 'b + a, 0') });
  const s = scopeOf(root, base, told([]));
  assert.equal(s.scope, 'related');
  assert.deepEqual(s.modules[0].related, [{ file: 'test/orders/bill.test.mjs', reasons: ['reaches a piece with a line this pull request changed'] }]);
  assert.deepEqual(s.modules[0].left_out, ['test/orders/apply.test.mjs', 'test/orders/day.test.mjs', 'test/orders/plain.test.mjs']);
  const [r] = runModules(root, s, { check: () => ({ code: 0, stdout: '', stderr: '' }) });
  assert.equal(r.ok, true);
  assert.deepEqual(r.files, ['test/orders/bill.test.mjs']);
});

test('related <pr> lists the same from the session, from the merged result of the pull request, and runs nothing', () => {
  const root = makeRepo(product());
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  git(['checkout', '-q', '-b', 'job/orders/2'], { cwd: root });
  commit(root, { 'src/orders/sum.mjs': SUM.replace('a + b, 0', 'b + a, 0') });
  git(['push', '-q', 'origin', 'job/orders/2'], { cwd: root });
  git(['checkout', '-q', 'main'], { cwd: root });
  const gh = fakeGitHub();
  const pr = gh.createPR('o/product', { head: 'job/orders/2', base: 'tranche', draft: false });
  gh.addComment('o/product', pr.number, block(JOB_MARK, told(place('src/orders/index.mjs:5'))));
  const { ctx, out } = ctxFor(root, gh);
  assert.equal(relatedCmd(ctx, pr.number), 0);
  const text = out.join('\n');
  assert.match(text, /^related tests of orders for pull request 1: job\/orders\/2 at [0-9a-f]{10} merged into tranche at [0-9a-f]{10}/);
  assert.match(text, /\n {2}test\/orders\/bill\.test\.mjs: reaches a piece with a line this pull request changed\n {2}test\/orders\/day\.test\.mjs: reaches a piece that holds a place its uses file names for a changed item\n {2}left out: test\/orders\/apply\.test\.mjs, test\/orders\/plain\.test\.mjs$/);
  assert.equal(git(['status', '--porcelain'], { cwd: root }), '');
  assert.equal(git(['branch', '--show-current'], { cwd: root }), 'main');
  // An ordinary job has no related list.
  gh.s.comments[0].body = block(JOB_MARK, { ...told([]), kind: 'ordinary' });
  out.length = 0;
  relatedCmd(ctx, pr.number);
  assert.match(out.join('\n'), /an ordinary job of orders: the required run runs its whole module/);
  void join;
});

test('the shim reads the job block, the job\'s record and the test record with its read-only token, and widens no permission', async () => {
  const { readFileSync } = await import('node:fs');
  const wf = readFileSync(new URL('../../shims/module-tests.yml', import.meta.url), 'utf8');
  assert.deepEqual(wf.match(/^\s*permissions:\n(\s+\w[\w-]*: \w+\n)+/gm).map((x) => x.replace(/\s+/g, ' ').trim()), ['permissions: contents: read', 'permissions: contents: read']);
  assert.match(wf, /- name: the job block, the job's record and the test record\n[\s\S]*case "\$HEAD_REF" in job\/\*\)\n\s*read_mark process4-job "[^\n]*\n\s*read_mark process4-job-record "[\s\S]*read_mark process4-test-record /);
  assert.match(wf, /--job-block "\$RUNNER_TEMP\/job-block\.txt" --job-record "\$RUNNER_TEMP\/job-record\.txt" --test-record "\$RUNNER_TEMP\/test-record\.txt"/);
  // the one job keeps the name of the required check, and no trigger runs with the base's rights
  assert.match(wf, /^jobs:\n {2}module-tests:\n/m);
  assert.doesNotMatch(wf, /pull_request_target/);
});

test('an item name the notice cut for its length (a long type in it) still finds its uses rows, by its start', () => {
  const long = `Box<${'x'.repeat(900)}>`;
  const cut = cutItem(long);
  assert.ok(cut.length === ITEM_CHARS + 1 && cut.endsWith('…'));
  assert.equal(cutItem(long), cut, 'the same name, the same text');
  const f = { uses: [{ provider: 'dates', item: long, where: [{ file: 'src/orders/index.mjs', line: 5 }] }], outside: [], orderFaults: [], copies: [] };
  assert.deepEqual(noticePlaces(f, [{ from: 'dates', merged: 4, items: [cut] }]), { at: [{ file: 'src/orders/index.mjs', line: 5 }], none: [] });
});
