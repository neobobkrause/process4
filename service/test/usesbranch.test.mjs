// Uses data out of GitHub, part 2: a branch's uses sets and the before sets a merge replaces (reducer.mjs, its uses part;
// usestable.mjs). Run on an object in memory (usesmem.mjs) that takes each event as the worker does: a set on a branch lands
// as the branch's, not current; its merge makes it current and keeps the set it replaced until the merge's notify is done; a
// set formed from a set no longer current leaves the current set and flags the module stale; a closed branch's sets go; a
// module with none on a branch has none after its merge. The module question by branch and by pr and side, the identities
// answer, the index's caps, and the refold and rebuild of such a log.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initial, validate, USES_PAST_CAP } from '../src/reducer.mjs';
import { usesIndex } from '../src/views.mjs';
import * as T from '../src/usestable.mjs';
import { usesModuleQuery, usesRowsQuery } from '../src/usestable.mjs';
import { reassemble, rowId, usesRows } from '../src/usesrows.mjs';
import { C, changeSet, memStore, usesFile, wholeSet } from './usesmem.mjs';

const fileOf = (x, o) => usesModuleQuery(x.q, x.st.s, { modules: 'orders', whole: true, ...o }).files.orders;
const merged = (x, branch, pr, commit = C('e'), head = C('f')) => x.send('uses.merged', { branch, pr, commit, head }, `uses.merged:${branch}:${pr}`);
// the refold of the stored log gives the live state, and a rebuild of the tables from it their content
function sameAgain(x) {
  assert.deepEqual(x.refold(), x.st.s, 'the refold gives the same state');
  const live = x.content();
  x.rebuild();
  assert.deepEqual(x.content(), live, 'a rebuild gives the same tables');
}

test('a branch set, formed from the current set, is the branch\'s until its merge makes it current; the replaced set is kept as past until the merge\'s notify.done, then retired', () => {
  const x = memStore();
  const a = wholeSet('orders', C('1'), C('a'), usesFile('orders', 30));
  x.sendAll(a.events);
  x.sendAll(wholeSet('dates', C('1'), C('b'), usesFile('dates', 2)).events);
  // a change on branch work/x against the current set: formed by the object, the branch's set; current untouched
  const b = changeSet('orders', C('2'), null, a.set, usesFile('orders', 30), usesFile('orders', 30, 4), { branch: 'work/x' });
  x.sendAll(b.events);
  const own = x.events().at(-1);
  assert.deepEqual([own.kind, own.body], ['uses.current', { module: 'orders', set: b.set, base: a.set, branch: 'work/x' }]);
  const s = x.st.s;
  assert.equal(s.uses_index.orders.set, a.set);
  assert.deepEqual([s.uses_branch['work/x'].orders.set, s.uses_branch['work/x'].orders.root, s.uses_branch['work/x'].orders.chain, s.uses_branch['work/x'].orders.blob], [b.set, a.set, [a.set], null]);
  assert.deepEqual(s.uses_pending, {});
  assert.deepEqual(fileOf(x), usesFile('orders', 30));
  assert.deepEqual(fileOf(x, { branch: 'work/x' }), usesFile('orders', 30, 4));
  // by branch: a module with no set on it reads its current set, said so
  const q = usesModuleQuery(x.q, s, { modules: 'orders,dates,nobody', branch: 'work/x', limit: 3 });
  assert.deepEqual([q.sets.orders.of, q.sets.dates.of, q.missing, q.none], ['branch', 'current', ['nobody'], []]);
  // the rows by provider read current sets only
  assert.ok(usesRowsQuery(x.q, s, { names: 'dates' }).rows.every((r) => r.set !== b.set));
  // the merge: the branch set current, its entry naming the merge; the replaced set past; uses_current re-pointed
  merged(x, 'work/x', 7, C('e'));
  assert.deepEqual([s.uses_index.orders.set, s.uses_index.orders.pr, s.uses_index.orders.merged], [b.set, 7, C('e')]);
  assert.deepEqual(s.uses_past.orders.map((p) => [p.set, p.after, p.pr, p.chain]), [[a.set, b.set, 7, [a.set]]]);
  assert.equal(s.uses_branch['work/x'], undefined);
  assert.deepEqual(x.tables().current.find((r) => r.module === 'orders').sid, b.set);
  assert.ok(usesRowsQuery(x.q, s, { names: 'dates' }).rows.filter((r) => r.module === 'orders').every((r) => r.set === b.set));
  assert.deepEqual(fileOf(x), usesFile('orders', 30, 4));
  assert.deepEqual(fileOf(x, { pr: '7', side: 'before' }), usesFile('orders', 30));
  assert.deepEqual(fileOf(x, { pr: 7, side: 'after' }), usesFile('orders', 30, 4));
  const before = usesModuleQuery(x.q, s, { modules: 'orders,dates', pr: 7, side: 'before' });
  assert.deepEqual([before.sets.orders.of, before.sets.orders.commit, before.sets.orders.blob, before.missing], ['before', C('1'), C('a'), ['dates']]);
  sameAgain(x);
  // a whole set on another branch (no blob, its digest): merged too; then pr 7's notify ends its past entry, and a (whole
  // before b was formed from it) with b, past of pr 8, kept until pr 8's notify; then both are retired to stubs
  const w = wholeSet('orders', C('3'), null, usesFile('orders', 2), { branch: 'work/y', digest: true });
  x.sendAll(w.events);
  assert.match(s.uses_branch['work/y'].orders.digest, /^[0-9a-f]{16}$/);
  merged(x, 'work/y', 8);
  assert.deepEqual(s.uses_past.orders.map((p) => [p.set, p.after, p.pr]), [[a.set, b.set, 7], [b.set, w.set, 8]]);
  x.send('notify.done', { pr: 7 });
  assert.deepEqual(s.uses_past.orders.map((p) => p.pr), [8]);
  assert.equal(x.events().filter((e) => e.body.retired).length, 0, 'b, formed from a, still kept: a stays whole');
  x.send('notify.done', { pr: 8 });
  assert.deepEqual(s.uses_past, {});
  const stubs = x.events().filter((e) => e.body.retired);
  assert.equal(stubs.length, a.events.length + b.events.length);
  assert.ok(stubs.filter((e) => e.body.set === b.set).every((e) => e.body.branch === 'work/x' && e.body.superseded_by === w.set && !Array.isArray(e.body.rows) && !e.body.head && !e.body.gone));
  assert.deepEqual([...new Set(x.tables().rows.filter((r) => r.module === 'orders').map((r) => r.sid))], [w.set]);
  assert.ok(x.sendAll([...a.events, ...b.events]).every((r) => r.duplicate), 'a replay of the retired parts collapses');
  sameAgain(x);
});

test('a branch set formed from a set no longer current: its merge keeps the current set and flags the module stale; the set read at the merge then fills the merge\'s after set', () => {
  const x = memStore();
  const a = wholeSet('orders', C('1'), C('a'), usesFile('orders', 10));
  x.sendAll(a.events);
  const b = changeSet('orders', C('2'), null, a.set, usesFile('orders', 10), usesFile('orders', 10, 2), { branch: 'work/s' });
  x.sendAll(b.events);
  // another merge changed orders meanwhile: a set read on the main line is current
  const m = wholeSet('orders', C('3'), C('b'), usesFile('orders', 11));
  x.sendAll(m.events);
  const s = x.st.s;
  assert.equal(s.uses_branch['work/s'].orders.set, b.set, 'the branch set is kept: its base is not the current set, but its rows are its own');
  merged(x, 'work/s', 9);
  assert.equal(s.uses_index.orders.set, m.set, 'the current set is kept');
  assert.deepEqual(s.uses_stale.orders, { branch: 'work/s', pr: 9, set: b.set, base: a.set, seq: s.uses_stale.orders.seq });
  assert.deepEqual(s.uses_past.orders.map((p) => [p.set, p.after, p.stale]), [[m.set, null, true]]);
  assert.equal(s.uses_branch['work/s'], undefined);
  assert.deepEqual(usesModuleQuery(x.q, s, { modules: 'orders', pr: 9, side: 'after' }).missing, ['orders']);
  assert.deepEqual(fileOf(x, { pr: 9, side: 'before' }), usesFile('orders', 11));
  assert.deepEqual(usesIndex(s).stale.orders.pr, 9);
  // the set read at the merge commit: current, the flag gone, the merge's after set
  const r = wholeSet('orders', C('4'), C('c'), usesFile('orders', 11, 3));
  x.sendAll(r.events);
  assert.deepEqual([s.uses_index.orders.set, s.uses_stale.orders, s.uses_past.orders[0].after, s.uses_past.orders[0].stale], [r.set, undefined, r.set, undefined]);
  assert.deepEqual(fileOf(x, { pr: 9, side: 'after' }), usesFile('orders', 11, 3));
  assert.deepEqual(fileOf(x, { pr: 9, side: 'before' }), usesFile('orders', 11));
  sameAgain(x);
});

test('a closed branch\'s sets go — complete and still arriving — retired to stubs, their rows gone; the current set stays', () => {
  const x = memStore();
  const a = wholeSet('orders', C('1'), C('a'), usesFile('orders', 3));
  x.sendAll(a.events);
  const b = wholeSet('orders', C('2'), null, usesFile('orders', 4), { branch: 'work/c' });
  x.sendAll(b.events);
  const half = wholeSet('dates', C('2'), null, usesFile('dates', 4), { branch: 'work/c' });
  x.sendAll(half.events.slice(0, 1));
  const s = x.st.s;
  assert.deepEqual(usesIndex(s).pending.dates.map((p) => p.branch), ['work/c']);
  assert.equal(s.uses_branch['work/c'].orders.set, b.set);
  x.send('uses.closed', { branch: 'work/c' });
  assert.deepEqual([s.uses_branch['work/c'], s.uses_pending, s.uses_index.orders.set], [undefined, {}, a.set]);
  const stubs = x.events().filter((e) => e.body.retired);
  assert.equal(stubs.length, b.events.length + 1);
  assert.ok(stubs.every((e) => e.body.branch === 'work/c' && e.body.superseded_by !== b.set));
  assert.deepEqual([...new Set(x.tables().rows.map((r) => r.sid))], [a.set]);
  assert.deepEqual(x.tables().gone, []);
  sameAgain(x);
});

test('uses.none: a module with no set on a branch (a drop) has none after the merge — its current set past, no uses_current row', () => {
  const x = memStore();
  const a = wholeSet('orders', C('1'), C('a'), usesFile('orders', 3));
  x.sendAll(a.events);
  x.send('uses.none', { module: 'orders', branch: 'work/d' });
  const s = x.st.s;
  assert.deepEqual(s.uses_branch['work/d'].orders.none, true);
  const q = usesModuleQuery(x.q, s, { modules: 'orders', branch: 'work/d' });
  assert.deepEqual([q.none, q.sets, q.missing], [['orders'], {}, []]);
  merged(x, 'work/d', 10);
  assert.equal(s.uses_index.orders, undefined);
  assert.deepEqual(s.uses_past.orders.map((p) => [p.set, p.after]), [[a.set, null]]);
  assert.deepEqual(x.tables().current, []);
  assert.deepEqual(usesRowsQuery(x.q, s, { names: 'dates' }).rows, []);
  assert.deepEqual(fileOf(x, { pr: 10, side: 'before' }), usesFile('orders', 3));
  assert.deepEqual(usesModuleQuery(x.q, s, { modules: 'orders', pr: 10, side: 'after' }).none, ['orders']);
  assert.deepEqual(usesModuleQuery(x.q, s, { modules: 'orders' }).missing, ['orders']);
  sameAgain(x);
  x.send('notify.done', { pr: 10 });
  assert.deepEqual(x.tables().rows, []);
  assert.ok(x.events().filter((e) => e.key.startsWith('uses.')).filter((e) => e.kind !== 'uses.none' && e.kind !== 'uses.merged').every((e) => e.body.retired));
});

test('past sets: at most USES_PAST_CAP a module, the oldest going (and its set retired)', () => {
  const x = memStore();
  let cur = wholeSet('orders', C('0'), C('a'), usesFile('orders', 0));
  x.sendAll(cur.events);
  const sets = [cur.set];
  for (let i = 1; i <= USES_PAST_CAP + 1; i++) {
    const w = wholeSet('orders', C(String(i)), null, usesFile('orders', i), { branch: `work/${i}` });
    x.sendAll(w.events);
    merged(x, `work/${i}`, 100 + i);
    sets.push(w.set);
  }
  const past = x.st.s.uses_past.orders;
  assert.equal(past.length, USES_PAST_CAP);
  assert.deepEqual(past.map((p) => p.pr), [102, 103, 104, 105]);
  assert.ok(!x.tables().rows.some((r) => r.sid === sets[0]), 'the first set, past no more, has no rows');
  assert.ok(x.events().filter((e) => e.body.set === sets[0]).every((e) => e.body.retired));
  sameAgain(x);
});

test('a branch set formed from the branch\'s own earlier set (a second push) is merged as formed from the current set; a main-line change formed from a merge\'s after set copies its rows, which the merge\'s past still reads', () => {
  const x = memStore();
  const a = wholeSet('orders', C('1'), C('a'), usesFile('orders', 12));
  x.sendAll(a.events);
  const b1 = changeSet('orders', C('2'), null, a.set, usesFile('orders', 12), usesFile('orders', 12, 3), { branch: 'work/p' });
  x.sendAll(b1.events);
  const b2 = changeSet('orders', C('3'), null, b1.set, usesFile('orders', 12, 3), usesFile('orders', 12, 7, 'again'), { branch: 'work/p' });
  // the branch's first set, from the current set (live), was formed by copying its kept rows; its second, from the branch's own
  // earlier set (live no more), by moving them, as on the main line: no row of b1 is copied (store-stalls-09dec)
  const idsOf = (set) => x.q('SELECT id FROM uses_rows WHERE sid = ?', set).map((r) => r.id);
  const b1ids = idsOf(b1.set);
  const top = x.q('SELECT MAX(id) AS m FROM uses_rows')[0].m;
  x.sendAll(b2.events);
  const b2ids = idsOf(b2.set);
  assert.ok(b2ids.filter((id) => id <= top).length > 0 && b2ids.filter((id) => id <= top).every((id) => b1ids.includes(id)), 'b1\'s kept rows moved to b2');
  assert.ok(b2ids.filter((id) => id > top).length < b1ids.length, 'only b2\'s own added rows are new');
  assert.ok(!idsOf(a.set).some((id) => b2ids.includes(id)), 'the current set keeps its own rows');
  const s = x.st.s;
  const e = s.uses_branch['work/p'].orders;
  assert.deepEqual([e.set, e.base, e.root, e.chain], [b2.set, b1.set, a.set, [a.set, b1.set]]);
  assert.ok(!x.tables().rows.some((r) => r.sid === b1.set), 'the branch\'s earlier set has no rows left');
  assert.equal(x.events().filter((ev) => ev.body.retired).length, 0, 'its events are kept whole: the branch set was formed from it');
  assert.deepEqual(fileOf(x, { branch: 'work/p' }), usesFile('orders', 12, 7, 'again'));
  merged(x, 'work/p', 11);
  assert.equal(s.uses_index.orders.set, b2.set);
  // a main-line change against the merged set: formed by copying b2's rows, which pr 11's after side still reads
  const d = changeSet('orders', C('4'), C('d'), b2.set, usesFile('orders', 12, 7, 'again'), usesFile('orders', 13, 7, 'again'));
  x.sendAll(d.events);
  assert.equal(s.uses_index.orders.set, d.set);
  assert.deepEqual(fileOf(x), usesFile('orders', 13, 7, 'again'));
  assert.deepEqual(fileOf(x, { pr: 11, side: 'after' }), usesFile('orders', 12, 7, 'again'));
  assert.deepEqual(fileOf(x, { pr: 11, side: 'before' }), usesFile('orders', 12));
  sameAgain(x);
  // once pr 11's notify is done, b2 is no longer live: its rows go, d's stay whole
  x.send('notify.done', { pr: 11 });
  assert.deepEqual([...new Set(x.tables().rows.map((r) => r.sid))], [d.set]);
  assert.deepEqual(fileOf(x), usesFile('orders', 13, 7, 'again'));
  sameAgain(x);
});

test('the uses index says caps.branch_sets, and shows the branch, past and stale sets; the identities answer pages each row\'s [k, i, p, id]', () => {
  const x = memStore();
  assert.deepEqual(usesIndex(initial()).caps, { branch_sets: 1, copy: 1, store_only: 1, notice_reasons: 1, narrow_rows: 1, notice_answered: 2 });
  const a = wholeSet('orders', C('1'), C('a'), usesFile('orders', 25));
  x.sendAll(a.events);
  const b = wholeSet('orders', C('2'), null, usesFile('orders', 26), { branch: 'work/v' });
  x.sendAll(b.events);
  const idx = usesIndex(x.st.s);
  assert.deepEqual([idx.caps, idx.modules.orders.set, idx.branch['work/v'].orders.set, idx.past, idx.stale], [{ branch_sets: 1, copy: 1, store_only: 1, notice_reasons: 1, narrow_rows: 1, notice_answered: 2 }, a.set, b.set, {}, {}]);
  // the identities, a page at a time, are the current set's rows' places and identities
  const ids = []; let after = 0;
  for (;;) { const r = usesModuleQuery(x.q, x.st.s, { modules: 'orders', ids: true, limit: 7, after }); ids.push(...(r.ids.orders || [])); if (r.next == null) break; after = r.next; }
  const { rows } = usesRows(usesFile('orders', 25));
  assert.deepEqual(ids.map((r) => r.join(' ')).sort(), rows.map((r) => [r.k, r.i, r.p ?? null, rowId(r)].join(' ')).sort());
  assert.equal(usesModuleQuery(x.q, x.st.s, { modules: 'orders', ids: true, branch: 'work/v' }).ids.orders.length, usesRows(usesFile('orders', 26)).rows.length);
  // a set larger than an answer may hold whole (`most` bytes) is not put together there: named deferred and paged, read in pages
  // bounded by bytes (`cap`) and put together by the caller, the very file (store-stalls-09dec)
  const big = usesModuleQuery(x.q, x.st.s, { modules: 'orders', whole: true, most: 100 });
  assert.deepEqual([big.files, big.deferred, big.paged], [{}, ['orders'], ['orders']]);
  assert.equal('paged' in usesModuleQuery(x.q, x.st.s, { modules: 'orders', whole: true }), false, 'a set that fits: the answer as before');
  const got = []; let from = 0; let pages = 0;
  for (;;) { const r = usesModuleQuery(x.q, x.st.s, { modules: 'orders', cap: 200, after: from }); got.push(...r.rows.map((y) => y.row)); pages += 1; if (r.next == null) break; from = r.next; }
  assert.ok(pages > 3, `several pages (${pages})`);
  assert.deepEqual(reassemble(usesModuleQuery(x.q, x.st.s, { modules: 'orders' }).sets.orders.head, got), usesFile('orders', 25));
  // the branch set's rows, put together again from a page of rows, are its file
  assert.deepEqual(reassemble(usesModuleQuery(x.q, x.st.s, { modules: 'orders', branch: 'work/v' }).sets.orders.head, usesModuleQuery(x.q, x.st.s, { modules: 'orders', branch: 'work/v' }).rows.map((r) => r.row)), usesFile('orders', 26));
  // a question by branch and pr at once, or by pr without a side, is refused
  assert.throws(() => usesModuleQuery(x.q, x.st.s, { modules: 'orders', branch: 'work/v', pr: 1, side: 'before' }), (e) => e.status === 400);
  assert.throws(() => usesModuleQuery(x.q, x.st.s, { modules: 'orders', pr: 1 }), (e) => e.status === 400);
  assert.throws(() => usesModuleQuery(x.q, x.st.s, { modules: 'orders', pr: 1, side: 'during' }), (e) => e.status === 400);
});

test('validation: a blob may be left out (on a branch and, in store mode, a current set); the branch kinds need their fields; a branch name is plainly spelled', () => {
  const w = wholeSet('orders', C('1'), null, usesFile('orders'), { branch: 'work/z' }).events.at(-1).body;
  validate('uses.set', w);
  const { branch, ...noBranch } = w;
  validate('uses.set', noBranch);
  assert.throws(() => validate('uses.set', { ...noBranch, blob: 'not-a-commit' }), /blob may be left out/);
  assert.throws(() => validate('uses.set', { ...w, branch: 'a b' }));
  assert.throws(() => validate('uses.set', { ...w, branch: 'a/../b' }));
  assert.throws(() => validate('uses.set', { ...w, digest: 'xyz' }));
  validate('uses.merged', { branch: 'work/z', pr: 3, commit: C('a'), head: C('b') });
  assert.throws(() => validate('uses.merged', { branch: 'work/z', pr: 3, commit: C('a') }), /uses.merged/);
  assert.throws(() => validate('uses.closed', {}), /uses.closed/);
  assert.throws(() => validate('uses.none', { module: 'orders' }), /uses.none/);
  validate('uses.none', { module: 'orders', branch: 'work/z' });
});

test('uses.copy: one line\'s sets pointed at from a branch (current to main; main to a drop branch), kept while any line keeps them; the drop\'s merge makes them current', () => {
  const x = memStore();
  const a = wholeSet('orders', C('1'), C('a'), usesFile('orders', 6));
  x.sendAll(a.events);
  x.sendAll(wholeSet('dates', C('1'), C('b'), usesFile('dates', 2)).events);
  const s = x.st.s;
  // the tranche's merge into main: current copied to main; a module with no current set has none on main
  x.send('uses.copy', { from: null, to: 'main', modules: ['orders', 'dates', 'nobody'], commit: C('8') });
  assert.deepEqual([s.uses_branch.main.orders.set, s.uses_branch.main.orders.copied, s.uses_branch.main.dates.set, s.uses_branch.main.nobody], [a.set, 'current', s.uses_index.dates.set, { none: true, seq: s.seq, at: s.last_at }]);
  assert.equal(s.uses_branch.main.orders.root, undefined, 'a whole set on main');
  // a job changes orders and merges: main still holds the set it had; its rows are kept, read by branch main
  const b = wholeSet('orders', C('2'), null, usesFile('orders', 6, 2), { branch: 'job/orders.1' });
  x.sendAll(b.events);
  merged(x, 'job/orders.1', 11);
  x.send('notify.done', { pr: 11 });
  assert.equal(s.uses_index.orders.set, b.set);
  assert.deepEqual(fileOf(x, { branch: 'main' }), usesFile('orders', 6));
  assert.deepEqual(fileOf(x), usesFile('orders', 6, 2));
  // a drop: main's sets copied to the drop branch; its merge makes them current again, as a whole set (no root to check)
  x.send('uses.copy', { from: 'main', to: 'drop/t1', modules: ['orders'], commit: C('7') });
  merged(x, 'drop/t1', 12);
  assert.equal(s.uses_index.orders.set, a.set);
  assert.deepEqual(fileOf(x), usesFile('orders', 6));
  x.send('notify.done', { pr: 12 });
  assert.deepEqual(fileOf(x, { branch: 'main' }), usesFile('orders', 6), 'main still holds it');
  // main moved on (the next tranche's merge into main): the set main no longer keeps, and nothing else does, is retired
  assert.ok(x.tables().rows.some((r) => r.sid === a.set && r.module === 'orders'), 'main keeps the set while it holds it');
  x.send('uses.copy', { from: null, to: 'main', modules: ['orders'], commit: C('6') });
  assert.equal(s.uses_index.orders.set, a.set, 'current is a (the drop restored it)');
  x.sendAll(wholeSet('orders', C('3'), null, usesFile('orders', 6, 3), { branch: 'job/orders.2' }).events);
  merged(x, 'job/orders.2', 13); x.send('notify.done', { pr: 13 });
  x.send('uses.copy', { from: null, to: 'main', modules: ['orders'], commit: C('5') });
  assert.ok(!x.tables().rows.some((r) => r.sid === a.set && r.module === 'orders'), 'a set no line keeps any longer is gone');
  sameAgain(x);
  assert.throws(() => validate('uses.copy', { from: 'main', to: 'main', commit: C('1'), modules: [] }), /uses.copy/);
  assert.throws(() => validate('uses.copy', { from: 'main', to: 'drop/x', modules: [] }), /uses.copy/);
  assert.throws(() => validate('uses.copy', { from: null, to: null, modules: ['orders'] }), /uses.copy/);
});

test('uses.migrated: the mark that the uses data lives in the store, shown in the index', () => {
  const x = memStore();
  assert.equal(usesIndex(x.st.s).migrated, null);
  x.send('uses.migrated', { tip: C('a'), main: C('b'), modules: 2 });
  assert.deepEqual([usesIndex(x.st.s).migrated.tip, usesIndex(x.st.s).migrated.main, usesIndex(x.st.s).migrated.modules], [C('a'), C('b'), 2]);
  assert.throws(() => validate('uses.migrated', { main: C('b'), modules: 2 }), /uses.migrated/);
  sameAgain(x);
});

test('uses.unmigrated: the way back takes the mark away (shown as migrated: null), and a later mark stands again', () => {
  const x = memStore();
  x.send('uses.migrated', { tip: C('a'), main: C('b'), modules: 2 });
  x.send('uses.unmigrated', { tip: C('c') });
  assert.equal(usesIndex(x.st.s).migrated, null);
  assert.equal(x.st.s.uses_migrated, null);
  x.send('uses.migrated', { tip: C('d'), main: C('b'), modules: 2 }, 'uses.migrated:again');
  assert.equal(usesIndex(x.st.s).migrated.tip, C('d'));
  assert.throws(() => validate('uses.unmigrated', {}), /uses.unmigrated/);
  assert.throws(() => validate('uses.unmigrated', { tip: 'nope' }), /uses.unmigrated/);
  sameAgain(x);
});


// The owner's ruling, 14 Dec 2026: a place outside the standard that names no module tells no one, and its rows go. An earlier
// tool sent them, indexed under `^` and `*` (none written: `*`); ARCH's `uses drop-unnamed` drops them set by set.
test('the rows of places that name no module are dropped set by set: the set reads back without them, its other places in order, a set still arriving left', () => {
  const x = memStore();
  const place = (line, more) => ({ rule: 'R1', file: 'src/orders/index.mjs', side: 'code', line, waitsOn: 'this module', tests: [], ...more });
  const data = { ...usesFile('orders', 3), outside: [place(1, { mayRefer: ['^'] }), place(2, { rule: 'S5', mayRefer: ['dates'] }), place(3, { mayRefer: ['*'] }),
    place(4, { mayRefer: ['^', 'calendar'] }), place(5, {}), place(6, { rule: 'R14', mayRefer: [] }), place(7, { rule: 'S4', item: 'Mine', relabels: { provider: 'money', item: 'Amount' }, mayRefer: ['^'] })] };
  const a = wholeSet('orders', C('1'), C('a'), data);
  x.sendAll(a.events);
  const b = wholeSet('dates', C('1'), C('b'), usesFile('dates', 1));
  x.sendAll(b.events.slice(0, -1)); // still arriving
  // the index an earlier tool's rowNames made: each place under `^` and `*` as written, none written under `*`
  for (const r of x.q("SELECT id, module, sid, data FROM uses_rows WHERE kind = 'outside'")) {
    const v = JSON.parse(r.data).v;
    for (const n of Array.isArray(v.mayRefer) ? v.mayRefer : ['*']) if (n === '*' || n === '^') x.q('INSERT INTO uses_names (row, module, sid, name, item) VALUES (?, ?, ?, ?, NULL)', r.id, r.module, r.sid, n);
  }
  const r = T.usesUnnamedStep(x.q, x.st.s);
  assert.deepEqual(r, { done: true, sets: 1, rows: 3, waiting: 1 });
  assert.deepEqual(fileOf(x), { ...data, outside: [data.outside[1], data.outside[3], data.outside[5], data.outside[6]] });
  assert.deepEqual(usesRowsQuery(x.q, x.st.s, { names: 'calendar', kinds: 'outside' }).rows.map((y) => y.row.v.line), [4]);
  assert.deepEqual(x.q("SELECT module FROM uses_names WHERE name IN ('*', '^') GROUP BY module").map((y) => y.module), ['dates']);
  assert.deepEqual(T.usesUnnamedStep(x.q, x.st.s), { done: true, sets: 0, rows: 0, waiting: 1 });
});
