// A notice as the store and the job blocks hold it (the owner's design of 14 Dec 2026): who is told, which items of which
// provider, which merge, and one line of what changed: { from, merged, items, line } (noticeEntry). No list of places or
// reasons is kept: a told module's related tests are found from its own uses rows (notice/related.mjs noticePlaces). An entry
// written before (a pointer to a reasons set, `store: true`, or one naming a merge whose reasons were in notice comments) names
// no items, and is read as naming every use of its provider.
//
// Where the store counts an open job's notices (`caps.notice_answered`), the merge tells an open job in the store alone
// (`notice.carried`), and every reader takes the job's notices from its block and the store together (jobView).
import { createHash } from 'node:crypto';
import { loadConfig } from './config.mjs';
import { base, notRecorded, sendPatiently, serviceView } from './stateservice.mjs';
import { noticeSeq } from './testrecord.mjs';
import { fail } from './util.mjs';

const calls = (ctx) => (ctx.serviceCall ? { call: ctx.serviceCall } : {});
const patience = (ctx) => ({ ...calls(ctx), ...(ctx.wait ? { wait: ctx.wait } : {}) });

/** The most characters of a notice's line of what changed. */
export const LINE_CHARS = 300;

/**
 * The most characters of an item's name a notice keeps, as the store keeps them for `notice.arrived` (service worker.js
 * NOTICE_STRING): a name that carries a long type is cut to its start and `…`, the same input always the same text. The test
 * picker matches a cut name to a use by its start (notice/related.mjs noticePlaces).
 */
export const ITEM_CHARS = 500;
export const cutItem = (x) => (x.length > ITEM_CHARS ? `${x.slice(0, ITEM_CHARS)}…` : x);

/** A notice as it is written: { from, merged, items?, line? } of any entry, block notice or told module; nothing else of it. */
export const noticeEntry = (x) => ({ from: x.from, merged: Number(x.merged), ...(Array.isArray(x.items) ? { items: x.items } : {}), ...(typeof x.line === 'string' ? { line: x.line } : {}) });

/**
 * The form of `caps.notice_answered` from which the store counts an open job's notices itself and answers GET /job-notices and
 * GET /build-states?open_job=on (process/research/notice-answer-design-12dec.md §2 to §4).
 */
export const ANSWERED_FORM = 2;

/**
 * Whether the product's store counts an open job's notices itself (`caps.notice_answered` at ANSWERED_FORM or above): the merge
 * then edits no job block, and every reader takes a job's notices from its block and the store together (jobView). False with
 * no store configured, or a store from before. A store that does not answer throws.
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
 * the block's and the store's, and `notices` the block's, then those the store holds for the job and the block does not name.
 * The merge tells an open job in the store alone, so `p4 test`, `push --notice-nothing`, `ready`, `results`, `merge`, `close`,
 * `related` and `open`'s printout read the job's notices through this. The required run's verdict, which reads no store,
 * reads the block alone. With no such store, or a block the store holds nothing for, the block as it is. `job`, where given,
 * is the store's answer read already.
 */
export function jobView(ctx, pr, data, { cfg = loadConfig(ctx.root) || {}, job = null } = {}) {
  if (!data || typeof data !== 'object') return data;
  if (!job && !countsOf(ctx, cfg)) return data;
  const j = job ?? storeJob(ctx, cfg, pr);
  const theirs = Array.isArray(j?.notices) ? j.notices : [];
  const seq = Math.max(noticeSeq(data), Number(j?.notice_seq) || 0);
  if (!theirs.length && seq === noticeSeq(data)) return data;
  const own = Array.isArray(data.notices) ? data.notices : [];
  const have = new Set(own.map(named));
  return { ...data, notice_seq: seq, notices: [...own, ...theirs.filter((x) => !have.has(named(x))).map(noticeEntry)] };
}

const short = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 16);

/**
 * Tells the store that job `job` carries `notices` (`notice.carried`, each entry as noticeEntry writes it). `seq`, where given,
 * is the job's notice count with these notices (a store that counts them, answersNotices): kept on the open job's row, not
 * taken by a job the store holds ended; the key names it. With no store, nothing is sent. Not recorded, the command fails;
 * sent again, it collapses.
 */
export function sendCarried(ctx, job, module, notices, { did = null, seq = null } = {}) {
  const list = (notices || []).filter((n) => n && n.from && Number.isInteger(Number(n.merged))).map(noticeEntry);
  const cfg = loadConfig(ctx.root) || {};
  if (!list.length || !base(cfg).url) return;
  try {
    for (let i = 0; i < list.length; i += 1000) {
      const part = list.slice(i, i + 1000);
      const counted = seq == null ? {} : { seq: Number(seq) };
      sendPatiently(cfg, { key: `notice.carried:${job}:${module}:${short(part)}${seq == null ? '' : `:s${seq}`}`, kind: 'notice.carried', body: { job: Number(job), module, notices: part, ...counted } }, patience(ctx));
    }
  } catch (e) {
    throw notRecorded(`that pull request ${job} carries the notices of ${module}`, e, did);
  }
}
