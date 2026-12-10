// A test object for the paged uses reads at scale (usespages.test.mjs): the service's own uses tables in a Durable Object's
// SQLite, filled directly with a product's worth of rows, then asked through today's code (../../src/usestable.mjs) and
// through the reads as they were (before.mjs), each statement's rows read counted from its cursor (rowsRead), as the
// service's own write meter counts them (worker.js load).
import { DurableObject } from 'cloudflare:workers';
import { usesModuleQuery, usesRowsQuery, usesTableInit, USES_TABLES } from '../../src/usestable.mjs';
import { rowId, rowNames } from '../../src/usesrows.mjs';
import { MODULE_SQL_BEFORE, ROWS_SQL_BEFORE, usesModulePageBefore, usesRowsQueryBefore } from './before.mjs';

const NEW_INDEXES = ['uses_rows_set_id', 'uses_names_row'];

export default {
  fetch(req, env) { return env.OBJ.get(env.OBJ.idFromName('x')).fetch(req); },
};

export class PagesObject extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.meter = null;
    this.q = (text, ...params) => {
      const c = this.sql.exec(text, ...params);
      const rows = c.toArray();
      const m = this.meter;
      if (m) { m.read += c.rowsRead; const e = m.by.get(text) || { n: 0, read: 0 }; e.n += 1; e.read += c.rowsRead; m.by.set(text, e); }
      return rows;
    };
  }

  // The tables as an object before the change had them (without the new indexes), filled; the indexes are made by /index.
  seed({ modules, rows, extra }) {
    for (const ddl of USES_TABLES) if (!NEW_INDEXES.some((x) => ddl.includes(x))) this.q(ddl);
    let seed = 12345;
    const rnd = () => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return seed / 0x80000000; };
    const name = (i) => `mod-${String(i).padStart(3, '0')}`;
    const provider = () => name(Math.floor(modules * rnd() ** 3));
    const fill = (n) => { const out = []; for (let b = 0; b < n; b += 40) out.push({ file: `src/part-${Math.floor(rnd() * 900)}/file.ts`, line: Math.floor(rnd() * 4000) }); return out; };
    const item = () => `item${Math.floor(rnd() * 30)}`;
    const row = (i) => {
      const u = rnd();
      const size = rnd() < 0.01 ? 8000 + rnd() * 7000 : 60 + rnd() * 300;
      if (u < 0.80) return { k: 'use', i, v: { provider: provider(), item: item(), ...(rnd() < 0.15 ? { route: { via: provider(), item: item() } } : {}), where: fill(size) } };
      if (u < 0.85) return { k: 'mock', i, v: { type: 'mock', provider: provider(), item: item(), where: fill(size) } };
      if (u < 0.93) return { k: 'outside', i, v: { rule: 'R14', ...(rnd() < 0.3 ? {} : { mayRefer: [rnd() < 0.4 ? '^' : rnd() < 0.5 ? '*' : provider()] }), where: fill(size) } };
      if (u < 0.95) return { k: 'order-fault', i, v: { provider: provider(), item: 'x', module: provider(), mayRefer: [provider()] } };
      if (u < 0.98) return { k: 'copy', i, v: { provider: provider(), item: item(), where: fill(size) } };
      return { k: 'package', i, v: { package: `pkg${Math.floor(rnd() * 50)}`, where: fill(size) } };
    };
    // each module's current set, and for some a second set (a branch's, or one still arriving) that no question here reads
    const sets = [];
    const sizes = Array.from({ length: modules }, () => 150 + 12000 * rnd() ** 8);
    const scale = rows / sizes.reduce((a, b) => a + b, 0);
    for (let m = 0; m < modules; m++) {
      const n = Math.max(1, Math.round(sizes[m] * scale));
      sets.push({ module: name(m), sid: `set-${m}-cur`, left: n, at: 0, slice: 0 });
      this.q('INSERT INTO uses_current (module, sid) VALUES (?, ?)', name(m), `set-${m}-cur`);
      this.q('INSERT INTO uses_heads (module, sid, head) VALUES (?, ?, ?)', name(m), `set-${m}-cur`, JSON.stringify({ keys: ['module'], values: { module: name(m) }, lists: {} }));
      if (m % 10 === 3) sets.push({ module: name(m), sid: `set-${m}-branch`, left: Math.max(1, Math.round(n * extra)), at: 0, slice: 0 });
    }
    // the sets arrive a slice at a time, a few slices of one set and then of another, as pushes interleave
    let total = 0; let names = 0; let bytes = 0;
    const open = sets.slice();
    while (open.length) {
      const j = Math.floor(rnd() * open.length);
      const s = open[j];
      for (let run = 1 + Math.floor(rnd() * 12); run > 0 && s.left > 0; run--) {
        for (let k = Math.min(s.left, 200); k > 0; k--) {
          const r = row(s.at);
          const data = JSON.stringify(r);
          const id = this.q('INSERT INTO uses_rows (module, sid, slice, kind, data) VALUES (?, ?, ?, ?, ?) RETURNING id', s.module, s.sid, s.slice, r.k, data)[0].id;
          for (const n of rowNames(r)) { this.q('INSERT INTO uses_names (row, module, sid, name, item) VALUES (?, ?, ?, ?, ?)', id, s.module, s.sid, n.name, n.item); names += 1; }
          s.at += 1; s.left -= 1; total += 1; bytes += data.length;
        }
        s.slice += 1;
      }
      if (s.left <= 0) open.splice(j, 1);
    }
    return { rows: total, names, bytes, current: this.q('SELECT COUNT(*) AS n FROM uses_rows r JOIN uses_current c ON c.module = r.module AND c.sid = r.sid')[0].n };
  }

  state() {
    const idx = {};
    for (const c of this.q('SELECT module, sid FROM uses_current')) idx[c.module] = { set: c.sid };
    return { seq: 1, uses_index: idx };
  }

  metered(fn) {
    const s = this.state();
    this.meter = { read: 0, by: new Map() };
    const t = Date.now();
    try {
      const answer = fn(s);
      return { answer, read: this.meter.read, ms: Date.now() - t, by: [...this.meter.by].map(([sql, e]) => ({ sql: sql.replace(/\s+/g, ' ').slice(0, 200), n: e.n, read: e.read })) };
    } finally { this.meter = null; }
  }

  async fetch(req) {
    const url = new URL(req.url);
    const p = Object.fromEntries(url.searchParams);
    const json = (x) => new Response(JSON.stringify(x), { headers: { 'content-type': 'application/json' } });
    const on = (x) => x === 'on';
    switch (url.pathname) {
      case '/seed': return json(this.seed({ modules: Number(p.modules), rows: Number(p.rows), extra: Number(p.extra) }));
      // the new indexes made as the service's start makes them (usesTableInit), each statement's rows read and time
      case '/index': {
        const made = [];
        for (const ddl of USES_TABLES.filter((x) => NEW_INDEXES.some((y) => x.includes(y)))) {
          const t = Date.now();
          const c = this.sql.exec(ddl); c.toArray();
          made.push({ ddl, read: c.rowsRead, written: c.rowsWritten, ms: Date.now() - t });
        }
        const t = Date.now();
        usesTableInit(this.q);
        return json({ made, again_ms: Date.now() - t, size: this.sql.databaseSize });
      }
      // how SQLite runs the statements of the reads as they were, and of today's
      case '/plan': {
        const plan = (sql) => { try { return this.q(`EXPLAIN QUERY PLAN ${sql}`).map((r) => r.detail); } catch (e) { return [String(e.message)]; } };
        const ns = (p.names || 'a').split(','); const ks = p.kinds ? p.kinds.split(',') : [];
        const text = (sql, ...xs) => sql.replace(/\?/g, () => { const x = xs.shift(); return typeof x === 'number' ? String(x) : `'${x}'`; });
        return json({
          rows_before: plan(text(ROWS_SQL_BEFORE(ns, [], ks), ...ns, 0, ...ks, 5001)),
          module_before: plan(text(MODULE_SQL_BEFORE(ns), 0, ...ns.flatMap((x) => [x, 's']), 256)),
          rows_now: plan(`SELECT n.row AS id FROM uses_names n INDEXED BY uses_names_row CROSS JOIN uses_current c ON c.module = n.module AND c.sid = n.sid
            CROSS JOIN uses_rows r ON r.id = n.row WHERE n.name = 'a' AND n.row > 0${ks.length ? ` AND r.kind IN (${ks.map((k) => `'${k}'`).join(', ')})` : ''} ORDER BY n.row LIMIT 16`),
          module_now: plan("SELECT id FROM uses_rows INDEXED BY uses_rows_set_id WHERE module = 'a' AND sid = 's' AND id > 0 ORDER BY id LIMIT 16"),
          texts_now: plan('SELECT id, module, sid, data FROM uses_rows WHERE id IN (1, 2, 3, NULL)'),
        });
      }
      case '/rows/before': return json(this.metered((s) => usesRowsQueryBefore(this.q, s, p)));
      case '/rows/now': return json(this.metered((s) => usesRowsQuery(this.q, s, p)));
      case '/module/now': return json(this.metered((s) => {
        const a = usesModuleQuery(this.q, s, { ...p, ids: on(p.ids) });
        return on(p.ids) ? { ids: a.ids, next: a.next } : { rows: a.rows, next: a.next };
      }));
      // the rows as they were read, put in the answer as usesModuleQuery puts them (rows, or their places and identities)
      case '/module/before': return json(this.metered((s) => {
        const sets = Object.fromEntries(p.modules.split(',').filter((x) => s.uses_index[x]).map((x) => [x, s.uses_index[x].set]));
        const page = usesModulePageBefore(this.q, sets, { after: p.after, limit: p.limit, cap: p.cap, ids: on(p.ids) });
        if (!on(p.ids)) return { rows: page.rows.map((r) => ({ module: r.module, set: r.sid, row: JSON.parse(r.data) })), next: page.next };
        const ids = {};
        for (const r of page.rows) { const row = JSON.parse(r.data); (ids[r.module] ||= []).push([row.k, row.i, row.p ?? null, rowId(row)]); }
        return { ids, next: page.next };
      }));
      default: return json({ error: 'no such path' });
    }
  }
}
