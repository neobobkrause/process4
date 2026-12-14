// The folded state kept as many small rows, each written only when an event changes it (the build-management design of
// 9 Dec 2026, build step (i): "the store done right"). Before this the object wrote the whole folded state, one JSON row, after
// every event: on civicsmith about 731 KB rewritten per event, and growing with the product.
//
// What is kept where, all in one table `state_rows (part, key, ord, v)`:
//  - each entry of a growing map (MAPS: jobs, modules, sessions, the uses index, ...) is its own row, part `map:<path>`, key the
//    entry's key, `ord` its place among the map's keys (JavaScript keeps insertion order, and a view may read it, so a reload
//    gives the keys back in the same order);
//  - everything else, small and bounded (the charter, the stop, the round, the plan, the owner's newest words, ...), one row,
//    `core`.
//
// How a change is found without serialising the whole state: each map is wrapped in a Proxy that records the keys an event
// reads, writes or deletes (a nested change is always reached through a read of its key). At a flush, each recorded key's
// entry is serialised and compared with the last text written for it, and written only where it differs. A map replaced
// wholesale (the fold assigning a new object) is rewritten whole. The core is serialised (it is small) and written where it
// differs.
//
// Reads that only render a view need no recording: the object turns recording off while it answers a GET (`quiet`).
// Writes are recorded whatever the switch.
//
// Metrics are built in (the owner's 9 Dec direction: build it efficient, measure on request): rows and bytes written and
// deleted, by flush and in total since the object loaded, read through GET /stats. A Worker's clock does not move while code
// runs, so time is not measured; rows written is the unit a Durable Object's storage is charged in.

// The growing maps, by path in the folded state. Everything else in the state is the core.
// (A part an older Worker kept as rows that is not named here is not read; ARCH's step deletes its rows: LEFT_PARTS.)
export const MAPS = ['jobs', 'modules', 'sessions', 'uses_index', 'uses_pending', 'archive_owed', 'slot_holders',
  // made by the fold when first needed (s.x ||= {}): a branch's uses sets, the modules flagged stale
  'uses_branch', 'uses_stale', 'notices'];

/**
 * What an older Worker kept that nothing reads any more: the state's keys (not read back) and the row parts and tables ARCH's
 * conversion (`p4 state convert`, worker.js leftovers) deletes.
 */
export const LEFT_KEYS = new Set(['meta_queue', 'pre_opened', 'charter_log', 'scope_log', 'hooks', 'records', 'uses_projected', 'effects_log', 'history', 'iface', 'notice_carried',
  'uses_past', 'notices_owed', 'notice_reasons', 'notice_answered', 'gone']);
export const LEFT_PARTS = ['map:meta_queue', 'map:pre_opened', 'map:records', 'map:uses_projected', 'map:history.why', 'map:history.merges', 'map:iface', 'map:notice_carried', 'list:effects_log', 'rounds',
  'map:notices_owed', 'map:uses_past', 'map:notice_reasons', 'map:notice_answered'];
export const LEFT_PART_PREFIX = 'list:moves.';

const getPath = (s, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), s);
function setPath(s, path, v) {
  const ks = path.split('.');
  const last = ks.pop();
  const o = ks.reduce((x, k) => x[k], s);
  o[last] = v;
}
const isObj = (v) => v !== null && typeof v === 'object';

export class StateRows {
  /** `q(text, ...params)` runs one statement and returns its rows (the object's `this.q`; node:sqlite in the tests). */
  constructor(q) {
    this.q = q;
    q('CREATE TABLE IF NOT EXISTS state_rows (part TEXT NOT NULL, key TEXT NOT NULL, ord INTEGER NOT NULL, v TEXT NOT NULL, PRIMARY KEY (part, key))');
    q('CREATE INDEX IF NOT EXISTS state_rows_part_ord ON state_rows (part, ord)');
    this.recording = true;
    this.total = { flushes: 0, rows: 0, deleted: 0, bytes: 0 };
    this.last = null;
    this.reset();
  }

  reset() {
    this.maps = new Map();      // path -> { proxy, target, cache: Map(key -> text), n, touched: Set, deleted: Set }
    this.core = null;
    this.state = null;
  }

  /** The kept state, put together again and attached (its maps wrapped), or null where none is kept. */
  read() {
    this.reset();
    const coreRow = this.q("SELECT v FROM state_rows WHERE part = 'core'")[0];
    if (!coreRow) return null;
    const core = JSON.parse(coreRow.v);
    const parts = new Map();
    for (const r of this.q("SELECT part, key, ord, v FROM state_rows WHERE part <> 'core' ORDER BY part, ord")) {
      if (!parts.has(r.part)) parts.set(r.part, []);
      parts.get(r.part).push(r);
    }
    // the core names which parts are kept as rows (`rows`); a part that was not an object or list stands in the core itself
    const rows = new Set(core.rows);
    const s = {};
    for (const k of core.order) if (!LEFT_KEYS.has(k)) s[k] = rows.has(k) ? {} : core.vals[k];
    for (const path of MAPS) {
      if (!rows.has(path)) continue;
      const obj = getPath(s, path);
      const m = this.mapEntry(path);
      for (const r of parts.get(`map:${path}`) || []) { obj[r.key] = JSON.parse(r.v); m.cache.set(r.key, r.v); m.n = Math.max(m.n, r.ord); }
    }
    this.core = coreRow.v;
    this.attach(s);
    // a map the core still holds (kept before it was a row part): unwrapped, so the next flush writes it whole as rows
    for (const path of MAPS) {
      const m = this.maps.get(path);
      if (rows.has(path) || !m?.proxy) continue;
      setPath(s, path, m.target);
      m.proxy = null; m.target = null;
    }
    return s;
  }

  mapEntry(path) {
    if (!this.maps.has(path)) this.maps.set(path, { proxy: null, target: null, cache: new Map(), n: 0, touched: new Set(), deleted: new Set() });
    return this.maps.get(path);
  }

  // Wrap each growing map of `s` in a recording Proxy (in place): the state the object folds into from here on.
  attach(s) {
    this.state = s;
    for (const path of MAPS) {
      const target = getPath(s, path);
      if (!isObj(target) || Array.isArray(target)) continue;
      const m = this.mapEntry(path);
      m.target = target;
      m.proxy = new Proxy(target, this.handler(m));
      setPath(s, path, m.proxy);
    }
  }

  handler(m) {
    const self = this;
    return {
      get(t, k, r) { if (self.recording && typeof k === 'string') m.touched.add(k); return Reflect.get(t, k, r); },
      set(t, k, v, r) { if (typeof k === 'string') m.touched.add(k); return Reflect.set(t, k, v, r); },
      defineProperty(t, k, d) { if (typeof k === 'string') m.touched.add(k); return Reflect.defineProperty(t, k, d); },
      deleteProperty(t, k) { if (typeof k === 'string') { m.touched.add(k); m.deleted.add(k); } return Reflect.deleteProperty(t, k); },
    };
  }

  /** Run `fn` with reads unrecorded (a view): what it only reads needs no writing. */
  quiet(fn) {
    const was = this.recording;
    this.recording = false;
    try { return fn(); } finally { this.recording = was; }
  }

  /** Every row afresh from `s` (a new object's empty state), then attached. */
  writeAll(s) {
    this.q('DELETE FROM state_rows');
    this.reset();
    this.counts = { rows: 0, deleted: 0, bytes: 0 };
    for (const path of MAPS) {
      const obj = getPath(s, path);
      if (!isObj(obj) || Array.isArray(obj)) continue;
      const m = this.mapEntry(path);
      for (const k of Object.keys(obj)) this.put(m, `map:${path}`, k, ++m.n, JSON.stringify(obj[k]));
    }
    this.attach(s);
    this.flushCore(s);
    return this.done();
  }

  /** What the events since the last flush changed, written. Returns the flush's counts. */
  flush() {
    const s = this.state;
    this.counts = { rows: 0, deleted: 0, bytes: 0 };
    for (const path of MAPS) {
      const m = this.mapEntry(path);
      const cur = getPath(s, path);
      if (cur !== m.proxy) {
        // replaced (or newly made) wholesale: the part afresh
        this.del(`map:${path}`);
        m.cache.clear(); m.n = 0; m.touched.clear(); m.deleted.clear();
        if (isObj(cur) && !Array.isArray(cur)) {
          for (const k of Object.keys(cur)) this.put(m, `map:${path}`, k, ++m.n, JSON.stringify(cur[k]));
          m.target = cur;
          m.proxy = new Proxy(cur, this.handler(m));
          setPath(s, path, m.proxy);
        } else { m.target = null; m.proxy = null; }
        continue;
      }
      for (const k of m.touched) {
        if (Object.hasOwn(m.target, k) && m.target[k] !== undefined) {
          const text = JSON.stringify(m.target[k]);
          if (!m.cache.has(k) || m.deleted.has(k)) {
            this.del(`map:${path}`, k);
            this.put(m, `map:${path}`, k, ++m.n, text);
          } else if (m.cache.get(k) !== text) {
            this.q('UPDATE state_rows SET v = ? WHERE part = ? AND key = ?', text, `map:${path}`, k);
            m.cache.set(k, text);
            this.counts.rows += 1; this.counts.bytes += text.length;
          }
        } else if (m.cache.has(k)) {
          this.del(`map:${path}`, k);
          m.cache.delete(k);
        }
      }
      m.touched.clear(); m.deleted.clear();
    }
    this.flushCore(s);
    return this.done();
  }

  put(m, part, key, ord, text) {
    this.q('INSERT INTO state_rows (part, key, ord, v) VALUES (?, ?, ?, ?) ON CONFLICT(part, key) DO UPDATE SET ord = excluded.ord, v = excluded.v', part, key, ord, text);
    if (m) m.cache.set(key, text);
    this.counts.rows += 1; this.counts.bytes += text.length;
  }

  del(part, key) {
    const n = key === undefined
      ? this.q('DELETE FROM state_rows WHERE part = ? RETURNING 1 AS x', part).length
      : this.q('DELETE FROM state_rows WHERE part = ? AND key = ? RETURNING 1 AS x', part, key).length;
    this.counts.deleted += n;
  }

  // The core: every top-level value but the parts kept as rows, with the order of the keys, and which parts are rows (a map
  // that is not an object where it stands is kept in the core as it is).
  flushCore(s) {
    const rows = this.rowParts(s);
    const vals = {};
    for (const k of Object.keys(s)) if (!rows.includes(k)) vals[k] = s[k];
    const core = { order: Object.keys(s), rows, vals };
    const text = JSON.stringify(core);
    if (text !== this.core) { this.put(null, 'core', '', 0, text); this.core = text; }
  }

  rowParts(s) {
    return MAPS.filter((p) => isObj(getPath(s, p)) && !Array.isArray(getPath(s, p)));
  }

  done() {
    const c = this.counts;
    this.total.flushes += 1; this.total.rows += c.rows; this.total.deleted += c.deleted; this.total.bytes += c.bytes;
    this.last = c;
    return c;
  }

  /** The metrics: what is kept, and what was written since the object loaded. */
  stats() {
    const kept = this.q('SELECT COUNT(*) AS rows, COALESCE(SUM(LENGTH(v)), 0) AS bytes FROM state_rows')[0];
    return { kept, written: { ...this.total }, last: this.last };
  }
}
