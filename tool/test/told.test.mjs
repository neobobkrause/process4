// Who a merge tells, from rows alone (service/src/store/told.mjs), and the rows it reads (service/src/store/rows.mjs): the
// design of 14 December 2026, section 3, "The store's one step", part 2, and requirement 23 of the owner's reference
// document. The rows are a real product's where the requirement is about reading code; made by hand where it is about the
// rows' form.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readAll, readBranch, readMerge } from '../lib/mergeread.mjs';
import { git } from '../lib/util.mjs';
import { ifaceRows, useRows } from '../../service/src/store/rows.mjs';
import { reaches, told } from '../../service/src/store/told.mjs';
import { memoryLookup } from './told-lookup.mjs';
import { commit, config, makeRepo } from './helpers.mjs';
import { startStore } from '../../service/test/store-local.mjs';
import { settleAll } from './build-records-helpers.mjs';

const entry = (name) => ({ name, files: [`src/${name}/`], tests: [`test/${name}/`], public: [`src/${name}/index.mjs`] });
const realProduct = (over = {}) => makeRepo({
  'process.json': config({ language_reader: { name: 'typescript', version: '5.6.3', source: ['**/*.mjs'] } }),
  'process/modules/order.txt': 'data\nshow\nrun\n',
  'process/modules/data.json': entry('data'),
  'process/modules/show.json': entry('show'),
  'process/modules/run.json': entry('run'),
  'src/data/index.mjs': '/** @returns {number} */\nexport const size = () => 1;\n',
  'src/data/table.txt': 'a\n',
  'src/data/cli.mjs': "process.stdout.write('data\\n');\n",
  'src/show/index.mjs': "import { readFileSync } from 'node:fs';\n/** @returns {string} */\nexport const table = () => readFileSync(new URL('../data/table.txt', import.meta.url), 'utf8');\n",
  'src/run/index.mjs': "import { spawnSync } from 'node:child_process';\n/** @returns {string} */\nexport const go = () => String(spawnSync(process.execPath, [new URL('../data/cli.mjs', import.meta.url).pathname]).stdout);\n",
  ...over,
});
const head = (root) => git(['rev-parse', 'HEAD'], { cwd: root });
const rowsAt = (root, c) => Object.entries(readAll({ repoDir: root, commit: c, readers: 1 }).rows).flatMap(([m, r]) => r.uses.map((x) => ({ module: m, line: '', ...x })));

// rows made by hand, as rows.mjs makes them from a uses set
const use = (v) => ({ provider: 'p', itemKind: 'function', type: 'call', route: 'direct', standard: true, where: [{ file: 'src/u/a.mjs', side: 'code', line: 1 }], ...v });
const rowsOf = (module, data, line = '') => useRows(module, data).map((r) => ({ module, line, ...r }));
const whoOf = (changed, rows) => told(changed, memoryLookup(rows)).map((t) => [`${t.module}${t.line ? `@${t.line}` : ''}`, t.item, t.part].filter(Boolean).join(' ')).sort();

test('23: a place that reads a provider\'s files by path, or starts its program, hears of any change to those files', () => {
  const root = realProduct();
  const c0 = head(root);
  const rows = rowsAt(root, c0);
  assert.ok(rows.some((r) => r.module === 'show' && r.provider === 'data' && r.part === 'files'), JSON.stringify(rows));
  assert.ok(rows.some((r) => r.module === 'run' && r.provider === 'data' && r.part === 'files'), JSON.stringify(rows));
  // a word added to a file no item reads: no item changed, and both places hear of it
  const c1 = commit(root, { 'src/data/table.txt': 'a\nb\n' });
  const body = readMerge({ repoDir: root, before: c0, after: c1 });
  assert.deepEqual(body.changed, [{ module: 'data', files: true, items: [] }]);
  assert.deepEqual(whoOf(body.changed, rows), ['run files', 'show files']);
  // a change of meaning ARCH names, the files unchanged, reaches no such place
  assert.deepEqual(whoOf([{ module: 'data', files: false, items: [{ item: 'size', parts: [{ part: '', text: 'meaning changed' }] }] }], rows), []);
});

test('23: a line that names no module is not recorded and tells no one', () => {
  const data = {
    module: 'u', written: { commit: 'x', tool: 'y' },
    uses: [],
    outside: [
      { rule: 'R14', file: 'a.mjs', side: 'code', line: 1, mayRefer: [], waitsOn: 'x', tests: [] },
      { rule: 'S1', file: 'a.mjs', side: 'code', line: 2, mayRefer: ['*'], waitsOn: 'x', tests: [] },
      { rule: 'R2', file: 'a.mjs', side: 'code', line: 3, mayRefer: ['^'], waitsOn: 'x', tests: [] },
    ],
    orderFaults: [], copies: [],
    packages: [{ package: 'left-pad', where: [] }],
    takesIn: [{ item: 'f', provider: 'p', providerItem: 'g', part: 'errors' }],
  };
  assert.deepEqual(useRows('u', data), []);
  // one that names a module among others keeps only the module it names
  const named = useRows('u', { outside: [{ rule: 'S6', file: 'a.mjs', side: 'code', line: 4, mayRefer: ['^', 'p'], waitsOn: 'x', tests: [] }] });
  assert.deepEqual(named.map((r) => [r.provider, r.item, r.part, r.kind]), [['p', '', 'files', 'outside']]);
});

test('the owner\'s decision of 9 December 2026: takes-in and the written stamp are not stored', () => {
  const rows = useRows('u', { written: { commit: 'x' }, uses: [use({ item: 'f' })], takesIn: [{ item: 'g', provider: 'p', providerItem: 'f', part: 'errors' }] });
  assert.equal(rows.length, 1);
  assert.ok(!rows[0].data.includes('takesIn') && !rows[0].data.includes('written'));
});

test('23: a read of one member hears only of a change to that member; the whole value hears of any member\'s', () => {
  const rows = [
    ...rowsOf('reader', { uses: [use({ item: 'Day', itemKind: 'type', type: 'read', value: 'member', member: 'year' })] }),
    ...rowsOf('whole', { uses: [use({ item: 'Day', itemKind: 'type', type: 'pass on', value: 'whole' })] }),
    ...rowsOf('namer', { uses: [use({ item: 'Day', itemKind: 'type', type: 'type named', value: 'none' })] }),
  ];
  assert.deepEqual(rows.map((r) => r.part), ['.year', '', 'name']);
  const of = (part) => whoOf([{ module: 'p', files: true, items: [{ item: 'Day', parts: [{ part, text: 'x' }] }] }], rows);
  assert.deepEqual(of('.year'), ['reader Day .year', 'whole Day .year']);
  assert.deepEqual(of('.month'), ['whole Day .month']);
  assert.deepEqual(of('+note'), ['whole Day +note']);
  // a use that only names the kind hears of the kind's change as a whole, never of a member's
  assert.deepEqual(of(''), ['namer Day', 'reader Day', 'whole Day']);
});

test('23: a member that is an item of its own hears of that member\'s change; a class\'s static member not of an instance member\'s', () => {
  const rows = [
    ...rowsOf('finder', { uses: [use({ item: 'Rooms.find', itemKind: 'method' })] }),
    ...rowsOf('lister', { uses: [use({ item: 'Rooms.list', itemKind: 'method' })] }),
    ...rowsOf('stat', { uses: [use({ item: 'Quote.make', itemKind: 'class member' })] }),
    ...rowsOf('inst', { uses: [use({ item: 'Quote#total', itemKind: 'class member' })] }),
  ];
  const of = (item, part) => whoOf([{ module: 'p', files: true, items: [{ item, parts: [{ part, text: 'x' }] }] }], rows);
  assert.deepEqual(of('Rooms', '.find'), ['finder Rooms .find']);
  assert.deepEqual(of('Quote', '#make'), []);
  assert.deepEqual(of('Quote', '#total'), ['inst Quote #total']);
  assert.deepEqual(of('Rooms', ''), ['finder Rooms', 'lister Rooms']);
});

test('a change only inside kinds changed member by member tells no use that calls the item, and tells one that hands it on', () => {
  const rows = [
    ...rowsOf('caller', { uses: [use({ item: 'parse', type: 'call' })] }),
    ...rowsOf('importer', { uses: [use({ item: 'parse', type: 'import' })] }),
    ...rowsOf('table', { uses: [use({ item: 'parse', type: 'handed on' })] }),
  ];
  assert.deepEqual(whoOf([{ module: 'p', files: true, items: [{ item: 'parse', parts: [{ part: 'inside', text: 'x' }] }] }], rows), ['table parse inside']);
  assert.equal(reaches(rows[0], 'parse', ''), true);
});

test('23: a provider\'s own rows tell it nothing, and a later merge\'s changed module tells no one through an earlier one\'s parts', () => {
  const rows = [...rowsOf('p', { uses: [use({ provider: 'q', item: 'f' })] }), ...rowsOf('u', { uses: [use({ item: 'f' })] })];
  assert.deepEqual(whoOf([{ module: 'p', files: true, items: [{ item: 'f', parts: [{ part: '', text: 'removed' }] }] }], rows), ['u f']);
  assert.deepEqual(whoOf([{ module: 'q', files: true, items: [] }], rows), []);
});

test('an open job\'s branch rows are told on their line, apart from the module\'s current rows', () => {
  const rows = [...rowsOf('u', { uses: [use({ item: 'f' })] }), ...rowsOf('u', { uses: [use({ item: 'g' })] }, '42')];
  const t = told([{ module: 'p', files: true, items: [{ item: 'f', parts: [{ part: '', text: 'removed' }] }, { item: 'g', parts: [{ part: '', text: 'removed' }] }] }], memoryLookup(rows));
  assert.deepEqual(t, [
    { module: 'u', line: '', provider: 'p', item: 'f', part: '', text: 'removed' },
    { module: 'u', line: '42', provider: 'p', item: 'g', part: '', text: 'removed' },
  ]);
});

test('18 and 23: a use through a middle module names that module too (n 1), and hears of a change to its item there', () => {
  const rows = rowsOf('u', { uses: [use({ item: 'f', route: { via: 'mid', item: 'f' } })] });
  assert.deepEqual(rows.map((r) => [r.n, r.provider, r.item]), [[0, 'p', 'f'], [1, 'mid', 'f']]);
  assert.deepEqual(whoOf([{ module: 'mid', files: true, items: [{ item: 'f', parts: [{ part: '', text: 'removed' }] }] }], rows), ['u f']);
});

test('one row for each entry and name, keyed by what the entry is apart from its places', () => {
  const a = useRows('u', { uses: [use({ item: 'f' })] });
  const b = useRows('u', { uses: [use({ item: 'f', where: [{ file: 'src/u/b.mjs', side: 'code', line: 9 }] })] });
  assert.equal(a[0].key, b[0].key);
  assert.notEqual(a[0].data, b[0].data);
  // a mock and a marked copy are each one row naming the provider's item; an order fault one row naming the module
  const more = useRows('u', { uses: [use({ item: 'g', type: 'mock' })], copies: [{ provider: 'p', item: 'K', file: 'c.json', pointer: '/0' }], orderFaults: [{ provider: 'z', item: 'h', itemKind: 'function', type: 'call', file: 'a.mjs', side: 'code', line: 1 }] });
  assert.deepEqual(more.map((r) => [r.kind, r.provider, r.item, r.part]), [['mock', 'p', 'g', ''], ['order-fault', 'z', '', 'module'], ['copy', 'p', 'K', '']]);
});

test('audit 14, rule 2 (nothing stored twice): an entry\'s data is on its first row alone, and the lookup answers each row with it', () => {
  const rows = rowsOf('u', { uses: [use({ item: 'f', type: 'handed on', route: { via: 'mid', item: 'f' } })] });
  assert.deepEqual(rows.map((r) => [r.n, r.provider, r.data === null]), [[0, 'p', false], [1, 'mid', true]]);
  const [viaMid] = memoryLookup(rows).naming('mid', 'f');
  assert.equal(viaMid.data, rows[0].data);
  // and a change only inside kinds, which reads the use's type from the data, still tells the use through the middle module
  assert.deepEqual(whoOf([{ module: 'mid', files: true, items: [{ item: 'f', parts: [{ part: 'inside', text: 'x' }] }] }], rows), ['u f inside']);
});

test('design section 2: what a module offers, item by item and part by part', () => {
  const rec = {
    Day: { kind: 'kind', handsBack: { k: 'obj', name: 'Day', props: { year: { t: { k: 'prim', n: 'number' } }, note: { t: { k: 'prim', n: 'string' }, opt: true } } }, bounds: [] },
    Rooms: { kind: 'handle kind', handsBack: { k: 'names', names: ['find', 'list'] }, bounds: [] },
    Quote: { kind: 'class', accepts: { k: 'params', items: [] }, handsBack: { k: 'obj', name: 'Quote', props: { total: { t: { k: 'prim', n: 'number' } } } }, bounds: [] },
    parse: { kind: 'function', accepts: { k: 'params', items: [] }, handsBack: { k: 'prim', n: 'string' }, bounds: [], code: 'abc' },
  };
  const rows = ifaceRows('p', rec);
  assert.deepEqual(rows.map((r) => `${r.item} ${r.part}`.trim()), ['Day', 'Day .note', 'Day .year', 'Quote', 'Quote #total', 'Rooms', 'Rooms .find', 'Rooms .list', 'parse']);
  assert.equal(rows.find((r) => r.item === 'Rooms' && r.part === '.find').data, null);
});

// A product whose middle module, shop, writes its own kind Price as a copy of money's Amount (an S4 place naming money) and
// holds an order fault (it imports late, a later module); front reads Price.
const AMOUNT = (member = 'cents', rate = 'number') => `/**\n * @typedef {{${member}: number}} Amount\n */\n/** @param {number} n @returns {Amount} */\nexport const amount = (n) => ({ ${member}: n });\n/** @returns {${rate}} */\nexport const rate = () => /** @type {any} */ (1);\n`;
const LATER = (ret = 'number') => `/** @returns {${ret}} */\nexport const later = () => /** @type {any} */ (1);\n`;
const copyProduct = (over = {}) => makeRepo({
  'process.json': config({ language_reader: { name: 'typescript', version: '5.6.3', source: ['**/*.mjs'] } }),
  'process/modules/order.txt': 'money\nshop\nfront\nlate\n',
  ...Object.fromEntries(['money', 'shop', 'front', 'late'].map((m) => [`process/modules/${m}.json`, entry(m)])),
  'src/money/index.mjs': AMOUNT(),
  'src/money/notes.txt': 'a\n',
  'src/shop/index.mjs': "import { amount } from '../money/index.mjs';\nimport { later } from '../late/index.mjs';\n/**\n * @typedef {{cents: number}} Price\n */\n/** @param {number} n @returns {Price} */\nexport function price(n) { /** @type {Price} */ const p = amount(n); return p; }\n/** @returns {number} */\nexport const l = () => later();\n",
  'src/front/index.mjs': "import { price } from '../shop/index.mjs';\n/** @returns {number} */\nexport function show() { return price(2).cents; }\n",
  'src/late/index.mjs': LATER(),
  ...over,
});
/** Who a merge from `before` to `after` of the product at `root` tells, as told reads the rows of `before` (the store's). */
const toldAt = (root, before, after) => whoOf(readMerge({ repoDir: root, before, after }).changed, rowsAt(root, before));

test('design part 2 §7 point 3 (who-is-told.md point 1): a place outside the standard that names a module, and an order fault naming it, hear of a change to any item of that module, never of its files alone', () => {
  const root = copyProduct();
  const c0 = head(root);
  // the rows as the reader makes them: shop's S4 place and its order fault each name a module, as a module
  const rows = rowsAt(root, c0).filter((r) => r.module === 'shop' && r.part === 'module');
  assert.deepEqual(rows.map((r) => [r.kind, r.provider, r.item]).sort(), [['order-fault', 'late', ''], ['order-fault', 'late', ''], ['outside', 'money', '']]);
  // an item of money that shop's code never uses changed: shop's place names money, and is told
  const c1 = commit(root, { 'src/money/index.mjs': AMOUNT('cents', 'string') });
  assert.deepEqual(toldAt(root, c0, c1), ['shop module']);
  // an item of late changed: the order fault naming late is told
  const c2 = commit(root, { 'src/late/index.mjs': LATER('string') });
  assert.deepEqual(toldAt(root, c1, c2), ['shop module']);
  // money's files changed, no item: no one
  const c3 = commit(root, { 'src/money/notes.txt': 'a\nb\n' });
  assert.deepEqual(toldAt(root, c2, c3), []);
});

test('design part 2 §7 point 2: a module that reads a kind a middle module wrote as a copy of another module\'s kind is told when the original changes', () => {
  const root = copyProduct();
  const c0 = head(root);
  const c1 = commit(root, { 'src/money/index.mjs': AMOUNT('minor') });
  // shop is told by its own use of Amount (and its place naming money); front, which reads only shop's Price, by the copy
  assert.deepEqual(toldAt(root, c0, c1), ['front Price .cents', 'shop Amount +minor', 'shop Amount .cents', 'shop module']);
  const t = told(readMerge({ repoDir: root, before: c0, after: c1 }).changed, memoryLookup(rowsAt(root, c0))).find((x) => x.module === 'front');
  assert.equal(t.provider, 'shop');
  assert.match(t.text, /^Price of shop is a copy of Amount of money, which changed: Amount \.cents: member cents removed: /);
});

// money's Amount with a second member x; money's take and late's lt each take an object of members shop never uses
const AMOUNT_X = `/**\n * @typedef {{cents: number, x: number}} Amount\n */\n/** @param {number} n @returns {Amount} */\nexport const amount = (n) => ({ cents: n, x: 0 });\n/** @returns {number} */\nexport const rate = () => /** @type {any} */ (1);\n`;
const TAKE = (members) => `/** @param {{${members}}} x @returns {number} */\nexport const take = (x) => Number(x.cents);\n`;
const LT = (members) => `/** @param {{${members}}} x @returns {number} */\nexport const lt = (x) => Number(x.a);\n`;

test('requirement 23 ("a user is told only when the part of an item it actually uses changed"): a reader of a copy is told only where the part of the copy it uses changed', () => {
  const root = copyProduct();
  const c0 = head(root);
  // Amount gains a required member x: shop, which holds Amount whole, hears of it; front reads only Price's cents and does not
  const c1 = commit(root, { 'src/money/index.mjs': AMOUNT_X });
  assert.deepEqual(toldAt(root, c0, c1), ['shop Amount +x', 'shop module']);
  // Amount's cents goes: front, reading Price.cents, hears of that member of the copy
  const c2 = commit(root, { 'src/money/index.mjs': AMOUNT('minor') });
  assert.ok(toldAt(root, c1, c2).includes('front Price .cents'));
});

test('design part 2 §7 point 3 ("unless it only asks less of what it took (... a member dropped)"): a place naming a module and an order fault naming it are not told of a change that only asks less', () => {
  const root = copyProduct({ 'src/money/index.mjs': AMOUNT() + TAKE('cents: number, note: string'), 'src/late/index.mjs': LATER() + LT('a: number, b: number') });
  const c0 = head(root);
  // money's take no longer takes note: shop's place naming money is not told
  const c1 = commit(root, { 'src/money/index.mjs': AMOUNT() + TAKE('cents: number') });
  assert.deepEqual(toldAt(root, c0, c1), []);
  assert.deepEqual(readMerge({ repoDir: root, before: c0, after: c1 }).changed[0].items.map((i) => [i.item, i.asksLess]), [['take', true]]);
  // late's lt no longer takes b: the order fault naming late is not told
  const c2 = commit(root, { 'src/late/index.mjs': LATER() + LT('a: number') });
  assert.deepEqual(toldAt(root, c1, c2), []);
  // lt now takes a text where it took a number: that asks more, and the order fault is told
  const c3 = commit(root, { 'src/late/index.mjs': LATER() + LT('a: string') });
  assert.deepEqual(toldAt(root, c2, c3), ['shop module']);
});

// money's give takes an object and hands one back
const GIVE = (takes, gives) => `/** @param {{${takes}}} x @returns {{${gives}}} */\nexport const give = (x) => /** @type {any} */ ({ cents: Number(x.cents) });\n`;

test('N10, design part 2 §7 point 3 ("unless it only asks less of what it took (a kind widened in place, a member dropped)") and requirement 24 ("an addition ... tells no one"): an item that drops a member from what it takes and otherwise only adds to what it hands back asks less; its words say so, and no place naming the module is told', () => {
  const root = copyProduct({ 'src/money/index.mjs': AMOUNT() + GIVE('cents: number, note: string', 'cents: number') });
  const c0 = head(root);
  // give no longer takes note, and hands back a member more: the member added is no change; it only asks less
  const c1 = commit(root, { 'src/money/index.mjs': AMOUNT() + GIVE('cents: number', 'cents: number, extra: number') });
  const [give] = readMerge({ repoDir: root, before: c0, after: c1 }).changed[0].items;
  assert.equal(give.item, 'give');
  assert.equal(give.asksLess, true);
  assert.doesNotMatch(give.parts.map((p) => p.text).join('; '), /hands back differently/);
  assert.deepEqual(toldAt(root, c0, c1), []);
  // give now hands back cents as a text: that is a change, and asks more than less; the place naming money is told
  const c2 = commit(root, { 'src/money/index.mjs': AMOUNT() + GIVE('cents: number', 'cents: string, extra: number') });
  assert.deepEqual(readMerge({ repoDir: root, before: c1, after: c2 }).changed[0].items.map((i) => [i.item, !!i.asksLess]), [['give', false]]);
  assert.deepEqual(toldAt(root, c1, c2), ['shop module']);
});

test('design section 3, the store\'s one step, part 2, on workerd: the real merge step tells the place naming a module, the order fault, and the reader of a copy', async () => {
  const root = copyProduct();
  const c0 = head(root);
  const all = readAll({ repoDir: root, commit: c0, readers: 1 });
  const s = await startStore();
  try {
    const p = 'told';
    const mods = ['money', 'shop', 'front', 'late'];
    for (const m of mods) await s.post(p, '/fill/rows', { module: m, uses: { put: all.rows[m].uses }, interface: { put: all.rows[m].interface } });
    await s.post(p, '/fill', { commit: c0, modules: mods.map((name, place) => ({ name, place, converted: true })), round: { tranche: 't1', number: 1 } });
    await settleAll(s, p);
    const notices = async (m) => (await s.get(p, '/module', { name: m })).notices.map((n) => [n.provider, n.item, n.part].filter(Boolean).join(' ')).sort();
    // an item of money that shop never uses: shop's place naming money hears of it; front of nothing
    const c1 = commit(root, { 'src/money/index.mjs': AMOUNT('cents', 'string') });
    await s.post(p, '/merge', { commit: c1, compared: c0, kind: 'other', changed: readMerge({ repoDir: root, before: c0, after: c1 }).changed });
    assert.deepEqual(await notices('shop'), ['money module']);
    assert.deepEqual(await notices('front'), []);
    // Amount's member renamed: front, reading shop's copy Price, is told
    const c2 = commit(root, { 'src/money/index.mjs': AMOUNT('minor', 'string') });
    await s.post(p, '/merge', { commit: c2, compared: c1, kind: 'other', changed: readMerge({ repoDir: root, before: c1, after: c2 }).changed });
    assert.deepEqual(await notices('front'), ['shop Price .cents']);
    // an item of late, a later module shop imports: its order fault hears of it
    const c3 = commit(root, { 'src/late/index.mjs': LATER('string') });
    const out = await s.post(p, '/merge', { commit: c3, compared: c2, kind: 'other', changed: readMerge({ repoDir: root, before: c2, after: c3 }).changed });
    assert.equal(out.count, 3);
    assert.deepEqual(await notices('shop'), ['late module', 'money Amount +minor', 'money Amount .cents', 'money module']);
  } finally { await s.stop(); }
});

test('requirement 23 and design part 2 §7 point 3, on workerd: the real merge step tells no place of a change that only asks less, and a reader of a copy only where the part it uses changed', async () => {
  const root = copyProduct({ 'src/money/index.mjs': AMOUNT() + TAKE('cents: number, note: string') });
  const c0 = head(root);
  const all = readAll({ repoDir: root, commit: c0, readers: 1 });
  const s = await startStore();
  try {
    const p = 'less';
    const mods = ['money', 'shop', 'front', 'late'];
    for (const m of mods) await s.post(p, '/fill/rows', { module: m, uses: { put: all.rows[m].uses }, interface: { put: all.rows[m].interface } });
    await s.post(p, '/fill', { commit: c0, modules: mods.map((name, place) => ({ name, place, converted: true })), round: { tranche: 't1', number: 1 } });
    await settleAll(s, p);
    const notices = async (m) => (await s.get(p, '/module', { name: m })).notices.map((n) => [n.provider, n.item, n.part].filter(Boolean).join(' ')).sort();
    // take no longer takes note: no one is told, shop's place naming money included
    const c1 = commit(root, { 'src/money/index.mjs': AMOUNT() + TAKE('cents: number') });
    await s.post(p, '/merge', { commit: c1, compared: c0, kind: 'other', changed: readMerge({ repoDir: root, before: c0, after: c1 }).changed });
    assert.deepEqual([await notices('shop'), await notices('front')], [[], []]);
    // Amount gains a required member: shop hears of it; front, reading only Price's cents, does not
    const c2 = commit(root, { 'src/money/index.mjs': AMOUNT_X + TAKE('cents: number') });
    await s.post(p, '/merge', { commit: c2, compared: c1, kind: 'other', changed: readMerge({ repoDir: root, before: c1, after: c2 }).changed });
    assert.deepEqual([await notices('shop'), await notices('front')], [['money Amount +x', 'money module'], []]);
  } finally { await s.stop(); }
});

test('requirement 24 and the design\'s push step, on workerd: the preflight shows only what would tell; an item\'s implementation or a constant\'s value within its type shows nothing', async () => {
  const MONEY = (body = 'return 1;', limit = 5, ret = 'number') => `/** @type {number} */\nexport const LIMIT = ${limit};\n/** @returns {${ret}} */\nexport function rate() { ${body} }\n`;
  const root = makeRepo({
    'process.json': config({ language_reader: { name: 'typescript', version: '5.6.3', source: ['**/*.mjs'] } }),
    'process/modules/order.txt': 'money\nshop\n',
    ...Object.fromEntries(['money', 'shop'].map((m) => [`process/modules/${m}.json`, entry(m)])),
    'src/money/index.mjs': MONEY(),
    'src/shop/index.mjs': "import { rate, LIMIT } from '../money/index.mjs';\n/** @returns {number} */\nexport const go = () => rate() + LIMIT;\n",
  });
  const c0 = head(root);
  const all = readAll({ repoDir: root, commit: c0, readers: 1 });
  const s = await startStore();
  try {
    const p = 'pre';
    for (const m of ['money', 'shop']) await s.post(p, '/fill/rows', { module: m, uses: { put: all.rows[m].uses }, interface: { put: all.rows[m].interface } });
    await s.post(p, '/fill', { commit: c0, modules: ['money', 'shop'].map((name, place) => ({ name, place, converted: true })), round: { tranche: 't1', number: 1 }, requirements: [{ module: 'money', number: 'R1' }] });
    await settleAll(s, p);
    await s.post(p, '/job/open', { pr: '7', module: 'money', kind: 'ordinary', session: 's7' });
    const preflight = async (text) => {
      const h = commit(root, { 'src/money/index.mjs': text });
      const b = readBranch({ repoDir: root, head: h, module: 'money' });
      const held = await s.get(p, '/rows', { module: 'money', line: '7' });
      await s.post(p, '/push', { pr: '7', uses: { put: b.uses, del: held.uses.map(([k]) => k).filter((k) => !b.uses.some((r) => r.key === k)) }, interface: { put: b.interface, del: held.interface.map(([item, part]) => ({ item, part })).filter((x) => !b.interface.some((r) => r.item === x.item && r.part === x.part)) } });
      const r = await s.get(p, '/preflight', { pr: '7' });
      return { changes: r.changes.map((c) => c.item), told: r.told.map((t) => `${t.module} ${t.item}`) };
    };
    assert.deepEqual(await preflight(MONEY('return 2;')), { changes: [], told: [] });
    assert.deepEqual(await preflight(MONEY('return 2;', 6)), { changes: [], told: [] });
    assert.deepEqual(await preflight(MONEY('return 2;', 6, 'string')), { changes: ['rate'], told: ['shop rate'] });
  } finally { await s.stop(); }
});

test('requirement 24 ("an addition ... tells no one") and the design\'s push step, on workerd: the preflight shows no pure addition as a change; a required member added, or a member removed, it shows', async () => {
  const MONEY = (members) => `/**\n * @typedef {{${members}}} Amount\n */\n/** @returns {number} */\nexport const rate = () => 1;\n`;
  const root = makeRepo({
    'process.json': config({ language_reader: { name: 'typescript', version: '5.6.3', source: ['**/*.mjs'] } }),
    'process/modules/order.txt': 'money\nshop\n',
    ...Object.fromEntries(['money', 'shop'].map((m) => [`process/modules/${m}.json`, entry(m)])),
    'src/money/index.mjs': MONEY('cents: number'),
    'src/shop/index.mjs': "/** @param {import('../money/index.mjs').Amount} a @returns {string} */\nexport const go = (a) => JSON.stringify(a);\n",
  });
  const c0 = head(root);
  const all = readAll({ repoDir: root, commit: c0, readers: 1 });
  const s = await startStore();
  try {
    const p = 'add';
    for (const m of ['money', 'shop']) await s.post(p, '/fill/rows', { module: m, uses: { put: all.rows[m].uses }, interface: { put: all.rows[m].interface } });
    await s.post(p, '/fill', { commit: c0, modules: ['money', 'shop'].map((name, place) => ({ name, place, converted: true })), round: { tranche: 't1', number: 1 }, requirements: [{ module: 'money', number: 'R1' }] });
    await settleAll(s, p);
    await s.post(p, '/job/open', { pr: '8', module: 'money', kind: 'ordinary', session: 's8' });
    const preflight = async (text) => {
      const h = commit(root, { 'src/money/index.mjs': text });
      const b = readBranch({ repoDir: root, head: h, module: 'money' });
      const held = await s.get(p, '/rows', { module: 'money', line: '8' });
      await s.post(p, '/push', { pr: '8', uses: { put: b.uses, del: held.uses.map(([k]) => k).filter((k) => !b.uses.some((r) => r.key === k)) }, interface: { put: b.interface, del: held.interface.map(([item, part]) => ({ item, part })).filter((x) => !b.interface.some((r) => r.item === x.item && r.part === x.part)) } });
      const r = await s.get(p, '/preflight', { pr: '8' });
      return { changes: r.changes.map((c) => `${c.item} ${c.part}`.trim()), told: [...new Set(r.told.map((t) => `${t.module} ${t.item}`))] };
    };
    // an optional member added to Amount, and a new item: pure additions, shown as no change and telling no one
    assert.deepEqual(await preflight(`${MONEY('cents: number, note?: string')}export const fresh = 1;\n`), { changes: [], told: [] });
    // a required member added: a change, which tells shop, which holds an Amount whole
    assert.deepEqual(await preflight(MONEY('cents: number, x: number')), { changes: ['Amount .x'], told: ['shop Amount'] });
    // a member removed: a change
    assert.deepEqual(await preflight(MONEY('x: number')), { changes: ['Amount .cents', 'Amount .x'], told: ['shop Amount'] });
  } finally { await s.stop(); }
});

test('N9, the design\'s push step ("what a merge of this branch would change and whom it would tell") and part 2 §7 point 3, on workerd: the preflight tells no place of a change that only asks less, and no reader of the module\'s files before the job has pushed', async () => {
  const root = makeRepo({
    'process.json': config({ language_reader: { name: 'typescript', version: '5.6.3', source: ['**/*.mjs'] } }),
    'process/modules/order.txt': 'money\nshop\nshow\nlate\n',
    ...Object.fromEntries(['money', 'shop', 'show', 'late'].map((m) => [`process/modules/${m}.json`, entry(m)])),
    'src/money/index.mjs': AMOUNT() + TAKE('cents: number, note: string'),
    'src/money/table.txt': 'a\n',
    'src/shop/index.mjs': "import { amount } from '../money/index.mjs';\nimport { later } from '../late/index.mjs';\n/**\n * @typedef {{cents: number}} Price\n */\n/** @param {number} n @returns {Price} */\nexport function price(n) { /** @type {Price} */ const p = amount(n); return p; }\n/** @returns {number} */\nexport const l = () => later();\n",
    'src/show/index.mjs': "import { readFileSync } from 'node:fs';\n/** @returns {string} */\nexport const table = () => readFileSync(new URL('../money/table.txt', import.meta.url), 'utf8');\n",
    'src/late/index.mjs': LATER(),
  });
  const c0 = head(root);
  const all = readAll({ repoDir: root, commit: c0, readers: 1 });
  const mods = ['money', 'shop', 'show', 'late'];
  const s = await startStore();
  try {
    const p = 'n9';
    for (const m of mods) await s.post(p, '/fill/rows', { module: m, uses: { put: all.rows[m].uses }, interface: { put: all.rows[m].interface } });
    await s.post(p, '/fill', { commit: c0, modules: mods.map((name, place) => ({ name, place, converted: true })), round: { tranche: 't1', number: 1 }, requirements: [{ module: 'money', number: 'R1' }] });
    await settleAll(s, p);
    await s.post(p, '/job/open', { pr: '9', module: 'money', kind: 'ordinary', session: 's9' });
    const told = async () => [...new Set((await s.get(p, '/preflight', { pr: '9' })).told.map((t) => `${t.module} ${t.item || t.part}`))].sort();
    // before the job's first push: nothing differs, and no reader of money's files is told
    assert.deepEqual(await told(), []);
    // take no longer takes note: it only asks less; shop's place naming money and its order fault are not told; show reads
    // money's files, which the push changed
    const h = commit(root, { 'src/money/index.mjs': AMOUNT() + TAKE('cents: number') });
    const b = readBranch({ repoDir: root, head: h, module: 'money' });
    await s.post(p, '/push', { pr: '9', uses: { put: b.uses }, interface: { put: b.interface } });
    const r = await s.get(p, '/preflight', { pr: '9' });
    assert.deepEqual(r.changes.map((c) => c.item), ['take']);
    assert.deepEqual(await told(), ['show files']);
    // the merge's own mark agrees
    assert.deepEqual(readMerge({ repoDir: root, before: c0, after: h }).changed[0].items.map((i) => [i.item, i.asksLess]), [['take', true]]);
  } finally { await s.stop(); }
});
