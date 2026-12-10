// A changed set formed in bounded memory (usestable.mjs usesPlan, usesPlanDigest, usesSwitch; civicsmith store-assembly,
// 10 Dec: a 49 MB base left pending). The formation now plans on each row's small tuple and streams the digest, so these check
// (1) that it gives exactly what the formation before it gave — rows, places, kept, removed, work and digest — across varied
// changes (the code before kept here as the oracle, and, where git holds it, run whole beside this code's on the same events:
// the very tables, row ids and names' rowids included); (2) that a change of a ~50 MB base forms in a heap far smaller than the
// base's text (a node child held to 40 MB: the code before needed over 192 MB) and, in the real object on workerd, without the
// process's memory growing with the text; (3) the copy from a live base and the move both; (4) that a rebuild after a large
// formation gives the same tables.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import * as R from '../src/reducer.mjs';
import * as T from '../src/usestable.mjs';
import { applyDelta, setDigest, usesDelta, usesRows } from '../src/usesrows.mjs';
import { C, bigSets, changeSet, memStore, wholeSet } from './usesmem.mjs';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));

// ---- a seeded generator of uses files and of changes to them ----

function rng(seed) {
  let x = seed >>> 0 || 1;
  return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
}
const pick = (r, xs) => xs[Math.floor(r() * xs.length)];
const TEXTS = ['plain', 'é accent', 'emoji \u{1F600} astral', 'ctl \u0001\u001f', 'quote " and \\ slash', 'tab\tnl\n', '中文', ''];

function entry(r, n) {
  const places = r() < 0.06 ? 260 + Math.floor(r() * 300) : 1 + Math.floor(r() * 4); // some cut into parts (over ROW_MAX)
  const where = Array.from({ length: places }, (_, x) => ({ file: `src/m${n % 7}/f${x}.mjs`, side: pick(r, ['code', 'test']), line: x + 1, in: `${pick(r, TEXTS)}${n}` }));
  const type = r() < 0.15 ? 'mock' : pick(r, ['call', 'read', 'new']);
  return { provider: pick(r, ['dates', 'calendar', 'report', 'big']), item: `i${n}`, itemKind: 'function', type, route: r() < 0.3 ? { via: 'calendar', item: `s${n}` } : 'direct', standard: r() < 0.9, ...(r() < 0.2 ? { value: 1e21 * r(), member: pick(r, TEXTS) } : {}), where };
}
function file(r, module, n) {
  const uses = Array.from({ length: n }, (_, x) => entry(r, x));
  return {
    module, written: { commit: C('a'), tool: 't' }, providers: ['dates'], uses,
    outside: Array.from({ length: Math.floor(r() * 4) }, (_, x) => ({ rule: `R${x}`, file: 'src/o.mjs', side: 'code', line: x, mayRefer: r() < 0.5 ? ['^'] : ['dates', 'report'], waitsOn: 'this module', tests: [] })),
    orderFaults: Array.from({ length: Math.floor(r() * 3) }, (_, x) => (r() < 0.5 ? `fault${x}` : { provider: 'report', item: `s${x}`, itemKind: 'function', type: 'call', file: 'src/o.mjs', side: 'code', line: x, in: 'f' })),
    copies: Array.from({ length: Math.floor(r() * 3) }, (_, x) => ({ provider: 'dates', item: `MAX${x}`, file: 'test/x.json', pointer: `/m${x}` })),
  };
}
// A file changed: entries removed, inserted, moved, duplicated, changed; another list now and then.
function edit(r, f) {
  const g = structuredClone(f);
  const ops = 1 + Math.floor(r() * 6);
  let fresh = 10000 + Math.floor(r() * 1e6);
  for (let o = 0; o < ops; o++) {
    const u = g.uses; const at = Math.floor(r() * (u.length + 1));
    switch (pick(r, ['del', 'ins', 'ins', 'move', 'dup', 'change', 'other'])) {
      case 'del': if (u.length) u.splice(Math.min(at, u.length - 1), 1 + Math.floor(r() * 3)); break;
      case 'ins': u.splice(at, 0, entry(r, fresh++)); break;
      case 'move': if (u.length > 1) { const [x] = u.splice(Math.floor(r() * u.length), 1); u.splice(Math.floor(r() * (u.length + 1)), 0, x); } break;
      case 'dup': if (u.length) u.splice(at, 0, structuredClone(u[Math.floor(r() * u.length)])); break;
      case 'change': if (u.length) u[Math.min(at, u.length - 1)].standard = !u[Math.min(at, u.length - 1)].standard; break;
      default: g.copies.unshift({ provider: 'dates', item: `C${fresh++}`, file: 'test/y.json', pointer: '/y' }); if (g.outside.length && r() < 0.5) g.outside.pop();
    }
  }
  return g;
}

// ---- (1) the plan against the formation before it ----

// The formation before 10 Dec's change (usestable.mjs at bc6bcfd, its size guard left out): every row parsed, applyDelta on
// the rows, the digest over their JSON.
function oldPlan(q, module, set, base) {
  const h = q('SELECT head FROM uses_heads WHERE module = ? AND sid = ?', module, set)[0];
  if (!h) return { ok: false, error: 'no header' };
  const had = q('SELECT id, data FROM uses_rows WHERE module = ? AND sid = ? ORDER BY id', module, base);
  const rows = had.map((r) => JSON.parse(r.data));
  const added = q('SELECT data FROM uses_rows WHERE module = ? AND sid = ? ORDER BY id', module, set).map((r) => JSON.parse(r.data));
  const gone = q('SELECT rid FROM uses_gone WHERE module = ? AND sid = ? ORDER BY slice, rowid', module, set).map((r) => r.rid);
  try {
    const d = applyDelta(JSON.parse(h.head), rows, gone, added);
    return { ok: true, rows: d.rows, kept: d.kept.map(([j, i]) => [had[j].id, i, rows[j].i === i ? null : JSON.stringify({ ...rows[j], i })]), removed: d.removed.map((j) => had[j].id), work: had.reduce((t, r) => t + r.data.length, 0) };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

function tablesDb() {
  const db = new DatabaseSync(':memory:');
  const q = (text, ...p) => db.prepare(text).all(...p);
  T.usesTableInit(q);
  return q;
}
const shuffle = (r, xs) => { const a = [...xs]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const put = (q, sid, rows, r) => { for (const row of rows) q('INSERT INTO uses_rows (module, sid, slice, kind, data) VALUES (?, ?, ?, ?, ?)', 'm', sid, Math.floor(r() * 5), String(row.k), JSON.stringify(row)); };

test('the formation on tuples gives exactly the formation before it — rows, places, kept, removed, work, digest — across 300 varied changes, malformed ones included', () => {
  let formed = 0; let refused = 0; let moved = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const r = rng(seed * 7919);
    const from = file(r, 'm', Math.floor(r() * 60));
    const to = edit(r, from);
    const base = usesRows(from).rows; const next = usesRows(to);
    const d = usesDelta(base, next.rows);
    const head = structuredClone(next.head);
    // malformed now and then: a row the base does not hold, a removal left out, a count that does not fit, a row given twice
    const bad = r() < 0.15 ? pick(r, ['gone', 'less', 'count', 'twice']) : null;
    if (bad === 'gone') d.gone.push('0123456789abcdef');
    if (bad === 'less' && d.gone.length) d.gone.pop();
    if (bad === 'count') head.lists.uses += 1;
    const q = tablesDb();
    // the base's rows in an order of their own (ids not in the canonical order), a row twice where `twice`
    put(q, 'base', shuffle(r, bad === 'twice' && base.length ? [...base, base[0]] : base), r);
    q('INSERT INTO uses_heads (module, sid, head) VALUES (?, ?, ?)', 'm', 'set', JSON.stringify(head));
    put(q, 'set', shuffle(r, d.added), r);
    for (const rid of shuffle(r, d.gone)) q('INSERT INTO uses_gone (module, sid, slice, rid) VALUES (?, ?, ?, ?)', 'm', 'set', Math.floor(r() * 3), rid);
    const was = oldPlan(q, 'm', 'set', 'base');
    const now = T.usesPlan(q, 'm', 'set', 'base');
    assert.equal(now.ok, was.ok, `seed ${seed}: ${now.error} / ${was.error}`);
    if (!was.ok) { refused += 1; continue; }
    formed += 1;
    assert.deepEqual(now.kept, was.kept.map(([id, i, text]) => [id, i, text != null]), `seed ${seed}: kept`);
    assert.deepEqual(now.removed, was.removed, `seed ${seed}: removed`);
    assert.equal(now.work, was.work);
    assert.equal(now.rows.length, was.rows.length);
    assert.equal(T.usesPlanDigest(q, now), setDigest(was.rows), `seed ${seed}: digest`);
    if (!bad) assert.equal(T.usesPlanDigest(q, now), setDigest(next.rows), `seed ${seed}: the change gives the file it was made from`);
    moved += now.kept.filter((k) => k[2]).length;
  }
  assert.ok(formed > 200 && refused > 5 && moved > 1000, `${formed} formed, ${refused} refused, ${moved} rows moved`);
});

// ---- (1, 3) the whole formation beside the code before it, on the same events ----

const OLD = 'bc6bcfd';
const repo = fileURLToPath(new URL('../../', import.meta.url));
async function oldCode() {
  let names;
  try { names = execFileSync('git', ['-C', repo, 'ls-tree', '--name-only', `${OLD}:service/src`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n').filter(Boolean); } catch { return null; }
  const dir = mkdtempSync(join(tmpdir(), 'p4-uses-old-'));
  for (const f of names) writeFileSync(join(dir, f), execFileSync('git', ['-C', repo, 'show', `${OLD}:service/src/${f}`], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));
  const imp = (f) => import(pathToFileURL(join(dir, f)).href);
  return { dir, R: await imp('reducer.mjs'), T: await imp('usestable.mjs') };
}
// The names with their own rowids, which the copy keeps in the order it inserted them.
const namesOf = (x) => x.q('SELECT rowid AS r, row, module, sid, name, item FROM uses_names ORDER BY rowid');

test('the same events through the code before and this code give the very tables — row ids and the names\' rowids included — main-line moves, branch copies and second pushes, merges; a rebuild the same', async (t) => {
  const old = await oldCode();
  if (!old) { t.skip(`the checkout does not hold ${OLD} (a shallow clone)`); return; }
  const tally = { copies: 0, moves: 0, pending: 0 };
  try {
    for (let seed = 1; seed <= 12; seed++) {
      const r = rng(seed * 104729);
      const was = memStore({ R: old.R, T: old.T });
      const now = memStore();
      const send = (evs) => { for (const e of evs) { const a = was.send(e.kind, structuredClone(e.body), e.key); assert.deepEqual(now.send(e.kind, structuredClone(e.body), e.key), a); } };
      let cur = file(r, 'orders', 20 + Math.floor(r() * 40));
      const w = wholeSet('orders', C('1'), C('a'), cur);
      send(w.events);
      let curSet = w.set;
      const on = {}; // branch -> { set, file }
      let pr = 100;
      for (let step = 0; step < 8; step++) {
        const op = pick(r, ['main', 'branch', 'branch', 'merge']);
        const commit = C(String((step + seed) % 10));
        const before = now.q('SELECT COALESCE(MAX(id), 0) AS m FROM uses_rows')[0].m;
        // (a change of duplicated entries may not form what it was made from — usesDelta and applyDelta may pair the twins
        // differently — and then stays pending, its base kept: on both alike, which is what is checked)
        if (op === 'main') {
          const next = edit(r, cur);
          const c = changeSet('orders', commit, C('b'), curSet, cur, next);
          send(c.events);
          if (now.st.s.uses_index.orders.set === c.set) { cur = next; curSet = c.set; tally.moves += 1; } else tally.pending += 1;
        } else if (op === 'branch') {
          const b = pick(r, ['work/a', 'work/b']);
          const from = on[b] || { set: curSet, file: cur };
          const next = edit(r, from.file);
          const c = changeSet('orders', commit, null, from.set, from.file, next, { branch: b });
          send(c.events);
          if (now.st.s.uses_branch?.[b]?.orders?.set !== c.set) { tally.pending += 1; continue; }
          if (!on[b]) {
            // the first push copies from the live current set: the current set keeps its rows, the copies are new rows
            tally.copies += 1;
            assert.ok(now.q('SELECT COUNT(*) AS n FROM uses_rows WHERE sid = ?', curSet)[0].n > 0);
            assert.ok(now.q('SELECT MIN(id) AS m FROM uses_rows WHERE sid = ?', c.set)[0].m > before);
          } else tally.moves += 1;
          on[b] = { set: c.set, file: next };
        } else {
          const b = Object.keys(on)[0];
          if (!b) continue;
          send([{ key: `k:merged:${pr}`, kind: 'uses.merged', body: { branch: b, pr, commit, head: commit } }]);
          send([{ key: `k:notify:${pr}`, kind: 'notify.done', body: { pr } }]);
          pr += 1;
          if (now.st.s.uses_index.orders.set === on[b].set) { cur = on[b].file; curSet = on[b].set; }
          delete on[b];
        }
        assert.deepEqual(now.st.s, was.st.s, `seed ${seed} step ${step}: the state`);
        assert.deepEqual(now.tables(), was.tables(), `seed ${seed} step ${step} (${op}): the tables`);
        assert.deepEqual(namesOf(now), namesOf(was), `seed ${seed} step ${step}: the names' rowids`);
        assert.deepEqual(now.events(), was.events());
      }
      const live = now.content();
      was.rebuild(); now.rebuild();
      assert.deepEqual(now.tables(), was.tables(), `seed ${seed}: rebuilt`);
      assert.deepEqual(now.content(), live, `seed ${seed}: the rebuild gives the live tables' content`);
    }
    t.diagnostic(JSON.stringify(tally));
    assert.ok(tally.copies >= 5 && tally.moves >= 10, JSON.stringify(tally));
  } finally {
    rmSync(old.dir, { recursive: true, force: true });
  }
});

// ---- (2, 3, 4) a ~50 MB base in a small heap: the move, the copy, and a rebuild ----

// Run in a node child held to a 40 MB heap: a base of 26 k rows (~52 MB of row text, as civicsmith's store-assembly) made
// current whole, a main-line change against it (nearly every row moved: an entry inserted near the start, ten removed) and a
// branch's first change against that (its rows copied from the live current set, moved again), each formed and checked by
// its digest as the object does; then the tables rebuilt from the log, in bounded steps, to the same content (hashed in SQL
// order, so the check holds no more than the formation). Answers what it measured, as JSON.
const CHILD = `
import { createHash } from 'node:crypto';
const { memStore, bigSets } = await import(process.argv[2]);
const N = Number(process.argv[3]);
const st = memStore();
const cpu = () => { const u = process.cpuUsage(); return (u.user + u.system) / 1000; };
const from = Array.from({ length: N }, (_, i) => i);
const a = bigSets('big').whole(from);
for (const e of a.events()) st.send(e.kind, e.body, e.key);
const text = st.q('SELECT SUM(length(data)) AS b FROM uses_rows')[0].b;
const out = { rows: N, text_mb: +(text / 1e6).toFixed(1) };
function form(c, name, where) {
  const evs = [...c.events()];
  for (const e of evs.slice(0, -1)) st.send(e.kind, e.body, e.key);
  const t0 = cpu();
  st.send(evs.at(-1).kind, evs.at(-1).body, evs.at(-1).key);
  out[name] = { formed: where() === c.set, cpu_ms: Math.round(cpu() - t0) };
}
const to = [...from.slice(0, 5), N + 1, ...from.slice(5, 100), ...from.slice(110)];
const b = bigSets('big').change(a.set, from, to);
form(b, 'move', () => st.st.s.uses_index.big?.set);
const to2 = [...to.slice(0, 3), N + 2, ...to.slice(3, 200), ...to.slice(205)];
const c = bigSets('big', { branch: 'work/x' }).change(b.set, to, to2);
form(c, 'copy', () => st.st.s.uses_branch?.['work/x']?.big?.set);
out.after = { current: st.q('SELECT COUNT(*) AS n FROM uses_rows WHERE sid = ?', b.set)[0].n, branch: st.q('SELECT COUNT(*) AS n FROM uses_rows WHERE sid = ?', c.set)[0].n };
// the tables' content without row ids, as a hash of each row's and each name's own hash (a name with its row's text), sorted:
// read 512 at a time, so the check holds no more than the formation
const sha = (x) => createHash('sha256').update(JSON.stringify(x)).digest('base64').slice(0, 16);
const hash = () => {
  const each = [];
  for (let at = 0; ;) {
    const rs = st.q('SELECT id, module, sid, slice, data FROM uses_rows WHERE id > ? ORDER BY id LIMIT 512', at);
    for (const r of rs) each.push('r' + sha([r.module, r.sid, r.slice, r.data]));
    if (rs.length < 512) break;
    at = rs[rs.length - 1].id;
  }
  for (let at = 0; ;) {
    const ns = st.q('SELECT n.rowid AS k, n.module, n.sid, n.name, n.item, r.data FROM uses_names n JOIN uses_rows r ON r.id = n.row WHERE n.rowid > ? ORDER BY n.rowid LIMIT 512', at);
    for (const n of ns) each.push('n' + sha([n.module, n.sid, n.name, n.item, n.data]));
    if (ns.length < 512) break;
    at = ns[ns.length - 1].k;
  }
  for (const t of ['uses_heads', 'uses_current', 'uses_gone']) each.push(t + sha(st.q('SELECT * FROM ' + t + ' ORDER BY 1, 2')));
  return sha(each.sort());
};
const live = hash();
const t0 = cpu();
out.rebuild = { steps: st.rebuild(8 * 1024 * 1024), cpu_ms: 0 };
out.rebuild.cpu_ms = Math.round(cpu() - t0);
out.rebuild.same = hash() === live;
process.stdout.write(JSON.stringify(out));
`;

test('a change of a ~50 MB base (26 k rows) forms in a 40 MB heap — the move and the copy, each checked by its digest — and a rebuild after it gives the same tables', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'p4-uses-form-'));
  try {
    writeFileSync(join(dir, 'child.mjs'), CHILD);
    const run = spawnSync(process.execPath, ['--no-warnings', '--max-old-space-size=40', join(dir, 'child.mjs'), pathToFileURL(here('./usesmem.mjs')).href, '26000'], { encoding: 'utf8', maxBuffer: 1 << 20, timeout: 300000 });
    assert.equal(run.status, 0, `the child ended ${run.status} ${run.signal ?? ''}: ${run.stderr.slice(0, 2000)}`);
    t.diagnostic(run.stdout);
    const out = JSON.parse(run.stdout);
    assert.ok(out.text_mb > 45, `${out.text_mb} MB of row text`);
    assert.deepEqual([out.move.formed, out.copy.formed], [true, true], JSON.stringify(out));
    assert.deepEqual(out.after, { current: 25991, branch: 25987 });
    assert.equal(out.rebuild.same, true);
    // well within the object's 30 s of CPU (each about 2.5 s here)
    for (const x of [out.move, out.copy]) assert.ok(x.cpu_ms < 15000, JSON.stringify(out));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ---- (2) in the real object, on workerd ----

// workerd keeps no isolate limit locally, so its process's peak resident memory is read instead (/proc, Linux): reset
// before the change's last part and read once the alarm has formed it. It counts more than the isolate's heap (SQLite's
// cache, the allocator), so the bound is loose; the formation before held the rows' text about four times over (+370 MB for
// this base, measured), this one ~+70 MB on its first formation (the heap's growth, alike for 26 k and 50 k rows) and a few
// MB after.
test('in the object on workerd, a change of a ~50 MB base is formed by the alarm (moved), then a branch\'s (copied), the process\'s memory not growing with the text', async (t) => {
  const { startService } = await import('../lib/local.mjs');
  const { connect } = await import('../lib/client.mjs');
  const svc = await startService();
  try {
    const kids = (pid) => { try { return readFileSync(`/proc/${pid}/task/${pid}/children`, 'utf8').trim().split(/\s+/).filter(Boolean).map(Number); } catch { return []; } };
    const all = []; const walk = (p) => { for (const k of kids(p)) { all.push(k); walk(k); } }; walk(process.pid);
    const pid = all.find((p) => { try { return readFileSync(`/proc/${p}/comm`, 'utf8').includes('workerd'); } catch { return false; } });
    const mem = (k) => Number(readFileSync(`/proc/${pid}/status`, 'utf8').match(new RegExp(`${k}:\\s+(\\d+)`))[1]) / 1024;
    const c = connect({ url: svc.url, key: svc.keys.writer, product: 'bigform' });
    const N = 26000;
    const from = Array.from({ length: N }, (_, i) => i);
    const a = bigSets('big').whole(from);
    for (const e of a.events()) await c.append(e.kind, e.body, { key: e.key });
    const grown = [];
    const form = async (x, where) => {
      const evs = [...x.events()];
      for (const e of evs.slice(0, -1)) await c.append(e.kind, e.body, { key: e.key });
      let r0 = null;
      if (pid) { writeFileSync(`/proc/${pid}/clear_refs`, '5'); r0 = mem('VmRSS'); }
      await c.append(evs.at(-1).kind, evs.at(-1).body, { key: evs.at(-1).key });
      let idx;
      for (let i = 0; i < 600; i++) { idx = await c.uses(); if (where(idx) === x.set) break; await new Promise((res) => setTimeout(res, 100)); }
      assert.equal(where(idx), x.set, 'formed by the alarm');
      assert.deepEqual(idx.pending, {});
      if (pid) grown.push(Math.round(mem('VmHWM') - r0));
    };
    const to = [...from.slice(0, 5), N + 1, ...from.slice(5, 100), ...from.slice(110)];
    const b = bigSets('big').change(a.set, from, to);
    await form(b, (idx) => idx.modules?.big?.set);
    const to2 = [...to.slice(0, 3), N + 2, ...to.slice(3, 200), ...to.slice(205)];
    const br = bigSets('big', { branch: 'work/x' }).change(b.set, to, to2);
    await form(br, (idx) => idx.branch?.['work/x']?.big?.set);
    // its identities read back in pages: the branch's set has every row, at its place
    let after = 0; let n = 0; const places = new Set();
    for (;;) {
      const p = await c.usesModule({ modules: 'big', branch: 'work/x', ids: true, after });
      for (const [, i] of p.ids.big || []) { n += 1; places.add(i); }
      if (!p.next) break;
      after = p.next;
    }
    assert.deepEqual([n, places.size, Math.max(...places)], [to2.length, to2.length, to2.length - 1]);
    t.diagnostic(pid ? `workerd's peak resident memory grew ${grown.join(' and ')} MB forming them` : 'no workerd process found to measure');
    if (pid) assert.ok(grown.every((x) => x < 160), `the process grew ${grown.join(' and ')} MB forming them (the code before: +370 MB)`);
  } finally {
    await svc.stop();
  }
});
