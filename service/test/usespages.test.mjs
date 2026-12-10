// The paged uses reads, GET /uses/rows and GET /uses/module, at a product's scale on workerd (Miniflare): every page of
// each read through today's code gives the very answer (the same bytes: rows, order and cursor) the read gave before it was
// read through the cursor's own order (test/pages/before.mjs, the statements as they were), on the same tables; and a page
// reads rows in proportion to what it gives, counted as the service's meter counts them (the SQL cursor's rowsRead), where
// before each page read every row naming its names, or every row of its sets for each 256 it gave (the live store,
// 10 Dec 2026: 1.6 billion rows read in half an hour by these two reads). The tables hold 203 modules' sets, 30,000 rows by
// default; P4_USES_PAGES_ROWS=300000 runs it at the measured product's size (minutes: the old reads are that slow), and
// P4_USES_PAGES_REPORT=1 prints each read's rows read, per page and whole, before and now.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Miniflare } from 'miniflare';

const ROWS = Number(process.env.P4_USES_PAGES_ROWS) || 30000;
const MODULES = 203;
const REPORT = !!process.env.P4_USES_PAGES_REPORT;
const root = fileURLToPath(new URL('../', import.meta.url));
const name = (i) => `mod-${String(i).padStart(3, '0')}`;
const KINDS = 'use,mock,outside,order-fault,copy';

let mf; let seeded; let plans;
const call = async (path, params = {}, init = undefined) => {
  const r = await mf.dispatchFetch(`http://x${path}?${new URLSearchParams(params)}`, init);
  const text = await r.text();
  assert.equal(r.status, 200, text.slice(0, 300));
  return JSON.parse(text);
};

before(async () => {
  mf = new Miniflare({
    modules: true,
    scriptPath: `${root}test/pages/worker.js`,
    modulesRoot: root,
    modulesRules: [{ type: 'ESModule', include: ['**/*.mjs', '**/*.js'] }],
    compatibilityDate: '2025-09-01',
    durableObjects: { OBJ: { className: 'PagesObject', useSQLite: true } },
  });
  await mf.ready;
  seeded = await call('/seed', { modules: MODULES, rows: ROWS, extra: 0.5 }, { method: 'POST' });
});
after(() => mf?.dispose());

// The reads: the two the live store was measured on, and the other forms of each route.
const few = [0, 1, 2, 5, 10, 20, 40, 60, 90, 150, 200].map(name).join(',');
const chunks = [];
for (let i = 0; i < MODULES; i += 40) chunks.push(Array.from({ length: Math.min(40, MODULES - i) }, (_, j) => name(i + j)).join(','));
const READS = [
  { what: 'rows: 11 names, 5 kinds', route: 'rows', asks: [{ names: few, kinds: KINDS }] },
  { what: 'rows: *,^', route: 'rows', asks: [{ names: '*,^', kinds: KINDS }] },
  { what: 'rows: names, items, limit 50', route: 'rows', sieved: true, asks: [{ names: `${name(0)},${name(3)},nobody`, items: 'item1,item2,x', limit: 50 }] },
  { what: 'rows: one name, no kinds', route: 'rows', asks: [{ names: name(1) }] },
  { what: 'module: every module, 4 MB pages', route: 'module', asks: chunks.map((modules) => ({ modules, cap: 4194304, paged: 'on' })) },
  { what: 'module: 40 modules, default pages', route: 'module', asks: [{ modules: `${chunks[5]},nobody` }, { modules: chunks[1] }] },
  { what: 'module: ids', route: 'module', asks: [{ modules: chunks[0], ids: 'on' }, { modules: name(7), ids: 'on', limit: 9 }] },
];

// Every page of a read through one side's code: each page's answer (its digest), rows given and rows read.
async function pages(route, side, asks) {
  const out = [];
  for (const ask of asks) {
    let from = 0;
    for (;;) {
      const r = await call(`/${route}/${side}`, { ...ask, after: from });
      const a = r.answer;
      const given = a.rows ? a.rows.length : Object.values(a.ids).reduce((n, x) => n + x.length, 0);
      out.push({ after: from, next: a.next, given, read: r.read, ms: r.ms, digest: createHash('sha256').update(JSON.stringify(a)).digest('hex'), by: r.by });
      if (a.next == null) break;
      assert.ok(a.next > from, 'the cursor moves on');
      from = a.next;
    }
  }
  return out;
}
const sum = (xs, f) => xs.reduce((n, x) => n + f(x), 0);
const most = (xs, f) => xs.reduce((n, x) => Math.max(n, f(x)), 0);

test(`paged uses reads at ${ROWS} rows: every page the same answer as before, each reading in proportion to what it gives`, { timeout: 3600000 }, async () => {
  assert.ok(Math.abs(seeded.current - ROWS) < MODULES, `about ${ROWS} rows in the current sets`);
  // before: the tables as a live object holds them today, without the new indexes
  const was = [];
  for (const r of READS) was.push(await pages(r.route, 'before', r.asks));
  const plansBefore = await call('/plan', { names: `${name(0)},${name(1)}`, kinds: KINDS });
  // the object's next start makes the indexes (usesTableInit); a start after that makes nothing
  const index = await call('/index', {}, { method: 'POST' });
  plans = await call('/plan', { names: `${name(0)},${name(1)}`, kinds: KINDS });
  const now = [];
  for (const r of READS) now.push(await pages(r.route, 'now', r.asks));

  const lines = [];
  READS.forEach((r, i) => {
    const b = was[i]; const n = now[i];
    assert.deepEqual(n.map((p) => [p.after, p.next, p.given, p.digest]), b.map((p) => [p.after, p.next, p.given, p.digest]), `${r.what}: every page as before`);
    const given = sum(n, (p) => p.given);
    lines.push(`${r.what}: ${n.length} pages, ${given} rows given; rows read before ${sum(b, (p) => p.read)} (a page at most ${most(b, (p) => p.read)}), now ${sum(n, (p) => p.read)} (a page at most ${most(n, (p) => p.read)}); ms before ${sum(b, (p) => p.ms)}, now ${sum(n, (p) => p.ms)}`);
    // a page reads its rows a few times over (a name's index entry, its set, its row, its text), and a little of each stream
    // it merges past its end: never the whole of what its names or sets hold, as before
    // (a read that keeps few of a name's rows — two items of thirty — reads those it passes over too, up to its page's end)
    for (const p of n) assert.ok(p.read <= (r.sieved ? 20 : 1) * (12 * p.given + 2500), `${r.what}: a page of ${p.given} rows read ${p.read}`);
  });
  // today's statements read through the indexes, in the cursor's order: no sort, no scan
  for (const k of ['rows_now', 'module_now']) assert.ok(!plans[k].some((d) => /TEMP B-TREE|SCAN (?!j)/.test(d)) && plans[k].some((d) => /USING (COVERING )?INDEX uses_(names_row|rows_set_id)/.test(d)), `${k}: ${plans[k].join(' | ')}`);
  assert.ok(plansBefore.rows_before.some((d) => /TEMP B-TREE/.test(d)), 'the read as it was sorted every row it found');
  if (REPORT) console.log([`seeded: ${JSON.stringify(seeded)}`, `indexes: ${JSON.stringify(index)}`, ...lines, `plans before: ${JSON.stringify(plansBefore, null, 1)}`, `plans now: ${JSON.stringify(plans, null, 1)}`,
    `costliest before, rows page 1: ${JSON.stringify(was[0][0].by)}`, `costliest before, module page 1: ${JSON.stringify(was[4][0].by)}`, `now, rows page 1: ${JSON.stringify(now[0][0].by)}`, `now, module page 1: ${JSON.stringify(now[4][0].by)}`].join('\n'));
});
