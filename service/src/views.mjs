// The derived views: pure functions of the folded state and a time ("now"). Nothing here is stored.
//
// PR 6 of the build-plan redesign: the views read the ONE build_state. A module's status — working, blocked, held, ready to
// merge, merged and owing its archive, needing its conversion, holding a slot — is read off s.modules[name].build_state (+ its
// fields own_fail_count / reentry_pending / notice_open) and the orchestration state the merge transition feeds (frontier,
// slot_holders, archive_owed), with the fed conditions (the halt, session liveness) and the charter (the default
// purpose where none is recorded). The field-combinations the views used to recompute (standing() for "ready", j.blocked for
// "blocked", merged_at||closed_at for "ended and owes an archive" — finding (b) — open-and-not-blocked for "holds a slot", converted for "needs its conversion",
// merged-and-not-notify_done for "owes a notice") are gone as state derivations. What a view still reads off a job row is that
// job's HISTORY: which pr is open on which module, its kind, session, starter and merger, its opening (rule Y), the times of its
// runs, block, notice and end (the ledger's stage times, ready_since, the reasons the views print), and its block's `by` list.
//
// One reading stays, named: an open job the machine does NOT track — its module was never declared, or the module's
// build_state holds no open job because the machine refused the open (job-on-settled-module, job-on-frozen-module,
// ordinary-job-before-conversion, second-conversion). Since PR 8 the work-picker reads build_state and hands out no job the
// machine refuses, but such a job can still be open: opened before PR 8, or by hand (`open` is not the picker); and a job on a
// module the store has not declared yet is untracked until its first push declares it (the machine adopts the job, v12). So the views read that job off its own run
// history as before (`untracked`), marked `tracked: false`, rather than turn the machine's refusal into a merge hold no rule
// makes (Rule 2).
import { livenessOf, marksOn, passStandsMarked } from './reducer.mjs';

const ms = (t) => Date.parse(t);
const mins = (a, b) => Math.round((ms(b) - ms(a)) / 60000);
const openJobs = (s) => Object.values(s.jobs).filter((j) => j.state === 'open'); // history: the prs open now

// The states in which a module holds an open job the machine tracks, and those of them that hold a slot (table §3-§6).
const OPEN_JOB_STATES = new Set(['in-progress', 'ready-to-merge', 'blocked-provider', 'held-flaw']);
const SLOT_STATES = new Set(['in-progress', 'ready-to-merge']);
// The two-cap slot rule (design part 2 §5; the owner's "Decision: update the job slot algorithm as discussed", 6 Dec 2026):
// a RUNNING job (in-progress) and a live walk each hold a slot; a FINISHED job (ready-to-merge) frees its running slot, but
// running + walks + finished together may not exceed the combined cap, so the finished-but-unmerged pile stays bounded. A new
// job starts only while running+walks < number AND running+walks+finished < cap = ceil(SLOT_CAP_MULT * number). SLOT_CAP_MULT
// (1.5) is the tunable headroom (the record of the owner's decisions). Running excludes ready-to-merge; an untracked open job
// counts as running (fail-safe, its state unknown).
const SLOT_CAP_MULT = 1.5;
export const combinedCap = (number) => (number == null ? null : Math.ceil(number * SLOT_CAP_MULT));
// From the occupancy list (holders not freed): how many are running (not ready-to-merge) vs finished (ready-to-merge).
const splitOcc = (occ) => { const live = occ.filter((h) => !h.freed); const finished = live.filter((h) => h.build_state === 'ready-to-merge').length; return { running: live.length - finished, finished }; };

// The FED conditions (build-plan redesign PR 5; findings (d), (e), (f)) as every view reads them — one source each:
//  - halt: the owner's stop, s.stop, which the reducer folds from the `stop` RECORD (v11). Every merge RECOMMENDATION holds under
//    it (the merge queue's verdict 'held', owed's merges, brief, the dashboard), and next names no work. Not a new gate: it is
//    the owner's existing stop, which the tool's stopGate already applies; the readouts stop contradicting it.
//  - session liveness: a job's slot is occupied only while its session is not reconciled as ended or archived (a session end
//    frees the slot); a session named but absent from the store keeps the slot (fail-safe) and is flagged stale-slot.
//  - the charter (focus): store-only, set by ARCH's plan set / charter set and not carried by an import. A store that records
//    none KNOWS it has none, and there the default purpose stands — ordinary work: unmet requirements, flaws and notices
//    (design part 2 §3: "With no purposes the default stands from the start, so nothing changes"; X1 of the 9 Dec review).
//    The store never reads its own state as unknown; only the tool, where the store cannot answer, holds (decision 6).
//    `fed` on the focus and next's charter says whether a charter is recorded (false: none, the default stands).
const haltOf = (s) => (s.stop ? { words: s.stop.words, at: s.stop.at } : null);
const DEFAULT_CHARTER = { kind: 'ordinary', n: null, notices: 'hold', words: null };
const endedLiveness = (l) => l === 'ended' || l === 'archived';
// A job's run HISTORY: when its tests stood (its newest run passed after the newest notice that reached its module), or why
// not. Read for the times and reasons the views print (ready_since, the ledger's stage times) — and, for an open job the machine
// does not track, as the interim reading of its readiness (see the head of this file). The state is build_state, not this.
export function standing(j) {
  const last = j.tests[j.tests.length - 1];
  if (!last) return { since: null, why: 'no test run recorded' };
  if (!last.passed) return { since: null, why: `its newest run failed (${last.at})` };
  if (j.notice_at && ms(j.notice_at) >= ms(last.at)) return { since: null, why: `a notice reached it at ${j.notice_at}, after its tests (${last.at}); it runs them again` };
  return { since: last.at };
}

// An open job's status, read off its module's build_state (PR 6): `tracked` where the module's state holds an open job;
// `ready_since` (the time its pass stood, from its run history) only where the module is ready-to-merge and this job's own
// pass stands; `blocked` at blocked-provider; `held` at held-flaw; `occupies` a slot at in-progress / ready-to-merge — the
// slot follows the state, as s.slot_holders does. An untracked job (module undeclared, or the machine refused its open) is
// read off its own history, as before PR 6 (since PR 8 the picker hands out no job the machine refuses; see the head of this file).
function jobStatus(s, j) {
  const m = s.modules[j.module];
  const bs = m ? (m.build_state ?? null) : null;
  const st = standing(j);
  if (bs && OPEN_JOB_STATES.has(bs)) {
    const base = { tracked: true, build_state: bs, occupies: SLOT_STATES.has(bs) };
    if (bs === 'blocked-provider') return { ...base, blocked: true, why: j.blocked ? `blocked by ${j.blocked.by}` : 'blocked on a provider (its failing run named the provider as the cause)' };
    if (bs === 'held-flaw') return { ...base, held: true, why: 'held-flaw: a design question is with ARCH (its own runs failed, or it was blocked twice); not ready until ARCH restarts or ends the work' };
    if (bs === 'ready-to-merge' && st.since) return { ...base, ready_since: st.since };
    // the store decides, part 2: a pass that stands but is not yet marked ready, or not at the job's current head, says so
    const unmarked = !st.why && !m.notice_open && marksOn(s, j) ? (j.ready_at ? 'its pass is not at its current head; it runs its tests there' : 'its pass stands; it is not marked ready (p4 ready)') : null;
    return { ...base, why: st.why || unmarked || (m.notice_open ? 'a notice reached it after its tests; it runs them again' : `its module is ${bs}; its pass does not stand`) };
  }
  const base = { tracked: false, build_state: bs, occupies: !j.blocked };
  if (j.blocked) return { ...base, blocked: true, why: `blocked by ${j.blocked.by}` };
  // the store decides, part 2: under the ready-mark and head facts' rule an untracked job is ready only where marked, its
  // pass at its head (reducer.mjs passStandsMarked), as a tracked one is
  if (st.since && marksOn(s, j) && !passStandsMarked(j)) return { ...base, why: j.ready_at ? 'its pass is not at its current head' : 'not marked ready' };
  return st.since ? { ...base, ready_since: st.since } : { ...base, why: st.why };
}

// The slots held now (finding (e); PR 6): the merge transition's own bookkeeping, s.slot_holders (a module in a slot-holding
// state), plus any open job the machine does not track and that is not blocked (the interim reading). Each is reconciled against
// its job's session liveness: a session reconciled ended/archived has freed the slot (`freed`); one named but absent from the
// store keeps it, fail-safe, marked `stale`. One source for statuses, next, the slot anomaly and the build plan.
function occupancy(s) {
  const out = [];
  const held = new Set();
  const entry = (module, pr, j, extra) => {
    const l = j ? livenessOf(s, j.session) : 'none';
    return { module, pr, session: j ? (j.session || null) : null, liveness: l, freed: endedLiveness(l), stale: l == null, build_state: s.modules?.[module]?.build_state ?? null, ...extra };
  };
  for (const [module, h] of Object.entries(s.slot_holders || {})) {
    const j = h.pr != null ? s.jobs[String(h.pr)] || null : null;
    if (j) held.add(String(j.pr));
    // the store decides, part 3: a job ready again after its block (its provider merged) holds no slot until next-job hands it
    // out again (reducer.mjs endBlocks: `again`, set only under the ready-mark rule), as next-job counts it (round.mjs slots)
    if (j && j.again) continue;
    out.push(entry(module, h.pr ?? null, j, {}));
  }
  for (const j of openJobs(s)) {
    if (held.has(String(j.pr))) continue;
    const js = jobStatus(s, j);
    if (!js.tracked && js.occupies) out.push(entry(j.module, j.pr, j, { untracked: true }));
  }
  return out;
}

// The per-module build-state machine's truth (v9, build-plan redesign): each DECLARED module's one authoritative
// `build_state` and its three fields, with the order/converted the module declaration holds. A pure projection of the one truth
// every view reads since PR 6 (the tool interface, PR 7, answers from it too). Modules never declared
// (module.declared) carry no build_state and are left out, as the machine does not track them.
// With `openJob` (GET /build-states?open_job=on; process/research/notice-answer-design-12dec.md §4), each entry also names
// `open_job`, the pr of the module's open job from the job rows (the newest where more than one is open), null where none:
// asked for, so the answer to a reader that does not ask is the very one it was.
export function buildStates(s, { openJob = false } = {}) {
  const out = {};
  const open = {};
  if (openJob) for (const j of openJobs(s)) if (open[j.module] == null || j.pr > open[j.module]) open[j.module] = j.pr;
  for (const [name, m] of Object.entries(s.modules)) {
    if (m.build_state == null) continue;
    out[name] = {
      build_state: m.build_state,
      own_fail_count: m.own_fail_count || 0,
      reentry_pending: !!m.reentry_pending,
      notice_open: !!m.notice_open,
      order: m.order ?? null,
      converted: !!m.converted,
      ...(openJob ? { open_job: open[name] ?? null } : {}),
    };
  }
  return out;
}

// The DERIVED build plan (v10, build-plan redesign PR 4): never a stored list — the modules NOT `settled` (the adopted
// terminology: the per-round derived work-set), read off each module's build_state and filtered by the current purpose/focus
// (the plan of purposes in the store drives the charter, which is the focus). In the plan are the states the table puts there
// (needs-conversion, needs-work, in-progress, blocked-provider, ready-to-merge), in module order; held-flaw (ARCH-held) and
// merged-frozen (frozen this round) are out of it until the round boundary resolves them, and are listed apart. A planned
// module at/before the merge-frontier is marked `frozen` (it stays in this plan; a new signal for it waits for the next).
// The focus filter mirrors the gating the tool applies (KIND_ALLOWED; first-n's first n by order; a provider a blocked in-scope
// conversion waits on stays in focus — the owner's "Decision: A", 3 Dec): what the focus leaves for later is `outside_focus`.
// Also the orchestration readouts the merge transition feeds: the round, the frontier, the slots held, the archives and the
// notice fan-outs owed. A pure view; it binds nothing and is a new gate nowhere. Its slots are the one occupancy (PR 6).
const IN_PLAN = new Set(['needs-conversion', 'needs-work', 'in-progress', 'blocked-provider', 'ready-to-merge']);
export function buildPlan(s) {
  // No charter recorded: the default purpose stands (ordinary), so nothing is held for it (X1).
  const c = s.charter || DEFAULT_CHARTER;
  const purposes = s.plan?.purposes || [];
  const cur = s.plan ? s.plan.current : null;
  const p = cur != null ? purposes[cur] : null;
  const mods = Object.entries(s.modules).filter(([, m]) => m.build_state != null).map(([name, m]) => ({ name, ...m }))
    .sort((a, b) => ((a.order ?? Infinity) - (b.order ?? Infinity)) || a.name.localeCompare(b.name));
  const open = openJobs(s);
  const openOf = (name) => open.find((j) => j.module === name) || null;
  const firstN = c.kind === 'first-n' ? new Set(mods.filter((m) => m.order != null).slice(0, c.n || 0).map((m) => m.name)) : null;
  const blockingProviders = new Set();
  if (c.kind !== 'ordinary') {
    for (const j of open) if (j.kind === 'conversion' && j.blocked && jobStatus(s, j).blocked && (!firstN || firstN.has(j.module))) for (const by of [].concat(j.blocked.by)) blockingProviders.add(by);
  }
  // a module not yet converted has only its conversion to do (an open job on it IS its conversion — PR 3 ruling (3), where the
  // v8 split leaves job.kind not yet seen); otherwise the open job's kind, a told job's work being its notice
  const workOf = (m) => {
    if (m.build_state === 'needs-conversion' || !m.converted) return 'conversion';
    const k = openOf(m.name)?.kind || 'ordinary';
    return k === 'told' ? 'notice' : k;
  };
  const inFocus = (m) => blockingProviders.has(m.name) || ((!firstN || firstN.has(m.name)) && allowed(c, { kind: workOf(m) }));
  const f = s.frontier;
  const frozen = (m) => !!(f && f.order != null && m.order != null && m.order <= f.order);
  const plan = [];
  const outside = [];
  for (const m of mods.filter((x) => IN_PLAN.has(x.build_state))) {
    if (!inFocus(m)) { outside.push(m.name); continue; }
    plan.push({ module: m.name, order: m.order ?? null, build_state: m.build_state, work: workOf(m), frozen: frozen(m), reentry_pending: !!m.reentry_pending, notice_open: !!m.notice_open });
  }
  const count = (bs) => mods.filter((m) => m.build_state === bs).length;
  // The slots the merge transition's bookkeeping holds (s.slot_holders), reconciled against session liveness (finding (e)): a
  // holder whose job's session is reconciled ended/archived has freed its slot; one whose session is named but absent from the
  // store still holds it (fail-safe) and is marked stale. An untracked open job's slot is counted too (PR 6, marked).
  const holders = occupancy(s);
  const occupied = holders.filter((h) => !h.freed);
  return {
    purpose: p ? { index: cur, kind: p.kind, name: p.name, focus: p.focus ?? null, condition: p.condition ?? null, n: p.n ?? null } : null,
    focus: { kind: c.kind, n: c.n ?? null, notices: c.notices ?? 'hold', words: c.words ?? null, fed: !!s.charter },
    gating: 'known', // the store always knows its charter or that it has none (X1); kept for the readers of the field
    halt: haltOf(s),
    round: s.round ? { tranche: s.round.tranche, round: s.round.round, since: s.round.since } : null,
    frontier: f ? { module: f.module, order: f.order, pr: f.pr, at: f.at } : null,
    plan,
    outside_focus: outside,
    held: mods.filter((m) => m.build_state === 'held-flaw').map((m) => ({ module: m.name, order: m.order ?? null })),
    merged_frozen: mods.filter((m) => m.build_state === 'merged-frozen').map((m) => ({ module: m.name, order: m.order ?? null, reentry_pending: !!m.reentry_pending })),
    settled: count('settled'),
    superseded: count('superseded'),
    slots: {
      in_use: occupied.filter((h) => h.build_state !== 'ready-to-merge').length,
      finished: occupied.filter((h) => h.build_state === 'ready-to-merge').length,
      holders: occupied.map((h) => ({ module: h.module, pr: h.pr, build_state: h.build_state ?? null, ...(h.stale ? { stale: true } : {}), ...(h.untracked ? { untracked: true } : {}) })),
      freed: holders.filter((h) => h.freed).map((h) => ({ module: h.module, pr: h.pr, session: h.liveness })),
    },
    archive_owed: Object.values(s.archive_owed || {}),
  };
}

// The tool interface's two sources (build-plan redesign PR 7; decision item 5): the four decision-questions a role asks the tool
// (tool/lib/interface.mjs `ask`) are answered from the views, and two have no other view to read — "what depends on what" (a
// module's providers and users, which s.modules holds but no view carried) and "what has happened" (the transitions, flags and
// holds the machine recorded in s.effects_log, with each job's own lifecycle times). Both are pure, read-only projections of the
// one build_state and the job history; they bind nothing and are a new gate nowhere. A module the store never declared is
// `declared: false` — its providers and users are not known, which the tool answers as "cannot say" (fail-safe).
const OPEN_FACE = (s, j) => {
  if (!j) return null;
  const js = jobStatus(s, j);
  return { pr: j.pr, kind: j.kind, tracked: js.tracked, build_state: js.build_state, ready: !!js.ready_since, blocked: !!js.blocked, held: !!js.held, why: js.why || null, ...(j.blocked ? { by: j.blocked.by } : {}) };
};
const openOfModule = (s, name) => openJobs(s).filter((j) => j.module === name).sort((a, b) => ms(b.opened.at) - ms(a.opened.at))[0] || null;
const designQuestionAt = (s, name) => {
  for (let i = (s.effects_log || []).length - 1; i >= 0; i--) {
    const e = s.effects_log[i];
    if (e.module === name && (e.effects || []).some((x) => x && x.type === 'design-question->ARCH')) return e.at;
  }
  return null;
};
export function depends(s, { module = null, now = null } = {}) {
  if (!module) return { module: null, declared: false, why: 'no module named' };
  const m = s.modules[module];
  const face = (name) => {
    const x = s.modules[name];
    return { module: name, declared: !!x, order: x ? (x.order ?? null) : null, build_state: x ? (x.build_state ?? null) : null, job: OPEN_FACE(s, openOfModule(s, name)) };
  };
  const q = mergeQueue(s, { now });
  const own = openOfModule(s, module);
  const row = own ? q.ready.find((r) => String(r.pr) === String(own.pr)) || null : null;
  // the ready jobs whose merge this module's open job holds (it is among their holders)
  const holds = q.ready.filter((r) => r.module !== module && r.holders.some((h) => h.module === module)).map((r) => ({ module: r.module, pr: r.pr }));
  const users = Object.entries(s.modules).filter(([n, x]) => n !== module && (x.uses || []).includes(module)).map(([n]) => n)
    .sort((a, b) => ((s.modules[a].order ?? Infinity) - (s.modules[b].order ?? Infinity)) || a.localeCompare(b));
  return {
    module,
    declared: !!m,
    build_state: m ? (m.build_state ?? null) : null,
    order: m ? (m.order ?? null) : null,
    converted: m ? !!m.converted : null,
    frozen: !!(m && s.frontier && s.frontier.order != null && m.order != null && m.order <= s.frontier.order),
    reentry_pending: m ? !!m.reentry_pending : null,
    notice_open: m ? !!m.notice_open : null,
    own_fail_count: m ? (m.own_fail_count || 0) : null,
    design_question_at: m && m.build_state === 'held-flaw' ? (designQuestionAt(s, module) || 'unrecorded') : null,
    halt: haltOf(s),
    job: OPEN_FACE(s, own),
    merge: row ? { verdict: row.verdict, holders: row.holders.map((h) => h.module), uses_known: row.uses_known, ...(row.held_by ? { held_by: row.held_by } : {}) } : null,
    providers: m ? (m.uses || []).map(face) : [],
    users: m ? users.map(face) : [],
    holds,
  };
}

// What has happened, newest first: each job's lifecycle (opened, each test run, its current block, its merge or close) and every
// transition the machine recorded with an effect, flag or hold (s.effects_log, a bounded tail) — a lifecycle event and the
// transition it caused are one entry. `since` (a time) keeps the newer ones; `limit` caps the list (the total is given).
// PR 10 leaves it on these sources: it is the event-level history (runs, flags, holds, untracked jobs' lifecycle), which the
// versioning window (history.mjs: declared modules' build_state moves, two rounds) does not hold; the change-questions read that.
export function happened(s, { since = null, limit = 100 } = {}) {
  const cut = since && !Number.isNaN(ms(since)) ? ms(since) : null;
  const effects = new Map();
  for (const e of s.effects_log || []) {
    const k = `${e.pr ?? ''}|${e.kind}|${e.at}`;
    (effects.get(k) || effects.set(k, []).get(k)).push(e);
  }
  const out = [];
  const holdName = (h) => (h && typeof h === 'object' ? h.type || JSON.stringify(h) : h);
  const add = (x, es = []) => {
    const types = es.flatMap((e) => (e.effects || []).map((f) => f && f.type).filter(Boolean));
    const flags = es.flatMap((e) => e.flags || []);
    const holds = es.flatMap((e) => (e.holds || []).map(holdName));
    out.push({ ...x, ...(types.length ? { effects: types } : {}), ...(flags.length ? { flags } : {}), ...(holds.length ? { holds } : {}) });
  };
  const take = (x, kind) => {
    const k = `${x.pr ?? ''}|${kind}|${x.at}`;
    const es = effects.get(k) || [];
    effects.delete(k);
    add(x, es);
  };
  for (const j of Object.values(s.jobs)) {
    const base = { pr: j.pr, module: j.module };
    take({ at: j.opened.at, what: 'opened', ...base, kind: j.kind }, 'job.opened');
    for (const t of j.tests) take({ at: t.at, what: t.passed ? 'passed' : 'failed', ...base, ...(t.passed ? {} : { cause: t.cause || 'unknown' }) }, 'job.tests');
    if (j.blocked) take({ at: j.blocked.at, what: 'blocked', ...base, by: j.blocked.by, why: j.blocked.why || '' }, 'job.blocked');
    if (j.merged_at) take({ at: j.merged_at, what: 'merged', ...base }, 'job.merged');
    if (j.closed_at) take({ at: j.closed_at, what: 'closed', ...base }, 'job.closed');
  }
  // the transitions no job lifecycle above carries (a signal, a notice, a round boundary, an unblock, a flag on a refused fact)
  for (const es of effects.values()) for (const e of es) add({ at: e.at, what: e.kind, pr: e.pr ?? null, module: e.module || null }, [e]);
  if (s.round && s.round.at) out.push({ at: s.round.at, what: 'round', tranche: s.round.tranche ?? null, round: s.round.round ?? null, settled: (s.round.resolved?.settled || []).length, needs_work: (s.round.resolved?.needs_work || []).length });
  if (s.stop && s.stop.at) out.push({ at: s.stop.at, what: 'halt', words: s.stop.words });
  const kept = out.filter((x) => x.at && (cut == null || ms(x.at) >= cut)).sort((a, b) => ms(b.at) - ms(a.at));
  const n = Math.max(0, Math.min(Number(limit) || 100, 1000));
  return { seq: s.seq, since: cut == null ? null : since, total: kept.length, events: kept.slice(0, n), more: Math.max(0, kept.length - n) };
}

// The uses index (the owner's Decision C, v15): what the store holds of each module's uses — its current complete set's commit,
// reader version, blob, set id and slice and row counts — small enough to read whole; and the sets still arriving, by module
// (their slices so far). The rows are asked for by provider or by module (usestable.mjs, GET /uses/rows and /uses/module).
// Uses data out of GitHub, part 2: each branch's sets by module (a module with none on a branch: { none: true }), the modules
// a merge left stale, and `caps.branch_sets`, which says the store takes branch sets (a tool sends them only where it does).
// `caps.narrow_rows`: GET /uses/rows takes `under`, `hands` and `cap` (usestable.mjs usesRowsQuery), so notify asks for the
// rows of the changed items alone; a tool sends them only where the store says so (a store from before reads them as nothing).
// `caps.notice_answered`: 2, the store takes `notice.answered` and a counted `notice.carried`, answers GET /build-states?open_job=on
// and GET /job-notices (process/research/notice-answer-design-12dec.md); a tool answers notices in the store only where it says 2.
export const USES_CAPS = { branch_sets: 1, copy: 1, store_only: 1, narrow_rows: 1, notice_answered: 2 };
export function usesIndex(s) {
  const pending = {};
  for (const p of Object.values(s.uses_pending || {})) (pending[p.module] ||= []).push({ commit: p.commit, set: p.set, slices: p.slices, got: p.got.length, ...(p.base ? { base: p.base, ready: !!p.ready } : {}), ...(p.branch != null ? { branch: p.branch } : {}) });
  return { seq: s.seq, modules: { ...(s.uses_index || {}) }, pending, branch: { ...(s.uses_branch || {}) }, stale: { ...(s.uses_stale || {}) }, migrated: s.uses_migrated ?? null, caps: { ...USES_CAPS } };
}

// The modules a module uses, directly or through others.
export function usesOf(s, module) {
  const seen = new Set();
  const todo = [...(s.modules[module]?.uses || [])];
  while (todo.length) {
    const m = todo.pop();
    if (seen.has(m) || m === module) continue;
    seen.add(m);
    todo.push(...(s.modules[m]?.uses || []));
  }
  return seen;
}

// Under rule Y a provider job opened after the ready job's tests passed does not hold it. With only an upper bound on
// the opening ("no later than"), the answer can be unknown.
function yEffect(h, since) {
  const o = h.opened;
  if (o.bound === 'exact') return ms(o.at) <= ms(since) ? 'holds' : 'free';
  if (ms(o.at) <= ms(since)) return 'holds';
  if (o.after && ms(o.after) >= ms(since)) return 'free';
  return 'unknown';
}

// When a ready job last stopped waiting, and for which job: the newest end, after its pass stood, of a hold a job of a module
// it uses had on it — that job merged or closed, or, still open, was blocked. Null where no such job held it since. Read
// with the uses mergeQueue reads for the holders, so "nothing holds it" is said from the same fact as "waits": a job is free
// since its last holder went, not since its tests passed (civicsmith's escalation, 12 Dec: ready 15:13Z, held by filings' job
// until that merged at 15:27:50Z, then listed a minute later as unheld and unmerged for 15 minutes).
function lastHold(s, j, uses, since) {
  let last = null;
  // (a job whose row went at its end is read as its module keeps it: reducer.mjs endJobRow)
  for (const h of [...Object.values(s.jobs), ...[...uses].flatMap((m) => s.modules[m]?.ended || [])]) {
    if (h === j || !uses.has(h.module)) continue;
    const end = h.state === 'merged' ? h.merged_at : h.state === 'closed' ? h.closed_at : h.blocked ? h.blocked.at : null;
    if (!end || !(ms(end) > ms(since)) || !(ms(h.opened.at) < ms(end))) continue;
    if (!last || ms(end) > ms(last.until)) last = { module: h.module, pr: h.pr, until: end, how: h.state === 'open' ? 'blocked' : h.state };
  }
  return last;
}

export function mergeQueue(s, { now, y = false } = {}) {
  const halt = haltOf(s);
  const ready = [];
  const notReady = [];
  const open = openJobs(s);
  for (const j of open) {
    // PR 6: ready is the module's build_state (ready-to-merge, this job's own pass standing); blocked is blocked-provider; a
    // held-flaw or in-progress job is not ready. An untracked job is read off its own history (the interim reading).
    const js = jobStatus(s, j);
    const mark = { build_state: js.build_state, tracked: js.tracked };
    if (!js.ready_since) { notReady.push({ pr: j.pr, module: j.module, why: js.why, ...mark }); continue; }
    const since = js.ready_since;
    const uses = usesOf(s, j.module);
    // A blocked job holds no one (design part 2, section 8): blocked on a provider, or held as ARCH's design question
    // (held-flaw: the design's "recorded as blocked", part 4, section 10) — no job runs on either until its block ends.
    const holds = (h) => { const hs = jobStatus(s, h); return !hs.blocked && !hs.held; };
    // a merged job whose notice is not yet written holds its users as an open one does: they would merge untold
    const unwritten = Object.values(s.jobs).filter((h) => h.state === 'merged' && h.notice === 'unwritten');
    const holders = [...open.filter((h) => h !== j && holds(h)), ...unwritten].filter((h) => uses.has(h.module)).map((h) => ({
      pr: h.pr, module: h.module, label: h.label, opened: h.opened.at, opened_bound: h.opened.bound,
      ...(y ? { under_y: yEffect(h, since) } : {}),
    }));
    const effective = y ? holders.filter((h) => h.under_y === 'holds') : holders;
    const unknown = y ? holders.filter((h) => h.under_y === 'unknown') : [];
    // A module's transitive uses are known only where it was declared (module.declared). Where it is not, the view cannot be
    // sure no provider holds this job, so it says 'unknown' rather than 'merges' — the merge gate then holds (fail-safe)
    // instead of forcing a merge on an incomplete log.
    const usesKnown = !!s.modules[j.module];
    const free = !usesKnown ? 'unknown' : effective.length ? 'waits' : unknown.length ? 'unknown' : 'merges';
    // The owner's halt (finding (d)) holds the merge recommendation: a job nothing else holds is 'held', not 'merges', while the
    // stop stands. ('waits'/'unknown' already hold; they keep their own reason.)
    const verdict = halt && free === 'merges' ? 'held' : free;
    // A job nothing holds now: since when, and which job's hold ended last (lastHold); its free time runs from there.
    const was = free === 'merges' ? lastHold(s, j, uses, since) : null;
    const freeSince = was ? was.until : since;
    ready.push({ pr: j.pr, module: j.module, ready_since: since, waited_min: now ? mins(since, now) : null, verdict, uses_known: usesKnown, holders,
      ...(free === 'merges' ? { free_since: freeSince, free_min: now ? mins(freeSince, now) : null, ...(was ? { held_until: was } : {}) } : {}),
      ...(verdict === 'held' ? { held_by: 'halt' } : {}), ...mark });
  }
  return { rule_y: y, halt, ready: ready.sort((a, b) => ms(a.ready_since) - ms(b.ready_since)), not_ready: notReady };
}

const KIND_ALLOWED = {
  ordinary: () => true,
  'conversions-only': (w, c) => w.kind === 'conversion' || (w.kind === 'notice' && c.notices === 'work'),
  'first-n': (w, c) => w.kind === 'conversion' || (w.kind === 'notice' && c.notices === 'work'),
};
const allowed = (c, w) => KIND_ALLOWED[c?.kind || 'ordinary'](w, c || {});

export function anomalies(s, { now, y = false, grace = 10 } = {}) {
  // gating_unknown: never raised since X1 (a store with no charter has the default purpose, not an unknown one); kept, null,
  // for the readers of the field
  const out = { merged_not_archived: [], ready_waiting: [], open_no_session: [], over_slots: null, outside_charter: [], scope_vs_charter: [], stale_slots: [], gating_unknown: null };
  // merged-not-archived (finding (b), structural since PR 6): the archive the MERGE transition owes (s.archive_owed, `on:
  // merge`) — never merged_at||closed_at, so a CLOSED job never reads as merged. The archive a close owes is owed (owed's
  // 'archive' act) but is not this anomaly. Only a session the store knows and has not archived is a lapse: a job with no
  // session, or one whose session was never recorded (the jobs imported from GitHub carry none), is history the store cannot
  // archive, not a lapse — the orchestration owes no archive for it, or HOLDs it (stale-slot, below) (the owner's "Decision: as
  // recommended", 4 Dec 2026; process/research/panel-staleness-04dec.md).
  for (const a of Object.values(s.archive_owed || {})) {
    if (a.on !== 'merge' || a.held || !a.session || !s.sessions[a.session] || s.sessions[a.session].archived) continue;
    if (mins(a.at, now) >= grace) out.merged_not_archived.push({ pr: a.pr, module: a.module, ended: a.at, for_min: mins(a.at, now), session: a.session });
  }
  for (const j of Object.values(s.jobs)) {
    if (j.state === 'open') {
      if (!j.session && mins(j.opened.at, now) >= grace) out.open_no_session.push({ pr: j.pr, module: j.module, label: j.label, opened: j.opened.at, for_min: mins(j.opened.at, now) });
      else if (j.session && s.sessions[j.session]?.archived) out.open_no_session.push({ pr: j.pr, module: j.module, opened: j.opened.at, why: `its session ${j.session} was archived at ${s.sessions[j.session].archived}` });
      if (s.charter && !allowed(s.charter, { kind: j.kind === 'conversion' ? 'conversion' : j.kind })) out.outside_charter.push({ pr: j.pr, module: j.module, kind: j.kind, charter: s.charter.kind });
    }
  }
  for (const r of mergeQueue(s, { now, y }).ready) {
    if (r.verdict === 'held') continue; // held by the owner's stop: the wait is expected, not a stuck job (R4.1; finding (d))
    if (r.verdict !== 'merges') out.ready_waiting.push({ pr: r.pr, module: r.module, ready_since: r.ready_since, waited_min: r.waited_min, verdict: r.verdict, held_by: r.holders.map((h) => `${h.module}${h.pr != null && !String(h.pr).includes('@') ? ` (${h.pr})` : ''}${y ? ` [${h.under_y}]` : ''}`) });
    // A ready job that nothing holds is not an anomaly while the owner's stop stands: the stop gates its merge, so the wait
    // is expected, not a stuck job. (The stop reaches this view through the state the dashboard threads in; R4.1.)
    // Its wait unheld is counted from when its last holder went (mergeQueue's free_since), not from its pass: until then the
    // queue said it waits, and merge refused it.
    else if (!haltOf(s) && r.free_min >= grace) out.ready_waiting.push({ pr: r.pr, module: r.module, ready_since: r.ready_since, waited_min: r.waited_min, verdict: 'nothing holds it; not merged', held_by: [], free_since: r.free_since, free_min: r.free_min, ...(r.held_until ? { held_until: r.held_until } : {}) });
  }
  const occ = occupancy(s).filter((h) => !h.freed);
  if (s.slots) {
    const n = occ.length;
    if (n > s.slots.number) out.over_slots = { in_use: n, number: s.slots.number };
  }
  // flag(stale-slot) (finding (e)): a session named but absent from the store — the archive its job's terminal transition owes is
  // HELD, and a slot its open job holds cannot be reconciled (kept, fail-safe). session.liveness or the session facts lift it.
  for (const a of Object.values(s.archive_owed || {})) if (a.held) out.stale_slots.push({ pr: a.pr, module: a.module, session: a.session, why: `the ${a.on} owes an archive of ${a.session}, which the store does not know; held` });
  for (const h of occ) if (h.stale) out.stale_slots.push({ pr: h.pr, module: h.module, session: h.session, why: `its slot is counted, but its session ${h.session} is not known to the store` });
  if (s.charter) for (const w of s.scope_log.filter((x) => ms(x.at) > ms(s.charter.at))) out.scope_vs_charter.push({ at: w.at, by: w.by, widened: w.what || (w.modules || []).join(', '), charter: `${s.charter.kind}${s.charter.n ? ` ${s.charter.n}` : ''}: "${s.charter.words}"` });
  return out;
}

// The next conversion to pick, given the module order, which modules are converted, the open jobs and the slots — a display for
// the brief and the dashboard, not the authoritative pick. On the state-service backend the authoritative next job is chosen by
// the tool (tool/lib/round.mjs chooseNext/workOf), which reads the repo: a converted module's work (unmet requirements, flaws,
// notices) needs the code and the uses files the store does not hold, so this view names only conversions, which the store can
// see (converted-ness + order). The charter is surfaced for the display; the tool applies it as the gate. "Cannot say" where the
// order or a module's conversion is not recorded.
// PR 6: a module's conversion is waiting where its build_state is needs-conversion (and no job is open on it); the slots in use
// are the reconciled occupancy (s.slot_holders + liveness). Every declared module carries a build_state, so "whether it is
// converted is not recorded" no longer arises for one.
// PR 5: the halt (the stop record, folded) is read here as everywhere. `charter.fed` says whether the store holds a charter;
// where it does not, the default purpose stands (ordinary, X1) — the tool's next-job reads `charter` from this view and gates
// the pick by it (round.mjs charterAllows); it holds only where this view cannot be read (decision 6).
export function next(s, { now } = {}) {
  const c = s.charter || DEFAULT_CHARTER;
  const base = { charter: { kind: c.kind, n: c.n ?? null, words: c.words, notices: c.notices ?? 'hold', fed: !!s.charter } };
  const res = (x) => ({ ...base, ...x });
  const halt = haltOf(s);
  if (halt) return res({ next: null, why: `the owner's stop stands: "${halt.words}"` });
  const mods = Object.entries(s.modules).map(([name, m]) => ({ name, ...m }));
  const known = mods.filter((m) => m.order != null).sort((a, b) => a.order - b.order);
  const unordered = mods.filter((m) => m.order == null).map((m) => m.name);
  const open = new Set(openJobs(s).map((j) => j.module));
  // a module still owes its conversion at needs-conversion; one holding an open job is in hand (its open-job state, or, for a job
  // the machine does not track, the open pr itself)
  const inHand = (m) => open.has(m.name) || OPEN_JOB_STATES.has(m.build_state);
  let scope = known;
  if (c.kind === 'first-n') {
    scope = known.slice(0, c.n || 0);
    if (scope.length < (c.n || 0)) return res({ next: null, why: `the charter names the first ${c.n} modules; only ${scope.length} have a recorded order` });
    if (scope.every((m) => m.build_state !== 'needs-conversion' && !inHand(m))) {
      return res({ next: null, why: `the charter is done: its words were "${c.words}"; nothing more is given until the owner sets a new charter` });
    }
  }
  const work = [];
  for (const m of scope) {
    if (inHand(m)) continue;
    if (m.build_state == null) { work.push({ module: m.name, unknown: 'its build state is not recorded' }); continue; }
    if (m.build_state === 'needs-conversion') work.push({ module: m.name, kind: 'conversion' });
    // a converted module's work is the tool's to pick (it reads the repo); this view names no converted-module work.
  }
  const first = work[0];
  if (c.kind !== 'first-n' && unordered.length) return res({ next: null, why: `cannot say: the module order is not recorded for ${unordered.length} module(s): ${unordered.slice(0, 8).join(', ')}${unordered.length > 8 ? ', ...' : ''}`, candidates: work.slice(0, 5) });
  if (!first) return res({ next: null, why: `${!s.charter ? 'no charter recorded: ' : ''}no conversion is waiting; next-job (the tool) chooses a converted module's work from the repo` });
  if (first.unknown) return res({ next: null, why: `cannot say: ${first.module}: ${first.unknown}` });
  if (s.slots) {
    const number = s.slots.number;
    const { running, finished } = splitOcc(occupancy(s));
    const walks = Object.values(s.sessions || {}).filter((v) => !v.archived && !v.ended && isWalk(v)).length;
    const active = running + walks;
    const cap = combinedCap(number);
    if (number != null && active >= number) return res({ next: null, why: `no free slot (${active} running of ${number})`, would_be: first });
    if (cap != null && active + finished >= cap) return res({ next: null, why: `the finished-but-unmerged pile holds the cap (${active + finished} open of a cap of ${cap}, number ${number}); a merge frees it`, would_be: first });
  }
  return res({ next: first, why: `${!s.charter ? 'no charter recorded: ' : ''}the earliest conversion${s.charter ? ` the charter (${c.kind}) allows` : ''}, earliest first` });
}

// What a session still owes: archives of the sessions it started whose jobs ended, merges no longer waiting (ARCH), a test run
// after a notice (a job). PR 6: each is the orchestration's own record, not a field-combination — the archive the terminal
// transition (merge or close) owes (s.archive_owed; none for a job naming no session, the 4 Dec decision; `held` where its
// session is unknown to the store), the merge queue's ready jobs, and an open job's unanswered notice (its module's
// notice_open). Who owes it is the job's history: its starter (the archive), else ARCH. A merge's notice is written by the
// merge itself, so none is owed.
export function owed(s, { session, now, y = false } = {}) {
  const role = s.sessions[session]?.role || null;
  const isArch = role === 'arch';
  const out = [];
  const mine = (who) => who === session || (isArch && !who);
  for (const a of Object.values(s.archive_owed || {})) {
    const j = s.jobs[String(a.pr)];
    if (mine(j ? (j.started_by || null) : null)) out.push({ act: 'archive', pr: a.pr, session: a.session, since: a.at, on: a.on, ...(a.held ? { held: true } : {}) });
  }
  // a merge whose notice is not written: its merger (else ARCH) runs `p4 merge <n>` again, which writes it
  for (const j of Object.values(s.jobs)) if (j.state === 'merged' && j.notice === 'unwritten' && mine(j.merged_by || null)) out.push({ act: 'notice', pr: j.pr, why: `its notice is not written: run p4 merge ${j.pr} again` });
  for (const j of openJobs(s).filter((x) => x.session === session)) {
    const m = s.modules[j.module];
    const js = jobStatus(s, j);
    const unanswered = js.tracked ? !!(m && m.notice_open) : (!js.ready_since && !!j.notice_at);
    if (unanswered) out.push({ act: 'test again', pr: j.pr, why: standing(j).why || 'a notice reached it after its tests; it runs them again' });
  }
  // Merges are owed only while the process runs: under the owner's halt the merge queue holds them ('held'), so none is listed
  // as owed (finding (d)); they are counted apart so ARCH sees what the stop is holding.
  const q = isArch ? mergeQueue(s, { now, y }) : null;
  if (q) for (const r of q.ready.filter((x) => x.verdict === 'merges')) out.push({ act: 'merge', pr: r.pr, why: `ready since ${r.ready_since}; nothing holds it${y ? ' under rule Y' : ''}` });
  const halt = haltOf(s);
  const held = q ? q.ready.filter((x) => x.verdict === 'held').map((r) => ({ act: 'merge', pr: r.pr, why: `held by the owner's stop: "${halt.words}"` })) : [];
  return { session, role, stop: halt ? halt.words : null, owed: out, ...(held.length ? { held_by_stop: held } : {}) };
}

// The job ledger (Stage D, F1): each job's stage times, folded from its own lifecycle events. A view/report — it stores
// and binds nothing. Times are whole minutes on the service's clock; a stage not yet reached is null, and `now` bounds the
// running stages of open jobs (left null where no now is given). The medians summarise only the jobs that reached a stage.
export function ledger(s, { now = null } = {}) {
  const row = (j) => {
    const opened = j.opened.at;
    const firstTest = j.tests[0]?.at || null;
    const passes = j.tests.filter((t) => t.passed).length;
    const ready = standing(j).since;
    const ended = j.merged_at || j.closed_at || null;
    const upto = ended || now;
    return {
      pr: j.pr, module: j.module, kind: j.kind, state: j.state, session: j.session || null,
      opened, runs: j.tests.length, passes, fails: j.tests.length - passes,
      to_first_test_min: firstTest ? mins(opened, firstTest) : null,
      ready_since: ready, to_ready_min: ready ? mins(opened, ready) : null,
      ended, end_state: j.merged_at ? 'merged' : j.closed_at ? 'closed' : j.state,
      ready_to_end_min: ready && ended ? mins(ready, ended) : null,
      total_min: upto ? mins(opened, upto) : null,
      blocked: j.blocked ? { by: j.blocked.by, why: j.blocked.why, since: j.blocked.at, for_min: now ? mins(j.blocked.at, now) : null } : null,
    };
  };
  const jobs = Object.values(s.jobs).map(row).sort((a, b) => ms(a.opened) - ms(b.opened));
  const done = jobs.filter((j) => j.ended);
  // PR 10: the round the store knows (s.round, folded from the round record) scopes a "this round" window — the jobs that ended
  // at/after its start — additive to the to-date totals; null where the store has recorded no round.
  const r = s.round && s.round.since ? s.round : null;
  const inRound = (j) => !!(r && j.ended && ms(j.ended) >= ms(r.since));
  const med = (xs) => { const v = xs.filter((x) => x != null).sort((a, b) => a - b); return v.length ? v[Math.floor((v.length - 1) / 2)] : null; };
  return {
    now,
    totals: {
      jobs: jobs.length + (s.gone?.merged ?? 0) + (s.gone?.closed ?? 0),
      open: jobs.filter((j) => j.state === 'open').length,
      // (with the ended jobs whose rows went: reducer.mjs endJobRow counts them)
      merged: jobs.filter((j) => j.state === 'merged').length + (s.gone?.merged ?? 0),
      closed: jobs.filter((j) => j.state === 'closed').length + (s.gone?.closed ?? 0),
      blocked: jobs.filter((j) => j.blocked).length,
      median_to_ready_min: med(jobs.map((j) => j.to_ready_min)),
      median_ready_to_end_min: med(done.map((j) => j.ready_to_end_min)),
      median_total_min: med(done.map((j) => j.total_min)),
    },
    round: r ? { tranche: r.tranche ?? null, round: r.round ?? null, since: r.since, merged: jobs.filter((j) => inRound(j) && j.end_state === 'merged').length + (r.gone?.merged ?? 0), closed: jobs.filter((j) => inRound(j) && j.end_state === 'closed').length + (r.gone?.closed ?? 0) } : null,
    jobs,
  };
}

// The standard session names (design part 4 §11): a role session "<product> <role> #<gen>" (the role word ROOT/watcher/ARCH/
// coordinator), PROCESS "PROCESS #<gen>", a job "<product> <module> #<n>" (module lowercase), a walk "<product> walk #<n>".
// A role word tells a role session from a job or a lane; a job session is known for certain from the job mirror (its session
// is linked), so statuses resolves jobs by the mirror and roles by the role words, which never collide.
const ROLE_WORDS = new Set(['root', 'watcher', 'arch', 'coordinator', 'process']);
function roleOf(x) {
  if (x.role && ROLE_WORDS.has(String(x.role).toLowerCase())) {
    const m = String(x.title || '').match(/ #(\d+)$/);
    return { role: String(x.role).toLowerCase(), gen: m ? Number(m[1]) : null };
  }
  const t = String(x.title || '').trim();
  let m = t.match(/^PROCESS #(\d+)$/i);
  if (m) return { role: 'process', gen: Number(m[1]) };
  m = t.match(/ (\S+) #(\d+)$/);
  if (m && ROLE_WORDS.has(m[1].toLowerCase())) return { role: m[1].toLowerCase(), gen: Number(m[2]) };
  return null;
}
const isWalk = (x) => / walk #\d+$/.test(String(x.title || ''));

// Statuses from the tool (C4; Stage D): role→session resolution, generations, and slot/session counts, all derived from the
// session facts the store holds (fed by `sessions --from`/import) and the live job mirror — never from a session's memory. A
// pure view/report; it stores and binds nothing. It resolves a standing role to its live session by the naming convention,
// flags a conflict where more than one live session claims a role, gives each role's highest generation seen (archived
// sessions included), and counts the slots in use (open jobs not blocked plus live walking sessions, design part 2 §5).
// The slot number is the standing-notes record's latest `slot-number` note where the worker passes that record in (`notes`),
// as the dashboard reads it; the store has no slots.set event source, so the event-derived s.slots is only the fallback.
export function statuses(s, { now = null, notes = null } = {}) {
  // Reconciled-live (finding (e)): a session reconciled as ended (session.liveness live:false) is no longer live, as an archived
  // one is not — it claims no role and holds no slot.
  const live = Object.entries(s.sessions).filter(([, v]) => !v.archived && !v.ended).map(([id, v]) => ({ id, ...v }));
  const jobSessions = new Set(Object.values(s.jobs).filter((j) => j.state === 'open' && j.session).map((j) => j.session));
  const gen = {};
  for (const v of Object.values(s.sessions)) { const r = roleOf(v); if (r && r.gen != null) gen[r.role] = Math.max(gen[r.role] || 0, r.gen); }
  const claims = {};
  for (const x of live) {
    if (jobSessions.has(x.id)) continue; // a job session is resolved as a job, not a role
    const r = roleOf(x);
    if (r) (claims[r.role] ||= []).push({ session: x.id, title: x.title || null, gen: r.gen, by: x.by || null, created: x.created || null });
  }
  const roles = {};
  for (const [role, list] of Object.entries(claims)) {
    list.sort((a, b) => (b.gen || 0) - (a.gen || 0));
    roles[role] = { session: list[0].session, title: list[0].title, generation: gen[role] ?? list[0].gen ?? null, conflict: list.length > 1 ? list.map((x) => x.session) : null };
  }
  const liveWalks = live.filter(isWalk);
  const open = openJobs(s);
  const notBlocked = open.filter((j) => !jobStatus(s, j).blocked);
  // Slot occupancy (PR 6: the slot follows the build_state, s.slot_holders) counts only reconciled-live sessions: a holder whose
  // session ended/was archived frees its slot; one whose session is named but unknown to the store keeps it (fail-safe), stale.
  const occ = occupancy(s);
  const occupying = occ.filter((h) => !h.freed);
  const { running, finished } = splitOcc(occ);
  const active = running + liveWalks.length;
  const inUse = active;
  const jobCount = live.filter((x) => jobSessions.has(x.id)).length;
  const roleCount = Object.values(roles).reduce((n, r) => n + (r.conflict ? r.conflict.length : 1), 0);
  return {
    now, roles, generations: gen,
    slots: slotsOf(slotNumberFromNotes(notes) ?? s.slots?.number ?? null, active, finished),
    counts: {
      live_sessions: live.length, role_sessions: roleCount, job_sessions: jobCount, walk_sessions: liveWalks.length,
      other_sessions: live.length - roleCount - jobCount - liveWalks.length,
      open_jobs: open.length, open_jobs_not_blocked: notBlocked.length, blocked_jobs: open.length - notBlocked.length,
      slots_freed_by_session_end: occ.filter((h) => h.freed).length,
      stale_slots: occupying.filter((h) => h.stale).length,
    },
  };
}

// The standing roles as the roles RECORD names them (the shared-state `roles` record, ROOT's single-writer authority;
// design part 4 §4). statuses() infers holders from the session-fact log, which keeps sessions ended at refreshes and account
// switches unarchived, so it names old holders with conflicts that do not exist; the record does not. Each role key the
// record holds (root, watcher, arch, coordinator, process) maps to its session: a plain session id, or an object carrying
// session/id/address. The title and generation come from the session fact for that session where one exists (the record may
// carry its own generation); otherwise only the session id is known. A role the record leaves empty ('none', null) is shown
// with no session. Never a conflict: the record names one holder per role. Null record → no roles. A pure view.
const NO_HOLDER = new Set(['', 'none', 'null', '-', '—']);
export function rolesFromRecord(s, record) {
  const data = record && typeof record === 'object' && !Array.isArray(record) ? record : null;
  const out = {};
  if (!data) return out;
  for (const [key, v] of Object.entries(data)) {
    const role = String(key).toLowerCase();
    if (!ROLE_WORDS.has(role)) continue;
    const raw = v && typeof v === 'object' ? (v.session ?? v.id ?? v.address ?? null) : v;
    const id = raw == null || NO_HOLDER.has(String(raw).trim().toLowerCase()) ? null : String(raw).trim();
    const fact = id ? s.sessions?.[id] : null;
    const factRole = fact ? roleOf(fact) : null;
    const recGen = v && typeof v === 'object' ? Number(v.generation ?? v.gen) : NaN;
    out[role] = {
      session: id,
      title: fact?.title || null,
      generation: factRole?.gen ?? (Number.isFinite(recGen) ? recGen : null),
      conflict: null,
      source: 'record',
    };
  }
  return out;
}

// The build plan of purposes the store holds (null when none): the current purpose, the purposes still ahead (next) and those
// already past (done). Each entry carries the purpose's kind, name, focus, condition and n; the current one its index too. A
// pure view — it stores nothing. The current purpose drives the charter (gating reads the charter unchanged), so this is the
// display of the plan behind the focus, not a new gate. Current is null once the plan is exhausted (current at/after the end).
export function planView(s) {
  if (!s.plan) return null;
  const purposes = s.plan.purposes || [];
  const cur = s.plan.current;
  const face = (p) => ({ kind: p.kind, name: p.name, focus: p.focus ?? null, condition: p.condition ?? null, n: p.n ?? null });
  return {
    current: purposes[cur] ? { index: cur, ...face(purposes[cur]) } : null,
    next: purposes.slice(cur + 1).map(face),
    done: purposes.slice(0, Math.max(0, cur)).map(face),
  };
}

// How far the current conversion purpose has got (null when it is not measurable): for a conversions-only or first-n charter,
// the modules the charter scopes (all ordered modules, or the first n) and how many are converted, with the current purpose's
// name. A conversion purpose completes when every scoped module is converted, so converted-of-total is its honest progress —
// the count the panel needs to say "how many of the plan's jobs are done". `in_progress` and `blocked` break down the rest by
// their open job (a module with an open conversion job, or one whose open job is blocked); `not_started` is the remainder with
// no open job. A pure view: it reads the modules and jobs the store already holds and stores nothing. Null for an ordinary
// charter (its completion is not module-conversion, so a converted count would misread as progress) or with no ordered modules.
export function planProgress(s) {
  const c = s.charter;
  if (!c || (c.kind !== 'conversions-only' && c.kind !== 'first-n')) return null;
  const known = Object.entries(s.modules).map(([name, m]) => ({ name, ...m })).filter((m) => m.order != null).sort((a, b) => a.order - b.order);
  const scope = c.kind === 'first-n' ? known.slice(0, c.n || 0) : known;
  if (!scope.length) return null;
  // PR 6: in progress / blocked are read off build_state — a module not yet converted whose conversion is in hand (in-progress
  // or ready-to-merge), and one whose job is blocked on a provider; `converted` is the module's declared/merged converted fact.
  const converted = scope.filter((m) => m.converted === true).length;
  const inProgress = scope.filter((m) => m.converted !== true && SLOT_STATES.has(m.build_state)).length;
  const blocked = scope.filter((m) => m.build_state === 'blocked-provider').length;
  const purpose = s.plan && s.plan.purposes ? (s.plan.purposes[s.plan.current] || null) : null;
  return {
    purpose: purpose ? purpose.name : null,
    kind: c.kind,
    total: scope.length,
    converted,
    in_progress: inProgress,
    blocked,
    not_started: Math.max(0, scope.length - converted - inProgress - blocked),
  };
}

// The dashboard (D1; Stage D): the control panel's display half, composing the read-only views the store already derives onto
// one object for the coordinator to render (design part 4 §1: the coordinator renders, the tool derives). It binds nothing and
// is a new gate nowhere. The tranche and round identifiers come from the round record, which the worker reads from its records
// table and passes in as `round` (they are the store's current values, not folded to an --asof time). The build plan of
// purposes (`plan`) is the store's; the current focus (charter) follows the current purpose, so both are shown.
// The current slot number from a standing-notes record ({ notes: [...] } or a bare array): the latest `slot-number` note by
// `written`, or null where none. The owner's stop and the slot number live in the shared-state RECORDS, not in events.
function slotsOf(number, active, finished = 0) {
  const combined = active + finished;
  if (number == null) return { number: null, cap: null, in_use: active, running: active, finished, combined, free: null };
  const cap = combinedCap(number);
  const free = Math.max(0, Math.min(number - active, cap - combined));
  return { number, cap, in_use: active, running: active, finished, combined, free };
}

function slotNumberFromNotes(notes) {
  const list = Array.isArray(notes?.notes) ? notes.notes : Array.isArray(notes) ? notes : null;
  if (!list) return null;
  const slot = list.filter((n) => n && n.kind === 'slot-number').sort((a, b) => String(b.written).localeCompare(String(a.written)))[0];
  const n = slot ? Number(slot.number) : NaN;
  return Number.isFinite(n) ? n : null;
}

// The owner's pending scheduled stop at a round's end (a `stop-after-round` standing note; design part 4 §10): the latest one
// by `written`, or null where none. Surfaced so the panel can show it and offer the surface-and-type switch.
function roundStopFromNotes(notes) {
  const list = Array.isArray(notes?.notes) ? notes.notes : Array.isArray(notes) ? notes : null;
  if (!list) return null;
  const n = list.filter((x) => x && x.kind === 'stop-after-round' && Number.isInteger(Number(x.round))).sort((a, b) => String(b.written).localeCompare(String(a.written)))[0];
  return n ? { round: Number(n.round), words: n.words || null } : null;
}

// The owner's pending scheduled stop at the end of the current purpose (a `stop-after-purpose` standing note; design part 4 §10,
// the owner's word 3 Dec): the latest one by `written`, or null where none. The tool arms it when the plan advances past the
// purpose it was set on. Surfaced so the panel can show it and offer the switch.
function purposeStopFromNotes(notes) {
  const list = Array.isArray(notes?.notes) ? notes.notes : Array.isArray(notes) ? notes : null;
  if (!list) return null;
  const n = list.filter((x) => x && x.kind === 'stop-after-purpose').sort((a, b) => String(b.written).localeCompare(String(a.written)))[0];
  return n ? { purpose: n.purpose || null, words: n.words || null } : null;
}

// The owner's stop as the views should read it: the `stop` RECORD where the worker passes it (the store has no stop.set event
// source), else the event-derived s.stop. R4.1: because there is no stop.set event, s.stop is null even while the owner's stop
// (the record) stands, so the derived views would otherwise show work proceeding under a halt — a `next` module, an un-held
// ready job flagged as stuck. This threads the record stop into the state the views read. `sv` is that state, `stopInfo` the
// stop's words and time (null while running). The dashboard and the anomalies route both use it, so the panel's anomaly tile
// (the dashboard's counts) and its "show" list (the anomalies route) agree while halted.
// v11 (PR 5): the reducer now folds the stop record into s.stop itself, so every view — and an --asof read — already reads the one
// halt; a record passed here is the same source (the worker reads the records table the fold wrote) and, where given, decides.
export function withStop(s, stop = null) {
  const stopped = stop ? !!stop.stopped : !!s.stop;
  const stopInfo = stopped
    ? (stop ? { words: stop.words || '', at: stop.since || stop.at || null } : { words: s.stop.words, at: s.stop.at })
    : null;
  const sv = stopped && !s.stop ? { ...s, stop: { words: stopInfo.words, at: stopInfo.at } } : (!stopped && s.stop ? { ...s, stop: null } : s);
  return { sv, stopped, stopInfo };
}

export function dashboard(s, { now = null, y = false, round = null, stop = null, notes = null, roles: rolesRecord } = {}) {
  // The owner's stop and the slot number live in the shared-state RECORDS (written by `state write stop`/`standing-notes`),
  // not in events — the store has no stop.set/slots.set event source — so the worker reads them from the records table and
  // passes them in, the same way `round` is. Where no record is passed (older callers, tests), the event-derived state is
  // the fallback. The dashboard must never show the process working while it is halted (R4.1; withStop).
  // Roles: the worker passes the `roles` RECORD (null where none is written), and the standing roles are resolved from it
  // (rolesFromRecord) — the record is the authority; the session-fact inference (statuses) names old holders with false
  // conflicts. Only a caller that passes no `roles` at all (older callers, tests) falls back to the inferred roles.
  const { sv, stopped, stopInfo } = withStop(s, stop);
  const st = statuses(sv, { now });
  const fromRecord = rolesRecord !== undefined;
  const roles = fromRecord ? rolesFromRecord(sv, rolesRecord) : st.roles;
  const q = mergeQueue(sv, { now, y });
  const n = next(sv, { now });
  const a = anomalies(sv, { now, y });
  const l = ledger(sv, { now });
  const open = openJobs(sv);
  const slotNumber = slotNumberFromNotes(notes);
  const slots = slotNumber != null
    ? { number: slotNumber, in_use: st.slots.in_use, free: Math.max(0, slotNumber - st.slots.in_use) }
    : st.slots;
  // R4.4: the "this round" counts must reflect the current round, not the whole log. The store has no round concept of its
  // own (a job carries no round number), so a round boundary can only come from the round record ARCH writes. Where it marks
  // the round's start (`round.since`, an ISO time), scope the terminal counts to jobs that ended at/after it (window 'round').
  // Where it does not, the store cannot attribute a job to a round, so the counts are to date and say so (window 'overall')
  // — honest in both states, and precise once ARCH stamps the round's start. Open jobs are the live work either way.
  // PR 10: where the record passed in marks no start, the round the store folded (s.round, from the same record) scopes it.
  const roundSince = round?.since || round?.scope?.since || s.round?.since || null;
  const atOrAfter = (t) => !roundSince || (t ? ms(t) >= ms(roundSince) : false);
  // (with the ended jobs whose rows went in the round the store holds, where it is the round named)
  const gone = roundSince && s.round?.since === roundSince ? s.round.gone : null;
  const windowMerged = roundSince ? Object.values(sv.jobs).filter((j) => j.state === 'merged' && atOrAfter(j.merged_at)).length + (gone?.merged ?? 0) : l.totals.merged;
  const windowClosed = roundSince ? Object.values(sv.jobs).filter((j) => j.state === 'closed' && atOrAfter(j.closed_at)).length + (gone?.closed ?? 0) : l.totals.closed;
  // R4.3: which store-only facts have been fed. The import carries only what GitHub holds (R2.1); the build plan and the
  // charter are store-only, re-established after a bring-up by ARCH (plan set / charter set). The roles are fed by the roles
  // record (ROOT writes it; the import carries it) or, for a caller passing no record, by the session facts (sessions --from).
  // A feed that is absent while the store already has events means "not fed yet" — distinct from a store that is genuinely
  // empty — so the panel can say so and name what feeds it, instead of a bare empty state (R4.3).
  const feeds = { any: sv.seq > 0, plan: s.plan != null, charter: s.charter != null, roles: Object.keys(roles).length > 0 };
  return {
    now,
    running: !stopped,
    stop: stopInfo,
    tranche: round?.scope?.tranche ?? round?.tranche ?? s.round?.tranche ?? null,
    round: round?.round ?? s.round?.round ?? null,
    focus: s.charter ? { kind: s.charter.kind, n: s.charter.n ?? null, words: s.charter.words } : null,
    gating: 'known', // never 'unknown' since X1 (above); kept for its readers
    plan: planView(s),
    plan_progress: planProgress(s),
    feeds,
    round_stop: roundStopFromNotes(notes),
    purpose_stop: purposeStopFromNotes(notes),
    slots,
    jobs: {
      open: open.length,
      // ready: nothing but (at most) the owner's halt holds it; held_by_stop: those the halt holds (finding (d))
      ready: q.ready.filter((r) => r.verdict === 'merges' || r.verdict === 'held').length,
      waiting: q.ready.filter((r) => r.verdict !== 'merges' && r.verdict !== 'held').length,
      held_by_stop: q.ready.filter((r) => r.verdict === 'held').length,
      blocked: open.filter((j) => jobStatus(sv, j).blocked).length, // PR 6: blocked-provider (the build_state)
      merged: windowMerged,
      closed: windowClosed,
      window: roundSince ? 'round' : 'overall',
      since: roundSince,
      next: n.next ? { module: n.next.module, kind: n.next.kind } : null,
      next_why: n.next ? null : n.why,
    },
    roles,
    roles_source: fromRecord ? 'record' : 'sessions',
    anomaly_counts: Object.fromEntries(Object.entries(a).map(([k, v]) => [k, Array.isArray(v) ? v.length : v ? 1 : 0])),
    words_recorded: s.words.length,
    latest_words: s.words.slice(-3).reverse().map((w) => ({ at: w.at, marked: w.marked, text: w.text })),
  };
}

// A role's brief: what it needs now, bounded to `max` bytes; lists are cut, with the count left out, to fit.
export function brief(s, { role = 'arch', session = null, now, y = false, max = 8000 } = {}) {
  const a = anomalies(s, { now, y });
  const q = mergeQueue(s, { now, y });
  const n = next(s, { now });
  const o = session ? owed(s, { session, now, y }) : null;
  const render = (k) => {
    const cut = (list, f) => [...list.slice(0, k).map(f), ...(list.length > k ? [`  (+${list.length - k} more)`] : [])];
    const L = [`# brief: ${role}${session ? ` ${session}` : ''}, as of ${now} (event ${s.seq})`];
    L.push(s.charter ? `charter (${s.charter.kind}${s.charter.n ? ` ${s.charter.n}` : ''}), the owner's words exactly: "${s.charter.words}"` : 'charter: none recorded — the default purpose stands (ordinary: unmet requirements, flaws and notices)');
    const halt = haltOf(s);
    L.push(halt ? `STOP: "${halt.words}" (${halt.at})` : 'stop: none');
    if (role === 'arch' || role === 'coordinator') {
      L.push(`next conversion: ${n.next ? `${n.next.module} (${n.next.kind})` : n.why}`);
      L.push(`merge queue (rule Y ${y ? 'on' : 'off'}): ${q.ready.length} ready${q.halt ? '; every merge held by the owner\'s stop' : ''}`, ...cut(q.ready, (r) => `  ${r.module} (${r.pr}): ${r.verdict}, ready ${r.waited_min} min${r.holders.length ? `; held by ${r.holders.map((h) => h.module).join(', ')}` : ''}${r.held_until ? `; held by ${r.held_until.module} (${r.held_until.pr}) until it ${r.held_until.how === 'blocked' ? 'was blocked' : r.held_until.how} at ${r.held_until.until}, free ${r.free_min} min` : ''}`));
      L.push(`anomalies: ${Object.entries(a).map(([key, v]) => `${key} ${Array.isArray(v) ? v.length : v ? 1 : 0}`).join(', ')}`);
      for (const key of ['ready_waiting', 'merged_not_archived', 'open_no_session', 'outside_charter', 'scope_vs_charter']) if (a[key].length) L.push(`  ${key}:`, ...cut(a[key], (x) => `    ${JSON.stringify(x)}`));
      if (a.over_slots) L.push(`  over_slots: ${a.over_slots.in_use} of ${a.over_slots.number}`);
      if (role === 'coordinator') L.push(`owner's words recorded: ${s.words.length}`, ...cut(s.words.slice().reverse(), (w) => `  ${w.at} ${w.marked ? '[marked]' : '[conversation]'} "${w.text}"`));
    }
    if (role === 'job') {
      const mine = Object.values(s.jobs).filter((j) => j.session === session);
      // PR 6: an open job reads its module's build_state; an ended one its terminal (history)
      L.push(...mine.map((j) => {
        if (j.state !== 'open') return `job ${j.module} (${j.pr}), ${j.kind}, ${j.state}`;
        const js = jobStatus(s, j);
        return `job ${j.module} (${j.pr}), ${j.kind}, ${js.build_state || 'untracked'}; ${js.ready_since ? `ready: its tests stand since ${js.ready_since}` : `not ready: ${js.why}`}`;
      }));
    }
    if (o) L.push(`owed by ${session}: ${o.owed.length}`, ...cut(o.owed, (x) => `  ${x.act} ${x.pr}${x.why ? `: ${x.why}` : ''}`));
    return L.join('\n');
  };
  let text;
  let k = 50;
  for (;;) {
    text = render(k);
    if (new TextEncoder().encode(text).length <= max || k === 0) break;
    k = Math.floor(k / 2);
  }
  const bytes = new TextEncoder().encode(text).length;
  return { bytes, list_cap: k, over_max: bytes > max, text };
}
