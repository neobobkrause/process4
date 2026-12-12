// A round's jobs (stage 3): who takes a free slot, when a module's work is finished, when a
// round's jobs are done, and the count of failed runs (design part 2, sections 3 to 5; part 4,
// section 10; build text 1b, section 4; build text 5, sections 2, 3 and 5). The facts are read from GitHub's record of pull
// requests, the module files and the shared state. Where a state service is configured (build-plan redesign PR 8, decision
// item 5) each module's STATE — whether it may take a job, holds one, is blocked, frozen or settled, and the slots in use —
// is the store's one build_state (`view.store`, followStore below), not a second derivation; the facts still give the work's
// content (unmet requirements, waiting work) and the DONE evidence the round record carries. On the GitHub backend, with no
// store, the recompute from GitHub is the only path, unchanged; it is also what state import / reconcile rebuild a store from.
import { loadModules, needConfig, notYetMet, readAt, requirementsFile } from './config.mjs';
import { parseBlock } from './github.mjs';
import { liveNotes } from './state.mjs';
import { testRecordOf } from './testrecord.mjs';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { git } from './util.mjs';

export const JOB_MARK = 'process4-job';
export const RECORD_MARK = 'process4-job-record';
// The further comments a job block's reasons spill into, when they are too many for the block (noticecomments.mjs
// jobBlockBodies): each { part, uses }.
export const USES_MARK = 'process4-job-uses';
// A job's branch is job/<module>.<n>: one flat name under job/, so it never meets a branch named job/<module>
// that a product kept from an earlier process. The earlier form job/<module>/<n> is still read as a job's.
export const JOB = /^job\/([a-z0-9-]+)[./](\d+)$/;
export const jobBranch = (module, n) => `job/${module}.${n}`;
export const REQUIRED = 'module-tests';

/**
 * A pull request's job block among its comments, the first marked <!-- process4-job --> (build text 5, section 5): { data,
 * words, comment }, or null. Where its reasons spilled into further comments (`uses_parts`), they are put back after its
 * own, in part order, so every reader reads one `uses`.
 */
export function jobBlockOf(comments) {
  for (const c of comments || []) {
    const b = parseBlock(c.body, JOB_MARK);
    if (b) return { ...b, data: spilledIn(b.data, comments), comment: c };
  }
  return null;
}

// The reasons a job block spilled into its parts (the owner's 29 Nov fold, Group 1 rule 4: an oversized notice spills
// across comments rather than collapsing to the whole module). A part not found among the comments is a reason the tool
// cannot read, so in its place the whole module's tests run, the widest step, as where a uses file cannot be read.
function spilledIn(data, comments) {
  const k = Number(data?.uses_parts) || 0;
  if (!k) return data;
  const parts = new Map();
  for (const c of comments) {
    const p = parseBlock(c.body, USES_MARK)?.data;
    if (p && Array.isArray(p.uses)) parts.set(p.part, p.uses);
  }
  const lost = (i) => [{ module: data.module, whole: `part ${i} of the job block's reasons is not on its pull request; the whole module's tests run` }];
  const { uses_parts: _k, ...rest } = data;
  return { ...rest, uses: [...(data.uses || []), ...Array.from({ length: k }, (_, i) => parts.get(i + 1) ?? lost(i + 1)).flat()] };
}

/** A pull request's job record among its comments, the first marked <!-- process4-job-record -->, written only by the job's session: { data, words, comment }, or null. */
export function jobRecordOf(comments) {
  for (const c of comments || []) {
    const b = parseBlock(c.body, RECORD_MARK);
    if (b) return { ...b, comment: c };
  }
  return null;
}

const jobOf = (pr) => {
  const m = (pr.head?.ref || '').match(JOB);
  return m ? { module: m[1], n: Number(m[2]) } : null;
};

export const MEANING_MARK = 'process4-meaning';

/** The changes of meaning a job block or a declaration holds: each { item, line }. */
export const meaningsOf = (list) => (Array.isArray(list) ? list : []).filter((x) => x && typeof x.item === 'string' && x.item).map((x) => ({ item: x.item, line: String(x.line ?? '') }));

export const describe = (w) => (w.kind === 'notice' ? `notice from ${w.from} (pull request ${w.merged})`
  : w.kind === 'walk-flaw' ? `walk flaw ${w.flaw} ${w.link}` : w.kind === 'meaning' ? `change of meaning of ${w.item}: ${w.line}` : `flaw from ${w.from}: ${w.words}`);

// The tranche's scope (design part 2, section 3, point 1; build text 5, section 2): ARCH writes in the round record
// `"scope": { "tranche": "<the round's tranche>", "holds": ["<module> R<n>", "<module>", ...] }`. While the round record
// names that tranche, a requirement not yet met is work only where the scope names it, or names its whole module; every
// other requirement waits until the tranche ends. Notices, walk flaws and flaws a job reports are always work. No scope,
// or one written for another tranche, means every requirement, as before.
export function scopeOf(round) {
  const s = round?.scope;
  if (!s || !Array.isArray(s.holds) || !round.tranche || s.tranche !== round.tranche) return null;
  return new Set(s.holds.map((x) => String(x).trim().replace(/\s+/g, ' ')));
}
const inScope = (holds, module, r) => !holds || holds.has(module) || holds.has(`${module} ${r}`);
// A conversion is within the scope where it names the module or one of its requirements (build text 5, section 2).
const conversionInScope = (holds, module) => !holds || [...holds].some((h) => h === module || h.startsWith(`${module} `));

/** The first line of a conversion job's work (design part 2, section 7, "The conversion"). */
export const CONVERSION = 'conversion: bring the module into the coding standard';

/**
 * Whether a module has had its conversion that still stands (build text 1b, command 9). `prs` are the job pull requests
 * into the tranche branch; `blockOf(n)` reads a pull request's job block; `dropAt` is the merge time of the latest merged
 * tranche-drop pull request (head `drop/*`), or null where none has merged (`dropMergedAt`, read from the FULL pull-request
 * list, not the job-filtered one — a drop pull request is not a job and the job filter would otherwise drop it unseen).
 *
 * A merged conversion-kind job pull request for the module makes it converted. A dropped tranche reverts every module's
 * code, tests and uses file to main's (design part 3, section 5) without un-merging the conversion pull requests, so after a
 * drop a module counts as converted only where a conversion-kind pull request for it merged after the drop
 * (`merged_at > dropAt`). Uses-file presence is not consulted: a uses file can be written after a drop by a non-conversion
 * source (a bulk edit, a told job), which must not count as a conversion. Re-offering a no-op conversion is self-correcting.
 */
export const hasConverted = (prs, blockOf, module, dropAt) => {
  const convs = prs.filter((p) => p.merged_at && jobOf(p)?.module === module && blockOf(p.number)?.kind === 'conversion');
  if (!convs.length) return false;
  if (!dropAt) return true;
  return convs.some((p) => p.merged_at > dropAt);
};

/**
 * The merge time of the latest merged tranche-drop pull request (head `drop/*`) in `allPrs`, or null where none has merged.
 * `allPrs` must be the FULL list of pull requests into the tranche branch, not the job-filtered one: a drop pull request is
 * not a job, so job-filtering before this would hide it and the drop would never be seen (the fault PR 540 carried).
 */
export const dropMergedAt = (allPrs) => (allPrs || []).reduce(
  (latest, p) => (p.merged_at && (p.head?.ref || '').startsWith('drop/') && (!latest || p.merged_at > latest) ? p.merged_at : latest),
  null,
);

/**
 * The kind of a merged job pull request's job block, which nothing changes once it has merged, kept in a small file in
 * this machine's temporary folder by repository and pull request number, so that its comments are read once (the
 * owner's decision K5). `read(n)` reads the block where the file has none; null where it has no block. `ctx.kindsFile`
 * replaces the file in tests. A file that cannot be read or written only means reading again.
 */
export function mergedKinds(ctx) {
  const file = ctx.kindsFile || join(tmpdir(), 'p4-merged-kinds.json');
  let held = null;
  const load = () => { try { const j = JSON.parse(readFileSync(file, 'utf8')); return j && typeof j === 'object' ? j : {}; } catch { return {}; } };
  return (n, read) => {
    const key = `${ctx.slug}#${n}`;
    held ??= load();
    if (Object.hasOwn(held, key)) return held[key];
    const kind = read(n) ?? null;
    // merged with the newest the file holds, so that parallel commands lose nothing worse than a read
    held = { ...load(), ...held, [key]: kind };
    try { const tmp = `${file}.${process.pid}.tmp`; writeFileSync(tmp, JSON.stringify(held)); renameSync(tmp, file); } catch { /* read again next time */ }
    return kind;
  };
}

/** A job block reader for hasConverted that reads a merged pull request's kind through mergedKinds. */
export const convertedBlocks = (ctx, prs, blockOf) => {
  const kinds = mergedKinds(ctx);
  const merged = new Set(prs.filter((p) => p.merged_at).map((p) => p.number));
  return (n) => (merged.has(n) ? { kind: kinds(n, (k) => blockOf(k)?.kind) } : blockOf(n));
};

// The work a module has now: its conversion, where none of its conversions has merged and the tranche's scope holds it,
// which is then its only work, the rest waiting for its next job; otherwise requirements not yet met at the tranche
// branch's newest commit, within the tranche's scope, and what waits for it in the waiting-work record. A told job's kind
// when notices are all. `waits` holds the requirements not yet met that the scope leaves for a later tranche.
// `view.converted(module)` says whether the module has had its conversion.
// A notice that waits untried (`untried`, below) is not yet work: `any` leaves it out, so its module is handed no job for it
// alone; `mine` and `notices` still hold it, so a job that starts for the module's other work carries it (`open`).
export function workOf(view, module) {
  const holds = scopeOf(view.round);
  const all = notYetMet(view.requirements[module]);
  const reqs = all.filter((r) => inScope(holds, module, r));
  const waits = all.filter((r) => !inScope(holds, module, r));
  const mine = view.waiting.filter((w) => w.module === module);
  const notices = mine.filter((w) => w.kind === 'notice');
  if (!view.converted(module) && conversionInScope(holds, module)) {
    return { reqs: [], mine: [], notices: [], untried: [], kind: 'conversion', conversion: true, waits, later: { reqs, mine }, any: true };
  }
  const kind = notices.length && notices.length === mine.length && !reqs.length ? 'told' : 'ordinary';
  const held = notices.filter(untried);
  return { reqs, mine, notices, untried: held, kind, waits, any: reqs.length + mine.length - held.length > 0 };
}

/**
 * A waiting notice not yet tried (the owner's decision of 12 Dec 2026, "Decision: as recommnded", option B;
 * process/research/notify-run-cost-12dec.md): `notify <pr>` wrote it for a told module with no open job and ran no test, and
 * told the store of no notice arrived. `notify --sweep` tries it: a pass takes the entry out, a failure marks it `failed`
 * (no longer `untried`) and tells the store, and only then is it the module's work. Until then no command counts its module
 * finished or its round done.
 */
export const untried = (w) => w?.kind === 'notice' && w.untried === true;
/** What is said of a module's notices that wait untried, and what to run. */
export const untriedLine = (n) => `${n} notice(s) wait to be tried: run p4 notify --sweep`;

/** The lines of a job's work, as the job block and next-job write them. */
export const workLines = (w) => (w.conversion ? [CONVERSION] : [...w.reqs, ...w.mine.map(describe)]);

// Everything the round's commands read, in one place. `ctx` is the commands' context. `store` is the state service's answer
// the commands read on that backend (storeAnswer in commands.mjs): { states: the /build-states map, frontier, holders }.
export function readView(ctx, { records, store = null } = {}) {
  const cfg = needConfig(ctx.root);
  const base = cfg.tranche_branch;
  git(['fetch', '-q', 'origin', `refs/heads/${base}`], { cwd: ctx.root });
  const modules = loadModules(ctx.root, cfg, 'FETCH_HEAD');
  const requirements = Object.fromEntries(modules.map((m) => [m.name, readAt(ctx.root, requirementsFile(cfg, m.name), 'FETCH_HEAD')]));
  const allPrs = ctx.gh.allPRs(ctx.slug, base);
  const prs = allPrs.filter((p) => jobOf(p));
  const dropAt = dropMergedAt(allPrs);
  const merged = prs.filter((p) => p.merged_at).map((p) => ({ module: jobOf(p).module, merged_at: p.merged_at }));
  const recs = records || {};
  const round = recs.round?.data || {};
  const notesData = recs['standing-notes']?.data;
  const ends = { mergedJobs: merged.map((m) => ({ ...m, merged_at: m.merged_at.replace(/:\d\dZ$/, 'Z') })), round };
  const comments = {};
  const commentsOf = (n) => (comments[n] ||= ctx.gh.comments(ctx.slug, n));
  const jobBlock = (n) => jobBlockOf(commentsOf(n))?.data || null;
  const kinds = convertedBlocks(ctx, prs, jobBlock);
  const view = {
    cfg, base, modules, requirements, prs, merged, round, records: recs,
    // the store's answer (PR 8), or null: the GitHub backend, a rebuild (import/reconcile), or a service too old to answer
    store: store || null,
    // a module the store declares is converted unless it holds it needs-conversion (the machine refuses an ordinary job before
    // the conversion, and a second conversion); otherwise GitHub's merged conversion pull requests decide (hasConverted)
    converted: (module) => { const st = storeStateOf(view, module); return st ? st.build_state !== 'needs-conversion' : hasConverted(prs, kinds, module, dropAt); },
    waiting: recs['waiting-work']?.data?.work || [],
    notes: liveNotes(notesData, ends),
    jobBlock,
    jobRecord: (n) => {
      const c = commentsOf(n).find((x) => parseBlock(x.body, RECORD_MARK));
      return c ? { ...parseBlock(c.body, RECORD_MARK).data, at: c.updated_at || c.created_at || '' } : null;
    },
    // a pull request's test record (testrecord.mjs), read from the same comments (a merged one's are read once, by the
    // converted check where the machine's merged-kinds file lacks it): state import / reconcile send a module's standing pass
    testRecord: (n) => testRecordOf(commentsOf(n))?.data || null,
  };
  return view;
}

// A module's job pull requests, the newest job first.
const jobsOf = (view, module) => view.prs.filter((p) => jobOf(p).module === module).sort((a, b) => jobOf(b).n - jobOf(a).n);
export const openJob = (view, module) => jobsOf(view, module).find((p) => p.state === 'open') || null;

// A job's blocked record holds until a job of the blocking module merges after it was written
// (build text 5, section 5). Returns null (no block), { holds: true, ... } or { holds: false, ... }.
export function blockOf(view, pr) {
  const rec = view.jobRecord(pr.number);
  if (!rec?.blocked) return null;
  // A job blocked by several modules is ready again once each of them has merged after the block.
  const by = [].concat(rec.blocked.by);
  const at = rec.blocked.at || rec.at; // the block's own time where it carries one, else the record comment's
  const ended = by.every((name) => view.merged.some((m) => m.module === name && Date.parse(m.merged_at) > Date.parse(at)));
  return { by: by.length === 1 ? by[0] : by, why: rec.blocked.why, at, holds: !ended };
}

const entryOf = (view, module) => (view.round.modules || []).find((e) => e.module === module) || null;

// A blocked job whose block has ended is ready again until next-job hands it out once.
function readyAgain(view, module, pr) {
  const b = blockOf(view, pr);
  return !!b && !b.holds && entryOf(view, module)?.restarted !== b.at;
}

// Recorded blocked in the round by ARCH (e.g. after the third failed run, as a design question), where no block of the job's
// own holds: a block of its own that has ended (a provider merged) no longer hides ARCH's. An entry with a `by` is not
// ARCH's: it is the job's own block as an earlier write read it, which ends as that block does.
const archBlocked = (view, module, pr) => {
  const e = entryOf(view, module);
  return e?.state === 'blocked' && (e.by == null || [].concat(e.by).length === 0) && !blockOf(view, pr)?.holds ? e : null;
};

// Whether a module's open job is blocked, and so holds no one: its own blocked record holds, or ARCH recorded it blocked.
export const isBlocked = (view, module, pr) => !!blockOf(view, pr)?.holds || !!archBlocked(view, module, pr);

// 12. Whether a module's work is finished, with the ground.
export function finished(view, module) {
  const jobs = jobsOf(view, module);
  const last = jobs[0];
  if (!last) {
    // A module with no job and no work now (the tranche's scope leaves its requirements for later) has nothing to finish.
    const w0 = workOf(view, module);
    if (w0.any) return { finished: false, why: 'no job yet' };
    if (w0.untried.length) return { finished: false, why: untriedLine(w0.untried.length) };
    return { finished: true, why: `no work in this tranche${w0.waits.length ? ` (${w0.waits.join(', ')} wait for a later tranche)` : ''}` };
  }
  if (last.state === 'open') return { finished: false, why: `its job is open: pull request ${last.number}` };
  let why;
  if (last.merged_at) why = `pull request ${last.number} merged`;
  else {
    const rec = view.jobRecord(last.number);
    if (!rec?.nothing_to_change) return { finished: false, why: `pull request ${last.number} closed unmerged with no nothing-to-change record` };
    // A job that finds nothing in the module needs changing and closes unmerged finishes the
    // module: a notice-only told job, or one handing a walk flaw or job-reported flaw back to
    // ARCH (design part 2 §4). An unmet requirement is not cleared this way: the workOf check
    // below keeps such a module unfinished.
    why = `pull request ${last.number} closed with nothing to change: ${rec.nothing_to_change}`;
  }
  const w = workOf(view, module);
  if (w.any) return { finished: false, why: `${why}, but it has work again: ${workLines(w).join('; ')}` };
  if (w.untried.length) return { finished: false, why: `${why}, but ${untriedLine(w.untried.length)}` };
  return { finished: true, why };
}

// One module's state as GitHub's facts give it: its open job (blocked, ready again after a block, recorded blocked by ARCH, or
// open), else whether its work is finished.
function factsStateOf(view, module) {
  const prev = entryOf(view, module) || {};
  const pr = openJob(view, module);
  const keep = prev.restarted ? { restarted: prev.restarted } : {};
  if (pr) {
    const b = blockOf(view, pr);
    const arch = archBlocked(view, module, pr);
    if (b?.holds) return { module, state: 'blocked', pull_request: pr.number, by: b.by, why: b.why, ...keep };
    if (arch) return { ...arch };
    if (b && readyAgain(view, module, pr)) return { module, state: 'has work', pull_request: pr.number, ready_again: true, ...keep };
    return { module, state: 'open', pull_request: pr.number, ...keep };
  }
  const f = finished(view, module);
  return f.finished ? { module, state: 'finished', why: f.why } : { module, state: 'has work', why: f.why };
}

// The store's answer for a module (build-plan redesign PR 8): its build_state and fields from /build-states, or null where the
// store does not declare it (or no store is read). `storeFrozen`: at/before the current plan's merge-frontier (the store's
// own reading, as its build plan marks `frozen`).
export const storeStateOf = (view, module) => view.store?.states?.[module] || null;
export function storeFrozen(view, module) {
  const f = view.store?.frontier;
  const m = storeStateOf(view, module);
  return !!(f && f.order != null && m && m.order != null && m.order <= f.order);
}

// The store's state over the facts' entry `g` (PR 8): the one build_state decides the module's state; the facts give the pull
// request, a block's `by` and words, a job ready again after its block (the hand-out that restarts its session), and — for a
// module with no open job — whether it has work (its content) and the round record's `finished` verdict, the store's DONE
// evidence (a GitHub input: the requirements met). The store's state wins where the two differ:
//  - blocked-provider / held-flaw: blocked (held-flaw by ARCH, a design question; no `by`, so carried into the next round);
//  - in-progress / ready-to-merge: open, even where the job's own block record still holds (the store saw it end); where
//    GitHub shows no open pull request, still open (fail-safe: the store's open job holds the module until its close reaches
//    the store — reconcile repairs a lost one);
//  - merged-frozen, or a module at/before the merge-frontier, with work: `frozen` — no job this round (the machine refuses one
//    on a frozen module), carried into the next round; settled with work: `settled` — the store was never told of the work
//    (each act that gives work tells it as it happens: requirementSignals, waitingSignals, notify; so only a fact that reached
//    GitHub outside the tool, such as a merge not made by `p4 merge`), no job (the machine refuses one on a settled module) and
//    the hold named (one it holds reentry_pending was told, and re-enters at the boundary); at a round boundary (round open)
//    nothing is marked frozen: the frontier resets there; superseded: finished (its successors carry it).
// A module the store does not declare is the facts' (the machine does not track it until its first push declares it, which
// adopts the open job, reducer v12); so is an open job the store does not track (opened before PR 8, or by hand).
const STORE_OPEN = new Set(['in-progress', 'ready-to-merge']);
function followStore(view, g) {
  const st = storeStateOf(view, g.module);
  if (!st) return g;
  const bs = st.build_state;
  const module = g.module;
  const keep = g.restarted ? { restarted: g.restarted } : {};
  const pr = g.pull_request ?? null;
  const notOpen = pr == null ? { why: `the store holds its job open (${bs}) though GitHub shows none open; reconcile repairs the store` } : {};
  if (bs === 'blocked-provider') {
    if (g.state === 'blocked' && g.by) return g;
    const b = pr != null ? blockOf(view, view.prs.find((p) => p.number === pr)) : null;
    // With no block on GitHub's record the entry only repeats what the store said when it was read, and says so (`from`):
    // the store unblocks a job between that read and this record's write, and an entry `blocked` with no `by` is otherwise
    // ARCH's own block, holding the job as a design question (civicsmith machinery-producers, 12 Dec: 14 s apart).
    return { module, state: 'blocked', pull_request: pr, ...(b ? { by: b.by, why: b.why } : { why: 'the store holds its job blocked on a provider', from: 'store' }), ...keep };
  }
  if (bs === 'held-flaw') {
    if (g.state === 'blocked' && !g.by) return g;
    return { module, state: 'blocked', pull_request: pr, why: 'held-flaw: a design question is with ARCH; no job runs on it until ARCH restarts or ends the work', ...keep };
  }
  if (STORE_OPEN.has(bs)) {
    if (g.state === 'open' || g.ready_again) return g;
    return { module, state: 'open', pull_request: pr, ...notOpen, ...keep };
  }
  if (g.state !== 'has work' || g.ready_again || !workOf(view, module).any) return g;
  if (bs === 'superseded') return { module, state: 'finished', why: 'superseded in the store: its successors carry its work' };
  // frozen this round — not at a round boundary (round open), where the frontier resets and merged-frozen resolves
  const frozen = !view.store.boundary && (bs === 'merged-frozen' || storeFrozen(view, module));
  // settled, and not yet told (one the store holds reentry_pending — told, at/before the frontier — re-enters at the boundary)
  const untold = bs === 'settled' && !st.reentry_pending;
  if (!frozen && !untold) return g;
  const f = view.store.frontier;
  const at = bs === 'merged-frozen' ? 'merged this round' : `at/before the merge-frontier (${f?.module}, pull request ${f?.pr})`;
  const why = frozen ? `frozen in the store, ${at}: its work waits for the next round` : 'the store holds it settled: it was not told of this work';
  return { ...g, ...(frozen ? { frozen: true } : {}), ...(untold ? { settled: true } : {}), why: `${g.why}; ${why}` };
}

// The state of each module of the round: the round's entries, every module with work now, and every module with an open job,
// each from the facts and, where a store is read, the store's build_state over them (followStore).
export function moduleStates(view) {
  const names = new Set((view.round.modules || []).map((e) => e.module));
  // (a module whose only waiting work is a notice not yet tried is among them, so round-done names it)
  for (const m of view.modules) { const w = workOf(view, m.name); if (w.any || w.untried.length || openJob(view, m.name)) names.add(m.name); }
  const order = new Map(view.modules.map((m) => [m.name, m.order]));
  return [...names].sort((a, b) => (order.get(a) ?? 1e9) - (order.get(b) ?? 1e9))
    .map((module) => (view.store ? followStore(view, factsStateOf(view, module)) : factsStateOf(view, module)));
}

// 12. on the store's path: whether a module's work is finished, its state followed from the store; where the store changes
// nothing, the facts' verdict and ground, word for word (finished).
export function finishedIn(view, module) {
  const f = finished(view, module);
  if (!view.store) return f;
  const g = factsStateOf(view, module);
  const e = followStore(view, g);
  if (e === g) return f;
  if (e.state === 'finished') return { finished: true, why: e.why };
  if (e.state === 'open') return { finished: false, why: `its job is open${e.pull_request != null ? `: pull request ${e.pull_request}` : ''}${e.why ? ` (${e.why})` : ''}` };
  if (e.state === 'blocked') return { finished: false, why: `its job is blocked${e.by ? ` by ${[].concat(e.by).join(' and ')}` : ''}: ${e.why}` };
  return { finished: false, why: e.why };
}

// The facts that give a module work, told to the store as they happen (the build-plan redesign, decision 3, item 5: every fact
// that changes the build state flows in through the tool as it happens, not re-derived-and-compared). They replace the
// change-signals next-job and round open once derived from the facts and compared with the store (PR 8's storeSignals). The
// machine takes each as a change-signal: a settled module re-enters (needs-work; or, at/before the merge-frontier,
// reentry_pending for the next round), a merged-frozen one carries reentry_pending, a module whose job is open records it.
// Each key names the act and the content, so a re-run of the command collapses. `hash` gives a hex digest of a text.
const SIGNAL_CAP = 20;
const UNMET = /^- \*\*(R\d+)\*\* \[not yet met\].*$/gm;
const unmetLines = (text) => [...(text || '').matchAll(UNMET)].map((m) => [m[1], m[0].trim()]);

/**
 * A requirement not yet met is work where the tranche's scope holds it (workOf), so two acts make one work: a merge into the
 * tranche branch that writes it into the module's requirements file (new, reworded, or put back to not yet met: build text 2,
 * section 4), and a round record whose scope takes it in. For each module whose requirements not yet met within the scope
 * gain a line, one requirement.changed naming them. A line marked met, or deleted, sends nothing: the work shrinks, and the
 * machine takes any requirement.changed as a re-entry (a job's own marking would re-enter its module).
 * `before`/`after`: module -> its requirements text before and after the act; `holdsBefore`/`holdsAfter`: the scope before and
 * after (scopeOf; null: every requirement); `act`: the act's name in the key (the merge commit, or the scope written).
 */
export function requirementSignals(modules, { before, after, holdsBefore = null, holdsAfter = holdsBefore, act, hash }) {
  const out = [];
  for (const module of modules) {
    const had = new Set(unmetLines(before[module]).filter(([r]) => inScope(holdsBefore, module, r)).map(([, l]) => l));
    const fresh = unmetLines(after[module]).filter(([r, l]) => inScope(holdsAfter, module, r) && !had.has(l)).map(([r]) => r);
    if (!fresh.length) continue;
    const body = { module, req: fresh[0], work: fresh.slice(0, SIGNAL_CAP) };
    out.push({ module, lines: fresh, event: { key: `requirement.changed:${module}:${act}:${hash(JSON.stringify(body)).slice(0, 16)}`, kind: 'requirement.changed', body } });
  }
  return out;
}

// One waiting-work entry as a text that does not depend on its fields' order, so an entry written back unchanged is the same.
const entryText = (x) => JSON.stringify(x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x);

/**
 * The waiting work ARCH places by `state write waiting-work` — a walk flaw (build text 3, section 6), a flaw a job handed back
 * (design part 2, section 3), a change of meaning ARCH names (design part 2, section 7) — told as it is placed: for each entry
 * the record gains (`had` the record's work before, `now` after), walk.flaw for a flaw (the store's one flaw fact) and
 * requirement.changed for a change of meaning, as storeSignals sorted them. A notice is notify's, which tells the store as it
 * writes it (jobevents.mjs sendNotices), so none is sent here. Keyed by the module, the round (`round`, the round record's
 * data) and the entry, so a re-run, or the entry written back unchanged, collapses.
 */
export function waitingSignals(had, now, round, hash) {
  const seen = new Set((Array.isArray(had) ? had : []).map(entryText));
  const r = round || {};
  const out = [];
  for (const x of Array.isArray(now) ? now : []) {
    if (!x || typeof x.module !== 'string' || x.kind === 'notice' || seen.has(entryText(x))) continue;
    seen.add(entryText(x));
    const at = `${r.tranche ?? '-'}:${r.round ?? '-'}:${hash(entryText(x)).slice(0, 16)}`;
    const event = x.kind === 'meaning'
      ? { key: `requirement.changed:${x.module}:meaning:${at}`, kind: 'requirement.changed', body: { module: x.module, req: x.item ?? null, work: [describe(x)] } }
      : { key: `walk.flaw:${x.module}:${at}`, kind: 'walk.flaw', body: { module: x.module, flaw: x.flaw ?? null, link: x.link ?? null, work: [describe(x)] } };
    out.push({ module: x.module, lines: [describe(x)], event });
  }
  return out;
}

// The combined-cap headroom multiple (the owner's "Decision: update the job slot algorithm as discussed", 6 Dec 2026; the
// record of the owner's decisions is the home of the value): the finished-but-unmerged pile may carry the open-job total up to
// ceil(SLOT_CAP_MULT * number). Tunable here.
const SLOT_CAP_MULT = 1.5;

// Slots (design part 2 §5; the owner's 6 Dec 2026 decision). Two caps: `active` = running jobs (in-progress, not blocked nor
// handed out again) + live walks, capped at the slot number `share`; `combined` = active + finished jobs (ready-to-merge,
// waiting to merge), capped at `cap` = ceil(SLOT_CAP_MULT * share). A finished job frees its running slot but still counts
// against the combined cap, so the finished-but-unmerged pile stays bounded. On the store path (PR 8) the holders carry
// build_state, so running and finished are split (less a job ready again after its block); the GitHub path carries no
// build_state, so every open job counts as running (finished 0) and the combined cap never binds — the legacy single cap.
// Walks are the round record's on both paths (the store counts jobs only).
export function slots(view, states) {
  const note = view.notes.filter((n) => n.kind === 'slot-number').sort((a, b) => String(b.written).localeCompare(String(a.written)))[0];
  const share = note ? Number(note.number) : Number(view.cfg.slots?.share ?? view.cfg.slots?.default ?? 8);
  const again = new Set(states.filter((s) => s.ready_again).map((s) => s.module));
  let running, finished;
  if (Array.isArray(view.store?.holders)) {
    const live = view.store.holders.filter((h) => !again.has(h.module));
    finished = live.filter((h) => h.build_state === 'ready-to-merge').length;
    running = live.length - finished;
  } else {
    running = states.filter((s) => s.state === 'open').length;
    finished = 0; // the GitHub backend carries no build_state to tell a finished job from a running one
  }
  const walkers = (view.round.walks || []).flatMap((w) => w.sessions || []).filter((s) => s.live).length;
  const active = running + walkers;
  const cap = Math.ceil(share * SLOT_CAP_MULT);
  return { share, cap, active, finished, combined: active + finished, inUse: active, from: note ? `the owner's slot number (${note.words || note.number})` : 'process.json' };
}

// The providers a currently-blocked, in-scope conversion waits on: for each open conversion job whose block still holds, the
// modules named in its `blocked.by` (for a first-n charter, only where the blocked conversion's own module is in the first n;
// a provider is earlier in the order than its user, so it is itself in the first n). Under a conversions-only or first-n
// charter these providers may be worked even when their own work is not a conversion, so a conversion blocked on a provider's
// correction is not deadlocked by the charter (design part 2 §3; the owner's "Decision: A", 3 December 2026). It loosens only
// and is auto-closing: a provider drops out the moment no blocked conversion names it (its block ends when the correction
// merges, or its conversion job closes). An ordinary charter — and the GitHub backend, which passes none — needs none.
export function providersBlockingConversion(view, charter0) {
  const out = new Set();
  const charter = gatingCharter(charter0);
  if (!charter || charter.kind === 'ordinary' || gatingUnknown(charter)) return out;
  const scope = charter.kind === 'first-n'
    ? new Set(view.modules.filter((m) => m.order != null).sort((a, b) => a.order - b.order).slice(0, charter.n || 0).map((m) => m.name))
    : null;
  for (const m of view.modules) {
    if (scope && !scope.has(m.name)) continue;
    const pr = openJob(view, m.name);
    if (!pr || view.jobBlock(pr.number)?.kind !== 'conversion') continue; // only a conversion blocked on a provider counts
    const b = blockOf(view, pr);
    // where the store declares the module, its build_state says whether the block still holds (PR 8); the record names `by`
    const st = storeStateOf(view, m.name);
    if (b && (st ? st.build_state === 'blocked-provider' : b.holds)) for (const by of [].concat(b.by)) out.add(by);
  }
  return out;
}

// A charter (the state-service backend's current purpose) gates which of a module's work may be handed out now, on top of the
// round-record scope. A first-n charter restricts to the first n modules by order; a conversions-only or first-n charter allows
// only conversion work (and a told module's notice work where the charter's `notices` is 'work'). An ordinary charter — and the
// GitHub backend, which passes none — gate nothing, so the proven selector drives every kind of work and refactor and default
// rounds work on both backends. The round-record scope (scopeOf) stays the one scope axis; the charter is the orthogonal
// kind/first-n filter the build plan sets (design part 2, section 3; R10.1/R10.2). A job handed out again after a block is
// existing work, not a new start, so the charter does not re-gate it. One narrowing of the kind-filter: a provider a currently-
// blocked in-scope conversion waits on (`unblockers`, from providersBlockingConversion) is allowed its work whatever its kind,
// so the conversion purpose is not deadlocked by a provider correction it needs (the owner's "Decision: A", 3 December 2026).
//
// Known none and unknown are two answers (X1 of the 9 Dec review). On the state-service backend the charter is store-only — set
// by ARCH's plan set / charter set and not carried by an import — so the store may hold none. Where the store answers that it
// records none (the `next` view's `fed: false`; an older service sent kind null with it, or `{ kind: 'ordinary', words: null }`),
// the default purpose stands: ordinary work, every kind handed out (design part 2 §3: "With no purposes the default stands from
// the start, so nothing changes"). Only where the store cannot say — its answer carries no charter at all — is the gating
// UNKNOWN, and nothing is handed out (decision 6: a fact that cannot be read holds; an unreachable store is caught before here).
// The GitHub backend, with no store, passes no charter, and gates nothing.
const DEFAULT_CHARTER = { kind: 'ordinary', n: null, words: null, notices: 'hold', fed: false };
export function gatingCharter(charter) {
  if (!charter) return charter; // the GitHub backend (no store): no charter is expected
  return charter.fed === false ? DEFAULT_CHARTER : charter;
}
export function gatingUnknown(charter) {
  const c = gatingCharter(charter);
  return !!c && c.kind == null;
}

export function charterAllows(charter0, view, module, w, unblockers = null) {
  const charter = gatingCharter(charter0);
  if (gatingUnknown(charter)) return false; // the store could not say what gates: hold, never "allow all"
  if (!charter || charter.kind === 'ordinary') return true;
  const kindOk = w.kind === 'conversion' || (w.kind === 'told' && charter.notices === 'work');
  const unblocks = !!unblockers && unblockers.has(module);
  if (charter.kind === 'conversions-only') return kindOk || unblocks;
  if (charter.kind === 'first-n') {
    const firstN = view.modules.filter((m) => m.order != null).sort((a, b) => a.order - b.order).slice(0, charter.n || 0).map((m) => m.name);
    return (firstN.includes(module) && kindOk) || unblocks;
  }
  return true;
}

// 9. The modules with work now; on the store's path, not one it holds frozen or settled (followStore).
const readyWork = (view, states) => states.filter((s) => s.state === 'has work' && !s.frozen && !s.settled && (s.ready_again || workOf(view, s.module).any));
// 9. Ranked: any module the owner put first, then the earliest in order.
function rankReady(view, ready) {
  const order = new Map(view.modules.map((m) => [m.name, m.order]));
  const first = view.notes.filter((n) => n.kind === 'module-first').map((n) => n.module);
  const rank = (s) => (first.includes(s.module) ? first.indexOf(s.module) - 1e6 : order.get(s.module) ?? 1e9);
  return [...ready].sort((a, b) => rank(a) - rank(b));
}

// 9. The next job, with the slots (design part 2, section 5; build text 1b, command 9). `charter` is the state-service backend's
// current purpose, which gates which work is handed out (the GitHub backend passes none and so gates nothing). New work starts,
// the ranked first, only while running+walks are below the slot number AND the open-job total (running+walks+finished) is below
// the combined cap (ceil(1.5*number)); a finished, waiting-to-merge job frees its running slot. Above either, only a told start: a module with a notice
// waiting for it and no open job, earlier in the order than the latest running (open, not blocked) job's module, starts at
// once; a later one waits its turn. Returns { pick, above, why, later }: `pick` null with `why` 'none ready', 'no free slot' or
// 'none the charter ... allows'; `above` the ground of a told start above the slot number; `later` the told modules that wait.
export function chooseNext(view, states, s, charter) {
  const all = readyWork(view, states);
  const unblockers = charter ? providersBlockingConversion(view, charter) : null;
  const ready = rankReady(view, charter ? all.filter((x) => x.ready_again || charterAllows(charter, view, x.module, workOf(view, x.module), unblockers)) : all);
  if (!ready.length) {
    const why = !all.length ? 'none ready'
      : gatingUnknown(charter) ? 'gating-unknown: the store\'s answer carried no charter, so what the current purpose allows cannot be said; nothing is handed out until it can (fail-safe)'
        : `none the charter (${charter.kind}) allows`;
    return { pick: null, why, later: [] };
  }
  if (s.active < s.share && s.combined < s.cap) return { pick: ready[0], later: [] };
  const order = new Map(view.modules.map((m) => [m.name, m.order]));
  const latest = states.filter((x) => x.state === 'open').sort((a, b) => (order.get(b.module) ?? 0) - (order.get(a.module) ?? 0))[0];
  const notice = (m) => view.waiting.find((w) => w.module === m && w.kind === 'notice' && !untried(w));
  const told = ready.filter((x) => !x.ready_again && !x.pull_request && notice(x.module));
  const earlier = latest ? told.filter((x) => (order.get(x.module) ?? 1e9) < (order.get(latest.module) ?? 0)) : [];
  const later = told.filter((x) => !earlier.includes(x)).map((x) => x.module);
  if (!earlier.length) return { pick: null, why: 'no free slot', later, latest };
  const pick = earlier[0];
  const w = notice(pick.module);
  return {
    pick, later, latest,
    above: `${pick.module} starts above the slot limit (${s.active} running of ${s.share}, ${s.combined} open of a cap of ${s.cap}): a notice from ${w.from} (pull request ${w.merged}) waits for it, and it comes before ${latest.module} (pull request ${latest.pull_request}), the latest running job`,
  };
}

export function nextJobName(view, module) {
  const ns = jobsOf(view, module).map((p) => jobOf(p).n);
  return jobBranch(module, Math.max(ns.length, ...ns, 0) + 1);
}

// 13. Whether the round's jobs are done (design part 2, section 4). `charter` is the state-service backend's current purpose, as
// next-job reads it (the GitHub backend passes none). Work next-job's charter does not hand out this round — a converted module's
// notice, flaw or unmet requirement under a conversions-only or first-n charter — is carried into the next round, whose focus
// takes it on, never stalled on (a notice that waits untried, round.mjs untried, is the one exception: not done, whatever the
// charter; tranche-opens decision, point 4: work a purpose surfaces but does not take on is "carried to a
// later round whose focus takes it on, never chased and never stalled on"; design part 2 §3), as frozen work is. Only where the
// charter is known and refuses that module's work as next-job would (charterAllows, with the same unblockers); a job ready again
// after a block is not re-gated (as next-job), and an unknown charter carries nothing (fail-safe: the round stays not done).
export function roundDone(view, states, charter = null) {
  const unblockers = charter && !gatingUnknown(charter) ? providersBlockingConversion(view, charter) : null;
  const notCharters = (s) => {
    if (!unblockers || s.state !== 'has work' || s.ready_again || s.frozen || s.settled) return null;
    const w = workOf(view, s.module);
    return w.any && !charterAllows(charter, view, s.module, w, unblockers) ? w : null;
  };
  const carried = new Map(states.map((s) => [s.module, notCharters(s)]).filter(([, w]) => w));
  // A blocker clears the block this round only where it is open or has work the round can still hand out: work the store holds
  // frozen (or settled), or work the charter does not hand out this round, is carried into the next round, so a block on it is
  // carried too (else the round never reports done).
  const clearable = (by) => [].concat(by || []).some((one) => states.some((s) => s.module === one
    && (s.state === 'open' || (s.state === 'has work' && !s.frozen && !s.settled && !carried.has(one)))));
  const lines = states.map((s) => {
    // a notice that waits untried is carried nowhere: the round is not done until the sweep has tried it, whatever else the
    // module's work is (frozen, superseded, or not the charter's); a module with an open job is not done already
    const held = s.state === 'finished' || (s.state === 'has work' && !s.ready_again) ? (view.waiting || []).filter((w) => w.module === s.module && untried(w)).length : 0;
    if (held) return { done: false, line: `${s.module}: ${untriedLine(held)}${s.why && !s.why.includes('wait to be tried') ? ` (${s.why})` : ''}` };
    if (s.state === 'finished') return { done: true, line: `${s.module}: finished (${s.why})` };
    if (s.state === 'blocked') {
      const by = s.by ? ` by ${[].concat(s.by).join(' and ')}` : '';
      return clearable(s.by)
        ? { done: false, line: `${s.module}: blocked${by}, which an open job of the round can clear: ${s.why}` }
        : { done: true, line: `${s.module}: blocked${by}, carried into the next round: ${s.why}` };
    }
    if (s.state === 'open') return { done: false, line: `${s.module}: open, ${s.pull_request != null ? `pull request ${s.pull_request}` : s.why}` };
    // the store's path: work the store holds frozen this round is carried into the next, as a block no open job can clear is
    if (s.frozen) return { done: true, line: `${s.module}: has work, carried into the next round (${s.why})` };
    const w = carried.get(s.module);
    if (w) return { done: true, line: `${s.module}: has work; its work (${workLines(w).join('; ')}) is not the charter's (${gatingCharter(charter).kind}); carried into the next round` };
    return { done: false, line: `${s.module}: has work${s.ready_again ? ', its block ended; ready again' : ''}${s.why ? ` (${s.why})` : ''}` };
  });
  return { done: lines.every((l) => l.done), lines: lines.map((l) => l.line) };
}
