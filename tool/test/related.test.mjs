import assert from 'node:assert/strict';
import { test } from 'node:test';
import { relatedList } from '../lib/notice/related.mjs';
import { git } from '../lib/util.mjs';
import { commit, config, makeRepo } from './helpers.mjs';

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
const list = (root, base, uses) => relatedList({ dir: root, gitRoot: root, base, after: 'HEAD', module: 'orders', uses });
const files = (r) => Object.fromEntries(r.files.map((f) => [f.file, f.reasons]));
// A notice's reason: the changed item and the first places the notice named.
const place = (...at) => [{ module: 'dates', item: 'parseDay', found: 'means', changes: ['bound changed'], why: null,
  route: 'direct', places: at }];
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

test('the uses file of the merged result gives the places as they stand now; where it no longer names the item, the notice\'s places are followed from the base', () => {
  // The job put two lines above dayOf, and its push rewrote its uses file: the place is now line 7, still in dayOf.
  const moved = usesFile();
  moved.uses[0].where[0].line = 7;
  const a = merged({ 'src/orders/index.mjs': `// one\n// two\n${INDEX}`, 'process/modules/orders.uses.json': moved });
  const r = list(a.root, a.base, place('src/orders/index.mjs:5'));
  // (The two new lines are comments: a line whose change is comments or layout only is not a changed line, so no test
  // file reaches a changed line.)
  assert.deepEqual(files(r)['test/orders/day.test.mjs'], [REACHES]);
  assert.equal(files(r)['test/orders/plain.test.mjs'], undefined);
  // Its uses file names parseDay nowhere now: the notice's place, line 5 in the base, is line 7 in the merged result.
  const gone = { ...usesFile(), uses: [] };
  const b = merged({ 'src/orders/index.mjs': `// one\n// two\n${INDEX}`, 'process/modules/orders.uses.json': gone });
  assert.deepEqual(files(list(b.root, b.base, place('src/orders/index.mjs:5')))['test/orders/day.test.mjs'], [REACHES]);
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

test('design part 2 §7 (a told job runs "each [test file] ... holding a place the notice names"): a notice of a module named by a place outside the standard or an order fault relates the tests that reach those places, not the whole module', () => {
  const { root, base } = merged({ 'src/orders/x.mjs': 'export const x = 1;\n' });
  const withPlaces = { ...usesFile(), outside: [{ rule: 'S4', file: 'src/orders/sum.mjs', side: 'code', line: 3, mayRefer: ['dates'], waitsOn: 'x', tests: [] }], orderFaults: [{ provider: 'dates', item: 'later', file: 'src/orders/apply.mjs', side: 'code', line: 7, in: 'half' }] };
  commit(root, { 'process/modules/orders.uses.json': withPlaces });
  const r = list(root, base, [{ module: 'dates', item: '', places: [] }]);
  assert.deepEqual(Object.keys(files(r)).sort(), ['test/orders/apply.test.mjs', 'test/orders/bill.test.mjs']);
  assert.equal(r.whole, false);
});
