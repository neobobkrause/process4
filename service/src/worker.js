// The state service: a Worker that checks a bearer key and hands each request to the product's own Durable Object
// (SQLite-backed). The object is a database: its tables are the record (the folded state's rows, the uses rows and the shared
// records), each message changes the rows it names and nothing keeps the
// messages (process/decisions/store-use.md). The uses are plain rows updated by key (useskeys.mjs); an object an older
// Worker wrote keeps them as sets (usestable.mjs), answered as before, until ARCH's conversion moves them (`p4 state convert`). It
// stamps each message with its own clock and answers the derived views from the state. Local prototype only: run with
// Miniflare or `wrangler dev --local`.
import { DurableObject } from 'cloudflare:workers';
import { REDUCER_VERSION, initial, apply, repeated, validate, usesTouched } from './reducer.mjs';
import { mergeQueue, anomalies, next, owed, brief, ledger, statuses, dashboard, buildStates, buildPlan, depends, rolesFromRecord, usesIndex, USES_CAPS } from './views.mjs';
import { USES_REPLAY_KINDS, usesKeepLive, usesTableApply, usesTableInit, usesModuleQuery, usesRowsQuery, usesFollow, USES_PAGE_BYTES } from './usestable.mjs';
import { useTablesInit, usesClose, usesGone, usesHeld, usesMerge, usesModuleOld, usesMoveStep, usesOf, usesPut, usesUsers } from './useskeys.mjs';
import { jobNoticesQuery, noticesQuery } from './notices.mjs';
import { ifaceClose, ifaceGone, ifaceMerge, ifacePut, ifaceQuery } from './iface.mjs';
import { LEFT_PARTS, LEFT_PART_PREFIX, StateRows } from './staterows.mjs';

const json = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } });
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (text) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
const MAX_BODY = 256 * 1024; // one message; a Durable Object's SQLite takes at most 2 MB in a row
// A shared-state record (record.put) is written whole, as one event, each time it changes: civicsmith's waiting-work record
// passed MAX_BODY on 10 Dec (269,024 characters) and every notice run that adds to it was refused. A record may be larger,
// kept under the row limit at 3 bytes a character (600 KB of characters, at most 1.8 MB, in the event's row and the record's).
const MAX_RECORD = 600 * 1024;
const maxBody = (kind) => (kind === 'record.put' ? MAX_RECORD : MAX_BODY);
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
// While ARCH's step goes on (an old log emptied, the uses moved to plain rows), the next step starts this long after the last
// (an alarm), besides one per request.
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
const REMOVED = new Set(['GET /events', 'POST /admin/rebuild', 'POST /uses/retire', 'POST /log/empty', 'POST /uses/move']);
// The notice messages of an older tool (before the notice rows of 14 Dec 2026): refused, so that tool stops, naming the move.
const OLD_NOTICE = new Set(['notice.arrived', 'notice.carried', 'notice.answered', 'notice.written', 'notify.done', 'notice.reasons', 'notice.cleared']);
const AS_NOTICES = 'this store keeps the notices as rows now, which this tool version does not write: take the version move';
// An older tool's uses writes, and its reads by name, once the sets are moved to plain rows; a newer tool's, before.
const AS_ROWS = 'this store keeps the uses as plain rows now (ARCH\'s `p4 state convert`), which this tool version does not write: take the version move';
const AS_SETS = 'this store still keeps the uses in an older form: ARCH runs `p4 state convert` first, with no job open';
const MOVING = 'this store is moving its uses to plain rows (ARCH\'s `p4 state convert`), a few minutes: ask again then';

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
    // A shared-state record, its latest value, with the version (seq, at) of the message that wrote it.
    this.sql.exec('CREATE TABLE IF NOT EXISTS records (key TEXT PRIMARY KEY, data TEXT, seq INTEGER, at TEXT)');
    // The push grants of the last minute, kept on disk (not in memory) so a restart of the object cannot forget them and
    // grant a seventh push in the same minute. A lease is pacing, not a fact of development.
    this.sql.exec('CREATE TABLE IF NOT EXISTS push_leases (id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT NOT NULL, at INTEGER NOT NULL)');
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
    // The uses: plain rows (useskeys.mjs), in a new object or once ARCH's step has moved an older one's; until then an older
    // object's sets (usestable.mjs), or its rows one an entry with their lookup table (`keyed`, before 15 Dec 2026), whose
    // tables are not made here.
    this.form = this.hasTable('uses_move') ? 'moving' : this.hasTable('uses_heads') ? 'sets' : this.hasTable('use_names') ? 'keyed' : 'rows';
    if (this.form === 'rows') useTablesInit(this.q);
    // The state, as many small rows, each written only when a message changes it (staterows.mjs); a new object starts empty.
    this.rows = new StateRows(this.q);
    this.state = this.rows.read();
    this.loaded = { state: this.state ? 'rows' : 'new' };
    if (!this.state) { this.state = initial(); this.rows.writeAll(this.state); }
    // An older object's log: never read, but by ARCH's step that empties it (emptyStep).
    this.log = this.hasTable('events');
    this.emptying = this.log && this.hasTable('log_empty');
    this.converting = this.hasTable('convert');
  }

  // One message the object has taken, into the state and (an older object's sets) the uses tables; a uses message is then
  // followed up (usestable.mjs usesFollow) for each module it touches (reducer.mjs usesTouched: a set's module, or every
  // module of a merged or closed branch): a ready change set that matches its header made current (or a branch's) by the
  // object's own `uses.current`, and the module's sets no longer live gone from the tables.
  take(ev, plan = null) {
    const touched = usesTouched(this.state, ev);
    apply(this.state, ev);
    if (this.form !== 'sets') return;
    usesTableApply(this.q, this.state, ev, plan, touched);
    if (ev.kind === 'uses.current') return;
    for (const m of touched) {
      // A large change set made ready is formed by the alarm right after this request, not inside it: its writer is answered at
      // once (civicsmith, 9 Dec: filings' 83 k-row set took 2.5-7 s to form, and a tool that waits 3 s gave up on a push the
      // store had recorded). Readers read the module's previous set meanwhile, a few seconds; every message of the module
      // until then is deferred with it, so the follow-up runs once, in order.
      if (this.bigReady(m)) { this.deferred = true; continue; }
      usesFollow(this.q, this.state, m, { append: (e, p) => this.own(e, p) });
    }
  }

  // Whether the module has a change set, every part arrived, of at least USES_DEFER_ROWS rows (the binding, else 20,000).
  bigReady(m) {
    const most = Number(this.env?.USES_DEFER_ROWS ?? USES_DEFER_ROWS);
    return Object.values(this.state.uses_pending || {}).some((p) => p.module === m && p.base && p.ready && (p.rows ?? 0) >= most);
  }

  // The deferred follow-ups, alone in their transaction: each module with a ready change set, formed and made current where it
  // matches.
  followDeferred() {
    if (this.form !== 'sets') return;
    this.ctx.storage.transactionSync(() => {
      for (const m of new Set(Object.values(this.state.uses_pending || {}).filter((p) => p.ready).map((p) => p.module))) {
        usesFollow(this.q, this.state, m, { append: (e, p) => this.own(e, p) });
      }
      this.saveSnapshot();
    });
  }

  // A message's next number, and its taking.
  next(ev, plan = null) {
    const seq = this.state.seq + 1;
    this.take({ ...ev, seq }, plan);
    return seq;
  }

  // A message the object writes itself (a checked set's `uses.current`): stamped and taken like any other; a writer may not
  // send the kind (append refuses it).
  own(e, plan) {
    this.next({ key: e.key, at: this.stamp(), kind: e.kind, actor: e.actor, body: e.body }, plan);
  }

  // While ARCH's step goes on, an alarm takes the next step after a pause, so it goes on without requests too.
  async pace() { if (this.converting) await this.ctx.storage.setAlarm(Date.now() + USES_REBUILD_PAUSE); }

  async alarm() {
    try { this.followDeferred(); } catch (e) { this.load(); console.log(JSON.stringify({ deferred: 'not formed', error: e.message })); }
    // a step that fails is rolled back and the state read again; it goes on at the next alarm
    try { this.convertStep(); } catch (e) { this.load(); console.log(JSON.stringify({ convert: 'step failed', error: e.message })); }
    await this.pace();
  }

  // ---- ARCH's one conversion after the version move (`p4 state convert`: POST /convert) ----
  // Started once; then the object does it all by itself, a bounded step a request and the rest by the alarm, each step alone in
  // its transaction, in order: an older object's log emptied and dropped (emptyStep); its uses sets turned into plain rows and
  // the set tables dropped (moveStep); the notices of the older form (an open job's `notices`, the waiting-work record's
  // notice entries) made notice rows (notices.mjs); and what an older Worker kept that nothing reads deleted (leftovers).
  // Answers where it stands; run again, the same.
  convertStart() {
    if (!this.converting) {
      this.sql.exec('CREATE TABLE IF NOT EXISTS convert (id INTEGER PRIMARY KEY CHECK (id = 1), at TEXT NOT NULL)');
      this.sql.exec('INSERT OR IGNORE INTO convert (id, at) VALUES (1, ?)', this.stamp());
      this.converting = true;
    }
    this.convertStep();
    return this.convertStatus();
  }

  convertStep() {
    if (!this.converting) return null;
    if (this.log) { if (!this.emptying) this.emptyStart(); return this.emptyStep(); }
    if (this.form === 'sets' || this.form === 'keyed') { this.moveStart(); return { uses: 'moving' }; }
    if (this.form === 'moving') return this.moveStep();
    this.ctx.storage.transactionSync(() => {
      this.oldNotices();
      this.leftovers();
      this.sql.exec('DROP TABLE convert');
    });
    this.converting = false;
    console.log(JSON.stringify({ convert: 'done' }));
    return { done: true };
  }

  convertStatus() {
    if (!this.converting) return { converted: true, log: 'none', uses: this.form };
    return { converted: false, log: this.logStatus(), uses: this.moveStatus() };
  }

  // The notices of the older form made rows (each once): those an open job's row carries (`notices`, its count `notice_seq`),
  // on that job; the waiting-work record's notice entries, waiting (a failed one for the module's next job); then the record
  // written again without them, as the object's own write.
  oldNotices() {
    const s = this.state;
    const put = (module, provider, pr, x, job) => {
      const k = `${module}|${provider}|${pr}`;
      if (!s.notices[k]) s.notices[k] = { module, provider, pr: Number(pr), items: Array.isArray(x.items) ? x.items : [], line: typeof x.line === 'string' ? x.line : '', job: null, ...job };
    };
    for (const j of Object.values(s.jobs)) {
      if (!j.notices) continue;
      if (j.state === 'open') for (const n of j.notices) put(j.module, n.from, n.merged, n, { job: j.pr, seq: j.notice_seq || 1 });
      delete j.notices;
    }
    const r = this.sql.exec("SELECT data FROM records WHERE key = 'waiting-work'").toArray()[0];
    const rec = r ? JSON.parse(r.data) : null;
    const work = Array.isArray(rec?.data?.work) ? rec.data.work : [];
    const notices = work.filter((w) => w?.kind === 'notice' && w.module && w.from && Number(w.merged));
    if (!notices.length) return;
    for (const w of notices) put(w.module, w.from, w.merged, w, w.failed ? { failed: `its try failed before the version move (${w.failed})` } : {});
    const data = { ...rec, data: { ...rec.data, work: work.filter((w) => !notices.includes(w)) } };
    const seq = this.next({ key: `convert:waiting-work:${s.seq}`, at: this.stamp(), kind: 'record.put', actor: 'p4-state', body: { key: 'waiting-work', data } });
    this.sql.exec('UPDATE records SET data = ?, seq = ?, at = ? WHERE key = ?', JSON.stringify(data), seq, s.last_at, 'waiting-work');
  }

  // ---- part of ARCH's conversion (convertStep): an older object's uses sets moved to plain rows ----
  // Started once, between rounds with no job open; then a bounded step a request and the rest by the alarm, each step alone
  // in its transaction (useskeys.mjs usesMoveStep): module by module its current set written as plain rows and every set row of
  // it deleted, so what the step writes is taken back from the sets as it goes and the database never holds two copies;
  // once none is left the set tables are dropped, and with them the sets' index in the state. From the start an older tool's
  // uses writes are refused (no job is open), and its reads of a module's uses answered from the rows once moved.
  moveStart() {
    if (this.form === 'sets' || this.form === 'keyed') {
      if (this.form === 'keyed') this.sql.exec('ALTER TABLE use_rows RENAME TO use_keyed');
      this.sql.exec('CREATE TABLE IF NOT EXISTS uses_move (id INTEGER PRIMARY KEY CHECK (id = 1), at TEXT NOT NULL, modules INTEGER NOT NULL, rows INTEGER NOT NULL)');
      this.sql.exec('INSERT OR IGNORE INTO uses_move (id, at, modules, rows) VALUES (1, ?, 0, 0)', this.stamp());
      this.form = 'moving';
    }
    this.moveStep();
    return this.moveStatus();
  }

  moveStep() {
    if (this.form !== 'moving') return null;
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
    if (this.form === 'sets' || this.form === 'keyed') return { form: this.form, done: false };
    const m = this.sql.exec('SELECT modules, rows FROM uses_move WHERE id = 1').one();
    const left = this.hasTable('uses_current') ? this.sql.exec('SELECT COUNT(*) AS n FROM uses_current').one().n : null;
    return { form: 'moving', done: false, modules: m.modules, rows: m.rows, left };
  }

  // ---- part of ARCH's conversion (convertStep): an older object's log, emptied ----
  // Nothing is copied out of the log. In bounded steps, each alone in its transaction (an alarm takes one after another): (1) what the older Worker kept
  // that nothing needs goes: each module's rows of sets no longer live, one module a step; (2) the log's messages are deleted in seq order, EMPTY_EVENTS a step; (3) the
  // emptied log is dropped, and what an older Worker kept that nothing reads (leftovers). Nothing is written anywhere while the
  // log is deleted, so the database never grows. An object with no log has only its leftovers deleted, in one step. Answers
  // where it stands.
  emptyStart() {
    if (!this.emptying) {
      this.sql.exec('CREATE TABLE IF NOT EXISTS log_empty (id INTEGER PRIMARY KEY CHECK (id = 1), at TEXT NOT NULL, released INTEGER NOT NULL, module TEXT)');
      this.sql.exec('INSERT OR IGNORE INTO log_empty (id, at, released, module) VALUES (1, ?, 0, NULL)', this.stamp());
      this.emptying = true;
    }
    return this.logStatus();
  }

  // What an older Worker kept that nothing reads (bounded: a few tables and the row parts staterows.mjs names; its state keys
  // are not read back, so the core is written without them): its one-row snapshot, a notice's reasons text, its state's meta
  // row, the interface records, the history window, the effects log, the owed notice runs, replaced sets and notice reasons and
  // answers.
  leftovers() {
    for (const t of ['snapshot', 'notice_text', 'state_meta', 'iface_records', 'use_held']) this.sql.exec(`DROP TABLE IF EXISTS ${t}`);
    const parts = [...LEFT_PARTS, 'map:notices_owed', 'map:uses_past', 'map:notice_reasons', 'map:notice_answered'];
    this.sql.exec(`DELETE FROM state_rows WHERE part IN (${parts.map(() => '?').join(', ')}) OR part LIKE ?`, ...parts, `${LEFT_PART_PREFIX}%`);
    this.rows.core = null; // written again, without the keys not read back
    this.saveSnapshot();
  }

  emptyStep() {
    if (!this.emptying) return null;
    return this.ctx.storage.transactionSync(() => {
      const { released, module } = this.sql.exec('SELECT released, module FROM log_empty WHERE id = 1').one();
      if (!released) {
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
    return { ...out, since: at };
  }

  // What the messages since the last save changed, written as rows (staterows.mjs), with the state's version and number.
  saveSnapshot() { return this.rows.flush(); }

  // The object's own time. Inside a Worker the clock does not move while code runs (it moves only across I/O), so two
  // messages in one turn can carry the same time: the order is the sequence number, the time only a stamp.
  stamp() { return new Date().toISOString(); }

  // A record's version: the seq and time of its last write and that write's actor (0 and nulls where it was never written).
  recordVersion(key) {
    const r = this.sql.exec('SELECT seq, at FROM records WHERE key = ?', key).toArray()[0];
    return { seq: r?.seq ?? 0, at: r?.at ?? null };
  }

  async append(role, input) {
    const { key, kind, body = {}, actor = null } = input || {};
    if (typeof key !== 'string' || key.length < 8 || key.length > 200) return json({ error: 'an idempotency key of 8 to 200 characters is needed' }, 400);
    if (OLD_NOTICE.has(kind)) return json({ error: AS_NOTICES }, 410);
    try { validate(kind, body); } catch (e) { return json({ error: e.message }, 400); }
    if (kind === 'uses.current') return json({ error: 'uses.current is written by the object itself, once it has checked the set' }, 403);
    if (OLD_NOTICE.has(kind)) return json({ error: AS_NOTICES }, 410);
    if (kind === 'merge.recorded') return json({ error: 'a merge is recorded by POST /merge, with its uses and interface rows' }, 403);
    if (this.form !== 'sets' && USES_REPLAY_KINDS.has(kind)) return json({ error: AS_ROWS }, 410);
    if (input.at && role !== 'import') return json({ error: 'only an import key may give an event its time; the object stamps it' }, 403);
    const kept = body;
    const text = JSON.stringify(kept);
    if (text.length > maxBody(kind)) return json({ error: `the body is ${text.length} bytes; at most ${maxBody(kind)}` }, 413);
    // From here to the end nothing awaits: the check, the change and the save are one synchronous step, which the object runs
    // alone, so concurrent writers cannot interleave inside it.
    // A message the rows hold already (reducer.mjs repeated) is a duplicate, whatever key it came under: nothing is written. A
    // record's write is known by its own row, and answered with that row's version.
    const rec = kind === 'record.put' ? this.sql.exec('SELECT data, seq, at FROM records WHERE key = ?', body.key).toArray()[0] : null;
    if (repeated(this.state, { key, kind, actor, body: kept }, { record: rec?.data })) {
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
      if (cur.seq !== input.base) return json({ error: `the ${body.key} record changed since it was read (seq ${input.base}): it is at seq ${cur.seq}${cur.at ? `, written at ${cur.at}` : ''}; nothing is written`, conflict: true, record: body.key, base: input.base, seq: cur.seq, at: cur.at }, 409);
    }
    const at = input.at || this.stamp();
    // The views read the state in sequence order; an imported message older than the newest would put it out of time order.
    if (input.at && this.state.last_at && at < this.state.last_at) return json({ error: `an event at ${at} is older than the newest (${this.state.last_at}); import in time order` }, 409);
    try {
      this.meter = { what: `${kind} ${key}`, read: 0, by: new Map() };
      this.deferred = false;
      const answer = this.ctx.storage.transactionSync(() => {
        const seq = this.next({ key, at, kind, actor, body: kept });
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

  // The merge command's one request (`p4 merge`; the owner's design of 14 Dec 2026: the notice is written with the merge, so no
  // merge is ever recorded without its notice): { key, pr, module, line (the job's branch), notices: [{ module, provider,
  // items, line }], left (the modules the merge took out of the module list) }. In one transaction: the merge and its notices
  // recorded (reducer.mjs `merge.recorded`), the job's uses rows and interface record made the module's current ones, and of
  // each module that left the list its uses rows, interface records, notices and module row deleted. All of it, or none. Sent again (its answer lost, or a
  // re-run of the merge once GitHub merged), a duplicate. Answers { seq, at, duplicate, notices: [{ module, job }] } (the
  // open job each notice went on, or none: it waits to be tried).
  mergeRecord(role, input) {
    const { key, pr, module, line = null, notices = [], left = [] } = input || {};
    if (typeof key !== 'string' || key.length < 8 || key.length > 200) return json({ error: 'an idempotency key of 8 to 200 characters is needed' }, 400);
    if (this.form !== 'rows') return json({ error: this.form === 'moving' ? MOVING : AS_SETS }, 409);
    const body = { pr, module, notices, ...(Array.isArray(left) && left.length ? { left } : {}) };
    try { validate('merge.recorded', body); } catch (e) { return json({ error: e.message }, 400); }
    if (JSON.stringify(body).length > MAX_RECORD) return json({ error: `the notices are over ${MAX_RECORD} characters` }, 413);
    if (repeated(this.state, { key, kind: 'merge.recorded', body })) return json({ seq: this.state.seq, at: this.state.last_at, duplicate: true, notices: [] });
    try {
      return this.ctx.storage.transactionSync(() => {
        const at = this.stamp();
        const seq = this.next({ key, at, kind: 'merge.recorded', actor: null, body });
        if (typeof line === 'string' && line) { usesMerge(this.q, { line }); ifaceMerge(this.q, module, line); }
        for (const m of body.left || []) { usesGone(this.q, m); ifaceGone(this.q, m); }
        this.saveSnapshot();
        const placed = notices.map((n) => ({ module: n.module, job: this.state.notices[`${n.module}|${n.provider}|${pr}`]?.job ?? null }));
        return json({ seq, at, duplicate: false, notices: placed }, 201);
      });
    } catch (e) {
      this.load();
      return json({ error: `not recorded: ${e.message}` }, 500);
    }
  }

  // One push to the repository `slug`: granted (and recorded at the object's now) where fewer than PUSH_CAP were granted
  // in the last PUSH_WINDOW, else refused with the time the oldest grant ages out. Nothing here awaits, so the count and the
  // grant are one step no other request can enter. Only an import key may give `now` (as only it may give an event its
  // time), for tests and replays; grants older than a window are pruned by the real clock, so a given time cannot erase
  // the live window.
  pushLease(role, input) {
    const { slug, now: given } = input || {};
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
    this.sql.exec('INSERT INTO push_leases (slug, at) VALUES (?, ?)', slug, now);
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
    if (REMOVED.has(`${req.method} ${url.pathname}`)) return json({ error: `${req.method} ${url.pathname} is removed (the store keeps no log; ARCH converts an older store with p4 state convert)` }, 410);
    const s = this.state;
    // A GET only renders a view: its reads of the state need no writing (staterows.mjs); no GET below awaits, so the switch is
    // back on before any other request runs.
    const view = req.method === 'GET';
    if (view) this.rows.recording = false;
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
        case 'POST /merge': return this.mergeRecord(role, await input());
        // the notices not yet dealt with (notices.mjs): all, a module's, a job's, or those waiting to be tried
        case 'GET /notices': return json(noticesQuery(this.state, { module: q.module || null, job: q.job || null, waiting: ['on', '1', 'true'].includes(q.waiting) }));
        // a module's interface record, current (line '') or a job branch's, with the items the job changes against the current
        case 'GET /iface': return json(ifaceQuery(this.q, { module: q.module, line: q.line || '' }));
        case 'POST /iface/put': { const b = await input(); return json(this.ctx.storage.transactionSync(() => ifacePut(this.q, b))); }
        case 'POST /push-lease': return this.pushLease(role, await input());
        case 'POST /write-lease': return this.writeLease(role, await input());
        case 'POST /write-pool/reserve': return this.setWriteReserve(await input());
        case 'GET /write-pool': return json(this.writePool(q.at !== undefined ? Number(q.at) : undefined));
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
        // the tool interface's source no other view carries: what depends on what
        case 'GET /depends': return json(depends(s, { module: q.module || null, now }));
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
          return json({ ...usesIndex(this.state), form: 'sets' });
        }
        // One job's notices as the store holds them (notices.mjs jobNoticesQuery; the tool's jobView).
        case 'GET /job-notices': return json(jobNoticesQuery(this.state, { pr: q.pr }));
        case 'GET /uses/rows': if (this.form !== 'sets') return json({ error: AS_ROWS }, 410); return json(usesRowsQuery(this.q, this.state, { names: q.names, items: q.items, under: q.under, kinds: q.kinds, hands: q.hands, after: q.after, limit: q.limit, cap: q.cap }));
        case 'GET /uses/module': {
          if (this.form === 'moving') return json({ error: MOVING }, 503);
          if (this.form === 'keyed') return json({ error: AS_SETS }, 409);
          if (this.form === 'rows') return json(usesModuleOld(this.q, { modules: q.modules, after: q.after, cap: q.cap, ids: q.ids, branch: q.branch || null }));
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
          const fn = { 'POST /uses/put': usesPut, 'POST /uses/merge': usesMerge, 'POST /uses/close': (q2, b) => { ifaceClose(q2, b?.line); return usesClose(q2, b); } }[`${req.method} ${url.pathname}`];
          return json(this.ctx.storage.transactionSync(() => fn(this.q, body)));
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
          // ?versions=on: each record with its version (seq, at), for a writer that sends it back as its write's base
          if (['on', '1', 'true'].includes(q.versions)) return json({ versions: 1, records: Object.fromEntries(this.sql.exec('SELECT key, data, seq, at FROM records').toArray().map((r) => [r.key, { data: JSON.parse(r.data), seq: r.seq, at: r.at }])) });
          return json(Object.fromEntries(this.sql.exec('SELECT key, data FROM records').toArray().map((r) => [r.key, JSON.parse(r.data)])));
        }
        case 'GET /state': return json(s);
        case 'GET /stats': {
          // `seq`: the messages taken; `state`: the state's rows, what is kept and what was written since the object loaded (the
          // built-in metrics); db_bytes, the database's size; `log`: an older object's log, until ARCH's step has emptied it
          return json({ seq: this.state.seq, reducer: REDUCER_VERSION, loaded: this.loaded, db_bytes: this.ctx.storage.sql.databaseSize,
            state: this.rows.stats(),
            uses: { form: this.form },
            log: this.logStatus() });
        }
        // ARCH's one conversion after the version move (`p4 state convert`); answers where it stands
        case 'POST /convert': {
          const out = this.convertStart();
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
