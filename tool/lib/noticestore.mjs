// A notice's full reasons in the store (the owner's decision of 10 Dec 2026; service/src/noticereasons.mjs for how the store
// keeps them). The unit is one set for each (merged pull request, provider, told module): the told module's reasons for that
// notice, whole and in order, never cut or collapsed for size. A set is the JSON of the reasons array, cut into pieces that
// each fit one event (a single reason can hold megabytes, so the cut is by characters, not by reason), sent as
// `notice.reasons {pr, provider, module, digest, part, of, count, bytes, text}` under the key
// `notice.reasons:<pr>:<provider>:<module>:<digest16>:<part>-<of>`, so a run made again collapses on its keys.
//
// The store form (where the store's caps say `notice_reasons`): `notify` sends the sets before it writes anything on GitHub
// (sendReasons); a job block and a waiting-work entry then name a notice's set by a pointer, { from, merged, store: true,
// reasons: <count>, digest }, and hold none of its reasons. A block holds, for each such notice, one guard reason
// (guardReason) that a tool from before the store form reads as "the whole module's tests run"; blockReasons gives every
// reader the block's reasons as one list, the guards replaced by the sets. A set that cannot be read is one `whole` reason
// in its place: more tests, never fewer. Entries and blocks in the earlier form (reasons inline, or in notice comments) are
// read as they were.
import { createHash } from 'node:crypto';
import { loadConfig } from './config.mjs';
import { earlierDigest } from './notice/anychange.mjs';
import { base, notRecorded, sendPatiently, serviceView } from './stateservice.mjs';
import { noticeSeq } from './testrecord.mjs';
import { count } from './times.mjs';
import { Fail, fail } from './util.mjs';

/** The most one piece's text takes once written as JSON (the store takes 256 KB for one event's body; the rest is its fields). */
export const PIECE_MAX = 240 * 1024;
/** The time one read of a page of pieces is given. */
export const REASONS_READ_TIMEOUT = 60000;

const sha = (x) => createHash('sha256').update(x).digest('hex');

/**
 * `text` cut into pieces, each at most `max` characters once written as a JSON string (a quote, a backslash and a control
 * character take more than one there), no surrogate pair cut in two. One piece at least (an empty text: one empty piece).
 */
export function pieces(text, max = PIECE_MAX) {
  const out = [];
  let start = 0;
  let cost = 0;
  const n = text.length;
  for (let i = 0; i < n;) {
    const c = text.charCodeAt(i);
    let w = 1;
    let len = 1;
    if (c === 34 || c === 92) w = 2;
    else if (c < 32) w = c === 8 || c === 9 || c === 10 || c === 12 || c === 13 ? 2 : 6;
    else if (c >= 0xd800 && c <= 0xdfff) {
      const d = c <= 0xdbff && i + 1 < n ? text.charCodeAt(i + 1) : 0;
      if (d >= 0xdc00 && d <= 0xdfff) { w = 2; len = 2; } else w = 6; // a lone surrogate is written as \udXXX
    }
    if (cost + w > max && i > start) { out.push(text.slice(start, i)); start = i; cost = 0; }
    cost += w;
    i += len;
  }
  out.push(text.slice(start));
  return out;
}

/** The key of one piece's event; where the names make it longer than the store takes (200), they go in as a digest. */
function pieceKey(pr, provider, module, digest, part, of) {
  const tail = `${digest.slice(0, 16)}:${part}-${of}`;
  const key = `notice.reasons:${pr}:${provider}:${module}:${tail}`;
  return key.length <= 160 ? key : `notice.reasons:${pr}:${sha(`${provider}:${module}`).slice(0, 32)}:${tail}`;
}

/**
 * One told module's set for a merge: { pr, provider, module, digest, of, count, bytes, events }, the events in order, each
 * { key, kind, body }. `reasons` are the told module's reasons for the notice from `provider`, as mergeNotices made them.
 */
export function reasonsSet(pr, provider, module, reasons, max = PIECE_MAX) {
  const list = Array.isArray(reasons) ? reasons : [];
  const text = JSON.stringify(list);
  const digest = sha(text);
  const cut = pieces(text, max);
  const of = cut.length;
  const head = { pr: Number(pr), provider, module, digest, of, count: list.length, bytes: text.length };
  const events = cut.map((piece, i) => ({ key: pieceKey(pr, provider, module, digest, i + 1, of), kind: 'notice.reasons', body: { pr: head.pr, provider, module, digest, part: i + 1, of, count: head.count, bytes: head.bytes, text: piece } }));
  return { ...head, events };
}

const calls = (ctx) => (ctx.serviceCall ? { call: ctx.serviceCall } : {});
const patience = (ctx) => ({ ...calls(ctx), ...(ctx.wait ? { wait: ctx.wait } : {}) });

/**
 * Whether the product's store takes a notice's reasons: its uses index says so in `caps.notice_reasons`. False with no
 * store configured, or where the store answers its index without that word (one from before them: it is sent nothing, as
 * before). Any other answer, or none, throws: a product whose store is configured never falls to the comment form because
 * the question failed.
 */
export function takesReasons(ctx, cfg = loadConfig(ctx.root) || {}) {
  const { url, product } = base(cfg);
  if (!url || !product) return false;
  const idx = serviceView(cfg, 'uses', {}, calls(ctx));
  if (!idx || typeof idx !== 'object' || Array.isArray(idx)) fail('the store\'s uses index is not an answer that says what the store takes');
  return !!idx.caps?.notice_reasons;
}

/**
 * The form of `caps.notice_answered` from which the store counts an open job's notices itself and answers GET /job-notices and
 * GET /build-states?open_job=on (process/research/notice-answer-design-12dec.md §2 to §4).
 */
export const ANSWERED_FORM = 2;

/**
 * Whether the product's store counts an open job's notices itself (`caps.notice_answered` at ANSWERED_FORM or above): `notify`
 * then edits no job block, and every reader takes a job's notices from its block and the store together (jobView). False with
 * no store configured, or a store from before (today's way, exactly). A store that does not answer throws.
 */
export function answersNotices(ctx, cfg = loadConfig(ctx.root) || {}) {
  const { url, product } = base(cfg);
  if (!url || !product) return false;
  const idx = serviceView(cfg, 'uses', {}, calls(ctx));
  if (!idx || typeof idx !== 'object' || Array.isArray(idx)) fail('the store\'s uses index is not an answer that says what the store takes');
  return Number(idx.caps?.notice_answered) >= ANSWERED_FORM;
}

// Whether the store counts a job's notices, for a reader: a store that does not answer fails the command; one that refuses
// the question, or answers it without an index, is a store from before, read as one that does not count them.
function countsOf(ctx, cfg) {
  try { return answersNotices(ctx, cfg); } catch (e) { if (e?.unreachable) throw e; return false; }
}

/** One job's notices as the store counts them (GET /job-notices): { pr, module, state, merged_at, notice_seq, notices } or { none: true }. */
export const storeJob = (ctx, cfg, pr) => serviceView(cfg, 'job-notices', { pr }, calls(ctx)) || { none: true };

const named = (x) => `${x.from}:${Number(x.merged)}`;

/**
 * A job block as every reader takes it where the store counts the job's notices (answersNotices): `notice_seq` the larger of
 * the block's and the store's, and `notices` the block's, then those the store holds for the job and the block does not name,
 * each as a pointer to its set; a pointer of the block takes the store's count and digest of the standing set, where the
 * store names one. `notify` tells an open job in the store alone, so `p4 test`, `push --notice-nothing`, `ready`, `results`,
 * `merge`, `close`, `related` and `open`'s printout read the job's notices through this. The required run's verdict, which
 * reads no store, reads the block alone. With no such store, or a block the store holds nothing for, the block as it is.
 * `job`, where given, is the store's answer read already.
 */
export function jobView(ctx, pr, data, { cfg = loadConfig(ctx.root) || {}, job = null } = {}) {
  if (!data || typeof data !== 'object') return data;
  if (!job && !countsOf(ctx, cfg)) return data;
  const j = job ?? storeJob(ctx, cfg, pr);
  const theirs = Array.isArray(j?.notices) ? j.notices : [];
  const seq = Math.max(noticeSeq(data), Number(j?.notice_seq) || 0);
  if (!theirs.length && seq === noticeSeq(data)) return data;
  const own = Array.isArray(data.notices) ? data.notices : [];
  const held = new Map(theirs.map((x) => [named(x), x]));
  const notices = own.map((x) => { const h = x?.store === true ? held.get(named(x)) : null; return h?.digest ? { ...x, reasons: h.reasons, digest: h.digest } : x; });
  const have = new Set(own.map(named));
  for (const x of theirs) if (!have.has(named(x))) notices.push({ from: x.from, merged: Number(x.merged), store: true, ...(x.digest ? { reasons: x.reasons, digest: x.digest } : {}) });
  return { ...data, notice_seq: seq, notices };
}

/** The heads of a merge's sets as the store holds them, by `<provider>:<module>`, and the log's newest event then. */
export function noticeHeads(ctx, pr, cfg = loadConfig(ctx.root) || {}) { return headsOf(ctx, cfg, pr); }
function headsOf(ctx, cfg, pr) {
  const a = serviceView(cfg, 'notice/reasons', { pr }, { ...calls(ctx), timeoutMs: REASONS_READ_TIMEOUT }) || {};
  return { seq: a.at_seq ?? 0, sets: new Map((a.sets || []).map((x) => [`${x.provider}:${x.module}`, x])) };
}

/**
 * Sends each told module's whole reasons for the notices of merged pull request `pr` to the store (`told`: mergeNotices'
 * { module, from, uses }), where the store takes them; before anything is written on GitHub, so nothing there ever names a
 * set the store lacks. The store is asked once what it holds of the merge: a set it holds whole is not sent again, and of
 * one that came in part only the pieces lacking are. A piece whose key the store answers as held already, though the store
 * does not count it in the set (the merge told this way, then another way, and now this way again; or the set retired), is
 * sent under a key of this run, so a retired set is held again. The store is then asked again, and every set must stand there whole with its digest. A set not recorded fails
 * the command (decision 6); run again, it sends what is lacking.
 * Answers { skipped: true } where nothing is sent (no store, or one that does not take them), else { sent, held, events, bytes,
 * sets } (sets sent, sets the store held already, events and characters of text sent, each set's count and digest). `heads`,
 * where given, is the store's answer read already (noticeHeads), so the first question is not asked again.
 *
 * A merge told before 12 Dec 2026 and told again: the store holds its sets in the earlier form of a reason of any change
 * (notice/anychange.mjs), under another digest than the same reasons give now. Such a set, whole, is the same set: it is not
 * sent again, and `sets` names it by the count and digest the store holds, so the pointers that name it (a job block, a
 * waiting-work entry, a job's carry) stand, no job's notice count rises, and the readers read the set as it is held.
 * Each event sent is counted as a request of a timed run (times.mjs).
 */
export function sendReasons(ctx, pr, told, { did = null, heads: had = null } = {}) {
  const cfg = loadConfig(ctx.root) || {};
  const list = (told || []).filter((t) => t && t.from && t.module);
  if (!list.length) return { skipped: true };
  const what = `the reasons of the notices of pull request ${pr}`;
  let takes;
  try { takes = takesReasons(ctx, cfg); } catch (e) { throw notRecorded(what, e, did); }
  if (!takes) return { skipped: true };
  const sets = list.map((t) => reasonsSet(pr, t.from, t.module, t.uses));
  const uses = new Map(list.map((t) => [`${t.from}:${t.module}`, t.uses]));
  // `sets`: each set's count and digest by `<provider>:<module>`, what a pointer to it carries
  const out = { sent: [], held: [], events: 0, bytes: 0, sets: new Map(sets.map((x) => [`${x.provider}:${x.module}`, { reasons: x.count, digest: x.digest }])) };
  const same = (h, set) => !!h && h.digest === set.digest && h.of === set.of;
  const whole = (h, set) => same(h, set) && h.complete;
  let heads;
  try { heads = had ?? headsOf(ctx, cfg, pr); } catch (e) { throw notRecorded(what, e, did); }
  for (const set of sets) {
    const name = `${set.provider}:${set.module}`;
    const h = heads.sets.get(name);
    if (whole(h, set)) { out.held.push(name); continue; }
    // the same reasons, held whole in the earlier form: a larger text of as many reasons, whose digest is worked out here
    if (h?.complete && h.digest && h.count === set.count && h.bytes > set.bytes) {
      const was = earlierDigest(uses.get(name));
      if (was.digest === h.digest && was.bytes === h.bytes) { out.sets.set(name, { reasons: h.count, digest: h.digest }); out.held.push(name); continue; }
    }
    // the pieces that have come already, of this very set where it is the one arriving (a retired set holds none: every
    // piece of it is sent again, and the store holds it again)
    const part = same(h, set) ? h : same(h?.arriving, set) ? h.arriving : null;
    const have = new Set(Array.isArray(part?.have) ? part.have : []);
    try {
      for (const ev of set.events) {
        if (have.has(ev.body.part)) continue;
        count('requests');
        const r = sendPatiently(cfg, ev, patience(ctx));
        if (r?.duplicate) { count('requests'); sendPatiently(cfg, { ...ev, key: `${ev.key}:r${heads.seq}` }, patience(ctx)); }
        out.events += 1;
        out.bytes += ev.body.text.length;
      }
    } catch (e) {
      throw notRecorded(`the reasons of the notice from ${set.provider} to ${set.module} (pull request ${pr})`, e, did);
    }
    out.sent.push(name);
  }
  if (!out.sent.length) return out;
  let now;
  try { now = headsOf(ctx, cfg, pr); } catch (e) { throw notRecorded(what, e, did); }
  const lacking = sets.filter((set) => !whole(now.sets.get(`${set.provider}:${set.module}`), set));
  if (lacking.length) {
    const e = new Fail(`the store does not hold whole ${lacking.slice(0, 5).map((s) => `the reasons from ${s.provider} to ${s.module}`).join(', ')}${lacking.length > 5 ? ` and ${lacking.length - 5} more` : ''}`);
    e.unreachable = true;
    throw notRecorded(what, e, did);
  }
  return out;
}

/**
 * One set read back whole from the store, a page of pieces at a time: the told module's reasons for the notice from
 * `provider` of merged pull request `pr`, its digest checked. Answers { reasons, digest, count, bytes, pages }, or
 * { none: true } where the store holds no set, { retired: true, digest, count } where it holds its counts only, and
 * { incomplete: true } where not every piece has come. A set whose pieces do not give its digest is a plain failure.
 */
export function readReasons(ctx, cfg, pr, provider, module) {
  let after = 0;
  let pages = 0;
  const text = [];
  let head = null;
  for (;;) {
    const a = serviceView(cfg, 'notice/reasons', { pr, provider, module, after: after || undefined }, { ...calls(ctx), timeoutMs: REASONS_READ_TIMEOUT });
    if (!a || a.none) return { none: true };
    if (a.retired) return { retired: true, digest: a.digest, count: a.count };
    if (!a.complete) return { incomplete: true };
    // a newer set made complete between two pages: read from its start
    if (head && (a.digest !== head.digest || a.of !== head.of)) { head = null; after = 0; text.length = 0; continue; }
    head = a;
    pages += 1;
    for (const p of a.parts || []) text.push(p.text);
    if (a.next == null) break;
    after = a.next;
  }
  const whole = text.join('');
  if (whole.length !== head.bytes || sha(whole) !== head.digest) fail(`the store's reasons from ${provider} to ${module} (pull request ${pr}) do not give their digest (${whole.length} of ${head.bytes} characters read)`);
  const reasons = JSON.parse(whole);
  if (!Array.isArray(reasons) || reasons.length !== head.count) fail(`the store's reasons from ${provider} to ${module} (pull request ${pr}) are not the ${head.count} it counts`);
  return { reasons, digest: head.digest, count: head.count, bytes: head.bytes, pages };
}

/**
 * The reasons `module` was told by each of `notices` ([{ from, merged }], as a job block's `notices` names them), read from
 * the store and joined in that order: the order a job block's `uses` holds them in today. A set the store does not hold
 * whole (none, not complete, retired) is a plain failure naming it; the stage that reads for a job decides what stands in
 * its place. Used by no command yet.
 */
export function reasonsOf(ctx, notices, module) {
  const cfg = loadConfig(ctx.root) || {};
  const out = [];
  for (const n of notices || []) {
    const r = readReasons(ctx, cfg, n.merged, n.from, module);
    if (!r.reasons) fail(`the store holds no whole set of the reasons from ${n.from} to ${module} (pull request ${n.merged}): ${r.none ? 'none' : r.retired ? 'retired' : 'not every piece has come'}`);
    for (const x of r.reasons) out.push(x);
  }
  return out;
}

/** The words of a guard reason: what a job block holds in place of a notice's reasons that are in the store. */
export const STORE_GUARD = 'the reasons are in the store';
/** The one inline reason a block holds for a notice whose reasons are in the store; a tool from before reads it as the whole module. */
export const guardReason = (provider) => ({ module: provider, whole: STORE_GUARD });
const isGuard = (r) => !!r && r.whole === STORE_GUARD;
/** A notice as a job block or a waiting-work entry names its set in the store. */
export const pointer = (from, merged, set) => ({ from, merged: Number(merged), store: true, reasons: set.reasons, digest: set.digest });
/** The notices of a block (or the entries of a list) whose reasons are in the store. */
export const storeNotices = (data) => (Array.isArray(data?.notices) ? data.notices : []).filter((n) => n && n.store === true);

/**
 * A job block's reasons as every reader takes them: its own (`uses`, its spilled parts already put back by jobBlockOf), then,
 * for each notice it names by a pointer, that set from the store, in the order of `notices`; the guard reasons are dropped.
 * A set the store does not give whole (none, not every piece, retired, its pieces not its digest's, another set than the
 * block names, the store not answering) is one reason in its place that runs the told module's whole tests, and a printed
 * note says so. A block with no pointer is answered as it is, and the store is not asked.
 */
export function blockReasons(ctx, data) {
  const inline = Array.isArray(data?.uses) ? data.uses : [];
  const ptrs = storeNotices(data);
  if (!ptrs.length) return inline;
  const cfg = loadConfig(ctx.root) || {};
  const out = inline.filter((r) => !isGuard(r));
  for (const n of ptrs) {
    let why = null;
    let got = null;
    try {
      if (!base(cfg).url) why = 'no store is configured';
      else {
        got = readReasons(ctx, cfg, n.merged, n.from, data.module);
        why = got.none ? 'the store holds none' : got.retired ? 'they are retired' : got.incomplete ? 'not every piece has come'
          : n.digest && got.digest !== n.digest ? `the store holds another set than the job block names; run notify ${n.merged} again, which names the standing set in the block` : null;
      }
    } catch (e) {
      why = String(e?.message || e).slice(0, 200);
    }
    if (why) {
      const whole = `the reasons from ${n.from} (pull request ${n.merged}) could not be read from the store (${why}); the whole module's tests run`;
      ctx.log?.(`note: ${whole}`);
      out.push({ module: n.from, whole });
    } else for (const r of got.reasons) out.push(r);
  }
  return out;
}

/** A job block with its reasons put in (blockReasons), for a reader that takes `uses` from the block. */
export const withReasons = (ctx, data) => (data && storeNotices(data).length ? { ...data, uses: blockReasons(ctx, data) } : data);

const eventOf = (kind, key, body) => ({ key, kind, body });
const short = (x) => sha(JSON.stringify(x)).slice(0, 16);

/**
 * Tells the store which job answers which sets (`notice.carried`): `notices` are the block's pointers. The store keeps a
 * set until that job merges or closes with nothing to change. Not recorded, the command fails; sent again, it collapses.
 * `seq`, where given, is the job's notice count with these notices (a store that counts them, answersNotices): kept on the
 * open job's row, not taken by a job the store holds ended; the key names it.
 */
export function sendCarried(ctx, job, module, notices, { did = null, seq = null } = {}) {
  const list = storeNotices({ notices }).map((n) => ({ from: n.from, merged: Number(n.merged) }));
  if (!list.length) return;
  const cfg = loadConfig(ctx.root) || {};
  try {
    for (let i = 0; i < list.length; i += 1000) {
      const part = list.slice(i, i + 1000);
      const counted = seq == null ? {} : { seq: Number(seq) };
      sendPatiently(cfg, eventOf('notice.carried', `notice.carried:${job}:${module}:${short(part)}${seq == null ? '' : `:s${seq}`}`, { job: Number(job), module, notices: part, ...counted }), patience(ctx));
    }
  } catch (e) {
    throw notRecorded(`that pull request ${job} carries the notices of ${module}`, e, did);
  }
}

/**
 * Tells the store that waiting notices of `module` were taken from the waiting work unanswered (`notice.cleared`): the store
 * retires those of their sets no job carries. `entries` are the waiting-work entries taken out; those not in the store are
 * left out. Sent only once the waiting-work record no longer names them.
 */
export function sendCleared(ctx, module, entries, { did = null, by = '' } = {}) {
  const list = (entries || []).filter((w) => w && w.store === true).map((w) => ({ from: w.from, merged: Number(w.merged) }));
  if (!list.length) return;
  const cfg = loadConfig(ctx.root) || {};
  try {
    for (let i = 0; i < list.length; i += 1000) {
      const part = list.slice(i, i + 1000);
      sendPatiently(cfg, eventOf('notice.cleared', `notice.cleared:${module}:${by}:${short(part)}`, { module, notices: part }), patience(ctx));
    }
  } catch (e) {
    throw notRecorded(`that the waiting notices of ${module} are cleared`, e, did);
  }
}

/** The whole reasons (objects) at the start of a JSON array's text that may stop anywhere, at most `limit` of them. */
function leading(text, limit) {
  const out = [];
  let depth = 0;
  let start = -1;
  let str = false;
  for (let i = 0; i < text.length && out.length < limit; i += 1) {
    const c = text.charCodeAt(i);
    if (str) { if (c === 92) i += 1; else if (c === 34) str = false; continue; }
    if (c === 34) str = true;
    else if (c === 123 || c === 91) { depth += 1; if (depth === 2 && c === 123) start = i; }
    else if (c === 125 || c === 93) {
      depth -= 1;
      if (depth === 1 && start >= 0) { out.push(JSON.parse(text.slice(start, i + 1))); start = -1; }
    }
  }
  return out;
}

/** The most pieces of a set `firstReasons` reads (about 1 MB of text). */
export const FIRST_PIECES = 4;
/**
 * The first reasons of a block's store notice `n` for `module`, at most `limit`, for a printout: only the set's first pieces
 * are read (FIRST_PIECES at most), a page of one piece at a time, until they hold that many; never the whole set. Answers
 * { count, reasons }, the set's count and those read; or { why } where the store does not give the set the entry names
 * (as blockReasons says it). The digest of the text is not checked here: nothing is chosen from a printout.
 */
export function firstReasons(ctx, n, module, limit) {
  const cfg = loadConfig(ctx.root) || {};
  try {
    if (!base(cfg).url) return { why: 'no store is configured' };
    let text = '';
    let after = 0;
    let head = null;
    for (let i = 0; i < FIRST_PIECES; i += 1) {
      const a = serviceView(cfg, 'notice/reasons', { pr: n.merged, provider: n.from, module, after: after || undefined, cap: 1 }, { ...calls(ctx), timeoutMs: REASONS_READ_TIMEOUT });
      if (!a || a.none) return { why: 'the store holds none' };
      if (a.retired) return { why: 'they are retired' };
      if (!a.complete) return { why: 'not every piece has come' };
      if (n.digest && a.digest !== n.digest) return { why: `the store holds another set than the job block names; run notify ${n.merged} again, which names the standing set in the block` };
      head = a;
      for (const p of a.parts || []) text += p.text;
      if (a.next == null || leading(text, limit).length >= limit) break;
      after = a.next;
    }
    return { count: head.count, reasons: leading(text, limit) };
  } catch (e) {
    return { why: String(e?.message || e).slice(0, 200) };
  }
}
