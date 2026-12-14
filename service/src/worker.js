// The state service: a Worker that checks a bearer key and hands each request to the product's own Durable Object
// (SQLite-backed). The object is a database: its tables are the record (the folded state's rows, the uses rows, the shared
// records and the interface records), each message changes the rows it names and nothing keeps the
// messages (process/decisions/store-use.md). The uses are plain rows updated by key (useskeys.mjs); an object an older
// Worker wrote keeps them as sets (usestable.mjs), answered as before, until ARCH's step moves them (`p4 uses rows`). It
// stamps each message with its own clock and answers the derived views from the state. Local prototype only: run with
// Miniflare or `wrangler dev --local`.
import { DurableObject } from 'cloudflare:workers';
import { REDUCER_VERSION, initial, apply, release, repeated, validate, usesTouched } from './reducer.mjs';
import { mergeQueue, anomalies, next, owed, brief, ledger, statuses, dashboard, buildStates, buildPlan, depends, happened, rolesFromRecord, usesIndex, USES_CAPS } from './views.mjs';
import { USES_FORM_VERSION, USES_REBUILD_BUDGET, USES_REPLAY_KINDS, usesDropStep, usesHasDropped, usesUnnamedStep, usesKeepLive, usesTableApply, usesTableInit, usesModuleQuery, usesRowsQuery, usesFollow, USES_PAGE_BYTES,
  usesMeta, usesMetaSet, usesRebuildStep } from './usestable.mjs';
import { useTablesInit, usesClose, usesHeld, usesMerge, usesModuleOld, usesMoveStep, usesOf, usesPut, usesUsers } from './useskeys.mjs';
import { why, moved, told } from './history.mjs';
import { IFACE_RECORDS, ifaceQuery, ifaceTake } from './iface.mjs';
import { jobNoticesQuery } from './noticereasons.mjs';
import { StateRows } from './staterows.mjs';

const json = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } });
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (text) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
const MAX_BODY = 256 * 1024; // one message; a Durable Object's SQLite takes at most 2 MB in a row
// A shared-state record (record.put) is written whole, as one event, each time it changes: civicsmith's waiting-work record
// passed MAX_BODY on 10 Dec (269,024 characters) and every notice run that adds to it was refused. A record may be larger,
// kept under the row limit at 3 bytes a character (600 KB of characters, at most 1.8 MB, in the event's row and the record's).
const MAX_RECORD = 600 * 1024;
const maxBody = (kind) => (kind === 'record.put' ? MAX_RECORD : MAX_BODY);
// A notice.arrived names its items and places for the views alone: an item whose name
// carries a very long type (civicsmith provenance, pull request 2222, 11 Dec: 282,752 characters in 50 items) is kept to its
// first NOTICE_STRING characters, so the event fits whatever the tool sends; the same input always gives the same text.
const NOTICE_STRING = 500;
const cut = (x) => (typeof x === 'string' && x.length > NOTICE_STRING ? `${x.slice(0, NOTICE_STRING)}…` : x);
const shortNotice = (b) => ({ ...b, ...(Array.isArray(b.items) ? { items: b.items.map(cut) } : {}), ...(Array.isArray(b.places) ? { places: b.places.map(cut) } : {}) });
// The most bytes a POST may carry, refused (413) before it is read whole: one event's body is checked after parsing, in
// characters (maxBody), and a character is at most 3 bytes in UTF-8, so a body the event check takes fits; the margin is the
// event's key, kind, actor and time, or the other POSTs' small inputs. A POST read whole and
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
// While a step's work goes on (a uses rebuild an older Worker began, the takes-in rows dropped, an old log emptied), the next
// step starts this long after the last (an alarm), besides one per request.
const USES_REBUILD_PAUSE = 50;
// An old log emptied (emptyStep): this many seqs of it deleted a step.
const EMPTY_EVENTS = 200;
// A write is metered: the SQL rows its statements read (the cursor's rowsRead), by statement. One that reads more than
// WRITE_ROWS_MAX is stopped and rolled back, naming its costliest statements in the log, so a scan repeated a row at a time
// fails that one request in seconds instead of running the object past its 30 s of CPU, which killed every request queued
// behind it (civicsmith, 9 Dec: five pushes each read ~330 M rows; process/research/store-stalls-09dec.md, "The names scan").
// A write reading more than WRITE_ROWS_LOG is logged the same way and goes on.
const USES_DEFER_ROWS = 20000;
const WRITE_ROWS_MAX = 40_000_000;
const WRITE_ROWS_LOG = 2_000_000;
const costliest = (m) => [...m.by].sort((x, y) => y[1].read - x[1].read).slice(0, 5).map(([sql, e]) => ({ sql: sql.replace(/\s+/g, ' ').slice(0, 160), calls: e.n, read: e.read }));
const REMOVED = new Set(['GET /events', 'POST /admin/rebuild', 'POST /uses/retire']);
// An older tool's uses writes, and its reads by name, once the sets are moved to plain rows; a newer tool's, before.
const AS_ROWS = 'this store keeps the uses as plain rows now (ARCH\'s `p4 uses rows`), which this tool version does not write: take the version move';
const AS_SETS = 'this store still keeps the uses as sets: ARCH runs `p4 uses rows` first, with no job open';
const MOVING = 'this store is moving its uses to plain rows (ARCH\'s `p4 uses rows`), a few minutes: ask again then';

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

export class P4StateProduct extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    ctx.blockConcurrencyWhile(async () => { this.load(); await this.pace(); });
  }

  hasTable(name) { return this.sql.exec("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = ?", name).toArray().length > 0; }

  load() {
    // A shared-state record, its latest value, with the version (seq, at) and writer (by) of the message that wrote it.
    this.sql.exec('CREATE TABLE IF NOT EXISTS records (key TEXT PRIMARY KEY, data TEXT, seq INTEGER, at TEXT, by TEXT)');
    if (!this.sql.exec('PRAGMA table_info(records)').toArray().some((c) => c.name === 'by')) this.sql.exec('ALTER TABLE records ADD COLUMN by TEXT');
    // The push grants of the last minute, kept on disk (not in memory) so a restart of the object cannot forget them and
    // grant a seventh push in the same minute. A lease is pacing, not a fact of development.
    this.sql.exec('CREATE TABLE IF NOT EXISTS push_leases (id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT NOT NULL, at INTEGER NOT NULL, role TEXT, session TEXT)');
    this.sql.exec('CREATE INDEX IF NOT EXISTS push_leases_slug_at ON push_leases (slug, at)');
    // The write grants of the last hour, on disk for the same reason: a restart cannot forget them and grant past GitHub's hour;
    // each with the role and session that asked, where given, for the pool's view. And ARCH's reserve of the hour, one row.
    this.sql.exec('CREATE TABLE IF NOT EXISTS write_leases (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, role TEXT, session TEXT)');
    this.sql.exec('CREATE INDEX IF NOT EXISTS write_leases_at ON write_leases (at)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS write_reserve (role TEXT PRIMARY KEY, count INTEGER NOT NULL, at INTEGER NOT NULL, session TEXT)');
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
    // The uses: plain rows (useskeys.mjs), in a new object or once ARCH's step has moved an older one's sets; until then an older
    // object's sets (usestable.mjs), whose tables are not made here. And the interface records, their own table.
    this.form = !this.hasTable('uses_heads') ? 'rows' : this.hasTable('uses_move') ? 'moving' : 'sets';
    if (this.form === 'rows') useTablesInit(this.q);
    this.q(IFACE_RECORDS);
    // The state, as many small rows, each written only when a message changes it (staterows.mjs); a new object starts empty.
    this.rows = new StateRows(this.q);
    this.state = this.rows.read();
    this.loaded = { state: this.state ? 'rows' : 'new' };
    if (!this.state) { this.state = initial(); this.rows.writeAll(this.state, { v: REDUCER_VERSION, seq: 0 }); }
    // A rebuild of the uses sets an older Worker began goes on to its end, from the log it began from (rebuildStep): readers
    // are told meanwhile to read the files. No rebuild is begun here.
    let meta = null;
    if (this.form !== 'rows') {
      usesTableInit(this.q);
      meta = usesMeta(this.q);
      if (!meta) { usesMetaSet(this.q, { form: USES_FORM_VERSION, seq: 0, rebuilding: false }); meta = usesMeta(this.q); }
    }
    this.rebuilding = !!meta?.rebuilding;
    // An older object's log: never read, but by the rebuild above and by ARCH's step that empties it (emptyStep).
    this.log = this.hasTable('events');
    this.emptying = this.log && this.hasTable('log_empty');
    // The takes-in rows a set held from before the owner's decision of 9 Dec are dropped in bounded steps by the alarm.
    this.dropping = this.form === 'sets' && !this.rebuilding && usesHasDropped(this.q);
  }

  // One message the object has taken, into the state and (unless they are rebuilding) the uses tables; a uses message is then
  // followed up (usestable.mjs usesFollow) for each module it touches (reducer.mjs usesTouched: a set's module, or every
  // module of a merged or closed branch, or of a merge whose notify is done): a ready change set that matches its header
  // made current (or a branch's) by the object's own `uses.current`, and the module's sets no longer live gone from the tables.
  // An interface record goes into its table; those the state no longer names go from it.
  take(ev, plan = null) {
    const touched = usesTouched(this.state, ev);
    apply(this.state, ev);
    if (ev.kind === 'iface.record') ifaceTake(this.q, this.state, ev.body);
    if (this.form !== 'sets') return;
    if (!this.rebuilding) usesTableApply(this.q, this.state, ev, plan, touched);
    if (ev.kind === 'uses.current') return;
    for (const m of touched) {
      // A large change set made ready is formed by the alarm right after this request, not inside it: its writer is answered at
      // once (civicsmith, 9 Dec: filings' 83 k-row set took 2.5-7 s to form, and a tool that waits 3 s gave up on a push the
      // store had recorded). Readers read the module's previous set meanwhile, a few seconds; every message of the module
      // until then is deferred with it, so the follow-up runs once, in order.
      if (!this.rebuilding && this.bigReady(m)) { this.deferred = true; continue; }
      usesFollow(this.q, this.state, m, { rebuilding: this.rebuilding, append: (e, p) => this.own(e, p) });
    }
  }

  // Whether the module has a change set, every part arrived, of at least USES_DEFER_ROWS rows (the binding, else 20,000).
  bigReady(m) {
    const most = Number(this.env?.USES_DEFER_ROWS ?? USES_DEFER_ROWS);
    return Object.values(this.state.uses_pending || {}).some((p) => p.module === m && p.base && p.ready && (p.rows ?? 0) >= most);
  }

  // Each module with a ready change set, formed and made current where it matches (the deferred follow-ups, and a rebuild's end).
  followReady() {
    for (const m of new Set(Object.values(this.state.uses_pending || {}).filter((p) => p.ready).map((p) => p.module))) {
      usesFollow(this.q, this.state, m, { append: (e, p) => this.own(e, p) });
    }
  }

  // The deferred follow-ups, alone in their transaction.
  followDeferred() {
    if (this.rebuilding) return;
    this.ctx.storage.transactionSync(() => { this.followReady(); this.saveSnapshot(); });
  }

  // A message's next number, and its taking: while a rebuild an older Worker began reads the old log, the uses kinds it reads
  // go into that log too, so the rebuild ends with them.
  next(ev, plan = null) {
    const seq = this.state.seq + 1;
    if (this.rebuilding && this.log && USES_REPLAY_KINDS.has(ev.kind)) {
      this.sql.exec('INSERT OR IGNORE INTO events (seq, key, at, received, kind, actor, body, hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', seq, `${ev.key}#${seq}`, ev.at, ev.at, ev.kind, ev.actor, JSON.stringify(ev.body), '');
    }
    this.take({ ...ev, seq }, plan);
    return seq;
  }

  // A message the object writes itself (a checked set's `uses.current`): stamped and taken like any other; a writer may not
  // send the kind (append refuses it).
  own(e, plan) {
    this.next({ key: e.key, at: this.stamp(), kind: e.kind, actor: e.actor, body: e.body }, plan);
  }

  // One bounded step of a uses tables' rebuild an older Worker began, alone in its transaction. Once done, each module's ready
  // change set is checked (none was while the tables were rebuilt).
  rebuildStep(budget = USES_REBUILD_BUDGET) {
    if (!this.rebuilding) return null;
    return this.ctx.storage.transactionSync(() => {
      const r = usesRebuildStep(this.q, budget);
      if (r.done) {
        this.rebuilding = false;
        this.dropping = usesHasDropped(this.q);
        this.followReady();
        this.saveSnapshot();
      }
      return r;
    });
  }

  // While a step's work goes on, an alarm takes the next step after a pause, so it goes on without requests too.
  async pace() { if (this.rebuilding || this.dropping || this.unnamed || this.emptying || this.form === 'moving') await this.ctx.storage.setAlarm(Date.now() + USES_REBUILD_PAUSE); }

  // One step of dropping the takes-in rows, alone in its transaction (usestable.mjs usesDropStep).
  dropStep() {
    if (this.rebuilding || !this.dropping || this.form !== 'sets') return null;
    const r = this.ctx.storage.transactionSync(() => usesDropStep(this.q));
    if (r.done) { this.dropping = false; console.log(JSON.stringify({ dropped: 'takes-in', done: true })); }
    return r;
  }

  // One step of dropping the rows of places that name no module, alone in its transaction (usestable.mjs usesUnnamedStep):
  // started by ARCH's `uses drop-unnamed` (POST /uses/drop-unnamed), never by a load, and carried on by the alarm until done.
  unnamedStep() {
    if (this.rebuilding || !this.unnamed || this.form !== 'sets') return null;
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
    // a step that fails is rolled back and the state read again; the emptying goes on at the next alarm
    try { this.emptyStep(); } catch (e) { this.load(); console.log(JSON.stringify({ log: 'step failed', error: e.message })); }
    try { this.moveStep(); } catch (e) { this.load(); console.log(JSON.stringify({ uses: 'move step failed', error: e.message })); }
    await this.pace();
  }

  // ---- ARCH's step (`p4 uses rows`: POST /uses/move): an older object's uses sets moved to plain rows ----
  // Started once, between rounds with no job open; then a bounded step a request and the rest by the alarm, each step alone
  // in its transaction (useskeys.mjs usesMoveStep): module by module its current set written as plain rows and every set row of
  // it deleted, so what the step writes is taken back from the sets as it goes and the database never holds two copies;
  // once none is left the set tables are dropped, and with them the sets' index in the state. From the start an older tool's
  // uses writes are refused (no job is open), and its reads of a module's uses answered from the rows once moved.
  moveStart() {
    if (this.form === 'sets') {
      this.sql.exec('CREATE TABLE IF NOT EXISTS uses_move (id INTEGER PRIMARY KEY CHECK (id = 1), at TEXT NOT NULL, modules INTEGER NOT NULL, rows INTEGER NOT NULL)');
      this.sql.exec('INSERT OR IGNORE INTO uses_move (id, at, modules, rows) VALUES (1, ?, 0, 0)', this.stamp());
      this.form = 'moving';
    }
    this.moveStep();
    return this.moveStatus();
  }

  moveStep() {
    if (this.form !== 'moving' || this.rebuilding) return null;
    const r = this.ctx.storage.transactionSync(() => {
      const step = usesMoveStep(this.q);
      this.sql.exec('UPDATE uses_move SET modules = modules + ?, rows = rows + ? WHERE id = 1', step.modules, step.rows);
      if (step.done) {
        this.moved = this.sql.exec('SELECT modules, rows FROM uses_move WHERE id = 1').one();
        this.sql.exec("DELETE FROM state_rows WHERE part IN ('map:uses_index', 'map:uses_pending', 'map:uses_branch', 'map:uses_stale')");
        this.sql.exec('DROP TABLE uses_move');
        this.sql.exec('DROP TABLE IF EXISTS uses_meta');
      }
      return step;
    });
    if (r.done) { this.load(); console.log(JSON.stringify({ uses: 'moved to plain rows', ...this.moved })); }
    return r;
  }

  // Where the move stands: the modules and rows moved so far, and the modules whose sets are still to move.
  moveStatus() {
    if (this.form === 'rows') return { form: 'rows', done: true, ...(this.moved ? { modules: this.moved.modules, rows: this.moved.rows } : {}) };
    if (this.form === 'sets') return { form: 'sets', done: false };
    const m = this.sql.exec('SELECT modules, rows FROM uses_move WHERE id = 1').one();
    const left = this.sql.exec('SELECT COUNT(*) AS n FROM uses_current').one().n;
    return { form: 'moving', done: false, modules: m.modules, rows: m.rows, left, ...(this.rebuilding ? { waiting: 'for the uses rebuild an older Worker began' } : {}) };
  }

  // ---- an older object's log, emptied by ARCH's step (`p4 state empty-log`: POST /log/empty) ----
  // Nothing is copied out of the log: the interface records only it holds read as gone (the tool works a record out again),
  // and a record written before reads no writer (`by` only names who wrote it in a refusal's words). In bounded steps, each alone in its transaction (an alarm takes one after
  // another), once no uses rebuild an older Worker began is still reading the log: (1) what the older Worker kept that nothing
  // needs goes: the ended jobs and archived sessions owed nothing (reducer.mjs release), then each module's rows of sets no
  // longer live, one module a step; (2) the log's messages are deleted in seq order, EMPTY_EVENTS a step; (3) the emptied log
  // is dropped, and what an older Worker kept that nothing reads: its one-row snapshot, a notice's reasons text and its rows of
  // owed notice runs, replaced sets and notice reasons and answers. Nothing is written anywhere while the log is deleted, so the database never grows. Answers where it stands.
  emptyStart() {
    if (this.log && !this.emptying) {
      this.sql.exec('CREATE TABLE IF NOT EXISTS log_empty (id INTEGER PRIMARY KEY CHECK (id = 1), at TEXT NOT NULL, released INTEGER NOT NULL, module TEXT)');
      this.sql.exec('INSERT OR IGNORE INTO log_empty (id, at, released, module) VALUES (1, ?, 0, NULL)', this.stamp());
      this.emptying = true;
    }
    return this.logStatus();
  }

  emptyStep() {
    if (!this.emptying || this.rebuilding) return null;
    return this.ctx.storage.transactionSync(() => {
      const { released, module } = this.sql.exec('SELECT released, module FROM log_empty WHERE id = 1').one();
      if (!released) {
        release(this.state);
        this.saveSnapshot();
        this.sql.exec("UPDATE log_empty SET released = 1, module = '' WHERE id = 1");
        return { released: true };
      }
      if (module != null && this.form !== 'sets') this.sql.exec('UPDATE log_empty SET module = NULL WHERE id = 1');
      else if (module != null) {
        const next = [...this.q('SELECT module FROM uses_rows WHERE module > ? ORDER BY module LIMIT 1', module), ...this.q('SELECT module FROM uses_heads WHERE module > ? ORDER BY module LIMIT 1', module)]
          .map((r) => r.module).sort()[0] ?? null;
        if (next != null) usesKeepLive(this.q, this.state, next);
        this.sql.exec('UPDATE log_empty SET module = ? WHERE id = 1', next);
        if (next != null) return { swept: next };
      }
      const lo = this.sql.exec('SELECT MIN(seq) AS lo FROM events').one().lo;
      if (lo != null) {
        this.sql.exec('DELETE FROM events WHERE seq < ?', lo + EMPTY_EVENTS);
        return { deleted_below: lo + EMPTY_EVENTS };
      }
      this.sql.exec('DROP TABLE events');
      this.sql.exec('DROP TABLE IF EXISTS snapshot');
      this.sql.exec('DROP TABLE IF EXISTS notice_text');
      this.sql.exec("DELETE FROM state_rows WHERE part IN ('map:notices_owed', 'map:uses_past', 'map:notice_reasons', 'map:notice_answered')");
      this.sql.exec('DROP TABLE log_empty');
      this.log = false; this.emptying = false;
      console.log(JSON.stringify({ log: 'dropped' }));
      return { done: true };
    });
  }

  // Where the old log stands: none (dropped, or never kept), kept (not yet emptied), or emptying (the seqs it still spans:
  // MIN and MAX read the key's ends, no walk of the table).
  logStatus() {
    if (!this.log) return { log: 'none' };
    const r = this.sql.exec('SELECT MIN(seq) AS lo, MAX(seq) AS hi FROM events').one();
    const out = { log: this.emptying ? 'emptying' : 'kept', from: r.lo, to: r.hi, messages: r.lo == null ? 0 : r.hi - r.lo + 1 };
    if (!this.emptying) return out;
    const { at } = this.sql.exec('SELECT at FROM log_empty WHERE id = 1').one();
    return { ...out, since: at, ...(this.rebuilding ? { waiting: 'for the uses rebuild an older Worker began' } : {}) };
  }

  // What the messages since the last save changed, written as rows (staterows.mjs), with the state's version and number.
  saveSnapshot() { return this.rows.flush({ v: REDUCER_VERSION, seq: this.state.seq }); }

  // The object's own time. Inside a Worker the clock does not move while code runs (it moves only across I/O), so two
  // messages in one turn can carry the same time: the order is the sequence number, the time only a stamp.
  stamp() { return new Date().toISOString(); }

  // A record's version: the seq and time of its last write and that write's actor (0 and nulls where it was never written).
  recordVersion(key) {
    const r = this.sql.exec('SELECT seq, at, by FROM records WHERE key = ?', key).toArray()[0];
    return { seq: r?.seq ?? 0, at: r?.at ?? null, by: r?.by ?? null };
  }

  async append(role, input) {
    const { key, kind, body = {}, actor = null } = input || {};
    if (typeof key !== 'string' || key.length < 8 || key.length > 200) return json({ error: 'an idempotency key of 8 to 200 characters is needed' }, 400);
    try { validate(kind, body); } catch (e) { return json({ error: e.message }, 400); }
    if (kind === 'uses.current') return json({ error: 'uses.current is written by the object itself, once it has checked the set' }, 403);
    if (this.form !== 'sets' && USES_REPLAY_KINDS.has(kind)) return json({ error: AS_ROWS }, 410);
    if (input.at && role !== 'import') return json({ error: 'only an import key may give an event its time; the object stamps it' }, 403);
    const kept = kind === 'notice.arrived' ? shortNotice(body) : body;
    const text = JSON.stringify(kept);
    if (text.length > maxBody(kind)) return json({ error: `the body is ${text.length} bytes; at most ${maxBody(kind)}` }, 413);
    // From here to the end nothing awaits: the check, the change and the save are one synchronous step, which the object runs
    // alone, so concurrent writers cannot interleave inside it.
    // A message the rows hold already (reducer.mjs repeated) is a duplicate, whatever key it came under: nothing is written (an
    // interface record held in the state but not in its table, an older log's, is kept in it). A record's
    // write is known by its own row, and answered with that row's version.
    const rec = kind === 'record.put' ? this.sql.exec('SELECT data, seq, at FROM records WHERE key = ?', body.key).toArray()[0] : null;
    if (repeated(this.state, { key, kind, actor, body: kept }, { record: rec?.data })) {
      if (kind === 'iface.record') ifaceTake(this.q, this.state, kept);
      return json({ seq: rec ? rec.seq : this.state.seq, at: rec ? rec.at : this.state.last_at, duplicate: true });
    }
    // A record write may name the version of the record it was made from (`base`: the seq of the record's last write, 0 for a
    // record never written). Where the record has moved on since, the write is refused and nothing is written: the writer read
    // an older copy, and writing it whole would drop what was written between (civicsmith, 10 Dec: 54 notice entries lost to a
    // hand write made from a copy read before them). A write with no base is taken as before. Checked after the duplicate
    // answer above: a write already taken, sent again, is still that write.
    if (kind === 'record.put' && input.base != null) {
      if (!Number.isInteger(input.base) || input.base < 0) return json({ error: 'a record write\'s base is the seq of the record as it was read (0 where it was not written)' }, 400);
      const cur = this.recordVersion(body.key);
      if (cur.seq !== input.base) return json({ error: `the ${body.key} record changed since it was read (seq ${input.base}): it is at seq ${cur.seq}${cur.at ? `, written at ${cur.at}${cur.by ? ` by ${cur.by}` : ''}` : ''}; nothing is written`, conflict: true, record: body.key, base: input.base, seq: cur.seq, at: cur.at, by: cur.by }, 409);
    }
    const at = input.at || this.stamp();
    // The views read the state in sequence order; an imported message older than the newest would put it out of time order.
    if (input.at && this.state.last_at && at < this.state.last_at) return json({ error: `an event at ${at} is older than the newest (${this.state.last_at}); import in time order` }, 409);
    try {
      this.meter = { what: `${kind} ${key}`, read: 0, by: new Map() };
      this.deferred = false;
      const answer = this.ctx.storage.transactionSync(() => {
        const seq = this.next({ key, at, kind, actor, body: kept });
        if (kind === 'record.put') this.sql.exec('INSERT INTO records (key, data, seq, at, by) VALUES (?, ?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET data = excluded.data, seq = excluded.seq, at = excluded.at, by = excluded.by', body.key, JSON.stringify(body.data ?? null), seq, at, actor);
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

  async fetch(req) {
    const url = new URL(req.url);
    const role = req.headers.get('x-p4-role');
    const q = Object.fromEntries(url.searchParams);
    const now = q.now || this.stamp();
    const y = ['on', '1', 'true'].includes(q.y);
    // The store keeps no past state (no log): an older tool's `--asof`, its log pages, its rebuild from the log and its
    // retirement of log bodies are answered so.
    if (q.asof) return json({ error: 'the store keeps no past state: --asof is removed' }, 410);
    if (REMOVED.has(`${req.method} ${url.pathname}`)) return json({ error: `${req.method} ${url.pathname} is removed: the store keeps no log` }, 410);
    const s = this.state;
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
        // ARCH's `uses drop-unnamed`: starts (or goes on with) the drop of the rows of places that name no module, a step now
        // and the rest by the alarm; answers what this object has dropped since it loaded, and whether it is done
        case 'POST /uses/drop-unnamed': {
          if (this.form !== 'sets') return json({ dropping: false, done: true, sets: 0, rows: 0 });
          if (this.rebuilding) rebuilding();
          if (!this.unnamed && this.unnamedDone?.done) this.unnamedDone = null;
          this.unnamed = true;
          this.unnamedStep();
          await this.pace();
          return json({ dropping: this.unnamed, ...this.unnamedDone });
        }
        case 'GET /brief': return json(brief(s, { role: q.role || 'arch', session: q.session || null, now, y, max: Number(q.max || 8000) }));
        case 'GET /next': return json(next(s, { now }));
        case 'GET /owed': return json(owed(s, { session: q.session, now, y }));
        // The owner's stop is folded from the stop record into the state (v11), so this route, the dashboard and every other view
        // (brief, next, owed, merge-queue, build-plan) read the one halt — no per-route bypass (PR 5).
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
        // Decision C (v15): the targeted uses index notify/related read:
        // what is held (the small index); the rows naming providers (?names=a,b[&items=x,y][&kinds=use,mock][&after=n]), across
        // every module's current set; a module's own rows (?modules=a,b[&after=n][&cap=bytes]) or its uses file put together again (&whole=on; a set too large for one answer is named in `paged`, read in pages),
        // or only its rows' places and identities (&ids=on); or its set on a branch (&branch=b) in place of its current
        // one. Each answer is bounded, `next` (or `deferred`) naming where to
        // read on. The index says, in `caps`, what the store takes (branch sets), also while its tables are rebuilt; and, in
        // `migrated`, whether the uses data is held here alone (store mode: the fold says it, so it is said while rebuilding too,
        // and the tool stops rather than read files that are not the data).
        case 'GET /uses': {
          if (this.form !== 'sets') {
            // which modules have uses (an older tool reads each as a complete set, `rows` its id), and on which lines
            const h = usesHeld(this.q);
            const modules = Object.fromEntries(Object.entries(h.modules).map(([m, n]) => [m, { set: 'rows', complete: true, reader_version: 'rows', rows: n }]));
            if (this.form === 'moving') for (const [m, e] of Object.entries(this.state.uses_index || {})) modules[m] ||= e;
            return json({ seq: this.state.seq, form: this.form, modules, lines: h.lines, pending: {}, branch: {}, stale: {}, migrated: this.state.uses_migrated ?? null, caps: { ...USES_CAPS } });
          }
          if (!this.rebuilding) return json({ ...usesIndex(this.state), form: 'sets' });
          const m = usesMeta(this.q);
          return json({ seq: this.state.seq, modules: {}, pending: {}, migrated: this.state.uses_migrated ?? null, caps: { ...USES_CAPS }, rebuilding: { at: m.seq, of: m.of, steps: m.steps } });
        }
        // An interface record (iface.mjs): a module's, made from one content (digest) by one means version and reader, or none.
        case 'GET /iface': return json(ifaceQuery(this.q, this.state, { module: q.module, digest: q.digest, means_version: q.means_version, reader: q.reader }));
        // One job's notices as the store counts them (noticereasons.mjs jobNoticesQuery; the tool's jobView).
        case 'GET /job-notices': return json(jobNoticesQuery(this.state, { pr: q.pr }));
        case 'GET /uses/rows': if (this.form !== 'sets') return json({ error: AS_ROWS }, 410); if (this.rebuilding) rebuilding(); return json(usesRowsQuery(this.q, this.state, { names: q.names, items: q.items, under: q.under, kinds: q.kinds, hands: q.hands, after: q.after, limit: q.limit, cap: q.cap }));
        case 'GET /uses/module': {
          if (this.form === 'moving') return json({ error: MOVING }, 503);
          if (this.form === 'rows') return json(usesModuleOld(this.q, { modules: q.modules, after: q.after, cap: q.cap, ids: q.ids, branch: q.branch || null }));
          if (this.rebuilding) rebuilding();
          const on = (x) => ['on', '1', 'true'].includes(x);
          // a set over the bound (USES_PAGE_BYTES) is never put together whole here, whoever asks: it is named in `deferred` and
          // `paged`, to be read in pages (the tool reads every set so, usesread.mjs storeUses, and says `paged=on`, still taken).
          // Answering a tool from before paged reads with whole sets of any size ran the object out of memory on a 45 MB set; such
          // a tool now stops on the set it is not given, with its reason, never takes it for none. (The binding USES_WHOLE_BYTES
          // may lower the bound, for tests; nothing raises it.)
          const most = Math.min(Number(this.env?.USES_WHOLE_BYTES) || USES_PAGE_BYTES, USES_PAGE_BYTES);
          return json(usesModuleQuery(this.q, this.state, { modules: q.modules, after: q.after, limit: q.limit, cap: q.cap, whole: on(q.whole), ids: on(q.ids), branch: q.branch || null, most }));
        }
        // The uses as plain rows: a module's rows as a line sees them, the rows naming modules, a push's rows, a merge, a close.
        case 'GET /uses/of': if (this.form !== 'rows') return json({ error: this.form === 'moving' ? MOVING : AS_SETS }, 409); return json(usesOf(this.q, { modules: q.modules, line: q.line, after: q.after, cap: q.cap, keys: ['on', '1', 'true'].includes(q.keys) }));
        case 'GET /uses/users': if (this.form !== 'rows') return json({ error: this.form === 'moving' ? MOVING : AS_SETS }, 409); return json(usesUsers(this.q, q));
        case 'POST /uses/put': case 'POST /uses/merge': case 'POST /uses/close': {
          if (this.form !== 'rows') return json({ error: this.form === 'moving' ? MOVING : AS_SETS }, 409);
          const body = await input();
          const fn = { 'POST /uses/put': usesPut, 'POST /uses/merge': usesMerge, 'POST /uses/close': usesClose }[`${req.method} ${url.pathname}`];
          return json(this.ctx.storage.transactionSync(() => fn(this.q, body)));
        }
        // ARCH's step (`p4 uses rows`): an older object's uses sets moved to plain rows; answers where it stands
        case 'POST /uses/move': {
          const out = this.moveStart();
          await this.pace();
          return json(out);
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
          if (['on', '1', 'true'].includes(q.versions)) return json({ versions: 1, records: Object.fromEntries(this.sql.exec('SELECT key, data, seq, at, by FROM records').toArray().map((r) => [r.key, { data: JSON.parse(r.data), seq: r.seq, at: r.at, by: r.by ?? null }])) });
          return json(Object.fromEntries(this.sql.exec('SELECT key, data FROM records').toArray().map((r) => [r.key, JSON.parse(r.data)])));
        }
        case 'GET /state': return json(s);
        case 'GET /stats': {
          const m = this.form === 'rows' ? null : usesMeta(this.q);
          // `seq`: the messages taken; `state`: the state's rows, what is kept and what was written since the object loaded (the
          // built-in metrics); db_bytes, the database's size; `log`: an older object's log, until ARCH's step has emptied it
          return json({ seq: this.state.seq, reducer: REDUCER_VERSION, loaded: this.loaded, db_bytes: this.ctx.storage.sql.databaseSize,
            state: this.rows.stats(),
            uses: m ? { form: this.form, rebuilding: !!m.rebuilding, ...(m.rebuilding ? { at: m.seq, of: m.of, steps: m.steps } : {}) } : { form: 'rows' },
            log: this.logStatus() });
        }
        // ARCH's step (`p4 state empty-log`): an older object's log emptied in bounded steps and dropped; answers where it stands
        case 'POST /log/empty': {
          const out = this.emptyStart();
          await this.pace();
          return json(out);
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
