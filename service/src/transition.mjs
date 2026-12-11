// The per-module build-state machine: a TOTAL transition function implementing the full (state × event) table of
// process/research/build-plan-state-machine-05dec.md (sections 1-9). PR 3 of the build-plan redesign.
//
// `step(buildState, fields, event, conditions) -> { build_state, fields, effects, flags, holds, changed }` is PURE:
// (state, fields, event, conditions) in, a new state + the three fields + emitted orchestration effects + anomaly flags
// + hold reasons out. No clock, no I/O, no cross-module reach. One module's authoritative `build_state` moves only here.
//
//   - Any (state, event) NOT in the table is `flag('impossible') + no change` — the default arm that replaces the reducer's
//     old silent `default:` and its silent `if (j) ...` no-ops.
//   - Where a transition's correctness needs a condition that is ABSENT, it emits `HOLD(reason) + flag('missing-input')`
//     and does not change build_state (the totality principle). Here `cause` (the failure cause, fed since PR 1) and
//     `session_liveness` (fed by the reducer from the session facts + session.liveness, PR 5) are load-bearing. `halt` and the
//     charter are NOT inputs of the per-module fold: they gate the orchestration RECOMMENDATION (spec: "halt.set does
//     not change ready-to-merge"; a job.merged FACT folds regardless), so PR 5 makes them load-bearing in the views that
//     recommend — the merge queue / owed / next / brief read the one halt the reducer folds from the stop record, and the
//     charter gates by its kind, the default purpose (ordinary) where none is recorded (views.mjs, X1) — never here.
//
// The orchestration effects (freeze-frontier / free-slot / archive-session / notice->users / derived-unblock /
// design-question->ARCH / revert-conversion / make-successors) are RETURNED here; the reducer's orchestration layer
// (PR 4, reducer.mjs `consume`) consumes the merge transition's effects across modules and drives the round boundary.
//
// PR 5 (PR 3 ruling (1)): the BENIGN cells PR 3 left as `impossible` are no-change/no-flag, consistent with `needs-work`, now that
// the flags are read: a repeat PASS in ready-to-merge; the structural facts (providerref.changed / iface.changed-by-job /
// test.moved) reaching an open-job state (in-progress / ready-to-merge / blocked-provider) or held-flaw, and iface.changed-by-job
// reaching merged-frozen (a merge's own interface change lands on the module it just froze); the change-signals reaching a
// blocked or ready job (accumulate, as in-progress does — a notice on a blocked job sets notice_open, so its pass must be re-run
// once it is unblocked); and a tranche drop reaching a ready job (as for in-progress: an open job on a dropped module).
//
// PR 4: `round.advanced` (the round boundary) honours the DONE predicate the reducer now feeds (`done`): a merged-frozen
// module with no re-entry settles only where DONE holds, else it lands in needs-work (fail-safe — the spec's guard
// "!reentry_pending and DONE"); a needs-work module (seeded fail-safe, or landed there unproven) settles at the boundary
// where DONE holds — the "round boundary proves settled" of PR 3's ruling (2). The other states pass the boundary unchanged
// (explicit no-op cells, so routing every module at a boundary raises no false `impossible`).
//
// PR 6: a block's end (job.unblocked, or the derived-unblock of a provider merge) lands at ready-to-merge where the job's
// recorded pass STANDS (`pass_stands`, fed by the reducer from the job's run history: its newest run passed, after every
// notice that reached it) — the A.6 standing() edge carried across the block. The table records a run in blocked-provider as
// history with no state change ("the block dominates"); once the block ends, that recorded pass is what in-progress's
// "pass ⇒ ready-to-merge" cell would read. Without it the job would strand in in-progress: a re-run at the same head folds as
// a duplicate (commit-keyed job.test-run), so no new pass could ever reach the store. Absent (default false) ⇒ in-progress.
//
// The store decides, part 2 (7 Dec; simulator G4, G6 a/d, G7): where the product's tool sends a job's ready mark (`job.ready`,
// by `ready`) and its new heads (`job.head`, by every push to its pull request), the reducer feeds `marks` (the job is under
// these facts' rule) and computes `pass_stands` as: marked ready, and its newest run at its current head passed after every
// notice. Under it a pass alone no longer makes a job ready-to-merge: in-progress (running, holding its slot) moves to
// ready-to-merge only where the pass stands so, on the pass, the mark or the head that completes it; and a new head on a
// ready-to-merge job takes it back to in-progress (the pass was at an older head). A held-flaw job the job's own unblock
// ends goes on (in-progress, or ready-to-merge where its pass stands), its count restarted, instead of needs-work while its
// pull request stays open. Without `marks` (every product until its tool sends the new facts) each cell is as before.

export const BUILD_STATES = [
  'needs-conversion', 'needs-work', 'in-progress', 'blocked-provider', 'held-flaw',
  'ready-to-merge', 'merged-frozen', 'settled', 'superseded',
];

// The event kinds the per-module machine reacts to (store names; `job.test-run` in the spec is the store's `job.tests`).
// module.declared is NOT here: it is the seed / a field-bag refresh, handled by the reducer, not a build_state transition.
export const TRANSITION_KINDS = new Set([
  'job.opened', 'job.tests', 'job.blocked', 'job.unblocked', 'job.merged', 'job.closed', 'tranche.dropped',
  'job.ready', 'job.head', // the store decides, part 2: routed only for a job under their rule (`marks`)
  'notice.arrived', 'requirement.changed', 'test.evolved', 'walk.flaw',
  'module.split', 'test.moved', 'iface.changed-by-job', 'providerref.changed',
  'round.advanced',
  // ARCH's block recorded in the round record (an entry `blocked` with no `by`), folded by the reducer from record.put 'round':
  // the running job frees its slot as a design question with ARCH (held-flaw), and goes on when ARCH's entry goes.
  'arch.held', 'arch.released',
]);

export const initialFields = () => ({ own_fail_count: 0, reentry_pending: false, notice_open: false });

const fx = (type, extra) => (extra ? { type, ...extra } : { type });

export function step(buildState, fields0, event, conditions = {}) {
  const fields = { own_fail_count: 0, reentry_pending: false, notice_open: false, ...(fields0 || {}) };
  const kindRaw = event && event.kind;
  const kind = kindRaw === 'job.test-run' ? 'job.tests' : kindRaw; // the spec's job.test-run is the store's job.tests
  const body = (event && event.body) || {};
  const {
    kind: jobKind = body.kind,          // the job's kind (conversion | ordinary | told | ...), resolved by the reducer
    cause = body.cause,                 // the failure cause on job.tests (fed since PR 1); load-bearing here
    done = false,                       // the DONE predicate — fed by the reducer (PR 4); default false (stay in plan)
    has_other_open_work = false,        // for job.closed: the module still has other open work
    before_frontier = false,            // this module is at/before the merge-frontier (frozen) — fed by the reducer (PR 4)
    unblocks = false,                   // derived-unblock: every module this job was blocked on has merged
    of_this_module = false,             // a job.merged for THIS module's own job (vs. a provider's merge)
    provider_job_open = false,          // a provider job naming an item this module uses is still open
    blocked_twice = false,              // this job has been blocked a second time (or a flaw handed back twice)
    conversion_reverted = false,        // tranche.dropped: this module's conversion merged at/before the drop
    converted = true,                   // job.closed: the module's conversion has merged (v17; an unconverted module still needs it)
    // 'live' | 'ended' | 'archived' | 'none' (the job names no session: history, nothing to archive — the 4 Dec decision) |
    // null (a session named but absent from the store) — absent HOLDs archive-session + flag(stale-slot), fail-safe.
    session_liveness = null,
    pass_stands = false,                // job.unblocked / derived-unblock: the job's recorded pass stands (PR 6)
    marks = false,                      // the job is under the ready-mark and head facts' rule (part 2); pass_stands then
                                        // means marked ready, its newest run at its current head passed after every notice
    // halt, the charter: not conditions of the fold — they gate the orchestration recommendation in the views (PR 5).
  } = conditions;

  const F = (over) => ({ ...fields, ...(over || {}) });

  // archive-session HOLDs where session_liveness is absent (finding (e)); the reconciled slot occupancy is read in the views.
  const archive = () => (session_liveness == null
    ? { effects: [fx('archive-session', { held: true, why: 'session-liveness-absent' })], flags: ['stale-slot'], holds: ['stale-slot'] }
    : { effects: [fx('archive-session')], flags: [], holds: [] });

  // The MERGE transition (states 3, 4, 6): freeze the frontier, free the slot (where one was held), archive the session,
  // and fan a notice to users on a NON-conversion merge (a conversion merge tells no module). Effects returned, not consumed.
  const mergeTo = (freeSlot) => {
    const arch = archive();
    const effects = [fx('freeze-frontier'), ...(freeSlot ? [fx('free-slot')] : []), ...arch.effects];
    if (jobKind !== 'conversion') effects.push(fx('notice->users'));
    return { to: 'merged-frozen', effects, flags: arch.flags, holds: arch.holds };
  };

  // A failing own-test run, cause-gated (finding (a)): only own-instability increments own_fail_count; the 3rd fires the
  // design question; provider/held-flaw route out; an absent/unknown cause HOLDs and does NOT increment.
  const failRun = () => {
    const c = cause || 'unknown';
    // v17: an unknown cause counts as the job's own, as design part 4 §10 counts every failed run. Nothing classifies a cause
    // as own-instability, so a module that could not pass never reached its third strike and held its slot for ever.
    if (c === 'own-instability' || c === 'unknown') {
      const next = (fields.own_fail_count || 0) + 1;
      return next >= 3
        ? { to: 'held-flaw', fields: F({ own_fail_count: next }), effects: [fx('free-slot'), fx('design-question->ARCH')] }
        : { to: 'in-progress', fields: F({ own_fail_count: next }) };
    }
    // A failure the job traces to a provider's change is legitimate and not counted; the job adapts and goes on (the owner's
    // decision 4 of 7 Dec 2026; design part 4 §10). A block by another module's flaw is `push --blocked`, its own event.
    if (c === 'provider') return { to: 'in-progress' };
    if (c === 'held-flaw') return { to: 'held-flaw', effects: [fx('free-slot'), fx('design-question->ARCH')] };
    return { to: 'in-progress', holds: ['cause-unknown'], flags: ['missing-cause'] }; // an unrecognised cause: no increment
  };

  // A close lands in the plan (needs-work) unless the DONE predicate holds with no other open work (settled). free-slot only
  // where a slot was held (in-progress / ready-to-merge); a blocked-provider close already freed its slot when it blocked.
  const closeLanding = (freeSlot) => {
    const arch = archive();
    const effects = [...(freeSlot ? [fx('free-slot')] : []), ...arch.effects];
    // A job closed unmerged on a module not yet converted leaves its conversion still to do (v17: it landed in needs-work,
    // where the conversion's next job was refused as a second conversion and hidden from the machine — civicsmith, 4 Dec).
    const to = !converted ? 'needs-conversion'
      : (body.nothing_to_change === true && done && !has_other_open_work) ? 'settled' : 'needs-work';
    return { to, effects, flags: arch.flags, holds: arch.holds };
  };

  // A job opened while its module was frozen or settled (flagged there, so untracked) merges or closes: the module's state
  // stands, but the job's owed effects are kept — its session's archive, and a non-conversion merge's notice to its users
  // (v17: the totality default dropped them as impossible; civicsmith's log has 100 such merges and closes).
  const untrackedEnd = (merged) => {
    const arch = archive();
    const effects = [...arch.effects, ...(merged && jobKind !== 'conversion' ? [fx('notice->users')] : [])];
    return { effects, flags: arch.flags, holds: arch.holds };
  };

  // A split supersedes this module; the successors carry the work. free-slot where a slot was held (states 3, 6).
  const splitTo = (freeSlot) => ({
    to: 'superseded',
    effects: [fx('make-successors', { into: body.into || [] }), ...(freeSlot ? [fx('free-slot')] : []), fx('notice->users')],
  });

  // A tranche drop reverts a conversion merged at/before the drop (finding R7.1); otherwise it stands (no change).
  const dropped = (flags) => (conversion_reverted
    ? { to: 'needs-conversion', effects: [fx('revert-conversion')], flags: flags || [] }
    : {}); // the conversion merged after the drop: it stands, no change

  // A block's end: back to in-progress (re-takes a slot), or straight to ready-to-merge where the recorded pass stands (PR 6).
  const blockEnds = (effects) => ({ to: pass_stands && !fields.notice_open ? 'ready-to-merge' : 'in-progress', ...(effects ? { effects } : {}) });
  // Part 2, under `marks`: an open job's state is a function of its facts — ready-to-merge where its pass stands (marked, at
  // its head, after every notice), else in-progress (running). Read again on a pass, the mark, and a new head.
  const standsOrRuns = () => ({ to: pass_stands && !fields.notice_open ? 'ready-to-merge' : 'in-progress' });
  const frozenSignal = () => ({ fields: F({ reentry_pending: true }) }); // merged-frozen: carry re-entry to the next round
  const roundPasses = () => ({}); // the round boundary leaves a state that is not resolved at it unchanged (no flag)
  const beforeOpened = () => ({ flags: ['lifecycle-before-opened'] }); // a lifecycle fact before job.opened (states 1, 2)
  const record = () => ({}); // a benign fact for this state: recorded / accumulated, no state change, no flag (PR 5)

  // --- the table, state by state; each handler returns a partial result ({to?, fields?, effects?, flags?, holds?}) ---
  const T = {
    // 1. needs-conversion
    'needs-conversion': {
      'job.opened': () => (jobKind === 'conversion'
        ? { to: 'in-progress', fields: F({ own_fail_count: 0 }) }
        : { flags: ['ordinary-job-before-conversion'] }),
      'notice.arrived': () => ({}),       // a module is told nothing before its conversion merges (design p2 §7)
      'requirement.changed': () => ({}),
      'test.evolved': () => ({}),
      'walk.flaw': () => ({}),             // record the flaw as pending; it surfaces once converted
      'tranche.dropped': () => ({}),       // already unconverted
      'module.split': () => splitTo(false),
      'round.advanced': roundPasses,
      'job.tests': beforeOpened, 'job.merged': beforeOpened, 'job.closed': beforeOpened,
      'job.blocked': beforeOpened, 'job.unblocked': beforeOpened, 'job.ready': beforeOpened, 'job.head': beforeOpened,
    },
    // 2. needs-work
    'needs-work': {
      'job.opened': () => (jobKind === 'conversion'
        ? { flags: ['second-conversion'] }
        : { to: 'in-progress', fields: F({ own_fail_count: 0 }) }),
      'requirement.changed': () => ({}),   // accumulate the signal; still in plan
      'notice.arrived': () => ({}),
      'test.evolved': () => ({}),
      'walk.flaw': () => ({}),
      'tranche.dropped': () => dropped(),
      'module.split': () => splitTo(false),
      'providerref.changed': () => ({}),   // record; no state change (already in plan)
      'iface.changed-by-job': () => ({}),
      'test.moved': () => ({}),
      // the round boundary proves a needs-work module settled where the DONE predicate holds (PR 3 ruling (2)); else it stays
      'round.advanced': () => (done ? { to: 'settled' } : {}),
      'job.tests': beforeOpened, 'job.merged': beforeOpened, 'job.closed': beforeOpened,
      'job.blocked': beforeOpened, 'job.unblocked': beforeOpened, 'job.ready': beforeOpened, 'job.head': beforeOpened,
    },
    // 3. in-progress (holds a slot; own_fail_count; notice_open)
    'in-progress': {
      'job.tests': () => (body.passed === true
        ? (fields.notice_open ? { holds: ['notice-unanswered'] } : marks ? standsOrRuns() : { to: 'ready-to-merge' })
        : failRun()),
      'job.ready': standsOrRuns, 'job.head': standsOrRuns, // part 2: the mark or the head that completes a standing pass
      'job.blocked': () => ({ to: 'blocked-provider', effects: [fx('free-slot')] }),
      'arch.held': () => ({ to: 'held-flaw', effects: [fx('free-slot')] }), // ARCH recorded it blocked in the round record
      'job.unblocked': () => ({}), // v17: an unblock after its block already ended (a provider merged): benign
      'notice.arrived': () => ({ fields: F({ notice_open: true }) }), // invalidates any prior pass
      'requirement.changed': () => ({}),
      'test.evolved': () => ({}),
      'walk.flaw': () => ({}),
      'job.merged': () => mergeTo(true),
      'job.closed': () => closeLanding(true), // a slot was held
      'job.opened': () => ({ flags: ['reopen-live-pr'] }), // do NOT wipe the row (unlike the old reducer:135)
      'tranche.dropped': () => dropped(['open-job-on-dropped-module']),
      'module.split': () => splitTo(true),
      'round.advanced': roundPasses,
      'providerref.changed': record, 'iface.changed-by-job': record, 'test.moved': record, // benign (PR 3 ruling (1))
    },
    // 4. blocked-provider (slot freed)
    'blocked-provider': {
      'job.unblocked': () => blockEnds(), // re-takes a slot (ready-to-merge where its recorded pass stands, PR 6)
      'job.merged': () => (of_this_module
        ? mergeTo(false) // this job merged (ARCH unblocked+merged); the slot was already freed when it blocked
        : (unblocks ? blockEnds([fx('derived-unblock')]) : {})), // a provider merged
      'job.blocked': () => (blocked_twice
        ? { to: 'held-flaw', effects: [fx('design-question->ARCH')] }
        : {}), // an additional block: the reducer unions the `by` sets; no state change
      'job.tests': () => ({}),             // the block dominates; record history, no state change
      'job.ready': record, 'job.head': record, // part 2: recorded; the block's end reads them (pass_stands)
      'job.closed': () => closeLanding(false), // the slot was already freed when it blocked (table 4: archive-session only)
      'tranche.dropped': () => dropped(),
      'module.split': () => splitTo(false),
      'round.advanced': roundPasses,
      // benign (PR 5): a notice reaching the blocked job invalidates any pass it had (re-run once unblocked); the other
      // change-signals accumulate and the structural facts are recorded, as in in-progress
      'notice.arrived': () => ({ fields: F({ notice_open: true }) }),
      'requirement.changed': record, 'test.evolved': record, 'walk.flaw': record,
      'providerref.changed': record, 'iface.changed-by-job': record, 'test.moved': record,
    },
    // 5. held-flaw (a design question with ARCH; out of plan; slot freed)
    'held-flaw': {
      'job.opened': () => ({ to: 'in-progress', fields: F({ own_fail_count: 0 }) }), // ARCH restarts the work
      // ARCH ends it. Part 2 (`marks`): the unblock is the job's own `push --unblocked`, and its pull request stays open: the
      // job goes on (as a block's end), its count restarted, instead of needs-work with the job still open (simulator G7).
      'job.unblocked': () => (marks ? { ...standsOrRuns(), fields: F({ own_fail_count: 0 }) } : done ? { to: 'settled' } : { to: 'needs-work' }),
      'job.ready': record, 'job.head': record, // part 2: held with ARCH; recorded
      'arch.released': () => blockEnds(), // ARCH's round entry went: the job goes on, as at a block's end
      'walk.flaw': () => ({}),
      'requirement.changed': () => ({}),
      'notice.arrived': () => ({}),
      'test.evolved': () => ({}),
      'module.split': () => splitTo(false),
      'tranche.dropped': () => dropped(),
      'round.advanced': roundPasses,
      'providerref.changed': record, 'iface.changed-by-job': record, 'test.moved': record, // benign (PR 5): recorded
      // v17: ARCH decided the question by merging or closing the job; the slot was freed when it was held
      'job.merged': () => mergeTo(false), 'job.closed': () => closeLanding(false), 'job.tests': () => ({}),
    },
    // 6. ready-to-merge (holds a slot; a pass stands)
    'ready-to-merge': {
      'job.merged': () => mergeTo(true),
      'providerref.changed': () => (provider_job_open ? { holds: ['provider-job-open'] } : {}),
      'job.opened': () => (provider_job_open ? { holds: ['provider-job-open'] } : { flags: ['reopen-live-pr'] }),
      'notice.arrived': () => ({ to: 'in-progress', fields: F({ notice_open: true }) }), // the pass no longer stands
      'job.tests': () => (body.passed === true ? {} : failRun()), // a repeat pass: the pass still stands (PR 3 ruling (1))
      // part 2: a new head the pass was not at takes the job back to running (in-progress holds its slot); the mark is recorded
      'job.head': () => (pass_stands ? {} : { to: 'in-progress' }), 'job.ready': record,
      'job.blocked': () => ({ to: 'blocked-provider', effects: [fx('free-slot')] }),
      'arch.held': () => ({ to: 'held-flaw', effects: [fx('free-slot')] }), // ARCH recorded it blocked in the round record
      'job.unblocked': () => ({}), // v17: an unblock after its block already ended: benign
      'job.closed': () => closeLanding(true), // a slot was held
      'module.split': () => splitTo(true),
      'round.advanced': roundPasses,
      // benign (PR 5): recorded / accumulated as in in-progress; a tranche drop reverting this conversion is an open job on a
      // dropped module, as in in-progress
      'iface.changed-by-job': record, 'test.moved': record,
      'requirement.changed': record, 'test.evolved': record, 'walk.flaw': record,
      'tranche.dropped': () => dropped(['open-job-on-dropped-module']),
    },
    // 7. merged-frozen (frozen for the current plan)
    'merged-frozen': {
      'notice.arrived': frozenSignal,
      'requirement.changed': frozenSignal,
      'test.evolved': frozenSignal,
      'walk.flaw': frozenSignal,
      'test.moved': frozenSignal,
      // the round boundary: re-entry ⇒ needs-work (next round's plan); else settled where DONE holds, else needs-work with a
      // HOLD (DONE unproven — fail-safe, the module stays in the plan until a later boundary proves it)
      'round.advanced': () => (fields.reentry_pending
        ? { to: 'needs-work', fields: F({ reentry_pending: false }) }
        : (done ? { to: 'settled' } : { to: 'needs-work', holds: ['done-unproven'] })),
      'module.split': () => splitTo(false),
      'tranche.dropped': () => dropped(),
      'job.opened': () => ({ fields: F({ reentry_pending: true }), flags: ['job-on-frozen-module'] }),
      'iface.changed-by-job': record, // benign (PR 5): the merge's own interface change, on the module it froze
      'job.merged': () => untrackedEnd(true), 'job.closed': () => untrackedEnd(false), 'job.tests': () => ({}), // v17
      'job.ready': record, 'job.head': record, // part 2: an untracked job's mark and heads, recorded
    },
    // 8. settled (out of plan; the re-entry origin)
    'settled': {
      'requirement.changed': () => (before_frontier ? { fields: F({ reentry_pending: true }) } : { to: 'needs-work' }),
      'notice.arrived': () => (before_frontier ? { fields: F({ reentry_pending: true }) } : { to: 'needs-work' }),
      'test.evolved': () => (before_frontier ? { fields: F({ reentry_pending: true }) } : { to: 'needs-work' }),
      'walk.flaw': () => (before_frontier ? { fields: F({ reentry_pending: true }) } : { to: 'needs-work' }),
      'test.moved': () => (before_frontier ? { fields: F({ reentry_pending: true }) } : { to: 'needs-work' }),
      'round.advanced': () => (fields.reentry_pending ? { to: 'needs-work', fields: F({ reentry_pending: false }) } : {}),
      'module.split': () => splitTo(false),
      'tranche.dropped': () => dropped(),
      'job.opened': () => ({ flags: ['job-on-settled-module'] }), // re-enter via a change-signal first
      'job.merged': () => untrackedEnd(true), 'job.closed': () => untrackedEnd(false), 'job.tests': () => ({}), // v17
      'job.ready': record, 'job.head': record, // part 2: an untracked job's mark and heads, recorded
    },
    // 9. superseded (terminal, absorbing)
    'superseded': {
      'module.split': () => ({ flags: ['already-superseded'] }),
      'round.advanced': roundPasses,
    },
  };

  const states = T[buildState];
  const handler = states && states[kind];
  let r;
  if (handler) r = handler() || {};
  else if (buildState === 'superseded') r = {}; // absorbing: any other event is a no-op, not an anomaly
  else r = { flags: ['impossible'] };            // the totality default (replaces the old silent discard)

  const to = r.to || buildState;
  return {
    build_state: to,
    fields: r.fields ? { ...fields, ...r.fields } : fields,
    effects: r.effects || [],
    flags: r.flags || [],
    holds: r.holds || [],
    changed: to !== buildState,
  };
}
