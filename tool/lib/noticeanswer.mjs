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
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync, symlinkSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { loadConfig } from './config.mjs';
import { relatedList } from './notice/related.mjs';
import { runModules } from './scope.mjs';
import { describe as workLine } from './round.mjs';
import { noticeHeads, readReasons } from './noticestore.mjs';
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
  const setOut = () => {
    if (dir || broken) return;
    try {
      git(['fetch', '-q', 'origin', `refs/heads/${tranche}`], { cwd: ctx.root });
      tip = git(['rev-parse', 'FETCH_HEAD'], { cwd: ctx.root });
      const at = join(mkdtempSync(join(tmpdir(), 'p4-answer-')), 'tree');
      git(['worktree', 'add', '-q', '--detach', at, tip], { cwd: ctx.root });
      dir = at;
      linked = linkModules(ctx.root, dir);
      ctx.log(`the related tests of told modules with no open job run on ${tranche} at ${short(tip)}${linked.length ? `, ${linked.length} node_modules folder(s) linked in` : ''}`);
    } catch (e) { broken = why(e); }
  };
  return {
    get tip() { return tip; },
    out: () => Date.now() >= deadline,
    answer(module, reasons) {
      if (Date.now() >= deadline) return { passed: false, late: true, why: 'the time for answering ran out' };
      setOut();
      if (broken) return { passed: false, why: `the tranche's newest commit could not be set out (${broken})` };
      try {
        const r = relatedList({ dir, gitRoot: ctx.root, base: tip, after: tip, module, uses: reasons, ctx, usesAt: { branch: tranche, head: tip } });
        const files = r.files.map((f) => f.file);
        if (!files.length) return { passed: true, commit: tip, files, count: 0 };
        const [res] = runner(dir, { scope: 'related', modules: [{ name: module, files }] }, { deadline });
        if (res?.ok) return { passed: true, commit: tip, files, count: Number(res.passed) || 0 };
        const late = Date.now() >= deadline;
        const said = !res ? 'nothing ran' : res.check?.code !== 0 ? 'its check found a disagreement' : `${res.failed ?? '?'} failed (exit ${res.code})`;
        return { passed: false, late, why: late ? 'the time for answering ran out while they ran' : `its ${files.length} related test file(s) failed on ${short(tip)}: ${said}` };
      } catch (e) {
        return { passed: false, why: `its related tests could not run (${why(e)})` };
      }
    },
    close() {
      if (!dir) return;
      for (const rel of linked) { try { unlinkSync(join(dir, rel)); } catch { /* gone */ } }
      git(['worktree', 'remove', '--force', dir], { cwd: ctx.root, allowFail: true });
      rmSync(join(dir, '..'), { recursive: true, force: true });
      git(['worktree', 'prune'], { cwd: ctx.root, allowFail: true });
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
