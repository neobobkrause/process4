// The commands of stage 1 (build text 1, sections 4 and 7). Each takes a context
// { root, slug, gh, log, wait, nowMs } so that tests replace GitHub, the clock and the output.
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CONFIG_FILE, fetchLine, loadConfig, loadModules, needConfig, ownerOf, readAt, requiredCheck, requirementsFile } from './config.mjs';
import { block, parseBlock } from './github.mjs';
import { NOTICE_LIMIT, jobBlockBodies, noticeReasons, writeJobBlock } from './noticecomments.mjs';
import { STORE_GUARD, answersNotices, firstReasons, guardReason, jobView, pointer, sendCarried, sendCleared, storeNotices } from './noticestore.mjs';
import {
  HANDOVER_MAX, PROCESS_RECORDS, PRODUCT_RECORDS, checkKey, laneRefusal, liveNotes,
  noteEnded, parseRecordFile, readRecords,
} from './state.mjs';
// The records store is reached through recordStore(ctx), which picks the GitHub backend (state.mjs) or the state service
// (stateservice.mjs) by the product's config; the call sites below are the same whichever is in force.
import { dropNote, recordStore } from './recordstore.mjs';
import { base, changedBy, serviceView } from './stateservice.mjs';
import { Fail, ORDER, fail, git, underPath } from './util.mjs';
import { roleFor, take } from './pace.mjs';
import { DROP } from './scope.mjs';
import { jobNotices, noticeAfterTests, noticeSeq, noticesUnanswered, recordNeed, recordStands, testRecordOf } from './testrecord.mjs';
import { recordsOf, requiredRuns, scopeForPR, startRequiredRun, usesOnly } from './testrun.mjs';

import {
  JOB, JOB_MARK, RECORD_MARK, REQUIRED, chooseNext, describe, finishedIn, isBlocked, jobBlockOf, jobRecordOf, MEANING_MARK, meaningsOf,
  convertedBlocks, dropMergedAt, hasConverted, jobBranch, moduleStates, nextJobName, openJob, readView, requirementSignals, roundDone as isRoundDone, scopeOf, slots, untried, waitingSignals,
  workLines, workOf,
} from './round.mjs';
import { earlierUsesAt } from './uses.mjs';
import { loadTree } from './notice/model.mjs';
import { writeOut } from './notify.mjs';
import { sendMergedUses, usesReading, writeUsesFiles } from './usescmd.mjs';
import { preflightSafe } from './preflight.mjs';
import { isCopiesPath, isUsesPath } from './usesfile.mjs';
import { storeMode, storeUnread, usesDiffer, usesFor, usesReader } from './usesread.mjs';
import { actingSession, blockInstance, sendArrived, sendClosed, sendHead, sendJobEvent, sendJobFacts, sendModuleUses, sendReady, sendRequirementChanges, sendSignals, sendTrancheDropped, sendUsesClosed, sendUsesCopy, sendUsesNone, usesIndexOf } from './jobevents.mjs';
import { jobOwnFacts } from './migrate.mjs';

export { JOB_MARK, RECORD_MARK, REQUIRED };
const CANCELLED = ['cancelled', 'skipped'];
const BRANCH = /^(job\/[a-z0-9-]+[./]\d+|work\/[A-Za-z0-9._/-]+)$/;
const TEXTS = new URL('../../starting_texts/', import.meta.url);

// The branch pull requests go into: the one named with --into, else the config's tranche branch,
// else the repository's default. --into lets a product's first pull request, made before any
// process.json exists, go into the tranche branch without writing the config locally first.
function intoBranch(ctx, cfg, into) {
  if (into !== undefined) {
    if (typeof into !== 'string' || !/^[A-Za-z0-9._/-]+$/.test(into)) fail('say --into <branch>');
    return into;
  }
  if (cfg?.tranche_branch) return cfg.tranche_branch;
  const d = ctx.gh.repo(ctx.slug).default_branch;
  ctx.log(`no process.json in the working tree: into the default branch ${d}; name another with --into <branch>`);
  return d;
}

// The next job's branch name for a module. nextJobName numbers from the module's job pull requests in the view;
// after a drop those pull requests are gone from the view but their job/<module>.<n> branches remain on origin (no
// session deletes a branch), so the plain number can name a surviving stale branch and `branch` would reuse it,
// landing the job on dropped code. So skip any number an origin branch already holds: the job always starts on a
// fresh branch `branch` makes from the tranche tip (fault: branch reuse after a drop).
function freshJobName(ctx, view, module) {
  const name = nextJobName(view, module);
  const refs = git(['ls-remote', '--heads', 'origin', `refs/heads/job/${module}.*`], { cwd: ctx.root });
  const re = new RegExp(`^refs/heads/job/${module.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.(\\d+)$`);
  const nums = (refs || '').split('\n').map((l) => (re.exec(l.split(/\s+/)[1] || '') || [])[1]).filter(Boolean).map(Number);
  const floor = nums.length ? Math.max(...nums) : 0;
  const n = Number(name.slice(name.lastIndexOf('.') + 1));
  return n > floor ? name : jobBranch(module, floor + 1);
}

const currentBranch = (root) => git(['branch', '--show-current'], { cwd: root }) || fail('the checkout is on no branch');
// The branch checked out, or null on a detached checkout (fault o: open must not refuse one).
const branchOrNone = (root) => git(['branch', '--show-current'], { cwd: root }) || null;

// The modules named by --blocked: repeated (--blocked a --blocked b) or with commas (a,b).
export function blockers(v) {
  const names = [].concat(v).filter((x) => typeof x === 'string').flatMap((x) => x.split(',')).map((x) => x.trim()).filter(Boolean);
  if (!names.length || [].concat(v).some((x) => x === true)) fail('say --blocked <module> "<why>"');
  for (const n of names) if (!/^[a-z0-9-]+$/.test(n)) fail(`${n} is not a module's name`);
  return [...new Set(names)];
}

// 1. branch <name> [--into <branch>]: from the newest commit of the branch pull requests go into,
// with one empty commit so that a pull request can open, made without moving the session's checkout.
export function branch(ctx, name, into) {
  if (!BRANCH.test(name || '')) fail('name the branch job/<module>.<n> or work/<what>');
  const had = git(['ls-remote', '--heads', 'origin', `refs/heads/${name}`], { cwd: ctx.root });
  if (had) { ctx.log(`${name} exists already at ${had.split(/\s/)[0]}`); return 0; }
  const base = intoBranch(ctx, loadConfig(ctx.root), into);
  git(['fetch', '-q', 'origin', `refs/heads/${base}`], { cwd: ctx.root });
  const tip = git(['rev-parse', 'FETCH_HEAD'], { cwd: ctx.root });
  const c = git(['commit-tree', `${tip}^{tree}`, '-p', tip, '-m', `Start ${name}`], { cwd: ctx.root });
  pushPace(ctx);
  git(['push', '-q', 'origin', `${c}:refs/heads/${name}`], { cwd: ctx.root });
  ctx.log(`${name} made from ${base} at ${tip.slice(0, 10)}; its first commit is ${c}`);
  return 0;
}

// The role a command's pacing is held to (pace.mjs): the context's, else P4_ROLE, else from the repository.
export const roleOf = (ctx) => ctx.role ?? roleFor(ctx.root);
// Takes a place under pace.mjs's limits for this machine, as the context's clock and file say.
export const paceFor = (ctx, kind) => take({ kind, role: roleOf(ctx), slug: ctx.slug, file: ctx.paceFile, nowMs: ctx.nowMs, wait: ctx.wait });

// Each push, `branch`'s included, waits for the role's share of GitHub's six pushes a minute to one repository, counted
// across this machine's runs of the tool (pace.mjs).
export function pushPace(ctx) {
  paceFor(ctx, 'push');
}

// The job's record on its pull request: one comment, written only by the job's session. A record that a notice needs
// no change (`notice_needs_no_change`) is kept beside whatever a later flag writes.
function writeJobRecord(ctx, n, data) {
  const had = ctx.gh.comments(ctx.slug, n).find((c) => parseBlock(c.body, RECORD_MARK));
  const kept = parseBlock(had?.body, RECORD_MARK)?.data?.notice_needs_no_change;
  const body = block(RECORD_MARK, { ...(kept && !data.notice_needs_no_change ? { notice_needs_no_change: kept } : {}), ...data });
  return had ? ctx.gh.editComment(ctx.slug, had.id, body) : ctx.gh.addComment(ctx.slug, n, body);
}

// The declaration on a pull request (build text 5, section 5): one comment, `<!-- process4-meaning -->`, written only by
// the session that owns the pull request, holding one line for each item whose meaning it changes (`meaning`), and one
// for each item the tool found changed whose domain and range the job knows are the same (`same`: push --same, design
// part 2, section 7, "The insides only"); a later line for the same item takes its place.
function writeMeaning(ctx, n, { meaning: added = [], same: sameAdded = [] }) {
  const had = ctx.gh.comments(ctx.slug, n).find((c) => parseBlock(c.body, MEANING_MARK));
  const was = parseBlock(had?.body, MEANING_MARK)?.data ?? {};
  const held = meaningsOf(was.meaning);
  const heldSame = (Array.isArray(was.same) ? was.same : []).filter((x) => x && typeof x.item === 'string');
  const data = { meaning: [...held.filter((x) => !added.some((y) => y.item === x.item)), ...added] };
  const same = [...heldSame.filter((x) => !sameAdded.some((y) => y.item === x.item)), ...sameAdded];
  if (same.length) data.same = same;
  const body = block(MEANING_MARK, data);
  if (had) ctx.gh.editComment(ctx.slug, had.id, body); else ctx.gh.addComment(ctx.slug, n, body);
}

/**
 * The words given with push's flags, each paired with its flag: --blocked (one reason for all its modules), --meaning
 * and --same (one line each, in turn). From the order the words were given in, where it is known (util.mjs, ORDER);
 * otherwise in this order: the block's reason, the --meaning lines, the --same lines.
 */
function pushLines(a, by, meanings, sames) {
  const order = a[ORDER];
  if (!order) {
    const rest = a._.slice(by ? 1 : 0);
    return { reason: by ? a._[0] : undefined, meaning: rest.slice(0, meanings.length), same: rest.slice(meanings.length, meanings.length + sames.length), extra: rest.length - meanings.length - sames.length };
  }
  const out = { reason: undefined, meaning: [], same: [], extra: 0 };
  const pending = [];
  let blockedSeen = false;
  let word = 0;
  // the command's own words (`push`) come first, and are no longer among the words given
  let skip = order.filter((k) => k === '_').length - a._.length;
  for (const k of order) {
    if (k === '_' && skip > 0) { skip--; continue; }
    if (k === 'blocked') { if (!blockedSeen) pending.push('blocked'); blockedSeen = true; } else if (k === 'meaning' || k === 'same') pending.push(k);
    else if (k === '_') {
      const line = a._[word++];
      const to = pending.shift();
      if (to === 'blocked') out.reason = line; else if (to) out[to].push(line); else out.extra++;
    }
  }
  return out;
}

// 2. push [--blocked <module> "<why>" | --unblocked "<why>"] [--meaning <item> "<was; is now>"]... [--same <item> "<why>"]...
// [--notice-nothing "<why>"]: the current branch to the same-named branch, never forced. --unblocked rewrites the job's
// record when a block ends by ARCH's decision rather than by the blocking module's merge. --meaning (repeated) declares,
// on the branch's pull request, a change of meaning under the same means (design part 2, section 7): each a changed item
// when the pull request merges. --same (repeated) records on it that an item the tool finds changed keeps its domain and
// range, with one line why: that item then tells no one (design part 2, section 7, "The insides only"). --notice-nothing
// [--notice <n>] records, for an open job, that the notices that reached it, up to the block's count now or to the n-th
// it names, need no change: its recorded pass then stands for them (design part 2, section 7, "What a told module
// does"); written in the job's record alone, which the required run reads. First the uses file of each module the push changes, and of a job's own module, is
// rewritten from the code as pushed and committed, so the push carries it (design part 2, section 7; usescmd.mjs). No
// check of the file is made.
// After a push: warn when the working tree still has uncommitted changes to TRACKED files, which `git push` (HEAD) did not
// carry — the tool commits only the uses files it writes, so a session's own edits are pushed only once it has committed them
// (the owner's "Decision: build the job-commit fix", 3 December 2026; the job-commit gap). A print, not a gate: the push has
// already happened and is not undone, so this adds no stop (rule 2); it only tells the session what was left behind. Untracked
// files are left out, so a module's built outputs (never committed, job rule 10) raise no false alarm.
function warnUncommitted(ctx) {
  const dirty = git(['status', '--porcelain', '--untracked-files=no'], { cwd: ctx.root }).split('\n').filter(Boolean);
  if (!dirty.length) return;
  ctx.log(`warning: ${dirty.length} tracked file(s) have uncommitted changes that this push did NOT carry (the tool pushes only committed work and the uses files it writes). If they are your work, commit them with git and push again; never commit built files (rule 10):`);
  for (const line of dirty) ctx.log(`  ${line}`);
}

// The tool's own commits on the remote branch that the checkout lacks — `branch`'s start commit, `open`'s restart merge
// (advanceOntoBase) — are brought into the checkout before a push, so the push is not refused for the tool's own work
// (civicsmith, 7 Dec 2026: a job and the coordinator each had a first push refused as non-fast-forward). Only the
// commits on the remote's first-parent line are read: a restart merge's second parent is the tranche's, already merged.
// Any other commit there is someone else's: nothing is brought in, and the push is refused as before, never forced.
// Whether the branch's job is a conversion, read from the job block on its open pull request; and, of a conversion, the
// changes of meaning its pull request already declares (the same read of its comments), which its merge tells no one of.
function conversionOf(ctx, name) {
  const pr = ctx.gh.prForBranch(ctx.slug, name);
  const comments = pr ? ctx.gh.comments(ctx.slug, pr.number) : [];
  const conversion = comments.some((c) => parseBlock(c.body, JOB_MARK)?.data?.kind === 'conversion');
  return { conversion, declared: conversion ? meaningsOf(comments.map((c) => parseBlock(c.body, MEANING_MARK)?.data).find(Boolean)?.meaning) : [] };
}

const TOOL_COMMIT = /^(Start (job|work|drop)\/\S+|Merge \S+ into \S+ at a restart \(bring it onto the current version\))$/;
function bringToolCommitsIn(ctx, name) {
  const cwd = ctx.root;
  if (git(['fetch', '-q', 'origin', `refs/heads/${name}`], { cwd, allowFail: true }).code !== 0) return;
  const there = git(['rev-parse', 'FETCH_HEAD'], { cwd });
  if (git(['merge-base', '--is-ancestor', there, 'HEAD'], { cwd, allowFail: true }).code === 0) return;
  // Below `branch`'s start commit the line is the base's, as it stood when the branch was made: where the base took
  // merges after this checkout was cloned, those are not anyone's work on this branch, and come in with the start commit
  // (civicsmith's coordinator, 12 Dec 2026: a role's second record branch, made after the tranche had merged, was refused).
  const subjects = git(['rev-list', '--first-parent', `HEAD..${there}`], { cwd }).split('\n').filter(Boolean)
    .map((c) => git(['log', '-1', '--format=%s', c], { cwd }));
  const startAt = subjects.indexOf(`Start ${name}`);
  const lacked = startAt < 0 ? subjects : subjects.slice(0, startAt + 1);
  if (!lacked.every((m) => TOOL_COMMIT.test(m))) return;
  const env = { ...process.env, GIT_AUTHOR_NAME: 'Claude', GIT_AUTHOR_EMAIL: 'noreply@anthropic.com', GIT_COMMITTER_NAME: 'Claude', GIT_COMMITTER_EMAIL: 'noreply@anthropic.com' };
  if (git(['merge', '-q', '--no-edit', there], { cwd, env, allowFail: true }).code !== 0) {
    git(['merge', '--abort'], { cwd, allowFail: true });
    fail(`${name} on GitHub has the tool's commit ${there.slice(0, 10)} that this checkout lacks, and it would not merge in here; commit or put aside your changes, merge origin/${name}, and push again`);
  }
  ctx.log(`brought in the tool's commit(s) on ${name} that this checkout lacked (${there.slice(0, 10)})`);
}

export function push(ctx, a) {
  const name = currentBranch(ctx.root);
  const cfg = loadConfig(ctx.root);
  if (!(BRANCH.test(name) || DROP.test(name)) || name === 'main' || name === cfg?.tranche_branch) fail(`${name} is not a working branch; push only job/, work/ and drop/ branches`);
  const by = a.blocked === undefined ? null : blockers(a.blocked);
  if (a.unblocked !== undefined && (by || typeof a.unblocked !== 'string' || !a.unblocked)) fail('say --unblocked "<why>", without --blocked');
  const nothing = a['notice-nothing'];
  if (nothing !== undefined && (typeof nothing !== 'string' || !nothing.trim() || Array.isArray(nothing))) fail('say --notice-nothing "<why>"');
  if (a.notice !== undefined && nothing === undefined) fail('say --notice <n> only with --notice-nothing "<why>"');
  noticeNamed(a.notice);
  const items = a.meaning === undefined ? [] : [].concat(a.meaning);
  const sames = a.same === undefined ? [] : [].concat(a.same);
  const words = pushLines(a, by, items, sames);
  if (by && !words.reason) fail('say --blocked <module> "<why>"');
  const bad = (list, lines) => list.some((x) => x === true || !String(x)) || lines.length !== list.length || lines.some((l) => !String(l ?? '').trim());
  if (bad(items, words.meaning)) fail('say --meaning <item> "<what it was; what it is now>", once for each item');
  if (bad(sames, words.same)) fail('say --same <item> "<why its domain and range are the same>", once for each item');
  if (words.extra > 0) fail('a word is given that no flag takes; say each line with its flag');
  const meaning = items.map((item, i) => ({ item: String(item), line: String(words.meaning[i]).trim() }));
  const same = sames.map((item, i) => ({ item: String(item), why: String(words.same[i]).trim() }));
  const job = name.match(JOB)?.[1] ?? null;
  bringToolCommitsIn(ctx, name);
  const kept = {};
  const { conversion, declared } = job ? conversionOf(ctx, name) : { conversion: false, declared: [] };
  // In store mode nothing is committed for the uses, so the commits go to GitHub first and the uses are sent after: a store
  // that does not answer then leaves the job's work on its branch, not only on its machine (civicsmith, 9 Dec: four jobs'
  // converted work held locally while the store failed; a re-run sends the uses). Otherwise the uses files are committed first.
  const store = storeMode(ctx);
  const sendOut = () => {
    pushPace(ctx);
    const send = () => git(['push', '-q', 'origin', `HEAD:refs/heads/${name}`], { cwd: ctx.root, allowFail: true });
    let r = send();
    // the tool's own commit (ARCH's correction's restart merge) landed on the branch while this push ran: brought in as at the
    // start, and sent once more; anyone else's commit is still refused (civicsmith screens-settings, 10 Dec)
    if (r.code !== 0 && /non-fast-forward|fetch first|\[rejected\]/.test(r.stderr)) {
      bringToolCommitsIn(ctx, name);
      pushPace(ctx);
      r = send();
    }
    if (r.code !== 0) fail(`git push failed: ${r.stderr.trim()}`);
    const at = git(['rev-parse', 'HEAD'], { cwd: ctx.root });
    ctx.log(`pushed ${at} to ${name}`);
    return at;
  };
  const early = store ? sendOut() : null;
  let changedUses;
  try {
    changedUses = writeUsesFiles(ctx, name, { job, conversion, keep: job ? kept : null });
  } catch (e) {
    if (early && !String(e.message).includes(`pushed ${early.slice(0, 10)}`)) e.message = `pushed ${early.slice(0, 10)} to ${name}, but ${e.message}`;
    throw e;
  }
  const sha = early ?? sendOut();
  warnUncommitted(ctx);
  // The store's uses for each module whose uses file this push rewrote, so the merge gate reads the job's head providers, and
  // a job's own module always: unchanged, a duplicate; so a re-run records a refresh its first run could not (decision 6).
  sendModuleUses(ctx, [...new Set([...changedUses, ...(job ? [job] : [])])], { did: `pushed ${sha.slice(0, 10)} to ${name}`, branch: name });
  // The job's new head (the store decides, part 2): a pass at an older head no longer stands in the store. Before its pull
  // request is open there is none to tell (open sends the head it opens at).
  if (job && serviceOn(cfg || {})) {
    const open = ctx.gh.prForBranch(ctx.slug, name);
    if (open) sendHead(ctx, open.number, sha, { did: `pushed ${sha.slice(0, 10)} to ${name}` });
  }
  // The preflight (the owner's choice A, 9 Dec 2026; preflight.mjs): whom the job's change would tell, from its module's
  // interface record here and the tranche tip's. It prints only, after the push, and any failure of it is a note (rule 2).
  // A conversion's pre-flight says of the changes of meaning its pull request already declares that no user is told of them;
  // those this push declares are said below, where they are declared.
  if (job) preflightSafe(ctx, job, kept, { conversion, declared: declared.filter((x) => !meaning.some((y) => y.item === x.item)) });
  const prOf2 = (what) => ctx.gh.prForBranch(ctx.slug, name) || fail(`${name} has no open pull request to ${what}`);
  if (a.blocked !== undefined) {
    const pr = prOf2('record the block on');
    const byV = by.length === 1 ? by[0] : by;
    const body = { pr: pr.number, by: byV, why: words.reason };
    const did = `recorded on pull request ${pr.number} that it is blocked by ${by.join(' and ')}`;
    // A re-run (decision 6): where the record already holds this block, its fact is sent first under its own key; where the
    // store takes it (it lacked it), that was the re-run, and nothing is written again. A duplicate is a block recorded
    // before (since ended): this one is new.
    const was = JOB.test(name) ? jobRecordOf(ctx.gh.comments(ctx.slug, pr.number)) : null;
    const held = was?.data?.blocked;
    if (held && JSON.stringify(held.by) === JSON.stringify(byV) && held.why === words.reason
      && sendJobEvent(ctx, 'blocked', pr.number, body, { extra: blockInstance(was.comment, held), did: `pushed ${sha.slice(0, 10)} to ${name}` }).duplicate === false) {
      ctx.log(`pull request ${pr.number}'s record says already that it is blocked by ${by.join(' and ')}; recorded in the store`);
    } else {
      const at = new Date(ctx.nowMs()).toISOString().replace(/\.\d+Z$/, 'Z');
      const written = writeJobRecord(ctx, pr.number, { blocked: { by: byV, why: words.reason, at } });
      ctx.log(`recorded on pull request ${pr.number}: blocked by ${by.join(' and ')}`);
      // The job's block, so the store sees it blocked. The body matches `state import`'s job.blocked (by, why), and so does
      // the key: this block's instance.
      if (JOB.test(name)) sendJobEvent(ctx, 'blocked', pr.number, body, { extra: blockInstance(written, { at }), did });
    }
  }
  if (a.unblocked !== undefined) {
    const pr = prOf2('record on');
    const was = jobRecordOf(ctx.gh.comments(ctx.slug, pr.number));
    const did = `recorded on pull request ${pr.number} that it goes on`;
    // A re-run (decision 6): the record says so already, naming the block it ended; only the fact is sent again.
    if (!was?.data?.blocked && was?.data?.unblocked === a.unblocked && was.data.ended) {
      ctx.log(`pull request ${pr.number}'s record says already that it goes on (${a.unblocked})`);
      if (JOB.test(name)) sendJobEvent(ctx, 'unblocked', pr.number, { pr: pr.number }, { extra: was.data.ended, did });
    } else {
      const ended = was?.data?.blocked ? blockInstance(was.comment, was.data.blocked) : null; // the block this ends, read before the write
      const written = writeJobRecord(ctx, pr.number, { unblocked: a.unblocked, ...(ended && serviceOn(cfg || {}) ? { ended } : {}) });
      ctx.log(`recorded on pull request ${pr.number}: going on (${a.unblocked})`);
      // The block ended by ARCH's decision (design part 2 §3), so the store clears it. `state import` has no job.unblocked (it
      // reads only the record's current block); the live path sends it. Keyed by the block it ends (kept in the record as
      // `ended` where a store is configured, for a re-run), so a later block's end is a fact of its own, not a duplicate of the first.
      if (JOB.test(name)) sendJobEvent(ctx, 'unblocked', pr.number, { pr: pr.number }, { extra: ended ?? blockInstance(written), did });
    }
  }
  if (meaning.length || same.length) {
    const pr = prOf2(meaning.length ? 'declare the change of meaning on' : 'record the same domain and range on');
    writeMeaning(ctx, pr.number, { meaning, same });
    for (const x of meaning) ctx.log(`declared on pull request ${pr.number}: a change of meaning of ${x.item} (${x.line})`);
    // A conversion declares no change of meaning, and its merge tells no one (design part 2, section 7): the declaration is
    // recorded as any other, and the job is told that no notice will carry it. A note only: nothing is refused.
    if (conversion && meaning.length) ctx.log(`note: pull request ${pr.number} is ${job}'s conversion, and a conversion's merge tells no one: no user is told by notice of the change of meaning declared of ${meaning.map((x) => x.item).join(', ')}. Report it to ARCH, who places it.`);
    for (const x of same) ctx.log(`recorded on pull request ${pr.number}: ${x.item} keeps its domain and range (${x.why}); it tells no one`);
  }
  if (nothing !== undefined) {
    const pr = prOf2('record on');
    const value = recordNoticeNeedsNoChange(ctx, pr.number, nothing.trim(), noticeNamed(a.notice));
    if (JOB.test(name)) answerToStore(ctx, pr, value);
  }
  return 0;
}

// The live mirror of a notice answered as needing no change: where the job's recorded pass (or no record needed) now stands
// for the notices, tell the store as a pass, so its notice hold clears and the job can merge — the answer sent nothing, so the
// store held the job for ever (the second audit of 7 Dec, finding 1). A no-op without a service, and where the record does
// not stand (the job must still run its tests) nothing is sent. Not recorded, the command fails (decision 6); a re-run
// rewrites the same answer and sends it under the same key.
function answerToStore(ctx, pr, value) {
  if (!base(loadConfig(ctx.root) || {}).url) return;
  let record;
  try {
    let jobBlock; let jobRecord;
    ({ jobBlock, jobRecord, record } = recordsOf(ctx, pr.number));
    const st = recordStands(record?.data, pr.head.sha, jobBlock, { usesOnly: usesOnly(ctx.root, pr.head.ref), jobRecord });
    if (!st.ok && recordNeed(scopeForPR(ctx, pr, { jobBlock, related: false }), jobBlock, jobRecord).needed) return;
  } catch (e) {
    ctx.log(`note: the answer was recorded on GitHub; whether its pass stands could not be judged (${e.message}); the job's next p4 test tells the store`);
    return;
  }
  sendJobEvent(ctx, 'tests', pr.number, { pr: pr.number, passed: true, count: record?.data?.passed ?? 0, cause: 'unknown', answered: 'notice needs no change' },
    { extra: `${pr.head.sha}:answered:${value.notice_seq}`, did: `recorded on pull request ${pr.number} that its notices need no change` });
}

/** The notice count a job names with --notice <n> (the last notice it read), or null where it names none. */
function noticeNamed(v) {
  if (v === undefined) return null;
  const k = Number(v);
  return Number.isInteger(k) && k > 0 && !Array.isArray(v) ? k : fail('say --notice <n>, the count of the last notice read (the job block\'s notice_seq)');
}

/**
 * An open job's record that the notices that reached it need no change (design part 2, section 7): the job's record's
 * `notice_needs_no_change` { notice_seq, why }, written only in the job's record, the job's own comment; the job block is
 * ARCH's and is never written here (design part 4, sections 4 and 11: one writer for each record). `notice_seq` is the
 * job block's notice count read at the moment of recording, or, where the job names the last notice it read
 * (`--notice <n>`), that count, never above the block's: the record answers the notices up to it and none that comes
 * later, so a notice `notify` adds after the job read its block still needs the job's answer. The required run reads
 * the job's record, and the recorded pass then stands for those notices (testrecord.mjs). Returns the value recorded.
 */
function recordNoticeNeedsNoChange(ctx, n, why, named = null, record = null) {
  const comments = ctx.gh.comments(ctx.slug, n);
  const jb = jobBlockOf(comments);
  if (!jb) fail(`pull request ${n} has no job block: only a job records that a notice needs no change`);
  const seq = noticeSeq(jobView(ctx, n, jb.data)); // the notices the store counts for the job too
  if (!seq) fail(`no notice has reached the job of pull request ${n}; there is nothing to record`);
  if (named !== null && named > seq) fail(`the job of pull request ${n} counts ${seq} notice(s); there is no notice ${named}`);
  const value = { notice_seq: named ?? seq, why };
  // `record`, where given, is what the record says beside it (close's nothing_to_change); else it keeps what it says
  // A block the record carries keeps its own time through the rewrite (else the rewrite re-arms a block a merge had ended).
  const had = jobRecordOf(comments);
  const kept = { ...(record ?? had?.data ?? {}) };
  if (kept.blocked && !kept.blocked.at) kept.blocked = { ...kept.blocked, at: blockInstance(had?.comment) };
  writeJobRecord(ctx, n, { ...kept, notice_needs_no_change: value });
  ctx.log(`recorded on pull request ${n}: the notice(s) that reached the job, to notice ${value.notice_seq}, need no change (${why}); its recorded pass stands for them${value.notice_seq < seq ? `; notice(s) ${value.notice_seq + 1} to ${seq} still need the job's answer` : ''}`);
  return value;
}

// drop --tranche <name>: the tranche's merge into main run the other way, on its own branch
// drop/<name> from the tranche branch's tip. Each file that differs between main and the tranche
// branch and that a module owns (its files or tests, by either branch's module list) goes back to
// main's version, or is deleted where main has none. What stays as the tranche has it: process.json,
// everything under the process folder (the module list, each module's requirements file, the
// decision records) and each lane's folder, by either branch's config. Made without moving the
// session's checkout; opens a draft pull request into the tranche branch, which ARCH marks ready
// and merges with the existing commands.
export function drop(ctx, a) {
  const name = a.tranche;
  if (typeof name !== 'string' || !DROP.test(`drop/${name}`)) fail('say --tranche <name>');
  const head = `drop/${name}`;
  const cfg = needConfig(ctx.root);
  const tranche = cfg.tranche_branch;
  if (!tranche || tranche === 'main') fail(`${CONFIG_FILE} names no tranche branch apart from main`);
  if (git(['ls-remote', '--heads', 'origin', `refs/heads/${head}`], { cwd: ctx.root })) fail(`${head} exists already on origin; nothing made`);
  if (!git(['ls-remote', '--heads', 'origin', `refs/heads/${tranche}`], { cwd: ctx.root })) fail(`the tranche branch ${tranche} that ${CONFIG_FILE} names is not on origin`);
  const tipOf = (b) => { git(['fetch', '-q', 'origin', `refs/heads/${b}`], { cwd: ctx.root }); return git(['rev-parse', 'FETCH_HEAD'], { cwd: ctx.root }); };
  const tip = tipOf(tranche);
  const main = tipOf('main');

  // Both branches' configs and module lists: a module either names owns its files.
  const cfgs = [loadConfig(ctx.root, tip), loadConfig(ctx.root, main)].filter(Boolean);
  const modules = cfgs.flatMap((c, i) => loadModules(ctx.root, c, i === 0 ? tip : main));
  const kept = (f) => f === CONFIG_FILE || cfgs.some((c) => underPath(f, c.process_folder.replace(/\/?$/, '/'))
    || (c.lanes || []).some((l) => typeof l?.folder === 'string' && l.folder && underPath(f, l.folder.replace(/\/?$/, '/')))
    || modules.some((m) => f === requirementsFile(c, m.name)));

  const differs = git(['diff', '--no-renames', '--name-only', '-z', main, tip], { cwd: ctx.root }).split('\0').filter(Boolean);
  // A module's uses file is written from its code (design part 2, section 7): it goes back to main's with that code, and so
  // does its copies file, the authored home of the uses file's copies (PR 9), as those did inside the uses file. In store
  // mode no uses file is the data (a file git still holds is left as it is): the store's sets go back to main's instead
  // (uses.copy, below).
  const store = storeMode(ctx);
  const usesFile = (f) => cfgs.some((c) => (!store && isUsesPath(c, f)) || isCopiesPath(c, f));
  const files = differs.filter((f) => usesFile(f) || (ownerOf(modules, f) && !kept(f) && !(store && cfgs.some((c) => isUsesPath(c, f)))));
  if (!files.length) fail(`nothing to restore: no file a module owns differs between main and ${tranche}`);

  // main's version of each, into a separate index made from the tranche's tip.
  const wanted = new Set(files);
  const onMain = new Map();
  for (const l of git(['ls-tree', '-r', '-z', main], { cwd: ctx.root }).split('\0').filter(Boolean)) {
    const tab = l.indexOf('\t');
    const path = l.slice(tab + 1);
    if (!wanted.has(path)) continue;
    const [mode, , sha] = l.slice(0, tab).split(' ');
    onMain.set(path, `${mode},${sha},${path}`);
  }
  const dir = mkdtempSync(join(tmpdir(), 'p4-drop-'));
  const env = {
    GIT_INDEX_FILE: join(dir, 'index'),
    GIT_AUTHOR_NAME: 'Claude', GIT_AUTHOR_EMAIL: 'noreply@anthropic.com',
    GIT_COMMITTER_NAME: 'Claude', GIT_COMMITTER_EMAIL: 'noreply@anthropic.com',
  };
  let c;
  try {
    git(['read-tree', tip], { cwd: ctx.root, env });
    for (const f of files) {
      if (onMain.has(f)) git(['update-index', '--add', '--cacheinfo', onMain.get(f)], { cwd: ctx.root, env });
      else git(['update-index', '--force-remove', '--', f], { cwd: ctx.root, env });
    }
    const tree = git(['write-tree'], { cwd: ctx.root, env });
    c = git(['commit-tree', tree, '-p', tip, '-m', `Drop tranche ${name}: module code and tests back to main's`], { cwd: ctx.root, env });
  } finally { rmSync(dir, { recursive: true, force: true }); }
  const restored = files.filter((f) => onMain.has(f)).length;
  const deleted = files.length - restored;
  pushPace(ctx);
  git(['push', '-q', 'origin', `${c}:refs/heads/${head}`], { cwd: ctx.root });
  ctx.log(`${head} made from ${tranche} at ${tip.slice(0, 10)}; its commit is ${c}`);
  const pr = ctx.gh.createPR(ctx.slug, {
    head, base: tranche, title: `Drop tranche ${name}`, draft: true,
    body: `Drops tranche ${name}: each module's code and tests on ${tranche} go back to main's (${restored} file(s) restored, ${deleted} deleted). Requirements files, the module list, ${CONFIG_FILE}, the decision records and the lanes' folders stay as they are. Opened by the Process4 tool.`,
  });
  ctx.log(`pull request ${pr.number}: ${pr.html_url}`);
  ctx.log(`${restored} file(s) restored to main's, ${deleted} deleted`);
  // In store mode each module the drop restores (one owning a file it restores or deletes, by either branch's module list, or
  // whose copies file it puts back) has main's set on the drop's branch, pointed at, not sent again (uses.copy from the
  // store's line `main`), none where main has none; its merge makes them current.
  if (store) {
    const restoredModules = [...new Set(files.map((f) => ownerOf(modules, f)?.name ?? (cfgs.some((x) => isCopiesPath(x, f)) ? f.slice(f.lastIndexOf('/') + 1, -'.copies.json'.length) : null)).filter(Boolean))].sort();
    sendUsesCopy(ctx, { from: 'main', to: head, commit: c, modules: restoredModules }, { did: `opened pull request ${pr.number} from ${head}` });
    return 0;
  }
  // A module whose uses file the drop deletes (main has none: its conversion is reverted) has no uses on the drop's branch, so
  // its merge leaves the store with none for it (jobevents.mjs sendUsesNone); a file put back to main's is read at that merge.
  const gone = files.filter((f) => !onMain.has(f) && cfgs.some((x) => isUsesPath(x, f))).map((f) => f.slice(f.lastIndexOf('/') + 1, -'.uses.json'.length));
  sendUsesNone(ctx, head, c, gone, { did: `opened pull request ${pr.number} from ${head}` });
  return 0;
}

// The job's starting instructions: the job text filled in with names and addresses only.
export function jobText(ctx, cfg, { module, branch: b, url }) {
  const text = readFileSync(new URL('job.md', TEXTS), 'utf8');
  const fill = { '<module>': module, '<product>': ctx.slug, '<branch>': b, '<pull request>': url, '<fetch line>': fetchLine(cfg) };
  return Object.entries(fill).reduce((t, [k, v]) => t.split(k).join(v), text);
}


// The newest remote job branch of a module.
function newestJobBranch(ctx, module) {
  const refs = git(['ls-remote', '--heads', 'origin', 'refs/heads/job/*'], { cwd: ctx.root });
  const jobs = refs.split('\n').map((l) => l.split(/\s/)[1]?.replace('refs/heads/', '').match(JOB)).filter((m) => m && m[1] === module);
  const top = jobs.sort((a, b) => Number(b[2]) - Number(a[2]))[0];
  return top ? top[0] : fail(`no branch job/${module}.<n>; make it with branch first`);
}

function printJob(ctx, cfg, pr) {
  ctx.log(`pull request ${pr.number}: ${pr.html_url}`);
  const job = jobBlockOf(ctx.gh.comments(ctx.slug, pr.number));
  if (!job) return;
  // with the notices the store holds for the job and its count (noticestore.mjs jobView)
  const data = jobView(ctx, pr.number, job.data);
  ctx.log('job block:');
  ctx.log(JSON.stringify(data, null, 2));
  printStoreNotices(ctx, pr, data);
  ctx.log('starting instructions:');
  ctx.log(jobText(ctx, cfg, { module: job.data.module, branch: pr.head.ref, url: pr.html_url }));
}

// The most reasons of one notice `open` prints where they are in the store, and the most characters of each;
// `related <pr> --reasons` prints all, whole.
export const PRINT_REASONS = 40;
export const PRINT_REASON_CHARS = 400;
// A block's notices whose reasons are in the store (noticestore.mjs): for each, its provider, merged pull request and count,
// then its first reasons without their before and after, each cut to a line's length, and one line for the rest, so a large
// notice does not fill the job's session. Only the set's first pieces are read (firstReasons). A set the store does not
// give is said, as every reader reads it: the whole module's tests run.
function printStoreNotices(ctx, pr, data) {
  for (const n of storeNotices(data)) {
    const got = firstReasons(ctx, n, data.module, PRINT_REASONS);
    if (got.why) { ctx.log(`note: the reasons from ${n.from} (pull request ${n.merged}) could not be read from the store (${got.why}); the whole module's tests run`); continue; }
    ctx.log(`notice from ${n.from} (pull request ${n.merged}): ${got.count} reason(s), in the store${got.reasons.length ? `; the first ${got.reasons.length}, without their before and after:` : ''}`);
    for (const r of got.reasons) {
      const { before, after, ...rest } = r;
      const line = JSON.stringify(rest);
      ctx.log(`  ${line.length > PRINT_REASON_CHARS ? `${line.slice(0, PRINT_REASON_CHARS)} ... (${line.length} characters)` : line}`);
    }
    if (got.count > got.reasons.length) ctx.log(`  and ${got.count - got.reasons.length} more`);
    ctx.log(`  p4 related ${pr.number} lists the tests these reasons choose; p4 related ${pr.number} --reasons prints every reason whole`);
  }
}

// At a restart — a version move, an account switch, or a block that ended — a job's branch is brought onto its base's
// (the tranche's) newest commit BEFORE the job reads its instructions, so a branch made before a version move carries the
// new process.json (the new pinned version) when its restarted session bootstraps the tool from the fetch line. Without
// this a pre-move branch restarts onto the old tool (config.mjs trancheConfig note, 4 Dec 2026; the owner's fix A). ARCH
// runs `open` to hand a restarted session its text, so advancing here lands the version before that session's fetch line
// reads it, which `bringBaseIn` at test time cannot (the fetch line has already run). Done without the session's checkout,
// as `open` moves none: the base is merged into the branch with a plain merge commit (git merge-tree, never a rebase or a
// force, as bringBaseIn merges a base in) and pushed. Where the two do not merge cleanly nothing is changed and the job's
// session is told to merge by hand, as its first step. Already up to date, a pull request into main, or a drop's, is left as it is; a re-run is a no-op.
// Only a job branch is advanced (a work/ branch's base is left alone).
function advanceOntoBase(ctx, pr) {
  const branch = pr.head?.ref || '';
  const baseRef = pr.base?.ref;
  if (!JOB.test(branch) || !baseRef || baseRef === 'main' || DROP.test(branch)) return;
  if (git(['fetch', '-q', 'origin', `refs/heads/${baseRef}`], { cwd: ctx.root, allowFail: true }).code !== 0) return;
  const baseTip = git(['rev-parse', 'FETCH_HEAD'], { cwd: ctx.root });
  if (git(['fetch', '-q', 'origin', `refs/heads/${branch}`], { cwd: ctx.root, allowFail: true }).code !== 0) return;
  const head = git(['rev-parse', 'FETCH_HEAD'], { cwd: ctx.root });
  if (git(['merge-base', '--is-ancestor', baseTip, head], { cwd: ctx.root, allowFail: true }).code === 0) return;
  // Only a version move is brought in: where the base names the process version the head names, the base moved by other
  // work alone (a provider's merge, which notifies this job), and the branch is left where it is. Merging that in moved a
  // tested head off its test record each time a job re-read its block with `open` after a notice, so no `push
  // --notice-nothing` answer let a recorded pass stand (civicsmith ARCH #79, 11 Dec).
  const versionAt = (c) => { const r = git(['show', `${c}:process.json`], { cwd: ctx.root, allowFail: true }); try { return r.code === 0 ? JSON.stringify(JSON.parse(r.stdout).process ?? null) : null; } catch { return null; } };
  const atBase = versionAt(baseTip);
  if (atBase !== null && atBase === versionAt(head)) return;
  const mt =git(['merge-tree', '--write-tree', head, baseTip], { cwd: ctx.root, allowFail: true });
  // The hand is the job's own session: only a job changes its module's files, ARCH none, and until `open` prints the job's
  // text there is no session to do it. So the text is still printed, this first step before it (civicsmith ARCH #89, 12 Dec:
  // two jobs ready again after a block could not be opened, and no text said whose hand).
  if (mt.code !== 0) {
    ctx.log(`${branch} does not merge cleanly with ${baseRef} (the branch is left as it is). The job's session does this first, before anything in its text: merge ${baseRef} into ${branch} by hand, resolve the conflicts in its own module's files (one in any other file it reports to ARCH and stops), push, then start again from its fetch line.`);
    return;
  }
  const tree = mt.stdout.split('\n')[0].trim();
  const env = { GIT_AUTHOR_NAME: 'Claude', GIT_AUTHOR_EMAIL: 'noreply@anthropic.com', GIT_COMMITTER_NAME: 'Claude', GIT_COMMITTER_EMAIL: 'noreply@anthropic.com' };
  const made = git(['commit-tree', tree, '-p', head, '-p', baseTip, '-m', `Merge ${baseRef} into ${branch} at a restart (bring it onto the current version)`], { cwd: ctx.root, env });
  pushPace(ctx);
  git(['push', '-q', 'origin', `${made}:refs/heads/${branch}`], { cwd: ctx.root });
  ctx.log(`${branch} lacked ${baseRef}'s newest commit ${baseTip.slice(0, 10)}: merged it in and pushed ${made.slice(0, 10)} so the restart runs on the current version`);
  sendHead(ctx, pr.number, made, { did: `pushed ${made.slice(0, 10)} to ${branch}` }); // its new head (the store decides, part 2)
}

// open --module <name> --correction "<what>", on a conversion's job already open: ARCH names the correction of a test of the
// module's own that already fails on the tranche branch, which the job found once its tests ran (design part 2, section 3;
// civicsmith ARCH #71's fault of 9 Dec: only the opening wrote the block). It joins the block's `correction` list, the block
// rewritten in place; the same words again add nothing. Only a conversion's block takes one (an ordinary job's failing test
// is its own work).
function addCorrection(ctx, pr, module, what, comments) {
  if (typeof what !== 'string' || !what.trim()) fail('say --correction "<the correction, in one line>"');
  const c = comments.find((x) => parseBlock(x.body, JOB_MARK));
  const data = c && parseBlock(c.body, JOB_MARK)?.data;
  if (!data) fail(`pull request ${pr.number} has no job block to name the correction in`);
  if (data.kind !== 'conversion') fail(`pull request ${pr.number} is ${module}'s ${data.kind || 'ordinary'} job: only a conversion's block takes a correction (part 2, section 3)`);
  const list = Array.isArray(data.correction) ? data.correction : [];
  if (list.includes(what.trim())) { ctx.log(`its job block names that correction already`); return; }
  const body = block(JOB_MARK, { ...data, correction: [...list, what.trim()] });
  if (body.length > NOTICE_LIMIT) fail(`the job block would pass GitHub's comment limit with that correction; say it in fewer words`);
  ctx.gh.editComment(ctx.slug, c.id, body);
  ctx.log(`named the correction in ${module}'s job block (pull request ${pr.number}); tell the job to read its block again (open --module ${module})`);
}

// 3. open --module <name> | --title "<t>" [--into-main | --into <branch>] [--branch <b>]: a draft pull request.
// With no pull request to open, prints the one open for the branch and its job block.
export function open(ctx, a) {
  const cfg = loadConfig(ctx.root);
  const module = typeof a.module === 'string' ? a.module : null;
  const here = branchOrNone(ctx.root);
  const name = typeof a.branch === 'string' ? a.branch
    : module && !JOB.test(here || '') ? newestJobBranch(ctx, module)
      : here || fail('the checkout is detached; name the branch with --branch <b>');
  if (module && name.match(JOB)?.[1] !== module) fail(`${name} is not a job branch of ${module}`);
  const had = ctx.gh.prForBranch(ctx.slug, name);
  // A job's pull request that opened while GitHub refused its job block (too large, before blocks were cut to fit) is
  // given its block now; any other open pull request is only printed.
  const hadComments = had && module ? ctx.gh.comments(ctx.slug, had.number) : [];
  const blockless = had && module && !hadComments.some((c) => parseBlock(c.body, JOB_MARK));
  if (had && !blockless) {
    if (module && a.correction !== undefined) addCorrection(ctx, had, module, a.correction, hadComments);
    if (module) recordOpened(ctx, cfg, had, module);
    advanceOntoBase(ctx, had); printJob(ctx, cfg, had); return 0;
  }
  if (!module && typeof a.title !== 'string') fail('say --module <name> or --title "<title>"');
  const base = a['into-main'] ? 'main' : intoBranch(ctx, cfg, a.into);
  if (!module) {
    const pr = ctx.gh.createPR(ctx.slug, { head: name, base, title: a.title, body: `Opened by the Process4 tool from ${name}.`, draft: true });
    ctx.log(`pull request ${pr.number}: ${pr.html_url}`);
    return 0;
  }
  needConfig(ctx.root);
  // ARCH's hour holds the account's (K3): each job it opens counts JOB_CHARGE in it, kept on this machine only; where
  // the hour has no room, the opening waits for it. Where the product's write lease is in use this takes nothing: the job's
  // own writes take their own leases (pace.mjs).
  if (roleOf(ctx) === 'arch') paceFor(ctx, 'charge');
  git(['fetch', '-q', 'origin', `refs/heads/${base}`], { cwd: ctx.root });
  const store = recordStore(ctx);
  const read = store.readRecords();
  const { records } = read;
  stopGate(ctx, records); // A5: no job pull request is opened while the owner's stop stands
  const waiting = records['waiting-work']?.data?.work || [];
  const round = records.round?.data || {};
  // Whether the module has had its conversion: a merged job pull request of kind conversion (build text 1b, command 9).
  const allInto = ctx.gh.allPRs(ctx.slug, base).filter((p) => p.base?.ref === base);
  const prsInto = allInto.filter((p) => JOB.test(p.head?.ref || ''));
  const dropAt = dropMergedAt(allInto);
  // Where a state service is configured, the store's build_state decides it, as it did for next-job's pick (PR 8), so the job's
  // kind is one the machine takes (never an ordinary job before the conversion, nor a second conversion).
  const held = serviceOn(cfg) ? storeAnswer(ctx, cfg)?.states?.[module] : null;
  const converted = (m) => (held ? held.build_state !== 'needs-conversion'
    : hasConverted(prsInto, convertedBlocks(ctx, prsInto, (k) => jobBlockOf(ctx.gh.comments(ctx.slug, k))?.data || null), m, dropAt));
  const w = workOf({ requirements: { [module]: readAt(ctx.root, requirementsFile(cfg, module), 'FETCH_HEAD') }, waiting, round, converted }, module);
  const { mine, notices, kind, waits } = w;
  // A conversion's work is the conversion alone; the module's other work waits for its next job.
  const job = { module, work: workLines(w), kind };
  // The items whose meaning the placed work changes, which ARCH names as `meaning` entries in waiting work (design part 2,
  // section 7; build text 5, sections 2 and 5): each a changed item when the job's pull request merges.
  const meaning = meaningsOf(mine.filter((w) => w.kind === 'meaning'));
  if (meaning.length) job.meaning = meaning;
  // Requirements not yet met that the tranche's scope leaves for later are named, so the job knows they are not its work.
  if (waits.length) job.not_this_tranche = waits;
  // Each notice's reasons for this module: from its entry where it carries them, else from the notice comments on its
  // merged pull request (noticecomments.mjs).
  const comments = new Map();
  // A notice whose reasons are in the store (its entry says `store`) is copied as its pointer, with one guard reason, and no
  // reason is read (noticestore.mjs).
  const reasons = notices.map((w) => (w.store === true ? [guardReason(w.from)] : noticeReasons(ctx.gh, ctx.slug, w, comments)));
  // The notices the job carries, by provider and merged pull request, so a re-run of notify knows it has them (no repeats).
  if (notices.length) job.notices = notices.map((w) => (w.store === true ? pointer(w.from, w.merged, w) : { from: w.from, merged: Number(w.merged) }));
  const bodies = jobBlockComments(job, notices, reasons);
  const n = Number(name.match(JOB)[2]);
  const pr = had || ctx.gh.createPR(ctx.slug, { head: name, base, title: `${module}: job ${n}`, body: `The job for ${module}. Its work is in the job block below.`, draft: true });
  writeJobBlock(ctx.gh, ctx.slug, pr.number, bodies, hadComments);
  const did = `opened pull request ${pr.number} for ${module}`;
  // Record the job's opening in the state service where one is configured (a no-op otherwise; not recorded, the command
  // fails, decision 6). The shared keyed fact job.opened is canonical ({pr, module}) so it is byte-identical to the
  // import/reconcile send and collapses to one event; the live-only metadata (the job's kind, the acting session that started
  // it) rides its own separate keys, so it never collides with the shared fact ("Decision: B", 4 Dec 2026).
  // A notice that waited untried (round.mjs untried) reaches its module here, in this job: the store is told it arrived, which
  // `notify <pr>` left unsent, so the merge's record of who was told names the module. Sent before the opening, as a notice
  // that waits tried is: the job's row then holds no notice time, and its first pass is not one made before a notice. Its
  // items are not read here. (A run again, once the pull request is open, does not send it: recordOpened.)
  sendArrived(ctx, notices.filter(untried).map((w) => ({ module, from: w.from, merged: w.merged })), { did });
  sendOpened(ctx, pr.number, module, job.kind, did, pr.head?.sha);
  sendCarried(ctx, pr.number, module, job.notices, { did }); // which sets this job answers, so the store keeps them until it ends
  if (mine.length) {
    // The entries the job block now carries are taken out of the record as it stands when it is written (recordstore.mjs
    // update): an entry another writer placed since this command read it, for this module or any other, stays.
    // A notice is named by what it is (module, provider, merged pull request, digest), not by its entry's text: one a pass of
    // `notify --sweep` marked failed between this command's read and this write is the notice the job now carries, and goes too.
    const name = (w) => (w?.kind === 'notice' ? JSON.stringify([w.module, w.from, Number(w.merged), w.digest ?? null]) : JSON.stringify(w));
    const took = new Set(mine.map(name));
    store.update('waiting-work', (had) => ({ ...had, work: (had.work || []).filter((w) => !took.has(name(w))) }), { did, first: read });
  }
  printJob(ctx, cfg, pr);
  return 0;
}

function sendOpened(ctx, n, module, kind, did, head = null) {
  // held: an opening the store already holds under this key in an older tool's wider body (civicsmith capture, pull request
  // 1964, opened 4 Dec: `open` on its restart was refused 409) is the same opening of the same pull request: recorded.
  sendJobEvent(ctx, 'opened', n, { pr: n, module }, { did, held: true });
  sendJobEvent(ctx, 'kind', n, { pr: n, kind }, { did, held: true });
  sendJobEvent(ctx, 'starter', n, { pr: n, started_by: actingSession() }, { did, held: true });
  if (head) sendHead(ctx, n, head, { did }); // the head it opens at (the store decides, part 2)
}

// A re-run of `open --module` once its pull request is open (decision 6): the opening's facts are sent again (the same keys,
// so the store takes what it lacks), and the waiting work the job block carries is cleared from the waiting-work record where
// the first run could not (an entry placed since, which the block does not name, stays for the module's next job).
function recordOpened(ctx, cfg, pr, module) {
  if (!serviceOn(cfg || {}) || !JOB.test(pr.head?.ref || '')) return;
  const jb = jobBlockOf(ctx.gh.comments(ctx.slug, pr.number))?.data;
  if (!jb) return;
  const did = `pull request ${pr.number} for ${module} is open`;
  sendOpened(ctx, pr.number, module, jb.kind || 'ordinary', did, pr.head?.sha);
  if (pr.state === 'open') sendCarried(ctx, pr.number, module, jb.notices, { did });
  const store = recordStore(ctx);
  const lines = new Set(jb.work || []);
  store.update('waiting-work', (had) => {
    const work = had.work || [];
    const kept = work.filter((w) => !(w.module === module && lines.has(describe(w))));
    return kept.length !== work.length ? { ...had, work: kept } : null;
  }, { did });
}

// A starting job's block, kept under the size of one comment as notify keeps a running job's (the owner's decision B of
// 25 Nov 2026; choice 6): each notice's reasons go in whole where they fit; otherwise every reason loses its before and
// after (cutReason); where still too large, they spill into further comments on the job's pull request, never collapsing
// to the whole module's tests (the owner's 29 Nov fold, Group 1 rule 4; noticecomments.mjs jobBlockBodies). Fails
// plainly, before any pull request is opened, only where the job's fields alone pass the size of one comment.
export function jobBlockComments(job, notices, reasons) {
  if (!notices.length) return [block(JOB_MARK, job)];
  return jobBlockBodies((uses) => ({ ...job, uses }), '', [], reasons.flat()).bodies;
}

// 4. ready <pr>: marks ready only where the test record stands for the head commit, or where nothing needs a record:
// the scope, judged as the required run's verdict judges it, is nothing and no notice has reached the job. Otherwise
// marks nothing and says why. In the process repository every pull request is into main: its scope is nothing.
// Where a state service is configured (the store decides, part 2): a job the store holds held-flaw — a design question with
// ARCH after its third failed run — is not marked (ARCH restarts or ends the work); and the mark is sent to the store with the
// head it was made at (job.ready, job.head), so the store holds the job running until then.
// On a pull request ready already whose head has no run of the required check at all, it starts one (startRequiredRun).
export function ready(ctx, n) {
  const before = ctx.gh.getPR(ctx.slug, n) || fail(`there is no pull request ${n}`);
  // Nothing to mark: said plainly, ending ok (build text 1b, command 4).
  if (before.merged_at) { ctx.log(`pull request ${n} is merged; there is nothing to mark ready`); return 0; }
  if (before.state === 'closed') { ctx.log(`pull request ${n} is closed; there is nothing to mark ready`); return 0; }
  // Ready already: a re-run (decision 6) sends the mark and the no-test answer a first run could not record, and writes the
  // conversion's report where it is not yet written; with a service off nothing is sent, as before. Where its head has no
  // run of the required check, one is started; a run in any state is left (results and test's re-run read it).
  const again = before.draft === false;
  if (again) {
    const run = requiredRuns(ctx, before.head.sha)[0];
    if (run) ctx.log(`pull request ${n} is ready already; nothing marked (${requiredCheck(ctx.root)} on ${before.head.sha.slice(0, 10)} is ${run.status}${run.conclusion ? `, ${run.conclusion}` : ''}: ${run.html_url})`);
    else startRequiredRun(ctx, n, before.head.sha);
  }
  const cfg = loadConfig(ctx.root) || {};
  const told = serviceOn(cfg) && JOB.test(before.head?.ref || '');
  if (again && !told) return 0;
  const { jobBlock, jobRecord, record } = recordsOf(ctx, n);
  const st = recordStands(record?.data, before.head.sha, jobBlock, { usesOnly: usesOnly(ctx.root, before.head.ref), jobRecord });
  const mark = (pr) => {
    const did = `marked pull request ${n} ready`;
    sendHead(ctx, n, pr.head?.sha, { did });
    sendReady(ctx, n, { did });
  };
  if (!again && st.ok) ctx.log(st.why);
  if (!st.ok) {
    const need = recordNeed(scopeForPR(ctx, before, { jobBlock, related: false }), jobBlock, jobRecord);
    if (need.needed) { if (again) { mark(before); return 0; } fail(`not marked ready: ${st.why} (${need.why})`); }
    if (!again) ctx.log(`no test record needed: ${need.why}`);
  }
  if (!again && told) {
    const module = jobBlock?.module || before.head.ref.match(JOB)[1];
    const held = serviceView(cfg, 'build-states', {}, { call: ctx.serviceCall })?.[module]?.build_state;
    if (held === 'held-flaw') fail(`not marked ready: the store holds ${module} held-flaw, a design question with ARCH after its failed runs; ARCH restarts or ends the work`);
  }
  if (!again) ctx.gh.markReady(ctx.slug, n);
  const pr = again ? before : ctx.gh.getPR(ctx.slug, n);
  if (pr.draft) fail(`pull request ${n} is still a draft`);
  if (!again) ctx.log(`pull request ${n} is ${pr.state} and ready; the required run ${requiredCheck(ctx.root)} has been asked for`);
  // A job ready with no test run needed stands as a pass would, so the store can merge it (it reached ready-to-merge only on
  // a passing job.tests, so such a job held in-progress for ever: the second audit of 7 Dec, 1).
  if (!st.ok && JOB.test(pr.head?.ref || '')) sendJobEvent(ctx, 'tests', n, { pr: n, passed: true, count: 0, cause: 'unknown', answered: 'no test run needed' }, { extra: `${pr.head.sha}:none`, did: `marked pull request ${n} ready` });
  if (JOB.test(pr.head?.ref || '')) mark(pr);
  if (jobBlock?.kind === 'conversion' && !(again && ctx.gh.comments(ctx.slug, n).some((c) => parseBlock(c.body, CONVERSION_MARK)))) conversionReport(ctx, pr, jobBlock.module);
  return 0;
}

export const CONVERSION_MARK = 'process4-conversion';

// The conversion report fits one comment, as a notice comment and a job block do (NOTICE_LIMIT, under GitHub's 65,536):
// its `waits` (one line per place still outside the standard) and `copies` can run long for a barely-converted module.
// The tool refuses nothing for size (design part 6 §5), so where the whole report is too large it keeps the largest prefix
// of each list that fits and records how many it left out, rather than fail the write (the fault jurisdictions #7 hit on a
// Worker conversion: HTTP 422, "Body is too long"). `waits` is trimmed first (the longer list), then `copies`.
export function fitReport(data) {
  const fits = (d) => block(CONVERSION_MARK, d).length < NOTICE_LIMIT;
  let d = data;
  for (const key of ['waits', 'copies']) {
    if (fits(d)) break;
    const full = Array.isArray(d[key]) ? d[key] : [];
    if (!full.length) continue;
    const at = (k) => {
      const x = { ...d, [key]: full.slice(0, k) };
      if (k < full.length) x[`${key}_cut`] = `${full.length - k} of ${full.length} left out: too large for one comment`;
      return x;
    };
    let lo = 0; let hi = full.length;
    while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); if (fits(at(mid))) lo = mid; else hi = mid - 1; }
    d = at(lo);
  }
  return d;
}

/**
 * The conversion's report (build text 1b, command 4; build text 5, section 5), written once a conversion job is marked
 * ready, for the owner's review, and rewritten in place: from the module's uses file at the head, and from the base as
 * `uses` reads it, the places outside the standard gone, by rule; the copies; the places still outside, with what each waits
 * on; the time from the pull request's opening to `ready`; and the cost, "unmeasured" where it cannot be read.
 */
function conversionReport(ctx, pr, module) {
  const at = (ref) => { const f = git(['fetch', '-q', 'origin', ref], { cwd: ctx.root, allowFail: true }); return f.code === 0 ? git(['rev-parse', 'FETCH_HEAD'], { cwd: ctx.root }) : null; };
  const baseSha = at(`refs/heads/${pr.base.ref}`);
  const headSha = at(`refs/heads/${pr.head.ref}`) ?? pr.head.sha;
  const cfg = loadConfig(ctx.root, headSha) ?? loadConfig(ctx.root);
  const head = usesFor(ctx, [module], { branch: pr.head.ref, head: headSha, commit: headSha, cfg }).get(module);
  // The base, read as `uses` reads it: the module's code there, under the coding standard (usescmd.mjs).
  let base = null;
  if (baseSha) {
    const tmp = mkdtempSync(join(tmpdir(), 'p4-conversion-'));
    try {
      const tree = loadTree(writeOut(ctx.root, baseSha, tmp));
      if (tree.byId.has(module)) base = usesReading(tree, module, baseSha, { read: usesReader(ctx, { current: true, dir: tree.root, cfg: tree.cfg }) }).data;
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }
  const count = (u) => { const c = {}; for (const o of u?.outside ?? []) c[o.rule ?? '?'] = (c[o.rule ?? '?'] ?? 0) + 1; return c; };
  const was = count(base), now = count(head);
  const converted = {};
  for (const [rule, k] of Object.entries(was)) if (k > (now[rule] ?? 0)) converted[rule] = k - (now[rule] ?? 0);
  const mins = Math.max(0, Math.round((ctx.nowMs() - Date.parse(pr.created_at ?? new Date(ctx.nowMs()).toISOString())) / 60000));
  const data = {
    converted: base ? converted : 'unknown: the base could not be read',
    copies: (head?.copies ?? []).map((c) => `${c.file}${c.line ? `:${c.line}` : ''}${c.pointer ? ` ${c.pointer}` : ''} ${c.provider ? `${c.provider} ` : ''}${c.item ?? ''}`.trim()),
    waits: (head?.outside ?? []).map((o) => `${o.rule ?? '?'} ${o.file}:${o.line ?? ''}: ${o.waitsOn ?? 'nothing named'}`),
    time: `${Math.floor(mins / 60)}h ${mins % 60}m`,
    cost: 'unmeasured',
  };
  if (!head) data.note = `the head holds no uses file of ${module} that can be read`;
  const body = block(CONVERSION_MARK, fitReport(data));
  const had = ctx.gh.comments(ctx.slug, pr.number).find((c) => parseBlock(c.body, CONVERSION_MARK));
  if (had) ctx.gh.editComment(ctx.slug, had.id, body); else ctx.gh.addComment(ctx.slug, pr.number, body);
  ctx.log(`the conversion's report is written on pull request ${pr.number}: ${Object.entries(converted).map(([r, k]) => `${r} ${k}`).join(', ') || 'no place converted'}; ${data.waits.length} place(s) still outside`);
}

// 14. results <pr>: the test record's standing, then the required run's state on the head commit.
export function results(ctx, n) {
  const pr = ctx.gh.getPR(ctx.slug, n);
  const { jobBlock, jobRecord, record } = recordsOf(ctx, n);
  const st = recordStands(record?.data, pr.head.sha, jobBlock, { usesOnly: usesOnly(ctx.root, pr.head.ref), jobRecord });
  // Where there is no record, say whether one is needed, as `ready` judges it (recordNeed).
  let none = null;
  if (!record) {
    try { const need = recordNeed(scopeForPR(ctx, pr, { jobBlock, related: false }), jobBlock, jobRecord); if (!need.needed) none = need.why; } catch { /* say only what the record says */ }
  }
  if (none) ctx.log(`test record: none needed: ${none}`);
  else ctx.log(`test record: ${st.ok ? 'stands' : 'does not stand'}: ${st.why}`);
  const d = record?.data;
  if (d) ctx.log(`  ${d.result} at ${String(d.commit).slice(0, 10)}: ${d.passed} passed, ${d.failed} failed, scope ${d.scope}, notice ${d.notice_seq}, ${d.fails_total} failed run(s) in all, written ${d.written}`);
  const required = requiredCheck(ctx.root);
  const runs = ctx.gh.checkRuns(ctx.slug, pr.head.sha, required).sort((x, y) => String(y.started_at).localeCompare(String(x.started_at)));
  // A run cancelled by a newer one (`ready` cancels the draft's) is not the result. Where every
  // run so far was cancelled, the newer one has not yet made its check: waiting (fault k).
  const r = runs.find((x) => !CANCELLED.includes(x.conclusion));
  if (!r && runs.length) { ctx.log(`waiting: ${required} on ${pr.head.sha.slice(0, 10)} has no run that was not cancelled yet (newest: ${runs[0].html_url})`); return 0; }
  if (!r || r.status !== 'completed') { ctx.log(`waiting: ${required} on ${pr.head.sha.slice(0, 10)} ${r ? `is ${r.status}: ${r.html_url}` : 'has not started'}`); return 0; }
  if (r.conclusion === 'success') { ctx.log(`passed: ${required} on ${pr.head.sha.slice(0, 10)}: ${r.html_url}`); return 0; }
  ctx.log(`failed (${r.conclusion}): ${required} on ${pr.head.sha.slice(0, 10)}: ${r.html_url}`);
  const out = ctx.gh.jobLog(ctx.slug, r.id);
  if (out) ctx.log(out.trimEnd().split('\n').slice(-40).join('\n'));
  return 0;
}

// The standing notes in force, or none where the repository has no shared state.
function notesInForce(ctx, records) {
  if (records) return liveNotes(records['standing-notes']?.data);
  const store = recordStore(ctx);
  const issue = store.findIssue();
  if (!issue) return [];
  return liveNotes(store.readAll(issue)['standing-notes']?.data);
}

// Reads every shared-state record once, fail-safe. Where no shared state exists yet (no issue), there is nothing to read, so
// it returns {}. Where the state service is unreachable, a stop cannot be ruled out, so it declines rather than returning an
// empty set that would let work proceed (design part 6 §7 A5). Any other read error propagates as a plain failure.
function readState(ctx) {
  const store = recordStore(ctx);
  try {
    const issue = store.findIssue();
    return issue ? store.readAll(issue) : {};
  } catch (e) {
    if (e && e.unreachable) fail('the state service is unreachable, so the owner\'s stop cannot be ruled out; declining until it can be read (fail-safe, design part 6 §7 A5)');
    throw e;
  }
}

// A5 (design part 6 §7 "the two gates", approved by the owner 30 Nov 2026): the tool declines work while the owner's stop
// stands. next-job, open (a job), merge and walk open call this first. `records` is passed where the caller already read the
// state (so no second read); otherwise it self-reads, fail-safe. No stop record, or a cleared one, lets work proceed.
export function stopGate(ctx, records) {
  const stop = (records ?? readState(ctx))?.stop?.data;
  if (stop && stop.stopped) fail(`the owner's stop stands${stop.words ? `: "${stop.words}"` : ''}; the tool declines work until it is lifted (A5)`);
}

// A job's merge waits for the modules it uses (design part 2, section 8; build text 1b, command 6), once merge has found its
// tests stand after every notice that reached it: the direct
// providers it uses, earlier in the order, read at the tranche branch's newest commit and at the job's head commit (the
// union): each with an open job that is not blocked holds it. Not theirs in turn (the Group 1-6 fold, 3e); a transitive
// ripple is carried by the notice after the provider merges. Returns the jobs it waits for, as lines.
function jobWaits(ctx, pr, module) {
  const store = recordStore(ctx);
  const issue = store.findIssue();
  const view = readView(ctx, { records: issue ? store.readAll(issue) : {} });
  if (!view.modules.some((m) => m.name === module)) return [];
  const tip = git(['rev-parse', 'FETCH_HEAD'], { cwd: ctx.root });
  // The job's head commit too: a use the job adds holds it as well. Fetched by its branch where it is not here.
  const has = (sha) => /^[0-9a-f]{40}$/.test(sha || '') && git(['cat-file', '-e', `${sha}^{commit}`], { cwd: ctx.root, allowFail: true }).code === 0;
  let head = pr.head?.sha;
  if (!has(head)) {
    const f = git(['fetch', '-q', 'origin', `refs/heads/${pr.head.ref}`], { cwd: ctx.root, allowFail: true });
    head = has(head) ? head : f.code === 0 ? git(['rev-parse', 'FETCH_HEAD'], { cwd: ctx.root }) : null;
    if (!head) ctx.log(`note: could not fetch ${pr.head.ref}; the uses are read at ${pr.base.ref}'s newest commit only`);
  }
  const lines = [];
  const ats = [{ current: true, commit: tip }, ...(head ? [{ branch: pr.head.ref, head, commit: head }] : [])];
  for (const u of earlierUsesAt(ctx, ats, module)) {
    const open = openJob(view, u.module);
    if (open && open.number !== pr.number && !isBlocked(view, u.module, open)) lines.push(`waits for ${u.module} (pull request ${open.number})`);
  }
  return lines;
}

// 6. merge <pr>: the owner's hold; for a job, its tests after every notice and the modules it uses; then one merge
// commit guarded by the head commit id.
export function merge(ctx, n) {
  const records = readState(ctx); // read once, fail-safe, for both the held-merge note and the job stop gate (A5)
  const pr = ctx.gh.getPR(ctx.slug, n) || fail(`there is no pull request ${n}`);
  // Merged already: a re-run (decision 6) records the merge's facts a first run could not; GitHub is not asked again. Its
  // gates are passed over: the merge has happened, and the store is to hold it whether or not the owner's stop now stands.
  if (pr.merged_at) {
    ctx.log(`pull request ${n} is merged already${pr.merge_commit_sha ? ` (${pr.merge_commit_sha})` : ''}; nothing merged${serviceOn(loadConfig(ctx.root) || {}) ? '; its merge is recorded in the store' : ''}`);
    const merged = pr.head?.ref?.match(JOB)?.[1];
    if (merged) unansweredBack(ctx, n, merged);
    mergeFacts(ctx, pr, pr.merge_commit_sha, `pull request ${n} is merged on GitHub`, records);
    return 0;
  }
  const held = notesInForce(ctx, records).find((x) => x.kind === 'held-merge' && Number(x.pull_request) === n);
  if (held) { ctx.log(`held: the owner holds pull request ${n} ("${held.words}"); not merged`); return 0; }
  const module = pr.head?.ref?.match(JOB)?.[1];
  if (module) {
    // A5: a job's development does not merge while the owner's stop stands (design part 4 §10, "interrupts each job"). An
    // administrative merge — a record of the owner's words (the stop itself among them), the version-move config, the state
    // config — is not development; it lands while stopped so an update can proceed and the stop can be recorded (part 6 §7).
    stopGate(ctx, records);
    // Its tests must stand after every notice that reached it (answeredNow); read again after every wait, before GitHub merges.
    answeredNow(ctx, n, module);
    const cfg = loadConfig(ctx.root) || {};
    if (base(cfg).url) {
      // The service backend decides the wait from the merge-queue view (y off, matching the design: any open provider job
      // holds). It merges only on verdict 'merges'; 'waits', 'unknown' (including a module whose uses the store does not yet
      // hold) and a job the store does not list ready all hold — fail-safe, never forcing a merge on an incomplete log.
      let q;
      try { q = serviceView(cfg, 'merge-queue', {}, { call: ctx.serviceCall }); }
      catch (e) { if (e && e.unreachable) fail('the state service is unreachable, so the merge cannot be checked; not merging (fail-safe)'); throw e; }
      const row = q.ready.find((r) => r.pr === n);
      if (!row || row.verdict !== 'merges') {
        const nr = (q.not_ready || []).find((r) => r.pr === n);
        const why = !row ? (nr ? nr.why : 'the store does not list it as ready to merge yet')
          : row.verdict === 'held' ? "the owner's stop stands (the store holds every merge while it does)"
          : row.verdict === 'unknown' ? (row.uses_known === false ? "the store does not yet know its module's uses" : 'the store cannot say nothing holds it')
            : `it waits for ${row.holders.map((h) => h.module).join(', ')}`;
        ctx.log(`pull request ${n} not merged: ${why} (the store decides the wait on this backend; fail-safe)`);
        return 0;
      }
    } else {
      const waits = jobWaits(ctx, pr, module);
      if (waits.length) {
        for (const l of waits) ctx.log(l);
        ctx.log(`pull request ${n} not merged: ${module} uses ${waits.length === 1 ? 'a module whose job is' : 'modules whose jobs are'} open; merge it once ${waits.length === 1 ? 'that job has' : 'those have'} merged`);
        return 0;
      }
    }
  }
  // GitHub's "1 merged pull request per minute", per repository: the newest merge into any branch of it.
  const last = ctx.gh.closedPRs(ctx.slug).map((p) => p.merged_at).filter(Boolean).sort().pop();
  const since = last ? ctx.nowMs() - Date.parse(last) : Infinity;
  if (since < 60000) { ctx.log(`waiting ${Math.ceil((60000 - since) / 1000)} s since the last merge into ${ctx.slug}`); ctx.wait(60000 - since); }
  // GitHub's "Required status check ... is expected" where the head has no run of it: `ready` starts one (startRequiredRun).
  // "... is in progress": the newest run on the head, the one GitHub requires, has not ended; a run that passed on the same head
  // while the pull request was a draft checked nothing (it passes at once), so it is not the verdict.
  const expected = (words) => (/status check .* is expected/i.test(words) && !requiredRuns(ctx, pr.head.sha).length
    ? `${words}; no ${requiredCheck(ctx.root)} run exists on ${pr.head.sha.slice(0, 10)}: run ready ${n}, which starts it`
    : /status check .* is in progress/i.test(words) ? `${words}; the newest ${requiredCheck(ctx.root)} run on ${pr.head.sha.slice(0, 10)} has not ended (a pass while it was a draft checked nothing): run merge ${n} again once results ${n} says passed` : words);
  // A refusal while that run is in progress: merge waits for it to end (up to ten minutes, saying so) and asks once more; the
  // run must still pass, as GitHub's rule, which the tool does not repeat (the owner's decision of 11 December 2026).
  let r;
  let refused = null;
  // A job's notices are read again after every wait (the merge rate's and the run's above, the pacer's and a rate limit's
  // inside the request), right before GitHub is asked: a notice told the job meanwhile holds it as answeredNow says.
  const before = module ? () => answeredNow(ctx, n, module) : undefined;
  const ask = () => {
    try { r = ctx.gh.mergePR(ctx.slug, n, pr.head.sha, `Merge pull request #${n} from ${pr.head.ref}`, before); refused = r?.merged ? null : { words: r?.message || 'no answer' }; }
    catch (e) { if (!(e instanceof Fail)) throw e; refused = { words: e.message, thrown: true }; }
  };
  ask();
  if (refused && /status check .* is in progress/i.test(refused.words) && runEnds(ctx, pr.head.sha)) ask();
  // GitHub's "Base branch was modified" where another merge into the base landed in the same moment: nothing of this pull
  // request changed, so it is asked once more after a short wait (civicsmith, 12 Dec: 2511 and 2523, each merged on a re-run).
  if (refused && /base branch was modified/i.test(refused.words)) { ctx.log('GitHub says the base branch was modified by another merge: asking once more'); ctx.wait(5000); ask(); }
  if (refused) fail(refused.thrown ? expected(refused.words) : `GitHub did not merge pull request ${n}: ${expected(refused.words)}`);
  ctx.log(`merged pull request ${n} into ${pr.base.ref}: ${r.sha}`);
  if (module) unansweredBack(ctx, n, module);
  mergeFacts(ctx, pr, r.sha, `merged pull request ${n} on GitHub`, records);
  return 0;
}

// A job's tests must stand after every notice that reached it, on either backend (design part 2, sections 3 and 8): GitHub's
// records are the ground, with the notices the store counts for the job where it counts them (jobView; notify then tells an
// open job in the store alone, and a carry the store did not record fails notify, so it stays owed).
function answeredNow(ctx, n, module) {
  const { jobBlock, jobRecord, record } = recordsOf(ctx, n);
  if (noticeAfterTests(record?.data, jobBlock, jobRecord)) fail(`a notice reached ${module}'s job after its tests ran; it must run p4 test again`);
}

// Once merged, the job's notices read once more (before the store holds the job merged, so it still counts them): one told it
// after merge's last read, which its tests did not answer, goes back to waiting work for the module's next job, as close puts
// back a plain close's (civicsmith contradiction, pull request 2412, 12 Dec). A run again for a merged pull request does it too.
function unansweredBack(ctx, n, module) {
  const { jobBlock, jobRecord, record } = recordsOf(ctx, n);
  noticesBack(ctx, n, module, jobBlock, noticesUnanswered(record?.data, jobBlock, jobRecord), true);
}

// Whether the newest required run on the head ends within MERGE_RUN_WAIT, read every MERGE_RUN_POLL; said as it waits.
const MERGE_RUN_WAIT = 600000;
const MERGE_RUN_POLL = 30000;
function runEnds(ctx, head) {
  const name = `the newest ${requiredCheck(ctx.root)} run on ${head.slice(0, 10)}`;
  const until = ctx.nowMs() + MERGE_RUN_WAIT;
  for (let said = false; ; said = true) {
    const run = requiredRuns(ctx, head)[0];
    if (!run) return false;
    if (run.status === 'completed') { ctx.log(`${name} has ended (${run.conclusion}); asking GitHub once more`); return true; }
    if (!said) ctx.log(`${name} is in progress: waiting for it to end (up to ten minutes), then asking GitHub once more`);
    const left = until - ctx.nowMs();
    if (left <= 0) { ctx.log(`${name} has not ended in ten minutes`); return false; }
    ctx.wait(Math.min(MERGE_RUN_POLL, left));
  }
}

// The merge's facts in the store (a no-op where none is configured; not recorded, the command fails: decision 6). job.merged
// is the canonical shared fact ({pr}) so it collapses with the import/reconcile send; the merging session rides its own
// separate key job.mergedby, so the divergent metadata never 409s the shared fact ("Decision: B", 4 Dec 2026), and a re-run
// from another session finds it held. A drop pull request carries no module: the store reverts the dropped tranche's
// converted-state at once (register R7.1). A merge into the tranche branch sends the store each uses file it changed, once,
// as its uses set, for notify and related to read (PR 9; rows since Decision C); where the store takes a branch's sets, it
// makes the branch's sets merged instead, re-reading at the merge commit only the modules whose merged set is not the file
// the merge holds (jobevents.mjs sendUsesMerged); in store mode, only those whose set the merge does not make current, from
// their code (usescmd.mjs sendMergedUses). A merge into the tranche branch that gives a module a requirement not yet met within
// the round's scope (`records`, as merge read them) tells the store requirement.changed, after the job's own merge, so a module
// the merge froze carries it to the next round (jobevents.mjs sendRequirementChanges; any pull request: a job's, ARCH's own).
function mergeFacts(ctx, pr, sha, did, records) {
  const n = pr.number;
  const module = pr.head?.ref?.match(JOB)?.[1];
  if (module) {
    sendJobEvent(ctx, 'merged', n, { pr: n }, { did });
    sendJobEvent(ctx, 'mergedby', n, { pr: n, by: actingSession() }, { did, held: true });
  } else { const dropped = pr.head?.ref?.match(DROP)?.[1]; if (dropped) sendTrancheDropped(ctx, dropped, { did }); }
  const cfg = loadConfig(ctx.root) || {};
  if (sha && pr.base?.ref && pr.base.ref === cfg.tranche_branch) {
    sendRequirementChanges(ctx, sha, records?.round?.data, { did });
    sendMergedUses(ctx, { branch: pr.head?.ref, pr: n, commit: sha, head: pr.head?.sha }, { did });
  }
  // A tranche's merge into main, in store mode: main's sets become the current ones (the store's line `main`, which a drop
  // later restores from: G5), every module the store holds a set of on either line, none where none is current.
  if (sha && pr.base?.ref === 'main' && cfg.tranche_branch && cfg.tranche_branch !== 'main' && pr.head?.ref === cfg.tranche_branch && storeMode(ctx)) {
    const idx = usesIndexOf(ctx, cfg) || fail(storeUnread(new Error('its index did not answer'), `the merge of ${cfg.tranche_branch} into main`).message);
    sendUsesCopy(ctx, { from: null, to: 'main', commit: sha, modules: [...Object.keys(idx.modules || {}), ...Object.keys(idx.branch?.main || {})] }, { did });
  }
}

// 16. state read [<record>] [--repository <owner/name>]
export function stateRead(ctx, keys, a) {
  const slug = typeof a.repository === 'string' ? a.repository.replace(/^https:\/\/github\.com\//, '').replace(/\.git$/, '') : ctx.slug;
  const named = (Array.isArray(keys) ? keys : [keys]).filter(Boolean);
  for (const k of named) checkKey(k);
  // `--repository` reads ANOTHER repository's GitHub shared state directly; the service backend is for the current product
  // only, so a named repository always comes from its GitHub issue comments.
  const store = typeof a.repository === 'string' ? null : recordStore(ctx);
  const { issue, records } = store ? store.readRecords() : readRecords(ctx.gh, slug);
  ctx.log(issue.number ? `issue ${issue.number} of ${slug}` : `the state service for ${slug}`);
  const shown = named.length ? named : Object.keys(records);
  for (const k of shown) {
    const r = records[k] || { data: {}, words: '' };
    ctx.log(`== ${k}\n${JSON.stringify(r.data, null, 2)}${r.words ? `\n\n${r.words}` : ''}`);
  }
  // Each record printed is the copy this session now holds: its version is kept on this machine, and `state write` names it
  // as its write's base (recordstore.mjs READS_FILE). Only where the store tells versions.
  if (store?.versioned(records)) store.remember(Object.fromEntries(shown.map((k) => [k, { seq: records[k]?.seq ?? 0, at: records[k]?.at ?? null }])));
  return 0;
}

// Merged job pull requests into a branch, for the module-first note's ending.
function mergedJobs(ctx, base) {
  return ctx.gh.closedPRs(ctx.slug, base).filter((p) => p.merged_at && JOB.test(p.head?.ref || ''))
    .map((p) => ({ module: p.head.ref.match(JOB)[1], merged_at: p.merged_at.replace(/:\d\dZ$/, 'Z') }));
}

// 17. state write <record> --from <file> [--create [--process]]
export function stateWrite(ctx, key, a) {
  const store = recordStore(ctx);
  let issue;
  let records;
  if (a.create) {
    ({ issue, records } = store.create(a.process ? PROCESS_RECORDS : PRODUCT_RECORDS));
    if (!key) { ctx.log(issue.number ? `records made in issue ${issue.number}` : 'records made in the state service'); return 0; }
  }
  checkKey(key);
  if (typeof a.from !== 'string' || !existsSync(a.from)) fail('say --from <file>');
  let { data, words } = parseRecordFile(readFileSync(a.from, 'utf8'));
  // A handover is read at every start, so it is held to a cap, as the texts are to their budgets (the discipline gate).
  if (key.startsWith('handover-')) {
    const size = Buffer.byteLength(JSON.stringify(data), 'utf8') + Buffer.byteLength(words, 'utf8');
    if (size > HANDOVER_MAX) fail(`the ${key} record is ${size} bytes (its JSON and words), over the ${HANDOVER_MAX}-byte handover cap; fold it — keep what the next session must act on, and point to the rest`);
  }
  if (!issue)({ issue, records } = store.readRecords());
  if (key === 'lanes') { const why = laneRefusal(records.lanes?.data, data); if (why) fail(why); }
  if (key === 'standing-notes' && Array.isArray(data.notes)) {
    const cfg = loadConfig(ctx.root);
    const ends = { mergedJobs: cfg ? mergedJobs(ctx, cfg.tranche_branch) : [], round: records.round?.data || {} };
    const kept = data.notes.filter((x, _, all) => !noteEnded(x, all, ends));
    if (kept.length !== data.notes.length) ctx.log(`left out ${data.notes.length - kept.length} ended note(s)`);
    data = { ...data, notes: kept };
  }
  // A hand write is made from the copy `state read` last printed on this machine. Where the record has changed since that
  // read, writing the copy whole would drop what was written between, with no sign (civicsmith, 10 Dec: 54 notice entries
  // gone under a write made from an earlier copy). So the write names the version read as its base, and is refused where the
  // record has moved on. This corrects a write that destroyed data silently; it is not a new gate: a write made from the
  // record as it stands is taken as before, and so is one on a machine that never read the record (no base). The stop record
  // is left out: it is never an edited copy, always the owner's present word whole, and must not wait on a second read.
  // A record that already holds exactly what is written is no stale copy: a re-run of a write whose answer was lost (decision
  // 6) finds its own write there, and writes nothing (serviceWriteRecord), as before.
  const holds = records[key] && JSON.stringify({ data: records[key].data ?? {}, words: records[key].words ?? '' }) === JSON.stringify({ data, words });
  const read = a.create || key === 'stop' || holds ? null : store.lastRead(key);
  const stale = (now) => fail(`${key} is not written: the record changed since you read it${changedBy(now)}. Read it again (p4 state read ${key}), make your change to that copy, and write it.`);
  if (read && store.versioned(records) && (records[key]?.seq ?? 0) !== read.seq) stale(records[key]);
  // The work the record gives, told to the store before the record is written, so a re-run finds it still to tell (decision 6):
  // a flaw or a change of meaning ARCH places (waiting-work), the requirements a round record's scope takes in (round).
  if (key === 'waiting-work') sendSignals(ctx, waitingSignals(records['waiting-work']?.data?.work, data?.work, records.round?.data, hex));
  if (key === 'round') sendSignals(ctx, scopeSignals(ctx, loadConfig(ctx.root) || {}, records.round?.data, data));
  let body;
  let wrote = null;
  try { body = store.writeRecord(issue, records, key, data, words, { base: read ? read.seq : undefined, took: (answer) => { wrote = answer; } }); } catch (e) { if (e?.conflict) stale(e.conflict); throw e; }
  // the store-form notices the write took out, told to the store, which retires their sets no job carries (as clearNotices)
  if (key === 'waiting-work') clearedByHand(ctx, records['waiting-work']?.data?.work, data?.work, wrote);
  // what is written is now this session's copy: a second write made from it needs no read between
  if (wrote?.seq != null) store.remember({ [key]: { seq: wrote.seq, at: wrote.at ?? null } });
  else if (holds && store.versioned(records)) store.remember({ [key]: { seq: records[key].seq ?? 0, at: records[key].at ?? null } });
  // The GitHub backend hands back the comment body (a string); the service backend hands back the stored value.
  ctx.log(`wrote ${key}${issue.number ? ` in issue ${issue.number}` : ' to the state service'}: ${Buffer.byteLength(typeof body === 'string' ? body : JSON.stringify(body))} bytes`);
  return 0;
}

// A hand write of the waiting-work record that takes out notices whose reasons are in the store sends `notice.cleared` for
// them, module by module, once the write is made (process/research/notice-answer-design-12dec.md §3, orphan (b)); only where
// the store counts notices (answersNotices). An entry the write keeps (by module, provider and merge) is not cleared.
function clearedByHand(ctx, had, now, wrote) {
  const was = (Array.isArray(had) ? had : []).filter((w) => w?.kind === 'notice' && w.store === true && w.module);
  if (!was.length) return;
  try { if (!answersNotices(ctx)) return; } catch (e) { if (e?.unreachable) throw e; return; } // a store from before: as before
  const id = (w) => `${w.module}:${w.from}:${Number(w.merged)}`;
  const kept = new Set((Array.isArray(now) ? now : []).filter((w) => w?.kind === 'notice').map(id));
  const gone = was.filter((w) => !kept.has(id(w)));
  for (const module of [...new Set(gone.map((w) => w.module))]) {
    sendCleared(ctx, module, gone.filter((w) => w.module === module), { by: `hand${wrote?.seq ?? ''}`, did: 'wrote waiting-work' });
  }
  if (gone.length) ctx.log(`told the store that ${gone.length} waiting notice(s) were taken out: ${gone.map((w) => describe(w)).join('; ')}`);
}

// 5. close <pr> [--nothing-to-change "<why>"]: with the flag, first the job's record. A told job that finds nothing to
// change in its code (design part 2, section 7, "What a told module does") runs no test. Its uses file is rewritten from
// the code here and pushed where it changed. Where the job declared on its pull request an item of its own that changes
// with the provider's (push --meaning: a value computed from the changed item, or its bound handed back), or its uses file
// differs from its base's, the pull request is marked ready with no test (its scope is nothing, and the job's record says
// it found nothing to change and the notices need no change; ARCH merges it as any, and `notify` on that merge tells the
// declared items' users); otherwise it is closed unmerged. Only the job's record is written: the job block is ARCH's.
export function close(ctx, n, a) {
  const why = a['nothing-to-change'];
  if (why !== undefined && (typeof why !== 'string' || !why.trim())) fail('say --nothing-to-change "<why>"');
  const pr = ctx.gh.getPR(ctx.slug, n) || fail(`there is no pull request ${n}`);
  // Closed already, unmerged: a re-run (decision 6) records the close a first run could not; GitHub is not asked again.
  if (pr.state !== 'open' && !pr.merged_at && JOB.test(pr.head?.ref || '') && serviceOn(loadConfig(ctx.root) || {})) {
    ctx.log(`pull request ${n} is closed already; its close is recorded in the store`);
    const nothing = !!jobRecordOf(ctx.gh.comments(ctx.slug, n))?.data?.nothing_to_change; // as the first run sent it
    sendClosed(ctx, n, nothing, { did: `pull request ${n} is closed on GitHub` });
    sendUsesClosed(ctx, pr.head.ref, n, { did: `pull request ${n} is closed on GitHub` });
    return 0;
  }
  if (pr.state !== 'open') fail(`pull request ${n} is ${pr.merged_at ? 'merged' : pr.state} already`);
  if (why !== undefined) {
    const comments = ctx.gh.comments(ctx.slug, n);
    const jb = jobBlockOf(comments);
    if (jb && noticeSeq(jobView(ctx, n, jb.data))) recordNoticeNeedsNoChange(ctx, n, why.trim(), null, { nothing_to_change: why });
    else writeJobRecord(ctx, n, { nothing_to_change: why });
    ctx.log(`recorded on pull request ${n}: nothing to change`);
    const module = pr.head?.ref?.match(JOB)?.[1];
    const declared = meaningsOf(comments.map((c) => parseBlock(c.body, MEANING_MARK)?.data).find(Boolean)?.meaning);
    const usesDiffer = !!module && usesFileDiffers(ctx, pr, module);
    if (module && (usesDiffer || declared.length)) {
      if (declared.length) ctx.log(`pull request ${n} declares ${declared.map((x) => x.item).join(', ')} of ${module} changed with its provider: it merges, with no test, and its merge tells their users`);
      if (usesDiffer) ctx.log(`the uses file of ${module} differs from ${pr.base.ref}'s: pull request ${n} merges, with no test`);
      return ready(ctx, n);
    }
  }
  // The job's own facts first, as GitHub's records hold them (the store decides, part 3): a run, a head, a mark or a block its
  // command could not record and owes a re-run of would be lost with the pull request, as the job runs nothing on it after.
  // Whether the job found nothing to change, as its record says (this close's flag wrote it just now, or an earlier one did).
  let nothing = why !== undefined;
  const jobModule = pr.head?.ref?.match(JOB)?.[1];
  const comments = jobModule ? ctx.gh.comments(ctx.slug, n) : [];
  const jr = jobModule ? jobRecordOf(comments) : null;
  nothing ||= !!jr?.data?.nothing_to_change;
  if (jobModule && serviceOn(loadConfig(ctx.root) || {})) {
    const now = ctx.gh.getPR(ctx.slug, n) || pr;
    const r = sendJobFacts(ctx, jobOwnFacts(now, { jobRecord: jr, testRecord: testRecordOf(comments)?.data || null }));
    if (r.sent) ctx.log(`recorded ${r.sent} fact(s) of pull request ${n} the store lacked (its test run, head, mark or block, as GitHub holds them)`);
  }
  if (jobModule && !nothing) noticesBack(ctx, n, jobModule, jobView(ctx, n, jobBlockOf(comments)?.data)); // the store's notices too
  ctx.gh.closePR(ctx.slug, n);
  ctx.log(`closed pull request ${n} unmerged`);
  // The close of a job in the store where one is configured (a no-op otherwise; not recorded, the command fails: decision 6),
  // and of the branch's uses sets where the store holds any (jobevents.mjs sendUsesClosed).
  if (pr.head?.ref?.match(JOB)) sendClosed(ctx, n, nothing, { did: `closed pull request ${n} on GitHub` });
  sendUsesClosed(ctx, pr.head?.ref, n, { did: `closed pull request ${n} on GitHub` });
  return 0;
}

// A job closed unmerged with no nothing-to-change record answered none of the notices it carried (the owner's decision of 11
// December 2026): before the close, each its block names (`notices`, or a work line of a block from before `notices`) goes
// back into the waiting work, in the form notify writes it, for the module's next job; a re-run rewrites the same entries. A
// store pointer names a set the store keeps (a plain close leaves a job's sets standing); an entry of the comment form carries
// the block's own reasons inline, all of them for each notice (a reason does not say which notice brought it: more tests,
// never fewer), as the notice comments on the merged pull request hold none for a module told while its job was open; with
// none inline, the entry names the notice alone, and `open` reads the comments.
// A merged job's notices its tests did not answer (testrecord.mjs noticesUnanswered: one that reached it while merge waited)
// go back the same way (`list`), so `merge` and `close` put them back alike.
function noticesBack(ctx, n, module, data, list = null, merged = false) {
  if (!list) { const all = jobNotices(data); list = [...all.filter((x) => data.notices?.includes(x)), ...all.filter((x) => !data.notices?.includes(x))]; }
  if (!list.length) return;
  const inline = (Array.isArray(data.uses) ? data.uses : []).filter((r) => r?.whole !== STORE_GUARD);
  const back = list.map((x) => (x.store === true ? { module, kind: 'notice', ...pointer(x.from, x.merged, x) }
    : { module, kind: 'notice', from: x.from, merged: Number(x.merged), ...(inline.length ? { uses: inline } : {}) }));
  const same = (w) => w.kind === 'notice' && w.module === module && back.some((b) => b.from === w.from && b.merged === Number(w.merged));
  recordStore(ctx).update('waiting-work', (had) => ({ ...had, work: [...(had.work || []).filter((w) => !same(w)), ...back] }), { did: merged ? `pull request ${n} is merged` : `pull request ${n} is not closed` });
  ctx.log(`waiting work: ${back.map((w) => `${module} (notice from ${w.from}, pull request ${w.merged})`).join(', ')}; pull request ${n} ${merged ? 'merged with tests that did not answer them' : 'closes without answering them'}, so they wait for ${module}'s next job`);
}

/**
 * For close --nothing-to-change: rewrites the module's uses file from the code in this checkout, where it is at the
 * pull request's branch, and pushes it where it changed; then whether the branch differs from its base in that file. In
 * store mode the uses are sent as the branch's set, and whether it differs from the current set is the store's to say
 * (usesread.mjs usesDiffer).
 */
function usesFileDiffers(ctx, pr, module) {
  const here = branchOrNone(ctx.root);
  if (here === pr.head.ref) {
    // in store mode the uses are sent as the branch's set (usescmd.mjs writeUsesFiles): nothing is committed, so nothing to push
    if (writeUsesFiles(ctx, here, { job: module }).length && !storeMode(ctx)) {
      pushPace(ctx);
      git(['push', '-q', 'origin', `HEAD:refs/heads/${here}`], { cwd: ctx.root });
      ctx.log(`pushed ${git(['rev-parse', 'HEAD'], { cwd: ctx.root })} to ${here}, with the rewritten uses file of ${module}`);
    }
  } else ctx.log(`note: the checkout is not at ${pr.head.ref}; the uses file is read as the branch holds it`);
  const tip = (ref) => { const f = git(['fetch', '-q', 'origin', `refs/heads/${ref}`], { cwd: ctx.root, allowFail: true }); return f.code === 0 ? git(['rev-parse', 'FETCH_HEAD'], { cwd: ctx.root }) : null; };
  const head = tip(pr.head.ref), base = tip(pr.base.ref);
  if (!head || !base) return false;
  const mb = git(['merge-base', base, head], { cwd: ctx.root, allowFail: true });
  if (mb.code !== 0) return false;
  const cfg = loadConfig(ctx.root, head) ?? loadConfig(ctx.root);
  if (!cfg) return false;
  return usesDiffer(ctx, module, { current: true, commit: mb.stdout.trim(), cfg }, { branch: pr.head.ref, head, commit: head, cfg });
}

// Hand out the next job (or none), write the round record, and print what `open` needs — shared by both backends, so one
// selector (chooseNext/workOf over readView) drives both. `charter` is the state-service backend's current purpose (undefined
// on the GitHub backend, which gates nothing), passed to chooseNext; the round-record scope stays the one scope axis (design
// part 2, section 3). The round record is written either way, as the status mirror the other commands read.
function handOutNext(ctx, store, issue, records, charter, view = readView(ctx, { records }), states = moduleStates(view)) {
  const s = slots(view, states);
  const { pick, above, why, later, latest } = chooseNext(view, states, s, charter);
  // the module states set in the round record as it stands when it is written (recordstore.mjs update), so a scope ARCH wrote
  // by hand since this command read the record stays
  let first = { issue, records };
  const write = (modules) => { store.update('round', (r) => ({ ...r, modules }), { first }); first = undefined; };
  const wait = () => { if (later.length) ctx.log(`waiting their turn (after ${latest ? `${latest.module}, the latest running job` : 'no running job'}): ${later.join(', ')}, each with a notice waiting`); };
  if (!pick) {
    write(states);
    if (why === 'none ready') ctx.log(`none ready; slots in use ${s.inUse} of ${s.share}`);
    else if (why === 'no free slot') { ctx.log(`no free slot: ${s.inUse} in use of ${s.share}, from ${s.from}`); wait(); }
    else ctx.log(`${why}; slots in use ${s.inUse} of ${s.share}`); // the charter holds every module with work now
    heldByStore(ctx, states);
    return 0;
  }
  // The round record first, then what open needs: where the store does not record it, nothing is handed out (decision 6).
  let entry;
  const lines = [];
  if (pick.ready_again) {
    const pr = view.prs.find((p) => p.number === pick.pull_request);
    const b = view.jobRecord(pr.number);
    entry = { module: pick.module, state: 'open', pull_request: pr.number, restarted: b.blocked?.at || b.at }; // as blockOf reads it
    lines.push(`module: ${pick.module}`);
    const names = [].concat(b.blocked.by).join(' and ');
    lines.push(`branch: ${pr.head.ref} (its job is ready again: the block by ${names} ended when ${names} merged)`);
    lines.push(`work: as its job block on pull request ${pr.number} says`);
    lines.push(`kind: ${view.jobBlock(pr.number)?.kind || 'ordinary'}`);
    lines.push(`then: open --branch ${pr.head.ref} prints its starting instructions`);
  } else {
    const w = workOf(view, pick.module);
    const name = freshJobName(ctx, view, pick.module);
    entry = { module: pick.module, state: 'open', pull_request: null, branch: name };
    lines.push(`module: ${pick.module}`);
    lines.push(`branch: ${name}`);
    lines.push(`work: ${workLines(w).join('; ')}${w.conversion && (w.later.reqs.length || w.later.mine.length) ? ` (its other work waits for its next job: ${[...w.later.reqs, ...w.later.mine.map(describe)].join('; ')})` : ''}`);
    lines.push(`kind: ${w.kind}`);
    lines.push(`then: branch ${name}; open --module ${pick.module} prints its starting instructions`);
  }
  write(states.map((x) => (x.module === pick.module ? entry : x)));
  for (const l of lines) ctx.log(l);
  if (above) ctx.log(above);
  ctx.log(`slots in use ${s.inUse + 1} of ${s.share}`);
  if (above) wait();
  return 0;
}

// The work the store holds this round (PR 8): named after `none ready` and the like, so ARCH sees why it is not handed out.
function heldByStore(ctx, states) {
  const frozen = states.filter((x) => x.frozen).map((x) => x.module);
  const settled = states.filter((x) => x.settled).map((x) => x.module);
  if (frozen.length) ctx.log(`waiting for the next round (the store holds them frozen this round): ${frozen.join(', ')}`);
  // Each act that gives work tells the store as it happens (round.mjs requirementSignals, waitingSignals; notify), so the store
  // holding such a module settled means the fact reached GitHub outside the tool; next-job does not derive it and tell it.
  if (settled.length) ctx.log(`held: the store holds ${settled.join(', ')} settled and was not told of the work it has (a fact that reached GitHub outside the tool: a requirements change merged other than by p4 merge is recorded by p4 merge <n> on its merged pull request)`);
}

const serviceOn = (cfg) => !!base(cfg).url;
const hex = (t) => createHash('sha256').update(t).digest('hex');

// The store's build_state answers the round's commands read where a state service is configured (build-plan redesign PR 8;
// decision item 5: one runtime source, read through the tool): /build-states (each declared module's one build_state) and
// /build-plan (the merge-frontier, and the slot holders reconciled against session liveness). Null where the service is too old
// to answer them (404): the commands then work from GitHub's facts as before, and say so. Unreachable is thrown (fail-safe).
function storeAnswer(ctx, cfg) {
  const read = (name) => serviceView(cfg, name, {}, { call: ctx.serviceCall });
  try {
    const states = read('build-states');
    const plan = read('build-plan');
    return { states: states && typeof states === 'object' ? states : {}, frontier: plan?.frontier || null, holders: Array.isArray(plan?.slots?.holders) ? plan.slots.holders : null };
  } catch (e) {
    if (!(e instanceof Fail && /answered 404/.test(e.message))) throw e;
    ctx.log('note: the state service does not answer /build-states or /build-plan (deploy p4-state at this version); the module states are worked out from GitHub');
    return null;
  }
}

// The round's view on the store's path (PR 8): GitHub's facts and the records (the store's inputs, and the work's content), with
// the store's build_state over them — moduleStates follows the store, so the pick and the round record never name a job the
// machine would refuse. It tells the store nothing: each fact that gives a module work was told as it happened (the build-plan
// redesign, decision 3, item 5), and a module the store holds settled with work stays held and is named (heldByStore).
// With `boundary` (round open) nothing is marked frozen: the record it writes opens the next round, whose frontier is reset.
function storeView(ctx, cfg, records, { boundary = false } = {}) {
  const a = storeAnswer(ctx, cfg);
  const view = readView(ctx, { records, store: a && boundary ? { ...a, boundary: true } : a });
  return { view, states: moduleStates(view) };
}

// The requirements a round record's scope takes in (build text 5, section 2; round.mjs scopeOf), told as the record is written
// by `state write round` or `round open` (a new tranche's round, whose scope until ARCH writes one is every requirement): each
// module whose requirements not yet met within the scope gain one is told requirement.changed, keyed by the scope written
// (round.mjs requirementSignals). Nothing where the scope keeps or narrows what it held, or with no service. `view` is the
// round's view where the command has read it; else the tranche branch's requirements are read (a fetch and local reads).
function scopeSignals(ctx, cfg, was, now, view = null) {
  if (!serviceOn(cfg)) return [];
  const before = scopeOf(was || {});
  const after = scopeOf(now || {});
  if (!before || (after && [...after].every((h) => before.has(h)))) return [];
  let modules; let reqs;
  if (view) ({ modules, requirements: reqs } = view);
  else {
    const c = needConfig(ctx.root);
    git(['fetch', '-q', 'origin', `refs/heads/${c.tranche_branch}`], { cwd: ctx.root });
    modules = loadModules(ctx.root, c, 'FETCH_HEAD');
    reqs = Object.fromEntries(modules.map((m) => [m.name, readAt(ctx.root, requirementsFile(c, m.name), 'FETCH_HEAD')]));
  }
  const act = `scope:${now?.tranche ?? '-'}:${hex(JSON.stringify(after ? [...after].sort() : null)).slice(0, 16)}`;
  return requirementSignals(modules.map((m) => m.name), { before: reqs, after: reqs, holdsBefore: before, holdsAfter: after, act, hash: hex });
}

// next-job on the state-service backend (the records store, design B3): the selector is the proven one (chooseNext/workOf over
// readView, with repo access), the store's current-purpose charter the orthogonal kind-filter on top (R10.1/R10.2), and — PR 8 —
// each module's state the store's build_state (storeView): a module the store holds frozen or settled gets no job, a job the
// store holds open or blocked is not handed out again, the slots are its occupancy. The repo still gives the work's content (a
// converted module's unmet requirements and flaws, which no view holds). The owner's stop is read from the (dual) stop record.
// Fail-safe: where the service cannot be reached, no job is handed out.
function nextJobViaService(ctx, cfg) {
  const store = recordStore(ctx);
  let issue; let records; let charter; let view; let states;
  try {
    ({ issue, records } = store.readRecords());
    // The owner's scheduled stop at a round's end: if the round has already passed the named one, arm it (defensive — the
    // canonical arming is at `round open`, the round boundary). completedRound is the last fully-finished round.
    const firedRS = armRoundStop(store, issue, records, (Number.isInteger(records.round?.data?.round) ? records.round.data.round - 1 : 0), new Date(ctx.nowMs()).toISOString(), 'the owner');
    if (firedRS) { ctx.log(`the owner's scheduled stop at the end of round ${firedRS.round} has come; development is stopped; none handed out.`); return 0; }
    stopGate(ctx, records); // A5: no job while the owner's stop stands (the dual record)
    // The current purpose's charter gates the pick (the pick itself is the tool's, over the records). Where the store records
    // none (`fed: false`) the default purpose stands, ordinary (X1); a view that carries no charter at all is gating-unknown
    // (round.mjs gatingUnknown), never the GitHub backend's "no charter, gate nothing".
    charter = serviceView(cfg, 'next', { now: new Date(ctx.nowMs()).toISOString() }, { call: ctx.serviceCall })?.charter || { kind: null };
    ({ view, states } = storeView(ctx, cfg, records));
  } catch (e) {
    if (!(e && e.unreachable)) throw e; // a real refusal (the stop gate, a 4xx) stands; only an outage holds fail-safe
    ctx.log('the state service is unreachable, so the next job cannot be chosen; none handed out (fail-safe)');
    return 0;
  }
  return handOutNext(ctx, store, issue, records, charter, view, states);
}

// 9. next-job: one job for each call. Rewrites the round record and prints what open needs.
export function nextJob(ctx) {
  // ARCH's hour spent (K3): it waits for room for one more job's charge before handing one out (nothing, under the write lease).
  if (roleOf(ctx) === 'arch') paceFor(ctx, 'room');
  // On the state-service backend the store's charter gates the pick; the GitHub path below gates nothing (same selector).
  const cfg = loadConfig(ctx.root) || {};
  if (base(cfg).url) return nextJobViaService(ctx, cfg);
  const store = recordStore(ctx);
  const { issue, records } = store.readRecords();
  // The owner's scheduled stop at a round's end (defensive; the canonical arming is at `round open`).
  const firedRS = armRoundStop(store, issue, records, (Number.isInteger(records.round?.data?.round) ? records.round.data.round - 1 : 0), new Date(ctx.nowMs()).toISOString(), 'the owner');
  if (firedRS) { ctx.log(`the owner's scheduled stop at the end of round ${firedRS.round} has come; development is stopped; none handed out.`); return 0; }
  stopGate(ctx, records); // A5: no job is handed out while the owner's stop stands
  return handOutNext(ctx, store, issue, records, undefined);
}

// The job next-job would hand out now, read only: the one derivation `ask next` and the panel name as the next start (G6c of
// simulator-findings-07dec). The store's /next view names conversions only: a converted module's work (its requirements not
// yet met at the tranche's newest commit, its notices and flaws) is read from the repo and the records, which the store does
// not fold, so a second derivation there could not name the same pick. This reads what next-job reads (the records, the
// charter from /next, storeView over GitHub's facts) and runs the same chooseNext; it tells the store nothing and writes no
// round record. A module the store holds settled while the facts give it work is not named here, nor offered by next-job (the
// store was not told of the work: heldByStore). Store path only. Returns { next: { module, kind, pr? } | null, why }.
export function nextPick(ctx) {
  const cfg = loadConfig(ctx.root) || {};
  const { records } = recordStore(ctx).readRecords();
  const stop = records.stop?.data;
  if (stop?.stopped) return { next: null, why: `the owner's stop stands${stop.words ? `: "${stop.words}"` : ''}; next-job hands out none` };
  const charter = serviceView(cfg, 'next', { now: new Date(ctx.nowMs()).toISOString() }, { call: ctx.serviceCall })?.charter || { kind: null };
  const { view, states } = storeView(ctx, cfg, records);
  const { pick, why, above } = chooseNext(view, states, slots(view, states), charter);
  if (!pick) return { next: null, why: `next-job hands out none: ${why}` };
  if (pick.ready_again) return { next: { module: pick.module, kind: view.jobBlock(pick.pull_request)?.kind || 'ordinary', pr: pick.pull_request }, why: `next-job's pick: its job ${pick.pull_request} is ready again, its block ended` };
  const w = workOf(view, pick.module);
  return { next: { module: pick.module, kind: w.kind }, why: `next-job's pick: ${workLines(w).join('; ')}${above ? `; ${above}` : ''}` };
}

// The round's view for the reading commands (finished, round-done): on the store's path the store's build_state over the facts
// (storeView, telling the store nothing — these only read); on the GitHub backend the facts alone, as before.
const roundView = (ctx) => {
  const store = recordStore(ctx);
  const records = store.findIssue() ? store.readRecords().records : {};
  const cfg = loadConfig(ctx.root) || {};
  return serviceOn(cfg) ? storeView(ctx, cfg, records).view : readView(ctx, { records });
};

// 12. finished <module>
export function finishedCmd(ctx, module) {
  if (!/^[a-z0-9-]+$/.test(module || '')) fail('name the module');
  const f = finishedIn(roundView(ctx), module);
  ctx.log(`${f.finished ? 'finished' : 'not finished'}: ${f.why}`);
  return 0;
}

// Resolves "latest": the newest commit of the process repository's main branch (the version a move to
// latest adopts), read by git from the address process.json already names. Read-only; prints the commit
// and whether it differs from the pinned one. ARCH uses it so a version move needs no commit id (build
// text 1b, command 25).
export function latestVersion(ctx) {
  const cfg = needConfig(ctx.root);
  const repo = cfg.process?.repository;
  if (!repo) fail('process.json must name process.repository');
  const r = git(['ls-remote', repo, 'refs/heads/main'], { cwd: ctx.root, allowFail: true });
  if (r.code !== 0) fail(`could not read the process repository's main: ${r.stderr.trim()}`);
  const commit = (r.stdout.split('\n').find((l) => l.trim()) || '').split(/\s+/)[0];
  if (!/^[0-9a-f]{40}$/.test(commit)) fail("could not read the process repository's latest main commit");
  ctx.log(commit);
  ctx.log(commit === cfg.process.commit ? 'already the pinned version' : `newer than the pinned ${cfg.process.commit}`);
  return 0;
}

// 13. round-done
// On the store's path the current purpose's charter is read as next-job reads it (/next), so work next-job's charter does not
// hand out this round reads as carried into the next round (round.mjs roundDone); an answer with no charter carries nothing.
// The GitHub backend passes none, as next-job does.
export function roundDoneCmd(ctx) {
  const view = roundView(ctx);
  const cfg = loadConfig(ctx.root) || {};
  const charter = serviceOn(cfg) ? serviceView(cfg, 'next', { now: new Date(ctx.nowMs()).toISOString() }, { call: ctx.serviceCall })?.charter || { kind: null } : null;
  const r = isRoundDone(view, moduleStates(view), charter);
  ctx.log(r.done ? 'done' : 'not done');
  for (const l of r.lines) ctx.log(`  ${l}`);
  return 0;
}

// 13. round open [--tranche <name>]: ARCH opens a round (no owner approval — the owner's word, 2 Dec). It stamps the round's
// start so that "the end of a round" is a boundary the tool can act on and the dashboard can scope "this round" to (R4.4),
// ending the hand-authoring of the round number and start. With --tranche it opens a new tranche's first round (round 1,
// no module entries yet); otherwise it advances the round within the current tranche by one, carrying the module states
// forward. It stamps `since` = now and preserves the tranche's scope (a new tranche's stale scope is ignored by scopeOf,
// which keys scope to the round's tranche, so ARCH sets a new tranche's scope as before). It writes only the round record,
// which stays the status mirror the other commands read.
// The owner's scheduled stop at the end of a round (a `stop-after-round` standing note; design part 4 §10, the owner's word
// 2 Dec). When the named round M has completed (`completedRound` >= M), the tool arms the owner's stop — it writes the `stop`
// record with the note's words and drops the note from the standing notes — so from then every gate (stopGate) honours it and
// the dashboard shows halted; the resume control lifts it. It is the owner's own stop, scheduled to a boundary, not a new
// gate. Returns the fired note, or null when none is due. `standing-notes` keeps its shape ({ notes: [...] } or a bare array).
function armRoundStop(store, issue, records, completedRound, nowIso, actor) {
  const nd = records['standing-notes']?.data;
  const list = Array.isArray(nd?.notes) ? nd.notes : Array.isArray(nd) ? nd : [];
  const fired = list.find((n) => n && n.kind === 'stop-after-round' && Number.isInteger(Number(n.round)) && Number(n.round) <= completedRound);
  if (!fired) return null;
  store.writeRecord(issue, records, 'stop', { stopped: true, words: fired.words || `stop at the end of round ${fired.round}`, since: nowIso, by: actor || 'the owner' });
  dropNote(store, fired);
  return fired;
}

export function roundOpenCmd(ctx, a) {
  const store = recordStore(ctx);
  const { issue, records } = store.readRecords();
  const cfg = loadConfig(ctx.root) || {};
  // On the store's path the module states carried forward follow the store (PR 8); their `finished`/`has work` verdicts stay the
  // facts' — the DONE evidence.
  const { view, states } = serviceOn(cfg) && !(typeof a.tranche === 'string' && a.tranche) ? storeView(ctx, cfg, records, { boundary: true }) : { view: readView(ctx, { records }) };
  const prev = view.round || {};
  const newTranche = typeof a.tranche === 'string' && a.tranche ? a.tranche : null;
  const tranche = newTranche || prev.tranche || null;
  if (!tranche) fail('no tranche: name it with --tranche <name> to open the first round');
  const nowIso = new Date(ctx.nowMs()).toISOString();
  // The round being left is complete when ARCH opens the next one; arm the owner's scheduled stop (if any) at that boundary
  // instead of opening the next round. A new tranche is a fresh deliberate act and does not fire an old tranche's scheduled stop.
  const completed = Number.isInteger(prev.round) ? prev.round : 0;
  const fired = newTranche ? null : armRoundStop(store, issue, records, completed, nowIso, 'the owner');
  if (fired) {
    ctx.log(`the owner's scheduled stop at the end of round ${fired.round} has come; development is stopped (lift the stop to open the next round).`);
    return 0;
  }
  const round = newTranche ? 1 : (Number.isInteger(prev.round) ? prev.round + 1 : 1);
  const since = nowIso;
  const modules = newTranche ? [] : states || moduleStates(view);
  const next = { ...prev, tranche, round, since, modules };
  // A new tranche's round holds every requirement until ARCH writes its scope: the requirements that takes in are told first.
  sendSignals(ctx, scopeSignals(ctx, cfg, prev, next, view));
  // set in the round record as it stands when it is written (recordstore.mjs update); the first try is this command's read
  store.update('round', (r) => ({ ...r, tranche, round, since, modules }), { first: { issue, records } });
  ctx.log(`opened ${tranche} round ${round} (since ${since})`);
  const scoped = prev.scope && prev.scope.tranche === tranche && Array.isArray(prev.scope.holds);
  ctx.log(scoped ? `scope: ${prev.scope.holds.length} held` : 'scope: none recorded for this tranche (every requirement in)');
  return 0;
}

// 15. failed-runs <pr>: the failed test runs on the pull request, from its test record's fails_total, with no reset; a run
// the job recorded as a provider's (`test --provider`) is not among them (the owner's decision of 7 Dec 2026, item 4).
// At the third (two failed corrections) it prints the line for ARCH to record the module blocked and take it as a design
// question (design part 4, section 10). No session-replacement step: a session fault is handled by refresh-at-fill and
// ROOT's wake, and a persistent wall is the code's.
export function failedRunsCmd(ctx, n) {
  const pr = ctx.gh.getPR(ctx.slug, n) || fail(`there is no pull request ${n}`);
  const d = recordsOf(ctx, n, { view: false }).record?.data;
  const failed = Number(d?.fails_total) || 0;
  const theirs = d?.cause === 'provider' && d.provider?.module ? `, traced to ${d.provider.module}'s change and not counted` : '';
  ctx.log(`${failed} failed test run(s) on pull request ${n}, from its test record${d ? ` (the last: ${d.result} at ${String(d.commit).slice(0, 10)}, written ${d.written}${theirs})` : ' (none written yet)'}`);
  const module = pr.head.ref.match(JOB)?.[1] || pr.head.ref;
  if (failed >= 3) ctx.log(`for ARCH: two corrections of ${module} have failed; record ${module} blocked with the reason, free its slot, and take it as a design question`);
  return 0;
}
