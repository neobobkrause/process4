// A notice answered in the store (process/research/notice-answer-design-12dec.md §1; the owner's decision of 11 Dec 2026:
// "answer a notice in the store, with a GitHub job only where the module's tests fail"). Where the store counts an open job's
// notices (noticestore.mjs answersNotices), a told module with no open job has the related tests a told job's `p4 test` would
// pick run by the tool on the tranche's newest commit T: base and after both T, so only the places the module's own uses rows
// give for its notices pick tests (notice/related.mjs; an empty list passes at once). They run in a detached worktree of T, each node_modules
// folder of the checkout linked in at the same place (nothing is installed). A pass sends `notice.answered {pr, provider,
// module, commit, files, passed: true, count}`.
//
// In two steps (the owner's decision of 12 Dec 2026, "Decision: as recommnded", option B; process/research/notify-run-cost-12dec.md):
// the merge runs no test for such a module. It writes its waiting-work entry marked `untried`
// (round.mjs untried), and tells the store of no `notice.arrived` for it: the module's state does not move, and no command
// hands it a job for that notice. `notify --sweep` (sweepWaiting, one pass at a time on a machine: takeSweepLock) then tries
// each module with waiting notices and no open job once, on T, for all its waiting notices together, within one budget for
// the pass (P4_ANSWER_BUDGET_MS, else ANSWER_BUDGET_MS), counted from its start:
// - a pass sends `notice.answered` for each and takes the entries out of the waiting work (an entry `open` took meanwhile
//   is left to its job);
// - a failure, or tests that cannot run (the worktree, a missing dependency, a run the pass's
//   whole time did not end), sends the `notice.arrived` the merge's run left unsent (and one for an entry not marked untried
//   whose module the store does not hold as having work), then marks the entries `failed` with T
//   and no longer `untried`: the module has work, and next-job hands out its told job. A failed entry is never tried again:
//   (the record is rewritten once at the pass's end, and at most once in SWEEP_WRITE_MS before it: sweepWaiting says why)
//   its told job answers it. While one stands for a module, the module's later notices join it with no test run;
// - a run the time stopped (not the pass's first) and the modules after it are left as they are, for the next pass; so is
//   every module where T itself cannot be set out (origin not answering, the worktree): the pass stops, and marks nothing.
// The untried ones come first, oldest merge first; then the entries from before this form, or put back by a plain close
// (not marked; their modules have work already), each tried once the same way.
//
// A ready job (the owner's decision of 12 Dec 2026, "Decision: as recommended", option B; process/research/ready-job-notices-12dec.md):
// a told module whose open job is ready is not told by the merge, which runs no test: its entry waits untried, its job does
// not merge meanwhile (commands.mjs merge), and `notify --sweep` tries it (answerJobs). Where the job is ready with a standing
// pass (readyJob), the same related tests run on the job's head merged into T (git merge-tree and commit-tree, as scopeForPR builds it; base T, so the tests that reach the job's
// own changed lines run too, as a told job's `p4 test` picks them), in a worktree of that commit removed after. A pass sends
// `notice.answered` naming the job's head, and nothing else: no `notice.carried`, no `notice.arrived`, so the job's notice
// count and the store's `notice_at` stay, and its pass stands. Anything else (a told job, a merge that conflicts, a failure,
// tests that cannot run, a head that moved while they ran, a job no longer ready) carries the notice to the job, and ARCH
// messages it.
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { loadConfig } from './config.mjs';
import { sendArrived } from './jobevents.mjs';
import { relatedList } from './notice/related.mjs';
import { PACE_FILE } from './pace.mjs';
import { runModules } from './scope.mjs';
import { JOB, describe as workLine, jobBlockOf, jobRecordOf, untried } from './round.mjs';
import { jobView, noticeEntry, sendCarried, storeJob } from './noticestore.mjs';
import { noticeSeq, recordStands, testRecordOf } from './testrecord.mjs';
import { usesOnly } from './testrun.mjs';
import { recordStore } from './recordstore.mjs';
import { notRecorded, sendPatiently } from './stateservice.mjs';
import { fail, git, sleep } from './util.mjs';

/** The time one `notify <pr>` gives to its ready jobs' answers, and one `notify --sweep` to its pass, where P4_ANSWER_BUDGET_MS does not say. */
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
 * The answering of one merge's notice, or one pass, on tranche branch `tranche`: `answer(module, notices)` runs the module's
 * related tests for those notices on T and answers { passed: true, commit, files, count } or { passed: false, why, late?, stopped?, broken? }
 * (`late`: the time ran out; `stopped`: while they ran; `broken`: T could not be set out, for any module); `close()`
 * removes the worktree. T is fetched and set out once, at the first answer. `ctx.answerRunner` stands in for runModules.
 */
export function answerer(ctx, tranche) {
  const runner = ctx.answerRunner ?? runModules;
  const deadline = Date.now() + answerBudget(ctx);
  let tip = null;
  let dir = null;
  let linked = [];
  let broken = null;
  // T, asked of origin once for the run, and fetched where the checkout lacks it. FETCH_HEAD is neither read nor written:
  // another command of this checkout (a notify run, the pass, next-job) fetches at the same time, and each would read the other's.
  const findTip = () => {
    if (tip) return;
    const said = git(['ls-remote', 'origin', `refs/heads/${tranche}`], { cwd: ctx.root }).split('\n')[0].split('\t')[0].trim();
    if (!/^[0-9a-f]{40,64}$/.test(said)) throw new Error(`origin holds no branch ${tranche}`);
    if (git(['cat-file', '-e', `${said}^{commit}`], { cwd: ctx.root, allowFail: true }).code !== 0) git(['fetch', '-q', '--no-write-fetch-head', 'origin', `refs/heads/${tranche}`], { cwd: ctx.root });
    tip = said;
  };
  // a detached worktree of `commit`, the checkout's node_modules folders linked in: { at, links }
  const worktree = (commit) => {
    const at = join(mkdtempSync(join(tmpdir(), 'p4-answer-')), 'tree');
    // made again where git fails: another command of this checkout removing its own worktree at that moment (a notify run
    // beside the pass) can take the folder git keeps them in from under this one (seen once in 120 made by three at once)
    for (let i = 0; ; i += 1) {
      const r = git(['worktree', 'add', '-q', '--detach', at, commit], { cwd: ctx.root, allowFail: true });
      if (r.code === 0) break;
      if (i >= 2) throw new Error(`git worktree add failed: ${String(r.stderr || '').trim().split('\n')[0]}`);
      rmSync(at, { recursive: true, force: true });
    }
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
  // the module's related tests for `notices` run in `at`, a worktree of `after`; `on` names the code in a failure's words
  const runRelated = (at, module, notices, after, usesAt, on) => {
    const r = relatedList({ dir: at, gitRoot: ctx.root, base: tip, after, module, notices, ctx, usesAt });
    const files = r.files.map((f) => f.file);
    if (!files.length) return { passed: true, files, count: 0 };
    const [res] = runner(at, { scope: 'related', modules: [{ name: module, files }] }, { deadline });
    if (res?.ok) return { passed: true, files, count: Number(res.passed) || 0 };
    const late = Date.now() >= deadline;
    const said = !res ? 'nothing ran' : res.check?.code !== 0 ? checkSaid(res.check) : `${res.failed ?? '?'} failed (exit ${res.code})`;
    return { passed: false, late, ...(late ? { stopped: true } : {}), why: late ? 'the time for answering ran out while they ran' : `its ${files.length} related test file(s) failed on ${on}: ${said}` };
  };
  return {
    get tip() { return tip; },
    out: () => Date.now() >= deadline,
    answer(module, notices) {
      if (Date.now() >= deadline) return { passed: false, late: true, why: 'the time for answering ran out' };
      setOut();
      if (broken) return { passed: false, broken: true, why: `the tranche's newest commit could not be set out (${broken})` };
      try {
        const r = runRelated(dir, module, notices, tip, { branch: tranche, head: tip }, short(tip));
        return r.passed ? { ...r, commit: tip } : r;
      } catch (e) {
        return { passed: false, why: `its related tests could not run (${why(e)})` };
      }
    },
    /**
     * A ready job's answer: the module's related tests for `notices` on `head` (the job's head, on `branch`) merged into T,
     * in a worktree of that merged commit, removed after. { passed: true, commit: head, tip, files, count } or
     * { passed: false, why, late? }; a head that does not merge cleanly into T is not a pass.
     */
    answerOn(module, notices, { head, branch }) {
      if (Date.now() >= deadline) return { passed: false, late: true, why: 'the time for answering ran out' };
      let w = null;
      try {
        findTip();
        if (git(['cat-file', '-e', `${head}^{commit}`], { cwd: ctx.root, allowFail: true }).code !== 0) git(['fetch', '-q', '--no-write-fetch-head', 'origin', `refs/heads/${branch}`], { cwd: ctx.root });
        const m = git(['merge-tree', '--write-tree', tip, head], { cwd: ctx.root, allowFail: true });
        if (m.code !== 0) return { passed: false, why: `its head ${short(head)} does not merge cleanly into ${tranche} at ${short(tip)}` };
        const merged = git(['commit-tree', m.stdout.split('\n')[0].trim(), '-p', tip, '-p', head, '-m', `merged result of ${branch} into ${tranche}`], { cwd: ctx.root });
        w = worktree(merged);
        const r = runRelated(w.at, module, notices, merged, { branch, head }, `its head ${short(head)} merged with ${short(tip)}`);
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
    ctx.log(`${module}: its related tests passed, but ${why(e)}; its notice(s) wait on`);
    return false;
  }
}

// The first five of `entries` named, the rest counted: a module's line stays short whatever waits for it.
const few = (entries) => { const n = entries.map((t) => workLine({ kind: 'notice', ...t })); return n.length > 5 ? `${n.slice(0, 5).join(', ')} and ${n.length - 5} more` : n.join(', '); };
const passLine = (module, entries, r) => `${module} answered in the store the ${few(entries)}: ${r.files.length ? `its ${r.files.length} related test file(s) passed` : 'its related list is empty'} on ${short(r.commit)}; no job`;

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
 * The waiting notices (`entries`, untried) of modules with an open job (`states`), tried in one pass of `notify --sweep`: a
 * job ready with a standing pass (readyJob) has the notices' related tests run on its head merged into the tranche's newest
 * commit (one run for all its notices); a pass, the job still open and ready at that head after the run, answers them in the
 * store, and the job stays ready. Any other (a failure, a head that does not merge, a job no longer ready) is carried to the
 * job (carryToJobs) and the store told it arrived, and ARCH messages the job. Answers { gone, left }: the entries settled, and
 * those whose job ended meanwhile (they wait on, tried as a module's with no job).
 */
function answerJobs(ctx, entries, states, a) {
  const cfg = loadConfig(ctx.root) || {};
  const gone = [];
  const left = [];
  for (const [module, list] of byModule(entries)) {
    const job = states?.[module]?.open_job;
    const names = few(list);
    let at = null;
    try { at = readyJob(ctx, cfg, module, job, states); } catch (e) { ctx.log(`${module} (pull request ${job}): whether its job is ready could not be read (${why(e)})`); }
    if (at) {
      const r = a.answerOn(module, list.map(noticeEntry), at);
      const now = r.passed ? ctx.gh.getPR(ctx.slug, job) : null;
      if (r.passed && now && now.state === 'open' && !now.merged_at && now.draft === false && now.head?.sha === at.head && recordAnswer(ctx, module, list, r)) {
        ctx.log(`${module} (pull request ${job}, ready): the ${names} answered in the store by ${r.files.length ? `its ${r.files.length} related test file(s), which passed` : 'its related list, which is empty,'} on its head ${short(r.commit)} merged with ${short(r.tip)}; the job is not told and stays ready`);
        gone.push(...list);
        continue;
      }
      ctx.log(r.passed ? `${module} (pull request ${job}): its job did not stay ready at ${short(at.head)} while its related tests ran; the job is told` : `${module} (pull request ${job}, ready): ${r.why}; the job is told`);
    }
    const ended = carryToJobs(ctx, list, states);
    const carried = list.filter((w) => !ended.includes(w));
    sendArrived(ctx, carried, { did: `told the job of ${module} of the ${names}` });
    gone.push(...carried);
    left.push(...ended);
  }
  return { gone, left };
}

// Where the store counts an open job's notices (noticestore.mjs answersNotices): no job block is edited. `states` are the
// store's build states with each module's open job (GET /build-states?open_job=on). Each told module with an open job:
// `notice.carried {job, module, notices: [the entry], seq}`, `seq` one above the job's count (the store's, or, where the store
// counts none yet, its block's). A carry the store does not take (the job ended meanwhile) leaves the module with no open job.
// Returns the told modules with no open job. (`merge` writes a merge's notice so; `notify --sweep` carries a ready job's
// notice so where its tests fail.)
export function carryToJobs(ctx, told, states) {
  const cfg = loadConfig(ctx.root) || {};
  const counts = new Map();
  const countOf = (job) => {
    if (!counts.has(job)) {
      const c = Number(storeJob(ctx, cfg, job).notice_seq) || 0;
      counts.set(job, c || noticeSeq(jobBlockOf(ctx.gh.comments(ctx.slug, job))?.data));
    }
    return counts.get(job);
  };
  const rest = [];
  for (const t of told) {
    const job = states?.[t.module]?.open_job;
    if (!job) { rest.push(t); continue; }
    const seq = countOf(job) + 1;
    sendCarried(ctx, job, t.module, [t], { seq, did: `told pull request ${job} of the notice from ${t.from}` });
    const now = storeJob(ctx, cfg, job);
    // GitHub's state too: a job GitHub merged before the store records it took the carry
    const gp = ctx.gh.getPR(ctx.slug, job);
    if (now.state !== 'open' || !(now.notices || []).some((x) => x.from === t.from && Number(x.merged) === Number(t.merged)) || gp?.state !== 'open' || gp?.merged_at) {
      ctx.log(`the job of ${t.module} (pull request ${job}) ended while the notice from ${t.from} was told it; it waits for its next job`);
      rest.push(t);
      continue;
    }
    counts.set(job, seq);
    ctx.log(`message the job of ${t.module} (pull request ${job}): a notice from ${t.from} reached it (notice ${seq}): ${t.line}`);
  }
  return rest;
}


const sameEntry = (a, b) => b?.kind === 'notice' && b.module === a.module && b.from === a.from && Number(b.merged) === Number(a.merged);

const isNotice = (w) => w?.kind === 'notice' && !!w.module && !!w.from && Number.isInteger(Number(w.merged));

/**
 * One pass of `notify --sweep`: the waiting notices of modules with no open job (`states`, the store's build
 * states with each module's open job), those not marked `failed`; the modules with an untried one first, oldest merge first,
 * each module's in one run, within `a`'s budget (the head of this file says what a pass, a failure and the time do). Prints
 * a line for each module answered or failed. Returns { tried, answered, failed, late, left, held }: the modules tried,
 * answered and failed, whether the time ran out, and the modules that still wait to be tried with no open job (`left`) and
 * with one (`held`: tried once it ends, unless it takes them).
 */
export function sweepWaiting(ctx, a, { states = null } = {}) {
  const store = recordStore(ctx);
  const waitingNow = () => { const w = store.readRecords().records['waiting-work']?.data?.work; return (Array.isArray(w) ? w : []).filter(isNotice); };
  const noJob = (w) => !states?.[w.module]?.open_job;
  const all = waitingNow().filter(noJob);
  // a module with a failure that stands: its told job answers every notice it has, so none of its is tried
  const standing = new Set(all.filter((w) => w.failed).map((w) => w.module));
  const waiting = all.filter((w) => !w.failed).sort((x, y) => Number(x.merged) - Number(y.merged));
  const groups = [...byModule(waiting)].sort(([, x], [, y]) => Number(y.some(untried)) - Number(x.some(untried)));
  const out = { tried: 0, answered: 0, failed: 0, late: false };
  let runs = 0;
  // The waiting-work record is written seldom (civicsmith, notify 2370, 12 Dec: a sweep that rewrote it for each module had
  // ARCH's own `state write waiting-work` refused every few seconds, its copy no longer the record). What the pass settles is
  // kept here and written in one rewrite at its end, and before that at most once in SWEEP_WRITE_MS: the entries answered
  // taken out, the entries failed marked. The rewrite is made to the record as it stands when it is written (recordstore.mjs
  // update: a write the store refuses because the record moved is made again on the record read afresh, up to RECORD_TRIES
  // times), and names its entries one by one, so an entry another writer placed meanwhile (a notify run, ARCH's flaw) stays,
  // and one a job took meanwhile is simply not there. The store is told at once (notice.answered, notice.arrived); until the
  // rewrite an answered entry still reads untried and a failed one is not yet work, which a pass cut short repeats cheaply.
  const pending = { gone: [], failed: [] };
  let wrote = Date.now();
  const every = Number.isFinite(Number(ctx.sweepWriteMs)) ? Number(ctx.sweepWriteMs) : SWEEP_WRITE_MS;
  const flush = () => {
    if (!pending.gone.length && !pending.failed.length) return;
    const at = a.tip ? short(a.tip) : true;
    let hit = 0;
    store.update('waiting-work', (had) => {
      const work = Array.isArray(had?.work) ? had.work : [];
      const gone = work.filter((x) => pending.gone.some((d) => sameEntry(d, x)));
      const mark = work.filter((x) => !x.failed && !gone.includes(x) && pending.failed.some((d) => sameEntry(d, x)));
      hit = gone.length + mark.length;
      if (!hit) return null;
      return { ...had, work: work.filter((x) => !gone.includes(x)).map((x) => { if (!mark.includes(x)) return x; const { untried: _u, ...rest } = x; return { ...rest, failed: at }; }) };
    }, { did: 'tried the waiting notices of modules with no open job' });
    const all = pending.gone.length + pending.failed.length;
    if (hit < all) ctx.log(`waiting work: ${all - hit} of the ${all} notice(s) settled were no longer waiting (a job took them meanwhile)`);
    pending.gone = [];
    pending.failed = [];
    wrote = Date.now();
  };
  // The failure of `fails` (waiting-work entries): the store told at once that each arrived (below); their mark
  // waits for the next rewrite. False where the store did not take it: they wait on, untried.
  const fail1 = (module, fails, said) => {
    const names = few(fails);
    try {
      // every one that waited untried; and one not marked so (an entry from before this form, one put back by a plain close,
      // one a hand rewrite took the mark from) where the store does not hold its module as having work: failed with no
      // notice.arrived, the store would keep the module settled, and no job would ever be handed out for it. Sent again, the
      // event collapses on its key.
      const st = states?.[module];
      const hasWork = st?.build_state === 'needs-work' || !!st?.reentry_pending;
      sendArrived(ctx, fails.filter((w) => untried(w) || !hasWork), { did: `tried the waiting notices of ${module}` });
    } catch (e) {
      ctx.log(`${module}: ${said}, but ${why(e)}; the ${names} wait(s) on, untried`);
      return false;
    }
    pending.failed.push(...fails);
    ctx.log(`${module}: ${said}; the ${names} failed: its told job answers them (next-job hands it out), and no later pass tries them`);
    return true;
  };
  try {
  // a told module whose open job is ready: its job's head is tried, or the job told
  const withJob = waitingNow().filter((w) => !noJob(w) && untried(w) && !w.failed);
  if (withJob.length && !a.out()) {
    const r = answerJobs(ctx, withJob, states, a);
    pending.gone.push(...r.gone);
  }
  for (const [module, list] of groups) {
    if (a.out()) { out.late = true; break; }
    const done = [];
    let fails = [];
    let said = '';
    let stopped = false;
    if (standing.has(module)) {
      fails = list;
      said = 'an earlier notice of its failed and stands, so no test is run';
    } else {
      runs += 1;
      const r = a.answer(module, list.map(noticeEntry));
      if (r.passed) {
        if (recordAnswer(ctx, module, list, r)) {
          done.push(...list);
          ctx.log(`waiting work: ${passLine(module, list, r)}`);
        }
      } else if (r.broken) {
        // no module's tests can run in this pass: nothing is marked, and every notice waits as it is
        ctx.log(`the pass stopped: ${r.why}; the waiting notices wait on as they are`);
        out.broken = true;
        break;
      } else if (r.late && !(r.stopped && runs === 1)) {
        stopped = true; // the time ran out: it waits for the next pass as it is
      } else {
        fails = list;
        said = r.late ? "its tests did not end within the pass's whole time" : r.why;
      }
    }
    if (stopped) out.late = true; else if (done.length || fails.length) out.tried += 1;
    const marked = fails.length ? fail1(module, fails, said) : false;
    if (marked) out.failed += 1; else if (done.length) out.answered += 1;
    pending.gone.push(...done);
    if (Date.now() - wrote >= every) flush();
  }
  } finally {
    flush();
  }
  // what still waits to be tried, as the record stands now
  const still = waitingNow().filter((w) => !w.failed);
  const modulesOf = (list) => new Set(list.map((w) => w.module)).size;
  return { ...out, left: modulesOf(still.filter(noJob)), held: modulesOf(still.filter((w) => !noJob(w) && untried(w))) };
}

/** The least time between two rewrites of the waiting-work record by one pass, its last aside. */
export const SWEEP_WRITE_MS = 5 * 60 * 1000;
/** The slack past twice the pass's budget after which a lock is stale whatever its process. */
export const SWEEP_LOCK_SLACK_MS = 10 * 60 * 1000;
/** The age past which a takeover file (takeSweepLock) is one its process died holding. */
export const TAKEOVER_STALE_MS = 30 * 1000;
/** The lock file of the pass, beside this machine's pacer file (pace.mjs PACE_FILE), one for each product. */
export const sweepLockFile = (ctx) => ctx.sweepLockFile || join(dirname(ctx.paceFile || PACE_FILE), `p4-sweep-${createHash('sha256').update(String(ctx.slug || ctx.root)).digest('hex').slice(0, 12)}.lock`);
const running = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e?.code === 'EPERM'; } };

/**
 * Takes the lock of `notify --sweep`: one pass at a time on a machine for a product. The file holds the pass's process and
 * start. A lock held by a process that runs, younger than twice the budget and SWEEP_LOCK_SLACK_MS, refuses the command,
 * naming the file; one whose process is gone, or older, or unreadable, is stale and taken over, and a line says so: of
 * several that find it stale at once, one alone takes it, and the others are refused by its lock.
 * Answers { file, release() }; `release` removes the file where it is still this process's.
 */
export function takeSweepLock(ctx) {
  const file = sweepLockFile(ctx);
  const mine = JSON.stringify({ pid: process.pid, at: new Date().toISOString(), root: ctx.root, id: randomUUID() });
  const text = (f) => { try { return readFileSync(f, 'utf8'); } catch { return null; } };
  const parsed = (t) => { try { const v = JSON.parse(t); return v && typeof v === 'object' ? v : null; } catch { return null; } };
  for (let i = 0; i < 50; i += 1) {
    try {
      writeFileSync(file, mine, { flag: 'wx' });
      return { file, release: () => { try { if (text(file) === mine) unlinkSync(file); } catch { /* gone */ } } };
    } catch (e) { if (e?.code !== 'EEXIST') throw e; }
    const was = text(file);
    if (was === null) continue; // gone since: taken over or released by another; the exclusive create is tried again
    const held = parsed(was);
    // a lock that does not read yet is one being written (the exclusive create makes the file before its text is in it):
    // read again, never taken for stale while it is that young
    if (!held) { let young = false; try { young = Date.now() - statSync(file).mtimeMs < TAKEOVER_STALE_MS; } catch { /* gone */ } if (young) { sleep(20); continue; } }
    const age = Date.now() - Date.parse(held?.at);
    const stale = !held || !Number.isInteger(held.pid) ? 'it cannot be read' : !running(held.pid) ? `its process ${held.pid} no longer runs`
      : !(age <= 2 * answerBudget(ctx) + SWEEP_LOCK_SLACK_MS) ? `it is ${Math.round(age / 60000)} minute(s) old, past twice the pass's time` : null;
    if (!stale) fail(`a pass of notify --sweep runs already on this machine (process ${held.pid}, since ${held.at}); its lock is ${file}. Run it again once that pass has ended`);
    // A stale lock is removed only by the one process that holds the takeover file beside it (made with the exclusive
    // create, held for these few lines), and only where the lock is still the stale one judged above: so no process removes
    // a lock another has just made (read, remove, create, each by itself, let a second taker remove the first's fresh lock:
    // two holders in 5 of 30 rounds of four takers, 12 Dec). The lock itself is then made with the exclusive create above,
    // which one process wins. A takeover file left by a process that died holding it is removed after TAKEOVER_STALE_MS.
    const over = `${file}.takeover`;
    try { writeFileSync(over, String(process.pid), { flag: 'wx' }); } catch (e) {
      if (e?.code !== 'EEXIST') throw e;
      let age = Infinity;
      try { age = Date.now() - statSync(over).mtimeMs; } catch { age = 0; /* gone: its holder is done */ }
      if (age > TAKEOVER_STALE_MS) { try { unlinkSync(over); } catch { /* gone */ } }
      sleep(20);
      continue;
    }
    try {
      if (text(file) !== was) continue; // taken over or released since it was read
      unlinkSync(file);
    } finally {
      try { unlinkSync(over); } catch { /* gone */ }
    }
    ctx.log(`the lock of an earlier pass (${file}) is stale: ${stale}; taken over`);
  }
  return fail(`the lock ${file} could not be taken: other passes keep taking it; run notify --sweep again`);
}
