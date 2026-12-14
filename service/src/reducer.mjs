// The state a product's object keeps, and how each message changes it. Pure: (state, message) -> state, no clock, no I/O.
// The object keeps the state in memory and as small rows, each written when a message changes it (staterows.mjs). It keeps
// no log of the messages (process/decisions/store-use.md): a change to the meaning of what the state holds is a migration of
// its rows, with REDUCER_VERSION, not a refold. (The versions below were each a refold of the log, before there was none.)
// v6: the dead work-selection event parallel is removed (the owner's "reuse the proven picker over the store records", 3 Dec;
// R10.1). The next job is picked by the tool's records-reading selector (tool/lib/round.mjs chooseNext/workOf over the stored
// records, with repo access), so the store no longer folds a second, unfed work list: the never-produced kinds work.waiting/
// work.offered/work.taken/merge.refused and the state they fed (waiting/offered/refusals) are gone. notice.arrived and
// notify.done stay — they feed a job's notice_at and notify_done, which the owed and merge-queue views read (tracking). A bump
// refolds the whole log on the object's next start; the removed kinds were never produced, so the refold's meaning is unchanged.
// v7: a job's block ends when a job of each module it names merges after the block was recorded — the rule the GitHub path
// keeps (tool/lib/round.mjs blockOf; build text 5 §5). Before v7 a block ended only on job.unblocked, so a job whose blocker
// had merged stayed blocked in the store and its merge was refused (civicsmith, 4 Dec: 12 conversions frozen). The refold
// applies the rule to the whole log, so blocks whose blockers have already merged end at once.
// v8: the shared job lifecycle facts (job.opened, job.merged, job.closed) carry only their canonical body — job.opened {pr,
// module}, job.merged/closed {pr} — so the live mirror and import/reconcile send a byte-identical body under the shared key
// and the fact collapses to one event instead of 409ing on a divergent body ("Decision: B", 4 Dec 2026; civicsmith had 105
// such conflicts). The divergent, live-only metadata now rides its own separate kinds: job.kind {pr, kind}, job.starter {pr,
// started_by}, job.mergedby {pr, by}. The existing cases keep their defensive reads of the old fields so events already in the
// log still fold to the same state; the refold is clean and deterministic.
// v9: the build-plan redesign (PROCESS #64-65) — each DECLARED module carries one authoritative `build_state` (the 9 states)
// plus the fields own_fail_count/reentry_pending/notice_open, moved only by the TOTAL transition function in transition.mjs
// (the full state x event table). The lifecycle / change-signal / structural facts are now routed through `step`, which
// replaces the old field-bag fold's silent discards: an impossible (state,event) flags instead of a silent `default:`; a
// lifecycle fact before job.opened is flagged + queued (not folded blind); a metadata fact before job.opened is queued and
// applied on open; a job.opened on a live pr flags (no wipe, unlike the old reducer:135); and a merge-after-close /
// close-after-merge flags (contradictory-terminal) with the FIRST terminal standing (finding (b)). The existing field-bag
// (jobs[], merged_at, state, blocked, tests, ...) is DUAL-WRITTEN unchanged, so every current view/test still reads it until
// PR 6 switches the readers over. The merge transition's orchestration effects (freeze-frontier/free-slot/archive-session/
// notice-to-users/derived-unblock) are RECORDED in s.effects_log for a PR-4 layer to consume; PR 3 does not yet fan them
// across the plan or resolve the round boundary. The refold re-derives every build_state from the whole log on next start.
// v10: the orchestration layer (build-plan redesign PR 4). The merge transition's effects are CONSUMED across modules, not only
// recorded: `freeze-frontier` advances the current plan's merge-frontier (s.frontier: this module and every earlier one are
// frozen — a change-signal for a settled module at/before it parks as reentry_pending for the next round instead of re-entering
// the current plan); `free-slot` releases the module's slot (s.slot_holders, derived from the slot-holding states);
// `archive-session` records the archive owed, keyed on the terminal transition that actually happened — merge or close, the
// first terminal standing — never on merged_at||closed_at (s.archive_owed, cleared by the session's archive; finding (b));
// `notice->users` records the merge's owed fan-out (s.notices_owed) — the fan-out itself is the tool's notify, which alone
// knows the changed items, mirrored as notice.arrived{module, provider, pr, items[], places[]} and closed by notify.done; a
// notice naming a CONVERSION merge is refused (flag) — a conversion merge tells no module. `derived-unblock` keeps the v7
// endBlocks rule. The round boundary is folded: `round.advanced` is a kind, and is DERIVED from the round record ARCH's
// `round open` writes (record.put 'round' with a new tranche/round): every module is routed through it, a merged-frozen one
// resolving to settled (DONE) or needs-work (reentry_pending, or DONE unproven), a needs-work one settling where DONE holds
// (PR 3's seed is fail-safe needs-work; the boundary proves settled), and the frontier resets for the new plan. The DONE
// predicate (doneOf) and before_frontier are now FED to step. A pass recorded after a notice clears notice_open (the
// standing() edge, A.6), so a notice no longer strands an open job in in-progress. The field-bag is still dual-written.
// v11: the FED conditions (build-plan redesign PR 5, findings (d)/(e)). (d) The owner's halt has ONE source the fold reads: the
// `stop` RECORD (record.put 'stop', written by `state write stop` / the resume control / a scheduled stop) now folds into
// s.stop, so every view reads the halt from the state — owed, next, brief, the merge queue and the dashboard alike, an --asof
// read included — instead of only the dashboard/anomalies threading the record in (withStop). Absent a stop record the process
// runs (the tool's own stopGate reads it the same way). (e) Session liveness is a fed condition: a new session.liveness
// {session, live} fact (the reconciliation input; live:false = the session ended) joins the created/archived facts, so the
// liveness fed to the transitions is live | ended | archived | none (the job names no session) | absent; an absent one HOLDs the
// archive (flag stale-slot), and the views count slot occupancy from reconciled-live sessions only. The benign `impossible`
// cells are softened in transition.mjs (PR 3 ruling (1)), and s.effects_log keeps a bounded tail (PR 3 ruling (6)).
// v12: the views read the one build_state (build-plan redesign PR 6), so the fold makes the machine agree with the job facts
// wherever a reader switch would otherwise turn a machine gap into a stuck job. (1) A block's end (job.unblocked, or the
// derived-unblock of a provider merge) is fed `pass_stands` — the job's recorded pass stands (its newest run passed after every
// notice) — and lands at ready-to-merge, not in-progress: a re-run at the same head folds as a duplicate (commit-keyed), so the
// pass the AS-IS standing() read across a block must carry. (2) A tranche drop reverts only a conversion that had merged: a
// module never converted (its conversion job still open) has nothing to revert, so its in-flight conversion is not knocked back
// to needs-conversion. (3) A module first declared AFTER its job opened (a push's partial uses refresh naming a module new to
// the store) seeds its machine from that open job (opened, blocked, or its standing pass), instead of an idle state that leaves
// the job untracked. (4) One kind: the job row records the kind the machine is fed at job.opened (the inferred conversion
// on a needs-conversion module, PR 3 ruling (3)) instead of its 'ordinary' default, so the merge sets converted and owes no
// notice for it; and a job.kind naming the job a conversion after its merge withdraws the fan-out the merge owed. (5) The
// field-bag write nothing reads any more is dropped: a job's notify_done (owed reads s.notices_owed, the merge transition's own
// record, closed by notify.done). The rest of the job row stays — it is each job's
// history (pr, module, kind, session, starter/merger, opening, runs, block, notice and end times), which the ledger, the times
// the views print, rule Y, the owed routing and the reducer's own DONE predicate and endBlocks read — not a state derivation.
// v13: the rich uses projection (build-plan redesign PR 9). `uses.projected {module, commit, reader_version, blob, uses}` is a
// module's uses-file content as it stood at a commit where its code merged (the tool's merge sends it), keyed by module + commit
// + reader version (natural idempotency). The fold keeps only a small per-module index of the LATEST projection (commit,
// reader version, blob, seq); the content stays in the event's own body in the log, read back by seq (GET /uses), so the
// snapshot does not grow with the uses data and a refold rebuilds the index from the log. Additive: no existing kind changes.
// v14: the bounded versioning window (build-plan redesign PR 10; history.mjs). The fold keeps s.history, a derived projection
// answering exactly three change-questions — why a module re-entered the plan (its latest re-entry and the signals behind it),
// what moved since the last round (the current and previous round's build_state moves), what a merge told whom (the current
// tranche's merges: each told user, its items/places and whether it answered) — retention pruned to those questions. No existing
// state, transition or view changes; the event log is never pruned, so the refold rebuilds the same window.
// v15: the uses data as a targeted reference index (the owner's Decision C, 6 Dec 2026; usesrows.mjs). A module's uses file at a
// commit is sent as `uses.slice {module, commit, reader_version, set, slice, of, rows}` events (bounded, several to a module, no
// size limit on the module) and one `uses.set {module, commit, reader_version, blob, set, slices, rows, head}` header, each under
// a natural key naming the set (a content hash), so a re-send collapses. The fold keeps, per module, the latest COMPLETE set's
// index (s.uses_index: commit, reader version, blob, set, slice and row counts) and, while a set's slices are still arriving,
// a small pending entry (s.uses_pending); a set becomes the module's current one when its header and every slice have arrived,
// so an incomplete set is never read. The rows themselves are kept by the worker in SQL tables beside the log (usestable.mjs),
// built from these same events, so a refold rebuilds them exactly; the snapshot holds no row. `uses.projected` (v13) is still
// folded into its own index, so an old log refolds as before; no reader reads it any more.
// v16: the owner's three corrections to the uses index (6 Dec 2026; process/research/uses-store-targeted-06dec.md, last
// section). A set may be sent as a change against the module's current set (`base`): its slices carry the rows added and the
// identities of those removed (`gone`), its header the new set's row count and digest. Once all its parts have arrived it is
// `ready` but stays pending; the object, which holds the rows, checks the set it forms against the digest and, where it
// matches, appends `uses.current {module, set, base}` (a kind only the object writes), on which the fold makes it current, its
// `chain` the sets it was formed from back to a whole one. A whole set completes as before. A set no longer kept (superseded,
// or dropped while arriving) has its events retired to small stubs by the object; the fold reads a stub as the part it stands
// for (it reads no row), so a refold gives the same state. An old log folds exactly as under v15.
// v17: a job blocked again (blocked, unblocked, blocked) is a second block, keyed by its own instance (tool jobevents.mjs
// blockInstance), so it now reaches the log instead of 409ing. "Blocked twice" is the design's: a new block naming a module an
// ENDED block of the same job named (design part 4 §10), not any second job.blocked; a job.blocked while the job is still
// blocked re-asserts that block (no second block, no step; v18 takes the new `by`, as the tool does, not a union). An old log folds as before save that
// a re-assertion no longer counts as blocked twice. And a full declaration saying a module is not converted no longer resets
// one whose job is open (in progress, blocked, ready to merge) or whose design question is with ARCH to needs-conversion; and
// a job closed unmerged on a module not yet converted lands it in needs-conversion, not needs-work (its conversion is still
// to do, so the next conversion job is taken, not refused as a second conversion).
// v18: a test fact names its run (ran_at) and the store keeps one entry per run (the same run re-sent is not a second);
// blocks keep their own time on the two paths (see job.blocked and job.unblocked). An old log folds as under v17.
// v19: no change of meaning; a refold, because the object now passes each event's key into the fold (worker.js), so the
// v18 block times read from keys hold for the events already folded without them.
// (v19, unchanged) The store decides, part 2 (7 Dec): two job facts the tool sends where they happen — `job.ready {pr}` (ready
// marked the pull request ready) and `job.head {pr, head}` (a push, a test's merge of its base, an opening or a mark gives
// the pull request a head). The first of either a product's log holds switches their rule on for that product (s.marks); a
// log without them folds to the very state it folded to before (no version bump: nothing already folded changes meaning).
// Under the rule a job is ready-to-merge only while it is marked ready and its newest run at its current head passed after
// every notice (transition.mjs `marks`), so it holds its running slot until then, and a new head takes a ready job back to
// running; a held-flaw job its own unblock ends goes on instead of landing in needs-work with its pull request open. The
// jobs open when the rule switched on, with a run recorded, keep the old rule until they end (`legacy`): the old tool may
// have marked them ready, which the store was never told.
// (v19, unchanged) The store decides, part 3 (7 Dec): a test fact may name its run by the id `p4 test` makes and writes in its
// test record (`run`); a run with an id is the same run only where the id is the same (two passing runs at one head in one
// minute are two). A fact without one is matched by ran_at as before, so a log without ids folds as it did (no version bump).
// (v19, unchanged) Uses data out of GitHub, part 2 (PROCESS #74): a branch's uses sets and the before sets a merge replaces.
// A uses set (its parts) may name a `branch`: once complete it is that branch's set of the module (s.uses_branch[branch][module],
// at most one), not the module's current set; a set sent as a change on a branch may be based on the current set or on the
// branch's own set of the module, and the object forms it and records it with its own `uses.current` naming the branch.
// `uses.none {module, branch}` says the module has no set on the branch (a drop). `uses.merged {branch, pr, commit, head}`
// makes each module's branch set current where it was formed from the current set, or is whole (or is none), and keeps the
// set it replaces as a past entry (s.uses_past[module]: { set, after, pr, seq, was?, chain?, stale? }, at most USES_PAST_CAP,
// its before and after sets' rows kept) until that merge's
// `notify.done {pr}`; where the branch set was formed from a set no longer current, the current set is kept and the module
// flagged stale (s.uses_stale) until a set read at the merge arrives. `uses.closed {branch}` drops the branch's sets. These
// three maps are made only when such an event comes, so a log without them folds to the very state it folded to before (no
// version bump; the uses tables' form is unchanged too).
// (v19, unchanged) A change-signal answered by a later verdict (9 Dec; the tool now tells each change of work as it happens):
// at a round boundary, a `finished` verdict in a round record the store took after a module's newest signal no longer lets that
// signal refute DONE (doneOf). Without it a signal sent while a new tranche's round held every requirement, its scope then
// narrowed, kept the module needs-work in the store for ever while the tool said finished. It reads only a log holding a signal
// followed by such a verdict; civicsmith's holds none that it changes (compat-civicsmith.test.mjs), so no version bump.
// (v19, unchanged) A module's standing pass (simulator G6 (b), 9 Dec): a test fact for a job already merged or closed is
// kept on the job's row at its run's own time and steps no machine (job.tests below); `state import`/`reconcile` send one
// for the newest merged job of each converted module with no work, so doneOf can prove Done clause 3 for a module converted
// before the store held its runs. A log with no run sent after its job ended folds as before (no version bump). And a close
// that found nothing to change (job.closed {pr, nothing_to_change: true}, which the tool sends from 9 Dec under a key of its
// own) answers the notice its job took (notice_open), and marks a job a plain close already ended; a log with none folds as
// before.
// (v19, unchanged) ARCH's block in the round record (10 Dec; civicsmith's plane, pull request 2204): an entry `blocked` with no
// `by` for a module's running job takes the job to held-flaw, freeing its slot, as the tool reads the entry (archBlocks below);
// the entry gone, the job goes on. A round record with no such entry for a running job changes no job row and moves nothing, so
// a log without one folds as before (civicsmith's trimmed log folds unchanged: compat-civicsmith.test.mjs). No version bump:
// a refold of civicsmith's log (about 900 MB) is not paid for it. So an object keeps the state it folded before this change
// until its round record is written again with the entry; a later refold reads the round records already in the log this way.
// (v19, unchanged) A notice's reasons set retired that no job carries leaves the index (noticereasons.mjs reasonsPrune): at the
// merge or nothing-to-change close of the job that carried it, or its clearing. A log with no notice.reasons folds as before;
// entries an object retired before this change stay in its kept state until a refold, which drops them; no version bump.
// (v19, unchanged) Answering a notice in the store (process/research/notice-answer-design-12dec.md, PR 1): `notice.answered`
// {pr, provider, module, commit, files, passed: true, count} indexes the answer (s.notice_answered), marks the told module
// answered in the history, and steps no machine; `notice.carried` may name the job's notice count (`seq`), and then is kept
// on the open job's row (notice_seq, notices) and not taken by an ended job; at a job's end its notices stop counting (row
// `carried`). A log with neither a `notice.answered` nor a counted carry folds as before (compat-civicsmith.test.mjs): the
// carry without `seq` is folded exactly as it was, so no version bump.
// (v19, unchanged) A notice recorded after its merge (12 Dec; civicsmith's scheduler and tasks, pull requests 2485 and 2492):
// `notice.arrived` reaches an open job only where the job was open at the notice's merge, or carries the notice
// (openedAfterMerge below). A job opened after the merge and not told of it keeps its pass and its state; where it is a told
// job the notice is its module's change-signal. No version bump: an object keeps what it folded (a job held so is released by
// its next pass, as before), and a later refold reads the notices already in the log this way.
import { step } from './transition.mjs';
import { applyIface, ifaceValid } from './iface.mjs';
import { answeredValid, applyAnswered, applyCarried, applyCleared, applyReasons, carriedEnded, carriedHeld, carriedRowEnded, carriedValid, clearedHeld, clearedValid, reasonsHeld, reasonsKey, reasonsValid } from './noticereasons.mjs';
import { initialHistory, openRound, recordMove, recordMerge, recordTold, recordNotifyDone, answer } from './history.mjs';

export const REDUCER_VERSION = 19;

// The bounded tail of s.effects_log kept in the folded state (PR 3 ruling (6)): the log is a diagnostic readout, never read back
// by the fold, so an old entry falling off it changes no state.
export const EFFECTS_LOG_CAP = 1000;

export const KINDS = new Set([
  'module.declared', 'charter.set', 'stop.set', 'stop.lift', 'scope.widen', 'slots.set', 'owner.words',
  'plan.set', 'plan.advance',
  'job.opened', 'job.kind', 'job.starter', 'job.mergedby', 'job.session', 'job.tests', 'job.blocked', 'job.unblocked', 'job.merged', 'job.closed',
  // The store decides, part 2: a job's ready mark and its pull request's head, sent by the tool where they happen.
  'job.ready', 'job.head',
  'tranche.dropped',
  'notice.arrived', 'notify.done',
  // Change-signal and structural facts the per-module machine reacts to (build-plan redesign, v9). They carry the module they
  // target; nothing emits them yet (the tool side and the orchestration that fans them land in later PRs), so adding them is
  // additive — the refold of an existing log never encounters one.
  'requirement.changed', 'test.evolved', 'walk.flaw', 'module.split', 'test.moved', 'iface.changed-by-job', 'providerref.changed',
  // The round boundary (v10). Usually DERIVED from the round record (record.put 'round'); an explicit event is accepted too.
  'round.advanced',
  'session.created', 'session.archived', 'record.put', 'hook.post_tool_use',
  // The session-liveness condition input (v11): {session, live} — the reconciliation of a session against its real liveness.
  'session.liveness',
  // The rich uses projection (v13): a module's uses-file content at a commit where its code merged (no reader reads it since v15).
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
  // An interface record (design part 2 §10 rule 6; iface.mjs): a cache of one module's means, kept as a small index while live.
  // Additive: an earlier log never holds one, so no refold is needed.
  'iface.record',
  // A notice's full reasons (noticereasons.mjs): one told module's set for one merge and provider, as pieces of text, kept as
  // a small index; and which job carries which set. Additive: an earlier log never holds one, so no refold is needed.
  'notice.reasons', 'notice.carried',
  // The notices of a module cleared from the waiting work unanswered (its conversion merged): their sets go (noticereasons.mjs).
  'notice.cleared',
  // A notice answered in the store: the told module's related tests passed on the tranche's commit (noticereasons.mjs).
  // Additive: an earlier log never holds one, so no refold is needed.
  'notice.answered',
]);

export const initial = () => ({
  v: REDUCER_VERSION, seq: 0, last_at: null,
  modules: {}, jobs: {}, sessions: {},
  charter: null, charter_log: [], scope_log: [], stop: null, slots: null, words: [], records: {},
  plan: null,
  hooks: { seen: 0, unknown: 0 },
  // v9 (build-plan redesign): the per-module machine's by-products, kept alongside the field-bag.
  effects_log: [],   // every transition that emitted an effect / flag / hold — a PR-4 layer consumes the orchestration effects
  meta_queue: {},     // job.kind/starter/session/mergedby that arrived before their job.opened, by pr; applied on open
  pre_opened: {},     // lifecycle facts (tests/blocked/unblocked/merged/closed) that arrived before their job.opened, by pr
  // v10 (build-plan redesign PR 4): the orchestration layer's own state, fed by the merge transition's effects.
  round: null,        // the round the store knows: { tranche, round, since, at, resolved } (from the round record / round.advanced)
  frontier: null,     // the current plan's merge-frontier: { module, order, pr, at } — it and every earlier module are frozen
  slot_holders: {},   // module -> { pr, at }: the modules whose state holds a slot (in-progress / ready-to-merge)
  archive_owed: {},   // pr -> { pr, module, session, on: merge|close, at, held }: the archive the terminal transition owes
  notices_owed: {},   // pr -> { pr, module, at }: a non-conversion merge whose notice->users fan-out is not yet done
  // v13 (build-plan redesign PR 9): module -> { commit, reader_version, blob, seq, at, has }: the latest uses projection's index;
  // its content is the body of event `seq` (has: false where the projection carried none).
  uses_projected: {},
  // v15 (Decision C): module -> { commit, reader_version, blob, set, slices, rows, seq, at, complete: true }: the module's
  // current complete uses set (its rows are in the worker's SQL tables); and `${module}|${set}` -> the sets still arriving.
  uses_index: {},
  uses_pending: {},
  // v14 (build-plan redesign PR 10): the bounded versioning window — { why, rounds, merges } (history.mjs)
  history: initialHistory(),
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

// Was this open job opened after the merge a notice tells of, without being told of it? Read off recorded facts alone: the
// merged pull request's merge time in the store (recorded once GitHub has merged it, so never before the merge) and the
// job's opening (where only bounded, its lower bound). Such a job's branch was made, and each of its runs begun, after the
// merge was in the tranche: `p4 test` runs on the job's head merged with the tranche's newest commit. A job that carries the
// notice (a `notice.carried` naming it: `open` copied it from the waiting work, or notify told the job) is told, and is
// reached as before, its count and the store's hold agreeing. A notice naming no provider, or a merge the store does not
// hold merged, proves nothing: the job is reached (fail-safe).
const OPEN_JOB_STATES = new Set(['in-progress', 'ready-to-merge', 'blocked-provider', 'held-flaw']);
function openedAfterMerge(s, j, b, from) {
  if (!from || from.state !== 'merged' || !from.merged_at || typeof b.provider !== 'string') return false;
  const opened = j.opened.bound === 'exact' ? j.opened.at : j.opened.after;
  if (!opened || !(ms(opened) > ms(from.merged_at))) return false;
  const c = s.notice_carried ? s.notice_carried[reasonsKey(b.pr, b.provider, b.module)] : null;
  return !(c && String(c.job) === String(j.pr));
}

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
    } else if (e.type === 'notice->users' && kind === 'job.merged' && pr != null) {
      s.notices_owed[String(pr)] = { pr, module, at: ev.at }; // a non-conversion merge owes its fan-out (the tool's notify)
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
  openRound(s, { tranche, round, since: id.since || ev.at, at: ev.at }); // v14: the boundary's own moves land in the new round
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

// Record a transition's effects/flags/holds (only when it emitted something), keeping a bounded tail (v11).
function logEffect(s, entry) {
  s.effects_log.push(entry);
  if (s.effects_log.length > EFFECTS_LOG_CAP) s.effects_log.splice(0, s.effects_log.length - EFFECTS_LOG_CAP);
}
function recordEffects(s, ev, module, pr, kind, res) {
  if ((res.effects && res.effects.length) || (res.flags && res.flags.length) || (res.holds && res.holds.length)) {
    logEffect(s, { seq: ev.seq, at: ev.at, module: module || null, pr: pr ?? null, kind, effects: res.effects || [], flags: res.flags || [], holds: res.holds || [] });
  }
}

// Route one event through the per-module machine for a DECLARED module, write back build_state + the three fields, and record
// the effects. A module that was never declared (module.declared) carries no build_state — the field-bag still folds for it,
// but the machine does not track it (and s.modules stays the declared-modules map the views' uses-known check reads).
function routeStep(s, module, kind, body, cond, ev, pr = null) {
  const m = s.modules[module];
  if (!m) return null;
  const from = m.build_state; const pendingBefore = !!m.reentry_pending;
  const res = step(m.build_state, fieldsOf(m), { kind, body }, cond);
  m.build_state = res.build_state;
  m.own_fail_count = res.fields.own_fail_count;
  m.reentry_pending = res.fields.reentry_pending;
  m.notice_open = res.fields.notice_open;
  // A change-signal the machine took (not an impossible pair) is remembered for the DONE predicate; a notice reaching an open
  // job is the job's to answer (notice_open), not standing work.
  if (SIGNALS.has(kind) && !res.flags.includes('impossible') && !(kind === 'requirement.changed' && body && body.met === true)
    && !(kind === 'notice.arrived' && Object.values(s.jobs).some((j) => j.state === 'open' && j.module === module))) m.signal_at = ev.at;
  recordEffects(s, ev, module, pr, kind, res);
  consume(s, ev, module, pr, kind, res);
  recordMove(s, ev, module, kind, body, pr, from, m.build_state, pendingBefore, !!m.reentry_pending, res.holds || []); // v14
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

// A lifecycle fact (tests/blocked/unblocked/merged/closed) that reached the store before its job.opened: flag it and queue it
// by pr (do NOT fold blind). job.opened replays the queue once the job exists.
function queuePre(s, ev) {
  const pr = String(ev.body.pr);
  (s.pre_opened[pr] ||= []).push(ev);
  logEffect(s, { seq: ev.seq, at: ev.at, module: null, pr: ev.body.pr, kind: ev.kind, effects: [], flags: ['lifecycle-before-opened'], holds: [] });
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
    case 'notice.arrived': req(typeof b.module === 'string', 'notice.arrived: {module, provider?, pr?, items?, places?}'); req((b.items == null || Array.isArray(b.items)) && (b.places == null || Array.isArray(b.places)), 'notice.arrived: items and places are lists'); break;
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
    case 'iface.record': ifaceValid(b); break;
    case 'notice.reasons': reasonsValid(b); break;
    case 'notice.carried': carriedValid(b); break;
    case 'notice.cleared': clearedValid(b); break;
    case 'notice.answered': answeredValid(b); break;
    case 'round.advanced': req((b.round == null || Number.isInteger(b.round)) && (b.tranche == null || typeof b.tranche === 'string') && (b.modules == null || Array.isArray(b.modules)), 'round.advanced: {tranche?, round?, modules?}'); break;
    default:
  }
}

const job = (s, pr) => s.jobs[String(pr)];

// ---- a message received twice ----
// The store keeps no log of the messages it took, so a message sent again (a command re-run after a timeout, an older tool's
// re-send under the same natural key) is known by the rows it would change: `repeated(s, ev)` is true where the state already
// holds what the message says, and the object then answers it as a duplicate and applies nothing. A fact a row must keep for
// this is kept on that row: the plan's last advance (`plan.advance`, a fresh key each act: tool charter.mjs planAdvanceCmd
// sends an owed one again), the block instances a job took (`block_ats`: tool commands.mjs push reads `duplicate` to tell a
// block recorded before from a new one), a module's last change-signal (`signal_key`), and the last tranche dropped.
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const SIGNAL_ROUTED = new Set(['requirement.changed', 'test.evolved', 'walk.flaw', 'iface.changed-by-job', 'providerref.changed', 'module.split']);
export function repeated(s, ev, held = {}) {
  const { kind, body: b = {} } = ev;
  const by = b.by || ev.actor || null;
  if (kind.startsWith('job.')) {
    // (a job whose row went at its end is read as its module's row keeps it: endJobRow)
    const j = job(s, b.pr) || endedJob(s, b.pr);
    if (!j) {
      // a job released at its end that its module no longer keeps whole: its pull request and end are kept (releasedJob), and
      // no fact of it changes anything now (its row is gone, and it is neither the module's newest job nor its proof)
      if (releasedJob(s, b.pr)) return true;
      if ((s.pre_opened[String(b.pr)] || []).some((e) => e.key === ev.key)) return true;
      return META.has(kind) && metaHeld(s.meta_queue[String(b.pr)], kind, b);
    }
    // of a job whose row went only a late run, and a close found to have changed nothing, are taken
    if (j.ended && kind !== 'job.tests' && kind !== 'job.closed') return true;
    switch (kind) {
      case 'job.opened': return true;
      case 'job.kind': return j.kind === b.kind;
      case 'job.starter': return (j.started_by ?? null) === (b.started_by || null);
      case 'job.mergedby': return (j.merged_by ?? null) === (b.by || null);
      case 'job.session': return j.session === b.session;
      case 'job.tests':
        if (b.run) return j.tests.some((t) => t.run === b.run);
        return !!b.ran_at && j.tests.some((t) => t.ran_at === b.ran_at && t.passed === b.passed);
      case 'job.ready': return !!s.marks && (j.state !== 'open' || !!j.ready_at);
      case 'job.head': return !!s.marks && (j.state !== 'open' || j.head === b.head || (j.heads || []).includes(b.head));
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
      case 'job.merged': return j.state === 'merged' && (b.by == null || b.by === j.merged_by);
      case 'job.closed': return j.state === 'closed' && (b.nothing_to_change !== true || !!j.nothing_to_change);
      default: return false;
    }
  }
  switch (kind) {
    case 'module.declared':
      return b.modules.every((m) => { const p = s.modules[m.name]; return !!p && (!('order' in m) || (p.order ?? null) === (m.order ?? null)) && (!('uses' in m) || same(p.uses, m.uses || [])) && (!('converted' in m) || !!p.converted === !!m.converted); });
    case 'charter.set': { const c = s.charter; return !!c && c.words === b.words && c.kind === b.kind && (c.n ?? null) === (b.n ?? null) && c.notices === charterNotices(s, b) && (c.by ?? null) === by && (c.source ?? null) === (b.source || null); }
    case 'stop.set': return !!s.stop && s.stop.words === (b.words || '') && (s.stop.by ?? null) === by;
    case 'stop.lift': return !s.stop;
    case 'scope.widen': return s.scope_log.some((e) => (e.by ?? null) === by && e.words === (b.words || '') && same(e.modules, b.modules || null) && e.what === (b.what || ''));
    case 'slots.set': return !!s.slots && s.slots.number === Number(b.number) && s.slots.words === (b.words || '');
    case 'owner.words': return s.words.some((w) => w.text === b.text && w.where === (b.where || ''));
    case 'plan.set': return !!s.plan && same(s.plan.purposes, b.purposes) && s.plan.current === (Number.isInteger(b.current) ? b.current : 0) && (s.plan.by ?? null) === by;
    case 'plan.advance': return !!s.plan && s.plan.advance === ev.key;
    case 'tranche.dropped': return s.last_drop === b.tranche;
    case 'notice.arrived': {
      // the merge's told row holds this user told with these items and places (history.mjs recordTold)
      // or the told module's row names it its last signal (a merge the store does not hold merged has no told row)
      if (s.modules[b.module]?.signal_key === ev.key) return true;
      const t = b.pr != null ? s.history?.merges?.[String(b.pr)]?.told?.[b.module] : null;
      return !!t && (t.provider ?? null) === (b.provider ?? null) && (b.items || []).every((x) => t.items.includes(x) || t.items_n > t.items.length) && (b.places || []).every((x) => t.places.includes(x) || t.places_n > t.places.length);
    }
    case 'notify.done': {
      const k = String(b.pr);
      const m = s.history?.merges?.[k];
      return !s.notices_owed[k] && (!m || !!m.done_at) && !Object.values(s.uses_past || {}).some((l) => l.some((x) => String(x.pr) === k));
    }
    case 'test.moved': return !!s.modules[b.to] && s.modules[b.to].signal_key === ev.key;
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
    case 'uses.projected': { const p = s.uses_projected?.[b.module]; return !!p && p.commit === b.commit && p.reader_version === b.reader_version && (p.blob ?? null) === (b.blob ?? null); }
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
    case 'iface.record': return (s.iface?.[b.module] || []).some((e) => e.digest === b.digest && e.means_version === b.means_version && e.reader === b.reader && e.commit === b.commit);
    case 'notice.reasons': return reasonsHeld(s, b);
    case 'notice.carried': return carriedHeld(s, b);
    case 'notice.cleared': return clearedHeld(s, b);
    case 'notice.answered': return s.notice_answered?.[reasonsKey(b.pr, b.provider, b.module)]?.commit === b.commit;
    default:
      if (SIGNAL_ROUTED.has(kind)) return !!s.modules[b.module] && s.modules[b.module].signal_key === ev.key;
      return false;
  }
}
// A job whose row went at its end, as its module keeps it (endJobRow): its pull request alone is known of it.
/** A job released at its end: its module's row keeps its pull request and end state (`released`); null where none. */
export const releasedJob = (s, pr) => { for (const m of Object.values(s.modules)) if (m.released?.[String(pr)]) return m.released[String(pr)]; return null; };
export const endedJob = (s, pr) => { for (const m of Object.values(s.modules)) for (const x of m.ended || []) if (String(x.pr) === String(pr)) return x; return null; };
const META = new Set(['job.kind', 'job.starter', 'job.mergedby', 'job.session']);
// metadata queued for a job not yet opened
function metaHeld(q, kind, b) {
  if (!q) return false;
  if (kind === 'job.kind') return q.kind === b.kind;
  if (kind === 'job.starter') return 'started_by' in q && q.started_by === (b.started_by || null);
  if (kind === 'job.mergedby') return 'merged_by' in q && q.merged_by === (b.by || null);
  return q.session === b.session;
}

// A job's opening time as known: exact, or only an upper bound ("no later than") with an optional lower bound.
const openedOf = (b, at) => ({ at, bound: b.bound === 'no-later-than' ? 'no-later-than' : 'exact', after: b.opened_after || null });

// Derive the gating charter from a purpose and log it. The build plan drives the charter — gating (next, the merge gate) reads
// the charter unchanged — so a purpose's name is the charter's words and its kind/n the charter's. The default purpose (plan
// exhausted) is an ordinary purpose named "default". A purpose set to send no notices (`notices: "none"`) makes the charter's
// notices 'none', which notify reads: its merges tell no module.
// A charter set while the current purpose sends no notices keeps them none.
const charterNotices = (s, b) => (s.plan?.purposes?.[s.plan.current]?.notices === 'none' ? 'none' : b.notices || 'hold');
const charterFromPurpose = (s, p, { at, by, notices = 'hold', source = null }) => {
  s.charter = { words: p.name, kind: p.kind, n: p.n ?? null, notices: p.notices === 'none' ? 'none' : notices, by, at, source };
  s.charter_log.push({ at, kind: p.kind, words: p.name, by });
};

export function apply(s, ev) {
  const { kind, at, body: b } = ev;
  s.seq = ev.seq;
  s.last_at = at;
  // A fact of a job whose row went at its end (its module keeps it: endJobRow) is taken by that row, put back for it: a late
  // run (an import's standing pass), a close found to have changed nothing; released again below where nothing is owed.
  if (kind.startsWith('job.') && !s.jobs[String(b.pr)] && !endedJob(s, b.pr) && releasedJob(s, b.pr)) return s; // (repeated)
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
          if (bs !== prev.build_state) recordMove(s, ev, m.name, 'module.declared', {}, null, prev.build_state, bs, !!prev.reentry_pending, !!prev.reentry_pending); // v14
          next.own_fail_count = prev.own_fail_count || 0;
          next.reentry_pending = !!prev.reentry_pending;
          next.notice_open = !!prev.notice_open;
          if (prev.signal_at) next.signal_at = prev.signal_at;
          if (prev.signal_key) next.signal_key = prev.signal_key;
          if (prev.ended) next.ended = prev.ended;
          if (prev.released) next.released = prev.released;
        } else {
          next.build_state = converted ? 'needs-work' : 'needs-conversion';
          next.own_fail_count = 0; next.reentry_pending = false; next.notice_open = false;
        }
        s.modules[m.name] = next;
        if (!(prev && prev.build_state)) seedFromOpenJob(s, m.name, ev); // v12: a module declared after its job opened
      }
      break;
    case 'charter.set':
      s.charter = { words: b.words, kind: b.kind, n: b.n ?? null, notices: charterNotices(s, b), by: b.by || ev.actor, at, source: b.source || null };
      s.charter_log.push({ at, kind: b.kind, words: b.words, by: s.charter.by });
      break;
    case 'stop.set': s.stop = { words: b.words || '', at, by: b.by || ev.actor }; break;
    case 'stop.lift': s.stop = null; break;
    case 'scope.widen': s.scope_log.push({ at, by: b.by || ev.actor, words: b.words || '', modules: b.modules || null, what: b.what || '' }); break;
    case 'slots.set': s.slots = { number: Number(b.number), words: b.words || '', at }; break;
    case 'owner.words': s.words.push({ at, text: b.text, marked: /^(Decision|Instruction):/.test(b.text), where: b.where || '' }); break;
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
        merged_at: null, closed_at: null, merged_by: meta.merged_by || null, label: b.label || null,
      };
      delete s.meta_queue[pr];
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
      if (j) j.kind = b.kind; else (s.meta_queue[String(b.pr)] ||= {}).kind = b.kind;
      // v12: a conversion merge tells no module — a kind naming an already-merged job a conversion withdraws the fan-out it owed
      if (j && b.kind === 'conversion') { delete s.notices_owed[String(b.pr)]; if (j.state === 'merged') usesNotified(s, b.pr); }
      break;
    }
    case 'job.starter': { const j = job(s, b.pr); if (j) j.started_by = b.started_by || null; else (s.meta_queue[String(b.pr)] ||= {}).started_by = b.started_by || null; break; }
    case 'job.mergedby': { const j = job(s, b.pr); if (j) j.merged_by = b.by || null; else (s.meta_queue[String(b.pr)] ||= {}).merged_by = b.by || null; break; }
    case 'job.session': {
      const j = job(s, b.pr);
      if (j) j.session = b.session; else (s.meta_queue[String(b.pr)] ||= {}).session = b.session;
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
      j.tests.push({ at, passed: b.passed, count: b.count || null, cause: b.cause || 'unknown', ...(b.ran_at ? { ran_at: b.ran_at } : {}), ...(b.run ? { run: b.run } : {}), ...(commit ? { commit } : {}) });
      if (b.passed === true) answer(s, j.module, at, 'pass', b.pr); // v14: a pass after a notice answers it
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
      // a head the job had already (a late fact for an older commit) does not take it back: the heads it took are kept
      else { if (j.head === b.head || (j.heads || []).includes(b.head)) break; if (j.head) j.heads = [...(j.heads || []), j.head]; j.head = b.head; j.head_at = at; }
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
    case 'job.merged': {
      const j = job(s, b.pr);
      if (!j) { queuePre(s, ev); break; }
      // Contradictory terminal (finding (b)): the FIRST terminal stands. A merge after a close flags and does not overwrite.
      if (j.state === 'closed') { if (s.modules[j.module]) recordEffects(s, ev, j.module, b.pr, 'job.merged', { flags: ['contradictory-terminal'] }); break; }
      // An already-merged pr: idempotent — keep order-independent merged_by up to date, no re-transition.
      if (j.state === 'merged') { j.merged_by = b.by || j.merged_by || ev.actor; break; }
      // merged_by is order-independent (v8): a new job.merged {pr} carries no `by`, so it falls back to a merged_by a
      // job.mergedby already set, else the event's actor — and it never overwrites an already-set value with null. An old
      // job.merged {pr, by} still folds by its own `by`.
      j.state = 'merged'; j.merged_at = at; j.merged_by = b.by || j.merged_by || ev.actor; j.merge_bound = b.bound || 'exact';
      carriedEnded(s, b.pr); // the notices' sets it carried are answered (noticereasons.mjs)
      carriedRowEnded(j); // its notices and notice count stop counting
      recordMerge(s, j, at); // v14: what this merge tells whom
      if (j.kind === 'conversion' && s.modules[j.module]) { s.modules[j.module].converted = true; s.modules[j.module].converted_at = at; }
      if (j.kind === 'conversion') usesNotified(s, b.pr); // a conversion tells no one: the sets its merge replaced are needed no more
      const unblocked = endBlocks(s, j.module, at);
      // This module's own merge → merged-frozen (+ freeze-frontier/free-slot/archive-session/notice→users via the machine).
      if (s.modules[j.module]) routeStep(s, j.module, 'job.merged', b, { kind: j.kind, of_this_module: true, session_liveness: livenessOf(s, j.session) }, ev, b.pr);
      // Each dependent whose block just ended (derived-unblock) takes its own slot back: blocked-provider → in-progress. (The
      // merge's other effects — the frontier freeze, the slot, the archive owed, the owed notice fan-out — are consumed by the
      // orchestration layer in routeStep.)
      // Guard on blocked-provider so a provider merge never looks like the dependent's OWN merge (the one-job-per-module norm).
      for (const upr of unblocked) {
        const d = s.jobs[upr];
        if (d && s.modules[d.module] && s.modules[d.module].build_state === 'blocked-provider') {
          routeStep(s, d.module, 'job.merged', { pr: d.pr }, { kind: d.kind, of_this_module: false, unblocks: true, pass_stands: passStands(d), ...markCond(s, d) }, ev, upr);
        }
      }
      break;
    }
    case 'job.closed': {
      const j = job(s, b.pr);
      if (!j) { queuePre(s, ev); break; }
      if (j.state === 'merged') { if (s.modules[j.module]) recordEffects(s, ev, j.module, b.pr, 'job.closed', { flags: ['contradictory-terminal'] }); break; }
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
          carriedEnded(s, b.pr);
          answer(s, j.module, at, 'nothing-to-change', b.pr);
          if (jobsOfModule(s, j.module)[0] === j) answered();
        }
        break;
      }
      j.state = 'closed'; j.closed_at = at; j.close_bound = b.bound || 'exact';
      carriedRowEnded(j); // its notices and notice count stop counting
      if (nothing) answered();
      if (b.nothing_to_change === true) { j.nothing_to_change = true; carriedEnded(s, b.pr); answer(s, j.module, at, 'nothing-to-change', b.pr); } // v14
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
    case 'notice.arrived': {
      // v10: the notice→users fan-out of a merge arrives as one notice.arrived per told user, {module, provider, pr, items[],
      // places[]} (the tool's notify mirror). A conversion merge tells no module: a notice naming one is refused (flagged), and
      // neither the job row nor the machine takes it.
      const from = b.pr != null ? s.jobs[String(b.pr)] || endedJob(s, b.pr) : null;
      if (from && from.kind === 'conversion') {
        logEffect(s, { seq: ev.seq, at, module: b.module, pr: b.pr, kind, effects: [], flags: ['notice-from-conversion'], holds: [] });
        break;
      }
      // A notice reaching an open job makes it run its tests again (standing()/owed "test again"). A notice for a module with no
      // open job is carried by the waiting-work RECORD the tool reads at next-job (round.mjs), and re-enters the machine below.
      // A job opened after the notice's merge that was never told of it is not reached (openedAfterMerge): the fan-out is
      // recorded when notify ends, which can be long after the merge (civicsmith, 12 Dec: pull request 2367 merged 00:40Z, its
      // notices recorded 15:39Z, holding jobs opened 15:06Z and 15:27Z that no carry had told).
      const open = Object.values(s.jobs).filter((j) => j.state === 'open' && j.module === b.module);
      const late = open.filter((j) => openedAfterMerge(s, j, b, from));
      for (const j of open) if (!late.includes(j)) j.notice_at = at;
      const mm = s.modules[b.module];
      if (mm) mm.signal_key = ev.key; // the same notice sent again is known (repeated)
      // Such a job's runs are its whole module's tests on its head merged with a tip that holds the merge, so a pass of its
      // own answers the notice; a told job's are only the related tests of the notices it carries, so this one stays its
      // module's (the waiting-work entry notify wrote, for the module's next job) and is remembered as a change-signal.
      const covers = late.find((j) => j.kind !== 'told' && j.tests.length && j.tests[j.tests.length - 1].passed);
      recordTold(s, b, at, mm ? mm.build_state : null, covers ? { at: covers.tests[covers.tests.length - 1].at, by: 'pass', pr: covers.pr } : null); // v14: the merge's fan-out, per told user
      if (mm && late.length && late.length === open.length && OPEN_JOB_STATES.has(mm.build_state)) {
        if (late.some((j) => j.kind === 'told')) mm.signal_at = at;
        break; // the machine is not stepped: no notice_open, and a ready job stays ready
      }
      // The machine: a notice invalidates an open job's pass (notice_open), or re-enters a settled module — into the current
      // plan, or, where the module is at/before the merge-frontier (frozen), as reentry_pending for the next round.
      if (mm) routeStep(s, b.module, 'notice.arrived', b, { before_frontier: beforeFrontier(s, b.module) }, ev, null);
      break;
    }
    case 'notify.done': delete s.notices_owed[String(b.pr)]; recordNotifyDone(s, b.pr, at); usesNotified(s, b.pr); break; // v12: the owed fan-out is s.notices_owed alone
    // Change-signal and structural facts (v9): routed through the machine for the module they name, with the merge-frontier fed
    // (v10). provider_job_open is PR 5's condition feed (safe default here). module.split supersedes; test.moved targets `to`.
    case 'requirement.changed':
    case 'test.evolved':
    case 'walk.flaw':
    case 'iface.changed-by-job':
    case 'providerref.changed':
      if (s.modules[b.module]) s.modules[b.module].signal_key = ev.key; // the same signal sent again is known (repeated)
      if (s.modules[b.module]) routeStep(s, b.module, kind, b, { before_frontier: beforeFrontier(s, b.module), provider_job_open: false }, ev, null);
      break;
    case 'module.split':
      if (s.modules[b.module]) s.modules[b.module].signal_key = ev.key;
      if (s.modules[b.module]) routeStep(s, b.module, 'module.split', b, {}, ev, null);
      break;
    case 'test.moved':
      if (s.modules[b.to]) s.modules[b.to].signal_key = ev.key;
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
      s.records[b.key] = { seq: ev.seq, at }; // the data itself lives in its own table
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
    // v13: the latest uses projection of a module, as an index; the content is this event's body (GET /uses reads it by seq).
    case 'uses.projected':
      (s.uses_projected ||= {})[b.module] = { commit: b.commit, reader_version: b.reader_version, blob: b.blob ?? null, seq: ev.seq, at, has: b.uses != null || b.had_uses === true };
      break;
    // v15: a uses set's header or one of its slices; the set becomes the module's current one once all have arrived.
    case 'uses.set': case 'uses.slice': case 'uses.current': applyUses(s, ev); break;
    // a branch's uses sets made current at its merge, dropped at its close; a module with none on a branch
    case 'uses.merged': case 'uses.closed': case 'uses.none': case 'uses.copy': applyUses(s, ev); break;
    // the product's uses data has moved into the store (written once its two-way check has passed): from here on its one home
    case 'uses.migrated': s.uses_migrated = { tip: b.tip, main: b.main ?? null, modules: b.modules, seq: ev.seq, at: ev.at }; break;
    // the way back: the uses files are the data again (written back from the store and committed at `tip`), so no mark stands
    case 'uses.unmigrated': s.uses_migrated = null; break;
    // an interface record: the newest of the module's kept as an index, its record in this event's body (iface.mjs)
    case 'iface.record': applyIface(s, ev); break;
    // a notice's full reasons: the index of its pieces, their text in the events' bodies; and the job that carries a set
    case 'notice.reasons': applyReasons(s, ev); break;
    case 'notice.carried': applyCarried(s, ev); break;
    case 'notice.cleared': applyCleared(s, ev); break;
    // a notice answered in the store (its related tests passed): indexed, and the told module answered in the history; no
    // machine steps (notice_open and build_state are left as they are), and its set goes unless a job carries it
    case 'notice.answered': {
      applyAnswered(s, ev);
      const from = s.jobs[String(b.pr)] || endedJob(s, b.pr);
      if (!(from && from.kind === 'conversion')) recordTold(s, b, at, s.modules[b.module] ? s.modules[b.module].build_state : null, { at, by: 'notice-answered', commit: b.commit, tests: b.count });
      break;
    }
    case 'hook.post_tool_use': fromHook(s, ev); break;
    default:
  }
  if (back && s.jobs[String(b.pr)] === back) endJobRow(s, back, { counted: true });
  if (RELEASING.has(kind)) release(s);
  return s;
}

// ---- rows deleted when their need ends ----
// The messages after which an ended job, or an archived session, may be owed nothing any more.
const RELEASING = new Set(['job.merged', 'job.closed', 'job.kind', 'job.session', 'notify.done', 'session.archived', 'session.liveness', 'hook.post_tool_use',
  'notice.carried', 'notice.cleared', 'notice.answered', 'uses.merged']);
// What an ended job is still owed: its session's archive, its merge's notices, a notice it carries (a closed job's, until the
// notice is cleared or carried by another), the sets its merge replaced (until that merge's notices are sent).
function jobOwed(s, pr) {
  const k = String(pr);
  return !!(s.archive_owed[k] || s.notices_owed[k]
    || Object.values(s.notice_carried || {}).some((c) => String(c.job) === k)
    || Object.values(s.uses_past || {}).some((l) => l.some((x) => String(x.pr) === k)));
}
/**
 * Every ended job owed nothing has its row deleted, and every archived session no job and no archive names (the report's
 * table, process/research/store-cleanup-13dec/20-the-plan-to-the-rule.md). Of a deleted job its module's row keeps the
 * newest ended job and the newest that proves its tests (not a close that found nothing to change), each with its last run
 * only: what doneOf, a late block's end and a message sent again (repeated) read of a job whose row went. The control panel's
 * counts of merges and closes go on counting it (s.gone, and the round's own).
 */
export function release(s) {
  // (a job of a module not declared is kept: there is no module row to keep what is read of it once it went)
  for (const j of Object.values(s.jobs)) if (j.state !== 'open' && s.modules[j.module] && !jobOwed(s, j.pr)) endJobRow(s, j, { counted: !!j.ended });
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
      merged_at: j.merged_at ?? null, closed_at: j.closed_at ?? null, ...(j.nothing_to_change ? { nothing_to_change: true } : {}), ...(j.carried ? { carried: j.carried } : {}) };
    const all = [...(m.ended || []).filter((x) => String(x.pr) !== String(j.pr)), kept].sort((a, b) => (ms(b.opened.at) - ms(a.opened.at)) || (Number(b.pr) - Number(a.pr)));
    m.ended = [...new Set([all[0], all.find((x) => !(x.state === 'closed' && x.nothing_to_change))].filter(Boolean))];
    // a job no longer kept whole: its pull request and end, so a fact of it sent again (an older tool's reconcile, an import
    // into a store not empty) is known (repeated)
    for (const x of all) if (!m.ended.includes(x)) m.released = { ...(m.released || {}), [String(x.pr)]: x.state };
  }
  delete s.jobs[String(j.pr)];
  if (counted) return;
  const st = j.state === 'merged' ? 'merged' : 'closed';
  const end = j.merged_at || j.closed_at;
  s.gone = { merged: 0, closed: 0, ...(s.gone || {}) };
  s.gone[st] += 1;
  if (s.round && s.round.since && end && ms(end) >= ms(s.round.since)) { s.round.gone = { merged: 0, closed: 0, ...(s.round.gone || {}) }; s.round.gone[st] += 1; }
}

/**
 * The sets merges replaced that no notice is owed for any more (a merged job owing no notice: a conversion, or one whose
 * notify is done), dropped from the state; once, by ARCH's step (worker.js), for those an older Worker left: a conversion's
 * merge never released them. Answers the modules whose sets so went.
 */
export function releasePast(s) {
  const out = new Set();
  for (const [module, list] of Object.entries(s.uses_past || {})) {
    const left = list.filter((x) => { const j = s.jobs[String(x.pr)] || endedJob(s, x.pr); return !(j && j.state === 'merged' && !s.notices_owed[String(x.pr)]); });
    if (left.length === list.length) continue;
    out.add(module);
    if (left.length) s.uses_past[module] = left; else delete s.uses_past[module];
  }
  return [...out];
}

// The sets of one module still arriving are kept at most this many (the oldest dropped: a set re-sent whole completes anew).
export const USES_PENDING_CAP = 4;
// The past sets of one module (the sets merges replaced, kept until each merge's notify.done) are kept at most this many.
export const USES_PAST_CAP = 4;

/**
 * A uses event's effect on the fold alone (v15, v16): a set's header or one of its slices, or `uses.current`; and a branch's
 * `uses.merged`, `uses.closed` and `uses.none`, and `notify.done` (it ends a merge's past sets). Shared with the object's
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
    case 'notify.done': usesNotified(s, ev.body.pr); break;
    default:
  }
  return s;
}

/**
 * The modules a uses event changes the uses state of, read on the state BEFORE it is folded (the object keeps their sets'
 * rows and retires the sets they keep no longer): a set's part, `uses.current` or `uses.none`, its module; `uses.merged`
 * and `uses.closed`, every module with a set on the branch, complete or arriving; `notify.done`, every module with a past set
 * of that merge. Any other kind: none.
 */
export function usesTouched(s, ev) {
  const b = ev.body || {};
  switch (ev.kind) {
    case 'uses.set': case 'uses.slice': case 'uses.current': case 'uses.none': return typeof b.module === 'string' ? [b.module] : [];
    case 'uses.copy': return [...new Set(b.modules || [])].sort();
    case 'uses.merged': case 'uses.closed':
      return [...new Set([...Object.keys(s.uses_branch?.[b.branch] || {}), ...Object.values(s.uses_pending || {}).filter((p) => p.branch === b.branch).map((p) => p.module)])].sort();
    // (a conversion's merge, or a job named a conversion once merged, releases the sets the merge replaced, as notify.done does)
    case 'notify.done': case 'job.merged': case 'job.kind': return Object.keys(s.uses_past || {}).filter((m) => s.uses_past[m].some((p) => String(p.pr) === String(b.pr))).sort();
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
  const past = (s.uses_past?.[module] || []).find((x) => x.stale && String(x.pr) === String(st.pr));
  if (past) {
    past.after = entry.set;
    if (entry.chain?.length) past.chain = [...new Set([...(past.chain || []), ...entry.chain])];
    delete past.stale;
  }
  delete s.uses_stale[module];
}

// A module's set on a branch (a complete set, or { none: true }): at most one; a later one replaces it.
function usesBranchPut(s, branch, module, entry) {
  ((s.uses_branch ||= {})[branch] ||= {})[module] = entry;
}

// A merge's replaced set kept as a past entry of the module: `set` the set current before the merge (null where none was) and
// `was` what its index entry said of it, `after` the set the merge made current (null where it made none, or, while stale,
// none yet), `chain` the sets those two were formed from (their events are kept whole); the oldest past the cap goes.
function usesPastPush(s, module, cur, after, pr, seq, { chain = [], stale = false } = {}) {
  if (!cur && !after && !stale) return;
  const kept = [...new Set([...(cur?.chain || []), ...chain])];
  const list = ((s.uses_past ||= {})[module] ||= []);
  list.push({ set: cur?.set ?? null, after, pr, seq, ...(cur ? { was: { commit: cur.commit, blob: cur.blob, reader_version: cur.reader_version, rows: cur.rows } } : {}), ...(kept.length ? { chain: kept } : {}), ...(stale ? { stale: true } : {}) });
  while (list.length > USES_PAST_CAP) list.shift();
}

// `uses.merged {branch, pr, commit, head}`: each module's set on the branch, in name order. A set none: the module's current set
// goes to its past and it has none. A whole set, or one formed from the set that is current now: it becomes current (its entry
// naming the merge's pr and commit), the set it replaces kept as past. One formed from a set no longer current (another merge
// changed the module meanwhile): the current set is kept, the module flagged stale, and a past entry kept whose after set is
// to come (the set read at the merge, usesMadeCurrent). The branch's sets, and those still arriving on it, then go.
function usesMerged(s, ev) {
  const b = ev.body;
  const on = s.uses_branch?.[b.branch] || {};
  const idx = (s.uses_index ||= {});
  for (const module of Object.keys(on).sort()) {
    const e = on[module];
    const cur = idx[module];
    if (e.none) {
      usesPastPush(s, module, cur, null, b.pr, ev.seq);
      delete idx[module];
      if (s.uses_stale) delete s.uses_stale[module];
      continue;
    }
    if (e.root && e.root !== cur?.set) {
      (s.uses_stale ||= {})[module] = { branch: b.branch, pr: b.pr, set: e.set, base: e.root, seq: ev.seq };
      usesPastPush(s, module, cur, null, b.pr, ev.seq, { stale: true });
      continue;
    }
    const { root, ...rest } = e;
    usesPastPush(s, module, cur, e.set, b.pr, ev.seq, { chain: e.chain });
    idx[module] = { ...rest, seq: ev.seq, at: ev.at, pr: b.pr, merged: b.commit };
    if (s.uses_stale) delete s.uses_stale[module];
  }
  usesClosed(s, b.branch);
  // a conversion's merge (its job.merged came first) tells no one: the sets it replaced are needed no more
  const j = s.jobs?.[String(b.pr)] || endedJob(s, b.pr);
  if (j && j.state === 'merged' && j.kind === 'conversion') usesNotified(s, b.pr);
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

// `notify.done {pr}`: that merge's past sets go (its notify has read them). A log without past sets: nothing changes.
function usesNotified(s, pr) {
  if (!s.uses_past) return;
  for (const [module, list] of Object.entries(s.uses_past)) {
    const left = list.filter((x) => String(x.pr) !== String(pr));
    if (left.length) s.uses_past[module] = left; else delete s.uses_past[module];
  }
}

/**
 * The uses sets a module's rows may belong to (the worker keeps only these): its current set, those still arriving, its set on
 * each branch, and the before and after sets of each merge whose notify is not done.
 */
export function liveUsesSets(s, module) {
  return [...new Set([
    s.uses_index?.[module]?.set,
    ...Object.values(s.uses_pending || {}).filter((x) => x.module === module).map((x) => x.set),
    ...Object.values(s.uses_branch || {}).map((on) => on[module]?.set),
    ...(s.uses_past?.[module] || []).flatMap((x) => [x.set, x.after]),
  ].filter(Boolean))];
}

// A PostToolUse hook's report, read for the harness's own answer. The answer's exact shape for these MCP tools is not in
// the hooks docs (U); this reads the first session id the answer names and treats an answer that says "error" as a refusal.
const SESSION = /session_[A-Za-z0-9]{16,40}/;
function fromHook(s, ev) {
  const b = ev.body;
  s.hooks.seen++;
  const name = String(b.tool_name || '');
  const answer = typeof b.tool_response === 'string' ? b.tool_response : JSON.stringify(b.tool_response ?? '');
  const failed = /"is_error"\s*:\s*true|\berror\b/i.test(answer) && !SESSION.test(answer);
  if (name.endsWith('__create_session')) {
    const id = answer.match(SESSION)?.[0];
    if (id && !failed) { s.sessions[id] = { role: b.tool_input?.role || null, created: ev.at, by: b.session_id || null, archived: null, title: b.tool_input?.title || '' }; sessionKnown(s, id); }
  } else if (name.endsWith('__archive_session')) {
    const id = b.tool_input?.session_id;
    if (id && !/\b(error|refused|not found)\b/i.test(answer)) { (s.sessions[id] ||= { role: null, created: null, by: b.session_id || null, archived: null }).archived = ev.at; archived(s, id); }
  } else if (!name.endsWith('__send_message')) s.hooks.unknown++;
}

export function fold(events) {
  const s = initial();
  for (const e of events) apply(s, e);
  return s;
}
