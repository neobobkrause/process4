// `merge <pr>` on the product's store (the design of 14 December 2026, process/research/to-the-rule-14dec/design-iteration-3.md,
// section 3 "Merge"; requirements 17-20, 22-24, 26, 32, 33, 35 of process/build-management-design.md), and the recording of
// the shared branch's merges that `merge`, a tranche's opening, its merge into main and a drop share.
//
// Not yet merged: the merges of the shared branch the store has not recorded are recorded first, so that the refusals read
// a store that is up to date; then the store's refusals (GET /merge-check: the stop for a job's pull request, a drop's, a tranche's opening and its pull request into main, and another whose changes touch a module's files, not for another; for a job's, a
// notice row waiting for its module, or a job open on a module it directly uses), the document's own and no other; then
// GitHub is asked to merge that head. Merged (now, or found merged, by anyone): every commit of the shared branch's
// first-parent history after the commit the store's rows describe is recorded, oldest first, this one last, each read
// between its own two commits (mergeread.mjs readMerge) and sent as ONE POST /merge. The store's 409 names the commit its
// rows describe: the listing starts again from there. "Already recorded" is success.
//
// "In the order they happened": the shared branch's first-parent history between the commit the rows describe and the merge
// (`git rev-list --first-parent --reverse <rows>..<merge>`). A merge made outside the tool, and a merge whose recording failed,
// are on that history like any other, so the next `merge` records them in their place, before its own.
import { loadConfig, loadModules, needConfig, ownerOf, requirementsFile } from '../config.mjs';
import { storeFor } from '../store.mjs';
import { modulesChanged, readMerge } from '../mergeread.mjs';
import { DROP } from '../scope.mjs';
import { Fail, fail, git } from '../util.mjs';
import { filledAt, has, heldRows, holds, inScope, moduleOfBranch, rowChanges, scopeHolds, tipOf } from './jobcommon.mjs';

// ---- one merge's request ----

/** The pull request a merge commit names in its subject (GitHub's "Merge pull request #<n> from ..."), or null. */
function prOfCommit(ctx, sha) {
  const subject = git(['log', '-1', '--format=%s', sha], { cwd: ctx.root });
  const m = subject.match(/^Merge pull request #(\d+)\b/);
  return m ? Number(m[1]) : null;
}

/**
 * What the store is to know of the pull request behind a merge commit of the shared branch: { pr, kind, declared, job }.
 * An open job's (the store holds its row): its kind is the store's; its declared meanings and "same" items, from its row,
 * go to the reading. Otherwise by its branch: drop/<tranche> a drop,
 * main into the tranche branch a tranche's opening, anything else `other`.
 */
function whatMerged(ctx, st, sha, { pr = prOfCommit(ctx, sha) } = {}) {
  if (pr == null) return { pr: null, kind: 'other', declared: null, job: null };
  const job = jobOf(st, pr);
  if (job) {
    const named = Object.entries(job.declared?.meanings ?? {}).map(([item, line]) => ({ item, line: String(line), found: 'declared' }));
    const same = (job.declared?.same ?? []).map((item) => ({ item, why: 'declared the same by the job' }));
    return { pr, kind: job.kind, job, declared: { module: job.module, named, same, conversion: job.kind === 'conversion' } };
  }
  const p = ctx.gh.getPR(ctx.slug, pr);
  return { pr, kind: kindOfHead(p?.head?.ref ?? ''), declared: null, job: null };
}

/** The kind of a pull request into the shared branch that is not a job's, by its branch: drop/<tranche> a drop, main a tranche's opening, else `other`. */
const kindOfHead = (head) => (DROP.test(head) ? 'drop' : head === 'main' ? 'opening' : 'other');

/**
 * The body of the one POST /merge for the merge commit `after`, read between `before` (the commit the store's rows
 * describe) and `after` in this checkout (design section 3, "Merge"): the changed parts, the changed modules' rows as
 * changes against the store's, the module list where it changed, the unmet in-scope requirements of each module whose
 * requirements file changed.
 */
function mergeBody(ctx, st, { before, after, pr = null, kind, declared = null, round = null }) {
  const r = readMerge({ repoDir: ctx.root, before, after, declared });
  const rows = Object.entries(r.rows).map(([module, x]) => { const { uses, interface: iface } = rowChanges(st, module, '', x); return { module, uses, interface: iface }; });
  let modules = { put: [], gone: [] };
  if (r.moduleList) {
    const had = new Map((st.get('/modules').modules ?? []).map((m) => [m.name, !!m.converted]));
    const order = r.moduleList.order;
    modules = { put: order.map((name, place) => ({ name, place, converted: had.get(name) ?? false })), gone: [...had.keys()].filter((m) => !order.includes(m)) };
  }
  const scope = scopeHolds(round?.scope, round?.tranche);
  const requirements = Object.entries(r.requirements).map(([module, numbers]) => ({ module, numbers: numbers.filter((n) => inScope(scope, module, n)) }));
  return { commit: after, compared: before, ...(pr != null ? { pr } : {}), ...(kind ? { kind } : {}), changed: r.changed, rows, modules, requirements };
}

// ---- what the store answers, printed for ARCH ----

function sayAnswer(ctx, st, sha, what, a) {
  if (a.already) { ctx.log(`${sha.slice(0, 10)} is recorded already`); return; }
  ctx.log(`recorded ${sha.slice(0, 10)}${what.pr != null ? ` (pull request ${what.pr})` : ''}, ${a.kind}: merge ${a.count}`);
  for (const t of a.told ?? []) {
    // a read of the store that does not complete fails the command (requirement 32)
    const ready = !!st.get('/job', { pr: t.pr }).ready;
    ctx.log(ready
      ? `told: pull request ${t.pr} (${t.module}) is ready: message it to run p4 test now`
      : `told: pull request ${t.pr} (${t.module}) is working: message it; it takes the notice in at its p4 test`);
  }
  for (const t of a.requirements_changed ?? []) ctx.log(`requirements changed: pull request ${t.pr} (${t.module}): message it`);
  for (const t of a.closed ?? []) ctx.log(`closed with the drop: pull request ${t.pr} (${t.module}); its pull request is still open on GitHub: close it with p4 close ${t.pr}`);
  for (const t of a.unblocked ?? []) ctx.log(`unblocked: pull request ${t.pr} (${t.module}): each module it waited for has merged; message it to go on`);
}

/**
 * The tranche's report (requirements 22, 46), from the store's rows while they are there (GET /happened): the tranche's
 * merges (each with its kind, module, count and round) and its flaws (each with its state and the merge that fixed it).
 */
function printHappened(ctx, st, { title = 'the tranche' } = {}) {
  const h = st.get('/happened');
  const merges = h.merges ?? [];
  ctx.log(`${title}: ${merges.length} merge(s)`);
  for (const g of merges) ctx.log(`  merge ${g.count}, round ${g.round ?? '-'}: ${g.kind}${g.module ? ` ${g.module}` : ''}${g.pr ? ` (pull request ${g.pr})` : ''} ${String(g.commit).slice(0, 10)}`);
  const flaws = h.flaws ?? [];
  const by = (s) => flaws.filter((f) => f.state === s);
  ctx.log(`flaws: ${by('open').length} open, ${by('fixed').length} fixed, ${by('aside').length} set aside`);
  for (const f of flaws) ctx.log(`  flaw ${f.id} of ${f.module}, ${f.state}${f.fixed_by ? ` by ${String(f.fixed_by).slice(0, 10)}` : ''}${f.handed ? `, handed back ${f.handed}` : ''}: ${f.words}`);
  return h;
}

// ---- recording the shared branch's merges, in the order they happened ----

/**
 * Records, oldest first, every commit of `branch`'s first-parent history after the commit the store's rows describe, up to
 * `until` (default the branch's tip). On a 409 the store names the commit its rows describe: the listing starts again from
 * it. `kinds`: sha -> what to send for it, where the caller knows (the pull request it is merging). Answers the commit the
 * rows describe at the end. Where the branch does not hold that commit (the tranche has not yet taken main in after its
 * merge into main), nothing of the branch can be read against it, and it says so (`ifHeld` makes that a silent no-op).
 */
export function recordMerges(ctx, st, { branch, until = null, kinds = new Map(), ifHeld = false }) {
  const tip = tipOf(ctx, branch);
  const end = until ?? tip;
  if (!has(ctx, end)) fail(`${end} is not on ${branch}`);
  const settings = st.get('/settings');
  let at = filledAt(st, settings);
  const round = settings.round ?? null;
  for (;;) {
    if (!has(ctx, at)) { tipOf(ctx, 'main'); }
    if (!has(ctx, at)) fail(`the store's rows describe ${at}, which this checkout cannot fetch from ${branch} or main`);
    if (at === end || holds(ctx, end, at)) return at;
    if (!holds(ctx, at, end)) {
      if (ifHeld) return at;
      fail(`${branch} does not hold ${at.slice(0, 10)}, the commit the store's rows describe: the tranche takes main in first (round open --tranche <name>, then merge its pull request)`);
    }
    const list = git(['rev-list', '--first-parent', '--reverse', `${at}..${end}`], { cwd: ctx.root }).split('\n').filter(Boolean);
    let restart = null;
    for (const sha of list) {
      const what = kinds.get(sha) ?? whatMerged(ctx, st, sha);
      if (what.kind === 'drop') printHappened(ctx, st, { title: 'the tranche, before its drop is recorded' });
      const body = mergeBody(ctx, st, { before: at, after: sha, pr: what.pr, kind: what.job ? null : what.kind, declared: what.declared, round });
      let a;
      try { a = st.post('/merge', body); } catch (e) {
        if (e instanceof Fail && e.status === 409 && typeof e.body?.commit === 'string') { restart = e.body.commit; break; }
        throw e;
      }
      sayAnswer(ctx, st, sha, what, a);
      at = sha;
    }
    if (restart == null) return at;
    ctx.log(`the store's rows describe ${restart.slice(0, 10)}: recording from there`);
    at = restart;
  }
}

/**
 * Records, oldest first, each merge of the shared code the store has not recorded (recordMerges on the tranche branch): what
 * advancing the purpose or setting a new list does first (design section 3, "A full round"), so each merge is recorded under
 * the purpose it was made in.
 */
export function recordUnrecorded(ctx) {
  return recordMerges(ctx, storeFor(ctx), { branch: needConfig(ctx.root).tranche_branch });
}

/**
 * The tranche's merge into main (design section 3, "Tranche end, merged"), recorded alone after the report: compared with
 * the commit the rows describe, which is the tranche's tip; whatever main held that the tranche had not taken in is read
 * through it. Its step deletes the merge rows and the flaws fixed or set aside.
 */
export function recordTrancheMerge(ctx, st, cfg, pr, mergeSha) {
  recordMerges(ctx, st, { branch: cfg.tranche_branch, until: pr.head.sha });
  tipOf(ctx, 'main');
  const settings = st.get('/settings');
  const at = settings.commit;
  if (at === mergeSha) { ctx.log(`${mergeSha.slice(0, 10)} is recorded already`); return; }
  printHappened(ctx, st, { title: `the tranche's report (${settings.round?.tranche ?? 'the tranche'})` });
  const body = mergeBody(ctx, st, { before: at, after: mergeSha, pr: pr.number, kind: 'tranche', round: settings.round ?? null });
  sayAnswer(ctx, st, mergeSha, { pr: pr.number }, st.post('/merge', body));
}

// ---- merge <pr> ----

const MERGE_RUN_WAIT = 600000;
const MERGE_RUN_POLL = 30000;
/** GitHub's answer that the required check's run is in progress (one that is expected, not yet started, is not waited on). */
const RUNNING = /status check .* is in progress/i;

/**
 * The store's refusals of a merge (GET /merge-check): the document's own, said plainly. Null where it may merge. The stop
 * holds everything of the build (his answer to point 7 of 15 December 2026, "7. as recommended": PROCESS's recommendation): a
 * job's merge, and `kind` `tranche` (its pull request into main), `drop` or `opening` (named as the recording names them:
 * kindOfHead); and `code`, another pull request whose changes touch a module's files (his answer "22. as recommended" of 15
 * December 2026: under the stop, also hold any pull request that changes a module's files), the module list, or a module's
 * requirements file (his answer "B: as recommended" of 15 December 2026: PROCESS's recommendation, that only a version move or
 * a record of his words lands); not another pull request. `touched()` answers what it touches (modulesTouched); it is read
 * only for a pull request that is none of the others, and only while the stop stands.
 */
function refusal(st, n, kind = null, touched = () => ({ modules: [], list: false, requirements: [] })) {
  let c = st.get('/merge-check', { pr: n, ...(kind ? { kind } : {}) });
  const t = !c.job && !kind && st.get('/settings').stop?.stopped ? touched() : null;
  const what = t ? [
    t.modules.length ? `changes module ${t.modules.join(', ')}` : null,
    t.list ? 'changes the module list' : null,
    t.requirements.length ? `changes requirements of ${t.requirements.join(', ')}` : null,
  ].filter(Boolean) : [];
  if (what.length) c = st.get('/merge-check', { pr: n, kind: 'code' });
  if (c.stop && !c.job && what.length) return { fail: `the owner's stop stands, and it holds this pull request because it ${what.join('; it ')}: nothing of the build, and no change to a module's files, the module list or a requirements file, is merged while it does (requirement 26)` };
  if (c.stop) return { fail: `the owner's stop stands: nothing of the build (a job's pull request, a drop, a tranche's opening or its end) is merged while it does (requirement 26)` };
  if (!c.job) return null;
  if (c.notices?.length) {
    return { fail: `${c.notices.length} notice(s) wait for ${c.module}: its job runs p4 test, or records that nothing need change, first (requirement 19): ${c.notices.map((x) => (x.provider ? `${x.provider} ${x.item} ${x.part}`.trim() : 'the whole module')).join('; ')}` };
  }
  if (c.providers?.length) return { waits: c.providers.map((p) => `waits for ${p.module} (pull request ${p.pr})`), module: c.module };
  return null;
}

/**
 * What of the build a pull request's changes touch, read from the files that differ between the point its head left its base
 * (their merge base) and its head, against the module list as it stands at that point and at the head (config.mjs
 * loadModules, ownerOf and requirementsFile, as test's scope and the recording read them), so that the files of a module the
 * pull request adds count: { modules (those whose files it changes), list (whether it changes the module list: its order file
 * or a module's entry), requirements (the modules whose requirements file it changes) }. Nothing where neither has a process
 * config.
 */
function modulesTouched(ctx, pr) {
  const base = tipOf(ctx, pr.base.ref);
  if (!has(ctx, pr.head.sha)) tipOf(ctx, pr.head.ref);
  const from = git(['merge-base', base, pr.head.sha], { cwd: ctx.root });
  const sides = [from, pr.head.sha].map((at) => { const cfg = loadConfig(ctx.root, at); return cfg ? { cfg, modules: loadModules(ctx.root, cfg, at) } : null; }).filter(Boolean);
  const changed = new Set(git(['diff', '--name-only', '-z', from, pr.head.sha], { cwd: ctx.root }).split('\0').filter(Boolean));
  const modules = new Set();
  const requirements = new Set();
  let list = false;
  for (const { cfg, modules: ms } of sides) {
    for (const f of changed) { const o = ownerOf(ms, f)?.name; if (o) modules.add(o); }
    const dir = requirementsFile(cfg, 'x').slice(0, -'x.md'.length);
    if (changed.has(`${dir}order.txt`) || ms.some((m) => changed.has(`${dir}${m.name}.json`))) list = true;
    for (const m of ms) if (changed.has(requirementsFile(cfg, m.name))) requirements.add(m.name);
  }
  return { modules: [...modules], list, requirements: [...requirements] };
}

/** The store's open job of pull request `n`, or null where it has no row (GET /job answers 404: the job has ended). */
function jobOf(st, n) {
  try { return st.get('/job', { pr: n }); } catch (e) { if (!(e instanceof Fail) || e.status !== 404) throw e; return null; }
}

/**
 * The owner's hold on a pull request's merge: a `held-merge` note among the product's standing notes (the store's
 * `standing-notes` record) that names it and has not ended (build text 5, section 3: the coordinator writes it on his word,
 * and ends it with `"ended"`). Null where none holds it.
 */
function heldBy(st, n) {
  let rec = null;
  try { rec = st.get('/records', { key: 'standing-notes' }); } catch (e) { if (!(e instanceof Fail) || e.status !== 404) throw e; }
  const data = rec?.data && typeof rec.data === 'object' && 'data' in rec.data ? rec.data.data : rec?.data;
  const notes = Array.isArray(data?.notes) ? data.notes : [];
  return notes.find((x) => x?.kind === 'held-merge' && Number(x.pull_request) === n && !x.ended) ?? null;
}

/**
 * A meaning ARCH names at `merge <pr> --meaning` is a change of meaning on ARCH's own pull request, which has no job row to
 * hold it (design section 3: "a meaning the job declared or ARCH names is a change of that item"); a job declares its own
 * (push --meaning). It is told only with the recording of this merge, as a change of the item of the one module the merge
 * changes (mergeread.mjs: the modules whose files differ or whose entry in the list changed) that offers it (the items the
 * store's interface rows of those modules hold), or of the module named with `<module>:<item>`. Fails, before anything is
 * merged, on a job's pull request; where it would be told to no one (the item is not an item of a module the merge changes);
 * and where two modules the merge changes both offer an item of that name, asking for `<module>:<item>` (requirement 23:
 * never by telling more modules). Where the pull request's merge is recorded already it answers { done: true }: the store
 * keeps no meaning of a merge that is not a job's, so whether an earlier run carried it cannot be known. Else { named:
 * [{ module, item, line }] }.
 */
function meaningsTold(ctx, st, n, pr, meanings, { recorded, shared, intoMain }) {
  const job = jobOf(st, n);
  if (job) fail(`pull request ${n} not merged: it is the job of ${job.module}, which declares its own changes of meaning (push --meaning <item> "<was; is now>"); --meaning names a change of meaning on ARCH's own pull request`);
  // only a merge into the shared branch is recorded with the meanings named (the tranche's merge into main is recorded alone,
  // as one merge of kind tranche; a pull request into another base is not recorded): anywhere else a meaning would be dropped
  if (intoMain) fail(`pull request ${n} not merged: it is the tranche's pull request into main, whose merge is recorded alone, as the tranche's: a meaning named on it would be told to no one; name it on the pull request that changes the item`);
  if (!recorded) fail(`pull request ${n} not merged: it goes into ${pr.base?.ref}, not the shared branch, so its merge is not recorded: a meaning named on it would be told to no one`);
  let before; let after;
  if (pr.merged_at) {
    after = pr.merge_commit_sha || fail(`GitHub gives no merge commit of pull request ${n}`);
    tipOf(ctx, shared);
    const at = st.get('/settings').commit;
    if (at && has(ctx, after) && has(ctx, at) && (at === after || holds(ctx, after, at))) return { done: true, after };
    if (!has(ctx, after)) tipOf(ctx, pr.base.ref);
    before = git(['rev-parse', `${after}^1`], { cwd: ctx.root });
  } else {
    after = pr.head.sha;
    const base = tipOf(ctx, pr.base.ref);
    if (!has(ctx, after)) tipOf(ctx, pr.head.ref);
    before = git(['merge-base', base, after], { cwd: ctx.root });
  }
  const mods = modulesChanged({ repoDir: ctx.root, before, after });
  const items = new Map();
  const offers = (m, item) => {
    if (!items.has(m)) items.set(m, new Set([...heldRows(st, m, '').iface.keys()].map((k) => k.split('\u0000')[0])));
    return items.get(m).has(item);
  };
  const named = meanings.map(({ module, item, line }) => {
    if (module) {
      if (!mods.includes(module) || !offers(module, item)) fail(`pull request ${n} not merged: ${module}:${item} is not an item of a module this merge changes (${mods.join(', ') || 'none'}): its meaning would be told to no one`);
      return { module, item, line };
    }
    const of = mods.filter((m) => offers(m, item));
    if (!of.length) fail(`pull request ${n} not merged: ${item} is not an item of a module this merge changes (${mods.join(', ') || 'none'}): its meaning would be told to no one`);
    if (of.length > 1) fail(`pull request ${n} not merged: ${item} is an item of ${of.join(' and ')}, which this merge both changes: name the one whose meaning changed, --meaning <module>:${item} "<was; is now>"`);
    return { module: of[0], item, line };
  });
  return { named };
}

/**
 * merge <pr> [--meaning [<module>:]<item> "<was; is now>"] (design section 3, "Merge"). `meanings`: [{ module?, item, line }],
 * a change of meaning ARCH names on its own pull request, which has no job row to hold it (refused on a job's: meaningsTold):
 * sent with this merge's reading as what ARCH names (design part 2, section 7, "It reaches the tool so"), a change of that item
 * of the one module the merge changed that offers it, or of the module named.
 */
export function merge(ctx, n, { meanings = [] } = {}) {
  const cfg = needConfig(ctx.root);
  const st = storeFor(ctx);
  const pr = ctx.gh.getPR(ctx.slug, n) || fail(`there is no pull request ${n}`);
  const tranche = cfg.tranche_branch;
  const intoMain = pr.base?.ref === 'main' && pr.head?.ref === tranche && tranche !== 'main';
  const recorded = intoMain || pr.base?.ref === tranche;
  const shared = intoMain ? tranche : pr.base?.ref;
  const told = meanings.length ? meaningsTold(ctx, st, n, pr, meanings, { recorded, shared, intoMain }) : null;
  // a repeat (requirement 33: applied once): the merge is recorded, and the store keeps no meaning of a merge that is not a
  // job's, so this run cannot know whether an earlier one carried it; it says only what is true
  if (told?.done) ctx.log(`pull request ${n}'s merge is recorded already (${told.after.slice(0, 10)}): the meaning named now (${meanings.map((x) => (x.module ? `${x.module}:${x.item}` : x.item)).join(', ')}) is not carried by this run; if an earlier run of this command recorded the merge with the meaning, it was told then`);
  if (!pr.merged_at) {
    if (pr.state === 'closed') fail(`pull request ${n} is closed unmerged; nothing merged`);
    // a job goes into the tranche's branch only (design section 4; open --module sets that base): a job's pull request with
    // another base had it changed outside the tool, and its merge would not be recorded; refused before anything, job row or
    // none, stop or none
    const jobBranch = moduleOfBranch(pr.head?.ref ?? '');
    if (jobBranch && pr.base?.ref !== tranche) fail(`pull request ${n} not merged: it is from ${pr.head.ref}, a job's branch of ${jobBranch}, and its base is ${pr.base?.ref}, not the tranche's branch ${tranche}: a job goes into the tranche's branch only, and its base was changed outside the tool; ARCH sets its base back to ${tranche} on GitHub, or closes it`);
    // first, what the shared branch holds that the store has not recorded, so the refusals read a store that is up to date
    if (recorded) recordMerges(ctx, st, { branch: shared, ifHeld: pr.head?.ref === 'main' });
    // the owner's hold on this pull request: a `held-merge` standing note not yet ended (build text 5, section 3), as today
    const held = heldBy(st, n);
    if (held) { ctx.log(`held: the owner holds pull request ${n} ("${held.words}"); not merged`); return 0; }
    // a job's pull request whose job has no row (closed, then reopened on GitHub): "A message about a job that has no row and
    // is not an opening is refused, saying the job has ended" (design section 4); ARCH opens it again with open --module,
    // which records it, and the store's refusals then hold it as any job's
    const ofJob = recorded && !intoMain ? moduleOfBranch(pr.head?.ref ?? '') : null;
    if (ofJob && !jobOf(st, n)) fail(`pull request ${n} not merged: it is from ${pr.head.ref}, a job's branch of ${ofJob}, and the job of pull request ${n} has ended in the store: ARCH opens it again with p4 open --module ${ofJob} --branch ${pr.head.ref}, which records it, then merges it`);
    // what the stop holds of a pull request that is not a job's, known as its recording knows it
    const built = intoMain ? 'tranche' : recorded && kindOfHead(pr.head?.ref ?? '') !== 'other' ? kindOfHead(pr.head.ref) : null;
    // and, while the stop stands, a pull request that is none of those and changes a module's files, the module list or a
    // requirements file (his answers "22. as recommended" and "B: as recommended")
    let touched = null;
    const code = () => (touched ??= modulesTouched(ctx, pr));
    const no = refusal(st, n, built, code);
    if (no?.fail) fail(`pull request ${n} not merged: ${no.fail}`);
    if (no?.waits) {
      for (const l of no.waits) ctx.log(l);
      ctx.log(`pull request ${n} not merged: ${no.module} uses ${no.waits.length === 1 ? 'a module whose job is' : 'modules whose jobs are'} open (requirement 18); merge it once ${no.waits.length === 1 ? 'that job has' : 'those have'} merged`);
      return 0;
    }
    // GitHub's one merged pull request a minute for a repository (requirement 38), as today
    const last = ctx.gh.closedPRs(ctx.slug).map((p) => p.merged_at).filter(Boolean).sort().pop();
    const since = last ? ctx.nowMs() - Date.parse(last) : Infinity;
    if (since < 60000) { ctx.log(`waiting ${Math.ceil((60000 - since) / 1000)} s since the last merge into ${ctx.slug}`); ctx.wait(60000 - since); }
    // the refusals read again after every wait, right before GitHub is asked
    const before = () => { const again = refusal(st, n, built, code); if (again) fail(`pull request ${n} not merged: ${again.fail ?? again.waits.join('; ')}`); };
    let r; let refused = null;
    const ask = () => {
      try { r = ctx.gh.mergePR(ctx.slug, n, pr.head.sha, `Merge pull request #${n} from ${pr.head.ref}`, before); refused = r?.merged ? null : (r?.message || 'no answer'); }
      catch (e) { if (!(e instanceof Fail)) throw e; refused = e.message; if (/not merged:/.test(e.message)) throw e; }
    };
    ask();
    // GitHub's refusal that the required check's run on the head is in progress: merge asks GitHub to merge again every 30 s,
    // through the pacer as the first ask; it goes on where GitHub merges, and stops at once at the first answer that the check
    // is failing, with the words below; ten minutes is the outer limit, said as it waits (process/decisions/job-commands.md,
    // the rule of the owner's "Decision: update the build texts for tonight's five fixes", 11 December 2026; his "17. as
    // recommended" of 15 December 2026). A check that is expected (no run has started) is not waited on: it fails at once
    // below, saying that test or ready at the present head comes first. No check run is read.
    if (refused && RUNNING.test(refused)) {
      ctx.log(`GitHub says the required check's run on ${pr.head.sha.slice(0, 10)} is in progress: asking it to merge again every ${MERGE_RUN_POLL / 1000} s, up to ten minutes`);
      const until = ctx.nowMs() + MERGE_RUN_WAIT;
      while (refused && RUNNING.test(refused) && ctx.nowMs() < until) {
        ctx.wait(Math.min(MERGE_RUN_POLL, until - ctx.nowMs()));
        ask();
      }
      if (refused && RUNNING.test(refused)) fail(`pull request ${n} not merged: after ten minutes GitHub still says the required check's run on ${pr.head.sha.slice(0, 10)} is in progress: ${refused}`);
    }
    // GitHub's "Base branch was modified" where another merge landed in the same moment: asked once more (as today)
    if (refused && /base branch was modified/i.test(refused)) { ctx.log('GitHub says the base branch was modified by another merge: asking once more'); ctx.wait(5000); ask(); }
    if (refused) {
      // GitHub's own words say why, where they name its required check or a draft (requirement 14: the check reads the verdict
      // written for the head); no check run is read
      const job = moduleOfBranch(pr.head?.ref ?? '');
      const first = job ? `p4 test ${n} in the job's session (or p4 ready ${n}, where no tests are needed)` : `p4 ready ${n}`;
      const why = /required status check .* is (failing|expected)/i.test(refused)
        ? `: GitHub's required check has not passed at the head ${pr.head.sha.slice(0, 10)}, which needs its own verdict: ${first} at the present head comes first, then merge`
        : /still a draft/i.test(refused) ? `: it is a draft: ${first} at the present head comes first, then merge` : '';
      fail(`GitHub did not merge pull request ${n}: ${refused}${why}`);
    }
    ctx.log(`merged pull request ${n} into ${pr.base.ref}: ${r.sha}`);
    pr.merge_commit_sha = r.sha;
  } else {
    // a job's pull request merged on GitHub into a base that is not the tranche's branch: its merge is never recorded, and
    // `close` records its job ended (requirement 11: nothing is stranded)
    const ofJob = !recorded ? moduleOfBranch(pr.head?.ref ?? '') : null;
    if (ofJob && jobOf(st, n)) fail(`pull request ${n} is merged already into ${pr.base?.ref}, not the tranche's branch ${tranche}: its merge is not recorded; the store holds its job of ${ofJob} open: run p4 close ${n}, which records the job ended`);
    ctx.log(`pull request ${n} is merged already (${pr.merge_commit_sha ?? 'its merge commit not given'})${recorded ? '; its merge is recorded' : ` into ${pr.base?.ref}, which is not the tranche's branch: the store records no merge of it`}`);
  }
  if (recorded) {
    const sha = pr.merge_commit_sha || fail(`GitHub gives no merge commit of pull request ${n}`);
    if (intoMain) recordTrancheMerge(ctx, st, cfg, pr, sha);
    else {
      try {
        const what = whatMerged(ctx, st, sha, { pr: n });
        if (told?.named) what.declared = { named: told.named.map(({ module, item, line }) => ({ module, item, line, found: 'named' })), same: [] };
        recordMerges(ctx, st, { branch: shared, until: sha, kinds: new Map([[sha, what]]) });
      } catch (e) {
        // the meanings named go only with this command's recording of the merge: said plainly where it did not complete
        if (told?.named && e instanceof Fail) fail(`pull request ${n} is merged (${sha.slice(0, 10)}), but its merge is not recorded: ${e.message}. The meaning named (${told.named.map((x) => `${x.module}:${x.item}`).join(', ')}) goes only with this command's recording: run it again with the same --meaning; where another command records the merge first, it is not carried, and the modules that use the item are not told of it`);
        throw e;
      }
    }
  }
  // the last run the store keeps of a pull request that is not a job's ends with its merge, whatever base it merged into and
  // however it was merged (a merge into another base is not recorded; a merge whose commit does not name it is recorded with
  // no pull request): deleted by its number (POST /close, merged)
  if (!jobOf(st, n) && st.post('/close', { pr: String(n), merged: true }).closed) ctx.log(`the store's last run of pull request ${n} is deleted with its merge`);
  return 0;
}

export const commands = {
  merge: (ctx, a) => {
    const n = Number(a._[0]);
    // --meaning [<module>:]<item> "<was; is now>", once for each item (the item's name, with its module where two modules the
    // merge changes offer that name, then its one line)
    const given = a.meaning === undefined ? [] : [].concat(a.meaning);
    const words = a._.slice(1);
    if (given.length && (given.length !== words.length || given.some((x) => typeof x !== 'string' || !x) || words.some((w) => !String(w).includes(';')))) {
      fail('say --meaning [<module>:]<item> "<what it was>; <what it is now>" for each item');
    }
    const meanings = given.map((name, i) => {
      const m = /^([a-z0-9-]+):(.+)$/.exec(name);
      return { ...(m ? { module: m[1], item: m[2] } : { item: name }), line: String(words[i]) };
    });
    return merge(ctx, Number.isInteger(n) && n > 0 ? n : fail('name the pull request by its number'), { meanings });
  },
};
