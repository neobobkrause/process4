// Who a change tells (design part 2, section 7), as the tool builds it: a provider's error or channel taken in by a
// middle module's item, which tells no one; a constant's value; a test that mocks a provider's member; packages and the host; a module with
// no uses file that reaches a provider by a path, or where the tool cannot tell; the mechanical edit; and an item the
// pull request records as keeping its domain and range.
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { listingOf, notifyCmd } from '../lib/notify.mjs';
import { notice, noticeText } from '../lib/notice/notice.mjs';
import { check } from '../lib/notice/check.mjs';
import { loadTree } from '../lib/notice/model.mjs';
import { block } from '../lib/github.mjs';
import { MEANING_MARK } from '../lib/round.mjs';
import { create } from '../lib/state.mjs';
import { TEST_MARK } from '../lib/testrecord.mjs';
import { git } from '../lib/util.mjs';
import { commit, config, converted, ctxFor, fakeGitHub, makeRepo, write } from './helpers.mjs';

// GitHub in memory, each module's conversion merged before the test began: each may be told (the owner's decision A).
const convertedGitHub = () => { const gh = fakeGitHub(); converted(gh, ['dates', 'orders', 'report']); return gh; };
import { withUsesFiles } from './usesfiles.mjs';

const entry = (name, over = {}) => ({ name, files: [`src/${name}/`], tests: [`test/${name}/`], public: [`src/${name}/index.mjs`], ...over });
const DATES = (extra = '') => `/**
 * @param {string} text
 * @returns {number}
 */
export function parseDay(text) {${extra} return Number(text); }
/** @param {number} n @returns {string} */
export function formatDay(n) { return String(n); }
`;
// orders calls parseDay where its errors are not caught; report uses only orders.
const ORDERS = `import { parseDay } from '../dates/index.mjs';
/** @param {string} t @returns {number} */
export function orderDay(t) { return parseDay(t) + 1; }
/** @param {string} t @returns {number} */
export function safeDay(t) { try { return parseDay(t); } catch { return 0; } }
`;
const REPORT = `import { orderDay, safeDay } from '../orders/index.mjs';
/** @returns {number} */
export const first = () => orderDay('1');
/** @returns {number} */
export const second = () => safeDay('2');
`;
const files = (over = {}) => ({
  'process.json': config({ language_reader: { name: 'typescript', version: '5.6.3', source: ['**/*.mjs'] } }),
  'process/modules/order.txt': 'dates\norders\nreport\n',
  'process/modules/dates.json': entry('dates'),
  'process/modules/orders.json': entry('orders'),
  'process/modules/report.json': entry('report'),
  'src/dates/index.mjs': DATES(),
  'src/orders/index.mjs': ORDERS,
  'src/report/index.mjs': REPORT,
  ...over,
});
const sides = (before, after) => {
  const b = mkdtempSync(join(tmpdir(), 'p4-who-')), a = mkdtempSync(join(tmpdir(), 'p4-who-'));
  write(b, before);
  write(a, after);
  return [b, a];
};

test('a provider\'s error or channel taken in by a later module\'s item makes no item changed; the uses file still records it', () => {
  const f = withUsesFiles(files({
    'process/modules/order.txt': 'dates\norders\nreport\nfar\n',
    'process/modules/far.json': entry('far'),
    'src/report/index.mjs': `${REPORT}/** @returns {number} */\nexport const both = () => first() + 1;\n`,
    'src/far/index.mjs': "import { both } from '../report/index.mjs';\n/** @returns {number} */\nexport const f = () => both();\n",
  }));
  // The uses file records what each of the module's own items takes in: orderDay can pass parseDay's errors on;
  // safeDay catches them, so takes in only its channels.
  const takes = f['process/modules/orders.uses.json'].takesIn;
  assert.deepEqual(takes, [
    { item: 'orderDay', provider: 'dates', providerItem: 'parseDay', part: 'channels' },
    { item: 'orderDay', provider: 'dates', providerItem: 'parseDay', part: 'errors' },
    { item: 'safeDay', provider: 'dates', providerItem: 'parseDay', part: 'channels' },
  ]);
  // Only a change of an item's stated types or bounds tells (the owner's decision of 26 November): a new error, or a
  // channel, of parseDay changes no item, here or in a later module.
  for (const extra of [" if (!text) throw new RangeError('empty');", " console.error('parsing');"]) {
    const [b, a] = sides(f, { ...f, 'src/dates/index.mjs': DATES(extra) });
    const r = notice(b, a, 'dates');
    assert.deepEqual(r.changed, [], extra);
    assert.deepEqual(r.told, [], extra);
  }
  // its stated type still tells its users
  const [b, a] = sides(f, { ...f, 'src/dates/index.mjs': DATES().replace('@returns {number}', '@returns {number | null}') });
  assert.deepEqual(notice(b, a, 'dates').told.map((t) => t.user), ['orders']);
});

test('a constant\'s value within its stated type tells no one; with no stated type, the value is its type and tells', () => {
  const p = (v, typed = false) => `${typed ? '/** @type {number} */\n' : ''}export const LIMIT = ${v};\n`;
  const f = (src) => withUsesFiles(files({ 'src/dates/index.mjs': `${DATES()}${src}`, 'src/orders/index.mjs': `${ORDERS}import { LIMIT } from '../dates/index.mjs';\n/** @returns {number} */\nexport const most = () => LIMIT;\n` }));
  const run = (bv, av, typed) => {
    const before = f(p(bv, typed));
    const [b, a] = sides(before, { ...before, 'src/dates/index.mjs': `${DATES()}${p(av, typed)}` });
    return notice(b, a, 'dates');
  };
  const plain = run(5, 6);
  assert.deepEqual(plain.changed.map((c) => `${c.item}: ${c.changes}`), ['LIMIT: hands back differently']);
  assert.match(plain.changed[0].words, /hands back differently: 5 -> 6/);
  // a changed stated type tells only where the user's uses no longer type-check (the owner's decision 1 of 7 Dec
  // 2026): orders hands LIMIT back as a number, which 6 still is
  assert.deepEqual(plain.told, []);
  assert.deepEqual(plain.stillTypeChecks.map((x) => `${x.user} ${x.item}`), ['orders LIMIT']);
  // a use that holds the value as 5 no longer type-checks against 6: told
  const held = f(p(5));
  held['src/orders/index.mjs'] += '/** @type {5} */\nexport const five = LIMIT;\n';
  const [hb, ha] = sides(withUsesFiles(held), { ...withUsesFiles(held), 'src/dates/index.mjs': `${DATES()}${p(6)}` });
  const told = notice(hb, ha, 'dates');
  assert.deepEqual(told.told.map((t) => t.user), ['orders']);
  assert.match(told.told[0].reasons[0].typeError, /^src\/orders\/index\.mjs:\d+ TS2322/);
  const typed = run(5, 6, true);
  assert.deepEqual(typed.changed, []);
  assert.deepEqual(typed.told, []);
  // written otherwise, the same value: its code is the same
  assert.deepEqual(run('5', '(5)', true).changed, []);
});

test('describing tells no one only where the item\'s code is unchanged', () => {
  const RAW = (body) => `\nexport function raw(x) { ${body} }\n`;
  const STATED = (body) => `\n/** @param {string} x @returns {string} */\nexport function raw(x) { ${body} }\n`;
  const f = withUsesFiles(files({ 'src/dates/index.mjs': DATES() + RAW('return x;'), 'src/orders/index.mjs': `${ORDERS}import { raw } from '../dates/index.mjs';\n/** @returns {unknown} */\nexport const r = () => raw('a');\n` }));
  const [b, a] = sides(f, { ...f, 'src/dates/index.mjs': DATES() + STATED('return x;') });
  assert.deepEqual(notice(b, a, 'dates').changed, []);
  const [b2, a2] = sides(f, { ...f, 'src/dates/index.mjs': DATES() + STATED("return x + '';") });
  assert.deepEqual(notice(b2, a2, 'dates').changed.map((c) => `${c.item}: ${c.changes}`), ['raw: cannot stand in,hands back differently']);
  // at the module's conversion, describing with the code changed still tells no one
  assert.deepEqual(notice(b2, a2, 'dates', { conversion: true }).changed, []);
  // a stated unknown made specific is describing too: no change where the code is unchanged
  const UNKNOWN = (body) => `\n/** @param {unknown} x @returns {unknown} */\nexport function raw(x) { ${body} }\n`;
  const g = withUsesFiles(files({ 'src/dates/index.mjs': DATES() + UNKNOWN('return x;'), 'src/orders/index.mjs': `${ORDERS}import { raw } from '../dates/index.mjs';\n/** @returns {unknown} */\nexport const r = () => raw('a');\n` }));
  const [b3, a3] = sides(g, { ...g, 'src/dates/index.mjs': DATES() + STATED('return x;') });
  assert.deepEqual(notice(b3, a3, 'dates').changed, []);
  const [b4, a4] = sides(g, { ...g, 'src/dates/index.mjs': DATES() + STATED("return x + '';") });
  assert.deepEqual(notice(b4, a4, 'dates', { typeCheck: false }).told.map((t) => t.user), ['orders']);
  // orders passes raw text and hands its answer back as unknown: its uses still type-check (the owner's decision 1 of 7
  // Dec 2026), so it is not told
  assert.deepEqual(notice(b4, a4, 'dates').told, []);
});

// civicsmith, 26 Nov 2026: a conversion that only stated types took away an item's "implicitly has an 'any' type" while a
// type error its code had before stayed; the list of errors differed, the item counted as changed, and every module
// importing the provider with no uses file was told.
test('a type error the code had before and still has, its code the same, is no change; a new one is; the code changed while it has the same one is not', () => {
  const RAW = (body) => `\nexport function shout(p) { const n = 1; ${body} }\n`;
  const STATED = (body) => `\n/** @param {string} p @returns {string} */\nexport function shout(p) { const n = 1; ${body} }\n`;
  const user = `${ORDERS}import { shout } from '../dates/index.mjs';\n/** @returns {unknown} */\nexport const s = () => shout('a');\n`;
  const f = withUsesFiles(files({
    'process/modules/order.txt': 'dates\norders\nreport\nlate\n', 'process/modules/late.json': entry('late'),
    'src/dates/index.mjs': DATES() + RAW('return n.toUpperCase() + p;'), 'src/orders/index.mjs': user,
    'src/late/index.mjs': "import { shout } from '../dates/index.mjs';\nexport const t = () => shout('b');\n",
  }));
  delete f['process/modules/late.uses.json'];
  const [b, a] = sides(f, { ...f, 'src/dates/index.mjs': DATES() + STATED('return n.toUpperCase() + p;') });
  const conv = notice(b, a, 'dates', { conversion: true });
  assert.deepEqual(conv.changed, []);
  assert.deepEqual(conv.told, []);
  // a type error the stated types bring: a change, told as any (late, with no uses file, by point 3)
  const [b2, a2] = sides(f, { ...f, 'src/dates/index.mjs': DATES() + STATED('return n.toUpperCase() + p;').replace('{string} p', '{number} p').replace(' + p;', ' + p.trim();') });
  const two = notice(b2, a2, 'dates', { conversion: true });
  assert.deepEqual(two.changed.map((c) => `${c.item}: ${c.changes}`), ['shout: type error in its code']);
  assert.deepEqual(two.told.map((t) => t.user), ['orders', 'late']);
  // the code changed while it has the same one: no stated type changed (the owner's decision of 26 November)
  const [b3, a3] = sides(f, { ...f, 'src/dates/index.mjs': DATES() + STATED("return n.toUpperCase() + p + '!';") });
  assert.deepEqual(notice(b3, a3, 'dates', { conversion: true }).changed, []);
});

// civicsmith, 26 Nov 2026: a conversion that stated an early provider's types and added a bound line told its users of
// the bound, and each reason's before and after also carried what it accepts and hands back, written out in full,
// though stating them only describes the item (no change, design part 2, section 7).
test('a reason\'s before and after hold only the parts that changed: a part only described is left out of them', () => {
  const KIND = (bound) => `/**\n * @typedef {Object} Span\n * @property {number} from\n * @property {number} to\n${bound ? ` * @bound to: ${bound}\n` : ''} */\n`;
  const RAW = '\nexport function spanOf(x) { return x; }\n';
  const STATED = '\n/** @param {Span} x @returns {Span} */\nexport function spanOf(x) { return x; }\n';
  const STATED_N = '\n/** @param {Span} x @returns {number} */\nexport function spanOf(x) { return x.to; }\n';
  const user = `${ORDERS}import { spanOf } from '../dates/index.mjs';\n/** @returns {unknown} */\nexport const s = () => spanOf({ from: 1, to: 2 });\n`;
  const f = withUsesFiles(files({ 'src/dates/index.mjs': DATES() + KIND() + RAW, 'src/orders/index.mjs': user }));
  const reasonOf = (r) => r.told.find((t) => t.user === 'orders').reasons.find((x) => x.item === 'spanOf');
  // at the conversion: what spanOf accepts and hands back is only described; its bound changed
  const [b, a] = sides(f, { ...f, 'src/dates/index.mjs': DATES() + KIND('at most 99') + STATED });
  const conv = notice(b, a, 'dates', { conversion: true });
  assert.deepEqual(conv.changed.find((c) => c.item === 'spanOf').changes, ['bound changed']);
  assert.deepEqual(reasonOf(conv).before, { bounds: null });
  assert.deepEqual(reasonOf(conv).after, { bounds: ['to: at most 99'] });
  // the same where the code is unchanged and the merge is no conversion: describing is no change there either
  const plain = notice(b, a, 'dates');
  assert.deepEqual(Object.keys(reasonOf(plain).after), ['bounds']);
  // a part that changed besides describing is kept, as it was and is: it handed back text, and now a number
  const g = withUsesFiles(files({ 'src/dates/index.mjs': DATES() + KIND() + RAW.replace('return x;', 'return String(x);'), 'src/orders/index.mjs': user }));
  const [b2, a2] = sides(g, { ...g, 'src/dates/index.mjs': DATES() + KIND('at most 99') + STATED_N });
  const r2 = reasonOf(notice(b2, a2, 'dates', { conversion: true }));
  assert.deepEqual(r2.changes, ['hands back differently', 'bound changed']);
  assert.deepEqual(r2.before, { handsBack: 'string', bounds: null });
  assert.deepEqual(r2.after, { handsBack: 'number', bounds: ['to: at most 99'] });
});

test('at a conversion only describing tells no one: an item removed tells as always; a constant\'s value within its type tells no one (E4)', () => {
  const f = withUsesFiles(files({
    'src/dates/index.mjs': `${DATES()}/** @type {number} */\nexport const LIMIT = 5;\n/** @returns {number} */\nexport function gone() { return 1; }\n`,
    'src/orders/index.mjs': `${ORDERS}import { LIMIT, gone } from '../dates/index.mjs';\n/** @returns {number} */\nexport const most = () => LIMIT + gone();\n`,
  }));
  const [b, a] = sides(f, { ...f, 'src/dates/index.mjs': `${DATES()}/** @type {number} */\nexport const LIMIT = 6;\n` });
  const r = notice(b, a, 'dates', { conversion: true });
  assert.deepEqual(r.changed.map((c) => `${c.item}: ${c.changes} ${c.tells}`), ['gone: removed true']);
  assert.deepEqual(r.told.map((t) => [t.user, t.reasons.map((x) => x.item)]), [['orders', ['gone']]]);
  // the same at no conversion
  assert.deepEqual(notice(b, a, 'dates').told.map((t) => t.user), ['orders']);
});

test('a test that mocks a provider\'s member is told only when the mocked member\'s interface changed (the Group 1-6 fold, G2)', () => {
  const f = withUsesFiles(files({
    'test/orders/index.test.mjs': `import { mock, test } from 'node:test';
import * as dates from '../../src/dates/index.mjs';
import { orderDay } from '../../src/orders/index.mjs';
test('orders > a day', () => { mock.method(dates, 'parseDay', () => 2); orderDay('1'); });
`,
  }));
  const mocks = f['process/modules/orders.uses.json'].uses.filter((u) => u.type === 'mock');
  assert.deepEqual(mocks.map((u) => [u.provider, u.item, u.where.map((w) => w.test)]), [['dates', 'parseDay', [['orders > a day']].flat()]]);
  // A change to dates' files that changes no existing item (a new function): the mock of parseDay, whose interface did
  // not change, is not told (G2b: no more "any change" mock telling). report, which uses only orders, is not told.
  const [b, a] = sides(f, { ...f, 'src/dates/index.mjs': `${DATES()}/** @returns {number} */\nexport function today() { return 1; }\n` });
  const r = notice(b, a, 'dates');
  assert.deepEqual(r.changed, []);
  assert.deepEqual(r.told, []);
  // parseDay's interface changes: orders is told, and a mock reason names it so its mocking test is run (section 6).
  const changed = `/**\n * @param {string} text\n * @returns {number | null}\n */\nexport function parseDay(text) { return Number(text) || null; }\n/** @param {number} n @returns {string} */\nexport function formatDay(n) { return String(n); }\n`;
  const [b2, a2] = sides(f, { ...f, 'src/dates/index.mjs': changed });
  const r2 = notice(b2, a2, 'dates');
  const o = r2.told.find((t) => t.user === 'orders');
  assert.ok(o && o.reasons.some((x) => x.mock === 'parseDay'), JSON.stringify(r2.told));
});

test('packages and the host: each facility used is recorded with its package in the uses file (a version bump tells no one: the Group 1-6 fold, G2)', () => {
  const f = withUsesFiles(files({
    'process/modules/facilities.json': { versions: { node: '22.12.0' }, boundary: [], facilities: [] },
    'package.json': { name: 'product', dependencies: { 'left-pad': '1.0.0' } },
    'src/orders/index.mjs': `${ORDERS}/** @param {string} s @returns {string} */\nexport const tidy = (s) => s.trim();\n`,
    'src/report/index.mjs': `${REPORT}import pad from 'left-pad';\n/** @returns {unknown} */\nexport const padded = () => pad;\n`,
  }));
  const pk = (m) => f[`process/modules/${m}.uses.json`].packages;
  // The recording stays, for the check and the reader; only the version-bump notice is removed (G2a).
  assert.ok(pk('orders').some((x) => x.package === 'node' && x.facility === 'String.trim'), JSON.stringify(pk('orders')));
  assert.ok(pk('report').some((x) => x.package === 'left-pad'), JSON.stringify(pk('report')));
});

test('a module with no uses file is told when it imports a provider, reads its files by path or starts its program; every one where the tool cannot tell', () => {
  const base = files({
    'process/modules/order.txt': 'dates\norders\nreport\nreader\nopen\n',
    'process/modules/reader.json': entry('reader'), 'process/modules/open.json': entry('open'),
    'src/dates/table.json': '{}\n',
    'src/reader/index.mjs': "import { readFileSync } from 'node:fs';\nexport const t = () => readFileSync('src/dates/table.json', 'utf8');\n",
    'src/open/index.mjs': "import { readFileSync } from 'node:fs';\nexport const t = (/** @type {string} */ p) => readFileSync(p, 'utf8');\n",
  });
  // orders and report have uses files; reader and open have none yet
  const withUses = withUsesFiles(base);
  const f = Object.fromEntries(Object.entries(withUses).filter(([k]) => !/(reader|open)\.uses\.json$/.test(k)));
  const [b, a] = sides(f, { ...f, 'src/dates/table.json': '{"a": 1}\n' });
  const r = notice(b, a, 'dates');
  const told = Object.fromEntries(r.told.map((t) => [t.user, t.reasons.map((x) => x.why)]));
  assert.deepEqual(Object.keys(told), ['reader', 'open']);
  assert.match(told.reader[0], /reader has no uses file yet and names a path into dates/);
  assert.match(told.open[0], /open has no uses file yet, and the tool cannot tell which modules it reaches \(readFileSync by a path the tool cannot read at src\/open\/index\.mjs:2\)/);
});

test('a conversion\'s merge tells no module by point 3; an ordinary job\'s merge does; a conversion that changed an item tells as any merge', () => {
  const LIMIT = (v) => `/** @type {number} */\nexport const LIMIT = ${v};\n`;
  // loose holds a place outside the standard (an untyped call of dates); plain has no uses file yet and imports dates
  const base = withUsesFiles(files({
    'process/modules/order.txt': 'dates\norders\nreport\nloose\nplain\n',
    'process/modules/loose.json': entry('loose'), 'process/modules/plain.json': entry('plain'),
    'src/dates/index.mjs': DATES() + LIMIT(5),
    'src/orders/index.mjs': `${ORDERS}import { LIMIT } from '../dates/index.mjs';\n/** @returns {number} */\nexport const most = () => LIMIT;\n`,
    'src/loose/index.mjs': "import { parseDay } from '../dates/index.mjs';\nexport function l(x) { return parseDay(x); }\n",
    'src/plain/index.mjs': "import { formatDay } from '../dates/index.mjs';\nexport const p = () => formatDay(1);\n",
  }));
  const f = Object.fromEntries(Object.entries(base).filter(([k]) => !k.endsWith('plain.uses.json')));
  assert.ok(f['process/modules/loose.uses.json'].outside.length, JSON.stringify(f['process/modules/loose.uses.json']));
  // the insides only: a helper no item reaches
  const [b, a] = sides(f, { ...f, 'src/dates/index.mjs': `${DATES()}${LIMIT(5)}function helper() { return 1; }\nhelper();\n` });
  const ordinary = notice(b, a, 'dates');
  // a place outside the standard hears only of an interface change (the owner's decision of 7 Dec 2026); a module with no
  // uses file yet still hears of any change to a module it imports
  assert.deepEqual(ordinary.told.map((t) => [t.user, [...new Set(t.reasons.map((x) => (x.outside ? 'outside' : x.noUsesFile ? 'no uses file' : x.item)))]]),
    [['plain', ['no uses file']]]);
  const conv = notice(b, a, 'dates', { conversion: true });
  assert.deepEqual(conv.told, []);
  assert.match(conv.summary, /nobody is told/);
  // a conversion that changes a constant's stated type: it does not change nothing, so it tells as any merge: its users
  // by point 1, and the place outside and the module with no uses file by point 3
  const [b2, a2] = sides(f, { ...f, 'src/dates/index.mjs': `${DATES()}/** @type {number | null} */\nexport const LIMIT = 6;\n` });
  const conv2 = notice(b2, a2, 'dates', { conversion: true });
  assert.deepEqual(conv2.told.map((t) => t.user).sort(), ['loose', 'orders', 'plain']);
  assert.deepEqual(conv2.told.find((t) => t.user === 'orders').reasons.map((x) => x.item ?? x.found), ['LIMIT']);
});

test('a change that only widens the kinds of what is already accepted tells no place outside the standard and no order fault; accepting more otherwise, any other change, a declared meaning and a file read by path still tell them (the owner\'s decision of 10 Dec 2026)', () => {
  // early, before dates in the order, calls dates: an order fault. loose calls it untyped: places that may refer to its
  // providers (`^`), and one written here as naming dates. reader reads a file of dates by a path (S5).
  const OF = '/** @param {{ day: number }} o @returns {number} */\nexport function dayOf(o) { return Number(o.day); }\n';
  const made = withUsesFiles(files({
    'process/modules/order.txt': 'early\ndates\norders\nreport\nloose\nreader\n',
    'process/modules/early.json': entry('early'), 'process/modules/loose.json': entry('loose'), 'process/modules/reader.json': entry('reader'),
    'src/dates/table.json': '{}\n',
    'src/dates/index.mjs': DATES() + OF,
    'src/early/index.mjs': "import { formatDay } from '../dates/index.mjs';\n/** @returns {string} */\nexport const e = () => formatDay(1);\n",
    'src/loose/index.mjs': "import { parseDay } from '../dates/index.mjs';\nexport function l(x) { return parseDay(x); }\n",
    'src/reader/index.mjs': "import { readFileSync } from 'node:fs';\n/** @returns {string} */\nexport const t = () => readFileSync('src/dates/table.json', 'utf8');\n",
  }));
  const loose = made['process/modules/loose.uses.json'];
  const f = { ...made, 'process/modules/loose.uses.json': { ...loose, outside: [...loose.outside, { rule: 'R2', file: 'src/loose/index.mjs', side: 'code', line: 2, mayRefer: ['dates'], waitsOn: 'this module', tests: [] }] } };
  assert.ok(f['process/modules/early.uses.json'].orderFaults.some((x) => x.provider === 'dates'));
  assert.ok(loose.outside.some((o) => o.mayRefer.includes('^')));
  assert.deepEqual(f['process/modules/reader.uses.json'].outside.filter((o) => o.rule === 'S5').map((o) => o.mayRefer), [['dates']]);
  const run = (after, o) => { const [b, a] = sides(f, { ...f, ...after }); return notice(b, a, 'dates', o); };
  // who is told by point 3, and by which of: a place outside the standard, an order fault (a listed use, point 1, is left out)
  const how = (r) => Object.fromEntries(r.told.map((t) => [t.user, [...new Set(t.reasons.filter((x) => x.outside || x.orderFault).map((x) => (x.outside ? `outside ${x.outside.split(' ')[0]}` : 'order fault')))].sort()]).filter(([, v]) => v.length));
  const words = (r) => r.changed.map((c) => `${c.item}: ${c.changes}`);
  const wider = DATES().replace('@param {string} text', '@param {string | number} text');
  const dates = (text, of = OF) => ({ 'src/dates/index.mjs': text + of });
  const all = { early: ['order fault'], loose: ['outside R1', 'outside R2', 'outside S4'], reader: ['outside S5'] };
  // only `accepts more`: the places and the order fault have nothing to hear; the place reading a file by path hears of
  // any change to the provider's files, as before
  const more = run(dates(wider));
  assert.deepEqual(words(more), ['parseDay: accepts more']);
  assert.deepEqual(how(more), { reader: ['outside S5'] });
  // two items, each only accepting more: the same
  const both = run(dates(wider.replace('@param {number} n', '@param {number | bigint} n')));
  assert.deepEqual(words(both), ['formatDay: accepts more', 'parseDay: accepts more']);
  assert.deepEqual(how(both), { reader: ['outside S5'] });
  // a member of an accepted object widened: in place too
  const member = run(dates(DATES(), OF.replace('{ day: number }', '{ day: number | string }')));
  assert.deepEqual(words(member), ['dayOf: accepts more']);
  assert.deepEqual(how(member), { reader: ['outside S5'] });
  // accepting more otherwise is not exempt, as an existing hand-over or value may behave otherwise (a function handed to
  // `map` is given a second argument; a value may already carry a member of the new name): a parameter added, optional; a
  // required parameter made optional; an optional member added to an accepted object. All are told as before
  const added = run(dates(DATES().replace(' * @param {string} text', ' * @param {string} text\n * @param {number} [base]').replace('parseDay(text)', 'parseDay(text, base)')));
  assert.deepEqual(words(added), ['parseDay: accepts more']);
  assert.deepEqual(how(added), all);
  // (a required parameter made optional may change the function's own `length`, which code handed the function may read)
  const optional = run(dates(DATES().replace('@param {string} text', '@param {string} [text]')));
  assert.deepEqual(words(optional), ['parseDay: accepts more']);
  assert.deepEqual(how(optional), all);
  const grown = run(dates(DATES(), OF.replace('{ day: number }', '{ day: number, month?: number }')));
  assert.deepEqual(words(grown), ['dayOf: accepts more']);
  assert.deepEqual(how(grown), all);
  // a member of an accepted object made optional, or read-only: in place. Every existing value holds it (`{ day: 3 }`
  // is still taken, and read as before); read-only asks less of the caller
  for (const to of ['{ day?: number }', '{ readonly day: number }']) {
    const less = run(dates(DATES(), OF.replace('{ day: number }', to).replace('Number(o.day)', 'Number(o.day ?? 0)')));
    assert.deepEqual(words(less), ['dayOf: accepts more'], to);
    assert.deepEqual(how(less), { reader: ['outside S5'] }, to);
  }
  // one item widened in place and another accepting more otherwise: told
  assert.deepEqual(how(run(dates(wider, OF.replace('{ day: number }', '{ day: number, month?: number }')))), all);
  // one item only accepts more and another hands back differently: an item changed otherwise, so all are told
  const mixed = run(dates(wider.replace('@param {number} n @returns {string}', '@param {number} n @returns {string | null}')));
  assert.deepEqual(words(mixed), ['formatDay: hands back differently', 'parseDay: accepts more']);
  assert.deepEqual(how(mixed), all);
  // one item that accepts more and hands back differently
  const back = run(dates(wider.replace('@returns {number}', '@returns {number | null}')));
  assert.deepEqual(words(back), ['parseDay: accepts more,hands back differently']);
  assert.deepEqual(how(back), all);
  // hands back differently alone; cannot stand in; a bound line
  assert.deepEqual(how(run(dates(DATES().replace('@returns {number}', '@returns {number | null}')))), all);
  const narrow = run(dates(DATES().replace('@param {string} text', "@param {'1' | '2'} text")));
  assert.deepEqual(words(narrow), ['parseDay: cannot stand in']);
  assert.deepEqual(how(narrow), all);
  const bound = run(dates(DATES().replace(' * @returns {number}', ' * @returns {number}\n * @bound text: a day, 1 to 31')));
  assert.deepEqual(words(bound), ['parseDay: bound changed']);
  assert.deepEqual(how(bound), all);
  // the same widening with a change of meaning the pull request declares (push --meaning), or ARCH names: told
  for (const found of ['declared', 'named']) {
    const meant = run(dates(wider), { named: [{ item: 'parseDay', line: 'days from 0; days from 1', found }] });
    assert.deepEqual(words(meant), ['parseDay: accepts more,meaning changed']);
    assert.deepEqual(how(meant), all);
  }
  // A product's merge (bundler, 10 Dec 2026), its two functions' forms as its notice printed them.
  // limitsReadBack: its first parameter's kind widened to any value, in place: an existing call
  // `limitsReadBack({ limits: { subrequests: 5 } }, { subrequests: 5 })` is taken, and bound, as before.
  // buildMember: the parameter list as it was; its first parameter's named kind is another named kind, which asks for fewer
  // members (dir, name, bundle.manifest; containers, entry, image, kind, bundle.assets), each kept member read-only, and a
  // list read-only. An existing call `buildMember({ abs, dir, name, bundle: { entry, manifest, outfile } })` passes a value
  // that still holds all that is asked for; what is no longer asked for is not read. (A caller's object written in place
  // with a dropped member no longer type-checks: a listed use, told by point 1.)
  const KINDS = `/** @typedef {{ ascii?: unknown, assets?: unknown, entry: string, external?: string[], manifest: string, outfile: string }} BundleBlock */
/** @typedef {{ bind?: unknown, build?: unknown, bundle?: BundleBlock, class_name?: unknown, containers?: unknown, entry?: string, image?: unknown, kind?: unknown, max_instances?: unknown, name?: string, [key: string]: unknown }} FleetMarker */
/** @typedef {{ abs: string, containers?: { class_name: unknown, image: { [key: string]: unknown } }[], dir: string, entry?: null | string, image?: { [key: string]: unknown } | null, kind?: string, marker?: FleetMarker, name: string, wholeWordTable?: boolean }} FleetMember */
/** @typedef {FleetMember & { bundle: BundleBlock }} BundledMember */
`;
  const TARGET = '{ readonly abs: string, readonly bundle: { readonly ascii?: unknown, readonly entry: string, readonly external?: readonly string[], readonly outfile: string }, readonly marker?: FleetMarker, readonly wholeWordTable?: boolean }';
  const B = (target, settings, member) => `${KINDS}${member === 'BuildTarget' ? `/** @typedef {${target}} BuildTarget */` : ''}
/**
 * @param {${settings}} settings
 * @param {{ subrequests: unknown }} want
 * @returns {boolean}
 */
export function limitsReadBack(settings, want) { return !!settings && !!want; }
/**
 * @param {${member}} member
 * @param {{ mutateEntry?: null | string, write?: boolean }} [options]
 * @returns {string}
 */
export function buildMember(member, options) { return member.abs + String(!!options); }
`;
  const was = B(TARGET, '{ limits?: { subrequests?: unknown } | null } | null | undefined', 'BundledMember');
  const merge = (a, b) => { const [x, y] = sides({ ...f, ...dates(DATES(), OF + a) }, { ...f, ...dates(DATES(), OF + b) }); return notice(x, y, 'dates'); };
  const bundler = merge(was, B(TARGET, 'unknown', 'BuildTarget'));
  assert.deepEqual(words(bundler), ['buildMember: accepts more', 'limitsReadBack: accepts more']);
  assert.deepEqual(bundler.changed.map((c) => c.inPlace), [true, true]);
  assert.deepEqual(how(bundler), { reader: ['outside S5'] });
  // each alone, too
  assert.deepEqual(how(merge(was, B(TARGET, 'unknown', 'BundledMember'))), { reader: ['outside S5'] });
  assert.deepEqual(how(merge(was, B(TARGET, '{ limits?: { subrequests?: unknown } | null } | null | undefined', 'BuildTarget'))), { reader: ['outside S5'] });
  // with one optional member added to the kind accepted after, an existing value may hold that name: told again
  const plus = merge(was, B(TARGET.replace('readonly wholeWordTable?', 'readonly fresh?: boolean, readonly wholeWordTable?'), 'unknown', 'BuildTarget'));
  assert.deepEqual(words(plus), ['buildMember: accepts more', 'limitsReadBack: accepts more']);
  assert.deepEqual(plus.changed.map((c) => c.inPlace ?? false), [false, true]);
  assert.deepEqual(how(plus), all);
  // an item removed beside it
  const gone = run(dates(wider.slice(0, wider.indexOf('/** @param {number} n')), ''));
  assert.deepEqual(words(gone), ['dayOf: removed', 'formatDay: removed', 'parseDay: accepts more']);
  assert.deepEqual(how(gone), all);
  // a new item alone is no changed item: as before, only the place reading by path hears
  const fresh = run(dates(DATES(), `${OF}/** @returns {number} */\nexport const more = () => 1;\n`));
  assert.deepEqual([fresh.changed, fresh.fresh], [[], ['more']]);
  assert.deepEqual(how(fresh), { reader: ['outside S5'] });
});

// A merged pull request whose merge commit is real.
function mergedPR(root, gh, branch, files, n = 7) {
  git(['checkout', '-q', '-b', branch], { cwd: root });
  commit(root, files, 'the change');
  git(['checkout', '-q', 'main'], { cwd: root });
  git(['merge', '-q', '--no-ff', '-m', `Merge pull request #${n}`, branch], { cwd: root });
  const sha = git(['rev-parse', 'HEAD'], { cwd: root });
  gh.s.prs.push({ number: n, state: 'closed', merged_at: '2026-11-20T10:00:00Z', merge_commit_sha: sha, head: { ref: branch, sha: 'h'.repeat(40) }, base: { ref: 'main' } });
  return sha;
}

test('notify: a mechanical edit does not tell a module whose files it changed and whose tests its record ran whole', () => {
  const day = (s) => `${REPORT}import { formatDay } from '../dates/index.mjs';\n/** @returns {string} */\nexport const day = () => formatDay(${s});\n`;
  const root = makeRepo(withUsesFiles(files({ 'src/report/index.mjs': day('1') })));
  const gh = convertedGitHub();
  create(gh, 'o/product', ['waiting-work'], () => {});
  // formatDay now takes days 1 to 31 only (a bound line, which tells every user): one change covering dates and its one
  // user, report, whose whole tests the record ran
  mergedPR(root, gh, 'work/rename', {
    'src/dates/index.mjs': DATES().replace('/** @param {number} n @returns {string} */', '/** @param {number} n @returns {string} @bound n: 1 to 31 */'),
    'src/report/index.mjs': day('2'),
  });
  const head = git(['rev-parse', 'work/rename'], { cwd: root });
  const record = { commit: head, scope: 'whole module', modules: ['dates', 'report'], result: 'pass', passed: 3, failed: 0 };
  gh.addComment('o/product', 7, block(TEST_MARK, record));
  const { ctx, out } = ctxFor(root, gh);
  assert.equal(notifyCmd(ctx, 7), 0);
  assert.match(out.join('\n'), /TOLD report/);
  assert.match(out.join('\n'), /not told, as the pull request changed their files and its test record ran their whole tests on the merged result: report/);
  assert.doesNotMatch(out.join('\n'), /waiting work:/);
});

test('notify: the whole-tests exception holds only for a record of the merged result; a record of an earlier commit, or of related tests, tells', () => {
  const day = (s) => `${REPORT}import { formatDay } from '../dates/index.mjs';\n/** @returns {string} */\nexport const day = () => formatDay(${s});\n`;
  const run = (record) => {
    const root = makeRepo(withUsesFiles(files({ 'src/report/index.mjs': day('1') })));
    const gh = convertedGitHub();
    create(gh, 'o/product', ['waiting-work'], () => {});
    const tested = git(['rev-parse', 'HEAD'], { cwd: root });
    mergedPR(root, gh, 'work/rename', {
      'src/dates/index.mjs': DATES().replace('/** @param {number} n @returns {string} */', '/** @param {number} n @returns {string} @bound n: 1 to 31 */'),
      'src/report/index.mjs': day('2'),
    });
    const head = git(['rev-parse', 'work/rename'], { cwd: root });
    gh.addComment('o/product', 7, block(TEST_MARK, record({ head, tested })));
    const { ctx, out } = ctxFor(root, gh);
    assert.equal(notifyCmd(ctx, 7), 0);
    return out.join('\n');
  };
  const whole = { scope: 'whole module', modules: ['dates', 'report'], result: 'pass', passed: 3, failed: 0 };
  // the record ran an earlier commit, before the change: report is told
  const early = run(({ tested }) => ({ ...whole, commit: tested }));
  assert.match(early, /told although its test record ran their whole tests, as the record is not of the merged result/);
  assert.match(early, /waiting work: report \(notice from dates\)/);
  // a related run is not the whole tests
  assert.match(run(({ head }) => ({ ...whole, commit: head, scope: 'related' })), /waiting work: report \(notice from dates\)/);
  // a module the record did not run whole is told
  assert.match(run(({ head }) => ({ ...whole, commit: head, modules: ['dates'] })), /waiting work: report \(notice from dates\)/);
});

test('notify: an item the pull request records as keeping its domain and range tells no one; every other change still tells', () => {
  const root = makeRepo(withUsesFiles(files({ 'src/report/index.mjs': `${REPORT}import { formatDay } from '../dates/index.mjs';\n/** @returns {string} */\nexport const day = () => formatDay(1);\n` })));
  const gh = convertedGitHub();
  create(gh, 'o/product', ['waiting-work'], () => {});
  mergedPR(root, gh, 'job/dates/7', {
    'src/dates/index.mjs': DATES().replace('@returns {number}', '@returns {number | null}').replace('/** @param {number} n @returns {string} */', '/** @param {number} n @returns {string} @bound n: zero or more */'),
  });
  gh.addComment('o/product', 7, block(MEANING_MARK, { meaning: [], same: [{ item: 'formatDay', why: 'n is never below zero: the check is one no caller reaches' }] }));
  const { ctx, out } = ctxFor(root, gh);
  assert.equal(notifyCmd(ctx, 7), 0);
  const text = out.join('\n');
  assert.match(text, /the pull request records that dates formatDay keeps its domain and range: n is never below zero/);
  assert.match(text, /dates formatDay: bound changed \[found by its means\] -> tells no one\n {6}means: [^\n]*\n {6}the same domain and range, as the pull request records: n is never below zero/);
  assert.doesNotMatch(text, /uses dates formatDay/);
  assert.match(text, /TOLD orders\n {6}uses dates parseDay \(hands back differently/);
});

// ---- a uses file an earlier tool wrote, read as that tool meant it ----

const OLD_P = `/** @typedef {{ id: number, name: string }} Row */
/** @returns {Row} */
export function row() { return { id: 1, name: 'one' }; }
/** @returns {number} */
export function one() { return 1; }
`;
const OLD_U = `import { row, one } from '../p/index.mjs';
import dgram from 'node:dgram';
/** @returns {string} */
export function name() { return row().name; }
/** @returns {number} */
export function two() { return one() + 1; }
/** @returns {unknown} */
export const sock = () => dgram.createSocket('udp4');
`;
// u's uses file exactly as the tool at commit 78a2c83 (25 Nov 2026) wrote it, the oldest form the tool has written and
// build text 2c's first: no `value` on a use, no `item` or `relabels` on a place, no `packages`, no `takesIn`; the
// note on node:dgram, a Node module the tool has no description of, kept as a place (R14) that may refer to any
// earlier module and waits on ARCH; `written.tool` the tool's version where its commit could not be read.
const OLDEST_U = {
  module: 'u',
  written: { commit: 'c'.repeat(40), tool: 'process4-tool 0.1.0' },
  providers: ['p'],
  uses: [
    { provider: 'p', item: 'Row', itemKind: 'type', type: 'read', route: 'direct', standard: true, where: [{ file: 'src/u/index.mjs', side: 'code', line: 4, in: 'name' }] },
    { provider: 'p', item: 'Row', itemKind: 'type', type: 'receive', route: 'direct', standard: true, where: [{ file: 'src/u/index.mjs', side: 'code', line: 4, in: 'name' }] },
    { provider: 'p', item: 'one', itemKind: 'function', type: 'call', route: 'direct', standard: true, where: [{ file: 'src/u/index.mjs', side: 'code', line: 6, in: 'two' }] },
    { provider: 'p', item: 'one', itemKind: 'function', type: 'import', route: 'direct', standard: true, where: [{ file: 'src/u/index.mjs', side: 'code', line: 1, in: '(top level)' }] },
    { provider: 'p', item: 'row', itemKind: 'function', type: 'call', route: 'direct', standard: true, where: [{ file: 'src/u/index.mjs', side: 'code', line: 4, in: 'name' }] },
    { provider: 'p', item: 'row', itemKind: 'function', type: 'import', route: 'direct', standard: true, where: [{ file: 'src/u/index.mjs', side: 'code', line: 1, in: '(top level)' }] },
  ],
  outside: [
    { rule: 'R14', file: 'src/u/index.mjs', side: 'code', line: 2, mayRefer: ['*'], waitsOn: 'ARCH: the facility list', tests: [] },
    { rule: 'R1', file: 'src/u/index.mjs', side: 'code', line: 8, mayRefer: ['*'], waitsOn: 'this module', tests: [] },
    { rule: 'R4', file: 'src/u/index.mjs', side: 'code', line: 8, mayRefer: [], waitsOn: 'this module: a stated kind for what it hands out', tests: [] },
  ],
  orderFaults: [],
  copies: [],
};

test('a uses file in the oldest form the tool wrote is read by check and notify as that tool meant it', () => {
  const product = (uses) => ({
    'process.json': config({ language_reader: { name: 'typescript', version: '5.6.3', source: ['**/*.mjs'] } }),
    'process/modules/order.txt': 'p\nu\n',
    'process/modules/p.json': entry('p'),
    'process/modules/u.json': entry('u'),
    'src/p/index.mjs': OLD_P,
    'src/u/index.mjs': OLD_U,
    ...(uses ? { 'process/modules/u.uses.json': uses } : {}),
  });
  const old = product(OLDEST_U);
  // check: its providers are before it in the order; no place of it refers to a later module
  const [dir] = sides(old, old);
  const c = check(loadTree(dir), 'u');
  assert.deepEqual(c.refusals, []);
  assert.deepEqual(c.cannotTell.filter((x) => /^src\/u\/index\.mjs:/.test(x.at) && ['R14', 'R1', 'R4'].includes(x.code)), []);
  // notify: Row's id changes kind, a member u's code does not read. The oldest file says nothing of what u does with
  // a Row, so its uses read as the whole value and u is told of Row; today's file says u reads only `name`, and u is
  // not told of Row (the lookup alone: with the type checker, u's uses of Row still type-check either way)
  const changed = OLD_P.replace('id: number', 'id: string');
  const told = (f) => { const [b, a] = sides(f, { ...f, 'src/p/index.mjs': changed }); return notice(b, a, 'p', { typeCheck: false }).told.find((t) => t.user === 'u')?.reasons ?? []; };
  const byOld = told(old);
  assert.ok(byOld.some((r) => r.item === 'Row'), JSON.stringify(byOld));
  const now = withUsesFiles(product(null));
  assert.ok(!now['process/modules/u.uses.json'].outside.some((o) => o.line === 2), 'the note on node:dgram is not kept');
  const byNow = told(now);
  assert.ok(!byNow.some((r) => r.item === 'Row'), JSON.stringify(byNow));
  // the older file's places are read as written: each that may refer to any earlier module hears of any change to it
  assert.deepEqual(byOld.filter((r) => r.outside).map((r) => r.outside), ['R14 src/u/index.mjs:2', 'R1 src/u/index.mjs:8']);
  // today's file keeps neither the note on node:dgram nor the value of kind any only that gap makes (R1; decision H)
  assert.deepEqual(byNow.filter((r) => r.outside).map((r) => r.outside), []);
});

test('an R14 place refers to no product module, in a file of any tool\'s writing; a name the tool could not resolve may be the product\'s, and still tells', () => {
  const P1 = '/** @returns {number} */\nexport function one() { return 1; }\n';
  const f = withUsesFiles({
    'process.json': config({ language_reader: { name: 'typescript', version: '5.6.3', source: ['**/*.mjs'] } }),
    'process/modules/order.txt': 'p\nu\n',
    'process/modules/p.json': entry('p'),
    'process/modules/u.json': entry('u'),
    'src/p/index.mjs': P1,
    // shared-lib: a bare name the tool cannot resolve, which may be a module of the product's own (a workspace
    // package); console.log: the host's, reaching out outside a boundary module
    'src/u/index.mjs': "import * as shared from 'shared-lib';\nexport { shared };\n/** @param {string} s @returns {void} */\nexport function say(s) { console.log(s); }\n",
  });
  const now = f['process/modules/u.uses.json'];
  assert.deepEqual(now.outside.map((o) => `${o.rule} ${o.line} ${JSON.stringify(o.mayRefer)}`), ['R14 1 ["*"]', 'R14 4 []']);
  // p's interface changes (one hands back text): only a place that may refer to p hears of it (a place hears only of
  // an interface change: the owner's decision of 7 Dec 2026)
  const heard = (files) => {
    const [b, a] = sides(files, { ...files, 'src/p/index.mjs': '/** @returns {string} */\nexport function one() { return "1"; }\n' });
    return (notice(b, a, 'p').told.find((t) => t.user === 'u')?.reasons ?? []).filter((r) => r.outside).map((r) => r.outside);
  };
  assert.deepEqual(heard(f), ['R14 src/u/index.mjs:1']);
  // u's file as the tool wrote it before: every R14 place may refer to any earlier module, and a note on a host
  // facility the classification left out waits on the module itself. Read now, only the unresolved name hears of p.
  const older = { ...now, outside: [...now.outside.map((o) => ({ ...o, mayRefer: ['*'] })), { rule: 'R14', file: 'src/u/index.mjs', side: 'code', line: 2, mayRefer: ['*'], waitsOn: 'this module', tests: [] }] };
  assert.deepEqual(heard({ ...f, 'process/modules/u.uses.json': older }), ['R14 src/u/index.mjs:1']);
});

// ---- a changed stated type tells only where the user's uses no longer type-check (the owner's decision 1 of 7 Dec 2026) ----

test('a changed stated type tells a user only where its uses no longer type-check against it; a bound line tells every user', () => {
  // keep only hands parseDay's answer on where any value is accepted
  const f = withUsesFiles(files({
    'process/modules/order.txt': 'dates\norders\nreport\nkeep\n',
    'process/modules/keep.json': entry('keep'),
    'src/keep/index.mjs': "import { parseDay } from '../dates/index.mjs';\n/** @param {string} t @returns {unknown} */\nexport const keep = (t) => parseDay(t);\n",
  }));
  const run = (dates) => { const [b, a] = sides(f, { ...f, 'src/dates/index.mjs': dates }); return notice(b, a, 'dates'); };
  const told = (r) => r.told.map((t) => t.user);
  // a parameter widened: every caller still passes text, which it still accepts
  const wide = run(DATES().replace('@param {string} text', '@param {string | number} text'));
  assert.deepEqual(wide.changed.map((c) => `${c.item}: ${c.changes}`), ['parseDay: accepts more']);
  assert.deepEqual(told(wide), []);
  assert.deepEqual(wide.stillTypeChecks.map((x) => `${x.user} ${x.item}`), ['orders parseDay', 'keep parseDay']);
  // a parameter narrowed: orders and keep pass any text, which it no longer accepts
  const narrow = run(DATES().replace('@param {string} text', "@param {'1' | '2'} text"));
  assert.deepEqual(told(narrow), ['orders', 'keep']);
  assert.match(narrow.told[0].reasons[0].typeError, /^src\/orders\/index\.mjs:3 TS2345/);
  assert.equal(narrow.stillTypeChecks, undefined);
  // what it hands back may now be null: orders adds 1 to it and is told; keep hands it on as unknown and is not
  const nul = run(DATES().replace('@returns {number}', '@returns {number | null}'));
  assert.deepEqual(told(nul), ['orders']);
  assert.match(nul.told[0].reasons[0].typeError, /^src\/orders\/index\.mjs:3 TS\d+/);
  assert.deepEqual(nul.stillTypeChecks.map((x) => `${x.user} ${x.item}`), ['keep parseDay']);
  assert.match(noticeText(nul), /the type checker now finds: src\/orders\/index\.mjs:3 TS\d+[^\n]*\n {2}NOT TOLD keep of dates parseDay \(hands back differently\): its uses still type-check, at src\/keep\/index\.mjs:1 \(top level\), src\/keep\/index\.mjs:3 keep/);
  // a value the checker does not judge, written into text: told where its kind changed
  const g = withUsesFiles(files({
    'process/modules/order.txt': 'dates\norders\nreport\nshow\n',
    'process/modules/show.json': entry('show'),
    'src/show/index.mjs': "import { parseDay } from '../dates/index.mjs';\n/** @param {string} t @returns {string} */\nexport const show = (t) => `day ${parseDay(t)}`;\n",
  }));
  const [gb, ga] = sides(g, { ...g, 'src/dates/index.mjs': DATES().replace('@returns {number}', '@returns {number[]}').replace('return Number(text);', 'return [Number(text)];') });
  const shown = notice(gb, ga, 'dates');
  assert.ok(shown.told.some((t) => t.user === 'show'), JSON.stringify(shown.stillTypeChecks));
  assert.match(shown.told.find((t) => t.user === 'show').reasons[0].typeError, /^src\/show\/index\.mjs:3 a value of kind number\[\] \(was number\) stands where any value is taken/);
  // a bound line tells every user of the item, whether or not its uses type-check
  const bound = run(DATES().replace(' * @returns {number}', ' * @returns {number}\n * @bound text: a day, 1 to 31'));
  assert.deepEqual(bound.changed.map((c) => `${c.item}: ${c.changes}`), ['parseDay: bound changed']);
  assert.deepEqual(told(bound), ['orders', 'keep']);
  assert.equal(bound.stillTypeChecks, undefined);
  // a type change and a bound line in one item: every user
  const both = run(DATES().replace(' * @returns {number}', ' * @returns {number | null}\n * @bound text: a day, 1 to 31'));
  assert.deepEqual(told(both), ['orders', 'keep']);
  // a change named by ARCH's placed work tells every user too
  const [b, a] = sides(f, { ...f, 'src/dates/index.mjs': DATES().replace('@param {string} text', '@param {string | number} text') });
  assert.deepEqual(told(notice(b, a, 'dates', { named: [{ item: 'parseDay', line: 'days from 0; days from 1', found: 'named' }] })), ['orders', 'keep']);
});

test('a type error a changed type makes in another file of the user, holding no place, tells; where the checker cannot run, the user is told', () => {
  const f = withUsesFiles(files({
    'process/modules/order.txt': 'dates\norders\nreport\ncarry\n',
    'process/modules/carry.json': entry('carry'),
    'src/carry/index.mjs': "export * from './held.mjs';\nexport * from './later.mjs';\n",
    'src/carry/held.mjs': "import { parseDay } from '../dates/index.mjs';\nexport const today = parseDay('1');\n",
    'src/carry/later.mjs': "import { today } from './held.mjs';\n/** @returns {number} */\nexport const tomorrow = () => today + 1;\n",
  }));
  assert.deepEqual([...new Set(f['process/modules/carry.uses.json'].uses.filter((u) => u.item === 'parseDay').flatMap((u) => u.where.map((w) => w.file)))], ['src/carry/held.mjs']);
  const after = { ...f, 'src/dates/index.mjs': DATES().replace('@returns {number}', '@returns {number | null}') };
  // today takes the new kind in held.mjs, where it type-checks; the error stands in later.mjs, which holds no place of parseDay
  const [b, a] = sides(f, after);
  const r = notice(b, a, 'dates');
  assert.deepEqual(r.told.map((t) => t.user), ['orders', 'carry']);
  assert.match(r.told[1].reasons[0].typeError, /^src\/carry\/later\.mjs:3 TS/);
  // a parameter widened, but the checker cannot read orders' files after the change: orders is told
  const [b2, a2] = sides(f, { ...f, 'src/dates/index.mjs': DATES().replace('@param {string} text', '@param {string | number} text') });
  const B = loadTree(b2), A = loadTree(a2);
  assert.deepEqual(notice(B, A, 'dates').told, []);
  assert.deepEqual(notice(B, A, 'dates').stillTypeChecks.map((x) => x.user), ['orders', 'carry']);
  // the product after the change cannot be read by the checker
  const B3 = loadTree(b2), A3 = loadTree(a2);
  Object.defineProperty(A3, 'allFiles', { get() { throw new Error('cannot read'); } });
  const failed = notice(B3, A3, 'dates');
  assert.deepEqual(failed.told.map((t) => t.user), ['orders', 'carry']);
  assert.equal(failed.stillTypeChecks, undefined);
});

// civicsmith (11 Dec 2026, pdf-worker's test/subject.mjs): a helper for other modules' tests is an interface file (build
// text 2, section 3) and the listing is made over the interface files (build text 2b, section 6); the means were read
// from the code files alone, so such a helper's exports were in no listing, and a change to one told no one.
test('a helper for other modules\' tests that its module lists in `public` is in its listing, and a change to it tells its users', () => {
  const SUBJECT = (t, v) => `/** @type {${t}} */\nexport const BUNDLE = ${v};\n/** @param {string} s @returns {string} */\nexport function mk(s) { return s; }\n`;
  const f = withUsesFiles(files({
    'process/modules/dates.json': entry('dates', { public: ['src/dates/index.mjs', 'test/dates/subject.mjs'] }),
    'test/dates/subject.mjs': SUBJECT('string', "'a'"),
    'test/orders/orders.test.mjs': "import { test } from 'node:test';\nimport { BUNDLE, mk } from '../dates/subject.mjs';\n/** @type {string} */\nconst s = BUNDLE;\ntest('orders > uses the bundle', () => { void s; void mk('a'); });\n",
  }));
  const [b] = sides(f, f);
  assert.deepEqual(Object.keys(listingOf(loadTree(b), 'dates').entries).sort(), ['BUNDLE', 'formatDay', 'mk', 'parseDay']);
  assert.deepEqual(f['process/modules/orders.uses.json'].outside, []);
  // its stated type changed: its user is told, as for any item
  const [b1, a1] = sides(f, { ...f, 'test/dates/subject.mjs': SUBJECT('number', '1') });
  const r = notice(b1, a1, 'dates');
  assert.deepEqual(r.changed.map((c) => `${c.item}: ${c.changes}`), ['BUNDLE: hands back differently']);
  assert.deepEqual(r.told.map((t) => t.user), ['orders']);
  // a constant's value within its stated type tells no one; nor does a change to the helper the code items do not reach
  const [b2, a2] = sides(f, { ...f, 'test/dates/subject.mjs': SUBJECT('string', "'b'") });
  assert.deepEqual(notice(b2, a2, 'dates').told, []);
  assert.deepEqual(notice(b2, a2, 'dates').changed.filter((c) => c.item !== 'BUNDLE'), []);
});
