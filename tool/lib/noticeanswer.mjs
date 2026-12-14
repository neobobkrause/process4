// A notice tried by the tool itself (the owner's decision of 11 Dec 2026: "answer a notice in the store, with a GitHub job only
// where the module's tests fail"; his framing of 14 Dec: no tests are added but module tests run once). The merge writes each
// notice row in the store (notices.mjs) and starts the runner (`notify --sweep`, a detached process of the tool on ARCH's
// machine: notify.mjs startRunner) for the rows it wrote that no job carries: a told module with no open job, or one whose
// open job is ready. The runner runs, once for each such notice, the module's related tests a told job's `p4 test` would pick,
// on the tranche's newest commit T (base and after both T, so only the places the module's own uses rows give for its notice
// pick tests: notice/related.mjs; an empty list passes at once), in a detached worktree of T, each node_modules folder of the
// checkout linked in (nothing is installed); for a ready job, on the job's head merged into T. A pass deletes the row
// (`notice.dealt`), and nothing else exists of it; a failure, or tests that cannot run, gives the module work (`notice.failed`):
// the store puts the notice on its open job, or keeps it for the module's next job, a told job, which next-job hands out.
// It goes on until no row it can try is left (a merge meanwhile adds rows; it takes them too). One runner at a time on a
// machine (takeSweepLock): a merge that finds one running leaves its rows to it. A runner that died leaves its rows: the next
// merge's runner, or the next `p4 next-job` (which ARCH runs to hand out work: commands.mjs nextJob), starts one again.
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { loadConfig } from './config.mjs';
import { relatedList } from './notice/related.mjs';
import { PACE_FILE } from './pace.mjs';
import { runModules } from './scope.mjs';
import { JOB, jobBlockOf, jobRecordOf } from './round.mjs';
import { jobView, noticeEntry, sendNoticeAnswer, storeJob, storeNotices } from './noticestore.mjs';
import { recordStands, testRecordOf } from './testrecord.mjs';
import { usesOnly } from './testrun.mjs';
import { serviceView } from './stateservice.mjs';
import { fail, git, sleep } from './util.mjs';

const short = (sha) => String(sha).slice(0, 10);
const why = (e) => String(e?.message || e).split('\n')[0].slice(0, 200);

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
 * The trying of notices on tranche branch `tranche`: `answer(module, notices)` runs the module's related tests for those
 * notices on T and answers { passed: true, commit, files, count } or { passed: false, why, broken? } (`broken`: T could not be
 * set out, for any module); `close()` removes the worktree. T is fetched and set out once, at the first answer, and again
 * after `renew()` (the runner's next round, on the newest code). `ctx.answerRunner` stands in for runModules.
 */
export function answerer(ctx, tranche) {
  const runner = ctx.answerRunner ?? runModules;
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
    const [res] = runner(at, { scope: 'related', modules: [{ name: module, files }] }, {});
    if (res?.ok) return { passed: true, files, count: Number(res.passed) || 0 };
    const said = !res ? 'nothing ran' : res.check?.code !== 0 ? checkSaid(res.check) : `${res.failed ?? '?'} failed (exit ${res.code})`;
    return { passed: false, why: `its ${files.length} related test file(s) failed on ${on}: ${said}` };
  };
  return {
    get tip() { return tip; },
    answer(module, notices) {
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
    renew() { this.close(); tip = null; broken = null; },
  };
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
 * The runner (`notify --sweep`): the notice rows no job carries, and no failed try holds, tried until none is left, each module's
 * notices from one merge after another, oldest merge first. A module whose open job is ready (`states`, the store's build
 * states with each module's open job, read afresh each round) has its notice's related tests run on its job's head merged into
 * T; one whose open job is not ready has the notice put on it (a failed try: the job's tests deal with it); one with none on
 * T. A pass deals with the notice (`notice.dealt`: its row goes); a failure gives the module work (`notice.failed`). Where T
 * cannot be set out, it stops, every row left as it is. Prints a line for each notice. Returns { tried, dealt, failed, broken }.
 */
export function runWaiting(ctx, a) {
  const cfg = loadConfig(ctx.root) || {};
  const out = { tried: 0, dealt: 0, failed: 0, broken: false };
  for (;;) {
    const rows = storeNotices(ctx, cfg, { waiting: true }).filter((n) => !n.failed).sort((x, y) => x.pr - y.pr);
    if (!rows.length) return out;
    const states = serviceView(cfg, 'build-states', { open_job: true }, ctx.serviceCall ? { call: ctx.serviceCall } : {}) || {};
    a.renew();
    for (const n of rows) {
      const job = states[n.module]?.open_job;
      const entries = [noticeEntry({ from: n.provider, merged: n.pr, items: n.items, line: n.line })];
      const name = `the notice from ${n.provider} (pull request ${n.pr})`;
      let at = null;
      if (job) { try { at = readyJob(ctx, cfg, n.module, job, states); } catch (e) { ctx.log(`${n.module} (pull request ${job}): whether its job is ready could not be read (${why(e)})`); } }
      const r = job && !at ? { passed: false, why: `its job (pull request ${job}) is open and not ready: the job deals with it` }
        : at ? a.answerOn(n.module, entries, at) : a.answer(n.module, entries);
      if (r.broken) { ctx.log(`the runner stopped: ${r.why}; the notices wait as they are`); out.broken = true; return out; }
      out.tried += 1;
      if (r.passed) {
        sendNoticeAnswer(ctx, n);
        out.dealt += 1;
        ctx.log(`${n.module}: ${name} dealt with: ${r.files.length ? `its ${r.files.length} related test file(s) passed` : 'its related list is empty'} on ${short(r.commit)}${at ? ` (its ready job's head merged with ${short(r.tip)})` : ''}`);
      } else {
        sendNoticeAnswer(ctx, n, r.why);
        out.failed += 1;
        ctx.log(`${n.module}: ${name}: ${r.why}; the module has work (${job ? `its job (pull request ${job}) carries it` : 'next-job hands out its told job'})`);
      }
    }
  }
}

/** The age past which a takeover file (takeSweepLock) is one its process died holding. */
export const TAKEOVER_STALE_MS = 30 * 1000;
/** The lock file of the pass, beside this machine's pacer file (pace.mjs PACE_FILE), one for each product. */
export const sweepLockFile = (ctx) => ctx.sweepLockFile || join(dirname(ctx.paceFile || PACE_FILE), `p4-sweep-${createHash('sha256').update(String(ctx.slug || ctx.root)).digest('hex').slice(0, 12)}.lock`);
const running = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e?.code === 'EPERM'; } };

/**
 * Takes the lock of the runner: one at a time on a machine for a product. The file holds the runner's process and start. A
 * lock held by a process that runs refuses the command, naming the file; one whose process is gone, or unreadable, is stale
 * and taken over, and a line says so: of several that find it stale at once, one alone takes it, and the others are refused by
 * its lock. Answers { file, release() }; `release` removes the file where it is still this process's.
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
    const stale = !held || !Number.isInteger(held.pid) ? 'it cannot be read' : !running(held.pid) ? `its process ${held.pid} no longer runs` : null;
    if (!stale) fail(`the runner runs already on this machine (process ${held.pid}, since ${held.at}); its lock is ${file}: it takes every notice that waits`);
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
    ctx.log(`the lock of an earlier runner (${file}) is stale: ${stale}; taken over`);
  }
  return fail(`the lock ${file} could not be taken: other runners keep taking it`);
}
