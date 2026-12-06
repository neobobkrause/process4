// The state service: a Worker that checks a bearer key and hands each request to the product's own Durable Object
// (SQLite-backed). The object keeps an append-only event log, stamps each event with its own clock, and answers the
// derived views from the folded state. Local prototype only: run with Miniflare or `wrangler dev --local`.
import { DurableObject } from 'cloudflare:workers';
import { REDUCER_VERSION, initial, apply, validate } from './reducer.mjs';
import { mergeQueue, anomalies, next, owed, brief, ledger, statuses, dashboard, buildStates, buildPlan, depends, happened, usesIndex } from './views.mjs';
import { usesTableApply, usesTableInit, usesTableReset, usesModuleQuery, usesRowsQuery, retirePlan } from './usestable.mjs';
import { why, moved, told } from './history.mjs';

const json = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } });
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (text) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
const MAX_BODY = 256 * 1024; // one event; a Durable Object's SQLite takes at most 8 MB in a row (D1: 2 MB), and the snapshot row holds all state

// The push lease (the pacer redesign, option B, 4 Dec 2026). GitHub takes about six pushes a minute to one repository,
// and a `git push` answers with no rate-limit header, so no machine can see the limit coming; each machine alone can only
// hold its role's static slice of the peak fleet. The product's one object runs each request alone, so it can hand out
// the six race-free across every machine of the product: a push asks first, and goes only on a grant.
// Six in any 63.2 s is 5.7 a minute: about 95 percent of GitHub's six, the margin the owner set for every limit ("Decision:
// A", 27 November 2026; the static push shares also sum to 5.7). The longer window also leaves room for a push that
// reaches GitHub a little after its grant.
const PUSH_CAP = 6;
const PUSH_WINDOW = 63200;
const SLUG = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;
const short = (v) => (typeof v === 'string' && v.length <= 100 ? v : null);

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const m = url.pathname.match(/^\/p\/([a-z0-9][a-z0-9-]{0,63})(\/[a-z/-]*)$/);
    if (!m) return json({ error: 'no such path; use /p/<product>/<view>' }, 404);
    const presented = (req.headers.get('authorization') || '').match(/^Bearer (.{16,200})$/)?.[1];
    const keys = JSON.parse(env.KEYS || '{}'); // sha-256 of each key -> role; the keys themselves are never stored
    const role = presented ? keys[await sha256(presented)] : undefined;
    if (!role) return json({ error: 'unauthorized' }, 401);
    if (req.method !== 'GET' && role === 'reader') return json({ error: 'this key reads only' }, 403);
    const h = new Headers(req.headers);
    h.delete('authorization');
    h.set('x-p4-role', role);
    const stub = env.P4STATE_PRODUCT.get(env.P4STATE_PRODUCT.idFromName(m[1]));
    return stub.fetch(new Request(`https://object${m[2]}${url.search}`, { method: req.method, headers: h, body: req.method === 'GET' ? undefined : await req.text() }));
  },
};

export class P4StateProduct extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    ctx.blockConcurrencyWhile(async () => this.load());
  }

  load() {
    this.sql.exec(`CREATE TABLE IF NOT EXISTS events (seq INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT NOT NULL UNIQUE,
      at TEXT NOT NULL, received TEXT NOT NULL, kind TEXT NOT NULL, actor TEXT, body TEXT NOT NULL, hash TEXT NOT NULL)`);
    this.sql.exec('CREATE TABLE IF NOT EXISTS snapshot (id INTEGER PRIMARY KEY CHECK (id = 1), v INTEGER, seq INTEGER, state TEXT)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS records (key TEXT PRIMARY KEY, data TEXT, seq INTEGER, at TEXT)');
    // The push grants of the last minute, kept on disk (not in memory) so a restart of the object cannot forget them and
    // grant a seventh push in the same minute. Apart from the event log: a lease is pacing, not a fact of development.
    this.sql.exec('CREATE TABLE IF NOT EXISTS push_leases (id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT NOT NULL, at INTEGER NOT NULL, role TEXT, session TEXT)');
    this.sql.exec('CREATE INDEX IF NOT EXISTS push_leases_slug_at ON push_leases (slug, at)');
    // The uses index's rows (Decision C, v15): derived from the uses.slice/uses.set events like the fold, rebuilt with it.
    this.q = (text, ...params) => this.sql.exec(text, ...params).toArray();
    usesTableInit(this.q);
    const snap = this.sql.exec('SELECT v, seq, state FROM snapshot WHERE id = 1').toArray()[0];
    const top = this.sql.exec('SELECT COALESCE(MAX(seq), 0) AS m FROM events').one().m;
    if (snap && snap.v === REDUCER_VERSION) {
      this.state = JSON.parse(snap.state);
      if (snap.seq < top) this.foldFrom(snap.seq);
      this.loaded = { how: snap.seq < top ? 'snapshot+tail' : 'snapshot'};
    } else {
      this.state = initial();
      usesTableReset(this.q);
      this.foldFrom(0);
      this.loaded = { how: snap ? `refold (reducer ${snap.v} -> ${REDUCER_VERSION})` : 'refold'};
    }
    this.saveSnapshot();
  }

  foldFrom(seq) {
    for (const r of this.sql.exec('SELECT seq, at, kind, actor, body FROM events WHERE seq > ? ORDER BY seq', seq)) {
      const ev = { seq: r.seq, at: r.at, kind: r.kind, actor: r.actor, body: JSON.parse(r.body) };
      apply(this.state, ev);
      usesTableApply(this.q, this.state, ev);
    }
  }

  foldUntil(t) {
    const st = initial();
    for (const r of this.sql.exec('SELECT seq, at, kind, actor, body FROM events WHERE at <= ? ORDER BY seq', t)) apply(st, { seq: r.seq, at: r.at, kind: r.kind, actor: r.actor, body: JSON.parse(r.body) });
    return st;
  }

  saveSnapshot() {
    this.sql.exec('INSERT INTO snapshot (id, v, seq, state) VALUES (1, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET v = excluded.v, seq = excluded.seq, state = excluded.state',
      REDUCER_VERSION, this.state.seq, JSON.stringify(this.state));
  }

  // The object's own time. Inside a Worker the clock does not move while code runs (it moves only across I/O), so two
  // events in one turn can carry the same time: the order is the sequence number, the time only a stamp.
  stamp() { return new Date().toISOString(); }

  async append(role, input) {
    const { key, kind, body = {}, actor = null } = input || {};
    if (typeof key !== 'string' || key.length < 8 || key.length > 200) return json({ error: 'an idempotency key of 8 to 200 characters is needed' }, 400);
    try { validate(kind, body); } catch (e) { return json({ error: e.message }, 400); }
    if (input.at && role !== 'import') return json({ error: 'only an import key may give an event its time; the object stamps it' }, 403);
    const text = JSON.stringify(body);
    if (text.length > MAX_BODY) return json({ error: `the body is ${text.length} bytes; at most ${MAX_BODY}` }, 413);
    const hash = await sha256(JSON.stringify([kind, text, actor]));
    // From here to the end nothing awaits: the check, the insert, the fold and the snapshot are one synchronous step,
    // which the object runs alone, so concurrent writers cannot interleave inside it.
    const had = this.sql.exec('SELECT seq, at, hash FROM events WHERE key = ?', key).toArray()[0];
    if (had) return had.hash === hash ? json({ seq: had.seq, at: had.at, duplicate: true }) : json({ error: `key ${key} was used for a different event (seq ${had.seq})` }, 409);
    const received = this.stamp();
    const at = input.at || received;
    // The views fold in sequence order; an imported event older than the newest would put the log out of time order.
    if (input.at && this.state.last_at && at < this.state.last_at) return json({ error: `an event at ${at} is older than the newest (${this.state.last_at}); import in time order` }, 409);
    try {
      return this.ctx.storage.transactionSync(() => {
        const seq = this.sql.exec('INSERT INTO events (key, at, received, kind, actor, body, hash) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING seq', key, at, received, kind, actor, text, hash).one().seq;
        apply(this.state, { seq, at, kind, actor, body });
        usesTableApply(this.q, this.state, { seq, at, kind, actor, body });
        if (kind === 'record.put') this.sql.exec('INSERT INTO records (key, data, seq, at) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET data = excluded.data, seq = excluded.seq, at = excluded.at', body.key, JSON.stringify(body.data ?? null), seq, at);
        this.saveSnapshot();
        return json({ seq, at, duplicate: false }, 201);
      });
    } catch (e) {
      this.load(); // the transaction rolled back; the in-memory state may be half-applied, so read it again
      return json({ error: `not recorded: ${e.message}` }, 500);
    }
  }

  // One push to the repository `slug`: granted (and recorded at the object's now) where fewer than PUSH_CAP were granted
  // in the last PUSH_WINDOW, else refused with the time the oldest grant ages out. Nothing here awaits, so the count and the
  // grant are one step no other request can enter. Only an import key may give `now` (as only it may give an event its
  // time), for tests and replays; grants older than a window are pruned by the real clock, so a given time cannot erase
  // the live window.
  pushLease(role, input) {
    const { slug, role: who = null, session = null, now: given } = input || {};
    if (typeof slug !== 'string' || !SLUG.test(slug)) return json({ error: 'name the repository as owner/name' }, 400);
    if (given !== undefined && role !== 'import') return json({ error: 'only an import key may give a lease its time; the object stamps it' }, 403);
    if (given !== undefined && !Number.isFinite(given)) return json({ error: 'now is a time in ms' }, 400);
    const real = Date.now();
    const now = given ?? real;
    this.sql.exec('DELETE FROM push_leases WHERE at <= ?', Math.min(now, real) - PUSH_WINDOW);
    const recent = this.sql.exec('SELECT at FROM push_leases WHERE slug = ? AND at > ? AND at <= ? ORDER BY at', slug, now - PUSH_WINDOW, now).toArray().map((r) => r.at);
    if (recent.length >= PUSH_CAP) {
      // the window has room again when enough of the oldest grants age out to leave PUSH_CAP - 1
      const retryAt = recent[recent.length - PUSH_CAP] + PUSH_WINDOW;
      return json({ go: false, retryAt, waitMs: retryAt - now, cap: PUSH_CAP, windowMs: PUSH_WINDOW });
    }
    this.sql.exec('INSERT INTO push_leases (slug, at, role, session) VALUES (?, ?, ?, ?)', slug, now, short(who), short(session));
    return json({ go: true, at: now, granted: recent.length + 1, cap: PUSH_CAP, windowMs: PUSH_WINDOW });
  }

  // Retires the superseded whole-block uses projections of named modules (usestable.mjs retirePlan): each block's body becomes a
  // tombstone, its key and stored hash kept (a replay still collapses), the fold's state unchanged, so the snapshot stands. A
  // writer or import key (a reader key is refused before this); idempotent. Refused (409) where no named module has a complete
  // set of rows; otherwise the answer names those refused, how many blocks were retired and the bytes freed. An `--asof` read
  // of a time before the retirement folds the tombstones as the blocks (the same state); it loses only their bodies, which
  // nothing reads any more.
  retireUses(input) {
    const modules = [...new Set((Array.isArray(input?.modules) ? input.modules : []).filter((m) => typeof m === 'string' && /^[a-z0-9-]{1,100}$/.test(m)))];
    if (!modules.length || modules.length > 500) return json({ error: 'name 1 to 500 modules' }, 400);
    const events = this.q("SELECT seq, body FROM events WHERE kind = 'uses.projected' ORDER BY seq");
    const plan = retirePlan(this.state, events, modules);
    if (plan.refused.length === modules.length) return json({ error: `no complete set of uses rows is held for ${plan.refused.join(', ')}; nothing retired`, ...plan, updates: undefined }, 409);
    this.ctx.storage.transactionSync(() => { for (const u of plan.updates) this.sql.exec('UPDATE events SET body = ? WHERE seq = ?', u.body, u.seq); });
    const { updates, ...answer } = plan;
    return json(answer);
  }

  async fetch(req) {
    const url = new URL(req.url);
    const role = req.headers.get('x-p4-role');
    const q = Object.fromEntries(url.searchParams);
    const now = q.now || this.stamp();
    const y = ['on', '1', 'true'].includes(q.y);
    // ?asof=<time>: the views as they stood then, from the log's events up to that time (folded afresh, not stored)
    const s = q.asof ? this.foldUntil(q.asof) : this.state;
    // A shared-state record's content: records are stored as { data, words } by tool/lib/stateservice.mjs writeRecord, so the
    // content is .data (a bare value is taken as is). Null where the record is not written.
    const rec = (key) => { const r = this.sql.exec('SELECT data FROM records WHERE key = ?', key).toArray()[0]; if (!r) return null; const v = JSON.parse(r.data); return v?.data ?? v; };
    try {
      switch (`${req.method} ${url.pathname}`) {
        case 'POST /events': return this.append(role, await req.json());
        case 'POST /push-lease': return this.pushLease(role, await req.json());
        case 'POST /uses/retire': return this.retireUses(await req.json());
        case 'GET /events': return json(this.sql.exec('SELECT seq, key, at, received, kind, actor, body FROM events WHERE seq > ? ORDER BY seq LIMIT ?', Number(q.after || 0), Math.min(Number(q.limit || 500), 5000)).toArray().map((r) => ({ ...r, body: JSON.parse(r.body) })));
        case 'GET /brief': return json(brief(s, { role: q.role || 'arch', session: q.session || null, now, y, max: Number(q.max || 8000) }));
        case 'GET /next': return json(next(s, { now }));
        case 'GET /owed': return json(owed(s, { session: q.session, now, y }));
        // The owner's stop is folded from the stop record into the state (v11), so this route, the dashboard and every other view
        // (brief, next, owed, merge-queue, build-plan), an --asof read included, read the one halt — no per-route bypass (PR 5).
        case 'GET /anomalies': return json(anomalies(s, { now, y, grace: Number(q.grace ?? 10) }));
        case 'GET /merge-queue': return json(mergeQueue(s, { now, y }));
        case 'GET /build-states': return json(buildStates(s)); // v9: the per-module machine's truth, which every view reads (PR 6)
        case 'GET /build-plan': return json(buildPlan(s)); // v10: the DERIVED plan (modules not settled, by the focus) + orchestration
        case 'GET /ledger': return json(ledger(s, { now }));
        // PR 7: the tool interface's two sources no other view carries (what depends on what; what has happened)
        case 'GET /depends': return json(depends(s, { module: q.module || null, now }));
        case 'GET /happened': return json(happened(s, { since: q.since || null, limit: Number(q.limit || 100) }));
        // PR 10 (v14): the bounded versioning window's three change-questions — why a module re-entered the plan, what moved
        // since the last round (or a retained round), what a merge told whom
        case 'GET /why': return json(why(s, { module: q.module || null }));
        case 'GET /moved': return json(moved(s, { round: q.round != null && q.round !== '' ? Number(q.round) : null, tranche: q.tranche || null, limit: Number(q.limit || 200) }));
        case 'GET /told': return json(told(s, { pr: q.pr || null }));
        // Decision C (v15): the targeted uses index notify/related read, always as it stands now (an --asof read does not apply):
        // what is held (the small index); the rows naming providers (?names=a,b[&items=x,y][&kinds=use,mock][&after=n]), across
        // every module's current set; a module's own rows (?modules=a,b[&after=n]) or its uses file put together again (&whole=on).
        // Each answer is bounded, `next` (or `deferred`) naming where to read on.
        case 'GET /uses': return json(usesIndex(this.state));
        case 'GET /uses/rows': return json(usesRowsQuery(this.q, this.state, { names: q.names, items: q.items, kinds: q.kinds, after: q.after, limit: q.limit }));
        case 'GET /uses/module': return json(usesModuleQuery(this.q, this.state, { modules: q.modules, after: q.after, limit: q.limit, whole: ['on', '1', 'true'].includes(q.whole) }));
        case 'GET /statuses': {
          // the slot number lives in the standing-notes record, as for the dashboard below
          const r = this.sql.exec('SELECT data FROM records WHERE key = ?', 'standing-notes').toArray()[0];
          const v = r ? JSON.parse(r.data) : null;
          return json(statuses(s, { now, notes: v?.data ?? v }));
        }
        case 'GET /dashboard': {
          // round, the owner's stop and the slot number live in the shared-state RECORDS (stored as { data, words } by
          // tool/lib/stateservice.mjs writeRecord; their content is .data), not in events — so the dashboard reads them from
          // the records table and passes them in. (running/stop and slots have no stop.set/slots.set event source.)
          // The standing roles are resolved from the roles record (the authority; null where none is written), not inferred
          // from the session facts.
          return json(dashboard(s, { now, y, round: rec('round'), stop: rec('stop'), notes: rec('standing-notes'), roles: rec('roles') }));
        }
        case 'GET /records': {
          if (q.key) { const r = this.sql.exec('SELECT key, data, seq, at FROM records WHERE key = ?', q.key).toArray()[0]; return r ? json({ ...r, data: JSON.parse(r.data) }) : json({ error: `no record ${q.key}` }, 404); }
          return json(Object.fromEntries(this.sql.exec('SELECT key, data FROM records').toArray().map((r) => [r.key, JSON.parse(r.data)])));
        }
        case 'GET /state': return json(s);
        case 'GET /stats': {
          const st = this.sql.exec('SELECT COUNT(*) AS n, COALESCE(SUM(LENGTH(body)), 0) AS bytes FROM events').one();
          return json({ events: st.n, event_bytes: st.bytes, snapshot_bytes: JSON.stringify(s).length, reducer: REDUCER_VERSION, loaded: this.loaded, db_bytes: this.ctx.storage.sql.databaseSize });
        }
        case 'POST /admin/rebuild': {
          if (role !== 'import') return json({ error: 'an import key rebuilds' }, 403);
          this.sql.exec('DELETE FROM snapshot');
          this.load();
          return json({ rebuilt: true, seq: this.state.seq, loaded: this.loaded });
        }
        default: return json({ error: `no ${req.method} ${url.pathname}` }, 404);
      }
    } catch (e) {
      return json({ error: e.message }, e.status || 500);
    }
  }
}
