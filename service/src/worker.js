// The state service: a Worker that checks a bearer key and hands each request to the product's own Durable Object
// (SQLite-backed). The object keeps an append-only event log, stamps each event with its own clock, and answers the
// derived views from the folded state. Local prototype only: run with Miniflare or `wrangler dev --local`.
import { DurableObject } from 'cloudflare:workers';
import { REDUCER_VERSION, initial, apply, validate } from './reducer.mjs';
import { mergeQueue, anomalies, next, owed, brief, ledger, statuses, dashboard, buildStates, buildPlan, depends, happened, rolesFromRecord, usesIndex, USES_CAPS } from './views.mjs';
import { keptUsesSets, usesTouched } from './reducer.mjs';
import { USES_FORM_VERSION, USES_REBUILD_BUDGET, usesDropStep, usesHasDropped, usesUnnamedStep, usesTableApply, usesTableInit, usesModuleQuery, usesRowsQuery, retirePlan, retireCandidates, usesFollow, USES_PAGE_BYTES, usesRetireAll,
  usesMeta, usesMetaSet, usesMetaAt, usesRebuildStart, usesRebuildStep } from './usestable.mjs';
import { why, moved, told } from './history.mjs';
import { ifaceQuery, ifaceRetire, ifaceSeqs } from './iface.mjs';
import { jobNoticesQuery, reasonsFollow, reasonsQuery, reasonsTouched } from './noticereasons.mjs';
import { StateRows, STATE_FORM } from './staterows.mjs';

const json = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } });
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (text) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
const MAX_BODY = 256 * 1024; // one event; a Durable Object's SQLite takes at most 2 MB in a row
// A shared-state record (record.put) is written whole, as one event, each time it changes: civicsmith's waiting-work record
// passed MAX_BODY on 10 Dec (269,024 characters) and every notice run that adds to it was refused. A record may be larger,
// kept under the row limit at 3 bytes a character (600 KB of characters, at most 1.8 MB, in the event's row and the record's).
const MAX_RECORD = 600 * 1024;
const maxBody = (kind) => (kind === 'record.put' ? MAX_RECORD : MAX_BODY);
// A notice.arrived names its items and places for the views alone (the full reasons are notice.reasons): an item whose name
// carries a very long type (civicsmith provenance, pull request 2222, 11 Dec: 282,752 characters in 50 items) is kept to its
// first NOTICE_STRING characters, so the event fits whatever the tool sends; the same input always gives the same text.
const NOTICE_STRING = 500;
const cut = (x) => (typeof x === 'string' && x.length > NOTICE_STRING ? `${x.slice(0, NOTICE_STRING)}…` : x);
const shortNotice = (b) => ({ ...b, ...(Array.isArray(b.items) ? { items: b.items.map(cut) } : {}), ...(Array.isArray(b.places) ? { places: b.places.map(cut) } : {}) });
// The most bytes a POST may carry, refused (413) before it is read whole: one event's body is checked after parsing, in
// characters (maxBody), and a character is at most 3 bytes in UTF-8, so a body the event check takes fits; the margin is the
// event's key, kind, actor and time, or the other POSTs' small inputs (a retirement's 500 module names). A POST read whole and
// parsed before any check let one oversized request take the isolate's memory.
const MAX_REQUEST = 3 * MAX_RECORD + 64 * 1024;
const OVER = `the request is over ${MAX_REQUEST} bytes; an event's body is at most ${MAX_BODY} (a record's, ${MAX_RECORD})`;
// A request's text, read only where it fits MAX_REQUEST: refused at once by its content-length, and otherwise (no length
// given, or one not kept to) read a chunk at a time and stopped as soon as it is over. Null where it is too large.
async function boundedText(req) {
  const n = Number(req.headers.get('content-length'));
  if (Number.isFinite(n) && n > MAX_REQUEST) return null;
  if (!req.body) return '';
  const reader = req.body.getReader();
  const parts = []; let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > MAX_REQUEST) { await reader.cancel(); return null; }
    parts.push(value);
  }
  const all = new Uint8Array(bytes);
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.byteLength; }
  return new TextDecoder().decode(all);
}

// The push lease (the pacer redesign, option B, 4 Dec 2026). GitHub takes about six pushes a minute to one repository,
// and a `git push` answers with no rate-limit header, so no machine can see the limit coming; each machine alone can only
// hold its role's static slice of the peak fleet. The product's one object runs each request alone, so it can hand out
// the six race-free across every machine of the product: a push asks first, and goes only on a grant.
// Six in any 63.2 s is 5.7 a minute: about 95 percent of GitHub's six, the margin the owner set for every limit ("Decision:
// A", 27 November 2026; the static push shares also sum to 5.7). The longer window also leaves room for a push that
// reaches GitHub a little after its grant.
const PUSH_CAP = 6;
const PUSH_WINDOW = 63200;
// The write lease (P1 of the pacer review, 11 Dec 2026: process/research/pacer-overcaution-11dec.md). GitHub takes 500
// content-generating requests an hour and 80 a minute from one account, counted as one total, but each machine sees only its
// own writes, so the tool held each role to a fixed slice of the peak fleet and charged ARCH a job's hour for every job it
// opened, whether written or not. The product's one object counts every real content write of every machine of the product
// instead: a write asks first, and goes only on a grant. The caps are 95 percent of GitHub's two limits (the owner's "Decision:
// A", 27 November 2026), 475 and 76, less PROCESS's own 28 and 5, as PROCESS writes on the same account outside any product's
// store (the owner's decision of 11 December 2026: one pool under ARCH's control); the one place they are set; each window slides.
const WRITE_CAPS = { hour: { cap: 447, windowMs: 3600000 }, minute: { cap: 71, windowMs: 60000 } };
const WRITE_KEEP = Math.max(...Object.values(WRITE_CAPS).map((c) => c.windowMs));
// ARCH may hold back some of the hour's writes for its own (merges, opening jobs): a write of any other role is then refused
// once the hour's grants reach the cap less the reserve, so others wait first as the pool nears its limit. One role may hold a
// reserve (ARCH), and at most half the hour, so the others are never shut out.
const RESERVE_FOR = 'arch';
const RESERVE_MAX = Math.floor(WRITE_CAPS.hour.cap / 2);
const SLUG = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;
const short = (v) => (typeof v === 'string' && v.length <= 100 ? v : null);
// While the uses tables are rebuilt, the next step starts this long after the last (an alarm), besides one per request.
const USES_REBUILD_PAUSE = 50;
// The bytes of event bodies one page of the log (GET /events) carries, one event at least.
const EVENTS_PAGE_BYTES = 8 * 1024 * 1024;
// A write is metered: the SQL rows its statements read (the cursor's rowsRead), by statement. One that reads more than
// WRITE_ROWS_MAX is stopped and rolled back, naming its costliest statements in the log, so a scan repeated a row at a time
// fails that one request in seconds instead of running the object past its 30 s of CPU, which killed every request queued
// behind it (civicsmith, 9 Dec: five pushes each read ~330 M rows; process/research/store-stalls-09dec.md, "The names scan").
// A write reading more than WRITE_ROWS_LOG is logged the same way and goes on.
const USES_DEFER_ROWS = 20000;
const WRITE_ROWS_MAX = 40_000_000;
const WRITE_ROWS_LOG = 2_000_000;
const costliest = (m) => [...m.by].sort((x, y) => y[1].read - x[1].read).slice(0, 5).map(([sql, e]) => ({ sql: sql.replace(/\s+/g, ' ').slice(0, 160), calls: e.n, read: e.read }));
// The fold alone (a refold on a reducer version change, an --asof read) reads no uses row, removed identity, header or block:
// SQLite drops them before the body reaches the fold (the fold reads the rest exactly as it stands; a block read as `had_uses`).
const FOLD_BODY = `CASE kind WHEN 'uses.slice' THEN json_remove(body, '$.rows', '$.gone') WHEN 'uses.set' THEN json_remove(body, '$.head')
  WHEN 'uses.projected' THEN (CASE WHEN json_type(body, '$.uses') = 'object' THEN json_set(json_remove(body, '$.uses'), '$.had_uses', json('true')) ELSE body END)
  WHEN 'iface.record' THEN json_remove(body, '$.record')
  WHEN 'notice.reasons' THEN json_remove(body, '$.text')
  ELSE body END`;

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
    const body = req.method === 'GET' ? undefined : await boundedText(req);
    if (body === null) return json({ error: OVER }, 413);
    const stub = env.P4STATE_PRODUCT.get(env.P4STATE_PRODUCT.idFromName(m[1]));
    return stub.fetch(new Request(`https://object${m[2]}${url.search}`, { method: req.method, headers: h, body }));
  },
};

// A job's opening sent again under its key in today's body ({pr, module}) where the log holds it in an older tool's wider one
// ({pr, module, kind, session, started_by}: before 4 Dec 2026) is the same opening, held already: a duplicate, not a conflict
// (civicsmith capture, pull request 1964: `open` on the job's restart was refused 409 and printed no job block).
function sameOpening(had, kind, body) {
  if (kind !== 'job.opened' || had.kind !== 'job.opened') return false;
  let was;
  try { was = JSON.parse(had.body); } catch { return false; }
  return was && was.pr === body.pr && was.module === body.module && Object.keys(body).every((k) => JSON.stringify(was[k]) === JSON.stringify(body[k]));
}

export class P4StateProduct extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    ctx.blockConcurrencyWhile(async () => { this.load(); await this.pace(); });
  }

  load() {
    this.sql.exec(`CREATE TABLE IF NOT EXISTS events (seq INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT NOT NULL UNIQUE,
      at TEXT NOT NULL, received TEXT NOT NULL, kind TEXT NOT NULL, actor TEXT, body TEXT NOT NULL, hash TEXT NOT NULL)`);
    // The one-row snapshot of the whole folded state, read only to move an older object's state into its rows (staterows.mjs).
    this.sql.exec('CREATE TABLE IF NOT EXISTS snapshot (id INTEGER PRIMARY KEY CHECK (id = 1), v INTEGER, seq INTEGER, state TEXT)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS records (key TEXT PRIMARY KEY, data TEXT, seq INTEGER, at TEXT)');
    // The push grants of the last minute, kept on disk (not in memory) so a restart of the object cannot forget them and
    // grant a seventh push in the same minute. Apart from the event log: a lease is pacing, not a fact of development.
    this.sql.exec('CREATE TABLE IF NOT EXISTS push_leases (id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT NOT NULL, at INTEGER NOT NULL, role TEXT, session TEXT)');
    this.sql.exec('CREATE INDEX IF NOT EXISTS push_leases_slug_at ON push_leases (slug, at)');
    // The write grants of the last hour, on disk for the same reason: a restart cannot forget them and grant past GitHub's hour;
    // each with the role and session that asked, where given, for the pool's view. And ARCH's reserve of the hour, one row.
    this.sql.exec('CREATE TABLE IF NOT EXISTS write_leases (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, role TEXT, session TEXT)');
    this.sql.exec('CREATE INDEX IF NOT EXISTS write_leases_at ON write_leases (at)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS write_reserve (role TEXT PRIMARY KEY, count INTEGER NOT NULL, at INTEGER NOT NULL, session TEXT)');
    // The uses index's rows (Decision C, v15): derived from the uses.slice/uses.set events like the fold, with their own form
    // version (the owner's correction (2), 6 Dec 2026): a reducer version change refolds the fold alone and leaves them as
    // they stand; they are rebuilt only when their form changes (or on /admin/rebuild), and then in bounded steps across
    // requests and alarms (usesRebuildStep), never in one start-up, readers told to read the files meanwhile.
    this.meter = null;
    this.q = (text, ...params) => {
      const c = this.sql.exec(text, ...params);
      const rows = c.toArray();
      const m = this.meter;
      if (m) {
        const read = c.rowsRead ?? 0;
        m.read += read;
        const e = m.by.get(text) || { n: 0, read: 0 };
        e.n += 1; e.read += read;
        m.by.set(text, e);
        if (m.read > WRITE_ROWS_MAX) {
          console.log(JSON.stringify({ stopped: m.what, rowsRead: m.read, costliest: costliest(m) }));
          throw new Error(`stopped after reading ${m.read} rows (at most ${WRITE_ROWS_MAX} for one write); the store's log names the statement`);
        }
      }
      return rows;
    };
    usesTableInit(this.q);
    // The folded state is kept as many small rows, each written only when an event changes it (staterows.mjs). An object
    // that still holds the one-row snapshot of the whole state moves it into rows on this start, once.
    this.rows = new StateRows(this.q);
    const kept = this.rows.meta();
    const legacy = kept ? null : this.sql.exec('SELECT v, seq, state FROM snapshot WHERE id = 1').toArray()[0];
    const snap = kept ? { v: kept.form === STATE_FORM ? kept.v : null, seq: kept.seq } : legacy ? { v: legacy.v, seq: legacy.seq } : null;
    const top = this.sql.exec('SELECT COALESCE(MAX(seq), 0) AS m FROM events').one().m;
    let meta = usesMeta(this.q);
    if (!meta) {
      // no form written: the v15 object's tables (form 1), kept with each event in the step that wrote the snapshot, stand
      // where it does; a fresh object's are empty; anything else is rebuilt
      meta = top === 0 ? { form: USES_FORM_VERSION, seq: 0 } : snap?.v === 15 ? { form: 1, seq: snap.seq } : { form: 0, seq: 0 };
      usesMetaSet(this.q, { ...meta, rebuilding: false });
      meta = usesMeta(this.q);
    }
    this.rebuilding = !!meta.rebuilding;
    const read = snap && snap.v === REDUCER_VERSION ? (kept ? this.rows.read() : JSON.parse(legacy.state)) : null;
    if (read) {
      this.state = read;
      const together = !this.rebuilding && meta.form === USES_FORM_VERSION && meta.seq === snap.seq;
      if (snap.seq < top) this.foldFrom(snap.seq, together);
      this.loaded = { how: snap.seq < top ? 'snapshot+tail' : 'snapshot'};
      if (!kept) { this.rows.writeAll(this.state, { v: REDUCER_VERSION, seq: this.state.seq }); this.loaded.state = 'moved from the one-row snapshot into rows'; }
    } else {
      const t0 = Date.now();
      this.state = initial();
      this.foldFrom(0, false);
      this.rows.writeAll(this.state, { v: REDUCER_VERSION, seq: this.state.seq });
      this.loaded = { how: snap ? `refold (reducer ${snap.v ?? `state form ${kept?.form}`} -> ${REDUCER_VERSION})` : 'refold', ms: Date.now() - t0 };
    }
    this.sql.exec('DELETE FROM snapshot');
    meta = usesMeta(this.q);
    if (!meta.rebuilding && (meta.form !== USES_FORM_VERSION || meta.seq !== top)) {
      usesRebuildStart(this.q, top);
      this.rebuilding = true;
      this.loaded.uses = `rebuild (form ${meta.form} at ${meta.seq} -> form ${USES_FORM_VERSION} at ${top})`;
    }
    // The takes-in rows a set held from before the owner's decision of 9 Dec are dropped in bounded steps by the alarm.
    this.dropping = !this.rebuilding && usesHasDropped(this.q);
    this.saveSnapshot();
  }

  // The events after `seq` into the fold, and into the uses tables too where `tables` (the tables stand where the fold does);
  // else the fold alone, reading no uses row (FOLD_BODY).
  foldFrom(seq, tables = true) {
    // The key goes in with the event: the fold reads a block's own time from it (reducer v18 keyTime).
    for (const r of this.sql.exec(`SELECT seq, key, at, kind, actor, ${tables ? 'body' : `${FOLD_BODY} AS body`} FROM events WHERE seq > ? ORDER BY seq`, seq)) {
      const ev = { seq: r.seq, key: r.key, at: r.at, kind: r.kind, actor: r.actor, body: JSON.parse(r.body) };
      const touched = tables ? usesTouched(this.state, ev) : null;
      apply(this.state, ev);
      if (tables) { usesTableApply(this.q, this.state, ev, null, touched); usesMetaAt(this.q, ev.seq); }
    }
  }

  // One event the object has inserted, into the fold and (unless they are rebuilding) the uses tables; a uses event is then
  // followed up (usestable.mjs usesFollow) for each module it touches (reducer.mjs usesTouched: a set's module, or every
  // module of a merged or closed branch, or of a merge whose notify is done): a ready change set that matches its header
  // made current (or a branch's) by the object's own `uses.current`, and the sets the module keeps no longer retired to stubs
  // (the owner's corrections (1) and (3)).
  take(ev, plan = null) {
    const touched = usesTouched(this.state, ev);
    const before = Object.fromEntries(touched.map((m) => [m, keptUsesSets(this.state, m)]));
    // an interface record the index then keeps no longer has its body retired to a stub (iface.mjs)
    const records = ev.kind === 'iface.record' ? ifaceSeqs(this.state, ev.body.module) : null;
    // the sets of a notice's reasons this event makes needless have their bodies retired to stubs (noticereasons.mjs)
    const reasons = reasonsTouched(this.state, ev);
    apply(this.state, ev);
    if (records) ifaceRetire(this.q, this.state, ev.body.module, records);
    if (reasons) reasonsFollow(this.q, this.state, reasons);
    if (!this.rebuilding) { usesTableApply(this.q, this.state, ev, plan, touched); usesMetaAt(this.q, ev.seq); }
    if (ev.kind === 'uses.current') return;
    for (const m of touched) {
      // A large change set made ready is formed by the alarm right after this request, not inside it: its writer is answered at
      // once (civicsmith, 9 Dec: filings' 83 k-row set took 2.5-7 s to form, and a tool that waits 3 s gave up on a push the
      // store had recorded). Readers read the module's previous set meanwhile, a few seconds; every event of the module
      // until then is deferred with it, so the follow-up runs once, in order, as the rebuild's end runs it.
      if (!this.rebuilding && this.bigReady(m)) { this.deferred = true; continue; }
      usesFollow(this.q, this.state, m, before[m], { rebuilding: this.rebuilding, append: (e, p) => this.own(e, p) });
    }
  }

  // Whether the module has a change set, every part arrived, of at least USES_DEFER_ROWS rows (the binding, else 20,000).
  bigReady(m) {
    const most = Number(this.env?.USES_DEFER_ROWS ?? USES_DEFER_ROWS);
    return Object.values(this.state.uses_pending || {}).some((p) => p.module === m && p.base && p.ready && (p.rows ?? 0) >= most);
  }

  // The deferred follow-ups: each module with a ready change set, formed and its old sets retired, as at a rebuild's end.
  followDeferred() {
    if (this.rebuilding) return;
    this.ctx.storage.transactionSync(() => {
      for (const m of new Set(Object.values(this.state.uses_pending || {}).filter((p) => p.ready).map((p) => p.module))) {
        usesFollow(this.q, this.state, m, keptUsesSets(this.state, m), { append: (e, p) => this.own(e, p) });
      }
      this.saveSnapshot();
    });
  }

  // An event the object writes itself (a checked set's `uses.current`): stamped, stored and taken like any other; its key is
  // one no writer may send (append refuses the kind).
  own(e, plan) {
    if (this.sql.exec('SELECT 1 AS x FROM events WHERE key = ?', e.key).toArray().length) return;
    const at = this.stamp();
    const seq = this.sql.exec('INSERT INTO events (key, at, received, kind, actor, body, hash) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING seq', e.key, at, at, e.kind, e.actor, JSON.stringify(e.body), e.hash).one().seq;
    this.take({ seq, key: e.key, at, kind: e.kind, actor: e.actor, body: e.body }, plan);
  }

  // One bounded step of the uses tables' rebuild, alone in its transaction. Once done, each module's ready change set is
  // checked (none was while the tables were rebuilt).
  rebuildStep(budget = USES_REBUILD_BUDGET) {
    if (!this.rebuilding) return null;
    return this.ctx.storage.transactionSync(() => {
      const r = usesRebuildStep(this.q, budget);
      if (r.done) {
        this.rebuilding = false;
        this.dropping = usesHasDropped(this.q);
        for (const m of new Set(Object.values(this.state.uses_pending || {}).filter((p) => p.ready).map((p) => p.module))) {
          usesFollow(this.q, this.state, m, keptUsesSets(this.state, m), { append: (e, p) => this.own(e, p) });
        }
        this.saveSnapshot();
      }
      return r;
    });
  }

  // While the tables are rebuilt, an alarm takes the next step after a pause, so the rebuild goes on without requests too.
  async pace() { if (this.rebuilding || this.dropping || this.unnamed) await this.ctx.storage.setAlarm(Date.now() + USES_REBUILD_PAUSE); }

  // One step of dropping the takes-in rows, alone in its transaction (usestable.mjs usesDropStep).
  dropStep() {
    if (this.rebuilding || !this.dropping) return null;
    const r = this.ctx.storage.transactionSync(() => usesDropStep(this.q));
    if (r.done) { this.dropping = false; console.log(JSON.stringify({ dropped: 'takes-in', done: true })); }
    return r;
  }

  // One step of dropping the rows of places that name no module, alone in its transaction (usestable.mjs usesUnnamedStep):
  // started by ARCH's `uses drop-unnamed` (POST /uses/drop-unnamed), never by a load, and carried on by the alarm until done.
  unnamedStep() {
    if (this.rebuilding || !this.unnamed) return null;
    const r = this.ctx.storage.transactionSync(() => usesUnnamedStep(this.q, this.state));
    if (r.done) this.unnamed = false;
    this.unnamedDone = { sets: (this.unnamedDone?.sets ?? 0) + r.sets, rows: (this.unnamedDone?.rows ?? 0) + r.rows, waiting: r.waiting, done: r.done };
    return r;
  }

  async alarm() {
    this.rebuildStep();
    try { this.followDeferred(); } catch (e) { this.load(); console.log(JSON.stringify({ deferred: 'not formed', error: e.message })); }
    this.dropStep();
    this.unnamedStep();
    await this.pace();
  }

  foldUntil(t) {
    const st = initial();
    for (const r of this.sql.exec(`SELECT seq, key, at, kind, actor, ${FOLD_BODY} AS body FROM events WHERE at <= ? ORDER BY seq`, t)) apply(st, { seq: r.seq, key: r.key, at: r.at, kind: r.kind, actor: r.actor, body: JSON.parse(r.body) });
    return st;
  }

  // What the events since the last save changed, written as rows (staterows.mjs), with the state's version and sequence.
  saveSnapshot() { return this.rows.flush({ v: REDUCER_VERSION, seq: this.state.seq }); }

  // The object's own time. Inside a Worker the clock does not move while code runs (it moves only across I/O), so two
  // events in one turn can carry the same time: the order is the sequence number, the time only a stamp.
  stamp() { return new Date().toISOString(); }

  // A record's version: the seq and time of its last write and that event's actor (0 and nulls where it was never written).
  recordVersion(key) {
    const r = this.sql.exec('SELECT r.seq, r.at, e.actor FROM records r LEFT JOIN events e ON e.seq = r.seq WHERE r.key = ?', key).toArray()[0];
    return { seq: r?.seq ?? 0, at: r?.at ?? null, by: r?.actor ?? null };
  }

  async append(role, input) {
    const { key, kind, body = {}, actor = null } = input || {};
    if (typeof key !== 'string' || key.length < 8 || key.length > 200) return json({ error: 'an idempotency key of 8 to 200 characters is needed' }, 400);
    try { validate(kind, body); } catch (e) { return json({ error: e.message }, 400); }
    if (kind === 'uses.current') return json({ error: 'uses.current is written by the object itself, once it has checked the set' }, 403);
    if (input.at && role !== 'import') return json({ error: 'only an import key may give an event its time; the object stamps it' }, 403);
    const kept = kind === 'notice.arrived' ? shortNotice(body) : body;
    const text = JSON.stringify(kept);
    if (text.length > maxBody(kind)) return json({ error: `the body is ${text.length} bytes; at most ${maxBody(kind)}` }, 413);
    const hash = await sha256(JSON.stringify([kind, text, actor]));
    // A notice.arrived recorded before its names were kept short holds the hash of the text as sent: a re-send of the same
    // event is a duplicate under either form (civicsmith notify 2222's re-run, 11 Dec).
    const sentHash = kept === body ? hash : await sha256(JSON.stringify([kind, JSON.stringify(body), actor]));
    // From here to the end nothing awaits: the check, the insert, the fold and the snapshot are one synchronous step,
    // which the object runs alone, so concurrent writers cannot interleave inside it.
    const had = this.sql.exec('SELECT seq, at, hash, kind, body FROM events WHERE key = ?', key).toArray()[0];
    if (had && had.hash !== hash && sameOpening(had, kind, body)) return json({ seq: had.seq, at: had.at, duplicate: true });
    if (had) return had.hash === hash || had.hash === sentHash ? json({ seq: had.seq, at: had.at, duplicate: true }) : json({ error: `key ${key} was used for a different event (seq ${had.seq})` }, 409);
    // A record write may name the version of the record it was made from (`base`: the seq of the record's last write, 0 for a
    // record never written). Where the record has moved on since, the write is refused and nothing is written: the writer read
    // an older copy, and writing it whole would drop what was written between (civicsmith, 10 Dec: 54 notice entries lost to a
    // hand write made from a copy read before them). A write with no base is taken as before. Checked here, in the one
    // synchronous step, after the duplicate answer above: a write already taken, sent again, is still that write.
    if (kind === 'record.put' && input.base != null) {
      if (!Number.isInteger(input.base) || input.base < 0) return json({ error: 'a record write\'s base is the seq of the record as it was read (0 where it was not written)' }, 400);
      const cur = this.recordVersion(body.key);
      if (cur.seq !== input.base) return json({ error: `the ${body.key} record changed since it was read (seq ${input.base}): it is at seq ${cur.seq}${cur.at ? `, written at ${cur.at}${cur.by ? ` by ${cur.by}` : ''}` : ''}; nothing is written`, conflict: true, record: body.key, base: input.base, seq: cur.seq, at: cur.at, by: cur.by }, 409);
    }
    const received = this.stamp();
    const at = input.at || received;
    // The views fold in sequence order; an imported event older than the newest would put the log out of time order.
    if (input.at && this.state.last_at && at < this.state.last_at) return json({ error: `an event at ${at} is older than the newest (${this.state.last_at}); import in time order` }, 409);
    try {
      this.meter = { what: `${kind} ${key}`, read: 0, by: new Map() };
      this.deferred = false;
      const answer = this.ctx.storage.transactionSync(() => {
        const seq = this.sql.exec('INSERT INTO events (key, at, received, kind, actor, body, hash) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING seq', key, at, received, kind, actor, text, hash).one().seq;
        this.take({ seq, key, at, kind, actor, body: kept });
        if (kind === 'record.put') this.sql.exec('INSERT INTO records (key, data, seq, at) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET data = excluded.data, seq = excluded.seq, at = excluded.at', body.key, JSON.stringify(body.data ?? null), seq, at);
        this.saveSnapshot();
        return json({ seq, at, duplicate: false }, 201);
      });
      if (this.deferred) await this.ctx.storage.setAlarm(Date.now());
      return answer;
    } catch (e) {
      this.meter = null;
      this.load(); // the transaction rolled back; the in-memory state may be half-applied, so read it again
      return json({ error: `not recorded: ${e.message}` }, 500);
    } finally {
      const m = this.meter;
      this.meter = null;
      if (m && m.read > WRITE_ROWS_LOG) console.log(JSON.stringify({ write: m.what, rowsRead: m.read, costliest: costliest(m) }));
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

  // One content write to GitHub by any machine of the product: granted (and recorded at the object's now, with the role and
  // session that asked) where the product's grants in each window of WRITE_CAPS (the last hour, the last minute) are fewer
  // than its cap, the hour's cap less ARCH's reserve for any other role; else refused with the time the last full window has
  // room again. As for a push lease, nothing here awaits, so the count and the grant are one step no other request can enter;
  // only an import key may give `now`, and grants older than the longest window are pruned by the real clock.
  writeLease(role, input) {
    const { kind = 'write', role: who = null, session = null, now: given } = input || {};
    if (kind !== 'write') return json({ error: "a write lease is for kind 'write'" }, 400);
    if (given !== undefined && role !== 'import') return json({ error: 'only an import key may give a lease its time; the object stamps it' }, 403);
    if (given !== undefined && !Number.isFinite(given)) return json({ error: 'now is a time in ms' }, 400);
    const real = Date.now();
    const now = given ?? real;
    this.sql.exec('DELETE FROM write_leases WHERE at <= ?', Math.min(now, real) - WRITE_KEEP);
    const recent = this.sql.exec('SELECT at FROM write_leases WHERE at > ? AND at <= ? ORDER BY at', now - WRITE_KEEP, now).toArray().map((r) => r.at);
    const reserve = who === RESERVE_FOR ? 0 : this.writeReserve().count;
    const counts = Object.entries(WRITE_CAPS).map(([name, { cap, windowMs }]) => {
      const mine = name === 'hour' ? cap - reserve : cap;
      const inWindow = recent.filter((t) => t > now - windowMs);
      // a full window has room again when enough of its oldest grants age out to leave mine - 1
      return { name, cap: mine, n: inWindow.length, retryAt: inWindow.length >= mine ? inWindow[inWindow.length - mine] + windowMs : 0 };
    });
    const said = (extra) => Object.fromEntries(counts.map((c) => [c.name, { granted: c.n + extra, cap: c.cap }]));
    const retryAt = Math.max(...counts.map((c) => c.retryAt));
    if (retryAt > 0) return json({ go: false, retryAt, waitMs: retryAt - now, ...said(0), ...(reserve ? { reserve: { for: RESERVE_FOR, count: reserve } } : {}) });
    this.sql.exec('INSERT INTO write_leases (at, role, session) VALUES (?, ?, ?)', now, short(who), short(session));
    return json({ go: true, at: now, ...said(1) });
  }

  /** ARCH's reserve of the hour: { for, count, at, session }, count 0 where none is set. */
  writeReserve() {
    const r = this.sql.exec('SELECT count, at, session FROM write_reserve WHERE role = ?', RESERVE_FOR).toArray()[0];
    return { for: RESERVE_FOR, count: r?.count ?? 0, at: r?.at ?? null, session: r?.session ?? null };
  }

  // Sets ARCH's reserve of the hour ({ for: 'arch', count, session? }): a whole number from 0 to RESERVE_MAX. Pacing, not a fact
  // of development, so kept beside the leases, not in the event log. Only ARCH sets it (the tool sends its role as `role`).
  setWriteReserve(input) {
    const { for: f, count, role: who = null, session = null } = input || {};
    if (f !== RESERVE_FOR) return json({ error: `a reserve is held for ${RESERVE_FOR} only` }, 400);
    if (who !== RESERVE_FOR) return json({ error: `only ${RESERVE_FOR} sets its reserve` }, 403);
    if (!Number.isInteger(count) || count < 0 || count > RESERVE_MAX) return json({ error: `the reserve is a whole number from 0 to ${RESERVE_MAX}` }, 400);
    this.sql.exec('INSERT INTO write_reserve (role, count, at, session) VALUES (?, ?, ?, ?) ON CONFLICT(role) DO UPDATE SET count = excluded.count, at = excluded.at, session = excluded.session', RESERVE_FOR, count, Date.now(), short(session));
    return json({ reserve: this.writeReserve() });
  }

  // The pool as it stands at `now` (ms; the object's clock where none is given): each window's cap, used and left, what of the
  // hour is left to roles other than ARCH (its reserve held back), and the hour's grants by role and by session. A read.
  writePool(given) {
    const now = Number.isFinite(given) ? given : Date.now();
    const rows = this.sql.exec('SELECT at, role, session FROM write_leases WHERE at > ? AND at <= ?', now - WRITE_KEEP, now).toArray();
    const reserve = this.writeReserve();
    const out = { limits: WRITE_CAPS, at: now, reserve };
    for (const [name, { cap, windowMs }] of Object.entries(WRITE_CAPS)) {
      const used = rows.filter((r) => r.at > now - windowMs).length;
      out[name] = { cap, used, left: Math.max(0, cap - used), ...(name === 'hour' ? { left_to_others: Math.max(0, cap - reserve.count - used) } : {}) };
    }
    const hour = rows.filter((r) => r.at > now - WRITE_CAPS.hour.windowMs);
    const tally = (k) => { const m = {}; for (const r of hour) { const v = r[k] ?? '(none)'; m[v] = (m[v] || 0) + 1; } return m; };
    out.by_role = tally('role');
    out.by_session = tally('session');
    return out;
  }

  // Retires the superseded whole-block uses projections of named modules (usestable.mjs retirePlan): each block's body becomes a
  // tombstone, its key and stored hash kept (a replay still collapses), the fold's state unchanged, so the snapshot stands. A
  // writer or import key (a reader key is refused before this); idempotent. Refused (409) where no named module has a complete
  // set of rows; otherwise the answer names those refused, how many blocks were retired and the bytes freed. An `--asof` read
  // of a time before the retirement folds the tombstones as the blocks (the same state); it loses only their bodies, which
  // nothing reads any more. Each named module's uses sets the log holds whole and keeps no longer (an older log's superseded
  // sets; since v16 the object retires them itself as they go) are retired to stubs too (`sets`).
  retireUses(input) {
    const modules = [...new Set((Array.isArray(input?.modules) ? input.modules : []).filter((m) => typeof m === 'string' && /^[a-z0-9-]{1,100}$/.test(m)))];
    if (!modules.length || modules.length > 500) return json({ error: 'name 1 to 500 modules' }, 400);
    const plan = retirePlan(this.state, retireCandidates(this.q, modules), modules);
    if (plan.refused.length === modules.length) return json({ error: `no complete set of uses rows is held for ${plan.refused.join(', ')}; nothing retired`, ...plan, updates: undefined }, 409);
    const sets = { retired: 0, bytes: 0 };
    this.ctx.storage.transactionSync(() => {
      for (const u of plan.updates) this.sql.exec('UPDATE events SET body = ? WHERE seq = ?', u.body, u.seq);
      for (const m of modules) { const r = usesRetireAll(this.q, this.state, m); sets.retired += r.retired; sets.bytes += r.bytes; }
    });
    const { updates, ...answer } = plan;
    return json({ ...answer, sets });
  }

  // A page of the log (GET /events): the events after `after`, at most `limit`, and about EVENTS_PAGE_BYTES of their bodies
  // (one event at least): a page of 1,000 large events, built as one answer, ran the object out of memory (process/research/
  // store-stalls-09dec.md). A page cut short by its bytes is shorter than asked; the reader reads on until a page is empty
  // (tool/lib/stateservice.mjs serviceEvents). The rows are read from the cursor one at a time, never the whole page first.
  // Every page is cut (a reader's `bytes=on` is still taken, and changes nothing): a page of 5,000 events uncut came to ~1.28
  // GB, past the longest string V8 makes ("Invalid string length"). Each stored body is JSON the object wrote itself, so it
  // goes into the answer as it is stored, not parsed and written again: the answer is the same JSON, one copy of it.
  eventsPage(after, limit) {
    const out = [];
    let bytes = 0;
    for (const r of this.sql.exec('SELECT seq, key, at, received, kind, actor, body FROM events WHERE seq > ? ORDER BY seq LIMIT ?', after, limit)) {
      if (out.length && bytes >= EVENTS_PAGE_BYTES) break;
      // the event's own fields, then its body spliced in last (where the parsed body stood)
      const head = JSON.stringify({ seq: r.seq, key: r.key, at: r.at, received: r.received, kind: r.kind, actor: r.actor, body: 0 });
      out.push(`${head.slice(0, -2)}${r.body}}`);
      bytes += r.body.length;
    }
    return new Response(`[${out.join(',')}]`, { headers: { 'content-type': 'application/json' } });
  }

  async fetch(req) {
    const url = new URL(req.url);
    const role = req.headers.get('x-p4-role');
    const q = Object.fromEntries(url.searchParams);
    const now = q.now || this.stamp();
    const y = ['on', '1', 'true'].includes(q.y);
    // ?asof=<time>: the views as they stood then, from the log's events up to that time (folded afresh, not stored)
    const s = q.asof ? this.foldUntil(q.asof) : this.state;
    // while the uses tables are rebuilt, each request takes one bounded step of it; the uses routes answer that they are
    // rebuilding, and their readers read the uses files (fail-safe)
    if (this.rebuilding) this.rebuildStep();
    // A GET only renders a view: its reads of the state need no writing (staterows.mjs); no GET below awaits, so the switch is
    // back on before any other request runs.
    const view = req.method === 'GET';
    if (view) this.rows.recording = false;
    const rebuilding = () => { const m = usesMeta(this.q); const e = new Error(`the uses index is rebuilding (at event ${m.seq} of ${m.of}); read the uses files`); e.status = 503; throw e; };
    // A POST's input, its text read only where it fits MAX_REQUEST (a request reaching the object by another way than the front
    // Worker is held to the same bound), else refused (413) unread.
    const input = async () => {
      const t = await boundedText(req);
      if (t === null) { const e = new Error(OVER); e.status = 413; throw e; }
      return JSON.parse(t);
    };
    // A shared-state record's content: records are stored as { data, words } by tool/lib/stateservice.mjs writeRecord, so the
    // content is .data (a bare value is taken as is). Null where the record is not written.
    const rec = (key) => { const r = this.sql.exec('SELECT data FROM records WHERE key = ?', key).toArray()[0]; if (!r) return null; const v = JSON.parse(r.data); return v?.data ?? v; };
    try {
      switch (`${req.method} ${url.pathname}`) {
        case 'POST /events': return this.append(role, await input());
        case 'POST /push-lease': return this.pushLease(role, await input());
        case 'POST /write-lease': return this.writeLease(role, await input());
        case 'POST /write-pool/reserve': return this.setWriteReserve(await input());
        case 'GET /write-pool': return json(this.writePool(q.at !== undefined ? Number(q.at) : undefined));
        case 'POST /uses/retire': return this.retireUses(await input());
        // ARCH's `uses drop-unnamed`: starts (or goes on with) the drop of the rows of places that name no module, a step now
        // and the rest by the alarm; answers what this object has dropped since it loaded, and whether it is done
        case 'POST /uses/drop-unnamed': {
          if (this.rebuilding) rebuilding();
          if (!this.unnamed && this.unnamedDone?.done) this.unnamedDone = null;
          this.unnamed = true;
          this.unnamedStep();
          await this.pace();
          return json({ dropping: this.unnamed, ...this.unnamedDone });
        }
        case 'GET /events': return this.eventsPage(Number(q.after || 0), Math.min(Number(q.limit || 500), 5000));
        case 'GET /brief': return json(brief(s, { role: q.role || 'arch', session: q.session || null, now, y, max: Number(q.max || 8000) }));
        case 'GET /next': return json(next(s, { now }));
        case 'GET /owed': return json(owed(s, { session: q.session, now, y }));
        // The owner's stop is folded from the stop record into the state (v11), so this route, the dashboard and every other view
        // (brief, next, owed, merge-queue, build-plan), an --asof read included, read the one halt — no per-route bypass (PR 5).
        case 'GET /anomalies': return json(anomalies(s, { now, y, grace: Number(q.grace ?? 10) }));
        case 'GET /merge-queue': return json(mergeQueue(s, { now, y }));
        case 'GET /build-states': return json(buildStates(s, { openJob: ['on', '1', 'true'].includes(q.open_job) })); // v9: the per-module machine's truth, which every view reads (PR 6)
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
        // every module's current set; a module's own rows (?modules=a,b[&after=n][&cap=bytes]) or its uses file put together again (&whole=on; a set too large for one answer is named in `paged`, read in pages),
        // or only its rows' places and identities (&ids=on); its set on a branch (&branch=b) or a merge's before or after set
        // (&pr=n&side=before|after) in place of its current one. Each answer is bounded, `next` (or `deferred`) naming where to
        // read on. The index says, in `caps`, what the store takes (branch sets), also while its tables are rebuilt; and, in
        // `migrated`, whether the uses data is held here alone (store mode: the fold says it, so it is said while rebuilding too,
        // and the tool stops rather than read files that are not the data).
        case 'GET /uses': {
          if (!this.rebuilding) return json(usesIndex(this.state));
          const m = usesMeta(this.q);
          return json({ seq: this.state.seq, modules: {}, pending: {}, migrated: this.state.uses_migrated ?? null, caps: { ...USES_CAPS }, rebuilding: { at: m.seq, of: m.of, steps: m.steps } });
        }
        // An interface record (iface.mjs): a module's, made from one content (digest) by one means version and reader, or none.
        case 'GET /iface': return json(ifaceQuery(this.q, this.state, { module: q.module, digest: q.digest, means_version: q.means_version, reader: q.reader }));
        // A notice's full reasons for one told module (noticereasons.mjs): the standing set's pieces, a bounded page at a time.
        // With all=on, every entry of the index across merges, a page at a time (for the one-off pass over orphan sets).
        case 'GET /notice/reasons': return json(reasonsQuery(this.q, this.state, { pr: q.pr, provider: q.provider, module: q.module, after: q.after, cap: q.cap, head: q.head, all: q.all, limit: q.limit }));
        // One job's notices as the store counts them (noticereasons.mjs jobNoticesQuery; the tool's jobView).
        case 'GET /job-notices': return json(jobNoticesQuery(this.state, { pr: q.pr }));
        case 'GET /uses/rows': if (this.rebuilding) rebuilding(); return json(usesRowsQuery(this.q, this.state, { names: q.names, items: q.items, under: q.under, kinds: q.kinds, hands: q.hands, after: q.after, limit: q.limit, cap: q.cap }));
        case 'GET /uses/module': {
          if (this.rebuilding) rebuilding();
          const on = (x) => ['on', '1', 'true'].includes(x);
          // a set over the bound (USES_PAGE_BYTES) is never put together whole here, whoever asks: it is named in `deferred` and
          // `paged`, to be read in pages (the tool reads every set so, usesread.mjs storeUses, and says `paged=on`, still taken).
          // Answering a tool from before paged reads with whole sets of any size ran the object out of memory on a 45 MB set; such
          // a tool now stops on the set it is not given, with its reason, never takes it for none. (The binding USES_WHOLE_BYTES
          // may lower the bound, for tests; nothing raises it.)
          const most = Math.min(Number(this.env?.USES_WHOLE_BYTES) || USES_PAGE_BYTES, USES_PAGE_BYTES);
          return json(usesModuleQuery(this.q, this.state, { modules: q.modules, after: q.after, limit: q.limit, cap: q.cap, whole: on(q.whole), ids: on(q.ids), branch: q.branch || null, pr: q.pr || null, side: q.side || null, most }));
        }
        case 'GET /statuses': {
          // the slot number lives in the standing-notes record, as for the dashboard below; and the standing roles come from
          // the roles record, as the dashboard's do (the owner's decision, panel-age.md): inferred from session facts they named
          // old holders with false conflicts (civicsmith, 7 Dec: coordinator #39, ARCH #61, ROOT #24 after their successors).
          const out = statuses(s, { now, notes: rec('standing-notes') });
          const roles = rec('roles');
          if (roles) out.roles = rolesFromRecord(s, roles);
          return json(out);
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
          // ?versions=on: each record with its version (seq, at, by), for a writer that sends it back as its write's base
          if (['on', '1', 'true'].includes(q.versions)) return json({ versions: 1, records: Object.fromEntries(this.sql.exec('SELECT r.key, r.data, r.seq, r.at, e.actor FROM records r LEFT JOIN events e ON e.seq = r.seq').toArray().map((r) => [r.key, { data: JSON.parse(r.data), seq: r.seq, at: r.at, by: r.actor ?? null }])) });
          return json(Object.fromEntries(this.sql.exec('SELECT key, data FROM records').toArray().map((r) => [r.key, JSON.parse(r.data)])));
        }
        case 'GET /state': return json(s);
        case 'GET /stats': {
          // the log's bytes only where asked (`bytes=on`): totalling them reads every event's body, ~900 MB on civicsmith, and held
          // the object 7-9 s (9 Dec); db_bytes, the database's size, answers the size at once
          const st = ['on', '1', 'true'].includes(q.bytes)
            ? this.sql.exec('SELECT COUNT(*) AS n, COALESCE(SUM(LENGTH(body)), 0) AS bytes FROM events').one()
            : { n: this.sql.exec('SELECT COALESCE(MAX(seq), 0) AS n FROM events').one().n, bytes: null };
          const m = usesMeta(this.q);
          // `state`: the folded state's rows, what is kept and what was written since the object loaded (the built-in metrics)
          return json({ events: st.n, event_bytes: st.bytes, snapshot_bytes: JSON.stringify(s).length, reducer: REDUCER_VERSION, loaded: this.loaded, db_bytes: this.ctx.storage.sql.databaseSize,
            state: this.rows.stats(),
            uses: { form: m.form, at: m.seq, rebuilding: !!m.rebuilding, of: m.of, steps: m.steps } });
        }
        case 'POST /admin/rebuild': {
          if (role !== 'import') return json({ error: 'an import key rebuilds' }, 403);
          // the fold afresh, at once; the uses tables in bounded steps from here (each request and alarm takes one)
          this.ctx.storage.transactionSync(() => {
            this.rows.clear();
            usesRebuildStart(this.q, this.sql.exec('SELECT COALESCE(MAX(seq), 0) AS m FROM events').one().m);
            this.load();
          });
          await this.pace();
          return json({ rebuilt: true, seq: this.state.seq, loaded: this.loaded, uses: { rebuilding: this.rebuilding } });
        }
        default: return json({ error: `no ${req.method} ${url.pathname}` }, 404);
      }
    } catch (e) {
      return json({ error: e.message }, e.status || 500);
    } finally {
      if (view) this.rows.recording = true;
    }
  }
}
