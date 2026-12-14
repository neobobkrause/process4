// The notices not yet dealt with: one row each, the single home of a notice (the owner's design of 14 Dec 2026). A row says
// "module `module` has not yet dealt with the change to `items` of module `provider` made by the merge of pull request `pr`",
// with one `line` of what changed, and what the code needs to act on it: `job`, the open job that carries it (its count on
// that job, `seq`), or none: it waits to be tried by the tool's runner; and `failed`, what a failed try said (the module's
// next job then carries it). Kept in the state's map `notices` (one row a notice in the state's rows: staterows.mjs).
//
// Written by the merge, once, in the merge's own request (reducer.mjs `merge.recorded`). Deleted in the request in which the
// module deals with it: its job's passing run that covers it (`job.tests`), its job's close that found nothing to change,
// the runner's pass (`notice.dealt`); a conversion's merge takes away every row of its module (the conversion works on the
// newest code). A row a job did not deal with when it merged or closed waits again, for the module's next job.

const MODULE = /^[a-z0-9-]{1,100}$/;
const whole = (n, least = 0) => Number.isInteger(n) && n >= least;
const ITEMS_MAX = 2000;
const TEXT_MAX = 1000;

/** The most notices one merge writes. */
export const NOTICES_MAX = 5000;

export const noticeKey = (module, provider, pr) => `${module}|${provider}|${pr}`;

const rowOk = (n) => n && MODULE.test(n.module ?? '') && MODULE.test(n.provider ?? '') && n.module !== n.provider
  && Array.isArray(n.items) && n.items.length <= ITEMS_MAX && n.items.every((x) => typeof x === 'string' && x.length <= TEXT_MAX)
  && typeof n.line === 'string' && n.line.length <= TEXT_MAX;

/** Validation of a merge's notices ({ module, provider, items, line } each). */
export function noticesValid(list) {
  if (!(Array.isArray(list) && list.length <= NOTICES_MAX && list.every(rowOk))) throw new Error(`notices: at most ${NOTICES_MAX} of {module, provider, items: [names], line}`);
}

/** Validation of a runner's answer: `notice.dealt {module, provider, pr}` or `notice.failed {module, provider, pr, why}`. */
export function answerValid(kind, b) {
  const ok = MODULE.test(b.module ?? '') && MODULE.test(b.provider ?? '') && whole(b.pr, 1) && (kind === 'notice.dealt' || (typeof b.why === 'string' && b.why.length <= TEXT_MAX));
  if (!ok) throw new Error(`${kind}: {module, provider, pr${kind === 'notice.failed' ? ', why' : ''}}`);
}

const rows = (s) => Object.values(s.notices || {});
/** The rows an open job carries, and those waiting for a module (no job). */
export const onJob = (s, pr) => rows(s).filter((n) => String(n.job) === String(pr));
export const waitingFor = (s, module) => rows(s).filter((n) => n.module === module && n.job == null);

/** A notice put on open job `j` (its count one higher): the job's earlier pass no longer counts. */
export function putOnJob(s, n, j, at) {
  j.notice_seq = (j.notice_seq || 0) + 1;
  n.job = j.pr; n.seq = j.notice_seq;
  delete n.failed;
  j.notice_at = at;
}

/** Rows deleted. */
export function drop(s, list) { for (const n of list) delete s.notices[noticeKey(n.module, n.provider, n.pr)]; }

/** A job ended with rows on it it did not deal with: they wait again, for the module's next job. */
export function backToWaiting(s, pr, why) {
  for (const n of onJob(s, pr)) { n.job = null; delete n.seq; n.failed = why; }
}

/**
 * GET /notices: the rows, each { module, provider, pr, items, line, job, failed }; with `module`, that module's; with `job`,
 * the rows a job carries; with `waiting=on`, those no job carries.
 */
export function noticesQuery(s, { module = null, job = null, waiting = false } = {}) {
  let list = rows(s);
  if (module) list = list.filter((n) => n.module === module);
  if (job) list = list.filter((n) => String(n.job) === String(job));
  if (waiting) list = list.filter((n) => n.job == null);
  return { notices: list.map((n) => ({ module: n.module, provider: n.provider, pr: n.pr, items: n.items, line: n.line, job: n.job ?? null, ...(n.seq ? { seq: n.seq } : {}), ...(n.failed ? { failed: n.failed } : {}) })) };
}

/**
 * GET /job-notices?pr=: one job's notices as the store holds them (the tool's jobView): { pr, module, state, notice_seq (the
 * notices that ever reached it while open), notices: [{ from, merged, items, line }] it carries not dealt with, waiting: those of
 * its module no job carries }, or { none: true }.
 */
export function jobNoticesQuery(s, { pr } = {}) {
  if (!/^[1-9][0-9]{0,15}$/.test(pr ?? '')) { const e = new Error('name pr'); e.status = 400; throw e; }
  const j = s.jobs?.[String(pr)];
  if (!j) return { none: true };
  const entry = (n) => ({ from: n.provider, merged: n.pr, items: n.items, line: n.line });
  return { pr: Number(pr), module: j.module, state: j.state, merged_at: j.merged_at ?? null, notice_seq: j.state === 'open' ? j.notice_seq || 0 : 0,
    notices: j.state === 'open' ? onJob(s, pr).map(entry) : [], waiting: waitingFor(s, j.module).map(entry) };
}
