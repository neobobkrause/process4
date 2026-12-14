// A notice in the store (the owner's design of 14 Dec 2026): who is told, which items of which provider, which merge, and one
// line of what changed. No list of places or reasons is kept.
//
// `notice.carried {job, module, notices: [{from, merged, items?, line?}], seq?}` says which job carries which notices (the store
// cannot see a job block): indexed in `s.notice_carried["<merged>:<from>:<module>"] = { job, seq }`, the newest standing, until
// that job merges or closes with nothing to change. A carry with `seq` (the job's notice count) is taken only by a job the store
// does not hold ended, and the job's row then keeps `notice_seq` (the largest) and `notices` (the union) while it is open; at
// its end (merge or close) both go: the job has dealt with them.
//
// `notice.answered {pr, provider, module, commit, files, passed: true, count}`: the told module's related tests passed on the
// tranche's commit, so the notice is answered without a job; it steps no machine (reducer.mjs records it in the history).
//
// `notice.reasons` and `notice.cleared`, the reasons sets of before 14 Dec 2026, fold to nothing.

import { endedJob, releasedJob } from './reducer.mjs';

const MODULE = /^[a-z0-9-]{1,100}$/;
const whole = (n, least = 0) => Number.isInteger(n) && n >= least;

/** The most notices one `notice.carried` names. */
export const CARRIED_MAX = 2000;
/** The most items one carried notice names, and the most characters of its line. */
const ITEMS_MAX = 2000;
const LINE_MAX = 1000;

/** The index key of a notice to a told module. */
export const reasonsKey = (pr, provider, module) => `${pr}:${provider}:${module}`;

const noticeOk = (n) => n && MODULE.test(n.from ?? '') && whole(n.merged, 1)
  && (n.items === undefined || (Array.isArray(n.items) && n.items.length <= ITEMS_MAX && n.items.every((x) => typeof x === 'string')))
  && (n.line === undefined || (typeof n.line === 'string' && n.line.length <= LINE_MAX));

/** Validation of a `notice.carried` body (`seq`, the job's notice count, may be left out). */
export function carriedValid(b) {
  const ok = whole(b.job, 1) && MODULE.test(b.module ?? '') && Array.isArray(b.notices) && b.notices.length >= 1 && b.notices.length <= CARRIED_MAX
    && b.notices.every(noticeOk) && (b.seq === undefined || whole(b.seq, 1));
  if (!ok) throw new Error('notice.carried: {job, module, notices: [{from, merged, items?, line?}], seq?}');
}

/** The most test files one `notice.answered` names, and the longest name. */
export const ANSWERED_FILES_MAX = 5000;
const FILE_MAX = 1000;
const COMMIT = /^[0-9a-f]{40,64}$/;

/** Validation of a `notice.answered` body: a pass of the told module's related tests on a commit answers the notice. */
export function answeredValid(b) {
  const ok = whole(b.pr, 1) && MODULE.test(b.provider ?? '') && MODULE.test(b.module ?? '') && typeof b.commit === 'string' && COMMIT.test(b.commit)
    && Array.isArray(b.files) && b.files.length <= ANSWERED_FILES_MAX && b.files.every((f) => typeof f === 'string' && f.length >= 1 && f.length <= FILE_MAX)
    && b.passed === true && whole(b.count);
  if (!ok) throw new Error('notice.answered: {pr, provider, module, commit, files: [test files], passed: true, count}');
}

// A job the store holds ended: its row says so, or it went at its end (reducer.mjs endJobRow).
const ended = (s, j, pr) => (j ? j.state !== 'open' : !!(endedJob(s, pr) || releasedJob(s, pr)));
const noticeKey = (n) => `${n.merged}:${n.from}`;
const entry = (n) => ({ from: n.from, merged: n.merged, ...(n.items ? { items: n.items } : {}), ...(n.line !== undefined ? { line: n.line } : {}) });

/**
 * The fold of a `notice.carried`: each named notice's job, the newest standing. One that names the job's notice count (`seq`)
 * is not taken by a job the store holds ended, and is kept on an open job's row: `notice_seq` the largest, `notices` the union.
 */
export function applyCarried(s, ev) {
  const b = ev.body;
  const counted = b.seq !== undefined;
  const j = counted ? s.jobs?.[String(b.job)] : null;
  if (counted && ended(s, j, b.job)) return; // a carry to an ended job: it answers nothing now (the tool takes the module as having none)
  const idx = (s.notice_carried ||= {});
  for (const n of b.notices) idx[reasonsKey(n.merged, n.from, b.module)] = { job: b.job, seq: ev.seq };
  if (!j) return;
  j.notice_seq = Math.max(j.notice_seq || 0, b.seq);
  const notices = [...(j.notices || [])];
  const have = new Set(notices.map(noticeKey));
  for (const n of b.notices) if (!have.has(noticeKey(n))) { have.add(noticeKey(n)); notices.push(entry(n)); }
  j.notices = notices;
}

/** A job ended (merged, or closed in any way): its notices and its notice count go. A row with no notices is left as it is. */
export function carriedRowEnded(j) {
  if (!j || !j.notices) return;
  delete j.notices;
  delete j.notice_seq;
}

/** A job merged, or closed with nothing to change: the index names it for its notices no longer. */
export function carriedEnded(s, job) {
  const idx = s.notice_carried;
  if (!idx) return;
  for (const k of Object.keys(idx)) if (idx[k].job === job) delete idx[k];
}

/** A carry the index (and the open job's row, for a counted one) holds already (reducer.mjs repeated). */
export function carriedHeld(s, b) {
  const counted = b.seq !== undefined;
  const j = counted ? s.jobs?.[String(b.job)] : null;
  if (counted && ended(s, j, b.job)) return true;
  if (!b.notices.every((n) => s.notice_carried?.[reasonsKey(n.merged, n.from, b.module)]?.job === b.job)) return false;
  if (!j) return true;
  const have = new Set((j.notices || []).map(noticeKey));
  return (j.notice_seq || 0) >= b.seq && b.notices.every((n) => have.has(noticeKey(n)));
}

const bad = (msg) => { const e = new Error(msg); e.status = 400; return e; };

/**
 * GET /job-notices?pr=: what the store counts of one job's notices (the tool's jobView), as { pr, module, state, merged_at,
 * notice_seq, notices: [{ from, merged, items?, line? }] }, or { none: true } where the store holds no such job. While the job is
 * open, `notice_seq` and `notices` are its row's (a counted `notice.carried`); once it ended they are 0 and none.
 */
export function jobNoticesQuery(s, { pr } = {}) {
  if (!/^[1-9][0-9]{0,15}$/.test(pr ?? '')) throw bad('name pr');
  const j = s.jobs?.[String(pr)];
  if (!j) return { none: true };
  const open = j.state === 'open';
  return { pr: Number(pr), module: j.module, state: j.state, merged_at: j.merged_at ?? null, notice_seq: open ? j.notice_seq || 0 : 0, notices: open ? (j.notices || []).map(entry) : [], ...(j.notice === 'unwritten' ? { notice_unwritten: true } : {}) };
}
