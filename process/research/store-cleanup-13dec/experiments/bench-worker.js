// A bench object: the target tables in a Durable Object's own SQLite (workerd), the operations of ops.mjs run each in one
// transaction, metered by the cursor's rowsRead and rowsWritten.
import { DurableObject } from 'cloudflare:workers';
import * as ops from './ops.mjs';

const json = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } });
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const pad = (n) => 'x'.repeat(n);

export default { async fetch(req, env) { return env.OBJ.get(env.OBJ.idFromName('bench')).fetch(req); } };

export class BenchObject extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.m = { read: 0, written: 0, n: 0 };
    this.q = (text, ...params) => { const c = this.sql.exec(text, ...params); const rows = c.toArray(); this.m.read += c.rowsRead; this.m.written += c.rowsWritten; this.m.n += 1; return rows; };
    ops.init(this.q);
    this.loadedAt = Date.now();
    // a cold start reads the saved state, as the service's load() does
    const t = Date.now();
    this.cold = { ...ops.loadState(this.q), ms: Date.now() - t, read: this.m.read };
  }

  run(fn) { this.m = { read: 0, written: 0, n: 0 }; const t = Date.now(); const result = this.ctx.storage.transactionSync(fn); return { result, read: this.m.read, written: this.m.written, statements: this.m.n, objMs: Date.now() - t, db: this.sql.databaseSize }; }

  async fetch(req) {
    const url = new URL(req.url);
    const a = req.method === 'POST' ? await req.json() : {};
    const q = this.q;
    try {
      switch (url.pathname) {
        case '/put': { if (a.files) for (const f of a.files) f.blob = unb64(f.blob); return json(this.run(() => ops.putUses(q, a))); }
        case '/modules': return json(this.run(() => { for (const m of a.modules) q('INSERT OR REPLACE INTO module (id, name, ord) VALUES (?, ?, ?)', m.id, m.name, m.id); return a.modules.length; }));
        case '/ids': return json(this.run(() => { const r = ops.lineIds(q, a.module, a.line); return { rows: r.rows.length, files: r.files.length }; }));
        case '/users': return json(this.run(() => { const rows = ops.usersOf(q, a.provider, a.roots); return { candidates: rows.length, modules: new Set(rows.map((x) => x.module)).size }; }));
        case '/users-full': return json(this.run(() => { const rows = ops.usersOf(q, a.provider, a.roots); const by = new Map(); for (const r of rows) { if (!by.has(r.module)) by.set(r.module, []); by.get(r.module).push(r.uid); } let k = 0; for (const [m, uids] of by) k += ops.rowsOf(q, m, 0, uids).length; return { candidates: rows.length, modules: by.size, fullRows: k }; }));
        case '/users-unpinned': return json(this.run(() => q(`SELECT u.module AS module, u.item AS item, u.kind AS kind, u.uid AS uid FROM uses u, json_each(?) j WHERE u.provider = ? AND u.root = j.value AND u.line = 0`, JSON.stringify(a.roots), a.provider).length));
        case '/places': return json(this.run(() => { const r = ops.placesOf(q, a.module, a.line ?? 0); return { files: r.files.length, bytes: r.bytes }; }));
        case '/swap-diff': return json(this.run(() => ops.mergeSwapDiff(q, a.module, a.pr)));
        case '/swap-rekey': return json(this.run(() => ops.mergeSwapRekey(q, a.module, a.pr)));
        case '/drop-line': return json(this.run(() => ops.dropLine(q, a.module, a.line)));
        case '/fact': return json(this.run(() => ops.appendFact(q, a)));
        case '/facts-many': return json(this.run(() => { let n = 0; for (let i = 0; i < a.n; i++) { const r = ops.appendFact(q, { key: `${a.prefix}:${i}:${pad(40)}`, h: i, at: '2026-12-13T01:00:00.000Z', kind: 'job.head', actor: 'session_x', body: JSON.stringify({ pr: i + 1, head: pad(40) }), state: { part: 'map:jobs', key: String(i + 1), ord: i + 1, v: JSON.stringify({ pr: i + 1, head: pad(40), notes: pad(2000) }) } }); if (!r.duplicate) n += 1; } return n; }));
        case '/cut': return json(this.run(() => ops.cutLog(q, a.upto, { most: a.most ?? 20000, keysBefore: a.keysBefore ?? 0 })));
        case '/load': return json(this.run(() => ops.loadState(q)));
        case '/cold': return json({ cold: this.cold, loadedAt: this.loadedAt });
        case '/seed-state': return json(this.run(() => {
          const { jobs, modules, sessions, from = 1 } = a;
          for (let i = from; i < from + jobs; i++) q('INSERT OR REPLACE INTO state_rows (part, key, ord, v) VALUES (?, ?, ?, ?)', 'map:jobs', String(i), i, JSON.stringify({ pr: i, module: `mod-${i % 203}`, state: 'merged', opened: '2026-12-01T00:00:00.000Z', tests: [{ commit: pad(40), passed: true }], notes: pad(1500 + (i * 37) % 1000) }));
          for (let i = 1; i <= modules; i++) q('INSERT OR REPLACE INTO state_rows (part, key, ord, v) VALUES (?, ?, ?, ?)', 'map:modules', `mod-${i}`, i, JSON.stringify({ name: `mod-${i}`, order: i, build_state: 'settled', pad: pad(700) }));
          for (let i = 1; i <= sessions; i++) q('INSERT OR REPLACE INTO state_rows (part, key, ord, v) VALUES (?, ?, ?, ?)', 'map:sessions', `session_${i}`, i, JSON.stringify({ role: 'job', created: '2026-12-01T00:00:00.000Z', archived: null, title: pad(120) }));
          if (from === 1) {
            for (let i = 1; i <= 1000; i++) q('INSERT OR REPLACE INTO state_rows (part, key, ord, v) VALUES (?, ?, ?, ?)', 'list:effects_log', String(i).padStart(12, '0'), i, JSON.stringify({ at: 'x', effects: pad(250) }));
            for (let i = 1; i <= 200; i++) q('INSERT OR REPLACE INTO state_rows (part, key, ord, v) VALUES (?, ?, ?, ?)', 'map:history.merges', String(i), i, JSON.stringify({ pr: i, told: pad(3000) }));
            q('INSERT OR REPLACE INTO state_rows (part, key, ord, v) VALUES (?, ?, ?, ?)', 'core', '', 0, JSON.stringify({ order: [], rows: [], vals: { pad: pad(20000) } }));
          }
          return q('SELECT COUNT(*) AS n, SUM(LENGTH(v)) AS b FROM state_rows')[0];
        }));
        case '/seed-facts': return json(this.run(() => {
          for (let i = a.from; i < a.from + a.n; i++) {
            const key = `import:job.tests:${i}:${pad(20)}:run-${i}`;
            q('INSERT INTO fact_keys (key, h, seq, at) VALUES (?, ?, ?, ?)', key, i * 7919, i, 1765584000000 + i);
            if (i >= a.factsFrom) q('INSERT INTO facts (seq, key, at, kind, actor, body) VALUES (?, ?, ?, ?, ?, ?)', i, key, '2026-12-13T00:00:00.000Z', 'job.tests', 'session_0123456789abcdef', JSON.stringify({ pr: i, passed: true, count: 120, cause: 'unknown', commit: pad(40), run: pad(12), note: pad(60) }));
          }
          return a.n;
        }));
        // ---- what the platform offers for sizes
        case '/probe': {
          const out = { databaseSize: this.sql.databaseSize };
          for (const [k, s] of Object.entries({ page_count: 'PRAGMA page_count', freelist: 'PRAGMA freelist_count', page_size: 'PRAGMA page_size', dbstat: 'SELECT name, SUM(pgsize) AS b FROM dbstat GROUP BY name ORDER BY b DESC LIMIT 8', table_list: 'PRAGMA table_list', vacuum: 'VACUUM', compound6: 'SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4 UNION ALL SELECT 5 UNION ALL SELECT 6', compound5: 'SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4 UNION ALL SELECT 5',
            bound101: `SELECT 1 AS s WHERE 1 IN (${new Array(101).fill('?').join(', ')})`, bound100: `SELECT 1 AS s WHERE 1 IN (${new Array(100).fill('?').join(', ')})`, auto_vacuum: 'PRAGMA auto_vacuum', incremental: 'PRAGMA incremental_vacuum(10)', optimize: 'PRAGMA optimize', analyze: 'ANALYZE', stat1: 'SELECT COUNT(*) AS n FROM sqlite_stat1' })) {
            try { const args = k.startsWith('bound') ? new Array(k === 'bound101' ? 101 : 100).fill(1) : []; out[k] = this.sql.exec(s, ...args).toArray().slice(0, 8); } catch (e) { out[k] = `ERROR: ${e.message}`; }
          }
          out.databaseSizeAfter = this.sql.databaseSize;
          return json(out);
        }
        // ---- the migration's steps on an old-shaped log: large bodies stubbed (UPDATE) or deleted, a table emptied and dropped
        case '/mig/seed': return json(this.run(() => {
          q('CREATE TABLE IF NOT EXISTS events (seq INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT NOT NULL UNIQUE, at TEXT NOT NULL, received TEXT NOT NULL, kind TEXT NOT NULL, actor TEXT, body TEXT NOT NULL, hash TEXT NOT NULL)');
          q('CREATE TABLE IF NOT EXISTS uses_names (row INTEGER NOT NULL, module TEXT NOT NULL, sid TEXT NOT NULL, name TEXT NOT NULL, item TEXT)');
          q('CREATE INDEX IF NOT EXISTS uses_names_name ON uses_names (name, item)');
          q('CREATE INDEX IF NOT EXISTS uses_names_row ON uses_names (name, row, module, sid, item)');
          q('CREATE INDEX IF NOT EXISTS uses_names_set ON uses_names (module, sid)');
          const body = JSON.stringify({ module: 'filings', set: 'abcdef0123456789abcdef01', slice: 1, of: 40, rows: [pad(a.bytes)] });
          for (let i = 0; i < a.events; i++) q('INSERT INTO events (key, at, received, kind, actor, body, hash) VALUES (?, ?, ?, ?, ?, ?, ?)', `uses.slice:filings:${a.tag}:${i}`, 'x', 'x', i % 10 === 9 ? 'job.tests' : 'uses.slice', null, i % 10 === 9 ? '{"pr":1,"passed":true}' : body, pad(64));
          for (let i = 0; i < a.names; i++) q('INSERT INTO uses_names (row, module, sid, name, item) VALUES (?, ?, ?, ?, ?)', i, `mod-${i % 203}`, 'abcdef0123456789abcdef01', `mod-${(i * 7) % 203}`, `Item${i % 5000}`);
          return { events: q('SELECT COUNT(*) AS n FROM events')[0].n, names: q('SELECT COUNT(*) AS n FROM uses_names')[0].n };
        }));
        case '/mig/stub-step': return json(this.run(() => {
          // one bounded step: the next uses.slice bodies after the cursor, by seq, each replaced by a stub (an UPDATE by rowid)
          const cur = q("SELECT v FROM meta WHERE k = 'stub_at'")[0]?.v ?? 0;
          const rows = q("SELECT seq, LENGTH(body) AS n FROM events WHERE seq > ? AND kind = 'uses.slice' ORDER BY seq LIMIT ?", cur, a.rows);
          let bytes = 0; let last = cur; let done = 0;
          for (const r of rows) {
            if (bytes >= a.bytes) break;
            if (r.n > 400) q("UPDATE events SET body = json_object('module', json_extract(body, '$.module'), 'set', json_extract(body, '$.set'), 'slice', json_extract(body, '$.slice'), 'of', json_extract(body, '$.of'), 'retired', json('true'), 'dropped', json('true')) WHERE seq = ?", r.seq);
            bytes += r.n; last = r.seq; done += 1;
          }
          q("INSERT OR REPLACE INTO meta (k, v) VALUES ('stub_at', ?)", last);
          return { stubbed: done, bytes, at: last, more: rows.length > 0 };
        }));
        case '/mig/delete-step': return json(this.run(() => {
          const rows = q("SELECT seq FROM events WHERE kind = 'uses.slice' ORDER BY seq LIMIT ?", a.rows);
          for (const r of rows) q('DELETE FROM events WHERE seq = ?', r.seq);
          return { deleted: rows.length };
        }));
        case '/mig/names-step': return json(this.run(() => {
          const top = q('SELECT MAX(rowid) AS m FROM uses_names')[0].m;
          if (top == null) return { deleted: 0, done: true };
          const n = q('DELETE FROM uses_names WHERE rowid > ? RETURNING 1 AS x', top - a.rows).length;
          return { deleted: n, done: false };
        }));
        case '/mig/drop': return json(this.run(() => { q(`DROP TABLE ${a.table === 'events' ? 'events' : 'uses_names'}`); return true; }));
        // ---- the backup: the saved state written whole to R2 (gzip), the state built with no await before the write
        case '/backup': {
          // the saved state written to R2 in parts of about 8 MB of text (gzip), no other request let in meanwhile; the manifest last
          const t0 = Date.now();
          let out;
          await this.ctx.blockConcurrencyWhile(async () => {
            let rows = 0; let bytes = 0; let gzip = 0; let n = 0; let part = []; let size = 0;
            const flush = async () => {
              if (!part.length) return;
              const gz = await new Response(new Blob([part.join('\n')]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
              await this.env.R2.put(`p/bench/state/${a.seq}/${String(n).padStart(4, '0')}.ndjson.gz`, gz);
              gzip += gz.byteLength; n += 1; part = []; size = 0;
            };
            for (const t of (a.tables || ['state_rows', 'records', 'work', 'notices', 'module', 'facts'])) {
              let after = 0;
              for (;;) {
                // a page by rowid where the table has one; the small keyed tables whole
                const keyed = t === 'state_rows' || t === 'facts' || t === 'module';
                const page = keyed ? this.sql.exec(`SELECT rowid AS _r, * FROM ${t} WHERE rowid > ? ORDER BY rowid LIMIT 2000`, after).toArray() : this.sql.exec(`SELECT * FROM ${t}`).toArray();
                for (const r of page) { const line = JSON.stringify([t, r]); part.push(line); size += line.length; rows += 1; bytes += line.length; if (keyed) after = r._r; }
                if (size >= 8 << 20) await flush();
                if (!keyed || page.length < 2000) break;
              }
            }
            await flush();
            await this.env.R2.put(`p/bench/state/${a.seq}/manifest.json`, JSON.stringify({ seq: a.seq, parts: n, rows, bytes }));
            out = { rows, bytes, gzip, parts: n };
          });
          return json({ ...out, objMs: Date.now() - t0 });
        }
        default: return json({ error: 'no such path' }, 404);
      }
    } catch (e) { return json({ error: e.message, stack: String(e.stack).slice(0, 400) }, 500); }
  }
}
