// The state a product's object keeps, and how each message changes it. Pure: (state, message) -> state, no clock, no I/O.
// The object keeps the state as small rows, each written when a message changes it (staterows.mjs). It keeps no log of the
// messages (process/decisions/store-use.md): a message sent again is known by the rows it would change (`repeated`), and a
// change to the meaning of what the state holds is a migration of its rows (REDUCER_VERSION), never a refold.
// Each declared module carries one `build_state`, moved only by the total transition function (transition.mjs), with the
// fields own_fail_count / reentry_pending / notice_open, and the facts its transitions are fed from (converted, signal_at,
// held_at). Each job row carries its own facts (opening, kind, session, runs, block, ready mark and head, end). The notices
// not yet dealt with are rows of their own (notices.mjs), written by the merge (`merge.recorded`) and deleted as each is dealt
// with. An ended job's row goes once nothing is owed on it; its module's row keeps the few ended jobs the DONE predicate, a
// late block's end and the merge queue read (`ended`), and the highest pull request of the module that ended (`done_pr`).
import { step } from './transition.mjs';
import { answerValid, backToWaiting, drop, noticeKey, noticesValid, onJob, putOnJob, waitingFor } from './notices.mjs';

export const REDUCER_VERSION = 19;

// The owner's words kept (the newest; the rest counted), and the scope widenings since the charter kept (the newest).
export const WORDS_CAP = 50;
export const SCOPE_CAP = 50;

export const KINDS = new Set([
  'module.declared', 'charter.set', 'stop.set', 'stop.lift', 'scope.widen', 'slots.set', 'owner.words',
  'plan.set', 'plan.advance',
  'job.opened', 'job.kind', 'job.starter', 'job.mergedby', 'job.session', 'job.tests', 'job.blocked', 'job.unblocked', 'job.merged', 'job.closed',
  // The store decides, part 2: a job's ready mark and its pull request's head, sent by the tool where they happen.
  'job.ready', 'job.head',
  'tranche.dropped',
  // the merge, recorded with the notices it writes (notices.mjs); a notice the tool's runner dealt with, or whose try failed
  'merge.recorded', 'notice.dealt', 'notice.failed',
  // Change-signal and structural facts the per-module machine reacts to (build-plan redesign, v9). They carry the module they
  // target; nothing emits them yet (the tool side and the orchestration that fans them land in later PRs), so adding them is
  // additive — the refold of an existing log never encounters one.
  'requirement.changed', 'test.evolved', 'walk.flaw', 'module.split', 'test.moved', 'iface.changed-by-job', 'providerref.changed',
  // The round boundary (v10). Usually DERIVED from the round record (record.put 'round'); an explicit event is accepted too.
  'round.advanced',
  'session.created', 'session.archived', 'record.put', 'hook.post_tool_use',
  // The session-liveness condition input (v11): {session, live} — the reconciliation of a session against its real liveness.
  'session.liveness',
  // The rich uses projection (v13), of before 6 Dec 2026: it folds to nothing.
  'uses.projected',
  // The targeted uses index (v15): a module's uses file at a commit as a header and bounded slices of rows; (v16) a set formed
  // from a change made current, written by the object itself once it has checked the set (never accepted from a writer).
  'uses.set', 'uses.slice', 'uses.current',
  // A branch's uses sets made current at its merge, dropped at its close, or a module with none on it (uses data out of GitHub).
  'uses.merged', 'uses.closed', 'uses.none',
  // The uses data in the store only (build step (ii), 9 Dec): one line's sets pointed at from another (current to `main` at a
  // tranche's merge into main; `main`'s to a drop branch), and the mark that the product's uses data has moved into the store.
  'uses.copy', 'uses.migrated',
  // The way back (U3): the mark taken away once every set has been written back as files (`state export --uses`) and those
  // committed, so the tool reads the files again. Additive: an earlier log never holds one, so no refold is needed.
  'uses.unmigrated',
  // An interface record, of before 14 Dec 2026: it folds to nothing.
  'iface.record',
]);

export const initial = () => ({
  v: REDUCER_VERSION, seq: 0, last_at: null,
  modules: {}, jobs: {}, sessions: {},
  charter: null, scope: [], stop: null, slots: null, words: [],
  plan: null,
  // v9 (build-plan redesign): the per-module machine's by-products, kept alongside the field-bag.
  meta_queue: {},     // job.kind/starter/session that arrived before their job.opened, by pr; applied on open
  pre_opened: {},     // lifecycle facts (tests/blocked/unblocked/merged/closed) that arrived before their job.opened, by pr
  // v10 (build-plan redesign PR 4): the orchestration layer's own state, fed by the merge transition's effects.
  round: null,        // the round the store knows: { tranche, round, since, at, resolved } (from the round record / round.advanced)
  frontier: null,     // the current plan's merge-frontier: { module, order, pr, at } — it and every earlier module are frozen
  slot_holders: {},   // module -> { pr, at }: the modules whose state holds a slot (in-progress / ready-to-merge)
  archive_owed: {},   // pr -> { pr, module, session, on: merge|close, at, held }: the archive the terminal transition owes
  // v15 (Decision C): module -> { commit, reader_version, blob, set, slices, rows, seq, at, complete: true }: the module's
  // current complete uses set (its rows are in the worker's SQL tables); and `${module}|${set}` -> the sets still arriving.
  uses_index: {},
  uses_pending: {},
  // the notices not yet dealt with (notices.mjs), by module|provider|pr
  notices: {},
});

const fx = (type, extra) => (extra ? { type, ...extra } : { type });

// A module's build_state fields, read as a plain bag for `step` and written back.
const fieldsOf = (m) => ({ own_fail_count: m.own_fail_count || 0, reentry_pending: !!m.reentry_pending, notice_open: !!m.notice_open });

// A job's session liveness as the store knows it (v11, finding (e)): 'archived' (its archive is recorded), 'ended' (a
// session.liveness {live:false} reconciled it as ended, not yet archived), 'live' (recorded, neither), 'none' (the job names no
// session — history the store cannot archive, not a lapse: the owner's 4 Dec decision), or null: a session named but ABSENT from
// the store — the transition HOLDs archive-session + flag(stale-slot), fail-safe.
export const livenessOf = (s, session) => {
  if (!session) return 'none';
  const v = s.sessions[session];
  if (!v) return null;
  return v.archived ? 'archived' : v.ended ? 'ended' : 'live';
};

// Does this job's recorded pass stand — its newest run passed, after every notice that reached it (the A.6 standing() edge)?
// Fed to a block's end (v12): the pass recorded before or during the block is what decides ready-to-merge once the block ends.
const passStands = (j) => {
  const last = j.tests[j.tests.length - 1];
  return !!(last && last.passed && !(j.notice_at && ms(j.notice_at) >= ms(last.at)));
};

// The store decides, part 2. A job is under the ready-mark and head facts' rule once its product's log holds one of them
// (s.marks), unless it was open, with a run recorded, when the rule switched on (legacy: it keeps the old rule until it ends).
export const marksOn = (s, j) => !!(s.marks && j && !j.legacy);
// Under that rule the recorded pass stands where the job is marked ready and its newest run at its current head passed after
// every notice that reached it. A run whose commit is not known (folded before the rule) counts as at the head, as before.
export function passStandsMarked(j) {
  if (!j.ready_at) return false;
  const at = (t) => !j.head || !t.commit || t.commit === j.head;
  const runs = j.tests.filter(at);
  const last = runs[runs.length - 1];
  return !!(last && last.passed && !(j.notice_at && ms(j.notice_at) >= ms(last.at)));
}
const standsFor = (s, j) => (marksOn(s, j) ? passStandsMarked(j) : passStands(j));
const markCond = (s, j) => (marksOn(s, j) ? { marks: true, pass_stands: passStandsMarked(j) } : {});
// The commit a test fact's run was at: its body's, or the first part of its key's run (jobevents.mjs testsInstance; the
// no-test answers `<sha>:none` and `<sha>:answered:<n>` too).
const RUN_COMMIT = /^import:job\.tests:[^:]+:([0-9a-f]{40,64})(?::|$)/;
const runCommit = (ev) => (typeof ev.body.commit === 'string' && ev.body.commit) || (RUN_COMMIT.exec(ev.key || '') || [])[1] || null;

const OPEN_JOB_STATES = new Set(['in-progress', 'ready-to-merge', 'blocked-provider', 'held-flaw']);

// Does the module have an open job OTHER than this pr? (the job.closed guard: close with other work left → needs-work.)
const hasOtherOpenWork = (s, module, pr) => Object.values(s.jobs).some((o) => o.module === module && String(o.pr) !== String(pr) && o.state === 'open');

const ms = (t) => Date.parse(t);
const SLOT_STATES = new Set(['in-progress', 'ready-to-merge']);
// The change-signals (re-entry reasons B/C of the adopted Done definition) the DONE predicate reads through `signal_at`.
// iface.changed-by-job is the module's OWN change, not a reason it needs work, so it is not one.
const SIGNALS = new Set(['notice.arrived', 'requirement.changed', 'test.evolved', 'walk.flaw', 'test.moved', 'providerref.changed']);

// A module's jobs, newest first (by opening time, then pr number).
// (with the ended jobs whose rows went that the module's row keeps: endJobRow)
const jobsOfModule = (s, module) => [...Object.values(s.jobs).filter((j) => j.module === module), ...(s.modules[module]?.ended || [])]
  .sort((a, b) => (ms(b.opened.at) - ms(a.opened.at)) || (Number(b.pr) - Number(a.pr)));

// The merge-frontier invariant: once a module merges, it and every earlier module are frozen for the CURRENT plan. A module
// whose order is not recorded cannot be placed against the frontier, so it is not treated as frozen (it re-enters the plan).
const beforeFrontier = (s, module) => {
  const f = s.frontier; const m = s.modules[module];
  return !!(f && f.order != null && m && m.order != null && m.order <= f.order);
};

// The adopted DONE / `settled` predicate (owner's marked word, 6 Dec), as far as the store can prove it. `evidence` is the
// GitHub path's verdict for the module where the round record carries one (its `finished` — the AS-IS settled; true/false),
// else null. Fail-safe: unproven ⇒ not done (the module stays in the plan).
//   (1) converted; (4) no unanswered notice; (6) no open job and no reentry_pending; no change-signal (B/C) the store recorded
//   after the module's newest job opened (a signal the job did not take up); then (2)/(5) requirements met / no open flaw and
//   (3) own tests pass: the round record's `finished` proves them, a `has work` verdict refutes them; with no verdict the store
//   proves (3) itself only by the module's newest job (other than a nothing-to-change close) having MERGED on a standing pass
//   (its run sent live by `p4 test`, or, for a module converted before the store held its runs, read from that job's test
//   record by `state import`/`reconcile` and kept on the ended job: job.tests).
// A `finished` verdict in a round record the store took AFTER the signal (`evidenceAt`, that record's event time, on the store's
// own clock as signal_at is) settles the question the signal raised: the tool wrote it from the facts after the signal, so the
// work the signal named is gone or out of the tranche's scope (a new tranche's round holds every requirement until ARCH writes
// its scope, and a narrowing removes what it took in; the tool tells a change of work as it happens: round.mjs
// requirementSignals). A `has work` verdict, a verdict as old as the signal or older, or none, leaves the signal refuting.
function doneOf(s, module, evidence = null, evidenceAt = null) {
  const m = s.modules[module];
  if (!m || !m.converted || m.notice_open || m.reentry_pending) return false;
  const jobs = jobsOfModule(s, module);
  if (jobs.some((j) => j.state === 'open')) return false;
  const newest = jobs[0] || null;
  const answered = evidence === true && evidenceAt != null && m.signal_at && ms(evidenceAt) > ms(m.signal_at);
  if (m.signal_at && (!newest || ms(m.signal_at) > ms(newest.opened.at)) && !answered) return false;
  if (evidence === false) return false;
  if (evidence === true) return true;
  const proof = jobs.find((j) => !(j.state === 'closed' && j.nothing_to_change));
  if (!proof || proof.state !== 'merged') return false;
  const last = proof.tests[proof.tests.length - 1];
  return !!(last && last.passed && !(proof.notice_at && ms(proof.notice_at) >= ms(last.at)));
}

// The round record's per-module verdicts (round open writes `modules: moduleStates(view)`): finished ⇒ true; has work / open /
// blocked ⇒ false; anything else (or absent) ⇒ no verdict.
function roundEvidence(modules) {
  const out = {};
  for (const e of Array.isArray(modules) ? modules : []) {
    if (!e || typeof e.module !== 'string') continue;
    out[e.module] = e.state === 'finished' ? true : ['has work', 'open', 'blocked'].includes(e.state) ? false : null;
  }
  return out;
}

// The orchestration layer (v10): consume a transition's effects across modules. Keyed on the transition that emitted them.
function consume(s, ev, module, pr, kind, res) {
  const m = s.modules[module];
  for (const e of res.effects || []) {
    if (e.type === 'freeze-frontier') {
      // freeze this module and every earlier one for the current plan: the frontier only advances within a round
      const o = m ? (m.order ?? null) : null;
      if (!s.frontier || (o != null && (s.frontier.order == null || o > s.frontier.order))) s.frontier = { module, order: o, pr: pr ?? null, at: ev.at };
    } else if (e.type === 'archive-session' && pr != null) {
      // the archive owed, keyed on the terminal transition (merge or close) — never merged_at||closed_at.
      const j = s.jobs[String(pr)];
      if (j) oweArchive(s, j, kind === 'job.merged' ? 'merge' : 'close', ev.at);
    }
  }
  // free-slot / take: the slot follows the slot-holding states (a free-slot effect always leaves one).
  if (m) {
    if (SLOT_STATES.has(m.build_state)) { if (!s.slot_holders[module]) s.slot_holders[module] = { pr: pr ?? null, at: ev.at }; }
    else delete s.slot_holders[module];
  }
}

// Record the archive a terminal transition owes. A session already archived owes nothing; a job with no session named is history
// the store cannot archive, not a lapse (the owner's "Decision: as recommended", 4 Dec — imported jobs carry none), so it is not
// listed; a session named but unknown to the store is owed but HELD (liveness absent; the machine flags stale-slot; PR 5).
function oweArchive(s, j, on, at) {
  const l = livenessOf(s, j.session);
  if (l === 'none' || l === 'archived') { delete s.archive_owed[String(j.pr)]; return; }
  s.archive_owed[String(j.pr)] = { pr: j.pr, module: j.module, session: j.session, on, at, held: l == null };
}

// A session's archive settles every archive owed for it; a session the store learns of lifts the hold on the archives owed for it.
function archived(s, session) {
  for (const [k, a] of Object.entries(s.archive_owed)) if (a.session === session) delete s.archive_owed[k];
}
function sessionKnown(s, session) {
  for (const a of Object.values(s.archive_owed)) if (a.session === session) a.held = false;
}

// The round boundary (v10): route EVERY declared module through round.advanced with its DONE predicate fed, then reset the
// frontier for the new plan. `id` is { tranche, round, since, modules }; a round record rewriting the round the store already
// knows (or an older one) is not a boundary. A bare round.advanced (no round number) advances the known round by one.
function roundBoundary(s, ev, id) {
  const cur = s.round;
  const tranche = id.tranche ?? (cur ? cur.tranche : null);
  let round = Number.isInteger(id.round) ? id.round : null;
  if (round != null && cur && cur.round != null && tranche === cur.tranche && round <= cur.round) return false;
  if (round == null) round = cur && cur.round != null && tranche === cur.tranche ? cur.round + 1 : 1;
  const evidence = roundEvidence(id.modules);
  const resolved = { settled: [], needs_work: [] };
  for (const name of Object.keys(s.modules)) {
    const m = s.modules[name];
    if (!m.build_state) continue;
    const res = routeStep(s, name, 'round.advanced', { tranche, round }, { done: doneOf(s, name, name in evidence ? evidence[name] : null, ev.at) }, ev, null);
    if (res && res.changed) (res.build_state === 'settled' ? resolved.settled : resolved.needs_work).push(name);
  }
  s.round = { tranche, round, since: id.since || ev.at, at: ev.at, resolved };
  s.frontier = null; // a new plan: nothing is frozen until its first merge
  return true;
}

// Route one event through the per-module machine for a DECLARED module, write back build_state + the three fields, and record
// the effects. A module that was never declared (module.declared) carries no build_state — the field-bag still folds for it,
// but the machine does not track it (and s.modules stays the declared-modules map the views' uses-known check reads).
function routeStep(s, module, kind, body, cond, ev, pr = null) {
  const m = s.modules[module];
  if (!m) return null;
  const res = step(m.build_state, fieldsOf(m), { kind, body }, cond);
  m.build_state = res.build_state;
  m.own_fail_count = res.fields.own_fail_count;
  m.reentry_pending = res.fields.reentry_pending;
  m.notice_open = res.fields.notice_open;
  // A change-signal the machine took (not an impossible pair) is remembered for the DONE predicate; a notice reaching an open
  // job is the job's to answer (notice_open), not standing work.
  if (SIGNALS.has(kind) && !res.flags.includes('impossible') && !(kind === 'requirement.changed' && body && body.met === true)
    && !(kind === 'notice.arrived' && Object.values(s.jobs).some((j) => j.state === 'open' && j.module === module))) m.signal_at = ev.at;
  // since when the module's design question is with ARCH (held-flaw), for the depends view
  if (m.build_state === 'held-flaw') m.held_at ||= ev.at; else delete m.held_at;
  consume(s, ev, module, pr, kind, res);
  return res;
}

// v12: a module first declared while a job on it is already open (a push's partial uses refresh naming a module new to the
// store) seeds its machine from that job, as the job's own facts would have moved it had the module been declared first: the
// open (kind inferred as at job.opened — the first job on a needs-conversion module is its conversion), then its block, or its
// standing pass. A notice the job has not answered is carried as notice_open. Otherwise the module would sit idle (needs-work /
// needs-conversion) with a live job the machine does not track.
function seedFromOpenJob(s, name, ev) {
  const j = Object.values(s.jobs).filter((o) => o.state === 'open' && o.module === name)
    .sort((a, b) => (ms(b.opened.at) - ms(a.opened.at)) || (Number(b.pr) - Number(a.pr)))[0];
  if (!j) return;
  const m = s.modules[name];
  const kind = j.kind === 'conversion' || m.build_state === 'needs-conversion' ? 'conversion' : j.kind;
  j.kind = kind; // the row and the machine read one kind (as at job.opened)
  routeStep(s, name, 'job.opened', { pr: j.pr, module: name }, { kind }, ev, j.pr);
  if (j.notice_at && !j.tests.some((t) => t.passed && ms(t.at) > ms(j.notice_at))) m.notice_open = true; // a notice no pass answered
  if (j.blocked) routeStep(s, name, 'job.blocked', { pr: j.pr, by: j.blocked.by }, { blocked_twice: false }, ev, j.pr);
  else if (standsFor(s, j)) routeStep(s, name, 'job.tests', { pr: j.pr, passed: true }, markCond(s, j), ev, j.pr);
}

// A lifecycle fact (tests/blocked/unblocked/merged/closed) that reached the store before its job.opened: queued by pr (not
// folded blind). job.opened replays the queue once the job exists.
// Bounded: at most PRE_FACTS facts a pull request and PRE_PRS pull requests (the oldest go): a fact of a job whose row went
// (its row named nothing to say so: repeated) waits here until it falls off.
export const PRE_FACTS = 20;
export const PRE_PRS = 50;
const bounded = (map) => { const ks = Object.keys(map); for (const k of ks.slice(0, Math.max(0, ks.length - PRE_PRS))) delete map[k]; };
function queuePre(s, ev) {
  const pr = String(ev.body.pr);
  const q = (s.pre_opened[pr] ||= []);
  q.push(ev);
  if (q.length > PRE_FACTS) q.splice(0, q.length - PRE_FACTS);
  bounded(s.pre_opened);
}
// The metadata of a job not yet opened (job.kind/starter/session), applied on open; bounded as queuePre is.
function queueMeta(s, pr) {
  const q = (s.meta_queue[String(pr)] ||= {});
  bounded(s.meta_queue);
  return q;
}

// A notice reaching a module, through its machine: an open job's pass no longer counts (notice_open), or a settled module
// re-enters the plan (or, frozen, is parked for the next round).
function noticeSignal(s, ev, module, b) {
  if (s.modules[module]) routeStep(s, module, 'notice.arrived', { module, provider: b.provider, pr: b.pr }, { before_frontier: beforeFrontier(s, module) }, ev, null);
}

// A job's merge (job.merged, or the merge command's merge.recorded with the notices it writes).
function merged(s, ev, j, notices) {
  const { at, body: b } = ev;
  // Contradictory terminal (finding (b)): the FIRST terminal stands. A merge after a close changes nothing.
  if (j.state === 'closed') return;
  if (j.state === 'merged') return; // an already-merged pr: no re-transition
  j.state = 'merged'; j.merged_at = at; j.merge_bound = b.bound || 'exact';
  // the notices it carried and did not deal with (none, where the merge gate held it until it had) wait again
  backToWaiting(s, j.pr, `its job ${j.pr} merged before it dealt with it`);
  if (j.kind === 'conversion' && s.modules[j.module]) {
    s.modules[j.module].converted = true; s.modules[j.module].converted_at = at;
    // the conversion works on the newest code: what waited for the module is dealt with
    drop(s, waitingFor(s, j.module));
  }
  const unblocked = endBlocks(s, j.module, at);
  // This module's own merge → merged-frozen (+ freeze-frontier/free-slot/archive-session via the machine).
  if (s.modules[j.module]) routeStep(s, j.module, 'job.merged', b, { kind: j.kind, of_this_module: true, session_liveness: livenessOf(s, j.session) }, ev, j.pr);
  // Each dependent whose block just ended (derived-unblock) takes its own slot back: blocked-provider → in-progress.
  for (const upr of unblocked) {
    const d = s.jobs[upr];
    if (d && s.modules[d.module] && s.modules[d.module].build_state === 'blocked-provider') {
      routeStep(s, d.module, 'job.merged', { pr: d.pr }, { kind: d.kind, of_this_module: false, unblocks: true, pass_stands: passStands(d), ...markCond(s, d) }, ev, upr);
    }
  }
  // The notices the merge writes (a conversion's merge tells no one): a told module's open job carries its notice at once,
  // unless it is ready (its notice waits to be tried on its head, and holds its merge: views.mjs mergeQueue); one with no
  // open job waits to be tried by the tool's runner, its module's state not moved until a try fails.
  if (!notices || j.kind === 'conversion') return;
  for (const n of notices) {
    const k = noticeKey(n.module, n.provider, j.pr);
    if (s.notices[k]) continue; // nothing is told twice
    const row = s.notices[k] = { module: n.module, provider: n.provider, pr: Number(j.pr), items: n.items, line: n.line, job: null };
    const open = Object.values(s.jobs).find((x) => x.state === 'open' && x.module === n.module);
    if (open && s.modules[n.module]?.build_state !== 'ready-to-merge') { putOnJob(s, row, open, at); noticeSignal(s, ev, n.module, { provider: n.provider, pr: j.pr }); }
  }
}

// The states in which a module's job is open, or its design question is with ARCH: a declaration does not reset them (v17).
const JOB_HELD = new Set(['in-progress', 'blocked-provider', 'ready-to-merge', 'held-flaw']);

// The time a block's key names (import:job.blocked:<pr>:<ISO time>), or null for a key without one.
function keyTime(ev) {
  const m = /^import:job\.blocked:[^:]+:(\d{4}-\d\d-\d\dT[\d:.]+Z)$/.exec(ev && ev.key || '');
  return m && !Number.isNaN(Date.parse(m[1])) ? m[1] : null;
}

// A block ends: the modules it named are kept, so a later block naming one of them is "blocked twice" (v17).
function endBlock(j) {
  if (j.blocked) j.blocked_past = [...new Set([...(j.blocked_past || []), ...[].concat(j.blocked.by)])];
  j.blocked = null;
}

// A job's block holds until a job of each module it names merges after the block was recorded (build text 5 §5; the GitHub
// path's blockOf). Called on each merge: the merged module is struck from every open job's block recorded before it, and a
// block with nothing left to wait for ends.
function endBlocks(s, module, at) {
  const unblocked = [];
  for (const o of Object.values(s.jobs)) {
    if (o.state !== 'open' || !o.blocked || !(Date.parse(at) > Date.parse(o.blocked.at))) continue;
    const by = [].concat(o.blocked.by);
    if (!by.includes(module)) continue;
    const done = new Set([...(o.blocked.ended || []), module]);
    if (by.every((m) => done.has(m))) {
      // The store decides, part 3: under the rule (marksOn) the job whose block a provider's merge ended is ready again, as the
      // tool reads it (round.mjs readyAgain): its session stopped when it blocked, and it holds no running slot until next-job
      // hands it out again, which the round record says (`restarted`, record.put round below). Kept by the block's own time.
      if (marksOn(s, o)) o.again = o.blocked.at;
      endBlock(o);
      unblocked.push(String(o.pr));
    }
    else o.blocked.ended = [...done];
  }
  return unblocked; // the prs whose block just ended (derived-unblock), so the machine can take each dependent back to in-progress
}

// ARCH's block in the round record (design part 4 §10: a job ARCH holds as a design question is recorded blocked in the round
// record, its slot freed; build text 5 §2: a module's state there is `blocked`, with `by` only where the job's own record names
// a module). The tool reads an entry `blocked` with no `by` as the module's open job blocked (round.mjs archBlocked), so the
// store does too: when ARCH writes such an entry, a running job (in-progress / ready-to-merge) with no block of its own goes to
// held-flaw and frees its slot, as the third failed run does; when the entry goes, or names another state, the job goes on
// (in-progress, or ready-to-merge where its pass stands), as at a block's end; ARCH's restart (job.opened) or the job's own
// unblock ends the hold too. Only a change of the job's entry acts (j.arch_seen, the entry last read; absent where none was),
// so the round record rewritten with the same entry, or with the tool's echo of a held-flaw it read from the store, moves
// nothing. An entry naming another pull request than the module's open job is not that job's. A log whose round records hold
// no such entry for a running job folds as before: no job row gains a field.
const noBy = (by) => by == null || (Array.isArray(by) && by.length === 0) || by === '';
function archBlocks(s, ev, entries) {
  const held = new Map();
  // An entry the tool wrote only to repeat the store's own blocked-provider (`from: 'store'`, round.mjs followStore) is not
  // ARCH's: the store may have unblocked the job since the tool read it (civicsmith machinery-producers, 12 Dec).
  for (const e of entries) if (e && typeof e.module === 'string' && e.state === 'blocked' && noBy(e.by) && e.from !== 'store') held.set(e.module, e);
  for (const j of Object.values(s.jobs)) {
    if (j.state !== 'open') continue;
    const e = held.get(j.module);
    const mine = e && (e.pull_request == null || String(e.pull_request) === String(j.pr)) ? e : null;
    const sig = mine ? JSON.stringify([mine.pull_request ?? null, mine.why ?? null]) : null;
    if ((j.arch_seen ?? null) === sig) continue;
    if (sig) j.arch_seen = sig; else delete j.arch_seen;
    const m = s.modules[j.module];
    if (mine) {
      if (j.arch_held) { j.arch_held.why = typeof mine.why === 'string' ? mine.why : ''; continue; }
      if (j.blocked || !m || !SLOT_STATES.has(m.build_state)) continue; // its own block holds, or it holds no slot
      j.arch_held = { at: ev.at, why: typeof mine.why === 'string' ? mine.why : '' };
      routeStep(s, j.module, 'arch.held', { pr: j.pr }, {}, ev, j.pr);
    } else if (j.arch_held) archReleased(s, j, ev);
  }
}
// ARCH's hold ends: the job goes on where it is still held-flaw (its pass standing or not), and the hold is forgotten.
function archReleased(s, j, ev) {
  delete j.arch_held;
  const m = s.modules[j.module];
  if (m && m.build_state === 'held-flaw') routeStep(s, j.module, 'arch.released', { pr: j.pr }, { pass_stands: standsFor(s, j) }, ev, j.pr);
}

// The gating kinds a charter and a purpose share (no new gating kind is added; a human purpose maps onto one of these).
const CHARTER_KINDS = ['first-n', 'conversions-only', 'ordinary'];

const req = (cond, msg) => { if (!cond) throw new Error(msg); };
const HEX = /^[0-9a-f]{40,64}$/; // a git object id (sha-1 or sha-256)
const SET = /^[0-9a-f]{8,64}$/; // a uses set's id (a content hash)
const DIGEST = /^[0-9a-f]{16}$/; // a row's identity or a set's digest (usesrows.mjs digest)
// a branch's name, where one is given (a git branch name, plainly spelled)
const branchOk = (x) => x == null || (typeof x === 'string' && /^[A-Za-z0-9._/-]{1,200}$/.test(x) && !x.includes('..'));

// Validation that does not need the state; the object answers 400 on a throw, before anything is written.
export function validate(kind, b) {
  req(KINDS.has(kind), `no event kind ${kind}`);
  req(b && typeof b === 'object' && !Array.isArray(b), 'the body must be a JSON object');
  switch (kind) {
    case 'module.declared': req(Array.isArray(b.modules) && b.modules.every((m) => typeof m.name === 'string'), 'modules: [{name, order, uses}]'); break;
    case 'charter.set': req(typeof b.words === 'string' && CHARTER_KINDS.includes(b.kind), 'charter: {words, kind: first-n|conversions-only|ordinary}'); break;
    case 'plan.set': req(Array.isArray(b.purposes) && b.purposes.every((p) => p && typeof p.name === 'string' && CHARTER_KINDS.includes(p.kind)), 'plan.set: {purposes: [{kind, name, focus?, condition?, n?}], current?}'); break;
    case 'plan.advance': break; // no required fields; an optional `to` (a whole number) names the index to move to
    case 'tranche.dropped': req(typeof b.tranche === 'string' && b.tranche, 'tranche.dropped: {tranche}'); break;
    case 'job.opened': req(b.pr != null && typeof b.module === 'string', 'job.opened: {pr, module}'); break;
    case 'job.kind': req(b.pr != null && typeof b.kind === 'string', 'job.kind: {pr, kind}'); break;
    case 'job.starter': req(b.pr != null, 'job.starter: {pr, started_by}'); break;
    case 'job.mergedby': req(b.pr != null, 'job.mergedby: {pr, by}'); break;
    case 'merge.recorded': req(b.pr != null && typeof b.module === 'string', 'merge.recorded: {pr, module, notices: [...]}'); noticesValid(b.notices ?? []); break;
    case 'notice.dealt': case 'notice.failed': answerValid(kind, b); break;
    case 'job.ready': req(b.pr != null, 'job.ready: {pr}'); break;
    case 'job.head': req(b.pr != null && typeof b.head === 'string' && HEX.test(b.head), 'job.head: {pr, head: <commit>}'); break;
    case 'job.tests': req(b.pr != null && typeof b.passed === 'boolean', 'job.tests: {pr, passed}'); req(b.cause == null || ['own-instability', 'provider', 'held-flaw', 'unknown'].includes(b.cause), 'job.tests cause: own-instability|provider|held-flaw|unknown'); req(b.run == null || (typeof b.run === 'string' && /^[0-9a-z-]{4,64}$/i.test(b.run)), 'job.tests run: an id of 4 to 64 letters, digits or hyphens'); break;
    case 'record.put': req(typeof b.key === 'string', 'record.put: {key, data}'); break;
    case 'owner.words': req(typeof b.text === 'string', 'owner.words: {text}'); break;
    case 'requirement.changed': req(typeof b.module === 'string', 'requirement.changed: {module, req?, met?}'); break;
    case 'test.evolved': req(typeof b.module === 'string', 'test.evolved: {module}'); break;
    case 'walk.flaw': req(typeof b.module === 'string', 'walk.flaw: {module, flaw?, link?}'); break;
    case 'module.split': req(typeof b.module === 'string' && Array.isArray(b.into), 'module.split: {module, into: [names], move?}'); break;
    case 'test.moved': req(typeof b.from === 'string' && typeof b.to === 'string', 'test.moved: {from, to}'); break;
    case 'iface.changed-by-job': req(typeof b.module === 'string', 'iface.changed-by-job: {module, items?}'); break;
    case 'providerref.changed': req(typeof b.module === 'string', 'providerref.changed: {module, uses?}'); break;
    case 'session.liveness': req(typeof b.session === 'string' && b.session && typeof b.live === 'boolean', 'session.liveness: {session, live: true|false}'); break;
    case 'uses.projected':
      req(typeof b.module === 'string' && /^[a-z0-9-]{1,100}$/.test(b.module) && typeof b.commit === 'string' && HEX.test(b.commit)
        && typeof b.reader_version === 'string' && b.reader_version && b.reader_version.length <= 100
        && (b.blob == null || (typeof b.blob === 'string' && HEX.test(b.blob)))
        && (b.uses == null || (typeof b.uses === 'object' && !Array.isArray(b.uses))), 'uses.projected: {module, commit, reader_version, blob?, uses: {...} | null}');
      break;
    case 'uses.set':
      req(typeof b.module === 'string' && /^[a-z0-9-]{1,100}$/.test(b.module) && typeof b.commit === 'string' && HEX.test(b.commit)
        && typeof b.reader_version === 'string' && b.reader_version && b.reader_version.length <= 100
        && (typeof b.blob === 'string' ? HEX.test(b.blob) : b.blob == null) && typeof b.set === 'string' && SET.test(b.set)
        && Number.isInteger(b.slices) && b.slices >= 0 && b.slices <= 100000 && Number.isInteger(b.rows) && b.rows >= 0
        && b.head && typeof b.head === 'object' && Array.isArray(b.head.keys) && branchOk(b.branch)
        && (b.digest == null || (typeof b.digest === 'string' && DIGEST.test(b.digest)))
        && (b.base == null || (typeof b.base === 'string' && SET.test(b.base) && b.base !== b.set && typeof b.digest === 'string')), 'uses.set: {module, commit, reader_version, blob, set, slices, rows, head: {keys, values, lists}, base?, digest?, branch?} (blob may be left out)');
      break;
    case 'uses.slice':
      req(typeof b.module === 'string' && /^[a-z0-9-]{1,100}$/.test(b.module) && typeof b.commit === 'string' && HEX.test(b.commit)
        && typeof b.reader_version === 'string' && b.reader_version && b.reader_version.length <= 100
        && typeof b.set === 'string' && SET.test(b.set) && Number.isInteger(b.of) && b.of >= 1 && b.of <= 100000
        && Number.isInteger(b.slice) && b.slice >= 0 && b.slice < b.of && Array.isArray(b.rows) && branchOk(b.branch)
        && (b.base == null ? b.rows.length > 0 && b.gone == null
          : typeof b.base === 'string' && SET.test(b.base) && b.base !== b.set && Array.isArray(b.gone) && b.gone.every((x) => typeof x === 'string' && DIGEST.test(x)) && b.rows.length + b.gone.length > 0),
      'uses.slice: {module, commit, reader_version, set, slice, of, rows: [...], branch?} or, a change, {..., base, rows: [added], gone: [ids]}');
      break;
    case 'uses.current': req(typeof b.module === 'string' && typeof b.set === 'string' && SET.test(b.set) && branchOk(b.branch), 'uses.current: {module, set, base, branch?}'); break;
    case 'uses.merged': req(branchOk(b.branch) && b.branch != null && b.pr != null && typeof b.commit === 'string' && HEX.test(b.commit) && typeof b.head === 'string' && HEX.test(b.head), 'uses.merged: {branch, pr, commit, head}'); break;
    case 'uses.closed': req(branchOk(b.branch) && b.branch != null, 'uses.closed: {branch}'); break;
    case 'uses.none': req(typeof b.module === 'string' && /^[a-z0-9-]{1,100}$/.test(b.module) && branchOk(b.branch) && b.branch != null, 'uses.none: {module, branch}'); break;
    case 'uses.copy': req(branchOk(b.from) && branchOk(b.to) && b.to != null && b.to !== b.from && typeof b.commit === 'string' && HEX.test(b.commit)
      && Array.isArray(b.modules) && b.modules.length <= 5000 && b.modules.every((m) => typeof m === 'string' && /^[a-z0-9-]{1,100}$/.test(m)),
      'uses.copy: {from (a branch, or null: the current sets), to: a branch, commit (the merge into main, or the drop\'s), modules: [...]}'); break;
    case 'uses.migrated': req(typeof b.tip === 'string' && HEX.test(b.tip) && (b.main == null || (typeof b.main === 'string' && HEX.test(b.main))) && Number.isInteger(b.modules) && b.modules >= 0,
      'uses.migrated: {tip: a commit, main: a commit or null, modules: a count}'); break;
    case 'uses.unmigrated': req(typeof b.tip === 'string' && HEX.test(b.tip), 'uses.unmigrated: {tip: a commit}'); break;
    case 'round.advanced': req((b.round == null || Number.isInteger(b.round)) && (b.tranche == null || typeof b.tranche === 'string') && (b.modules == null || Array.isArray(b.modules)), 'round.advanced: {tranche?, round?, modules?}'); break;
    default:
  }
}

const job = (s, pr) => s.jobs[String(pr)];

// ---- a message received twice ----
// The store keeps no log of the messages it took, so a message sent again (a command re-run after a timeout) is known by the
// rows it would change: `repeated(s, ev)` is true where the state already holds what the message says, and the object then
// answers it as a duplicate and applies nothing. Mostly the row itself says so. Three facts are kept for it alone, each on the
// row it concerns, each because a message re-sent in ordinary operation would otherwise be applied twice with a wrong result:
// the plan's last advance (`plan.advance`: `plan advance` sends an owed advance again, which would skip a purpose), the block
// instances a job took (`block_ats`, deleted with the job's row: push re-run after a failure sends its block again, which
// would block again a job whose block has ended), and the last tranche dropped (`last_drop`: a re-run of a drop's `merge`
// sends the drop again, which would revert conversions merged since). A job's facts once its row went are known by its
// module's highest ended pull request (`done_pr`): pull requests are numbered in the order they are opened, and a module has
// one job open at a time.
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
export function repeated(s, ev, held = {}) {
  const { kind, body: b = {} } = ev;
  const by = b.by || ev.actor || null;
  if (kind.startsWith('job.')) {
    // (a job whose row went at its end is read as its module's row keeps it: endJobRow)
    const j = job(s, b.pr) || endedJob(s, b.pr);
    if (!j) {
      // a job whose row went at its end: its opening sent again (the only job fact that names its module)
      if (kind === 'job.opened' && Number(b.pr) <= (s.modules[b.module]?.done_pr ?? 0)) return true;
      if ((s.pre_opened[String(b.pr)] || []).some((e) => e.key === ev.key)) return true;
      if (kind === 'job.mergedby') return true; // of before 14 Dec 2026 (who merged): nothing reads it, it folds to nothing
      return META.has(kind) && metaHeld(s.meta_queue[String(b.pr)], kind, b);
    }
    // of a job whose row went only a late run, and a close found to have changed nothing, are taken
    if ((j.ended && kind !== 'job.tests' && kind !== 'job.closed') || kind === 'job.mergedby') return true;
    switch (kind) {
      case 'job.opened': return true;
      case 'job.kind': return j.kind === b.kind;
      case 'job.starter': return (j.started_by ?? null) === (b.started_by || null);
      case 'job.session': return j.session === b.session;
      case 'job.tests':
        if (b.run) return j.tests.some((t) => t.run === b.run);
        return !!b.ran_at && j.tests.some((t) => t.ran_at === b.ran_at && t.passed === b.passed);
      case 'job.ready': return !!s.marks && (j.state !== 'open' || !!j.ready_at);
      case 'job.head': return !!s.marks && (j.state !== 'open' || j.head === b.head);
      case 'job.blocked': {
        const at = keyTime(ev);
        if (j.blocked) return same(j.blocked.by, b.by) && j.blocked.why === (b.why || j.blocked.why) && (!at || j.blocked.at === at);
        return !!at && (j.block_ats || []).includes(at);
      }
      case 'job.unblocked': {
        if (j.blocked || j.arch_held || j.again) return false;
        const st = s.modules[j.module]?.build_state;
        return b.from_record || j.state !== 'open' || !['held-flaw', 'blocked-provider'].includes(st);
      }
      case 'job.merged': return j.state === 'merged';
      case 'job.closed': return j.state === 'closed' && (b.nothing_to_change !== true || !!j.nothing_to_change);
      default: return false;
    }
  }
  switch (kind) {
    case 'module.declared':
      return b.modules.every((m) => { const p = s.modules[m.name]; return !!p && (!('order' in m) || (p.order ?? null) === (m.order ?? null)) && (!('uses' in m) || same(p.uses, m.uses || [])) && (!('converted' in m) || !!p.converted === !!m.converted); });
    case 'charter.set': { const c = s.charter; return !!c && c.words === b.words && c.kind === b.kind && (c.n ?? null) === (b.n ?? null) && c.notices === (b.notices || 'hold') && (c.by ?? null) === by && (c.source ?? null) === (b.source || null); }
    case 'stop.set': return !!s.stop && s.stop.words === (b.words || '') && (s.stop.by ?? null) === by;
    case 'stop.lift': return !s.stop;
    case 'scope.widen': return (s.scope || []).some((e) => (e.by ?? null) === by && e.words === (b.words || '') && same(e.modules, b.modules || null) && e.what === (b.what || ''));
    case 'slots.set': return !!s.slots && s.slots.number === Number(b.number) && s.slots.words === (b.words || '');
    case 'owner.words': return s.words.some((w) => w.text === b.text && w.where === (b.where || ''));
    case 'plan.set': return !!s.plan && same(s.plan.purposes, b.purposes) && s.plan.current === (Number.isInteger(b.current) ? b.current : 0) && (s.plan.by ?? null) === by;
    case 'plan.advance': return !!s.plan && s.plan.advance === ev.key;
    case 'tranche.dropped': return s.last_drop === b.tranche;
    // the merge is recorded: its job's row says merged, or went at its end (its module's highest ended pull request)
    case 'merge.recorded': { const j = job(s, b.pr) || endedJob(s, b.pr); return j ? j.state !== 'open' : Number(b.pr) <= (s.modules[b.module]?.done_pr ?? 0); }
    // the row is gone (dealt with), or the failed try is on it already
    case 'notice.dealt': return !s.notices?.[noticeKey(b.module, b.provider, b.pr)];
    case 'notice.failed': { const n = s.notices?.[noticeKey(b.module, b.provider, b.pr)]; return !n || n.job != null || !!n.failed; }
    case 'round.advanced': { const c = s.round; return Number.isInteger(b.round) && !!c && c.round != null && (b.tranche ?? c.tranche) === c.tranche && b.round <= c.round; }
    case 'session.created': return !!s.sessions[b.session]?.created;
    case 'session.archived': return !!s.sessions[b.session]?.archived;
    case 'session.liveness': { const v = s.sessions[b.session]; return !!v && (b.live ? !v.ended && !!v.liveness_at : !!(v.archived || v.ended)); }
    // the record's own row holds this very value (its text, read from the records table by the object)
    case 'record.put': return held.record != null && held.record === JSON.stringify(b.data ?? null);
    case 'hook.post_tool_use': {
      const name = String(b.tool_name || '');
      const answerText = typeof b.tool_response === 'string' ? b.tool_response : JSON.stringify(b.tool_response ?? '');
      if (name.endsWith('__create_session')) { const id = answerText.match(SESSION)?.[0]; return !id || !!s.sessions[id]; }
      if (name.endsWith('__archive_session')) { const id = b.tool_input?.session_id; return !id || !!s.sessions[id]?.archived; }
      return true; // nothing the store keeps
    }
    case 'uses.set': case 'uses.slice': {
      if (s.uses_index?.[b.module]?.set === b.set) return true;
      if (b.branch != null && s.uses_branch?.[b.branch]?.[b.module]?.set === b.set) return true;
      const p = s.uses_pending?.[`${b.module}|${b.set}`];
      return !!p && (kind === 'uses.set' ? p.slices != null : p.got.includes(b.slice));
    }
    case 'uses.merged': case 'uses.closed':
      return !Object.keys(s.uses_branch?.[b.branch] || {}).length && !Object.values(s.uses_pending || {}).some((p) => p.branch === b.branch);
    case 'uses.none': return !!s.uses_branch?.[b.branch]?.[b.module]?.none;
    case 'uses.copy':
      return [...new Set(b.modules)].every((m) => {
        const src = b.from == null ? s.uses_index?.[m] : s.uses_branch?.[b.from]?.[m];
        const dst = s.uses_branch?.[b.to]?.[m];
        return !!dst && (!src || src.none ? !!dst.none : dst.set === src.set && dst.copied === (b.from ?? 'current'));
      });
    case 'uses.migrated': { const u = s.uses_migrated; return !!u && u.tip === b.tip && (u.main ?? null) === (b.main ?? null) && u.modules === b.modules; }
    case 'uses.unmigrated': return !s.uses_migrated;
    // of before 14 Dec 2026: they fold to nothing
    case 'uses.projected': case 'iface.record': return true;
    default: return false;
  }
}
/** A job whose row went at its end, as its module's row keeps it (endJobRow), or null. */
export const endedJob = (s, pr) => { for (const m of Object.values(s.modules)) for (const x of m.ended || []) if (String(x.pr) === String(pr)) return x; return null; };
const META = new Set(['job.kind', 'job.starter', 'job.session']);
// metadata queued for a job not yet opened
function metaHeld(q, kind, b) {
  if (!q) return false;
  if (kind === 'job.kind') return q.kind === b.kind;
  if (kind === 'job.starter') return 'started_by' in q && q.started_by === (b.started_by || null);
  return q.session === b.session;
}

// A job's opening time as known: exact, or only an upper bound ("no later than") with an optional lower bound.
const openedOf = (b, at) => ({ at, bound: b.bound === 'no-later-than' ? 'no-later-than' : 'exact', after: b.opened_after || null });

// Derive the gating charter from a purpose. The build plan drives the charter — gating (next, the merge gate) reads
// the charter unchanged — so a purpose's name is the charter's words and its kind/n the charter's. The default purpose (plan
// exhausted) is an ordinary purpose named "default".
const charterFromPurpose = (s, p, { at, by, notices = 'hold', source = null }) => {
  s.charter = { words: p.name, kind: p.kind, n: p.n ?? null, notices, by, at, source };
  s.scope = [];
};

export function apply(s, ev) {
  const { kind, at, body: b } = ev;
  s.seq = ev.seq;
  s.last_at = at;
  // A fact of a job whose row went at its end (its module keeps it: endJobRow) is taken by that row, put back for it: a late
  // run (an import's standing pass), a close found to have changed nothing; released again below where nothing is owed.
  const back = kind.startsWith('job.') && !s.jobs[String(b.pr)] ? endedJob(s, b.pr) : null;
  if (back) { s.jobs[String(b.pr)] = back; const m = s.modules[back.module]; m.ended = m.ended.filter((x) => x !== back); }
  switch (kind) {
    case 'module.declared':
      // Merge, not replace: a full declaration (import/reconcile) carries order, uses and converted; a partial one — a push's
      // live uses refresh — carries only name and uses, and must not reset the order or converted state already known.
      for (const m of b.modules) {
        const prev = s.modules[m.name] || null;
        const converted = 'converted' in m ? !!m.converted : !!(prev && prev.converted);
        const next = {
          order: 'order' in m ? (m.order ?? null) : (prev ? (prev.order ?? null) : null),
          uses: 'uses' in m ? (m.uses || []) : (prev ? (prev.uses ?? []) : []),
          converted,
          ...(prev && prev.converted_at ? { converted_at: prev.converted_at } : {}),
        };
        // Seed / preserve the per-module machine (v9). A declaration is a field-bag refresh, NOT a build_state transition, so
        // it carries the state forward like converted_at. A NEW module seeds fail-safe: converted ⇒ `needs-work` (in the plan
        // until PR 4's DONE predicate + round boundary prove it `settled`), else `needs-conversion`. A declaration that newly
        // asserts converted (a reconcile) on a module still at `needs-conversion` lifts it to `needs-work`.
        if (prev && prev.build_state) {
          let bs = prev.build_state;
          // Only an EXPLICIT converted flip in the declaration moves build_state (a partial uses refresh omits `converted` and
          // must leave it): a reconcile that newly converts a needs-conversion module lifts it to needs-work; one that un-converts
          // a module (ground truth says not converted) returns it to needs-conversion. Terminal `superseded` is left alone.
          if ('converted' in m && bs !== 'superseded') {
            if (converted && bs === 'needs-conversion') bs = 'needs-work';
            // v17: never from a state with the module's job open (or its design question): its conversion is not merged, so
            // "not converted" is true of it, and resetting it hid the open job from the machine (civicsmith, 4 Dec: capture,
            // content, entities and events shown needs-conversion, their tests, blocks and unblocks folded as before-opened).
            else if (!converted && bs !== 'needs-conversion' && !JOB_HELD.has(bs)) bs = 'needs-conversion';
          }
          next.build_state = bs;
          next.own_fail_count = prev.own_fail_count || 0;
          next.reentry_pending = !!prev.reentry_pending;
          next.notice_open = !!prev.notice_open;
          for (const k of ['signal_at', 'held_at', 'ended', 'done_pr']) if (prev[k] != null) next[k] = prev[k];
        } else {
          next.build_state = converted ? 'needs-work' : 'needs-conversion';
          next.own_fail_count = 0; next.reentry_pending = false; next.notice_open = false;
        }
        s.modules[m.name] = next;
        if (!(prev && prev.build_state)) seedFromOpenJob(s, m.name, ev); // v12: a module declared after its job opened
      }
      break;
    case 'charter.set':
      s.charter = { words: b.words, kind: b.kind, n: b.n ?? null, notices: b.notices || 'hold', by: b.by || ev.actor, at, source: b.source || null };
      s.scope = [];
      break;
    case 'stop.set': s.stop = { words: b.words || '', at, by: b.by || ev.actor }; break;
    case 'stop.lift': s.stop = null; break;
    // the widenings since the charter (a charter clears them), the newest SCOPE_CAP: the anomalies view reads them
    case 'scope.widen': s.scope = [...(s.scope || []), { at, by: b.by || ev.actor, words: b.words || '', modules: b.modules || null, what: b.what || '' }].slice(-SCOPE_CAP); break;
    case 'slots.set': s.slots = { number: Number(b.number), words: b.words || '', at }; break;
    // the owner's newest WORDS_CAP words (the brief and the dashboard read them) and how many were recorded
    case 'owner.words': s.words_n = (s.words_n ?? s.words.length) + 1; s.words = [...s.words, { at, text: b.text, marked: /^(Decision|Instruction):/.test(b.text), where: b.where || '' }].slice(-WORDS_CAP); break;
    case 'plan.set': {
      s.plan = { purposes: b.purposes, current: Number.isInteger(b.current) ? b.current : 0, at, by: b.by || ev.actor };
      const p = s.plan.purposes[s.plan.current];
      if (p) charterFromPurpose(s, p, { at, by: s.plan.by, notices: b.notices || 'hold' });
      break;
    }
    case 'plan.advance': {
      if (s.plan) {
        const len = s.plan.purposes.length;
        // Recompute current := f(current), NOT a latest-wins fold: a bare advance moves current ON BY ONE from where it stands,
        // so two SEPARATE advance events step 0->1->2 rather than collapsing to one (finding (c)). Each advance now folds — the
        // tool gives it a fresh per-call key (charter.mjs), so a 2nd+ advance is no longer deduped away before it reaches here.
        // A named --to is an absolute recompute (idempotent: the same `to` twice leaves current where it is). Clamp to
        // [0, length] (length means the plan is exhausted).
        s.plan.current = Math.max(0, Math.min(Number.isInteger(b.to) ? b.to : s.plan.current + 1, len));
        s.plan.advance = ev.key; // the act's own key: the same advance sent again is known (repeated)
        const p = s.plan.current < len ? s.plan.purposes[s.plan.current] : { name: 'default', kind: 'ordinary', n: null };
        charterFromPurpose(s, p, { at, by: b.by || ev.actor, notices: b.notices || 'hold' });
      }
      break;
    }
    case 'job.opened': {
      const pr = String(b.pr);
      const existing = s.jobs[pr];
      if (existing && existing.state === 'open') {
        // The pr is already live: flag, do NOT wipe the row (unlike the old reducer which overwrote it). The module machine
        // records a reopen-live-pr flag (in-progress / ready-to-merge) or parks it (frozen / settled).
        if (s.modules[existing.module]) routeStep(s, existing.module, 'job.opened', b, { kind: existing.kind }, ev, b.pr);
        delete existing.arch_held; // ARCH restarted the work it held (held-flaw -> in-progress)
        break;
      }
      // Apply any metadata (kind/starter/session/mergedby) that arrived before this open, then clear the queue.
      const meta = s.meta_queue[pr] || {};
      // The kind: the body's or the queued job.kind; else — where the v8 split means it rides its own job.kind not yet seen —
      // inferred from the module's state: the first job on a needs-conversion module IS its conversion; otherwise ordinary.
      // v12: the row records the same kind the machine is fed (a later job.kind still overrides it), so the merge transition,
      // the conversion's converted flag and the owed notice read one kind, not the row's 'ordinary' default against the machine's.
      const resolvedKind = b.kind || meta.kind || (s.modules[b.module] && s.modules[b.module].build_state === 'needs-conversion' ? 'conversion' : 'ordinary');
      s.jobs[pr] = {
        pr: b.pr, module: b.module, kind: resolvedKind, state: 'open', session: b.session || meta.session || null,
        started_by: b.started_by || meta.started_by || null, opened: openedOf(b, at), tests: [], notice_at: null, blocked: null,
        merged_at: null, closed_at: null, label: b.label || null,
      };
      delete s.meta_queue[pr];
      // The notices waiting for the module are this job's from now on (its tests, or its record that they need no change, deal
      // with them).
      for (const n of waitingFor(s, b.module)) putOnJob(s, n, s.jobs[pr], at);
      // The build_state transition (declared modules only), fed the resolved kind above.
      if (s.modules[b.module]) routeStep(s, b.module, 'job.opened', b, { kind: resolvedKind }, ev, b.pr);
      // Replay any lifecycle facts that reached the store before this open (queued + flagged earlier). Restore seq/last_at after,
      // so a replay of older events does not regress the fold's position.
      const pre = s.pre_opened[pr];
      if (pre) { delete s.pre_opened[pr]; const sq = s.seq; const la = s.last_at; for (const e of pre) apply(s, e); s.seq = sq; s.last_at = la; }
      break;
    }
    // The live-only metadata that rides its own keys (v8): kind, the starting session and the merging session. Where one reaches
    // the store BEFORE its job.opened, it is queued by pr and applied on open (no longer a silent no-op); otherwise it sets the
    // job row as before. None of these is a build_state transition (the machine reads the resolved kind at open and at merge).
    case 'job.kind': {
      const j = job(s, b.pr);
      if (j) j.kind = b.kind; else queueMeta(s, b.pr).kind = b.kind;
      break;
    }
    case 'job.starter': { const j = job(s, b.pr); if (j) j.started_by = b.started_by || null; else queueMeta(s, b.pr).started_by = b.started_by || null; break; }
    case 'job.session': {
      const j = job(s, b.pr);
      if (j) j.session = b.session; else queueMeta(s, b.pr).session = b.session;
      // a job that already ended before its session was linked: the archive its (first) terminal transition owes is now keyed
      if (j && s.modules[j.module] && (j.state === 'merged' || j.state === 'closed')) oweArchive(s, j, j.state === 'merged' ? 'merge' : 'close', (s.archive_owed[String(b.pr)] || {}).at || (j.state === 'merged' ? j.merged_at : j.closed_at));
      break;
    }
    case 'job.tests': {
      const j = job(s, b.pr);
      if (!j) { queuePre(s, ev); break; }
      // v18: a run the store already holds is not a second run. A test fact now names its run (ran_at, the record's written
      // minute) and is keyed by it; the same run sent before under the older commit-only key (no ran_at) is matched by its
      // result and count within a quarter hour of ran_at, so the first reconcile after the change adds no run, and no failure.
      // The store decides, part 3: a run the tool names by its own id (`run`, made by `p4 test` and written in its test record)
      // is the same run exactly where the id is the same, so two runs in one minute are two runs. A fact without an id (an
      // older tool's, or a record written before the id) is matched as before.
      if (b.run) { if (j.tests.some((t) => t.run === b.run)) break; }
      else if (b.ran_at && j.tests.some((t) => t.ran_at === b.ran_at && t.passed === b.passed)) break;
      const old = !b.run && b.ran_at && j.tests.find((t) => !t.ran_at && t.passed === b.passed && (t.count ?? null) === (b.count ?? null)
        && Math.abs(ms(t.at) - ms(b.ran_at)) <= 15 * 60000);
      if (old) { old.ran_at = b.ran_at; break; }
      // Simulator G6 (b), Done clause 3 ("its own module tests pass — a recorded standing pass at the current tip"): a run of a
      // job already merged or closed — the newest merged job's test record, which `state import`/`reconcile` read once for a
      // converted module with no work (tool migrate.mjs jobFactEvents) — is that job's history: kept on its row, in time
      // order at the run's own time (ran_at), where doneOf reads it as the module's recorded pass at the round boundary. It
      // steps no machine and answers no notice, as its job is no longer open. A log with no run sent after its job ended
      // folds as before.
      if (j.state !== 'open') {
        const t = b.ran_at && !Number.isNaN(ms(b.ran_at)) ? b.ran_at : at;
        const i = j.tests.findIndex((x) => ms(x.at) > ms(t));
        j.tests.splice(i < 0 ? j.tests.length : i, 0, { at: t, passed: b.passed, count: b.count || null, cause: b.cause || 'unknown', ...(b.ran_at ? { ran_at: b.ran_at } : {}), ...(b.run ? { run: b.run } : {}) });
        break;
      }
      const commit = marksOn(s, j) ? runCommit(ev) : null; // part 2: the run's commit, read against the job's head
      // A pass deals with the notices the job carried when its run began (`notice_seq`, the job's count in its test record);
      // a fact without one (an import's) with every notice the job carries now.
      if (b.passed === true) drop(s, onJob(s, b.pr).filter((n) => b.notice_seq == null || n.seq <= b.notice_seq));
      j.tests.push({ at, passed: b.passed, count: b.count || null, cause: b.cause || 'unknown', ...(b.ran_at ? { ran_at: b.ran_at } : {}), ...(b.run ? { run: b.run } : {}), ...(commit ? { commit } : {}) });
      // The standing() edge (A.6): a pass recorded AFTER the notice that reached the job answers it — notice_open clears, so the
      // pass stands (ready-to-merge). A pass not after it (the notice at/after the run) still HOLDs (notice-unanswered).
      const mm = s.modules[j.module];
      if (mm && b.passed === true && mm.notice_open && (!j.notice_at || ms(at) > ms(j.notice_at))) mm.notice_open = false;
      if (s.modules[j.module]) routeStep(s, j.module, 'job.tests', b, markCond(s, j), ev, b.pr);
      break;
    }
    // The store decides, part 2: the job's ready mark (sticky: a pull request leaves draft once) and its pull request's head.
    // The first of either switches the rule on for this product; the jobs then open with a run recorded keep the old rule.
    case 'job.ready':
    case 'job.head': {
      if (!s.marks) {
        s.marks = { seq: ev.seq, at };
        for (const o of Object.values(s.jobs)) if (o.state === 'open' && o.tests.length) o.legacy = true;
      }
      const j = job(s, b.pr);
      if (!j) { queuePre(s, ev); break; }
      if (j.state !== 'open') break; // an ended job's mark or head changes nothing
      if (kind === 'job.ready') { if (j.ready_at) break; j.ready_at = at; }
      else { if (j.head === b.head) break; j.head = b.head; j.head_at = at; }
      if (marksOn(s, j) && s.modules[j.module]) routeStep(s, j.module, kind, b, markCond(s, j), ev, b.pr);
      break;
    }
    case 'job.blocked': {
      const j = job(s, b.pr);
      if (!j) { queuePre(s, ev); break; }
      const by = [].concat(b.by);
      // v18: the block's time is its own, the instance its key carries (tool jobevents.mjs blockInstance), not the time the
      // store took the fact: a block spooled or sent by reconcile after its provider merged was stamped later than the merge,
      // and never ended. A key without an instance (before 7 Dec) keeps the stamp.
      const since = keyTime(ev) || at;
      if (keyTime(ev)) j.block_ats = [...new Set([...(j.block_ats || []), since])]; // the block instances taken (repeated)
      if (j.blocked) { // the block still in force, written again by ARCH: as the tool reads it, the new block replaces it
        j.blocked = { by: b.by, why: b.why || j.blocked.why, at: keyTime(ev) || j.blocked.at };
        break;
      }
      // A block that reaches the store after each module it names has merged since it was written (a late send) has
      // already ended, as the tool's blockOf reads it: kept as an ended block, with no step.
      const mergedAfter = (m) => jobsOfModule(s, m).some((o) => o.state === 'merged' && ms(o.merged_at) > ms(since));
      if (keyTime(ev) && by.every(mergedAfter)) { j.blocked = { by: b.by, why: b.why || '', at: since }; endBlock(j); break; }
      j.block_count = (j.block_count || 0) + 1;
      j.blocked = { by: b.by, why: b.why || '', at: since };
      delete j.again; // part 3: blocked again before it was handed out again (absent on a log without the rule)
      // Blocked twice by the same other module (an ended block of this job named it; design part 4 §10): the machine reads it.
      const twice = by.some((m) => (j.blocked_past || []).includes(m));
      if (s.modules[j.module]) routeStep(s, j.module, 'job.blocked', b, { blocked_twice: twice }, ev, b.pr);
      break;
    }
    case 'job.unblocked': {
      const j = job(s, b.pr);
      if (!j) { queuePre(s, ev); break; }
      if (b.from_record && !j.blocked) break; // v18: reconcile's repair of a lost unblock; nothing to end here
      if (j.arch_held && !j.blocked) { archReleased(s, j, ev); break; } // the job goes on from ARCH's round-record hold
      endBlock(j);
      delete j.again; // part 3: ARCH ended the work's hold; the job goes on in its own session (absent without the rule)
      if (s.modules[j.module]) routeStep(s, j.module, 'job.unblocked', b, { done: doneOf(s, j.module), pass_stands: passStands(j), ...markCond(s, j) }, ev, b.pr);
      break;
    }
    case 'job.merged': { const j = job(s, b.pr); if (!j) queuePre(s, ev); else merged(s, ev, j, null); break; }
    // The merge command's one record of a merge (worker.js POST /merge): the job merged, by whom, and the notices it writes.
    case 'merge.recorded': {
      const j = job(s, b.pr);
      if (!j) { queuePre(s, { ...ev, kind: 'job.merged' }); break; }
      merged(s, ev, j, b.notices || []);
      break;
    }
    case 'job.closed': {
      const j = job(s, b.pr);
      if (!j) { queuePre(s, ev); break; }
      if (j.state === 'merged') break; // the first terminal stands
      const nothing = b.nothing_to_change === true;
      // A close that found nothing to change (the tool's `close --nothing-to-change`, sent under a key of its own: tool
      // jobevents.mjs closedFact) answers the notices its job took: its record says they need no change, so the notice the
      // machine holds open (notice_open) is answered, and doneOf proves the module by its earlier merged job — or the
      // module's told job closing so would never let it settle (simulator G6 b, by that route). Reaching the store after a
      // plain close of the same job (the plain key, which import/reconcile and an older tool send), it marks the job and
      // answers the notice where the job is still the module's newest and none is open; the round boundary does the rest.
      // A log with no such fact (no tool sent one before 9 Dec) folds as before.
      const answered = () => { const mm = s.modules[j.module]; if (mm && !hasOtherOpenWork(s, j.module, b.pr)) mm.notice_open = false; };
      if (j.state === 'closed') { // idempotent
        if (nothing && !j.nothing_to_change) {
          j.nothing_to_change = true;
          if (jobsOfModule(s, j.module)[0] === j) answered();
        }
        break;
      }
      j.state = 'closed'; j.closed_at = at; j.close_bound = b.bound || 'exact';
      // the notices it carried: dealt with by a close that found nothing to change; else they wait for the module's next job
      if (nothing) { drop(s, onJob(s, b.pr)); answered(); j.nothing_to_change = true; } else backToWaiting(s, b.pr, `its job ${b.pr} closed unmerged`);
      // The DONE predicate is fed (v10): a nothing-to-change close settles only where the store can prove DONE with nothing
      // else open; otherwise it lands in needs-work and a later round boundary proves it (fail-safe).
      if (s.modules[j.module]) routeStep(s, j.module, 'job.closed', b, { done: doneOf(s, j.module), has_other_open_work: hasOtherOpenWork(s, j.module, b.pr), session_liveness: livenessOf(s, j.session), converted: !!s.modules[j.module].converted }, ev, b.pr);
      break;
    }
    case 'tranche.dropped': {
      // A dropped tranche reverts its modules' code to main's, so a conversion merged in that tranche no longer stands. Mirror
      // the GitHub path (drop/converted fix #44, round.mjs hasConverted): after a drop, a module is converted only where its
      // conversion merged SINCE the drop. converted_at is the merge time the reducer recorded (the object stamps live events in
      // time order), so comparing it to this event's `at` is a time compare; a module converted at or before the drop reverts to
      // not-converted until a later job.merged re-sets it. The drop never held on the service path before (the live mirror sent
      // no drop event), leaving the store wrong until a reconcile/import — this closes that (register R7.1).
      s.last_drop = b.tranche; // the same drop sent again is known (repeated)
      for (const [name, m] of Object.entries(s.modules)) {
        const wasConverted = !!m.converted;
        const reverted = !(m.converted_at && m.converted_at > at);
        if (reverted) { m.converted = false; delete m.converted_at; }
        // The machine reverts a reverted module to needs-conversion (revert-conversion); a conversion that merged since the drop
        // stands, so the module's build_state is unchanged there. v12: only a module that WAS converted has a conversion to revert
        // — one never converted (its conversion job, if any, still in flight) is left as it is.
        routeStep(s, name, 'tranche.dropped', b, { conversion_reverted: reverted && wasConverted }, ev, null);
      }
      break;
    }
    // A notice the tool's runner dealt with: its module's related tests passed on the newest code.
    case 'notice.dealt': drop(s, [s.notices[noticeKey(b.module, b.provider, b.pr)]].filter(Boolean)); break;
    // A notice whose try failed (or could not run): its module has work. Its open job carries it (the job's pass no longer
    // counts); with none, it waits for the module's next job, a told job.
    case 'notice.failed': {
      const n = s.notices[noticeKey(b.module, b.provider, b.pr)];
      if (!n || n.job != null || n.failed) break;
      const open = Object.values(s.jobs).find((x) => x.state === 'open' && x.module === b.module);
      if (open) putOnJob(s, n, open, at); else n.failed = b.why;
      noticeSignal(s, ev, b.module, b);
      break;
    }
    // Change-signal and structural facts (v9): routed through the machine for the module they name, with the merge-frontier fed
    // (v10). provider_job_open is PR 5's condition feed (safe default here). module.split supersedes; test.moved targets `to`.
    case 'requirement.changed':
    case 'test.evolved':
    case 'walk.flaw':
    case 'iface.changed-by-job':
    case 'providerref.changed':
      if (s.modules[b.module]) routeStep(s, b.module, kind, b, { before_frontier: beforeFrontier(s, b.module), provider_job_open: false }, ev, null);
      break;
    case 'module.split':
      if (s.modules[b.module]) routeStep(s, b.module, 'module.split', b, {}, ev, null);
      break;
    case 'test.moved':
      if (s.modules[b.to]) routeStep(s, b.to, 'test.moved', b, { before_frontier: beforeFrontier(s, b.to) }, ev, null);
      break;
    // The round boundary (v10): an explicit round.advanced, or — the live source — the round record ARCH's `round open` writes.
    case 'round.advanced':
      roundBoundary(s, ev, { tranche: b.tranche ?? null, round: Number.isInteger(b.round) ? b.round : null, since: b.since || null, modules: b.modules });
      break;
    case 'session.created': s.sessions[b.session] = { role: b.role || null, created: at, by: b.by || ev.actor, archived: null, title: b.title || '' }; sessionKnown(s, b.session); break;
    case 'session.archived': (s.sessions[b.session] ||= { role: null, created: null, by: null, archived: null }).archived = at; archived(s, b.session); break;
    // v11: the session-liveness condition input — a reconciliation of the session against its real liveness. live:false means
    // the session ended (it no longer holds a slot; its archive, where one is owed, is still owed); live:true confirms it live
    // (and lifts an earlier `ended`). Either way the store now knows the session, so an archive HELD for want of it is lifted.
    // An archive is final: a liveness fact never revives an archived session.
    case 'session.liveness': {
      const v = (s.sessions[b.session] ||= { role: null, created: null, by: null, archived: null, title: '' });
      if (!v.archived) v.ended = b.live ? null : at;
      v.liveness_at = at;
      sessionKnown(s, b.session);
      break;
    }
    case 'record.put': {
      // v11 (finding (d)): the owner's stop RECORD is the halt's one source. It folds into s.stop, so every view reads the halt
      // from the state (not only the dashboard, via withStop). A record saying stopped sets it; any other (lifted, empty) clears.
      if (b.key === 'stop') {
        const v = b.data && typeof b.data === 'object' ? b.data : null;
        const r = v && v.data && typeof v.data === 'object' ? v.data : v;
        s.stop = r && r.stopped ? { words: typeof r.words === 'string' ? r.words : '', at: r.since || r.at || at, by: r.by || ev.actor || null, source: 'record' } : null;
      }
      // v10: the round record ARCH's `round open` writes ({ data: { tranche, round, since, modules }, words }) is the round
      // boundary's live source: a new tranche/round number is round.advanced, with the record's per-module verdicts as evidence.
      if (b.key === 'round') {
        const v = b.data && typeof b.data === 'object' ? b.data : null;
        const r = v && v.data && typeof v.data === 'object' ? v.data : v;
        if (r && Number.isInteger(r.round)) roundBoundary(s, ev, { tranche: typeof r.tranche === 'string' ? r.tranche : null, round: r.round, since: typeof r.since === 'string' ? r.since : null, modules: r.modules });
        // part 3: a job ready again after its block is handed out again where the round record says it restarted since the
        // block's end (next-job writes the record before ARCH opens it again); from then it holds its running slot again
        if (r && s.marks && Array.isArray(r.modules)) {
          for (const e of r.modules) {
            const j = e && e.pull_request != null ? s.jobs[String(e.pull_request)] : null;
            if (j && j.again && typeof e.restarted === 'string' && ms(e.restarted) >= ms(j.again)) delete j.again;
          }
        }
        // ARCH's block (an entry `blocked` with no `by`), as the tool reads it (round.mjs archBlocked): see archBlocks below
        archBlocks(s, ev, r && Array.isArray(r.modules) ? r.modules : []);
      }
      break;
    }
    // v15: a uses set's header or one of its slices; the set becomes the module's current one once all have arrived.
    case 'uses.set': case 'uses.slice': case 'uses.current': applyUses(s, ev); break;
    // a branch's uses sets made current at its merge, dropped at its close; a module with none on a branch
    case 'uses.merged': case 'uses.closed': case 'uses.none': case 'uses.copy': applyUses(s, ev); break;
    // the product's uses data has moved into the store (written once its two-way check has passed): from here on its one home
    case 'uses.migrated': s.uses_migrated = { tip: b.tip, main: b.main ?? null, modules: b.modules, seq: ev.seq, at: ev.at }; break;
    // the way back: the uses files are the data again (written back from the store and committed at `tip`), so no mark stands
    case 'uses.unmigrated': s.uses_migrated = null; break;
    case 'hook.post_tool_use': fromHook(s, ev); break;
    default:
  }
  if (back && s.jobs[String(b.pr)] === back) endJobRow(s, back, { counted: true });
  // the rows this message concerns, where nothing is owed on them any more (release() is ARCH's step, for all at once)
  if (kind.startsWith('job.') || kind === 'merge.recorded') { const j = job(s, b.pr); if (j && j.state !== 'open' && s.modules[j.module] && !jobOwed(s, j.pr)) endJobRow(s, j, { counted: !!j.ended }); }
  if (kind === 'job.session' || kind === 'session.archived' || kind === 'session.liveness' || kind === 'hook.post_tool_use') {
    const id = b.session ?? b.tool_input?.session_id;
    for (const j of Object.values(s.jobs)) if (id && j.session === id && j.state !== 'open' && s.modules[j.module] && !jobOwed(s, j.pr)) endJobRow(s, j, { counted: !!j.ended });
    releaseSessions(s);
  }
  return s;
}

// ---- rows deleted when their need ends ----
// What an ended job is still owed: its session's archive.
const jobOwed = (s, pr) => !!s.archive_owed[String(pr)];
/**
 * Every ended job owed nothing has its row deleted, and every archived session no job and no archive names (the report's
 * table, process/research/store-cleanup-13dec/20-the-plan-to-the-rule.md). Of a deleted job its module's row keeps the
 * newest ended job, the newest that proves its tests (not a close that found nothing to change) and the newest merged (the
 * proof once a later close is found to have changed nothing), each with its last run only: what doneOf, a late block's end and a message sent again (repeated) read of a job whose row went. The control panel's
 * counts of merges and closes go on counting it (s.gone, and the round's own).
 */
export function release(s) {
  // (a job of a module not declared is kept: there is no module row to keep what is read of it once it went)
  for (const j of Object.values(s.jobs)) if (j.state !== 'open' && s.modules[j.module] && !jobOwed(s, j.pr)) endJobRow(s, j, { counted: !!j.ended });
  releaseSessions(s);
}
// Every archived session no job and no archive names.
function releaseSessions(s) {
  for (const [id, v] of Object.entries(s.sessions)) {
    if (!v.archived) continue;
    if (Object.values(s.jobs).some((j) => j.session === id) || Object.values(s.archive_owed).some((a) => a.session === id)) continue;
    delete s.sessions[id];
  }
}
function endJobRow(s, j, { counted = false } = {}) {
  const m = s.modules[j.module];
  if (jobOwed(s, j.pr)) return; // put back for a fact that made it owed again (its session linked): a row again
  {
    const kept = { ended: true, pr: j.pr, module: j.module, state: j.state, kind: j.kind, opened: { at: j.opened.at }, tests: j.tests.slice(-1), notice_at: j.notice_at ?? null,
      merged_at: j.merged_at ?? null, closed_at: j.closed_at ?? null, ...(j.nothing_to_change ? { nothing_to_change: true } : {}) };
    const all = [...(m.ended || []).filter((x) => String(x.pr) !== String(j.pr)), kept].sort((a, b) => (ms(b.opened.at) - ms(a.opened.at)) || (Number(b.pr) - Number(a.pr)));
    m.ended = [...new Set([all[0], all.find((x) => !(x.state === 'closed' && x.nothing_to_change)), all.find((x) => x.state === 'merged')].filter(Boolean))];
    // the highest pull request of the module that ended: a fact of a job whose row went is known by it (repeated)
    m.done_pr = Math.max(m.done_pr ?? 0, Number(j.pr) || 0);
  }
  delete s.jobs[String(j.pr)];
  if (counted) return;
  const st = j.state === 'merged' ? 'merged' : 'closed';
  const end = j.merged_at || j.closed_at;
  s.gone = { merged: 0, closed: 0, ...(s.gone || {}) };
  s.gone[st] += 1;
  if (s.round && s.round.since && end && ms(end) >= ms(s.round.since)) { s.round.gone = { merged: 0, closed: 0, ...(s.round.gone || {}) }; s.round.gone[st] += 1; }
}

// The sets of one module still arriving are kept at most this many (the oldest dropped: a set re-sent whole completes anew).
export const USES_PENDING_CAP = 4;

/**
 * A uses event's effect on the fold alone (v15, v16): a set's header or one of its slices, or `uses.current`; and a branch's
 * `uses.merged`, `uses.closed` and `uses.none`. Shared with the object's
 * bounded rebuild of its uses tables (usestable.mjs), which replays these kinds alone over a state holding only the uses
 * maps (`uses_index`, `uses_pending`, and the branch, past and stale ones where made): the uses state depends on no other kind.
 */
export function applyUses(s, ev) {
  switch (ev.kind) {
    case 'uses.current': usesCurrent(s, ev); break;
    case 'uses.set': case 'uses.slice': usesSetPart(s, ev); break;
    case 'uses.merged': usesMerged(s, ev); break;
    case 'uses.closed': usesClosed(s, ev.body.branch); break;
    case 'uses.none': usesBranchPut(s, ev.body.branch, ev.body.module, { none: true, seq: ev.seq, at: ev.at }); break;
    case 'uses.copy': usesCopy(s, ev); break;
    default:
  }
  return s;
}

/**
 * The modules a uses event changes the uses state of, read on the state BEFORE it is folded (the object keeps their sets'
 * rows and retires the sets they keep no longer): a set's part, `uses.current` or `uses.none`, its module; `uses.merged`
 * and `uses.closed`, every module with a set on the branch, complete or arriving. Any other kind: none.
 */
export function usesTouched(s, ev) {
  const b = ev.body || {};
  switch (ev.kind) {
    case 'uses.set': case 'uses.slice': case 'uses.current': case 'uses.none': return typeof b.module === 'string' ? [b.module] : [];
    case 'uses.copy': return [...new Set(b.modules || [])].sort();
    case 'uses.merged': case 'uses.closed':
      return [...new Set([...Object.keys(s.uses_branch?.[b.branch] || {}), ...Object.values(s.uses_pending || {}).filter((p) => p.branch === b.branch).map((p) => p.module)])].sort();
    default: return [];
  }
}

// One part of a module's uses set (v15): its header (how many slices and rows, the blob) or one slice. Once the header and every
// slice have arrived, the set is the module's current one and its pending entry goes; a set already current is not reopened by
// a part sent again under another key. Which set is current follows arrival (the latest to complete), as the v13 index did:
// readers use a set only where its blob is the object their commit holds, so an older set completing late is merely not used.
// v16: a set sent as a change (`base`) is only `ready` once all its parts have arrived; it becomes current on `uses.current`.
// A set naming a branch completes as the branch's set of the module, not its current one (usesBranchPut); its blob may be
// left out (null), and a whole set may carry its rows' digest, which its entry keeps.
function usesSetPart(s, ev) {
  const b = ev.body;
  const idx = (s.uses_index ||= {});
  const pend = (s.uses_pending ||= {});
  if (idx[b.module]?.set === b.set) return;
  if (b.branch != null && s.uses_branch?.[b.branch]?.[b.module]?.set === b.set) return;
  const k = `${b.module}|${b.set}`;
  let p = pend[k];
  if (!p) {
    p = pend[k] = { module: b.module, set: b.set, commit: b.commit, reader_version: b.reader_version, blob: null, slices: null, rows: null, got: [], seq: ev.seq };
    if (b.base) p.base = b.base;
    if (b.branch != null) p.branch = b.branch;
    const mine = Object.values(pend).filter((x) => x.module === b.module).sort((x, y) => x.seq - y.seq);
    for (const x of mine.slice(0, Math.max(0, mine.length - USES_PENDING_CAP))) delete pend[`${x.module}|${x.set}`];
    if (!pend[k]) return;
  }
  if (ev.kind === 'uses.set') { p.blob = b.blob ?? null; p.slices = b.slices; p.rows = b.rows; if (b.base || b.digest) p.digest = b.digest; }
  else if (!p.got.includes(b.slice)) p.got.push(b.slice);
  if (p.slices == null || p.got.filter((x) => x < p.slices).length !== p.slices) return;
  if (p.base) { p.ready = true; return; }
  const entry = { commit: p.commit, reader_version: p.reader_version, blob: p.blob, set: p.set, slices: p.slices, rows: p.rows, seq: ev.seq, at: ev.at, complete: true, ...(p.digest ? { digest: p.digest } : {}) };
  delete pend[k];
  if (p.branch != null) usesBranchPut(s, p.branch, b.module, entry);
  else usesMadeCurrent(s, b.module, entry);
}

// v16: a set formed from a change, checked by the object, becomes the module's current one — where it is still ready and its
// base still the current set (as it was when the object checked it); its chain is the sets it was formed from. On a branch
// (the event names it, as the set did) it becomes the branch's set of the module instead, where its base is still the current
// set or the branch's own set of the module; its `root` is the current set it was formed from, directly or through the
// branch's earlier sets (none where those go back to a whole branch set), which its merge checks.
function usesCurrent(s, ev) {
  const b = ev.body;
  const idx = (s.uses_index ||= {});
  const pend = (s.uses_pending ||= {});
  const k = `${b.module}|${b.set}`;
  const p = pend[k];
  const cur = idx[b.module];
  if (!p?.ready || !p.base || (p.branch ?? null) !== (b.branch ?? null)) return;
  if (p.branch != null) {
    const had = s.uses_branch?.[p.branch]?.[b.module];
    const from = cur?.set === p.base ? { entry: cur, root: p.base } : had?.set === p.base ? { entry: had, root: had.root } : null;
    if (!from) return;
    usesBranchPut(s, p.branch, b.module, { commit: p.commit, reader_version: p.reader_version, blob: p.blob, set: p.set, slices: p.slices, rows: p.rows, seq: ev.seq, at: ev.at, complete: true,
      digest: p.digest, base: p.base, chain: [...(from.entry.chain || []), p.base], ...(from.root ? { root: from.root } : {}) });
    delete pend[k];
    return;
  }
  if (cur?.set !== p.base) return;
  usesMadeCurrent(s, b.module, { commit: p.commit, reader_version: p.reader_version, blob: p.blob, set: p.set, slices: p.slices, rows: p.rows, seq: ev.seq, at: ev.at, complete: true, base: p.base, chain: [...(cur.chain || []), p.base] });
  delete pend[k];
}

// A set made the module's current one outside a merge (a set read at a commit of the main line, or formed from one). Where a
// merge flagged the module stale (its branch set was formed from a set no longer current), this is the set read at that
// merge: it is that merge's after set, and the flag goes.
function usesMadeCurrent(s, module, entry) {
  s.uses_index[module] = entry;
  const st = s.uses_stale?.[module];
  if (!st) return;
  delete s.uses_stale[module];
}

// A module's set on a branch (a complete set, or { none: true }): at most one; a later one replaces it.
function usesBranchPut(s, branch, module, entry) {
  ((s.uses_branch ||= {})[branch] ||= {})[module] = entry;
}

// `uses.merged {branch, pr, commit, head}`: each module's set on the branch, in name order. A set none: the module has none. A
// whole set, or one formed from the set that is current now: it becomes current (its entry naming the merge's pr and commit).
// One formed from a set no longer current (another merge changed the module meanwhile): the current set is kept and the module
// flagged stale, until the set read at the merge comes (usesMadeCurrent). The branch's sets, and those still arriving on it,
// then go. No set a merge replaced is kept: the merge writes its notice before it returns, from both sides at hand.
function usesMerged(s, ev) {
  const b = ev.body;
  const on = s.uses_branch?.[b.branch] || {};
  const idx = (s.uses_index ||= {});
  for (const module of Object.keys(on).sort()) {
    const e = on[module];
    const cur = idx[module];
    if (e.none) {
      delete idx[module];
      if (s.uses_stale) delete s.uses_stale[module];
      continue;
    }
    if (e.root && e.root !== cur?.set) {
      (s.uses_stale ||= {})[module] = { branch: b.branch, pr: b.pr, set: e.set, base: e.root, seq: ev.seq };
      continue;
    }
    const { root, ...rest } = e;
    idx[module] = { ...rest, seq: ev.seq, at: ev.at, pr: b.pr, merged: b.commit };
    if (s.uses_stale) delete s.uses_stale[module];
  }
  usesClosed(s, b.branch);
}

// `uses.copy {from, to, commit, modules}` (`commit` the one it is made for: a tranche's merge into main, or a drop's): each named module's set on `from` (a branch, or the current set where `from` is null) becomes
// its set on branch `to`, pointed at, not copied (its rows stay under their set id, kept while any line keeps the set); a
// module with none there has none on `to`. The copy is a whole set on `to`: its merge makes it current whatever is current then
// (no `root`), as a drop's restored sets must be. Its `chain` stays, so the events it was formed from are kept.
function usesCopy(s, ev) {
  const b = ev.body;
  for (const module of [...new Set(b.modules)].sort()) {
    const src = b.from == null ? s.uses_index?.[module] : s.uses_branch?.[b.from]?.[module];
    if (!src || src.none) { usesBranchPut(s, b.to, module, { none: true, seq: ev.seq, at: ev.at }); continue; }
    const { root, pr, merged, ...rest } = src;
    usesBranchPut(s, b.to, module, { ...rest, seq: ev.seq, at: ev.at, copied: b.from ?? 'current' });
  }
}

// `uses.closed {branch}` (and the end of a merge): the branch's sets, complete or arriving, go.
function usesClosed(s, branch) {
  if (s.uses_branch) delete s.uses_branch[branch];
  for (const [k, p] of Object.entries(s.uses_pending || {})) if (p.branch === branch) delete s.uses_pending[k];
}

/**
 * The uses sets a module's rows may belong to (the worker keeps only these): its current set, those still arriving, its set on
 * each branch.
 */
export function liveUsesSets(s, module) {
  return [...new Set([
    s.uses_index?.[module]?.set,
    ...Object.values(s.uses_pending || {}).filter((x) => x.module === module).map((x) => x.set),
    ...Object.values(s.uses_branch || {}).map((on) => on[module]?.set),
  ].filter(Boolean))];
}

// A PostToolUse hook's report, read for the harness's own answer. The answer's exact shape for these MCP tools is not in
// the hooks docs (U); this reads the first session id the answer names and treats an answer that says "error" as a refusal.
const SESSION = /session_[A-Za-z0-9]{16,40}/;
function fromHook(s, ev) {
  const b = ev.body;
  const name = String(b.tool_name || '');
  const answer = typeof b.tool_response === 'string' ? b.tool_response : JSON.stringify(b.tool_response ?? '');
  const failed = /"is_error"\s*:\s*true|\berror\b/i.test(answer) && !SESSION.test(answer);
  if (name.endsWith('__create_session')) {
    const id = answer.match(SESSION)?.[0];
    if (id && !failed) { s.sessions[id] = { role: b.tool_input?.role || null, created: ev.at, by: b.session_id || null, archived: null, title: b.tool_input?.title || '' }; sessionKnown(s, id); }
  } else if (name.endsWith('__archive_session')) {
    const id = b.tool_input?.session_id;
    if (id && !/\b(error|refused|not found)\b/i.test(answer)) { (s.sessions[id] ||= { role: null, created: null, by: b.session_id || null, archived: null }).archived = ev.at; archived(s, id); }
  }
}

export function fold(events) {
  const s = initial();
  for (const e of events) apply(s, e);
  return s;
}
