// notify's reads of the uses in store mode (usesread.mjs storeSides): the rows the notice can use alone, asked narrowly of a
// store that says narrow_rows, tell what the whole sets tell. A few recorded changes of each proof product compared through
// every way (notify-reads-proof.mjs, which runs all 300: `node test/notify-reads-proof.mjs`), and where the rows alone are
// not read: a new name the gathered tables answer, a store from before the narrow question, a set changed while its rows were
// read. A new plain name of a changed module is read narrowly too, whether or not a module hands it on by `export *`.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { loadTree } from '../lib/notice/model.mjs';
import { narrowFile, storeSides } from '../lib/usesread.mjs';
import { branchSet } from '../lib/usesstore.mjs';
import { readUses } from '../lib/usesfile.mjs';
import { usesRows } from '../../service/src/usesrows.mjs';
import { FIXTURE, buildTrees, listChanges, readChange } from './notice-replay.mjs';
import { CONVERTED, NEW_CASES, PR, cfgRoot, compare, compareNew, counts, diffs, storeOf } from './notify-reads-proof.mjs';
import { memoryStore } from './usesservice.mjs';

test('a uses file of some of its rows alone: the entries in their order, an entry cut into parts put together, none where a part is missing', () => {
  const where = Array.from({ length: 1500 }, (_, i) => ({ file: `src/f${i % 9}.mjs`, line: i + 1, in: `aFunctionWithAName${i}` }));
  const data = {
    module: 'orders', cleared: true, providers: ['dates'],
    uses: [{ provider: 'dates', item: 'a', type: 'call', where: [] }, { provider: 'dates', item: 'b', type: 'mock', where }, { provider: 'dates', item: 'c', type: 'call', where: [] }],
    outside: [{ rule: 'R1', file: 'x', line: 1, mayRefer: ['*'] }], orderFaults: [], copies: [{ provider: 'dates', item: 'a', file: 'x.json', pointer: '/a' }],
  };
  const rows = usesRows(data).rows.filter((r) => ['use', 'mock', 'outside', 'copy'].includes(r.k));
  assert.ok(rows.some((r) => r.p != null), 'an entry cut into parts');
  assert.deepEqual(narrowFile('orders', rows.slice().reverse(), true), { module: 'orders', cleared: true, uses: data.uses, outside: data.outside, orderFaults: [], copies: data.copies });
  const some = rows.filter((r) => !(r.k === 'use' && r.i === 1) && r.v.item !== 'c');
  assert.deepEqual(narrowFile('orders', some).uses, [data.uses[0], data.uses[1]]);
  assert.equal(narrowFile('orders', rows.filter((r) => r.p !== 1)), null, 'a part missing');
});

test('recorded changes of both proof products: who is told and why, byte for byte, through every read, with entries put in and without', () => {
  for (const [product, fixture] of [['unconverted', FIXTURE], ['converted', CONVERTED]]) {
    for (const id of listChanges('planned', fixture).slice(0, 3)) {
      const change = readChange('planned', id, fixture);
      compare(product, change, false);
      compare(product, change, true);
    }
  }
  assert.deepEqual(diffs, []);
  assert.ok(Object.entries(counts).filter(([k]) => !/a new name/.test(k)).every(([, c]) => c.compared >= 12 && c.narrowRows > 0), JSON.stringify(counts));
  // with this machine's cache: the question across every module is not asked once the sets are kept
  assert.ok(Object.entries(counts).filter(([k]) => !/a new name/.test(k)).every(([, c]) => c.cachedAsks === 0 && c.cachedSetReads > 0), JSON.stringify(counts));
  assert.ok(Object.values(counts).some((c) => c.asked.hands), 'the rows handing the module on were asked');
  // converted modules with no cleared mark that only a place naming no module reaches, and unconverted ones left untold,
  // were among them (the owner's decision B, 12 Dec 2026): each read the same every way
  const plain = Object.entries(counts).filter(([k]) => !/a new name/.test(k)).map(([, c]) => c);
  assert.ok(plain.every((c) => c.placesOnly > 0) && plain.some((c) => c.untold > 0), JSON.stringify(counts));
});

// One recorded change's store and sides, storeSides asked with the facts given.
function sidesOf(facts, { change = readChange('planned', listChanges('planned')[0]), more = {}, o = {}, wrap = null } = {}) {
  const { base, before, after } = buildTrees(change);
  try {
    const tb = loadTree(before);
    const files = Object.fromEntries(tb.modules.map((m) => [m.id, readUses(before, m.id, { cfg: tb.cfg })]).filter(([, d]) => d));
    for (const [m, extra] of Object.entries(more)) files[m] = { ...files[m], uses: [...files[m].uses, ...extra] };
    const svc = storeOf(memoryStore, files, {});
    Object.assign(svc.o, o);
    const ctx = { root: cfgRoot, serviceCall: wrap ? wrap(svc) : svc.call, log: () => {} };
    const side = (dir, s) => ({ dir, tree: loadTree(dir), at: { pr: PR, side: s } });
    const got = storeSides(ctx, [side(before, 'before'), side(after, 'after')], [change.provider], { facts: () => facts(change.provider) });
    return { got, svc, change, written: fs.readdirSync(path.join(before, 'process/modules')).filter((f) => f.endsWith('.uses.json')).length };
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
}
const fact = (module, more = {}) => [{ module, telling: ['nothing'], handles: [], through: false, fresh: [], ...more }];

test('the rows alone are read where the store says narrow_rows; every question by item is narrowed', () => {
  const { got, svc } = sidesOf((p) => fact(p));
  assert.ok(got.narrow, 'read narrowly');
  const rows = svc.reads.filter((x) => /^GET \/uses\/rows/.test(x));
  assert.ok(rows.length && rows.every((x) => /under=|items=|hands=|kinds=outside/.test(x)), rows.join('\n'));
});

test('a new name the gathered tables answer: every module\'s set is read', () => {
  const { got, written } = sidesOf((p) => fact(p, { fresh: ['op:pay'] }));
  assert.equal(got.only, null);
  assert.ok(!got.narrow && written > 0);
});

// (before 12 Dec 2026 this case asserted the fallback itself: any import of the module object beside a new plain name read
// every selected module's set whole. It now asserts the rows alone, with the import's row among them: the notice follows only
// an import that stands at an `export *` line, and narrowSides reads those lines as the notice does.)
test('a new plain name, and a module importing the changed module\'s module object: the rows alone are read, the import\'s row among them', () => {
  const change = readChange('planned', listChanges('planned')[0]);
  const tree = loadTree(path.join(FIXTURE, 'product'));
  const later = tree.modules.map((m) => m.id).slice(tree.modules.findIndex((m) => m.id === change.provider) + 1).find((m) => m !== change.provider);
  const star = { provider: change.provider, item: '*', itemKind: 'module', type: 'import', route: 'direct', standard: true, where: [{ file: 'src/x.mjs', line: 1 }] };
  const { got, svc } = sidesOf((p) => fact(p, { fresh: ['Brand'] }), { change, more: { [later]: [star] } });
  assert.ok(got.narrow && got.narrow.rows.includes(later), JSON.stringify(got.narrow));
  assert.deepEqual(got.narrow.handing, [], 'the import stands at no export *: no module hands the new name on');
  assert.ok(svc.reads.some((x) => /^GET \/uses\/rows/.test(x) && /items=%2A|items=\*/.test(x)), 'the module object\'s imports were asked for');
  // without that import, the rows alone too
  assert.ok(sidesOf((p) => fact(p, { fresh: ['Brand'] }), { change }).got.narrow);
});

test('a new plain name of a changed module: read narrowly, and tells what the whole sets tell, byte for byte (reached through export * or not, with a changed item, two hops, parts, two changed modules)', () => {
  const before = diffs.length;
  for (const [product, fixture] of [['unconverted', FIXTURE], ['converted', CONVERTED]]) {
    // (the third planned change removes an item, the fourth renames one: a new name beside a changed item)
    for (const id of listChanges('planned', fixture).slice(2, 4)) {
      const change = readChange('planned', id, fixture);
      for (const kind of NEW_CASES) compareNew(product, change, kind);
    }
  }
  assert.deepEqual(diffs.slice(before), []);
  for (const product of ['unconverted', 'converted']) {
    for (const kind of NEW_CASES) {
      const c = counts[`${product} (a new name: ${kind})`];
      assert.ok(c.changes === 2 && c.narrow === 2 && c.fellBack === 0 && c.telling > 0, `${product} ${kind}: ${JSON.stringify(c)}`);
      assert.equal(c.resolved > 0 && c.handing > 0, kind !== 'not reached', `${product} ${kind}: ${JSON.stringify(c)}`);
    }
  }
});

test('a store from before the narrow question is asked as before: no under, items, hands or cap', () => {
  const { got, svc } = sidesOf((p) => fact(p), { o: { noNarrow: true } });
  assert.ok(!got.narrow && Array.isArray(got.only));
  assert.ok(!svc.reads.some((x) => /^GET \/uses\/rows.*(under|items|hands|cap)=/.test(x)), svc.reads.join('\n'));
});

test('a set made current while the rows alone were read: the folders are left to the whole sets', () => {
  let once = false;
  const wrap = (svc) => (cfg, p, o) => {
    const a = svc.call(cfg, p, o);
    if (!once && /\/uses\/rows\?/.test(p) && a.rows?.length) {
      once = true;
      const m = a.rows[0].module;
      const data = readUses(path.join(FIXTURE, 'product'), m) ?? { module: m, providers: [], uses: [] };
      for (const e of branchSet(m, { branch: null, commit: 'c'.repeat(40), data: { ...data, providers: [...(data.providers ?? []), 'x'] }, store: true }).events) svc.call(null, '/p/proof/events', { method: 'POST', body: e });
    }
    return a;
  };
  const { got } = sidesOf((p) => fact(p, { telling: [] , handles: [] }), { wrap, more: {} });
  assert.ok(once, 'a set changed');
  assert.ok(!got.narrow && Array.isArray(got.only));
});
