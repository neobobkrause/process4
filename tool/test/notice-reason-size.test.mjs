// A reason of point 3 (a place outside the standard, an order fault, a module with no uses file) names no one item. It
// used to carry the provider's whole changed-item list twice, in `items` and in `why`, so a told module's reasons grew
// with (its places) x (the provider's changed items): civicsmith, 12 Dec 2026, `notify 2367`, one told module's reasons
// 325 MB, 684 MB sent to the store and 410 MB printed (process/research/notify-run-cost-12dec.md). Now `why` counts the
// items, and the list is carried once for each module in a told module's reasons, on the first such reason. Proved here:
// the size is bounded and does not grow with the provider's changed items; the related tests picked are the same; the
// earlier form still reads, and a set the store holds in it is known as the same set.
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { noticeBody } from '../lib/jobevents.mjs';
import { earlierDigest, earlierForm } from '../lib/notice/anychange.mjs';
import { REASONS_SHOWN, notice, noticeTextLines } from '../lib/notice/notice.mjs';
import { relatedList } from '../lib/notice/related.mjs';
import { reasonsSet, sendReasons } from '../lib/noticestore.mjs';
import { git } from '../lib/util.mjs';
import { commit, config, makeRepo, write } from './helpers.mjs';

const entry = (name, uses = []) => ({ name, files: [`src/${name}/`], tests: [`test/${name}/`], public: [`src/${name}/index.mjs`], uses });
const CONFIG = config({ language_reader: { name: 'typescript', version: '5.6.3', source: ['**/*.mjs'] } });

// ---- a provider with many changed items, a user with many places outside the standard

const provider = (items, back) => Array.from({ length: items }, (_, i) => `/**\n * @param {string} t\n * @returns {${back}}\n */\nexport function item${i}(t) { return /** @type {any} */ (t); }\n`).join('');
const PLACES = 50;
const sized = (items) => {
  const files = {
    'process.json': CONFIG,
    'process/modules/order.txt': 'prov\nuser\n',
    'process/modules/prov.json': entry('prov'),
    'process/modules/user.json': entry('user', ['prov']),
    'process/modules/prov.uses.json': { module: 'prov', providers: [], uses: [], outside: [], orderFaults: [], copies: [] },
    'process/modules/user.uses.json': { module: 'user', providers: ['prov'], uses: [], orderFaults: [], copies: [],
      outside: Array.from({ length: PLACES }, (_, i) => ({ rule: 'R1', file: 'src/user/index.mjs', side: 'code', line: i + 1, mayRefer: ['prov'] })) },
    'src/user/index.mjs': Array.from({ length: PLACES }, (_, i) => `export const u${i} = ${i};\n`).join(''),
  };
  const before = mkdtempSync(join(tmpdir(), 'p4-size-')), after = mkdtempSync(join(tmpdir(), 'p4-size-'));
  write(before, { ...files, 'src/prov/index.mjs': provider(items, 'string') });
  write(after, { ...files, 'src/prov/index.mjs': provider(items, 'string | null') });
  return notice(before, after, 'prov');
};
const size = (x) => JSON.stringify(x).length;

test('a told module\'s reasons do not grow with the provider\'s changed items times its places: 300 changed items, 50 places outside the standard', () => {
  const few = sized(10), many = sized(300);
  for (const r of [few, many]) assert.deepEqual(r.told.map((t) => [t.user, t.reasons.length]), [['user', PLACES]]);
  assert.equal(many.changed.filter((c) => c.tells).length, 300);
  const reasons = many.told[0].reasons;
  // the list once, on the first reason; every reason says how many
  const items = Array.from({ length: 300 }, (_, i) => `item${i}`).sort();
  assert.deepEqual(reasons[0].items, items);
  assert.equal(reasons.filter((x) => 'items' in x).length, 1);
  for (const x of reasons) assert.equal(x.why, '300 items of prov changed; a place outside the coding standard that may refer to prov');
  assert.equal(few.told[0].reasons[1].why, '10 items of prov changed; a place outside the coding standard that may refer to prov');
  // every reason but the first is as large with 300 changed items as with 10, give or take the count's digits
  assert.ok(size(reasons.slice(1)) - size(few.told[0].reasons.slice(1)) <= PLACES, `${size(reasons.slice(1))} against ${size(few.told[0].reasons.slice(1))}`);
  assert.ok(size(reasons.slice(1)) < PLACES * 260, `the 49 reasons after the first take ${size(reasons.slice(1))} characters`);
  // the whole set: the list once (about 10 characters an item here) and 50 small reasons
  assert.ok(size(reasons) < 20000, `the set takes ${size(reasons)} characters`);
  // the earlier form held the list in each reason, twice: more than ten times as much
  assert.ok(size(earlierForm(reasons)) > 10 * size(reasons), `${size(earlierForm(reasons))} against ${size(reasons)}`);
  // what the store's views are told of the notice is the same (jobevents.mjs noticeBody: the items once, the places)
  assert.deepEqual(noticeBody(7, { module: 'user', from: 'prov', uses: reasons }), noticeBody(7, { module: 'user', from: 'prov', uses: earlierForm(reasons) }));
  assert.equal(noticeBody(7, { module: 'user', from: 'prov', uses: reasons }).items.length, 50);
});

test('the printout holds no item list under a told module, and at most REASONS_SHOWN lines of reasons that name no one item for each, the rest counted', () => {
  const many = sized(300);
  const lines = noticeTextLines(many);
  const at = lines.indexOf('  TOLD user');
  const under = lines.slice(at + 1);
  assert.equal(REASONS_SHOWN, 20);
  assert.equal(under.length, REASONS_SHOWN + 1);
  assert.equal(under[0], '      outside the standard, R1 src/user/index.mjs:1: 300 items of prov changed; a place outside the coding standard that may refer to prov');
  assert.equal(under.at(-1), `      and ${PLACES - REASONS_SHOWN} more reason(s) that name no one item, held with the notice and not printed`);
  assert.ok(under.join('\n').length < 4000, `the lines under TOLD user take ${under.join('\n').length} characters`);
  assert.equal(under.some((l) => /item1, item10/.test(l)), false);
  // each changed item is printed once, in the notice's changed-items lines
  assert.equal(lines.filter((l) => /^ {2}prov item\d+: /.test(l)).length, 300);
  // a reason in the earlier form, as a store or a job block from before holds it, is printed without its list too
  const old = noticeTextLines({ ...many, told: [{ user: 'user', reasons: earlierForm(many.told[0].reasons) }] }).slice(at + 1);
  assert.deepEqual(old, under);
  // a told module with few reasons has every one printed, and no count
  const few = { ...many, told: [{ user: 'user', reasons: many.told[0].reasons.slice(0, REASONS_SHOWN) }] };
  assert.equal(noticeTextLines(few).slice(at + 1).length, REASONS_SHOWN);
});

// ---- the related tests picked, and the earlier form

const DATES = (bound) => `/**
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
const SUM = '/** @param {number[]} xs */\nexport function total(xs) {\n  return xs.reduce((a, b) => a + b, 0);\n}\n';
const t = (name, body) => `import { test } from 'node:test';\nimport { ${name} } from '../../src/orders/index.mjs';\ntest('it', () => { ${body}; });\n`;
// orders: parseDay used in dayOf (line 5); places outside the standard that may refer to dates in total (sum.mjs, line 3)
// and in a test file (plain.test.mjs, line 3); an order fault naming dates in bill (line 9)
const USES = { module: 'orders', written: { commit: 'x', tool: 'test' }, providers: ['dates'], copies: [],
  uses: [{ provider: 'dates', item: 'parseDay', itemKind: 'function', type: 'call', route: 'direct', standard: true, where: [{ file: 'src/orders/index.mjs', side: 'code', line: 5, in: 'dayOf' }] }],
  outside: [{ rule: 'R1', file: 'src/orders/sum.mjs', side: 'code', line: 3, mayRefer: ['dates'] },
    { rule: 'R2', file: 'test/orders/plain.test.mjs', side: 'test', line: 3, mayRefer: ['dates'], tests: ['it'] }],
  orderFaults: [{ provider: 'dates', file: 'src/orders/index.mjs', line: 9 }] };
const product = (uses = USES) => ({
  'process.json': CONFIG,
  'process/modules/order.txt': 'dates\norders\n',
  'process/modules/dates.json': entry('dates'),
  'process/modules/orders.json': entry('orders', ['dates']),
  'process/modules/dates.uses.json': { module: 'dates', providers: [], uses: [], outside: [], orderFaults: [], copies: [] },
  'process/modules/orders.uses.json': uses,
  'src/dates/index.mjs': DATES('1 to 31'),
  'src/orders/index.mjs': INDEX,
  'src/orders/sum.mjs': SUM,
  'test/orders/day.test.mjs': t('dayOf', "dayOf('1')"),
  'test/orders/bill.test.mjs': t('bill', 'bill([1])'),
  'test/orders/plain.test.mjs': t('plain', 'plain()'),
  'test/orders/lonely.test.mjs': t('lonely', 'lonely()'),
});
const told = (uses = USES) => {
  const before = mkdtempSync(join(tmpdir(), 'p4-form-')), after = mkdtempSync(join(tmpdir(), 'p4-form-'));
  write(before, product(uses));
  write(after, { ...product(uses), 'src/dates/index.mjs': DATES('1 to 30') });
  return notice(before, after, 'dates');
};

// What the tool before this change (main at 0be70a4) gave orders for that change, as it was printed then.
const BEFORE = [
  { module: 'dates', item: 'parseDay', found: 'means', changes: ['bound changed'], why: null, route: 'direct', places: ['src/orders/index.mjs:5 dayOf'] },
  { module: 'dates', items: ['Day', 'formatDay', 'parseDay'], found: 'any change', changes: [], outside: 'R1 src/orders/sum.mjs:3',
    why: 'Day, formatDay, parseDay changed; a place outside the coding standard that may refer to dates', places: ['src/orders/sum.mjs:3'] },
  { module: 'dates', items: ['Day', 'formatDay', 'parseDay'], found: 'any change', changes: [], outside: 'R2 test/orders/plain.test.mjs:3',
    why: 'Day, formatDay, parseDay changed; a place outside the coding standard that may refer to dates', places: ['test/orders/plain.test.mjs:3 it'] },
  { module: 'dates', items: ['Day', 'formatDay', 'parseDay'], found: 'any change', changes: [], orderFault: 'order src/orders/index.mjs:9',
    why: 'Day, formatDay, parseDay changed; an order fault names dates', places: ['src/orders/index.mjs:9'] },
];
const lean = (r) => { const { before, after, ...rest } = r; return rest; };

test('who is told is the same, and the earlier form of the reasons is the one the tool gave before, to the character', () => {
  const r = told();
  assert.deepEqual(r.told.map((x) => x.user), ['orders']);
  const now = r.told[0].reasons;
  assert.deepEqual(now.map(lean), [BEFORE[0],
    { ...BEFORE[1], why: '3 items of dates changed; a place outside the coding standard that may refer to dates' },
    (({ items, ...x }) => ({ ...x, why: '3 items of dates changed; a place outside the coding standard that may refer to dates' }))(BEFORE[2]),
    (({ items, ...x }) => ({ ...x, why: '3 items of dates changed; an order fault names dates' }))(BEFORE[3])]);
  // key for key, in the order the tool wrote them before: the same text, so the same digest in the store
  assert.equal(JSON.stringify(earlierForm(now).map(lean)), JSON.stringify(BEFORE));
  // a set already in the earlier form is left as it is
  assert.equal(JSON.stringify(earlierForm(earlierForm(now))), JSON.stringify(earlierForm(now)));
  assert.equal(earlierForm(BEFORE).every((x, i) => x === BEFORE[i]), true);
  const set = reasonsSet(7, 'dates', 'orders', earlierForm(now));
  assert.deepEqual(earlierDigest(now), { digest: set.digest, bytes: set.bytes });
  assert.deepEqual(earlierDigest([]), { digest: reasonsSet(7, 'dates', 'orders', []).digest, bytes: 2 });
});

test('a module with no uses file yet: its reason counts the items and carries them once; no item changed reads as before', () => {
  const r = told(null);
  const [x] = r.told.find((u) => u.user === 'orders').reasons;
  assert.deepEqual(x, { module: 'dates', items: ['Day', 'formatDay', 'parseDay'], found: 'any change', changes: [],
    why: '3 items of dates changed; orders has no uses file yet and imports dates', noUsesFile: 'orders has no uses file yet: its whole tests run' });
  assert.equal(earlierForm([x])[0].why, 'Day, formatDay, parseDay changed; orders has no uses file yet and imports dates');
});

// GitHub's merge of orders' own job into the tranche, checked out, as `p4 test` sees it.
function merged(files) {
  const root = makeRepo(product());
  const base = git(['rev-parse', 'HEAD'], { cwd: root });
  git(['checkout', '-q', '-b', 'job/orders/2'], { cwd: root });
  commit(root, files);
  git(['checkout', '-q', '--detach', base], { cwd: root });
  git(['merge', '-q', '--no-ff', '--no-edit', 'job/orders/2'], { cwd: root });
  return { root, base };
}

test('the related tests picked from the reasons are exactly those picked from their earlier form', () => {
  const now = told().told[0].reasons;
  const { root, base } = merged({ 'README.md': 'x\n' });
  const list = (uses) => relatedList({ dir: root, gitRoot: root, base, after: 'HEAD', module: 'orders', uses });
  const pick = list(now);
  assert.deepEqual(pick, list(BEFORE));
  assert.deepEqual(pick, list(earlierForm(now)));
  // dayOf holds the use of parseDay; bill holds the order fault's place and reaches total, which holds a place outside the
  // standard; plain.test.mjs holds one itself; lonely reaches none
  assert.deepEqual(Object.fromEntries(pick.files.map((f) => [f.file, f.reasons])), {
    'test/orders/bill.test.mjs': ['reaches a piece that holds a place its uses file names for a changed item'],
    'test/orders/day.test.mjs': ['reaches a piece that holds a place its uses file names for a changed item'],
    'test/orders/plain.test.mjs': ['holds a place its uses file names for a changed item'],
  });
  assert.deepEqual(pick.leftOut, ['test/orders/lonely.test.mjs']);
  // the reasons of point 3 alone, in either form
  assert.deepEqual(list(now.slice(1)), list(BEFORE.slice(1)));
  assert.deepEqual(list(now.slice(1)).files.map((f) => f.file), ['test/orders/bill.test.mjs', 'test/orders/plain.test.mjs']);
});

// ---- a merge told before this change, told again: the store holds its sets in the earlier form

// A store in memory that takes a notice's reasons: the heads of a merge's sets, and each event posted.
function store(held = []) {
  const posted = [];
  const sets = new Map(held.map((s) => [`${s.provider}:${s.module}`, { provider: s.provider, module: s.module, digest: s.digest, of: s.of, count: s.count, bytes: s.bytes, complete: true }]));
  const call = (cfg, path, o = {}) => {
    if (o.method === 'POST') {
      const b = o.body.body;
      posted.push(o.body);
      sets.set(`${b.provider}:${b.module}`, { provider: b.provider, module: b.module, digest: b.digest, of: b.of, count: b.count, bytes: b.bytes, complete: true });
      return { seq: posted.length };
    }
    if (/\/uses(\?|$)/.test(path)) return { caps: { notice_reasons: 1 } };
    if (/\/notice\/reasons/.test(path)) return { at_seq: posted.length, sets: [...sets.values()] };
    throw new Error(`not expected: ${path}`);
  };
  return { posted, sets, call };
}
const ctxOf = (s) => {
  const root = mkdtempSync(join(tmpdir(), 'p4-stored-'));
  write(root, { 'process.json': config({ state: { url: 'https://store.example', product: 'shop' } }) });
  return { root, serviceCall: s.call, wait: () => {}, log: () => {} };
};

test('a merge told before this change and told again sends nothing: the store\'s set in the earlier form is known as the same, and its pointer stands', () => {
  const now = told().told[0].reasons;
  // the set as the tool sent it before: the reasons of BEFORE, the first with the before and after it carries
  const before = reasonsSet(7, 'dates', 'orders', [now[0], ...BEFORE.slice(1)]);
  assert.notEqual(before.digest, reasonsSet(7, 'dates', 'orders', now).digest);
  const s = store([before]);
  const out = sendReasons(ctxOf(s), 7, [{ module: 'orders', from: 'dates', uses: now }]);
  assert.equal(s.posted.length, 0);
  assert.deepEqual(out.held, ['dates:orders']);
  assert.deepEqual(out.sent, []);
  // the pointer a job block or a waiting-work entry holds names the set the store holds: its digest and count as they were
  assert.deepEqual(out.sets.get('dates:orders'), { reasons: 4, digest: before.digest });
  // a store that holds nothing, or another set, takes the set as it is now: small
  for (const had of [[], [reasonsSet(7, 'dates', 'orders', BEFORE.slice(0, 2))]]) {
    const fresh = store(had);
    const sent = sendReasons(ctxOf(fresh), 7, [{ module: 'orders', from: 'dates', uses: now }]);
    assert.deepEqual(sent.sent, ['dates:orders']);
    assert.equal(fresh.posted.length, 1);
    assert.equal(fresh.posted[0].body.text, JSON.stringify(now));
    assert.deepEqual(sent.sets.get('dates:orders'), { reasons: 4, digest: reasonsSet(7, 'dates', 'orders', now).digest });
  }
});
