// A notice answered in the store (process/research/notice-answer-design-12dec.md §1; the owner's decision of 11 Dec 2026:
// "answer a notice in the store, with a GitHub job only where the module's tests fail"). Where the store counts an open job's
// notices (noticestore.mjs answersNotices), `notify` runs, for each told module with no open job, the related tests a told
// job's `p4 test` would pick, on the tranche's newest commit T: base and after both T, so only the reasons' places pick tests
// (a `whole` reason, the whole module; an empty list passes at once). They run in a detached worktree of T, each node_modules
// folder of the checkout linked in at the same place (nothing is installed). A pass sends `notice.answered {pr, provider,
// module, commit, files, passed: true, count}`: no reasons set, no waiting-work entry, no `notice.arrived`. A failure, or
// tests that cannot run (no list, a missing dependency, the worktree, the time), leaves the module to today's path.
//
// The time for answering is one budget for the whole run (P4_ANSWER_BUDGET_MS, else ANSWER_BUDGET_MS), counted from the first
// answer: a run still going at its end is stopped and fails, and the modules after it take today's path. No new stop.
//
// The sweep: each run also answers the waiting notices in the store form of modules with no open job, oldest merge first,
// within what is left of the budget, their reasons read from the store; a pass sends `notice.answered` and then takes the
// entry out of the waiting work as it stands then (an entry `open` took meanwhile is left to its job). An entry the store
// already holds answered is taken out with nothing run.
//
// A ready job (the owner's decision of 12 Dec 2026, "Decision: as recommended", option B; process/research/ready-job-notices-12dec.md):
// a told module whose open job is ready with a standing pass (readyJob) is not told at once. The same related tests run on the
// job's head merged into T (git merge-tree and commit-tree, as scopeForPR builds it; base T, so the tests that reach the job's
// own changed lines run too, as a told job's `p4 test` picks them), in a worktree of that commit removed after. A pass sends
// `notice.answered` naming the job's head, and nothing else: no `notice.carried`, no `notice.arrived`, so the job's notice
// count and the store's `notice_at` stay, and its pass stands. Anything else (a told job, a merge that conflicts, a failure,
// tests that cannot run, the time, a head that moved while they ran) leaves the job to be told as before.
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync, symlinkSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { loadConfig } from './config.mjs';
import { relatedList } from './notice/related.mjs';
import { runModules } from './scope.mjs';
import { JOB, describe as workLine, jobBlockOf, jobRecordOf } from './round.mjs';
import { jobView, noticeHeads, readReasons, storeJob } from './noticestore.mjs';
import { recordStands, testRecordOf } from './testrecord.mjs';
import { usesOnly } from './testrun.mjs';
import { recordStore } from './recordstore.mjs';
import { notRecorded, sendPatiently } from './stateservice.mjs';
import { git } from './util.mjs';

/** The time `notify` gives to answering notices in one run, where P4_ANSWER_BUDGET_MS does not say. */
export const ANSWER_BUDGET_MS = 20 * 60 * 1000;
/** The most test files, and characters of their names, one `notice.answered` names (the store takes 5000 and 256 KB a body). */
export const ANSWER_FILES = 5000;
const ANSWER_FILE_CHARS = 200 * 1024;

const short = (sha) => String(sha).slice(0, 10);
const why = (e) => String(e?.message || e).split('\n')[0].slice(0, 200);

/** The budget in ms: ctx.answerBudgetMs, else P4_ANSWER_BUDGET_MS, else ANSWER_BUDGET_MS. */
export function answerBudget(ctx) {
  for (const v of [ctx.answerBudgetMs, process.env.P4_ANSWER_BUDGET_MS]) {
    if (v === undefined || v === null || v === '') continue;
    const n = Number(v);
    if (Number.isFinite(n) && n >= 0) return n;
  }
  return ANSWER_BUDGET_MS;
}

/**
 * Each node_modules folder of the checkout `root` (an ignored folder git names, at any depth) linked into `dir` at the same
 * path, where `dir` holds the folder it sits in and has none of its own. Returns the paths linked.
 */
export function linkModules(root, dir) {
  const r = git(['ls-files', '-z', '--others', '--ignored', '--exclude-standard', '--directory'], { cwd: root, allowFail: true });
  const found = r.code === 0 ? r.stdout.split('\0').map((f) => f.replace(/\/$/, '')).filter((f) => /(^|\/)node_modules$/.test(f)) : [];
  const linked = [];
  for (const rel of found) {
    const to = join(dir, rel);
    if (existsSync(to) || !existsSync(dirname(to))) continue;
    symlinkSync(join(root, rel), to, 'dir');
    linked.push(rel);
  }
  return linked;
}

/** The most of a check's last line said in a failure's words. */
export const CHECK_SAID = 240;
/**
 * What a module's check that did not exit 0 did, in a failure's words: its exit code (a disagreement exits 1; a check that
 * could not run, or was stopped, exits otherwise or not at all) and the last line it said, cut at CHECK_SAID characters.
 */
export function checkSaid(check) {
  const last = String(check?.out ?? '').split('\n').map((l) => l.trim()).filter(Boolean).at(-1) ?? '';
  const code = check?.code;
  return `its check ${code === null || code === undefined ? 'did not exit' : `exited ${code}`}${last ? `: ${last.length > CHECK_SAID ? `${last.slice(0, CHECK_SAID)} …` : last}` : ', saying nothing'}`;
}

/**
 * The answering of one `notify` run on tranche branch `tranche`: `answer(module, reasons)` runs the module's related tests
 * for those reasons on T and answers { passed: true, commit, files, count } or { passed: false, why, late? }; `close()`
 * removes the worktree. T is fetched and set out once, at the first answer. `ctx.answerRunner` stands in for runModules.
 */
export function answerer(ctx, tranche) {
  const runner = ctx.answerRunner ?? runModules;
  const deadline = Date.now() + answerBudget(ctx);
  let tip = null;
  let dir = null;
  let linked = [];
  let broken = null;
  // T, fetched once for the run
  const findTip = () => {
    if (tip) return;
    git(['fetch', '-q', 'origin', `refs/heads/${tranche}`], { cwd: ctx.root });
    tip = git(['rev-parse', 'FETCH_HEAD'], { cwd: ctx.root });
  };
  // a detached worktree of `commit`, the checkout's node_modules folders linked in: { at, links }
  const worktree = (commit) => {
    const at = join(mkdtempSync(join(tmpdir(), 'p4-answer-')), 'tree');
    git(['worktree', 'add', '-q', '--detach', at, commit], { cwd: ctx.root });
    return { at, links: linkModules(ctx.root, at) };
  };
  const remove = (at, links) => {
    for (const rel of links) { try { unlinkSync(join(at, rel)); } catch { /* gone */ } }
    git(['worktree', 'remove', '--force', at], { cwd: ctx.root, allowFail: true });
    rmSync(join(at, '..'), { recursive: true, force: true });
    git(['worktree', 'prune'], { cwd: ctx.root, allowFail: true });
  };
  const setOut = () => {
    if (dir || broken) return;
    try {
      findTip();
      const w = worktree(tip);
      dir = w.at;
      linked = w.links;
      ctx.log(`the related tests of told modules with no open job run on ${tranche} at ${short(tip)}${linked.length ? `, ${linked.length} node_modules folder(s) linked in` : ''}`);
    } catch (e) { broken = why(e); }
  };
  // the module's related tests for `reasons` run in `at`, a worktree of `after`; `on` names the code in a failure's words
  const runRelated = (at, module, reasons, after, usesAt, on) => {
    const r = relatedList({ dir: at, gitRoot: ctx.root, base: tip, after, module, uses: reasons, ctx, usesAt });
    const files = r.files.map((f) => f.file);
    if (!files.length) return { passed: true, files, count: 0 };
    const [res] = runner(at, { scope: 'related', modules: [{ name: module, files }] }, { deadline });
    if (res?.ok) return { passed: true, files, count: Number(res.passed) || 0 };
    const late = Date.now() >= deadline;
    const said = !res ? 'nothing ran' : res.check?.code !== 0 ? checkSaid(res.check) : `${res.failed ?? '?'} failed (exit ${res.code})`;
    return { passed: false, late, why: late ? 'the time for answering ran out while they ran' : `its ${files.length} related test file(s) failed on ${on}: ${said}` };
  };
  return {
    get tip() { return tip; },
    out: () => Date.now() >= deadline,
    answer(module, reasons) {
      if (Date.now() >= deadline) return { passed: false, late: true, why: 'the time for answering ran out' };
      setOut();
      if (broken) return { passed: false, why: `the tranche's newest commit could not be set out (${broken})` };
      try {
        const r = runRelated(dir, module, reasons, tip, { branch: tranche, head: tip }, short(tip));
        return r.passed ? { ...r, commit: tip } : r;
      } catch (e) {
        return { passed: false, why: `its related tests could not run (${why(e)})` };
      }
    },
    /**
     * A ready job's answer: the module's related tests for `reasons` on `head` (the job's head, on `branch`) merged into T,
     * in a worktree of that merged commit, removed after. { passed: true, commit: head, tip, files, count } or
     * { passed: false, why, late? }; a head that does not merge cleanly into T is not a pass.
     */
    answerOn(module, reasons, { head, branch }) {
      if (Date.now() >= deadline) return { passed: false, late: true, why: 'the time for answering ran out' };
      let w = null;
      try {
        findTip();
        if (git(['cat-file', '-e', `${head}^{commit}`], { cwd: ctx.root, allowFail: true }).code !== 0) git(['fetch', '-q', 'origin', `refs/heads/${branch}`], { cwd: ctx.root });
        const m = git(['merge-tree', '--write-tree', tip, head], { cwd: ctx.root, allowFail: true });
        if (m.code !== 0) return { passed: false, why: `its head ${short(head)} does not merge cleanly into ${tranche} at ${short(tip)}` };
        const merged = git(['commit-tree', m.stdout.split('\n')[0].trim(), '-p', tip, '-p', head, '-m', `merged result of ${branch} into ${tranche}`], { cwd: ctx.root });
        w = worktree(merged);
        const r = runRelated(w.at, module, reasons, merged, { branch, head }, `its head ${short(head)} merged with ${short(tip)}`);
        return r.passed ? { ...r, commit: head, tip } : r;
      } catch (e) {
        return { passed: false, why: `its related tests could not run (${why(e)})` };
      } finally {
        if (w) remove(w.at, w.links);
      }
    },
    close() {
      if (!dir) return;
      remove(dir, linked);
      dir = null;
    },
  };
}

// The test files a `notice.answered` names: as many as the store takes.
function named(files) {
  const out = [];
  let chars = 0;
  for (const f of files) {
    if (out.length >= ANSWER_FILES || chars + f.length + 3 > ANSWER_FILE_CHARS) break;
    out.push(f);
    chars += f.length + 3;
  }
  return out;
}

/**
 * Tells the store that `module`'s related tests passed for the notice from `provider` of merge `pr` (`notice.answered`). The key
 * names the commit, so a run at another commit is its own event. Not recorded, it throws (the caller leaves the notice waiting).
 */
export function sendAnswered(ctx, pr, provider, module, r) {
  const cfg = loadConfig(ctx.root) || {};
  const body = { pr: Number(pr), provider, module, commit: r.commit, files: named(r.files), passed: true, count: r.count };
  const k = `notice.answered:${pr}:${provider}:${module}:${short(r.commit)}`;
  const key = k.length <= 160 ? k : `notice.answered:${pr}:${createHash('sha256').update(`${provider}:${module}`).digest('hex').slice(0, 32)}:${short(r.commit)}`;
  try {
    sendPatiently(cfg, { key, kind: 'notice.answered', body }, { ...(ctx.serviceCall ? { call: ctx.serviceCall } : {}), ...(ctx.wait ? { wait: ctx.wait } : {}) });
  } catch (e) {
    throw notRecorded(`that ${module} answered the notice from ${provider} (pull request ${pr})`, e);
  }
}

// The modules of `list` in the order they first come, each with its entries.
const byModule = (list) => {
  const out = new Map();
  for (const x of list) { if (!out.has(x.module)) out.set(x.module, []); out.get(x.module).push(x); }
  return out;
};

// One module's answer for its entries (each { from, merged }) sent: true where every one was recorded.
function recordAnswer(ctx, module, entries, r) {
  try {
    for (const t of entries) sendAnswered(ctx, t.merged, t.from, module, r);
    return true;
  } catch (e) {
    ctx.log(`${module}: its related tests passed, but ${why(e)}; the notice waits for its next job`);
    return false;
  }
}

const passLine = (module, entries, r) => `${module} answered in the store the ${entries.map((t) => workLine({ kind: 'notice', ...t })).join(', ')}: ${r.files.length ? `its ${r.files.length} related test file(s) passed` : 'its related list is empty'} on ${short(r.commit)}; no job`;

/**
 * The told modules with no open job of merge `n` (`told`: mergeNotices' entries, their reasons in `uses`), each answered where
 * its related tests pass (one run for a module told by several providers). Prints a line for each module answered, one for
 * each that waits, and a count. Returns the entries answered.
 */
export function answerTold(ctx, n, told, a) {
  const groups = byModule(told);
  const answered = [];
  let late = 0;
  for (const [module, list] of groups) {
    const r = a.answer(module, list.flatMap((t) => (Array.isArray(t.uses) ? t.uses : [])));
    if (!r.passed) {
      if (r.late) late += 1; else ctx.log(`${module}: ${r.why}; the notice waits for its next job`);
      continue;
    }
    if (!recordAnswer(ctx, module, list.map((t) => ({ from: t.from, merged: n })), r)) continue;
    answered.push(...list);
    ctx.log(passLine(module, list.map((t) => ({ from: t.from, merged: n })), r));
  }
  if (late) ctx.log(`the time for answering ran out: ${late} told module(s) wait for their next job`);
  const done = byModule(answered).size;
  ctx.log(`answered in the store: ${done} of ${groups.size} told module(s) with no open job${done < groups.size ? '; the rest wait for their next job' : ''}`);
  return answered;
}

/**
 * Whether `module`'s open job, pull request `job`, is ready with a standing pass, and not a told job's: the store's build
 * state says ready to merge (`states`, read already; no read for a job that is not), and GitHub agrees: the pull request is
 * open, a job's of that module and not a draft, its block's kind is not `told`, and its test record stands for its head and
 * for every notice the block and the store count (recordStands, the predicate of ready and merge). Answers { head, branch },
 * or null.
 */
export function readyJob(ctx, cfg, module, job, states) {
  if (states?.[module]?.build_state !== 'ready-to-merge' || !job) return null;
  const pr = ctx.gh.getPR(ctx.slug, job);
  const head = pr?.head?.sha;
  if (!pr || pr.state !== 'open' || pr.merged_at || pr.draft !== false || pr.head?.ref?.match(JOB)?.[1] !== module || !/^[0-9a-f]{40}$/.test(head || '')) return null;
  const comments = ctx.gh.comments(ctx.slug, job);
  const block = jobBlockOf(comments)?.data;
  if (!block || block.kind === 'told') return null;
  const view = jobView(ctx, job, block, { cfg, job: storeJob(ctx, cfg, job) });
  const stands = recordStands(testRecordOf(comments)?.data ?? null, head, view, { usesOnly: usesOnly(ctx.root, pr.head.ref), jobRecord: jobRecordOf(comments)?.data ?? null });
  return stands.ok ? { head, branch: pr.head.ref } : null;
}

/**
 * The told modules of merge `n` whose open job may be ready (`told`: mergeNotices' entries; `states`, the store's build states
 * with each module's open job): each whose job is ready with a standing pass (readyJob) has the notice's related tests run on
 * its head merged into the tranche's newest commit (one run for a module told by several providers). A pass, the job still
 * open and ready at that head after the run, is recorded as `notice.answered` at the job's head. Prints a line for each ready
 * job. Returns the entries answered: the caller carries none of them; every other is told as before.
 */
export function answerReady(ctx, n, told, states, a) {
  const cfg = loadConfig(ctx.root) || {};
  const answered = [];
  for (const [module, list] of byModule(told)) {
    const job = states?.[module]?.open_job;
    let at = null;
    try { at = readyJob(ctx, cfg, module, job, states); } catch (e) { ctx.log(`${module} (pull request ${job}): whether its job is ready could not be read (${why(e)}); the job is told`); }
    if (!at) continue;
    const r = a.answerOn(module, list.flatMap((t) => (Array.isArray(t.uses) ? t.uses : [])), at);
    const entries = list.map((t) => ({ from: t.from, merged: n }));
    const names = entries.map((t) => workLine({ kind: 'notice', ...t })).join(', ');
    if (!r.passed) { ctx.log(`${module} (pull request ${job}, ready): ${r.why}; the job is told of the ${names}`); continue; }
    // the job as it is now: one that merged, closed, went back to draft or took a new head while the tests ran is told
    const now = ctx.gh.getPR(ctx.slug, job);
    if (!now || now.state !== 'open' || now.merged_at || now.draft !== false || now.head?.sha !== at.head) {
      ctx.log(`${module} (pull request ${job}): its job did not stay ready at ${short(at.head)} while its related tests ran; the job is told of the ${names}`);
      continue;
    }
    try { for (const t of entries) sendAnswered(ctx, t.merged, t.from, module, r); } catch (e) {
      ctx.log(`${module} (pull request ${job}, ready): its related tests passed, but ${why(e)}; the job is told of the ${names}`);
      continue;
    }
    answered.push(...list);
    ctx.log(`${module} (pull request ${job}, ready): the ${names} answered in the store by ${r.files.length ? `its ${r.files.length} related test file(s), which passed` : 'its related list, which is empty,'} on its head ${short(r.commit)} merged with ${short(r.tip)}; the job is not told and stays ready`);
  }
  return answered;
}

const sameEntry = (a, b) => b?.kind === 'notice' && b.module === a.module && b.from === a.from && Number(b.merged) === Number(a.merged) && (b.digest ?? null) === (a.digest ?? null);

/**
 * The sweep: the waiting notices in the store form of modules with no open job (`states`, the store's build states with each
 * module's open job; `skip(w)` leaves an entry out), oldest merge first, each module's in one run, within what is left of
 * `a`'s budget. Prints a line for each module answered and a count. A failure here is a printed line: the notices wait on.
 */
export function sweepWaiting(ctx, a, { states = null, skip = () => false } = {}) {
  const cfg = loadConfig(ctx.root) || {};
  const store = recordStore(ctx);
  const work = store.readRecords().records['waiting-work']?.data?.work;
  const waiting = (Array.isArray(work) ? work : []).filter((w) => w?.kind === 'notice' && w.store === true && w.module && w.from && Number.isInteger(Number(w.merged))
    && !states?.[w.module]?.open_job && !skip(w));
  if (!waiting.length) return;
  waiting.sort((x, y) => Number(x.merged) - Number(y.merged));
  const groups = byModule(waiting);
  const heads = new Map();
  const headOf = (w) => {
    const k = Number(w.merged);
    if (!heads.has(k)) heads.set(k, noticeHeads(ctx, k, cfg));
    return heads.get(k).sets.get(`${w.from}:${w.module}`);
  };
  let answered = 0;
  let tried = 0;
  for (const [module, list] of groups) {
    if (a.out()) { ctx.log(`the time for answering ran out: the waiting notices of ${groups.size - tried} module(s) wait on`); break; }
    tried += 1;
    const done = [];
    const ready = [];
    for (const w of list) {
      try {
        if (headOf(w)?.answered) { done.push(w); continue; }
        const got = readReasons(ctx, cfg, Number(w.merged), w.from, module);
        if (got.reasons && (!w.digest || got.digest === w.digest)) ready.push({ w, reasons: got.reasons });
      } catch (e) { ctx.log(`${module}: the ${workLine(w)} could not be read from the store (${why(e)}); it waits on`); }
    }
    if (ready.length) {
      const r = a.answer(module, ready.flatMap((x) => x.reasons));
      if (!r.passed) { if (!r.late) ctx.log(`${module}: ${r.why}; its waiting notice(s) wait on`); } else if (recordAnswer(ctx, module, ready.map((x) => x.w), r)) {
        done.push(...ready.map((x) => x.w));
        ctx.log(`waiting work: ${passLine(module, ready.map((x) => x.w), r)}`);
      }
    }
    if (!done.length) continue;
    let took = [];
    store.update('waiting-work', (had) => {
      const all = Array.isArray(had?.work) ? had.work : [];
      took = all.filter((x) => done.some((d) => sameEntry(d, x)));
      return took.length ? { ...had, work: all.filter((x) => !took.includes(x)) } : null;
    }, { did: `answered the waiting notices of ${module} in the store` });
    answered += took.length;
    if (took.length < done.length) ctx.log(`${module}: ${done.length - took.length} answered notice(s) were no longer waiting (its job took them meanwhile)`);
  }
  ctx.log(`waiting work: ${answered} of ${waiting.length} waiting notice(s) of modules with no open job answered in the store`);
}
