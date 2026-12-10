// GET /uses/rows asked narrowly (usestable.mjs usesRowsQuery; the tool's notify asks so, usesnarrow.mjs): `under` gives the
// rows of an item and of its members and fields alone, as the tool's notice matches a used item to a changed one; `hands`
// only the rows that hand their provider on, read a bounded part at a time; `cap` a larger page, at most USES_PAGE_BYTES.
// Each answer is checked against the rows named, sieved here by the rule itself.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { USES_PAGE_BYTES, USES_UNDER_MAX, usesRowsQuery } from '../src/usestable.mjs';
import { rowNames, usesRows } from '../src/usesrows.mjs';
import { USES_CAPS } from '../src/views.mjs';
import { C, memStore, wholeSet } from './usesmem.mjs';

const place = (i) => ({ file: 'src/a.mjs', side: 'code', line: i + 1 });
const use = (provider, item, type = 'call', more = {}) => ({ provider, item, itemKind: 'function', type, route: 'direct', standard: true, where: [place(1)], ...more });
const ITEMS = ['Amount', 'Amount.cents', 'Amount#total', 'Amount.cents.unit', 'Amounts', 'Amount-x', 'Amount/y', 'Amount$', 'Amoun', 'amount', 'Rooms', 'Rooms.find', '*', 'op:pay', 'a,b', 'a,b.c'];
const file = (module, n) => ({
  module, providers: ['dates'],
  uses: [
    ...ITEMS.map((item) => use('dates', item)),
    use('dates', 'Day', 're-export'), use('dates', '*', 'import'), use('dates', '*', 'call'), use('other', 'Amount.cents'), use('other', 'x', 're-export'),
    { ...use('dates', 'stub', 'mock') }, { ...use('late', 'Amount', 'read'), route: { via: 'dates', item: 'Amount.cents' } },
    ...Array.from({ length: n }, (_, i) => use('dates', `filler${i}`, 'call', { where: Array.from({ length: 40 }, (_x, j) => ({ ...place(j), in: `a-long-function-name-${i}-${j}` })) })),
  ],
  outside: [{ rule: 'S4', file: 'src/a.mjs', line: 3, item: 'Mine', relabels: { provider: 'dates', item: 'Amount' }, mayRefer: [] }, { rule: 'R1', file: 'src/a.mjs', line: 4, mayRefer: ['dates'] }],
  orderFaults: [{ provider: 'dates', item: 'Amount.cents', file: 'src/a.mjs', line: 9 }],
  copies: [{ provider: 'dates', item: 'Amount.cents', file: 'x.json', pointer: '/a' }, { provider: 'dates', item: 'Other', file: 'x.json', pointer: '/b' }],
});

function store() {
  const x = memStore();
  const files = { orders: file('orders', 0), report: file('report', 300), misc: file('misc', 2) };
  Object.entries(files).forEach(([m, f], i) => x.sendAll(wholeSet(m, C(String(i + 1)), C('a'), f).events));
  const all = Object.entries(files).flatMap(([m, f]) => usesRows(f).rows.map((row) => ({ module: m, row })));
  return { x, all };
}
const every = (x, ask) => {
  const out = []; let after = 0; let pages = 0;
  for (;;) {
    const r = usesRowsQuery(x.q, x.st.s, { ...ask, after });
    pages += 1;
    out.push(...r.rows.map(({ module, row }) => ({ module, row })));
    if (r.next == null || r.next <= after) break;
    after = r.next;
  }
  return { rows: out, pages };
};
const matches = (changed, used) => used === changed || used.startsWith(`${changed}.`) || used.startsWith(`${changed}#`);
const sorted = (rows) => rows.map((r) => JSON.stringify(r)).sort();

test('the store says it takes the narrow question', () => { assert.equal(USES_CAPS.narrow_rows, 1); });

test('under: the rows naming a module by an item, or by a member or field of it, and no other item; a name with no item still counts', () => {
  const { x, all } = store();
  for (const under of [['Amount'], ['Amount.cents'], ['Rooms', 'Amount#total'], ['a,b'], ['nothing']]) {
    for (const kinds of [null, 'use,mock,copy']) {
      const got = every(x, { names: 'dates', under: JSON.stringify(under), ...(kinds ? { kinds } : {}) }).rows;
      const want = all.filter(({ row }) => (!kinds || kinds.split(',').includes(row.k))
        && rowNames(row).some((n) => n.name === 'dates' && (n.item === null || under.some((u) => matches(u, n.item)))));
      assert.deepEqual(sorted(got), sorted(want), `${under} ${kinds}`);
      assert.ok(under[0] === 'nothing' || got.some((r) => r.row.k !== 'outside'), `${under}: some row by item`);
    }
  }
  // with commas between, as `items` is written; and with `items`, either counts
  assert.deepEqual(sorted(every(x, { names: 'dates', under: 'Rooms,Amount#total' }).rows), sorted(every(x, { names: 'dates', under: '["Rooms","Amount#total"]' }).rows));
  const both = every(x, { names: 'dates', under: '["Rooms"]', items: '*,stub', kinds: 'use,mock' }).rows;
  assert.deepEqual([...new Set(both.map((r) => r.row.v.item))].sort(), ['*', 'Rooms', 'Rooms.find', 'stub']);
  // a use that came through the module is found by the item it came through as (the names a row is found by)
  assert.ok(every(x, { names: 'dates', under: '["Amount.cents"]', kinds: 'use' }).rows.some((r) => r.row.v.provider === 'late'));
});

test('under: more items than a question takes, or a list that is no list of names, is refused', () => {
  const { x } = store();
  const many = Array.from({ length: USES_UNDER_MAX + 1 }, (_, i) => `i${i}`);
  assert.throws(() => usesRowsQuery(x.q, x.st.s, { names: 'dates', under: JSON.stringify(many) }), (e) => e.status === 400);
  assert.throws(() => usesRowsQuery(x.q, x.st.s, { names: 'dates', under: '[1]' }), (e) => e.status === 400);
  // more bound values than one statement of the object takes: refused as a question, not failed as a statement
  assert.throws(() => usesRowsQuery(x.q, x.st.s, { names: 'dates', under: JSON.stringify(many.slice(1)), items: Array.from({ length: 40 }, (_, i) => `j${i}`).join(',') }), (e) => e.status === 400);
  assert.equal(usesRowsQuery(x.q, x.st.s, { names: 'dates', under: JSON.stringify(many.slice(1)), items: Array.from({ length: 20 }, (_, i) => `j${i}`).join(','), kinds: 'use,mock,copy' }).next, null);
});

test('hands: only the rows that hand the module on (a re-export, an import of its module object), read a bounded part at a time', () => {
  const { x, all } = store();
  const hand = ({ row }) => (row.k === 'use' || row.k === 'mock') && (row.v.type === 're-export' || (row.v.item === '*' && row.v.type === 'import'));
  for (const names of ['dates', 'dates,other', 'other', 'nobody']) {
    const got = every(x, { names, hands: 'on', kinds: 'use,mock' });
    const want = all.filter((r) => hand(r) && rowNames(r.row).some((n) => names.split(',').includes(n.name)));
    assert.deepEqual(sorted(got.rows), sorted(want), names);
  }
  assert.equal(every(x, { names: 'dates', hands: 'on' }).rows.length, 6);
  // a page ends at its rows or bytes though more follow: the cursor goes on from the last row read
  const small = every(x, { names: 'dates', hands: 'on', limit: 1 });
  assert.equal(small.rows.length, 6);
  assert.ok(small.pages > 1, `${small.pages} pages`);
});

test('cap: a page of the rows asked for holds about that many bytes, at most a page\'s', () => {
  const { x } = store();
  const size = (r) => r.rows.reduce((n, y) => n + JSON.stringify(y.row).length, 0);
  const small = usesRowsQuery(x.q, x.st.s, { names: 'dates' });
  assert.ok(small.next != null && size(small) < 500 * 1024, 'the default page');
  const large = usesRowsQuery(x.q, x.st.s, { names: 'dates', cap: 4 * 1024 * 1024 });
  assert.equal(large.next, null);
  assert.ok(size(large) > size(small));
  assert.deepEqual(sorted(every(x, { names: 'dates' }).rows), sorted(large.rows.map(({ module, row }) => ({ module, row }))));
  assert.ok(USES_PAGE_BYTES >= 4 * 1024 * 1024);
});
