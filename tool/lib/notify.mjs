// The commands that read code (build text 1b, commands 10, 11 and 18): listing, notify, check. They load the
// language reader (TypeScript, the tool's one dependency) when they run; no other command loads it.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { MessageChannel, Worker, receiveMessageOnPort } from 'node:worker_threads';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadTree } from './notice/model.mjs';
import { readLines, readNoticeLines } from './notice/notices.mjs';
import { loadReader, readerVersion } from './notice/ts.mjs';
import { moduleMeans } from './notice/means.mjs';
import { LINE_MAX, cutLine, describe, noticeSummary, noticeTextLines } from './notice/notice.mjs';
import { check } from './notice/check.mjs';
import { relatedList } from './notice/related.mjs';
import { parseBlock } from './github.mjs';
import { jobBlockBodies, writeJobBlock, writeNotice } from './noticecomments.mjs';
import { JOB, MEANING_MARK, describe as workLine, dropMergedAt, hasConverted, jobBlockOf, jobRecordOf, meaningsOf, untried } from './round.mjs';
import { jobNotices, noticeSeq, noticesUnanswered, testRecordOf } from './testrecord.mjs';
import { recordStore } from './recordstore.mjs';
import { isUsesPath, usesPath } from './usesfile.mjs';
import { loadConfig, readAt } from './config.mjs';
import { sendNotices } from './jobevents.mjs';
import { checkoutAt, clearUses, fillSide, fillSides, storeMode, usesReader } from './usesread.mjs';
import { moduleDigests, sendRecord } from './ifacestore.mjs';
import { answerBudget, answerReady, answerer, sweepWaiting, takeSweepLock } from './noticeanswer.mjs';
import { answersNotices, blockReasons, guardReason, jobView, noticeHeads, pointer, sendCarried, sendCleared, sendReasons, storeJob, storeNotices } from './noticestore.mjs';
import { base as serviceBase, notRecorded, serviceView } from './stateservice.mjs';
import { fail, git, run } from './util.mjs';
import * as times from './times.mjs';

const MODULE = /^[a-z0-9-]+$/;

/** A commit's id, or a plain failure naming what was given. */
function commitOf(root, at) {
  const r = git(['rev-parse', '--verify', '-q', `${at}^{commit}`], { cwd: root, allowFail: true });
  return r.code === 0 ? r.stdout.trim() : fail(`${at} is not a commit here`);
}

/** Writes the product's files at a commit into a fresh folder outside the working tree (git archive). */
export function writeOut(root, sha, base) {
  const dir = join(base, sha);
  mkdirSync(dir, { recursive: true });
  const tar = join(base, `${sha}.tar`);
  git(['archive', '--format=tar', '-o', tar, sha], { cwd: root });
  const r = run('tar', ['-xf', tar, '-C', dir]);
  if (r.code !== 0) fail(`could not write out ${sha.slice(0, 10)}: ${r.stderr.trim()}`);
  rmSync(tar, { force: true });
  return dir;
}

const tempBase = () => mkdtempSync(join(tmpdir(), 'p4-read-'));

/** The language reader the config names, when it is not the one loaded. */
function readerNote(ctx, tree) {
  const want = tree.cfg.language_reader;
  if (want?.version && want.version !== readerVersion()) ctx.log(`note: process.json names ${want.name ?? 'typescript'} ${want.version}; this copy of the tool reads with TypeScript ${readerVersion()}`);
}

// A listing in build text 2b, section 6's printed form: each item, its stated kinds and bounds, and the rest of its means.
// A printed part longer than this is cut, its length said (notice.mjs cutLine, as a notice's lines are): a product's expanded
// forms can pass the language's longest string when joined (civicsmith's `actions`, 9 Dec: "Invalid string length"), and no
// reader reads a line that long. The listing's own data is unchanged; the notice reads it, not this text.
export const LISTING_LINE_MAX = LINE_MAX;

/** The listing as lines, each part cut at LISTING_LINE_MAX characters. */
export function listingLines(l) {
  const L = [`Listing of ${l.module}${l.hasInterfaceComments ? '' : ' (no interface comments)'}`];
  for (const [name, e] of Object.entries(l.entries)) {
    L.push(`  ${e.kind} ${name}   [${e.where}]`);
    if (e.accepts) L.push(`      accepts: ${e.accepts}`);
    if (e.handsBack) L.push(`      hands back: ${e.handsBack}`);
    if (e.value !== undefined) L.push(`      value: ${e.value}`);
    if (e.message) L.push(`      a message on: ${e.message}`);
    for (const b of e.bounds ?? []) L.push(`      bound: ${b}`);
    if (e.optional) L.push('      may be missing');
    if (e.throws) L.push(`      errors that can leave it: ${e.throws.join(', ')}`);
    if (e.instances) L.push(`      hands back or builds: ${e.instances.join(', ')}`);
    if (e.needsThis) L.push('      needs its object as this');
    if (e.writesArguments) L.push(`      writes into: ${e.writesArguments.join(', ')}`);
    if (e.channels) L.push(`      channels, settings and files: ${e.channels.join('; ')}`);
    if (e.program) L.push(`      the program it starts: ${e.program.join('; ')}`);
    if (e.typeErrors) L.push(`      type errors: ${e.typeErrors.join('; ')}`);
  }
  return L.map(cutLine);
}

/** The listing in build text 2b, section 6's printed form, as one text. */
export const listingText = (l) => listingLines(l).join('\n');

/** One module's listing in a product folder: each item's means (notice/means.mjs). */
export function listingOf(tree, moduleId) {
  loadReader();
  if (!tree.byId.has(moduleId)) fail(`no module is named ${moduleId}`);
  const m = moduleMeans(tree, moduleId);
  return { module: moduleId, hasInterfaceComments: m.listing.hasInterfaceComments, entries: Object.fromEntries(Object.entries(m.items).map(([k, e]) => [k, { ...describe(e), where: e.where }])) };
}

// 10. listing <module> [--at <commit>]: reads only; writes nothing to GitHub.
export function listingCmd(ctx, moduleId, a) {
  if (!MODULE.test(moduleId || '')) fail('name the module');
  const sha = commitOf(ctx.root, typeof a.at === 'string' ? a.at : 'HEAD');
  const base = tempBase();
  try {
    const tree = loadTree(writeOut(ctx.root, sha, base));
    readerNote(ctx, tree);
    for (const line of listingLines(listingOf(tree, moduleId))) ctx.log(line); // line by line: never one string past the language's limit
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
  return 0;
}

/** The modules a merge changed, in module order: owners of the changed files, by either side's module list. */
function changedModules(root, before, after, B, A) {
  const files = git(['diff', '--name-only', '--no-renames', before, after], { cwd: root }).split('\n').filter(Boolean);
  const names = new Set();
  for (const f of files) {
    for (const t of [A.tree, B.tree]) { const m = t.moduleOfFile(join(t.root, f)); if (m) names.add(m); }
  }
  return A.tree.modules.map((m) => m.id).filter((id) => names.has(id));
}

/**
 * The notices of a merge, read in a process of its own (notice/notices.mjs), one changed module after another: its items'
 * means before and after, then the later modules' uses files. Running out of memory there ends that process, not this
 * one: notify then says so plainly.
 * P4_READ_HEAP_MB, where set, is that process's heap in megabytes (for a test of running out).
 */
function readNotices(dirB, dirA, mods, n, named, sameAs, mayTell = null, usesOnly = null, usesHeld = null) {
  return readNoticeLines(runReader(dirA, { dirB, dirA, mods, named, sameAs, mayTell, usesOnly, usesHeld }, n, 'the reader', 'notices.jsonl'));
}

/**
 * What changed in each of `mods`, read from their code alone by the same process as the notices, before any uses data is
 * read (notices.mjs changedFacts): store mode reads only the rows of the uses the notice can use of them (usesread.mjs
 * narrowSides). The notices then work the changed items out again, from the same code. (The way of before 12 Dec 2026, kept
 * for `P4_ONE_READER=off`: readerOf works both out in one process.)
 */
function readFacts(dirB, dirA, mods, n, named, sameAs) {
  const facts = [];
  readLines(runReader(dirA, { dirB, dirA, mods, named, sameAs, factsOnly: true }, n, 'the changed items found', 'facts.jsonl'), (x) => { if (x.facts) facts.push(x.facts); });
  return facts;
}

/** The interface records of `mods` after the merge alone, read by the same process (notices.mjs `recordsOnly`). */
const readRecords = (dirB, dirA, mods, n) => readNoticeLines(runReader(dirA, { dirB, dirA, mods, recordsOnly: true }, n, 'the interface records', 'records.jsonl')).iface ?? [];

// The reading process run on `input`, its answer written into the file `name` beside the two folders: the file's path.
function runReader(dirA, input, n, part, name) {
  const { child, heap, watched } = readerStart();
  // The notices come back in a file of JSON lines, beside the two folders, read a line at a time (notices.mjs).
  const out = join(dirname(dirA), name);
  const r = spawnSync(process.execPath, [...heap, child], { input: JSON.stringify({ ...input, out }), encoding: 'utf8', maxBuffer: READER_SAYS, ...watched });
  return readerEnded(r, n, part, out);
}

const READER_SAYS = 1 << 26; // the most kept of what the reading process says on its standard error

// What every start of the reading process shares: its file, the heap it is given, and, where the run is timed (times.mjs),
// its environment and descriptors: the reading says its own times on one line of its standard error, taken out before
// anything else reads what it said, and its running line on this process's standard error (its descriptor 3).
function readerStart() {
  const child = fileURLToPath(new URL('./notice/notices.mjs', import.meta.url));
  const heap = process.execArgv.filter((a) => /^--(max-old-space-size|stack-size)=/.test(a));
  if (process.env.P4_READ_HEAP_MB) heap.push(`--max-old-space-size=${Number(process.env.P4_READ_HEAP_MB)}`);
  const fd = times.noteFd();
  const env = times.active() ? { ...process.env, P4_TIMES_OF: 'reader', ...(fd === null ? {} : { P4_NOTE_FD: '3' }) } : null;
  const watched = env ? { env, ...(fd === null ? {} : { stdio: ['pipe', 'pipe', 'pipe', fd] }) } : {};
  return { child, heap, env, fd: env ? fd : null, watched };
}

// The reading process has ended (`r`: its status, signal, standard error and, where it could not be run, error): its times
// put under `part`, and `out` handed back where it ended well; else the failure, as plainly as it can be said.
function readerEnded(r, n, part, out) {
  const said = times.takeTimes(r.stderr);
  times.mark(part);
  times.under(part, said.times);
  if (r.status === 0) return out;
  const err = `${r.stderr == null ? '' : said.rest}${r.error ? ` ${r.error.message}` : ''}`;
  if (/heap out of memory|Allocation failed|out of memory|ENOMEM/i.test(err) || r.signal === 'SIGABRT' || r.signal === 'SIGKILL' || r.status === 134) {
    fail(`could not read the product within this machine's memory; nobody is told; the notice for pull request ${n} is owed`);
  }
  const f = /^p4-fail: (.*)$/m.exec(err);
  if (f) fail(f[1]);
  throw new Error(`reading the product failed:\n${err.trim().split('\n').slice(-12).join('\n')}`);
}

/**
 * The reading of one merge (process/research/notify-algorithm-12dec.md, change C): `facts()` is what changed in each of `mods`
 * (readFacts' answer), and `notices(target)` the notices (readNotices' answer). Where the facts are asked for first (store
 * mode's narrow read), one process works both out: it writes the facts, waits while the uses are read here, and is then
 * told which modules' uses the folders hold and writes the notices from the changed items it worked out for the facts, so
 * they are worked out once (notices.mjs --staged, kept by a thread of its own meanwhile: notice/readerhost.mjs). Where the
 * facts are not asked for, and for a notice read again with every set, a process is run for the notices alone, as before.
 * `P4_ONE_READER=off` (or `apart`; ctx.oneReader false, uses verify --reads) runs a process for the facts and another for the notices, as before 12 Dec 2026 (the same code works
 * out the same notices either way: test/notify-reader.test.mjs). `close()` ends a process still waiting.
 */
export function readerOf(dirB, dirA, mods, n, named, sameAs, mayTell, { apart = process.env.P4_ONE_READER === 'off' } = {}) {
  let kept = null; // { worker, port, state, seen, out }: the process that wrote the facts and waits for its line
  const next = (k) => {
    for (;;) {
      const m = receiveMessageOnPort(k.port);
      if (m) return m.message;
      Atomics.wait(k.state, 0, k.seen, 1000);
      k.seen = Atomics.load(k.state, 0);
    }
  };
  const drop = (k) => { try { k.port.close(); } catch { /* closed */ } try { k.worker.terminate(); } catch { /* ended */ } };
  const facts = () => {
    if (apart) return readFacts(dirB, dirA, mods, n, named, sameAs);
    const { child, heap, env, fd } = readerStart();
    const base = dirname(dirA);
    const out = join(base, 'notices.jsonl');
    const factsOut = join(base, 'facts.jsonl');
    const inputFile = join(base, 'reader-input.json');
    writeFileSync(inputFile, JSON.stringify({ dirB, dirA, mods, named, sameAs, mayTell, out, factsOut }));
    const { port1, port2 } = new MessageChannel();
    const state = new Int32Array(new SharedArrayBuffer(4));
    const worker = new Worker(new URL('./notice/readerhost.mjs', import.meta.url), {
      workerData: { args: [...heap, child, '--staged', inputFile], env: env ?? { ...process.env }, noteFd: fd, state, port: port2, most: READER_SAYS }, transferList: [port2],
    });
    worker.unref();
    const k = { worker, port: port1, state, seen: 0, out };
    const m = next(k);
    if (m.exit) { drop(k); readerEnded({ ...m.exit, error: m.exit.error ? new Error(m.exit.error) : null, status: m.exit.status === 0 ? 1 : m.exit.status }, n, 'the changed items found', out); }
    times.mark('the changed items found');
    try { times.under('the changed items found', readFileSync(`${factsOut}.times`, 'utf8')); } catch { /* not a timed run */ }
    kept = k;
    const got = [];
    readLines(factsOut, (x) => { if (x.facts) got.push(x.facts); });
    return got;
  };
  const notices = (target) => {
    const usesOnly = target?.only ?? null, usesHeld = target?.held ?? null;
    if (!kept) return readNotices(dirB, dirA, mods, n, named, sameAs, mayTell, usesOnly, usesHeld);
    const k = kept;
    kept = null;
    k.port.postMessage({ go: JSON.stringify({ usesOnly, usesHeld }) });
    let m;
    do { m = next(k); } while (!m.exit);
    drop(k);
    return readNoticeLines(readerEnded({ ...m.exit, error: m.exit.error ? new Error(m.exit.error) : null }, n, 'the reader', k.out));
  };
  const close = () => {
    if (!kept) return;
    const k = kept;
    kept = null;
    try { k.port.postMessage({ stop: true }); let m; do { m = next(k); } while (!m.exit); } catch { /* it ends with this process */ }
    drop(k);
  };
  return { facts, notices, close };
}

// A notice reaches an open job at once (design part 2, section 7; build text 1b, command 11): for each told user with
// an open job pull request into the tranche branch, blocked or not, the notice goes into its job block, edited in
// place: its work line, its reasons added to `uses`, `notice_seq` one higher (a test record made before it no longer
// stands), and `notices` naming it by provider and merged pull request. The block's kind stays as it is. Also:
// - no repeats: a told user whose job pull request, open, merged, or closed with its nothing-to-change record, already
//   names the notice in its block's `notices` has it; nothing more is written for it (a plain close answered nothing, and
//   `close` put its notices back in the waiting work: the owner's decision of 11 December 2026). A job merged or closed so
//   has it only where its tests, or its record, answered it (endedAnswers): one that reached it while merge waited did not;
// - a job block stays under the size of one comment, and the notice always goes in: its reasons lose their before and
//   after, then the block's earlier ones too, and where they still do not fit they spill into further comments on the
//   job's pull request (noticecomments.mjs jobBlockBodies), never collapsing to the whole module's tests;
// - a job merged or closed while its block was written did not carry the notice: the block is put back as it was, and
//   the user counts as having no open job.
// Returns the told users with no open job, whose notices wait for their next job. `prs` are the pull requests into the
// tranche branch, read once by notify.
function toOpenJobs(ctx, base, told, n, mergedAt, prs, sets = null) {
  if (!base || base === 'main') return told;
  // Every job pull request into the tranche branch that was still open when the merge was made.
  const jobs = (prs ?? ctx.gh.allPRs(ctx.slug, base)).filter((p) => p.base?.ref === base && JOB.test(p.head?.ref || '')
    && (p.state === 'open' || !mergedAt || !p.closed_at || p.closed_at >= mergedAt));
  const comments = new Map();
  const commentsOf = (pr) => {
    if (!comments.has(pr.number)) comments.set(pr.number, ctx.gh.comments(ctx.slug, pr.number));
    return comments.get(pr.number);
  };
  const blockOf = (pr) => jobBlockOf(commentsOf(pr));
  const names = (b, t) => (Array.isArray(b?.data.notices) ? b.data.notices : []).some((x) => x.from === t.from && Number(x.merged) === n);
  const rest = [];
  for (const t of told) {
    const mine = jobs.filter((p) => p.head.ref.match(JOB)[1] === t.module).sort((a, b) => Number(b.head.ref.match(JOB)[2]) - Number(a.head.ref.match(JOB)[2]));
    // A block that names the notice in `notices`, or in its work lines (a told job opened from waiting work, before
    // `open` wrote `notices`), holds it, whatever the pull request's state.
    const holds = (p) => p.state === 'open' || !!p.merged_at || !!jobRecordOf(commentsOf(p))?.data?.nothing_to_change;
    const naming = mine.filter((p) => holds(p) && (names(blockOf(p), t) || (blockOf(p)?.data.work || []).includes(workLine(t))));
    const holder = naming.find((p) => p.state === 'open' || endedAnswers(commentsOf(p), t, n));
    if (!holder) for (const p of naming) unanswered(ctx, t, n, p.number, p.merged_at ? 'merged' : 'closed');
    if (holder) {
      if (sets && holder.state === 'open') {
        const hb = blockOf(holder);
        const mine = storeNotices(hb?.data).find((x) => x.from === t.from && Number(x.merged) === n);
        const set = sets.get(`${t.from}:${t.module}`);
        // The open job's block names another set than the one now standing (this run told the merge differently, or the
        // set it named was copied from cut comments): the pointer is rewritten to the standing set, and, as the reasons
        // differ, the notice count rises by one, so a pass recorded for the earlier reasons no longer stands for these.
        if (mine && set && mine.digest !== set.digest) {
          // the entry names its count, so merge tells which notice a pass before it did not answer (testrecord.mjs)
          const entry = { ...pointer(t.from, n, set), seq: noticeSeq(hb.data) + 1 };
          const data = { ...hb.data, notice_seq: noticeSeq(hb.data) + 1, notices: hb.data.notices.map((x) => (x === mine ? entry : x)) };
          const { uses: heldUses, ...rest } = data;
          const undo = writeJobBlock(ctx.gh, ctx.slug, holder.number, jobBlockBodies((uses) => ({ ...rest, uses }), hb.words, heldUses || [], []).bodies, commentsOf(holder));
          comments.delete(holder.number);
          const now = ctx.gh.getPR(ctx.slug, holder.number);
          if (!now || now.state !== 'open' || now.merged_at) { undo(); continue; }
          sendCarried(ctx, holder.number, t.module, [entry], { did: `named the standing reasons from ${t.from} in the job block of pull request ${holder.number}` });
          ctx.log(`message the job of ${t.module} (pull request ${holder.number}): the reasons of the notice from ${t.from} (pull request ${n}) changed (${mine.reasons} before, ${set.reasons} now); it runs p4 test again`);
          continue;
        }
        // a run made again tells the store once more which job carries the set (the first run may not have recorded it)
        if (mine) sendCarried(ctx, holder.number, t.module, [mine]);
      }
      ctx.log(`the job of ${t.module} (pull request ${holder.number}${holder.state === 'open' ? '' : `, ${holder.merged_at ? 'merged' : 'closed'}`}) holds the notice from ${t.from} (pull request ${n}) already`);
      continue;
    }
    const pr = mine.find((p) => p.state === 'open');
    if (!pr) { rest.push(t); continue; }
    const b = blockOf(pr);
    if (!b) { ctx.log(`pull request ${pr.number} of ${t.module} has no job block; the notice from ${t.from} waits for its next job`); rest.push(t); continue; }
    const { data, words } = b;
    // Store form: the block names the notice's set by a pointer and holds one guard reason for it, none of its reasons.
    const set = sets?.get(`${t.from}:${t.module}`);
    const entry = set ? pointer(t.from, n, set) : { from: t.from, merged: n };
    const dataWith = (uses) => ({ ...data, work: [...(data.work || []), workLine(t)], uses, notice_seq: noticeSeq(data) + 1, notices: [...(data.notices || []), entry] });
    const { bodies, cut, spilled } = jobBlockBodies(dataWith, words, data.uses || [], set ? [guardReason(t.from)] : t.uses || []);
    const undo = writeJobBlock(ctx.gh, ctx.slug, pr.number, bodies, commentsOf(pr));
    comments.delete(pr.number);
    // A job merged or closed meanwhile ran its tests without the notice: its block is put back, and the notice waits.
    const now = ctx.gh.getPR(ctx.slug, pr.number);
    if (!now || now.state !== 'open' || now.merged_at) {
      undo();
      ctx.log(`the job of ${t.module} (pull request ${pr.number}) ${now?.merged_at ? 'merged' : 'closed'} while the notice from ${t.from} was written; it waits for its next job`);
      rest.push(t);
      continue;
    }
    if (set) sendCarried(ctx, pr.number, t.module, [entry], { did: `wrote the notice from ${t.from} into the job block of pull request ${pr.number}` });
    // `cut` and `spilled` are the whole block's: in the store form the notice's own reasons are in the store, and what was
    // shortened or spilled is the block's earlier reasons, held inline (civicsmith doorbell, pull request 2240)
    const fitted = set
      ? (cut || spilled ? `; its reasons are in the store, and the block's earlier reasons, held in it, were ${[cut ? 'shortened to fit it' : '', spilled ? `spilled into ${spilled} further comment(s) on its pull request` : ''].filter(Boolean).join(' and ')}` : '')
      : `${cut ? ' (its reasons shortened to fit the job block)' : ''}${spilled ? `; its reasons go on in ${spilled} further comment(s) on its pull request` : ''}`;
    ctx.log(`message the job of ${t.module} (pull request ${pr.number}): a notice from ${t.from} reached it${fitted}`);
  }
  return rest;
}

// Whether a job that ended (merged, or closed finding nothing to change), its pull request's `comments`, answered the notice
// from `t.from` of merge `n`: its block names it and its tests or its record answered it (testrecord.mjs noticesUnanswered);
// or, one the store alone counted (above the block's count), its tests or its record answered a count above the block's.
function endedAnswers(comments, t, n) {
  const block = jobBlockOf(comments)?.data;
  const record = testRecordOf(comments)?.data;
  const jr = jobRecordOf(comments)?.data;
  const it = (x) => x.from === t.from && Number(x.merged) === n;
  if (jobNotices(block).some(it)) return !noticesUnanswered(record, block, jr).some(it);
  return Math.max(Number(record?.notice_seq) || 0, Number(jr?.notice_needs_no_change?.notice_seq) || 0) > noticeSeq(block);
}
const unanswered = (ctx, t, n, job, how) => ctx.log(`the job of ${t.module} (pull request ${job}, ${how}) did not answer the notice from ${t.from} (pull request ${n}): its tests ran before the notice reached it, so it does not hold it`);

// Where the store counts an open job's notices (noticestore.mjs answersNotices; process/research/notice-answer-design-12dec.md
// §2, §3): no job block is edited. `held(t)` is the store's head of the told module's set, read once before any set was sent
// (noticeHeads), and `states` the store's build states with each module's open job (GET /build-states?open_job=on):
// - a told module whose open job carries the notice already (`open` copied it from waiting work, or a run before told it) is
//   not told again; where this run's set differs from the one the store held, the job's count rises by one and it is messaged,
//   as its recorded pass no longer stands for these reasons;
// - a told module with an open job: `notice.carried {job, module, notices: [pointer], seq}`, `seq` one above the job's count
//   (the store's, or, where the store counts none yet, its block's: a job opened before the store counted); a carry the store
//   does not take (the job ended meanwhile) leaves the module with no open job. On GitHub it reads at most that block.
// Returns the told users with no open job, whose notices wait for their next job.
function toOpenJobsInStore(ctx, base, told, n, sets, held, states) {
  if (!base || base === 'main' || !states) return told;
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
    const h = held(t);
    const set = sets.get(`${t.from}:${t.module}`);
    if (h?.carrier === 'open') {
      const job = h.carrier_job;
      if (set && h.digest && !h.retired && h.digest !== set.digest) {
        const seq = countOf(job) + 1;
        sendCarried(ctx, job, t.module, [pointer(t.from, n, set)], { seq, did: `named the standing reasons from ${t.from} for pull request ${job}` });
        counts.set(job, seq);
        ctx.log(`message the job of ${t.module} (pull request ${job}): the reasons of the notice from ${t.from} (pull request ${n}) changed (${h.count} before, ${set.reasons} now); it runs p4 test again`);
      } else ctx.log(`the job of ${t.module} (pull request ${job}) holds the notice from ${t.from} (pull request ${n}) already`);
      continue;
    }
    const job = states[t.module]?.open_job;
    if (!job || !set) { rest.push(t); continue; }
    const seq = countOf(job) + 1;
    sendCarried(ctx, job, t.module, [pointer(t.from, n, set)], { seq, did: `told pull request ${job} of the notice from ${t.from}` });
    const now = storeJob(ctx, cfg, job);
    // GitHub's state too: a job GitHub merged before the store records it took the carry, and merge may have read before it
    const gp = ctx.gh.getPR(ctx.slug, job);
    if (now.state !== 'open' || !(now.notices || []).some((x) => x.from === t.from && Number(x.merged) === n) || gp?.state !== 'open' || gp?.merged_at) {
      ctx.log(`the job of ${t.module} (pull request ${job}) ended while the notice from ${t.from} was told it; it waits for its next job`);
      rest.push(t);
      continue;
    }
    counts.set(job, seq);
    ctx.log(`message the job of ${t.module} (pull request ${job}): a notice from ${t.from} reached it; its reasons are in the store (notice ${seq})`);
  }
  return rest;
}

// A product written out at `dir` given git's uses files at `commit` in place of its own (mergeNotices' usesAtTip).
function putUsesAt(root, dir, commit) {
  const cfg = loadConfig(dir) || {};
  clearUses(dir, cfg);
  const atCfg = loadConfig(root, commit) || cfg;
  const r = git(['ls-tree', '-r', '--name-only', commit, '--', `${dirname(usesPath(atCfg, 'x'))}/`], { cwd: root, allowFail: true });
  for (const f of r.code === 0 ? r.stdout.split('\n').filter((x) => isUsesPath(atCfg, x)) : []) {
    const m = f.slice(f.lastIndexOf('/') + 1, -'.uses.json'.length);
    const to = join(dir, usesPath(cfg, m));
    mkdirSync(dirname(to), { recursive: true });
    writeFileSync(to, readAt(root, f, commit));
  }
}

/**
 * The first parent of the merge commit `after`, both in the checkout once this returns. A merge commit the checkout lacks is
 * fetched. One it holds only as the edge of a shallow clone has no parent there (a role's fresh checkout is the harness's
 * shallow clone: civicsmith ARCH #91, 12 Dec 2026, `rev-parse <merge>^1` failed for each owed merge that was such an edge):
 * the merge is then fetched one commit deeper, which brings the parent.
 */
export function mergeParent(root, after) {
  const has = (rev) => git(['cat-file', '-e', `${rev}^{commit}`], { cwd: root, allowFail: true }).code === 0;
  if (!has(after)) git(['fetch', '-q', 'origin', after], { cwd: root });
  if (!has(`${after}^1`)) git(['fetch', '-q', '--depth=2', 'origin', after], { cwd: root });
  return git(['rev-parse', `${after}^1`], { cwd: root });
}

/**
 * The notices of the merge of pull request `n` (`pr`, merged), worked out and nothing written: no job block, notice comment,
 * waiting-work record or store event (notifyCmd writes them; `uses verify` works a merge's notices out from the files and
 * from the store and compares them). Reads GitHub (the pull request's comments, once; the pull requests into the tranche
 * branch, save where the store counts notices and says which modules converted) and git, and the uses data as usesread.mjs
 * says. `answers` and `states` (the store's build states, each module's open job named) where the store counts notices. Returns { told: [{ module, kind, from, merged, uses }], tranche, prs,
 * conversion, records }: `conversion` ({ module }) where the merge is a conversion's, which tells no one; `records` each read
 * module's interface record after the merge ({ module, record }, notice/iface.mjs), for notifyCmd to send.
 * `usesAtTip` (a commit; `uses verify` alone, for a merge whose notify is done, so the store keeps no set it replaced): the
 * users' uses are read on both sides as they stand at that commit, while the changed modules' items are still read from the
 * code at the merge's two commits. Read from the files, both folders hold git's uses files at that commit, every one read; read
 * from the store (store mode), the sides already hold the current sets, which are the tip's, as the merge replaced none the
 * store still keeps. So the two ways differ only in where the uses data is read from.
 */
export function mergeNotices(ctx, n, pr, { usesAtTip = null, purpose = false } = {}) {
  const after = pr.merge_commit_sha;
  const before = mergeParent(ctx.root, after);
  // A conversion's merge tells no one (the owner's decision, 26 Nov 2026; design part 2, section 7): it changes no
  // behaviour, so no user has anything to re-check. Nothing is read and nothing is written.
  // Its conversion settles what waited for the module (the owner's decision A, 27 Nov 2026): the conversion works on the
  // tranche's newest code, so every notice waiting for the module is cleared from the waiting-work record, in one
  // rewrite, and only where there is one; its other waiting work stays.
  const mergedComments = ctx.gh.comments(ctx.slug, n);
  const merged = jobBlockOf(mergedComments)?.data;
  times.mark('the pull request and its comments');
  if (merged?.kind === 'conversion') {
    const module = pr.head?.ref?.match(JOB)?.[1] ?? merged.module ?? null;
    ctx.log(`pull request ${n} is the conversion of ${module ?? 'its module'}: a conversion's merge tells no one. Nobody is told.`);
    // A change of meaning its pull request declared all the same (push --meaning), read from the comments just read: said
    // here, at the merge, so ARCH sees that no notice carried it. A line only: no one is told, and nothing is written.
    const untoldOf = meaningsOf(mergedComments.map((c) => parseBlock(c.body, MEANING_MARK)?.data).find(Boolean)?.meaning);
    if (untoldOf.length) ctx.log(`pull request ${n} declares a change of meaning of ${untoldOf.map((x) => `${x.item} (${x.line || '-'})`).join(', ')}: no one was told of ${untoldOf.length === 1 ? 'it' : 'them'}, as a conversion's merge tells no one. ARCH places ${untoldOf.length === 1 ? 'it' : 'them'}.`);
    return { told: [], tranche: null, prs: null, conversion: { module } };
  }
  // Under a purpose set to send no notices (`purpose`: notifyCmd asks the charter; design part 2, section 7) only the interface
  // records are worked out: who is told, and what would spare one, is not.
  const none = purpose && sendsNone(ctx);
  // Where the store counts an open job's notices, it also says which modules have had their conversion and which have an open
  // job (GET /build-states?open_job=on, read once): GitHub's pull requests and the merged jobs' comments are not read.
  // (a store that cannot be asked fails the command as the reasons' send would, before anything is read or written)
  let answers;
  if (!none) try { answers = answersNotices(ctx); } catch (e) { throw notRecorded(`the reasons of the notices of pull request ${n}`, e); }
  const base = tempBase();
  let told = [];
  let tranche = null;
  let prs = null;
  let states = null;
  const untold = new Set();
  let mayTell = null;
  let isConverted = null;
  let records = [];
  try {
    // Both products are written out first. Which modules the merge changed is read from the module lists and the
    // changed file names alone; only when one changed, or an item's meaning was named or declared, is the code read: the
    // changed module's items' means before and after, and only where one changed, the later modules' uses files (build
    // text 1b, command 11).
    const dirB = writeOut(ctx.root, before, base);
    const dirA = writeOut(ctx.root, after, base);
    const tipFiles = usesAtTip && !storeMode(ctx);
    if (tipFiles) for (const dir of [dirB, dirA]) putUsesAt(ctx.root, dir, usesAtTip);
    const treeB = loadTree(dirB), treeA = loadTree(dirA);
    times.mark('both sides written out');
    tranche = treeA.cfg.tranche_branch;
    // A module whose conversion has not merged into the tranche branch is told of nothing (the owner's decision A, 27 Nov
    // 2026). The pull requests into the tranche branch are read once: only a module with a merged job may have had its
    // conversion; those that are told are then looked at one by one (hasConverted).
    if (none) { /* no one is told */ } else if (tranche && tranche !== 'main' && answers) {
      states = serviceView(loadConfig(ctx.root) || {}, 'build-states', { open_job: true }, ctx.serviceCall ? { call: ctx.serviceCall } : {}) || {};
      // a module the store declares is converted unless it holds it needs-conversion (as round.mjs reads it); one it does not
      // declare is looked at on GitHub, only where it is told
      let gh = null;
      const onGitHub = (m) => {
        if (!gh) {
          const all = ctx.gh.allPRs(ctx.slug, tranche);
          const jobPRs = all.filter((p) => p.base?.ref === tranche);
          gh = { jobPRs, dropAt: dropMergedAt(all), blockOf: (k) => jobBlockOf(ctx.gh.comments(ctx.slug, k))?.data ?? null };
        }
        return hasConverted(gh.jobPRs, gh.blockOf, m, gh.dropAt);
      };
      const held = (m) => states[m]?.build_state;
      mayTell = treeA.modules.map((m) => m.id).filter((m) => !held(m) || held(m) !== 'needs-conversion');
      const yes = new Map();
      isConverted = (m) => { if (!yes.has(m)) yes.set(m, held(m) ? held(m) !== 'needs-conversion' : onGitHub(m)); return yes.get(m); };
    } else if (tranche && tranche !== 'main') {
      prs = ctx.gh.allPRs(ctx.slug, tranche);
      const jobPRs = prs.filter((p) => p.base?.ref === tranche);
      const dropAt = dropMergedAt(prs);
      mayTell = [...new Set(jobPRs.filter((p) => p.merged_at).map((p) => p.head?.ref?.match(JOB)?.[1]).filter(Boolean))];
      const blocks = new Map();
      const blockOf = (k) => { if (!blocks.has(k)) blocks.set(k, jobBlockOf(ctx.gh.comments(ctx.slug, k))?.data ?? null); return blocks.get(k); };
      const yes = new Map();
      isConverted = (m) => { if (!yes.has(m)) yes.set(m, hasConverted(jobPRs, blockOf, m, dropAt)); return yes.get(m); };
    }
    times.mark("the tranche's pull requests");
    // The told modules that may have had their conversion are looked at one by one; one with no merged conversion is
    // left untold too.
    const settle = (r, toldOf) => {
      for (const u of r.untold ?? []) untold.add(u);
      if (!isConverted) return false;
      const not = r.told.filter((t) => !isConverted(toldOf(t)));
      // (one read as cleared that is not converted after all: untold, as it was when its places naming no module told it)
      const only = (r.placesOnly ?? []).filter((u) => !isConverted(u));
      if (!not.length && !only.length) return false;
      for (const u of [...not.map(toldOf), ...only]) untold.add(u);
      r.told = r.told.filter((t) => !not.includes(t));
      r.untold = [...(r.untold ?? []), ...not.map(toldOf), ...only];
      if (only.length) r.placesOnly = r.placesOnly.filter((u) => !only.includes(u));
      return true;
    };
    ctx.log(`pull request ${n}: before ${before.slice(0, 10)} (first parent), after ${after.slice(0, 10)} (the merge commit)`);
    // The items whose meaning ARCH named in the work it placed (the job block's `meaning`), and the pull request's
    // declaration (its `process4-meaning` comment); and whether it is a conversion (its describing tells no one, nor
    // does it tell anyone by point 3).
    const comments = mergedComments; // read once, above
    times.mark('the pull request and its comments');
    const jobModule = pr.head?.ref?.match(JOB)?.[1] ?? null;
    const job = jobBlockOf(comments)?.data ?? null;
    const declared = comments.map((c) => parseBlock(c.body, MEANING_MARK)?.data).find(Boolean);
    const named = [
      ...meaningsOf(job?.meaning).map((x) => ({ ...x, module: jobModule, found: 'named' })),
      ...meaningsOf(declared?.meaning).map((x) => ({ ...x, module: jobModule, found: 'declared' })),
    ];
    for (const x of named) ctx.log(`${x.found === 'named' ? "ARCH's placed work names" : 'the pull request declares'} a change of meaning: ${x.module ? `${x.module} ` : ''}${x.item} (${x.line || '-'})`);
    // The items the pull request records as keeping their domain and range (push --same): each tells no one.
    const sameAs = (Array.isArray(declared?.same) ? declared.same : []).filter((x) => x && typeof x.item === 'string').map((x) => ({ item: x.item, why: String(x.why ?? ''), module: jobModule }));
    for (const x of sameAs) ctx.log(`the pull request records that ${x.module ? `${x.module} ` : ''}${x.item} keeps its domain and range: ${x.why}`);
    const conversion = job?.kind === 'conversion' ? jobModule : null;
    // A package's or the host's version bump tells no one (the owner's Group 1-6 fold, G2): test prerequisites do not
    // tell (design part 2, section 7). A silent package break is caught at the using module's next job, the walks, and
    // the release-time install and update.
    const changed = changedModules(ctx.root, before, after, { tree: treeB }, { tree: treeA });
    const mods = treeA.modules.map((m) => m.id).filter((id) => changed.includes(id) || named.some((x) => x.module === id));
    if (!mods.length) {
      ctx.log('The merge changed no module\'s files.');
      if (!told.length) ctx.log('No item changed. Nobody is told.');
    } else {
      readerNote(ctx, treeA);
      const read = mods.filter((m) => treeB.byId.has(m));
      if (none) return { told: [], tranche, prs: null, conversion: null, records: readRecords(dirB, dirA, read.map((m) => ({ module: m })), n), none };
      // On the service backend the notices read the uses of only the modules whose rows name a changed module (the store's
      // targeted index, Decision C; usesread.mjs fillSides), put together from the store's rows where it holds the uses file
      // each side's commit holds, else from the files: every other module names none of them, so the notices are the same.
      // In store mode (usesread.mjs storeSides) the sides hold the store's sets alone: those of the modules whose rows name a
      // changed module, the rest said apart (`held`); a notice that reads every module's uses all the same (a new name the
      // gathered tables answer) is read again with every module's set put in.
      const sidesOf = [{ dir: dirB, tree: treeB, at: { pr: n, side: 'before', commit: before } }, { dir: dirA, tree: treeA, at: { pr: n, side: 'after', commit: after } }];
      // (with the tip's files put in, every one is read: the store's rows stand for the merge's own files, not the tip's)
      times.mark('the changed modules found');
      const usesRead = (t) => times.mark('the uses read', { modules: t?.store?.length ?? 0 });
      const readMods = read.map((m) => ({ module: m, filesChanged: changed.includes(m), conversion: m === conversion }));
      // (store mode, a store that takes the narrow question: which items changed is read from the code first, and only the
      // rows of the uses the notice can use of them are read; usesread.mjs storeSides, narrowSides)
      // (the changed items are worked out once: the process that works the facts out waits while the uses are read, and
      // writes the notices from them; readerOf)
      const reading = readerOf(dirB, dirA, readMods, n, named, sameAs, mayTell, ctx.oneReader === false ? { apart: true } : {});
      let target, got;
      try {
        target = read.length && !tipFiles ? fillSides(ctx, sidesOf, { seeds: read, facts: reading.facts }) : null;
        usesRead(target);
        got = read.length ? reading.notices(target) : [];
        if (target?.held && got.some((r) => r.usesWhole)) {
          target = fillSides(ctx, sidesOf, { seeds: read, all: true });
          usesRead(target);
          got = reading.notices(target);
        }
      } finally {
        reading.close();
      }
      if (target) ctx.log(`the uses of ${(got.usesRead ?? []).length} of ${target.total} module(s) read${target.store.length ? `, ${target.store.length} from the store` : ''}`);
      records = got.iface ?? [];
      const reports = new Map(got.map((r) => [r.provider, r]));
      for (const m of mods) {
        if (!treeB.byId.has(m)) { ctx.log(`${m} is a new module: its items are new, and nobody is told.`); continue; }
        const r = reports.get(m);
        if (settle(r, (t) => t.user)) r.summary = noticeSummary(r);
        for (const line of noticeTextLines(r)) ctx.log(line); // line by line, each cut (notice.mjs cutLine)
        for (const t of r.told) told.push({ module: t.user, kind: 'notice', from: m, merged: n, uses: t.reasons });
      }
    }
    // The whole-tests exception (design part 2, section 7): a merge does not tell a module whose code or tests it changed
    // where its test record ran that module's whole tests on the merged result (a mechanical edit, or another pull
    // request ARCH's session tests). The record is a pass of scope `whole module` naming the module in `modules`, made at
    // a commit from which the merge commit differs in uses files at most: what it ran is what merged.
    const record = testRecordOf(comments)?.data;
    const onMerged = (c) => {
      if (!/^[0-9a-f]{40}$/.test(String(c ?? ''))) return false;
      const d = git(['diff', '--name-only', '--no-renames', c, after], { cwd: ctx.root, allowFail: true });
      return d.code === 0 && d.stdout.split('\n').filter(Boolean).every((f) => isUsesPath(treeA.cfg, f));
    };
    const whole = record?.result === 'pass' && record.scope === 'whole module' && Array.isArray(record.modules);
    const ranWhole = new Set(whole && onMerged(record.commit) ? record.modules : []);
    const spared = [...new Set(told.filter((t) => ranWhole.has(t.module) && changed.includes(t.module)).map((t) => t.module))];
    if (spared.length) {
      ctx.log(`not told, as the pull request changed their files and its test record ran their whole tests on the merged result: ${spared.join(', ')}`);
      told = told.filter((t) => !spared.includes(t.module));
    }
    const unspared = whole && !ranWhole.size ? [...new Set(told.filter((t) => record.modules.includes(t.module) && changed.includes(t.module)).map((t) => t.module))] : [];
    if (unspared.length) ctx.log(`told although its test record ran their whole tests, as the record is not of the merged result (${String(record.commit).slice(0, 10)}): ${unspared.join(', ')}`);
    if (untold.size) {
      const names = [...untold];
      ctx.log(`${names.length} module(s) left untold, as their conversion has not merged: ${names.slice(0, 10).join(', ')}${names.length > 10 ? ` and ${names.length - 10} more` : ''}`);
    }
  } finally {
    rmSync(base, { recursive: true, force: true });
    times.mark('who is told settled, the folders removed');
  }
  return { told, tranche, prs, conversion: null, records, answers, states, none };
}

// Whether the charter of the current purpose sends no notices (its notices 'none'), read from the store where one is configured.
function sendsNone(ctx) {
  const cfg = loadConfig(ctx.root) || {};
  const { url, product } = serviceBase(cfg);
  return !!(url && product) && serviceView(cfg, 'next', { now: new Date(ctx.nowMs()).toISOString() }, ctx.serviceCall ? { call: ctx.serviceCall } : {})?.charter?.notices === 'none';
}

// Each read module's interface record after the merge, sent to the store (design part 2 §10, rule 6; ifacestore.mjs): the
// tranche tip's record, which a later push's preflight compares with. It was worked out for the notice already; a record the
// store does not take is a note, and the command goes on (a cache, PROCESS's ruling (3), 9 Dec 2026).
function sendRecords(ctx, pr, records) {
  const cfg = loadConfig(ctx.root) || {};
  if (!records?.length || !serviceBase(cfg).url) return;
  const digests = moduleDigests(ctx.root, pr.merge_commit_sha, records.map((r) => r.module));
  for (const r of records) sendRecord(ctx, cfg, { module: r.module, digest: digests.get(r.module), commit: pr.merge_commit_sha, record: r.record });
}

// 11. notify <pr>: for a merged pull request, the notice for each module whose files the merge changed, in module
// order. Where the product's store takes a notice's reasons they go there, and the open job's block, or with no open job the
// waiting-work entry, names their set (noticestore.mjs). Otherwise each told user's reasons go into its open job's block, or,
// with no open job, into the notice comments on the merged pull request (noticecomments.mjs), and the waiting-work record
// only names the notice, for the module's next job (build text 1b, command 11). Where the store counts an open job's notices,
// a told module whose open job is ready with a standing pass is answered in the store by its related tests on its head merged
// into the tranche's newest commit, and told only where they do not pass; one with no open job is tested by no run of this
// command: its waiting-work entry is marked untried, and `notify --sweep` tries it (noticeanswer.mjs).
export function notifyCmd(ctx, n) {
  // Where the run's time went is said last, on standard error, whether it ends well or fails (times.mjs): the timer only
  // watches. A run killed by a signal says nothing: the command works without a pause in which a signal could be heard
  // (P4_TIMES=live says each part as it ends).
  times.begin({ say: ctx.timesTo });
  // the answering of a ready job's notice in the store (noticeanswer.mjs): one budget for the run
  const run = { answerer: null, work: null, states: null };
  try {
    const code = notifyRun(ctx, n, run);
    sweepPrompt(ctx, run);
    return code;
  } catch (e) {
    times.mark('up to the failure');
    throw e;
  } finally {
    run.answerer?.close();
    times.print();
    times.end();
  }
}

// What ARCH does next, as the lines `message the job of …` are, said last by every run: where the waiting work holds a notice
// that waits untried for a module with no open job, how many such modules, and the pass that tries them. `run.work` is the
// waiting work as this run wrote it and `run.states` the store's build states it read, where it did; else each is read here.
// A store that cannot say is no reason to fail a run whose work is recorded: the line is then left out.
function sweepPrompt(ctx, run) {
  try {
    const cfg = loadConfig(ctx.root) || {};
    if (!cfg.tranche_branch || cfg.tranche_branch === 'main' || !answersNotices(ctx, cfg)) return;
    const work = run.work ?? recordStore(ctx).readRecords().records['waiting-work']?.data?.work;
    const held = (Array.isArray(work) ? work : []).filter(untried);
    if (!held.length) return;
    const states = run.states ?? (serviceView(cfg, 'build-states', { open_job: true }, ctx.serviceCall ? { call: ctx.serviceCall } : {}) || {});
    const n = new Set(held.filter((w) => !states[w.module]?.open_job).map((w) => w.module)).size;
    if (n) ctx.log(`${n} told module(s) wait to be tried: run p4 notify --sweep (in the background, unless one is running)`);
  } catch { /* the line is left out */ }
}

// 11. notify --sweep: one pass over the told modules that wait to be tried (noticeanswer.mjs sweepWaiting): each module with
// waiting notices in the store form and no open job has its related tests run once on the tranche's newest commit, for all its
// waiting notices, within one budget for the pass. One pass at a time on a machine (takeSweepLock); a `notify <pr>` may run
// beside it. Prints, in a few lines, how many modules it tried, answered and failed, and how many still wait.
export function notifySweepCmd(ctx) {
  const cfg = loadConfig(ctx.root) || {};
  const tranche = cfg.tranche_branch;
  if (!tranche || tranche === 'main') fail('notify --sweep: process.json names no tranche branch whose newest commit the waiting notices could be tried on');
  if (!answersNotices(ctx, cfg)) fail("notify --sweep: the product's store does not count notices, so none waits to be tried: a waiting notice is its module's next job");
  const lock = takeSweepLock(ctx);
  times.begin({ say: ctx.timesTo });
  let a = null;
  try {
    const states = serviceView(cfg, 'build-states', { open_job: true }, ctx.serviceCall ? { call: ctx.serviceCall } : {}) || {};
    a = answerer(ctx, tranche);
    const r = sweepWaiting(ctx, a, { states });
    times.mark('the pass');
    ctx.log(`notify --sweep: ${r.tried} module(s) tried: ${r.answered} answered in the store, ${r.failed} failed (each has work now: next-job hands out its told job)`);
    if (r.late) ctx.log(`the time for the pass ran out (${Math.round(answerBudget(ctx) / 60000)} minute(s), P4_ANSWER_BUDGET_MS)`);
    const held = r.held ? `; ${r.held} more wait(s) with an open job, tried once it ends` : '';
    ctx.log(r.left ? `${r.left} told module(s) still wait to be tried: run p4 notify --sweep again${held}` : `no told module with no open job waits to be tried${held}`);
    return 0;
  } catch (e) {
    times.mark('up to the failure');
    throw e;
  } finally {
    a?.close();
    lock.release();
    times.print();
    times.end();
  }
}

function notifyRun(ctx, n, run = {}) {
  const pr = ctx.gh.getPR(ctx.slug, n) || fail(`there is no pull request ${n}`);
  if (!pr.merged_at || !pr.merge_commit_sha) fail(`pull request ${n} is not merged`);
  const worked = mergeNotices(ctx, n, pr, { purpose: true });
  // a conversion's merge clears the notices waiting for its module (mergeNotices says why), and tells no one
  if (worked.conversion) {
    if (worked.conversion.module) clearNotices(ctx, worked.conversion.module, n, pr.merged_at);
    times.mark('waiting work');
    return 0;
  }
  const { tranche, prs } = worked;
  run.states = worked.states ?? null;
  let { told } = worked;
  // the told modules with no open job that wait untried (the store form that counts notices, on a tranche branch)
  let waits = new Set();
  // The store's side of the fan-out (build-plan redesign PR 4): each told user as a notice.arrived with its items and places,
  // then notify.done for the merge — a no-op where no state service is configured; not recorded, the command fails
  // (jobevents.mjs). Sent last, once the job blocks and the waiting work are written, so the store holds the fan-out owed
  // until all of it is recorded; a re-run sends every told user again under the same keys.
  let all = told;
  const done = () => { sendNotices(ctx, n, all); sendRecords(ctx, pr, worked.records); times.mark("the store's events"); return 0; };
  // Under a purpose set to send no notices (mergeNotices worked out the interface records alone) the merge is settled as any
  // other (its interface records sent, notify.done recorded) and no one is told: no test, no block, no waiting work.
  if (worked.none) {
    ctx.log(`the current purpose sends no notices: pull request ${n} tells no one`);
    all = [];
    return done();
  }
  if (!told.length) return done();
  let sets;
  if (worked.answers) {
    // Where the store counts an open job's notices: who needs a set is settled from one read of what the store holds of the
    // merge, before any is sent (process/research/notice-answer-design-12dec.md §3): a notice answered in the store is not told
    // again (no notice.arrived); one carried by a job that merged, or closed finding nothing to change, has its answer, and its
    // set, retired, is not sent again.
    const heads = noticeHeads(ctx, n);
    const held = (t) => heads.sets.get(`${t.from}:${t.module}`);
    const answered = told.filter((t) => held(t)?.answered);
    for (const t of answered) ctx.log(`${t.module} answered the notice from ${t.from} (pull request ${n}) already, in the store`);
    told = told.filter((t) => !answered.includes(t));
    all = told;
    // A carrier that ended holds it only where its tests, or its record, answered it (endedAnswers, read on GitHub).
    const ended = (h) => h && (h.carrier === 'merged' || (h.carrier === 'closed' && h.carrier_nothing_to_change));
    const answeredBy = new Map();
    const holds = (t) => {
      const h = held(t);
      if (!ended(h)) return false;
      const k = h.carrier_job;
      if (!answeredBy.has(k)) answeredBy.set(k, ctx.gh.comments(ctx.slug, k));
      if (endedAnswers(answeredBy.get(k), t, n)) return true;
      unanswered(ctx, t, n, k, h.carrier);
      return false;
    };
    const holding = told.filter(holds);
    for (const t of holding) ctx.log(`the job of ${t.module} (pull request ${held(t).carrier_job}, ${held(t).carrier}) holds the notice from ${t.from} (pull request ${n}) already`);
    told = told.filter((t) => !holding.includes(t));
    // a told module with an open job is told in the store (its set sent first); one with none, and one whose job ended
    // meanwhile, waits untried, its set sent (below).
    const withJob = (t) => held(t)?.carrier === 'open' || !!worked.states?.[t.module]?.open_job;
    // A told module whose open job is ready with a standing pass (the owner's decision of 12 Dec 2026; noticeanswer.mjs
    // answerReady): the notice's related tests run on its head merged into the tranche's newest commit, and a pass answers the
    // notice in the store: no set, no carry and no notice.arrived, so the job's notice count stays and its pass stands.
    // Every other, a failure among them, is told as before, below.
    const mayBeReady = tranche && tranche !== 'main' ? told.filter((t) => held(t)?.carrier !== 'open' && worked.states?.[t.module]?.open_job && worked.states[t.module].build_state === 'ready-to-merge') : [];
    if (mayBeReady.length) {
      run.answerer ||= answerer(ctx, tranche);
      const spared = new Set(answerReady(ctx, n, mayBeReady, worked.states, run.answerer));
      told = told.filter((t) => !spared.has(t));
      all = all.filter((t) => !spared.has(t));
      times.mark('the ready jobs answered');
    }
    sets = new Map();
    const put = (r) => { if (!r.skipped) for (const [k, v] of r.sets) sets.set(k, v); };
    put(sendReasons(ctx, n, told.filter(withJob), { heads }));
    times.mark('the reasons sent to the store');
    const stillWait = new Set(toOpenJobsInStore(ctx, tranche, told.filter(withJob), n, sets, held, worked.states));
    told = told.filter((t) => !withJob(t) || stillWait.has(t));
    // The two-step form (the owner's decision of 12 Dec 2026, option B; noticeanswer.mjs): no test is run here for a told
    // module with no open job. Its set is sent and its waiting-work entry written, marked untried, and no notice.arrived is
    // sent for it, so the store's machine does not move and no job is handed out for it: `notify --sweep` tries it, and
    // sends the notice.arrived where its tests fail. (Off a tranche branch nothing could try it: it waits as before.)
    if (told.length && tranche && tranche !== 'main') {
      waits = new Set(told);
      all = all.filter((t) => !waits.has(t));
    }
    put(sendReasons(ctx, n, told.filter((t) => !sets.has(`${t.from}:${t.module}`)), { heads }));
    // the sets of the modules that still wait: counted with the first sets sent, not with the job blocks (civicsmith,
    // notify 2367, 12 Dec 2026: 222 s of sets sent were said as the job blocks)
    times.mark('the reasons sent to the store');
  } else {
    // Each told module's whole reasons go to the store first, where it takes them (noticestore.mjs), before anything is written
    // on GitHub: a set not recorded fails the command here, and a run made again sends what is lacking. From there on the
    // store form: a job block and a waiting-work entry name the set by a pointer, and no notice comment is written.
    const stored = sendReasons(ctx, n, all);
    sets = stored.skipped ? null : stored.sets;
    times.mark('the reasons sent to the store');
    told = toOpenJobs(ctx, tranche, told, n, pr.merged_at, prs, sets);
  }
  times.mark('the job blocks');
  if (!told.length) return done();
  if (sets) {
    for (const from of [...new Set(told.map((t) => t.from))]) ctx.log(`the reasons of the notice from ${from} (pull request ${n}) are in the store, for ${told.filter((t) => t.from === from).length} told module(s) with no open job`);
    told = told.map((t) => { const { uses, ...w } = t; return { ...w, ...pointer(w.from, n, sets.get(`${w.from}:${w.module}`)), ...(waits.has(t) ? { untried: true } : {}) }; });
  } else {
    // The reasons first, on the merged pull request, one notice for each changed module; then the record that names them.
    for (const from of [...new Set(told.map((t) => t.from))]) {
      const { parts, written } = writeNotice(ctx.gh, ctx.slug, n, from, told.filter((t) => t.from === from).map((t) => [t.module, t.uses]));
      // a run that found comments of the notice there already, as they should be, says how many it wrote now
      ctx.log(`the notice from ${from} is written on pull request ${n} (${parts} comment(s)${written < parts ? `; ${written} written now, the rest there already, unchanged` : ''})`);
    }
    told = told.map(({ uses, ...w }) => w);
  }
  times.mark('the notice comments');
  // The waiting work goes where every other command reads it (recordstore.mjs): the GitHub issue, or the store where one is
  // configured, so next-job, open and round-done see the notice (G1). A write the store does not take fails the command
  // (decision 6); a re-run rewrites the same entries, so the store takes what it lacks.
  const store = recordStore(ctx);
  // A second run for the same merge rewrites its own entries and keeps every other; made to the record as it stands when it
  // is written (recordstore.mjs update), so entries another writer placed meanwhile stay.
  // An entry of an untried notice that the record holds already for the same set (its digest) stands as it is: one the pass
  // marked failed is not made untried again by a run again, nor is one from before this form, whose module has work.
  const mine = (w, t) => w.kind === 'notice' && Number(w.merged) === n && t.module === w.module && t.from === w.from;
  const stands = (w) => waits.size > 0 && told.some((t) => t.untried && mine(w, t) && w.store === true && (w.digest ?? null) === (t.digest ?? null));
  const same = (w) => told.some((t) => mine(w, t)) && !stands(w);
  store.update('waiting-work', (had) => {
    const kept = (had.work || []).filter((w) => !same(w));
    const work = [...kept, ...told.filter((t) => !kept.some((w) => mine(w, t)))];
    run.work = work;
    return { ...had, work };
  }, { did: sets ? `sent the reasons of the notices of pull request ${n} to the store` : `wrote the notices of pull request ${n} on GitHub` });
  ctx.log(`waiting work: ${told.map((t) => `${t.module} (notice from ${t.from})`).join(', ')}; each waits ${waits.size ? 'to be tried' : "for the module's next job"}`);
  times.mark('waiting work');
  return done();
}

// The notices waiting for a module, cleared from the waiting-work record at its conversion's merge: one rewrite, only
// where any waits; every other entry stays.
function clearNotices(ctx, module, n, mergedAt) {
  const store = recordStore(ctx);
  const issue = store.findIssue();
  if (!issue) return;
  // The conversion was made on the code of the merges before its own, so only their notices are its to clear: a notice
  // from a merge after it (a conversion's notify run late; civicsmith screens-daily, 10 Dec) waits on. Where a notice's
  // merge time cannot be read it is cleared, as before.
  const at = Date.parse(mergedAt);
  const mergeTimes = new Map();
  // a merge's time from the store's job row where the store counts notices and holds the job, else from GitHub
  const cfg = loadConfig(ctx.root) || {};
  const fromStore = answersNotices(ctx, cfg);
  const timeOf = (k) => {
    const j = fromStore ? storeJob(ctx, cfg, k) : null;
    return Date.parse(j?.merged_at || ctx.gh.getPR(ctx.slug, k)?.merged_at);
  };
  const after = (w) => {
    const k = Number(w.merged);
    if (!Number.isFinite(at) || !Number.isInteger(k) || k === n) return false;
    if (!mergeTimes.has(k)) mergeTimes.set(k, timeOf(k));
    return mergeTimes.get(k) > at;
  };
  // taken out of the record as it stands when it is written (recordstore.mjs update); `cleared` is what that write took out
  let cleared = [];
  let kept = [];
  store.update('waiting-work', (had) => {
    const work = Array.isArray(had?.work) ? had.work : [];
    const mine = work.filter((w) => w.module === module && w.kind === 'notice');
    kept = mine.filter(after);
    cleared = mine.filter((w) => !kept.includes(w));
    return cleared.length ? { ...had, work: work.filter((w) => !cleared.includes(w)) } : null;
  }, { did: `pull request ${n}, ${module}'s conversion, is merged` });
  if (kept.length) ctx.log(`waiting work: ${kept.length} notice(s) for ${module} from merges after its conversion (pull request ${n}) kept: ${kept.map((w) => workLine(w)).join('; ')}`);
  if (!cleared.length) return;
  // the store retires the cleared notices' sets that no job carries (noticestore.mjs)
  sendCleared(ctx, module, cleared, { by: n, did: `cleared the waiting notices of ${module}` });
  ctx.log(`waiting work: ${cleared.length} notice(s) waiting for ${module} cleared, as its conversion (pull request ${n}) merged: ${cleared.map((w) => workLine(w)).join('; ')}`);
}

// 18. check <module> [--files <list>]: inside module tests. Exit 1 if any part disagrees.
export function checkCmd(ctx, moduleId, a) {
  if (!MODULE.test(moduleId || '')) fail('name the module');
  const files = a.files === undefined ? null : [].concat(a.files).flatMap((x) => (x === true ? fail('say --files <list>') : String(x).split(/[,\s]+/))).filter(Boolean);
  loadReader();
  const tree = loadTree(ctx.root);
  if (!tree.byId.has(moduleId)) fail(`no module is named ${moduleId}`);
  readerNote(ctx, tree);
  const r = check(tree, moduleId, { files, read: usesReader(ctx, { ...checkoutAt(ctx.root), dir: tree.root, cfg: tree.cfg }) });
  ctx.log(`Check of ${moduleId}: ${r.refused ? `${r.refusals.length} disagreement(s)` : 'no disagreement found'}`);
  for (const x of r.refusals) ctx.log(`  ${x.at} ${x.kind}: ${x.text}`);
  for (const x of r.cannotTell) ctx.log(`  cannot tell, not refused: ${x.at} ${x.why}`);
  if (r.refused) fail(`${r.refusals.length} disagreement(s) in ${moduleId}`);
  return 0;
}

// 24. related <pr>: a told job's related tests, as `p4 test` picks them (build text 1, section 5, step 5), made from
// the merged result of the pull request's head into its base (git merge-tree, written out to a folder outside the
// working tree). It only lists; it runs nothing and writes nothing to GitHub.
export function relatedCmd(ctx, n, a = {}) {
  const pr = ctx.gh.getPR(ctx.slug, n) || fail(`there is no pull request ${n}`);
  const module = pr.head.ref.match(JOB)?.[1] || fail(`pull request ${n} is not a job's (its branch is ${pr.head.ref})`);
  // the block with the notices the store holds for the job (noticestore.mjs jobView)
  const block = jobView(ctx, n, jobBlockOf(ctx.gh.comments(ctx.slug, n))?.data) || fail(`pull request ${n} has no job block`);
  // --reasons: the job's reasons whole, one a line, the words of what changed with them (open prints the first without)
  if (a.reasons) {
    const all = blockReasons(ctx, block);
    ctx.log(`the ${all.length} reason(s) of pull request ${n} (${module}), each on one line:`);
    for (const r of all) ctx.log(JSON.stringify(r));
    return 0;
  }
  if (block.kind !== 'told') { ctx.log(`pull request ${n} is an ${block.kind || 'ordinary'} job of ${module}: the required run runs its whole module; there is no related list`); return 0; }
  const tip = (ref) => { git(['fetch', '-q', 'origin', ref], { cwd: ctx.root }); return git(['rev-parse', 'FETCH_HEAD'], { cwd: ctx.root }); };
  const baseSha = tip(`refs/heads/${pr.base.ref}`);
  const headSha = tip(`refs/heads/${pr.head.ref}`);
  const m = git(['merge-tree', '--write-tree', baseSha, headSha], { cwd: ctx.root, allowFail: true });
  if (m.code !== 0) fail(`${pr.head.ref} does not merge cleanly into ${pr.base.ref}; GitHub's run has no merged result either`);
  const merged = git(['commit-tree', m.stdout.split('\n')[0].trim(), '-p', baseSha, '-p', headSha, '-m', `merged result of pull request ${n}`], { cwd: ctx.root });
  const base = tempBase();
  let r;
  try {
    const dir = writeOut(ctx.root, merged, base);
    // the told module's uses from the store's rows where it holds the file the merged result holds (the same content), else the file
    fillSide(ctx, dir, [module], { branch: pr.head.ref, head: headSha, commit: merged });
    r = relatedList({ dir, gitRoot: ctx.root, base: baseSha, after: merged, module, uses: blockReasons(ctx, block), ctx, usesAt: { branch: pr.head.ref, head: headSha } });
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
  ctx.log(`related tests of ${module} for pull request ${n}: ${pr.head.ref} at ${headSha.slice(0, 10)} merged into ${pr.base.ref} at ${baseSha.slice(0, 10)}`);
  if (!r.files.length) ctx.log('The related list is empty: no test file runs, and p4 test still writes the test record a told job needs.');
  for (const f of r.files) ctx.log(`  ${f.file}: ${f.reasons.join('; ')}`);
  ctx.log(`  left out: ${r.leftOut.join(', ') || 'none'}`);
  return 0;
}
