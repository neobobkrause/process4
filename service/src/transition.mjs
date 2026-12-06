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
//     and does not change build_state (the totality principle). In PR 3 only `cause` (the failure cause, fed since PR 1)
//     and `session_liveness` are load-bearing here; `halt` and `gating_fed` are PLUMBED as inputs (safe defaults) but gate
//     the orchestration RECOMMENDATION, not the per-module fold (spec: the halt does not change ready-to-merge; a
//     job.merged FACT folds regardless) — they are accepted and ignored by the transitions, made load-bearing in PR 5.
//
// The orchestration effects (freeze-frontier / free-slot / archive-session / notice->users / derived-unblock /
// design-question->ARCH / revert-conversion / make-successors) are RETURNED here; a PR-4 layer consumes them across
// modules and resolves the round boundary. PR 3 only records them.

export const BUILD_STATES = [
  'needs-conversion', 'needs-work', 'in-progress', 'blocked-provider', 'held-flaw',
  'ready-to-merge', 'merged-frozen', 'settled', 'superseded',
];

// The event kinds the per-module machine reacts to (store names; `job.test-run` in the spec is the store's `job.tests`).
// module.declared is NOT here: it is the seed / a field-bag refresh, handled by the reducer, not a build_state transition.
export const TRANSITION_KINDS = new Set([
  'job.opened', 'job.tests', 'job.blocked', 'job.unblocked', 'job.merged', 'job.closed', 'tranche.dropped',
  'notice.arrived', 'requirement.changed', 'test.evolved', 'walk.flaw',
  'module.split', 'test.moved', 'iface.changed-by-job', 'providerref.changed',
  'round.advanced',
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
    done = false,                       // the DONE predicate — PR 4 feeds it; default false (stay in plan)
    has_other_open_work = false,        // for job.closed: the module still has other open work
    before_frontier = false,            // this module is earlier than the merge-frontier (frozen) — PR 4 feeds it
    unblocks = false,                   // derived-unblock: every module this job was blocked on has merged
    of_this_module = false,             // a job.merged for THIS module's own job (vs. a provider's merge)
    provider_job_open = false,          // a provider job naming an item this module uses is still open
    blocked_twice = false,              // this job has been blocked a second time (or a flaw handed back twice)
    conversion_reverted = false,        // tranche.dropped: this module's conversion merged at/before the drop
    session_liveness = null,            // 'live' | 'dead' | null(absent) — absent HOLDs archive-session (fail-safe)
    // halt, gating_fed: plumbed below but not read — they gate the orchestration recommendation, not the fold.
  } = conditions;

  const F = (over) => ({ ...fields, ...(over || {}) });

  // archive-session HOLDs where session_liveness is absent (finding (e); the reconciled slot is PR 5).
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
    if (c === 'own-instability') {
      const next = (fields.own_fail_count || 0) + 1;
      return next >= 3
        ? { to: 'held-flaw', fields: F({ own_fail_count: next }), effects: [fx('free-slot'), fx('design-question->ARCH')] }
        : { to: 'in-progress', fields: F({ own_fail_count: next }) };
    }
    if (c === 'provider') return { to: 'blocked-provider', effects: [fx('free-slot')] };
    if (c === 'held-flaw') return { to: 'held-flaw', effects: [fx('free-slot'), fx('design-question->ARCH')] };
    return { to: 'in-progress', holds: ['cause-unknown'], flags: ['missing-cause'] }; // unknown/absent: no increment
  };

  // A close lands in the plan (needs-work) unless the DONE predicate holds with no other open work (settled). free-slot only
  // where a slot was held (in-progress / ready-to-merge); a blocked-provider close already freed its slot when it blocked.
  const closeLanding = (freeSlot) => {
    const arch = archive();
    const effects = [...(freeSlot ? [fx('free-slot')] : []), ...arch.effects];
    const to = (body.nothing_to_change === true && done && !has_other_open_work) ? 'settled' : 'needs-work';
    return { to, effects, flags: arch.flags, holds: arch.holds };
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

  const frozenSignal = () => ({ fields: F({ reentry_pending: true }) }); // merged-frozen: carry re-entry to the next round
  const beforeOpened = () => ({ flags: ['lifecycle-before-opened'] }); // a lifecycle fact before job.opened (states 1, 2)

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
      'job.tests': beforeOpened, 'job.merged': beforeOpened, 'job.closed': beforeOpened,
      'job.blocked': beforeOpened, 'job.unblocked': beforeOpened,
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
      'job.tests': beforeOpened, 'job.merged': beforeOpened, 'job.closed': beforeOpened,
      'job.blocked': beforeOpened, 'job.unblocked': beforeOpened,
    },
    // 3. in-progress (holds a slot; own_fail_count; notice_open)
    'in-progress': {
      'job.tests': () => (body.passed === true
        ? (fields.notice_open ? { holds: ['notice-unanswered'] } : { to: 'ready-to-merge' })
        : failRun()),
      'job.blocked': () => ({ to: 'blocked-provider', effects: [fx('free-slot')] }),
      'notice.arrived': () => ({ fields: F({ notice_open: true }) }), // invalidates any prior pass
      'requirement.changed': () => ({}),
      'test.evolved': () => ({}),
      'walk.flaw': () => ({}),
      'job.merged': () => mergeTo(true),
      'job.closed': () => closeLanding(true), // a slot was held
      'job.opened': () => ({ flags: ['reopen-live-pr'] }), // do NOT wipe the row (unlike the old reducer:135)
      'tranche.dropped': () => dropped(['open-job-on-dropped-module']),
      'module.split': () => splitTo(true),
    },
    // 4. blocked-provider (slot freed)
    'blocked-provider': {
      'job.unblocked': () => ({ to: 'in-progress' }), // re-takes a slot
      'job.merged': () => (of_this_module
        ? mergeTo(false) // this job merged (ARCH unblocked+merged); the slot was already freed when it blocked
        : (unblocks ? { to: 'in-progress', effects: [fx('derived-unblock')] } : {})), // a provider merged
      'job.blocked': () => (blocked_twice
        ? { to: 'held-flaw', effects: [fx('design-question->ARCH')] }
        : {}), // an additional block: the reducer unions the `by` sets; no state change
      'job.tests': () => ({}),             // the block dominates; record history, no state change
      'job.closed': () => closeLanding(false), // the slot was already freed when it blocked (table 4: archive-session only)
      'tranche.dropped': () => dropped(),
      'module.split': () => splitTo(false),
    },
    // 5. held-flaw (a design question with ARCH; out of plan; slot freed)
    'held-flaw': {
      'job.opened': () => ({ to: 'in-progress', fields: F({ own_fail_count: 0 }) }), // ARCH restarts the work
      'job.unblocked': () => (done ? { to: 'settled' } : { to: 'needs-work' }),      // ARCH ends it
      'walk.flaw': () => ({}),
      'requirement.changed': () => ({}),
      'notice.arrived': () => ({}),
      'test.evolved': () => ({}),
      'module.split': () => splitTo(false),
      'tranche.dropped': () => dropped(),
    },
    // 6. ready-to-merge (holds a slot; a pass stands)
    'ready-to-merge': {
      'job.merged': () => mergeTo(true),
      'providerref.changed': () => (provider_job_open ? { holds: ['provider-job-open'] } : {}),
      'job.opened': () => (provider_job_open ? { holds: ['provider-job-open'] } : { flags: ['reopen-live-pr'] }),
      'notice.arrived': () => ({ to: 'in-progress', fields: F({ notice_open: true }) }), // the pass no longer stands
      'job.tests': () => (body.passed === true ? { flags: ['impossible'] } : failRun()),
      'job.blocked': () => ({ to: 'blocked-provider', effects: [fx('free-slot')] }),
      'job.closed': () => closeLanding(true), // a slot was held
      'module.split': () => splitTo(true),
    },
    // 7. merged-frozen (frozen for the current plan)
    'merged-frozen': {
      'notice.arrived': frozenSignal,
      'requirement.changed': frozenSignal,
      'test.evolved': frozenSignal,
      'walk.flaw': frozenSignal,
      'test.moved': frozenSignal,
      'round.advanced': () => (fields.reentry_pending ? { to: 'needs-work', fields: F({ reentry_pending: false }) } : { to: 'settled' }),
      'module.split': () => splitTo(false),
      'tranche.dropped': () => dropped(),
      'job.opened': () => ({ fields: F({ reentry_pending: true }), flags: ['job-on-frozen-module'] }),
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
    },
    // 9. superseded (terminal, absorbing)
    'superseded': {
      'module.split': () => ({ flags: ['already-superseded'] }),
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
