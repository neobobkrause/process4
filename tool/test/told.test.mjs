// Who a merge tells, from rows alone (service/src/store/told.mjs), and the rows it reads (service/src/store/rows.mjs): the
// design of 14 December 2026, section 3, "The store's one step", part 2, and requirement 23 of the owner's reference
// document. The rows are a real product's where the requirement is about reading code; made by hand where it is about the
// rows' form.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readAll, readMerge } from '../lib/mergeread.mjs';
import { git } from '../lib/util.mjs';
import { ifaceRows, useRows } from '../../service/src/store/rows.mjs';
import { memoryLookup, reaches, told } from '../../service/src/store/told.mjs';
import { commit, config, makeRepo } from './helpers.mjs';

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
  // a mock, a marked copy and an order fault are each one row naming the provider's item
  const more = useRows('u', { uses: [use({ item: 'g', type: 'mock' })], copies: [{ provider: 'p', item: 'K', file: 'c.json', pointer: '/0' }], orderFaults: [{ provider: 'z', item: 'h', itemKind: 'function', type: 'call', file: 'a.mjs', side: 'code', line: 1 }] });
  assert.deepEqual(more.map((r) => [r.kind, r.provider, r.item, r.part]), [['mock', 'p', 'g', ''], ['order-fault', 'z', 'h', ''], ['copy', 'p', 'K', '']]);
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
