// `merge <pr>` on the product's store (the design of 14 December 2026, process/research/to-the-rule-14dec/design-iteration-3.md,
// section 3 "Merge"; requirements 17-20, 22-24, 26, 32, 33, 35 of process/build-management-design.md), and the recording of
// the shared branch's merges that `merge`, a tranche's opening, its merge into main and a drop share.
//
// Not yet merged: the merges of the shared branch the store has not recorded are recorded first, so that the refusals read
// a store that is up to date; then the store's refusals (GET /merge-check: the stop for any pull request; for a job's, a
// notice row waiting for its module, or a job open on a module it directly uses), the document's own and no other; then
// GitHub is asked to merge that head. Merged (now, or found merged, by anyone): every commit of the shared branch's
// first-parent history after the commit the store's rows describe is recorded, oldest first, this one last, each read
// between its own two commits (mergeread.mjs readMerge) and sent as ONE POST /merge. The store's 409 names the commit its
// rows describe: the listing starts again from there. "Already recorded" is success.
//
// "In the order they happened": the shared branch's first-parent history between the commit the rows describe and the merge
// (`git rev-list --first-parent --reverse <rows>..<merge>`). A merge made outside the tool, and a merge whose recording failed,
// are on that history like any other, so the next `merge` records them in their place, before its own.
import { needConfig } from '../config.mjs';
import { store } from '../store.mjs';
import { readMerge } from '../mergeread.mjs';
import { DROP } from '../scope.mjs';
import { roleFor, take } from '../pace.mjs';
import { Fail, fail, git } from '../util.mjs';
import { digest } from '../../../service/src/store/rows.mjs';
import { entryDigest } from '../../../service/src/store/uses.mjs';

/** A job's branch: job/<module>.<n>. */
export const JOB = /^job\/([a-z0-9-]+)[./](\d+)$/;

// ---- small shared pieces (tranche.mjs and fill.mjs use them too) ----

/** The product's store, for a command: through the context's transport where a test gives one. */
export const storeFor = (ctx, cfg = needConfig(ctx.root)) => store(cfg, { transport: ctx.storeTransport });

/** The role a command's pacing is held to, and a push's place under the pacer (requirement 38), as today's commands take it. */
export const pushPace = (ctx) => take({ kind: 'push', role: ctx.role ?? roleFor(ctx.root), slug: ctx.slug, file: ctx.paceFile, nowMs: ctx.nowMs, wait: ctx.wait });

/** The newest commit of a branch on origin, fetched into this checkout. */
export function tipOf(ctx, branch) {
  git(['fetch', '-q', 'origin', `refs/heads/${branch}`], { cwd: ctx.root });
  return git(['rev-parse', 'FETCH_HEAD'], { cwd: ctx.root });
}
const has = (ctx, sha) => /^[0-9a-f]{40}$/.test(sha || '') && git(['cat-file', '-e', `${sha}^{commit}`], { cwd: ctx.root, allowFail: true }).code === 0;
export const isAncestor = (ctx, a, b) => git(['merge-base', '--is-ancestor', a, b], { cwd: ctx.root, allowFail: true }).code === 0;

/**
 * Whether requirement `number` of `module` is within the scope the store's round holds (build text 5, section 2, as
 * controls.mjs reads it): a scope { tranche, holds: ["<module>", "<module> R<n>", ...] } written for the round's tranche
 * holds what it names; none, or one written for another tranche, holds every requirement.
 */
export function inScope(round, module, number) {
  const s = round?.scope;
  if (!s || !Array.isArray(s.holds) || (round.tranche && s.tranche !== round.tranche)) return true;
  const h = new Set(s.holds.map((x) => String(x).trim().replace(/\s+/g, ' ')));
  return h.has(module) || h.has(`${module} ${number}`);
}

// ---- rows as changes against the store's (GET /rows) ----

/** A module's rows on a line as the store holds them: uses key -> digest, interface item\0part -> digest. */
export function heldRows(st, module, line = '') {
  const uses = new Map(); const iface = new Map();
  let after = '';
  for (;;) {
    const r = st.get('/rows', { module, line, after });
    for (const [k, d] of r.uses ?? []) uses.set(k, d);
    for (const [item, part, d] of r.interface ?? []) iface.set(`${item}\u0000${part}`, d);
    if (!r.next) break;
    after = r.next;
  }
  return { uses, iface };
}

const byKey = (rows) => {
  const m = new Map();
  for (const r of rows) { if (!m.has(r.key)) m.set(r.key, []); m.get(r.key).push(r); }
  for (const v of m.values()) v.sort((a, b) => a.n - b.n);
  return m;
};

/**
 * The changes that bring a module's rows on a line to `rows` ({ uses, interface }, rows.mjs form). Current rows (line ''):
 * the entries and interface rows that differ, and those to delete. A job's branch line: the branch's whole uses as put (the
 * store writes only what differs from the current rows) and, as del, each current entry the branch no longer has; its whole
 * interface as put and, as del, each branch interface row it no longer has.
 */
export function rowChanges(st, module, line, rows) {
  const mine = byKey(rows.uses ?? []);
  const ifaceKey = (r) => `${r.item}\u0000${r.part}`;
  if (!line) {
    const held = heldRows(st, module, '');
    const put = []; const del = [];
    for (const [key, rs] of mine) if (held.uses.get(key) !== entryDigest(rs)) put.push(...rs);
    for (const key of held.uses.keys()) if (!mine.has(key)) del.push(key);
    const iput = []; const idel = [];
    const now = new Set();
    for (const r of rows.interface ?? []) {
      now.add(ifaceKey(r));
      const d = r.data == null ? null : digest([r.data]);
      if (!held.iface.has(ifaceKey(r)) || held.iface.get(ifaceKey(r)) !== d) iput.push(r);
    }
    for (const k of held.iface.keys()) if (!now.has(k)) { const [item, part] = k.split('\u0000'); idel.push({ item, part }); }
    return { uses: { put, del }, interface: { put: iput, del: idel } };
  }
  const current = heldRows(st, module, '');
  const onLine = heldRows(st, module, line);
  const now = new Set((rows.interface ?? []).map(ifaceKey));
  return {
    uses: { put: rows.uses ?? [], del: [...new Set([...current.uses.keys(), ...onLine.uses.keys()])].filter((k) => !mine.has(k)) },
    interface: { put: rows.interface ?? [], del: [...onLine.iface.keys()].filter((k) => !now.has(k)).map((k) => { const [item, part] = k.split('\u0000'); return { item, part }; }) },
  };
}

// ---- one merge's request ----

/** The pull request a merge commit names in its subject (GitHub's "Merge pull request #<n> from ..."), or null. */
export function prOfCommit(ctx, sha) {
  const subject = git(['log', '-1', '--format=%s', sha], { cwd: ctx.root });
  const m = subject.match(/^Merge pull request #(\d+)\b/);
  return m ? Number(m[1]) : null;
}

/**
 * What the store is to know of the pull request behind a merge commit of the shared branch: { pr, kind, declared, job }.
 * An open job's (the store holds its row): its kind is the store's; its declared meanings and "same" items, from its row
 * (a meaning ARCH names is sent to the same cell), go to the reading. Otherwise by its branch: drop/<tranche> a drop,
 * main into the tranche branch a tranche's opening, anything else `other`.
 */
export function whatMerged(ctx, st, sha, { pr = prOfCommit(ctx, sha) } = {}) {
  if (pr == null) return { pr: null, kind: 'other', declared: null, job: null };
  let job = null;
  try { job = st.get('/job', { pr }); } catch (e) { if (!(e instanceof Fail) || e.status !== 404) throw e; }
  if (job) {
    const named = Object.entries(job.declared?.meanings ?? {}).map(([item, line]) => ({ item, line: String(line), found: 'declared' }));
    const same = (job.declared?.same ?? []).map((item) => ({ item, why: 'declared the same by the job' }));
    return { pr, kind: job.kind, job, declared: { module: job.module, named, same, conversion: job.kind === 'conversion' } };
  }
  const p = ctx.gh.getPR(ctx.slug, pr);
  const head = p?.head?.ref ?? '';
  const kind = DROP.test(head) ? 'drop' : head === 'main' ? 'opening' : 'other';
  return { pr, kind, declared: null, job: null };
}

/**
 * The body of the one POST /merge for the merge commit `after`, read between `before` (the commit the store's rows
 * describe) and `after` in this checkout (design section 3, "Merge"): the changed parts, the changed modules' rows as
 * changes against the store's, the module list where it changed, the unmet in-scope requirements of each module whose
 * requirements file changed.
 */
export function mergeBody(ctx, st, { before, after, pr = null, kind, declared = null, round = null }) {
  const r = readMerge({ repoDir: ctx.root, before, after, declared });
  const rows = Object.entries(r.rows).map(([module, x]) => ({ module, ...rowChanges(st, module, '', x) }));
  let modules = { put: [], gone: [] };
  if (r.moduleList) {
    const had = new Map((st.get('/modules').modules ?? []).map((m) => [m.name, !!m.converted]));
    const order = r.moduleList.order;
    modules = { put: order.map((name, place) => ({ name, place, converted: had.get(name) ?? false })), gone: [...had.keys()].filter((m) => !order.includes(m)) };
  }
  const requirements = Object.entries(r.requirements).map(([module, numbers]) => ({ module, numbers: numbers.filter((n) => inScope(round, module, n)) }));
  return { commit: after, compared: before, ...(pr != null ? { pr } : {}), ...(kind ? { kind } : {}), changed: r.changed, rows, modules, requirements };
}

// ---- what the store answers, printed for ARCH ----

function sayAnswer(ctx, st, sha, what, a) {
  if (a.already) { ctx.log(`${sha.slice(0, 10)} is recorded already`); return; }
  ctx.log(`recorded ${sha.slice(0, 10)}${what.pr != null ? ` (pull request ${what.pr})` : ''}, ${a.kind}: merge ${a.count}`);
  for (const t of a.told ?? []) {
    let ready = false;
    try { ready = !!st.get('/job', { pr: t.pr }).ready; } catch { ready = false; }
    ctx.log(ready
      ? `told: pull request ${t.pr} (${t.module}) is ready: message it to run p4 test now`
      : `told: pull request ${t.pr} (${t.module}) is working: message it; it takes the notice in at its p4 test`);
  }
  for (const t of a.requirements_changed ?? []) ctx.log(`requirements changed: pull request ${t.pr} (${t.module}): message it`);
}

/**
 * The tranche's report and the round's account (requirements 22, 46), from the store's rows while they are there
 * (GET /happened): the tranche's merges (each with its kind, module, count and round) and its flaws (each with its state and
 * the merge that fixed it). With `round`, that round's merges alone.
 */
export function printHappened(ctx, st, { round = null, title = 'the tranche' } = {}) {
  const h = st.get('/happened');
  const merges = (h.merges ?? []).filter((g) => round == null || g.round === round);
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
  let at = settings.commit;
  if (!at) fail('the store\'s rows describe no commit yet: the fill comes first (p4 fill)');
  const round = settings.round ?? null;
  for (let rounds = 0; ; rounds += 1) {
    if (!has(ctx, at)) { tipOf(ctx, 'main'); }
    if (!has(ctx, at)) fail(`the store's rows describe ${at}, which this checkout cannot fetch from ${branch} or main`);
    if (at === end || isAncestor(ctx, end, at)) return at;
    if (!isAncestor(ctx, at, end)) {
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
    if (rounds > list.length + 2) fail(`the store keeps naming ${restart} as the commit its rows describe; nothing more is recorded`);
    ctx.log(`the store's rows describe ${restart.slice(0, 10)}: recording from there`);
    at = restart;
  }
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

/** The store's refusals of a merge (GET /merge-check): the document's own, said plainly. Null where it may merge. */
function refusal(st, n) {
  const c = st.get('/merge-check', { pr: n });
  if (c.stop) return { fail: `the owner's stop stands: nothing is merged while it does (requirement 26)` };
  if (!c.job) return null;
  if (c.notices?.length) {
    return { fail: `${c.notices.length} notice(s) wait for ${c.module}: its job runs p4 test, or records that nothing need change, first (requirement 19): ${c.notices.map((x) => (x.provider ? `${x.provider} ${x.item} ${x.part}`.trim() : 'the whole module')).join('; ')}` };
  }
  if (c.providers?.length) return { waits: c.providers.map((p) => `waits for ${p.module} (pull request ${p.pr})`), module: c.module };
  return null;
}

/** merge <pr> (design section 3, "Merge"). */
export function merge(ctx, n) {
  const cfg = needConfig(ctx.root);
  const st = storeFor(ctx, cfg);
  const pr = ctx.gh.getPR(ctx.slug, n) || fail(`there is no pull request ${n}`);
  const tranche = cfg.tranche_branch;
  const intoMain = pr.base?.ref === 'main' && pr.head?.ref === tranche && tranche !== 'main';
  const recorded = intoMain || pr.base?.ref === tranche;
  const shared = intoMain ? tranche : pr.base?.ref;
  if (!pr.merged_at) {
    if (pr.state === 'closed') fail(`pull request ${n} is closed unmerged; nothing merged`);
    // first, what the shared branch holds that the store has not recorded, so the refusals read a store that is up to date
    if (recorded) recordMerges(ctx, st, { branch: shared, ifHeld: pr.head?.ref === 'main' });
    const no = refusal(st, n);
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
    const before = () => { const again = refusal(st, n); if (again) fail(`pull request ${n} not merged: ${again.fail ?? again.waits.join('; ')}`); };
    let r; let refused = null;
    const ask = () => {
      try { r = ctx.gh.mergePR(ctx.slug, n, pr.head.sha, `Merge pull request #${n} from ${pr.head.ref}`, before); refused = r?.merged ? null : (r?.message || 'no answer'); }
      catch (e) { if (!(e instanceof Fail)) throw e; refused = e.message; if (/not merged:/.test(e.message)) throw e; }
    };
    ask();
    // GitHub's "Base branch was modified" where another merge landed in the same moment: asked once more (as today)
    if (refused && /base branch was modified/i.test(refused)) { ctx.log('GitHub says the base branch was modified by another merge: asking once more'); ctx.wait(5000); ask(); }
    if (refused) fail(`GitHub did not merge pull request ${n}: ${refused}`);
    ctx.log(`merged pull request ${n} into ${pr.base.ref}: ${r.sha}`);
    pr.merge_commit_sha = r.sha;
  } else ctx.log(`pull request ${n} is merged already (${pr.merge_commit_sha ?? 'its merge commit not given'}); its merge is recorded`);
  if (!recorded) return 0;
  const sha = pr.merge_commit_sha || fail(`GitHub gives no merge commit of pull request ${n}`);
  if (intoMain) { recordTrancheMerge(ctx, st, cfg, pr, sha); return 0; }
  const what = whatMerged(ctx, st, sha, { pr: n });
  recordMerges(ctx, st, { branch: shared, until: sha, kinds: new Map([[sha, what]]) });
  return 0;
}

export const commands = {
  merge: (ctx, a) => {
    const n = Number(a._[0]);
    return merge(ctx, Number.isInteger(n) && n > 0 ? n : fail('name the pull request by its number'));
  },
};
