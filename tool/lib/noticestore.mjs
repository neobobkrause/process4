// A notice as the store holds it (the owner's design of 14 Dec 2026): who is told, which items of which provider, which
// merge, and one line of what changed: { from, merged, items, line } (noticeEntry). Where the product has a store, a notice's
// one home is its notice row there (service/src/notices.mjs): written by the merge (POST /merge, with the merge itself), put on
// the told module's open job by the store, and deleted as the module deals with it. Every reader takes a job's notices from
// its block and the store together (jobView). With no store (the GitHub backend), a notice lives in its job's block, or in the
// waiting-work record until the module's next job.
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
 * The most characters of an item's name a notice keeps: a name that carries a long type is cut to its start and `…`, the same
 * input always the same text. The test picker matches a cut name to a use by its start (notice/related.mjs noticePlaces).
 */
export const ITEM_CHARS = 500;
export const cutItem = (x) => (x.length > ITEM_CHARS ? `${x.slice(0, ITEM_CHARS)}…` : x);

/** A notice as it is written: { from, merged, items?, line? } of any entry, block notice or told module; nothing else of it. */
export const noticeEntry = (x) => ({ from: x.from, merged: Number(x.merged), ...(Array.isArray(x.items) ? { items: x.items } : {}), ...(typeof x.line === 'string' ? { line: x.line } : {}) });

/** The form of `caps.notice_answered` from which the store keeps the notices as notice rows (service/src/notices.mjs). */
export const ANSWERED_FORM = 3;

/**
 * Whether the product's store keeps the notices (a store is configured): false with none (the GitHub backend). A store from
 * before the notice rows fails the command: it is older than this tool (deploy it, then ARCH runs state convert). A store that
 * does not answer throws.
 */
export function answersNotices(ctx, cfg = loadConfig(ctx.root) || {}) {
  const { url, product } = base(cfg);
  if (!url || !product) return false;
  const idx = serviceView(cfg, 'uses', {}, calls(ctx));
  if (!idx || typeof idx !== 'object' || Array.isArray(idx)) fail('the store\'s uses index is not an answer that says what the store takes');
  if (!(Number(idx.caps?.notice_answered) >= ANSWERED_FORM)) fail('the store keeps no notice rows: its code is older than this tool (deploy p4-state at this version; ARCH then runs state convert)');
  return true;
}

/** One job's notices as the store holds them (GET /job-notices): { pr, module, state, notice_seq, notices, waiting } or { none: true }. */
export const storeJob = (ctx, cfg, pr) => serviceView(cfg, 'job-notices', { pr }, calls(ctx)) || { none: true };

/** The notices the store holds (GET /notices): with `waiting`, those no job carries; each { module, provider, pr, items, line, job, failed? }. */
export const storeNotices = (ctx, cfg, { waiting = false, module = null } = {}) => serviceView(cfg, 'notices', { ...(waiting ? { waiting: 'on' } : {}), ...(module ? { module } : {}) }, calls(ctx))?.notices || [];

const named = (x) => `${x.from}:${Number(x.merged)}`;

/**
 * A job block as every reader takes it where the store keeps the notices (answersNotices): `notice_seq` the larger of the
 * block's and the store's (the notices that ever reached the job while open), and `notices` the block's, then those the store
 * holds on the job not dealt with and the block does not name. `p4 test`, `push --notice-nothing`, `ready`, `results`, `merge`,
 * `close`, `related` and `open`'s printout read the job's notices through this. The required run's verdict, which reads no
 * store, reads the block alone. With no store, the block as it is. `job`, where given, is the store's answer read already.
 */
export function jobView(ctx, pr, data, { cfg = loadConfig(ctx.root) || {}, job = null } = {}) {
  if (!data || typeof data !== 'object') return data;
  if (!job && !base(cfg).url) return data;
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
 * The tool's runner's answer for one waiting notice (`notice.dealt`: its module's related tests passed on the newest code; or
 * `notice.failed`, with why). Not recorded, it throws.
 */
export function sendNoticeAnswer(ctx, n, why = null) {
  const cfg = loadConfig(ctx.root) || {};
  const kind = why == null ? 'notice.dealt' : 'notice.failed';
  const body = { module: n.module, provider: n.provider, pr: Number(n.pr), ...(why == null ? {} : { why: String(why).slice(0, 1000) }) };
  try {
    sendPatiently(cfg, { key: `${kind}:${n.module}:${n.provider}:${n.pr}:${short(body)}`, kind, body }, patience(ctx));
  } catch (e) {
    throw notRecorded(`that ${n.module} ${why == null ? 'dealt with' : 'could not deal with'} the notice from ${n.provider} (pull request ${n.pr})`, e);
  }
}
