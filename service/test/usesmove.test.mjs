// An object whose uses an older Worker kept as sets (the base this change was made on, OLD, loaded from git), loaded by this
// Worker: no stored data changes at load, and the older tool's reads and writes answer as before; ARCH's step (POST
// /convert, `p4 state convert`) then turns each module's current set into plain rows and drops the set tables, carried to its
// end by the alarm; every uses read then answers the same rows as before, the older tool's read of a module's uses among
// them; an older tool's write is refused naming the version move; a push changing a few rows writes those alone, and the
// merge makes them current. Skipped where the checkout does not hold OLD.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startService } from '../lib/local.mjs';
import { connect } from '../lib/client.mjs';
import { entryRows, fileOf } from '../src/usesrows.mjs';

const OLD = 'ac696f5';
const repo = fileURLToPath(new URL('../../', import.meta.url));
const sha = (x) => createHash('sha256').update(x).digest('hex');

function oldSource(dir) {
  let names;
  try { names = execFileSync('git', ['ls-tree', '--name-only', `${OLD}:service/src`], { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n').filter(Boolean); } catch { return null; }
  const src = join(dir, 'src-old');
  mkdirSync(src);
  for (const f of names) writeFileSync(join(src, f), execFileSync('git', ['show', `${OLD}:service/src/${f}`], { cwd: repo, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));
  return src;
}

const place = (i, file = 'src/orders/index.mjs') => ({ file, side: 'code', line: i + 1, in: `f${i}` });
const use = (provider, item, where, more = {}) => ({ provider, item, itemKind: 'function', type: 'call', route: 'direct', standard: true, where, ...more });
// orders: thirty uses of dates, one so large the older tool cut it into parts, a mock, a place that names a module and one an
// earlier tool wrote naming none, an order fault, a copy and a package (as the older tool sent them: no takesIn)
const orders = {
  module: 'orders', written: { commit: 'a'.repeat(40), tool: 't' }, providers: ['dates', 'calendar'],
  uses: [...Array.from({ length: 30 }, (_, i) => use('dates', `it${i}`, [place(i)])),
    use('dates', 'big', Array.from({ length: 600 }, (_, i) => place(i, `src/orders/part-${i % 9}.mjs`))),
    use('calendar', 'stub', [place(1, 'test/orders/a.test.mjs')], { type: 'mock' })],
  outside: [{ rule: 'R1', file: 'src/orders/x.mjs', side: 'code', line: 3, mayRefer: ['money'], waitsOn: 'this module', tests: [] },
    { rule: 'R6', file: 'src/orders/y.mjs', side: 'code', line: 4, mayRefer: ['^'], waitsOn: 'this module', tests: [] }],
  orderFaults: [{ provider: 'report', item: 'show', itemKind: 'function', type: 'call', file: 'src/orders/z.mjs', side: 'code', line: 9, in: 'f' }],
  copies: [{ provider: 'dates', item: 'MAX', file: 'test/orders/x.json', pointer: '/max' }],
  packages: [{ package: 'node', facility: 'node:fs' }],
};
const report = { module: 'report', written: { commit: 'a'.repeat(40), tool: 't' }, providers: ['dates'], uses: [use('dates', 'it3', [place(0, 'src/report/index.mjs')])], outside: [], orderFaults: [], copies: [], packages: [] };
const dates = { module: 'dates', written: { commit: 'a'.repeat(40), tool: 't' }, providers: [], uses: [], outside: [], orderFaults: [], copies: [], packages: [] };
// what the store keeps of a uses file, as plain rows: no written stamp, no place that names no module
const kept = (d) => fileOf(d.module, entryRows({ ...d, outside: (d.outside || []).filter((o) => !o.mayRefer.every((m) => m === '^' || m === '*')) }));
const until = async (fn, what) => { for (let i = 0; i < 400; i++) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 50)); } throw new Error(`${what}: not reached`); };

test('an older object\'s uses sets: read as before after the new Worker loads; ARCH\'s step turns them into plain rows and drops the sets; every read the same; a push writes only the rows that changed, the merge makes them current', async (t) => {
  const dir = mkdtempSync(fileURLToPath(new URL('../.usesmove-', import.meta.url)));
  const src = oldSource(dir);
  if (!src) { rmSync(dir, { recursive: true, force: true }); t.skip(`the checkout does not hold ${OLD}`); return; }
  const old = await import(pathToFileURL(join(src, 'usesrows.mjs')).href);
  const persist = join(dir, 'do');
  const started = [];
  const start = async (x) => { const s = await startService(x); started.push(s); return s; };
  // a set's events as the older tool made them
  const setEvents = (data, { branch = null, commit = 'c'.repeat(40) } = {}) => {
    const { head, rows } = old.usesRows(data);
    const slices = old.usesSlices(rows);
    const set = sha(JSON.stringify([data.module, branch, commit, head, slices])).slice(0, 24);
    const common = { module: data.module, commit, reader_version: 'typescript 5.6.3', ...(branch ? { branch } : {}) };
    return [...slices.map((r, i) => ({ key: `uses.slice:${data.module}:${set}:${i}`, kind: 'uses.slice', body: { ...common, set, slice: i, of: slices.length, rows: r } })),
      { key: `uses.set:${data.module}:${set}`, kind: 'uses.set', body: { ...common, ...(branch ? {} : { blob: 'b'.repeat(40) }), set, slices: slices.length, rows: rows.length, head } }];
  };
  try {
    const one = await start({ persist, scriptDir: src });
    const c = connect({ url: one.url, key: one.keys.writer, product: 'old' });
    await c.append('module.declared', { modules: ['dates', 'orders', 'report'].map((name, i) => ({ name, order: i + 1, converted: true })) });
    for (const d of [dates, orders, report]) for (const e of setEvents(d)) await c.append(e.kind, e.body, { key: e.key });
    assert.ok(setEvents(orders).length > 1, 'orders went as several slices');
    assert.ok(old.usesRows(orders).rows.some((r) => r.p != null), 'an entry cut into parts');
    await c.append('uses.migrated', { tip: 'e'.repeat(40), main: null, modules: 3 });

    // the older tool's reads: a module's uses read in pages and put together (usesread.mjs storeUses), the index, the lookup
    const reads = async (url, key) => {
      const get = (path) => fetch(`${url}/p/old${path}`, { headers: { authorization: `Bearer ${key}` } }).then((x) => x.json());
      const files = {};
      for (let after = 0, sets = null, rows = []; ;) {
        const r = await get(`/uses/module?modules=dates,orders,report&after=${after}&cap=2000&paged=on`);
        sets ||= r.sets;
        rows.push(...r.rows.filter((x) => sets[x.module]?.set === x.set));
        if (r.next == null || r.next <= after) {
          for (const m of Object.keys(sets)) files[m] = old.reassemble(sets[m].head, rows.filter((x) => x.module === m).map((x) => x.row));
          break;
        }
        after = r.next;
      }
      const index = await get('/uses');
      return { files, index, stats: await get('/stats') };
    };
    const before = await reads(one.url, one.keys.reader);
    for (const d of [dates, orders, report]) assert.deepEqual(kept(before.files[d.module]), kept(d), d.module);
    const lookup = (await (await fetch(`${one.url}/p/old/uses/rows?names=dates`, { headers: { authorization: `Bearer ${one.keys.reader}` } })).json()).rows;
    await one.stop();

    // the new Worker: nothing changes at load; the older tool's reads answer as before; the new routes wait for the step
    const two = await start({ persist });
    const rd = (path) => fetch(`${two.url}/p/old${path}`, { headers: { authorization: `Bearer ${two.keys.reader}` } }).then(async (x) => ({ status: x.status, ...(await x.json()) }));
    const wr = (path, body = {}) => fetch(`${two.url}/p/old${path}`, { method: 'POST', headers: { authorization: `Bearer ${two.keys.writer}`, 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(async (x) => ({ status: x.status, ...(await x.json()) }));
    const mid = await reads(two.url, two.keys.reader);
    assert.deepEqual(mid.files, before.files);
    assert.deepEqual([mid.index.form, mid.index.modules, { ...mid.index.caps, notice_answered: 0 }], ['sets', before.index.modules, { ...before.index.caps, notice_answered: 0 }]);
    assert.deepEqual([mid.stats.seq, mid.stats.state.rows], [before.stats.seq, before.stats.state.rows], 'no stored data changed at load');
    assert.deepEqual((await rd('/uses/rows?names=dates')).rows, lookup);
    assert.equal((await rd('/uses/of?modules=orders')).status, 409);
    // an older tool's write goes on before the step: report's set replaced whole
    const report2 = { ...report, uses: [...report.uses, use('dates', 'it4', [place(1, 'src/report/index.mjs')])] };
    const c2 = connect({ url: two.url, key: two.keys.writer, product: 'old' });
    for (const e of setEvents(report2, { commit: 'd'.repeat(40) })) await c2.append(e.kind, e.body, { key: e.key });
    assert.deepEqual(kept((await reads(two.url, two.keys.reader)).files.report), kept(report2));

    // ARCH's step: started by one request, carried on by the alarm to its end
    const go = await wr('/convert');
    assert.equal(go.converted, false, JSON.stringify(go));
    const done = await until(async () => { const r = await wr('/convert'); return r.converted && r; }, 'the sets moved');
    assert.deepEqual(done.uses, 'rows');
    // every read answers the same rows: the new reads, and the older tool's read of a module's uses
    const now = {};
    for (const m of ['dates', 'orders', 'report']) {
      const r = await rd(`/uses/of?modules=${m}`);
      now[m] = r.none.includes(m) ? null : fileOf(m, r.rows);
    }
    assert.deepEqual(now, { dates: kept(dates), orders: kept(orders), report: kept(report2) });
    const late = await reads(two.url, two.keys.reader);
    for (const m of ['dates', 'orders', 'report']) assert.deepEqual(kept(late.files[m]), now[m], `${m}, as an older tool reads it`);
    assert.deepEqual([late.index.form, Object.keys(late.index.modules).sort(), late.index.migrated?.tip, late.index.caps.store_only], ['rows', ['dates', 'orders', 'report'], 'e'.repeat(40), 1]);
    const users = (await rd('/uses/users?names=dates')).rows;
    assert.deepEqual(users.map((x) => `${x.module} ${x.k} ${x.v.item}`).sort(), lookup.map((x) => `${x.module} ${x.row.k} ${x.row.v.item}`).filter((x) => !x.startsWith('report')).concat(['report use it3', 'report use it4']).filter((x, i, a) => a.indexOf(x) === i).sort());
    // an older tool's write is refused, naming the version move; its read by name too
    const oldWrite = setEvents({ ...report, uses: [] }, { commit: 'f'.repeat(40) }).at(-1);
    const refused = await wr('/events', { key: oldWrite.key, kind: oldWrite.kind, body: oldWrite.body });
    assert.deepEqual([refused.status, /take the version move/.test(refused.error)], [410, true]);
    assert.equal((await rd('/uses/rows?names=dates')).status, 410);

    // a push changing a few rows writes those alone, as the job's; the merge makes them current
    const job = { ...orders, uses: orders.uses.map((u) => (u.item === 'it7' ? { ...u, where: [...u.where, place(99)] } : u)).filter((u) => u.item !== 'it8') };
    const had = new Map(entryRows(kept(orders)).map((r) => [r.key, JSON.stringify(r.v)]));
    const rows = entryRows(kept(job));
    const put = rows.filter((r) => had.get(r.key) !== JSON.stringify(r.v));
    const del = [...had.keys()].filter((k) => !rows.some((r) => r.key === k));
    assert.deepEqual([put.length, del.length], [1, 1]);
    assert.equal((await wr('/uses/put', { module: 'orders', line: 'job/orders.5', put, del })).written, 2);
    assert.deepEqual((await rd('/uses')).lines, { 'job/orders.5': { orders: 1 } });
    assert.deepEqual(fileOf('orders', (await rd('/uses/of?modules=orders&line=job%2Forders.5')).rows), kept(job));
    assert.deepEqual(fileOf('orders', (await rd('/uses/of?modules=orders')).rows), kept(orders), 'the current rows as they were until the merge');
    assert.equal((await wr('/uses/merge', { line: 'job/orders.5' })).written, 2);
    assert.deepEqual(fileOf('orders', (await rd('/uses/of?modules=orders')).rows), kept(job));
    assert.deepEqual((await rd('/uses')).lines, {});
    await two.stop();

    // a restart: the set tables are gone (the object loads as rows), the rows the same
    const three = await start({ persist });
    const again = await fetch(`${three.url}/p/old/uses`, { headers: { authorization: `Bearer ${three.keys.reader}` } }).then((x) => x.json());
    assert.equal(again.form, 'rows');
    assert.deepEqual((await (await fetch(`${three.url}/p/old/stats`, { headers: { authorization: `Bearer ${three.keys.reader}` } })).json()).uses, { form: 'rows' });
    const st = await fetch(`${three.url}/p/old/state`, { headers: { authorization: `Bearer ${three.keys.reader}` } }).then((x) => x.json());
    assert.deepEqual([st.uses_index, st.uses_pending], [{}, {}], 'the sets\' index in the state gone with them');
  } finally {
    for (const x of started) await x.stop().catch(() => {});
    rmSync(dir, { recursive: true, force: true });
  }
});
