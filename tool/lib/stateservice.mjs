// The tool's client for the Cloudflare state service (design part 3 §3, "Coexistence with today's GitHub shared state").
// The tool's commands are synchronous (tool/lib/state.mjs and github.mjs run spawnSync), so these are too: each call runs
// the service's own short child process (service/lib/sync-call.mjs, reused unchanged), as service/lib/client.mjs's
// connectSync does. The functions keep the shapes state.mjs hands back, so the call sites are the same whichever backend
// is in force (recordstore.mjs chooses). The transport is injectable so tests drive it with no network or child.
import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Fail, fail, sleep } from './util.mjs';
import { flushSpool } from './spool.mjs';
import { count } from './times.mjs';

const sha256hex = (text) => createHash('sha256').update(text).digest('hex');
// The service's own one-call child: reads {url, key, method, body, timeoutMs} on stdin, prints {status, body}, and adds
// the Bearer header itself. Reused, never duplicated; nothing under service/ is changed.
const CHILD = fileURLToPath(new URL('../../service/lib/sync-call.mjs', import.meta.url));

// The service's base URL and the product name, from the config or the environment. Every route is /p/<product>/..., so a
// url with no product cannot be addressed: that is a plain failure, not a silent fall-through.
export function base(cfg) {
  const url = cfg?.state?.url || process.env.P4_STATE_URL || null;
  const product = cfg?.state?.product || process.env.P4_PRODUCT || null;
  if (url && !product) fail('process.json names state.url but no product; name state.product (or set P4_PRODUCT)');
  return { url, product };
}

// One synchronous request to the service, through the child. The bearer key is the environment's; in production the proxy
// injects the real one, so the placeholder here is correct (design part 3 §3, "Identity"). For that injection to happen the
// child's request must go through the session's HTTPS proxy — and Node's built-in fetch (which the child uses) ignores
// HTTPS_PROXY unless NODE_USE_ENV_PROXY=1 is set, so the child is spawned with it. NO_PROXY already excludes localhost, so a
// local/dev service and the tests (which run the Worker on localhost through miniflare) stay direct and unaffected; only a
// real remote host is proxied. NODE_EXTRA_CA_CERTS is inherited, so the re-terminated TLS verifies. A dead child or a
// non-2xx answer is a plain failure with what it said.
// A read (GET) that finds the store not answering is asked again after short waits before it fails: one heavy request can
// hold the product's store busy, or reset it, for tens of seconds (civicsmith, 9 Dec 18:44Z: one call ran 35 s, then 16
// failed), and a read changes nothing, so asking again is safe. A write keeps its own handling (sendPatiently, the spool).
export const READ_WAITS = [2000, 5000, 10000, 20000];
export function syncCall(cfg, path, opts = {}) {
  if ((opts.method || 'GET') !== 'GET') return syncCallOnce(cfg, path, opts);
  for (let i = 0; ; i += 1) {
    try { return syncCallOnce(cfg, path, opts); } catch (e) {
      if (!e?.unreachable || i >= READ_WAITS.length) throw e;
      sleep(READ_WAITS[i]);
    }
  }
}

// The most of an answer a call reads (`maxBuffer` to change it). A page of events or the whole state passes 1 MB, spawnSync's
// default, on a product of civicsmith's size (ENOBUFS, 7 Dec). An answer larger still is a plain failure naming the size: the
// store did answer, so it is not unreachable, and asking again would read the same answer.
export const ANSWER_MAX = 1 << 28;
function syncCallOnce(cfg, path, { method = 'GET', body, timeoutMs = 3000, key, maxBuffer = ANSWER_MAX } = {}) {
  const url = base(cfg).url.replace(/\/$/, '') + path;
  const p = spawnSync(process.execPath, [CHILD], {
    input: JSON.stringify({ url, key: key || process.env.P4_STATE_KEY || 'x', method, body, timeoutMs }),
    encoding: 'utf8', timeout: timeoutMs + 2000, maxBuffer,
    env: { ...process.env, NODE_USE_ENV_PROXY: '1', NODE_NO_WARNINGS: '1' },
  });
  count('bytes', p.stdout?.length ?? 0);
  if (p.error?.code === 'ENOBUFS') fail(`the state service's answer to ${method} ${path.split('?')[0]} was larger than ${maxBuffer} bytes, the most this tool reads of one answer`);
  // "Did not answer" means the service is unreachable (a dead child, a timeout). An HTTP status is the service answering — a
  // refusal (4xx) is a plain failure; a server error (5xx) or a "too many requests" (429) is the service not taking the event
  // now, so it is unreachable too (the second audit of 7 Dec, finding 8): the command's fact is not recorded, and it fails.
  if (p.status !== 0) throw unreachable(`the state service did not answer: ${(p.stderr || p.error?.message || '').trim().slice(0, 300)}`);
  let out;
  try { out = JSON.parse(p.stdout); } catch { throw unreachable(`the state service gave no answer: ${String(p.stdout).trim().slice(0, 300)}`); }
  if (out.status >= 500 || out.status === 429) throw unreachable(`the state service answered ${out.status}${out.body?.error ? `: ${out.body.error}` : ''}; try again later`);
  if (out.status >= 400) {
    // the refusal keeps its status and answer, so a caller can tell a record write's conflict (409, `conflict`) from any other
    const e = new Fail(`the state service answered ${out.status}${out.body?.error ? `: ${out.body.error}` : ''}`);
    e.status = out.status;
    e.body = out.body;
    throw e;
  }
  return out.body;
}

// A failure that means the service could not be reached (not that it refused): the command's fact is not recorded.
function unreachable(msg) {
  const e = new Fail(msg);
  e.unreachable = true;
  return e;
}

// A command fails if its fact is not recorded, so in a store outage work pauses rather than goes on unrecorded (build-plan
// redesign decision 6; this replaces the outage spool). The one plain line: what the command did on GitHub (`did`, if
// anything), which fact the store did not take, and — where the store could not be reached — to run the command again, which
// sends the same fact under the same key (the store takes it, or answers duplicate). `notRecorded` marks the failure so a
// caller can tell a fact owed from any other failure.
export function notRecorded(what, e, did = null) {
  const lead = did ? `${did}, but the store` : 'the store';
  const why = String(e?.message || e).replace(/; try again later$/, '').slice(0, 200);
  const err = new Fail(e?.unreachable
    ? `${lead} did not record ${what} (${why}); run the same command again once the store answers`
    : `${lead} refused ${what} (${why})`);
  if (e?.unreachable) err.notRecorded = true;
  return err;
}

// Sends one event on the live write path. First a best-effort flush of any events an older tool version spooled on this
// machine (spool.mjs flushSpool: oldest first, a refused one set aside), so no fact already spooled is lost; then this one.
// Nothing new is spooled (decision 6): an outage or a refusal throws, for the caller to name the fact (notRecorded).
export function serviceSend(cfg, event, { call = syncCall, key } = {}) {
  const { product } = base(cfg);
  flushSpool(product, (ev) => serviceAppend(cfg, ev, { call, key }));
  return serviceAppend(cfg, event, { call, key });
}

// A uses send that recovers from a timeout (the owner's ask of 9 Dec: catch it, do not give up): the store can take longer
// than a small call's 3 s over a large uses set or a merge of a branch's sets. Each event goes under its natural key, so one
// that timed out, which the store may have taken, is sent again and collapses as a duplicate where it was. Each try is given
// USES_SEND_TIMEOUT; the waits between tries (`wait`, injectable) total 75 s; only then is the store unreachable.
export const USES_SEND_TIMEOUT = 60000;
export const SEND_WAITS = [5000, 10000, 20000, 40000];
export function sendPatiently(cfg, event, { call = syncCall, wait = sleep } = {}) {
  const patient = (c, path, o) => call(c, path, { ...o, timeoutMs: USES_SEND_TIMEOUT });
  for (let i = 0; ; i += 1) {
    try { return serviceSend(cfg, event, { call: patient }); } catch (e) {
      if (!e?.unreachable || i >= SEND_WAITS.length) throw e;
      wait(SEND_WAITS[i]);
    }
  }
}

// Every record, in the shape state.mjs's readAll hands back (key -> { id, data, words, more, body, bodies }), so the call
// sites are unchanged. The service persists only the event's `data`, so the whole record (its data and its plain words)
// is packed into that one value and unpacked here. The service has no issue, so `issue` is null; recordstore.mjs puts its
// own sentinel in its place.
const VERSIONS = Symbol('the store told each record\'s version');
/** Whether the read that gave `records` came with versions: a record it lacks is then known unwritten (version 0). */
export const versionsTold = (records) => !!records?.[VERSIONS];
export function serviceReadRecords(cfg, { call = syncCall } = {}) {
  const { product } = base(cfg);
  // Asked with each record's version (worker.js GET /records?versions=on: { versions: 1, records: { <key>: { data, seq, at,
  // by } } }), which a write sends back as its base (serviceWriteRecord). A store from before versions ignores the question
  // and answers the records alone; they then carry no `seq`, and a write made from them names no base, as before.
  const got = call(cfg, `/p/${product}/records?versions=on`, { method: 'GET' }) || {};
  const versioned = got.versions === 1 && got.records && typeof got.records === 'object';
  const records = {};
  for (const [name, entry] of Object.entries(versioned ? got.records : got)) {
    const stored = versioned ? entry?.data : entry;
    records[name] = { id: null, data: stored?.data ?? {}, words: stored?.words ?? '', more: {}, body: null, bodies: {} };
    if (versioned) Object.assign(records[name], { seq: entry.seq, at: entry.at ?? null, by: entry.by ?? null });
  }
  if (versioned) Object.defineProperty(records, VERSIONS, { value: true }); // not a record: it rides the read, unlisted
  return { issue: null, records };
}

// Writes one record as a record.put event. The stored value is the whole record { data, words }, which the merged service
// keeps under the record's key unchanged. Returns that value.
// With the record as the command read it (`prev`, an update): a value the same as that is not written again, as on the
// GitHub backend (the owner's decision K1); any other value goes as a fresh event under a key of its own, so a record can
// return to a value it held before (a stop lifted, set and lifted again; a standing note removed, leaving an earlier list).
// A key made from the content alone folded such a write into the earlier event, so the service wrote nothing while the tool
// said it wrote (civicsmith's lift, 4 Dec 2026). Without `prev` (making the records, serviceCreate) the key stays the content
// hash, so a second run collapses to duplicates. A write the store does not take fails the command (decision 6): a re-run
// reads the store's copy again, so it writes the record where the store lacks it and writes nothing where it holds it.
// With `base` (the record's seq as the writer read it; 0 where it read none), the store takes the write only where the record
// is still at that version; where it has moved on it answers 409 with `conflict` and writes nothing, and this throws a failure
// carrying that answer as `conflict` ({ record, base, seq, at, by }), for the caller to read the record again and make its
// change to that copy (recordstore.mjs update; state write). `took` is handed the store's answer ({ seq, at }) of a write made.
export function serviceWriteRecord(cfg, key, data, words = '', { call = syncCall, prev, did = null, base: from = null, took = null } = {}) {
  const value = { data, words };
  const hash = sha256hex(JSON.stringify(value));
  if (prev && sha256hex(JSON.stringify({ data: prev.data ?? {}, words: prev.words ?? '' })) === hash) return value;
  const id = prev ? `record.put:${key}:${hash}:${randomUUID()}` : `record.put:${key}:${hash}`;
  try {
    const answer = serviceSend(cfg, { key: id, kind: 'record.put', body: { key, data: value }, ...(from != null ? { base: from } : {}) }, { call });
    if (took) took(answer || {});
  } catch (e) {
    if (e?.status === 409 && e.body?.conflict) {
      const err = new Fail(`the ${key} record changed since it was read${changedBy(e.body)}; nothing is written`);
      err.conflict = e.body;
      throw err;
    }
    throw notRecorded(`the ${key} record`, e, did);
  }
  return value;
}

/** " (by <who> at <time>)" of a record's present version, as far as the store says; '' where it says neither. */
export const changedBy = (v) => { const w = [v?.by ? `by ${v.by}` : '', v?.at ? `at ${v.at}` : ''].filter(Boolean).join(' '); return w ? ` (${w})` : ''; };

// Makes each record once, empty, idempotently (a second run collapses to duplicates). Returns the records as the service
// now holds them, in readAll's shape.
export function serviceCreate(cfg, keys, { call = syncCall } = {}) {
  for (const key of keys) serviceWriteRecord(cfg, key, {}, '', { call });
  return serviceReadRecords(cfg, { call }).records;
}

// Sends one event to the service under an explicit idempotency key (POST /events). A replay (import, reconcile, a
// leftover spool) may carry the event's own time as `at`, which the service honours only for the import key; the import key
// is passed as `key` here (the tool's P4_STATE_IMPORT_KEY, else P4_STATE_KEY). Returns the service's answer
// ({ seq, at, duplicate }); a 4xx (a key reused for a different body, 409) throws, as syncCall does.
export function serviceAppend(cfg, { key, kind, body = {}, actor = null, at = null, base: from = null }, { call = syncCall, key: bearer } = {}) {
  const { product } = base(cfg);
  const ev = { key, kind, body, actor, ...(at ? { at } : {}), ...(from != null ? { base: from } : {}) };
  return call(cfg, `/p/${product}/events`, { method: 'POST', body: ev, key: bearer });
}

// One derived view from the service (GET /p/<product>/<view>), with query params. The views are pure functions of the
// folded event log (service/src/views.mjs): brief, next, owed, anomalies, merge-queue, stats, state. This reads; it never
// writes, so an outage is a plain failure (no spool) — a report is re-run, not held. The transport is injectable as every
// service call is. A boolean param is sent as `on` (the service reads y as on/1/true) and a false/null/undefined param is
// left off.
export function serviceView(cfg, view, params = {}, { call = syncCall, timeoutMs } = {}) {
  const { product } = base(cfg);
  const q = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== false && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v === true ? 'on' : v)}`)
    .join('&');
  count('requests'); // only counted, for a timed run's block (times.mjs)
  return call(cfg, `/p/${product}/${view}${q ? `?${q}` : ''}`, { method: 'GET', ...(timeoutMs ? { timeoutMs } : {}) });
}

// Asks the product's state service for one push to the repository `slug` (POST /p/<product>/push-lease): the service hands
// out GitHub's six pushes a minute to one repository across every machine of the product, race-free (pace.mjs, option B
// of the pacer redesign). Answers { go: true, ... } or { go: false, retryAt, waitMs, ... }. A push waits on it, so the
// timeout is short: a slow or absent service throws, and pace.mjs falls back to the role's static share. Never spooled.
export const PUSH_LEASE_TIMEOUT = 2000;
export function servicePushLease(cfg, slug, role, { call = syncCall, session = null } = {}) {
  const { product } = base(cfg);
  return call(cfg, `/p/${product}/push-lease`, { method: 'POST', body: { slug, role, ...(session ? { session } : {}) }, timeoutMs: PUSH_LEASE_TIMEOUT });
}

// Asks the product's state service for one content write to GitHub (POST /p/<product>/write-lease): the service counts every
// real content write of the product's machines against GitHub's 500 an hour and 80 a minute (95%, less PROCESS's own share: 447 and 71), race-free
// (pace.mjs, P1 of the pacer review of 11 Dec 2026). Answers { go: true, ... } or { go: false, retryAt, waitMs, ... }. Every
// write waits on it, so the timeout is as short as a push lease's: a slow or absent service throws, and pace.mjs falls back to
// the role's shares. Never spooled.
export const WRITE_LEASE_TIMEOUT = PUSH_LEASE_TIMEOUT;
export function serviceWriteLease(cfg, role, { call = syncCall, session = null } = {}) {
  const { product } = base(cfg);
  return call(cfg, `/p/${product}/write-lease`, { method: 'POST', body: { kind: 'write', role, ...(session ? { session } : {}) }, timeoutMs: WRITE_LEASE_TIMEOUT });
}

// The product's write pool as the service holds it (GET /p/<product>/write-pool): each window's cap, used and left, ARCH's
// reserve, and the hour's writes by role and by session. A read.
export function serviceWritePool(cfg, { call = syncCall } = {}) {
  const { product } = base(cfg);
  return call(cfg, `/p/${product}/write-pool`, { method: 'GET' });
}

// Sets ARCH's reserve of the hour (POST /p/<product>/write-pool/reserve): `count` of the hour's writes held back for ARCH's
// own, so the other roles wait first as the pool nears its limit. Pacing, not a fact: no event, never spooled; a store that
// does not answer fails the command.
export function serviceSetWriteReserve(cfg, count, role, { call = syncCall, session = null } = {}) {
  const { product } = base(cfg);
  return call(cfg, `/p/${product}/write-pool/reserve`, { method: 'POST', body: { for: 'arch', count, role, ...(session ? { session } : {}) } });
}

// The whole event log, oldest first, read a page at a time (the service returns events with seq above `after`, at most
// `limit`). Used by migration to export the log and to replay it; it reads, never writes. A page of large events can be
// more than the service can answer at once (civicsmith's uses slices, 9 Dec: 1,000 from seq 7,000 failed with the Worker's
// error 1101; 250 came back, 9 MB), so a page the service fails on, or does not answer, is asked again at half the size,
// down to one event, and the size doubles back after three pages in a row answer; each page is given PAGE_TIMEOUT. The
// service also cuts a page short by its bytes (worker.js eventsPage), so a page shorter than asked is not the log's end: the
// log is read on until a page comes back empty.
export const PAGE_TIMEOUT = 60000;
export function serviceEvents(cfg, { call = syncCall, limit = 1000 } = {}) {
  const { product } = base(cfg);
  const out = [];
  let after = 0;
  let size = limit;
  let run = 0;
  for (;;) {
    let page;
    try {
      page = call(cfg, `/p/${product}/events?after=${after}&limit=${size}&bytes=on`, { method: 'GET', timeoutMs: PAGE_TIMEOUT }) || [];
    } catch (e) {
      if (!e?.unreachable || size === 1) throw e;
      size = Math.max(1, Math.floor(size / 2));
      run = 0;
      continue;
    }
    if (!page.length) break;
    out.push(...page);
    after = page[page.length - 1].seq;
    if ((run += 1) >= 3) { size = Math.min(limit, size * 2); run = 0; }
  }
  return out;
}
