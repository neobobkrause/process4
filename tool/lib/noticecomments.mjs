// The notice's reasons on the merged pull request, and the one rule that fits reasons into a comment (build text 1b,
// command 11; build text 5, section 5). For the told users with no open job, notify writes each changed module's
// notice as comments on the merged pull request, each one JSON block under NOTICE_LIMIT characters; a waiting-work
// entry only names the notice ({ module, kind: 'notice', from, merged }); open --module copies that module's reasons
// from these comments into its job block's `uses`.
import { block, parseBlock } from './github.mjs';
import { JOB_MARK, USES_MARK } from './round.mjs';
import { fail } from './util.mjs';

export const NOTICE_MARK = 'process4-notice';
/** The most characters one notice comment, or one job block, holds; GitHub takes 65,536. */
export const NOTICE_LIMIT = 60000;

// The notice comments and a job block's spilled parts hold their JSON on one line, so that more reasons fit each
// comment; every reader goes through parseBlock, which reads this and the indented form the earlier comments have.
const bodyOf = (data) => block(NOTICE_MARK, data, '', 0);
const partBodyOf = (n, uses) => block(USES_MARK, { part: n, uses }, '', 0);
/** The characters a reason takes in a one-line JSON array. */
const sizeOf = (r) => (JSON.stringify(r) ?? 'null').length;
/** Whether a comment already holds this body, so that writing it again changes nothing; the space at its end is not counted. */
const holds = (c, body) => typeof c?.body === 'string' && c.body.trimEnd() === body.trimEnd();

/** A reason without its before and after (the words of what changed); its item, changes and places, which choose the related tests, are kept. */
export const cutReason = (r) => {
  if (r.whole || (r.before === undefined && r.after === undefined)) return r;
  const { before, after, ...rest } = r;
  return { ...rest, cut: 'its before and after are left out: too large for one comment' };
};

/** Whether a reason's (or a changed item's) before and after alone pass NOTICE_LIMIT, their text counted no further than that. */
function wordsPass(r) {
  let left = NOTICE_LIMIT;
  const count = (x) => {
    if (left < 0) return;
    if (typeof x === 'string') left -= x.length + 2;
    else if (Array.isArray(x)) for (const v of x) count(v);
    else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) { left -= k.length + 4; count(v); }
    else left -= String(x).length + 1;
  };
  count(r.before);
  count(r.after);
  return left < 0;
}

/**
 * A reason as it can go into a comment: without its before and after (cutReason) where those alone pass NOTICE_LIMIT, as no
 * comment holds them; left out before any comment is written, rather than written out to find they do not fit (a reason of
 * a large kind could hold megabytes of them, civicsmith, 10 Dec 2026). Every other reason as it is.
 */
export const fitReason = (r) => (r && !r.whole && (r.before !== undefined || r.after !== undefined) && wordsPass(r) ? cutReason(r) : r);

// One reason in a comment of its own: whole where it fits, else without its before and after; where even that is too
// large, `whole`, one reason in its place that runs the told module's whole tests. A reason holds its places as the first
// six and a count (build text 5b), so this guards only a single reason of extreme size, the last of "nothing is refused for
// size" (design part 6, section 5); it is not how an oversized notice is handled: that spills (noticeParts, jobBlockBodies).
const fitOne = (r, fits, whole) => [[r], [cutReason(r)]].find(fits) ?? [whole];

/**
 * A job block's comments, each under NOTICE_LIMIT, at `open` as at `notify` (build text 5b, section 5). `held`, the reasons
 * the block holds already, and `added`, the new ones, go in whole where they fit; otherwise the new ones lose their before
 * and after (cutReason; the owner's decision B of 25 Nov 2026), then the held ones too. Where they still do not fit, they
 * spill, never collapsing to the whole module (the owner's 29 Nov fold, Group 1 rule 4): the block holds the job's fields and
 * the first reasons that fit, with `uses_parts`, the count of further comments, each marked USES_MARK and holding { part,
 * uses }, the next reasons in order. round.mjs jobBlockOf reads them back as one `uses`, so the related tests are chosen from
 * every reason. Fails plainly only where the job's fields alone pass the limit.
 * @param dataWith (uses) => the block's data holding those reasons
 * @returns { bodies: [the block, ...its parts], cut: whether any reason lost its before and after, spilled: the parts }
 */
export function jobBlockBodies(dataWith, words, held, added) {
  const fits = (body) => body.length < NOTICE_LIMIT;
  const blockWith = (uses, k = 0) => block(JOB_MARK, { ...dataWith(uses), ...(k ? { uses_parts: k } : {}) }, words);
  // a reason whose before and after no comment holds goes without them from the first attempt (fitReason)
  const all = [...held, ...added];
  const fitted = all.map(fitReason);
  const steps = [fitted, [...held.map(fitReason), ...added.map(cutReason)], all.map(cutReason)];
  const i = steps.findIndex((uses) => fits(blockWith(uses)));
  if (i >= 0) return { bodies: [blockWith(steps[i])], cut: i > 0 || fitted.some((r, n) => r !== all[n]), spilled: 0 };
  const uses = steps[2];
  // the block takes the first reasons that fit beside the largest part count it could name: the most, found by halving,
  // as a block with more reasons is never shorter
  let k = 0;
  for (let over = uses.length + 1; over - k > 1;) {
    const mid = Math.floor((k + over) / 2);
    if (fits(blockWith(uses.slice(0, mid), 9999))) k = mid; else over = mid;
  }
  if (!k && !fits(blockWith([], 9999))) fail(`the job block of ${dataWith([]).module} is too large for one comment even with its reasons in further comments`);
  // Each part's length is kept as its reasons are added (an empty part's, each reason's, and a comma between two), so
  // no part is written out again for each reason it takes.
  const parts = [];
  let cur = [];
  let len = 0;
  const begin = () => { cur = []; len = partBodyOf(parts.length + 1, []).length; };
  begin();
  for (const r of uses.slice(k)) {
    const add = sizeOf(r) + (cur.length ? 1 : 0);
    if (len + add < NOTICE_LIMIT) { cur.push(r); len += add; continue; }
    if (cur.length) { parts.push(cur); begin(); }
    cur = fitOne(r, (rs) => fits(partBodyOf(parts.length + 1, rs)), { module: r.module, whole: `a reason of ${dataWith([]).module} from ${r.module ?? 'a provider'} is too large for one comment even without its before and after; the whole module's tests run` });
    len = partBodyOf(parts.length + 1, cur).length;
  }
  if (cur.length) parts.push(cur);
  return { bodies: [blockWith(uses.slice(0, k), parts.length), ...parts.map((us, n) => partBodyOf(n + 1, us))], cut: true, spilled: parts.length };
}

/**
 * Writes a job block's comments (jobBlockBodies) on pull request n, whose comments are `comments`: each part over the
 * comment holding that part already, else added; then the block, edited in place or added, last, as it names how many
 * parts are read. A part no longer named is left; it is not read. A comment that already holds its body is not written
 * again, so a run stopped part way goes on from where it stopped. Returns undo(), which puts back each comment it edited.
 */
export function writeJobBlock(gh, slug, n, bodies, comments = []) {
  const [head, ...parts] = bodies;
  const had = new Map();
  for (const c of comments) { const p = parseBlock(c.body, USES_MARK)?.data; if (p) had.set(p.part, c); }
  const edited = [];
  const put = (c, body) => {
    if (!c) return gh.addComment(slug, n, body);
    if (holds(c, body)) return c;
    edited.push({ id: c.id, was: c.body });
    return gh.editComment(slug, c.id, body);
  };
  parts.forEach((body, i) => put(had.get(i + 1), body));
  put(comments.find((c) => parseBlock(c.body, JOB_MARK)), head);
  return () => { for (const e of edited.reverse()) gh.editComment(slug, e.id, e.was); };
}

/**
 * One notice in parts: { from, merged, part, users: { <module>: reasons } }, each part's comment under NOTICE_LIMIT.
 * Users are kept whole where they fit; a user whose reasons do not fit one part goes on across parts, reason by reason.
 * A single reason too large for a part on its own goes without its before and after (fitOne).
 * @param users [module, reasons][] in the notice's order
 */
export function noticeParts(from, merged, users) {
  // The length of the part being filled is kept as reasons are added, not found by writing the whole part out again for
  // each: an empty part's length, then, on one line, each user's `"<module>":[...]`, each reason, and a comma between two.
  const parts = [];
  let cur = null;
  let len = 0;
  let count = 0; // the users in the part being filled
  const start = () => { cur = { from, merged, part: parts.length + 1, users: {} }; parts.push(cur); len = bodyOf(cur).length; count = 0; };
  const has = (module) => Object.hasOwn(cur.users, module);
  const costOf = (module, sizes) => {
    const total = sizes.reduce((a, b) => a + b, 0);
    if (has(module)) return total + sizes.length - (cur.users[module].length || !sizes.length ? 0 : 1);
    return (count ? 1 : 0) + JSON.stringify(String(module)).length + 3 + total + Math.max(0, sizes.length - 1);
  };
  const add = (module, reasons, cost) => {
    if (!has(module)) { cur.users[module] = []; count += 1; }
    for (const r of reasons) cur.users[module].push(r);
    len += cost;
  };
  const tryAdd = (module, reasons, sizes) => { const cost = costOf(module, sizes); return len + cost < NOTICE_LIMIT && (add(module, reasons, cost), true); };
  start();
  for (const [module, all] of users) {
    const reasons = all.map(fitReason); // without the before and after no comment holds (fitReason)
    const sizes = reasons.map(sizeOf);
    if (tryAdd(module, reasons, sizes)) continue;
    if (count) { start(); if (tryAdd(module, reasons, sizes)) continue; }
    reasons.forEach((r, i) => {
      if (tryAdd(module, [r], [sizes[i]])) return;
      if (count) start();
      const one = fitOne(r, (rs) => len + costOf(module, rs.map(sizeOf)) < NOTICE_LIMIT, { module: r.module ?? from, whole: `a reason of ${module} in the notice from ${from} (pull request ${merged}) is too large for one comment even without its before and after; the whole module's tests run` });
      add(module, one, costOf(module, one.map(sizeOf)));
    });
  }
  if (!count && parts.length > 1) parts.pop();
  return parts;
}

/** The notice comments on pull request n: { id, body, data } of each, every notice's. */
const noticeComments = (gh, slug, n) => gh.comments(slug, n).map((c) => ({ id: c.id, body: c.body, data: parseBlock(c.body, NOTICE_MARK)?.data })).filter((c) => c.data);

/**
 * Writes one changed module's notice on the merged pull request n. A second run for the same merge rewrites its own
 * comments, in order, and adds one only where the notice now needs more parts; a part it no longer needs is emptied.
 * A comment that already holds its body is not written again, so a run stopped part way, run again, goes on from where
 * it stopped. A comment GitHub will not write fails with GitHub's own words; nobody is told and the notice is owed.
 * @param users [module, reasons][]
 * @returns { parts: the comments the notice takes, written: how many of them this run wrote, emptied: how many it emptied }
 */
export function writeNotice(gh, slug, n, from, users) {
  const parts = noticeParts(from, n, users);
  const had = noticeComments(gh, slug, n).filter((c) => c.data.from === from && Number(c.data.merged) === n).sort((a, b) => a.data.part - b.data.part);
  const emptied = had.slice(parts.length).map((c, i) => ({ from, merged: n, part: parts.length + i + 1, users: {} }));
  const wrote = [0, 0]; // of the notice's parts, of the parts emptied
  try {
    [...parts, ...emptied].forEach((data, i) => {
      const body = bodyOf(data);
      if (holds(had[i], body)) return;
      if (had[i]) gh.editComment(slug, had[i].id, body); else gh.addComment(slug, n, body);
      wrote[i < parts.length ? 0 : 1] += 1;
    });
  } catch (e) {
    fail(`could not write the notice from ${from} on pull request ${n}: ${e.message}; nobody is told; the notice for pull request ${n} is owed`);
  }
  return { parts: parts.length, written: wrote[0], emptied: wrote[1] };
}

/**
 * A waiting notice's reasons for its module: from the entry itself where it carries `uses` (the older form of a
 * waiting-work entry), otherwise from the notice comments on its merged pull request, in part order. `comments` caches
 * each pull request's comments. A notice with no reasons there for the module fails plainly: running notify again
 * writes them.
 */
export function noticeReasons(gh, slug, w, comments = new Map()) {
  if (Array.isArray(w.uses)) return w.uses;
  const n = Number(w.merged);
  if (!comments.has(n)) comments.set(n, noticeComments(gh, slug, n));
  const parts = comments.get(n).filter((c) => c.data.from === w.from && Number(c.data.merged) === n).sort((a, b) => a.data.part - b.data.part);
  const mine = parts.filter((c) => Array.isArray(c.data.users?.[w.module]));
  if (!mine.length) fail(`the notice from ${w.from} (pull request ${n}) has no reasons for ${w.module} on its pull request; run notify ${n} again, then open`);
  return mine.flatMap((c) => c.data.users[w.module]);
}
