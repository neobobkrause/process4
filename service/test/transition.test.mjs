// The per-module build-state machine (transition.mjs): a cell-by-cell walk of the full (state x event) transition table of
// process/research/build-plan-state-machine-05dec.md (sections 1-9), plus the impossible-pair default, the condition-absent
// HOLDs (the totality principle), and the reducer's metadata/ordering rules (folded through reducer.mjs). PR 3 of the
// build-plan redesign.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { step, BUILD_STATES, initialFields, TRANSITION_KINDS } from '../src/transition.mjs';
import { endedJob, fold, REDUCER_VERSION } from '../src/reducer.mjs';
import { buildStates, buildPlan } from '../src/views.mjs';

// step(buildState, fields, {kind, body}, conditions) -> { build_state, fields, effects, flags, holds, changed }
const F = (over = {}) => ({ ...initialFields(), ...over });
const S = (bs, kind, body = {}, cond = {}, fields = F()) => step(bs, fields, { kind, body }, cond);
const types = (r) => r.effects.map((e) => e.type).sort();

// ----------------------------------------------------------------------------------------------------------------------
// 1. needs-conversion
// ----------------------------------------------------------------------------------------------------------------------
test('table 1 — needs-conversion', () => {
  let r = S('needs-conversion', 'job.opened', {}, { kind: 'conversion' });
  assert.deepEqual([r.build_state, r.changed, r.fields.own_fail_count], ['in-progress', true, 0]);

  r = S('needs-conversion', 'job.opened', {}, { kind: 'ordinary' });
  assert.deepEqual([r.build_state, r.changed, r.flags], ['needs-conversion', false, ['ordinary-job-before-conversion']]);

  for (const k of ['notice.arrived', 'requirement.changed', 'test.evolved', 'walk.flaw', 'tranche.dropped']) {
    r = S('needs-conversion', k);
    assert.deepEqual([r.build_state, r.changed, r.effects, r.flags], ['needs-conversion', false, [], []], `nc + ${k}`);
  }

  r = S('needs-conversion', 'module.split', { into: ['a', 'b'] });
  assert.deepEqual([r.build_state, r.changed], ['superseded', true]);
  assert.deepEqual(types(r), ['make-successors', 'notice->users']);
  assert.deepEqual(r.effects.find((e) => e.type === 'make-successors').into, ['a', 'b']);

  for (const k of ['job.tests', 'job.merged', 'job.closed', 'job.blocked', 'job.unblocked']) {
    r = S('needs-conversion', k, { pr: 1 });
    assert.deepEqual([r.build_state, r.changed, r.flags], ['needs-conversion', false, ['lifecycle-before-opened']], `nc + ${k}`);
  }
});

// ----------------------------------------------------------------------------------------------------------------------
// 2. needs-work
// ----------------------------------------------------------------------------------------------------------------------
test('table 2 — needs-work', () => {
  for (const kind of ['ordinary', 'told', 'notice']) {
    const r = S('needs-work', 'job.opened', {}, { kind });
    assert.deepEqual([r.build_state, r.fields.own_fail_count], ['in-progress', 0], `nw open ${kind}`);
  }
  let r = S('needs-work', 'job.opened', {}, { kind: 'conversion' });
  assert.deepEqual([r.build_state, r.changed, r.flags], ['needs-work', false, ['second-conversion']]);

  for (const k of ['requirement.changed', 'notice.arrived', 'test.evolved', 'walk.flaw', 'providerref.changed', 'iface.changed-by-job', 'test.moved']) {
    r = S('needs-work', k);
    assert.deepEqual([r.build_state, r.changed, r.effects, r.flags], ['needs-work', false, [], []], `nw + ${k}`);
  }

  r = S('needs-work', 'tranche.dropped', {}, { conversion_reverted: true });
  assert.deepEqual([r.build_state, types(r)], ['needs-conversion', ['revert-conversion']]);
  r = S('needs-work', 'tranche.dropped', {}, { conversion_reverted: false });
  assert.deepEqual([r.build_state, r.changed, r.effects], ['needs-work', false, []]);

  r = S('needs-work', 'module.split', { into: ['x'] });
  assert.deepEqual([r.build_state, types(r)], ['superseded', ['make-successors', 'notice->users']]);

  r = S('needs-work', 'job.merged', { pr: 1 });
  assert.deepEqual(r.flags, ['lifecycle-before-opened']);
});

// ----------------------------------------------------------------------------------------------------------------------
// 3. in-progress
// ----------------------------------------------------------------------------------------------------------------------
test('table 3 — in-progress: test runs, cause-gating, the design-question threshold, and the cause-absent HOLD', () => {
  // a pass with no open notice stands → ready-to-merge; a pass with an open notice does NOT stand (HOLD)
  let r = S('in-progress', 'job.tests', { passed: true });
  assert.deepEqual([r.build_state, r.changed], ['ready-to-merge', true]);
  r = S('in-progress', 'job.tests', { passed: true }, {}, F({ notice_open: true }));
  assert.deepEqual([r.build_state, r.changed, r.holds], ['in-progress', false, ['notice-unanswered']]);

  // own-instability increments own_fail_count; the 3rd fires the design question → held-flaw
  r = S('in-progress', 'job.tests', { passed: false }, { cause: 'own-instability' }, F({ own_fail_count: 0 }));
  assert.deepEqual([r.build_state, r.fields.own_fail_count], ['in-progress', 1]);
  r = S('in-progress', 'job.tests', { passed: false }, { cause: 'own-instability' }, F({ own_fail_count: 1 }));
  assert.deepEqual([r.build_state, r.fields.own_fail_count], ['in-progress', 2]);
  r = S('in-progress', 'job.tests', { passed: false }, { cause: 'own-instability' }, F({ own_fail_count: 2 }));
  assert.deepEqual([r.build_state, r.fields.own_fail_count, types(r)], ['held-flaw', 3, ['design-question->ARCH', 'free-slot']]);

  // provider: a legitimate failure, not counted; the job goes on (own_fail_count untouched; the owner's decision 4, 7 Dec
  // 2026); held-flaw cause → held-flaw
  r = S('in-progress', 'job.tests', { passed: false }, { cause: 'provider' }, F({ own_fail_count: 1 }));
  assert.deepEqual([r.build_state, r.fields?.own_fail_count ?? 1, types(r)], ['in-progress', 1, []]);
  r = S('in-progress', 'job.tests', { passed: false }, { cause: 'held-flaw' });
  assert.deepEqual([r.build_state, types(r)], ['held-flaw', ['design-question->ARCH', 'free-slot']]);

  // v17: cause absent/unknown counts as the job's own (design part 4 §10 counts every failed run): the 3rd is the design question
  for (const cause of [undefined, 'unknown']) {
    r = S('in-progress', 'job.tests', { passed: false, ...(cause ? { cause } : {}) }, cause ? { cause } : {}, F({ own_fail_count: 1 }));
    assert.deepEqual([r.build_state, r.fields.own_fail_count, r.flags], ['in-progress', 2, []], `cause=${cause}`);
    r = S('in-progress', 'job.tests', { passed: false, ...(cause ? { cause } : {}) }, cause ? { cause } : {}, F({ own_fail_count: 2 }));
    assert.deepEqual([r.build_state, r.fields.own_fail_count, types(r)], ['held-flaw', 3, ['design-question->ARCH', 'free-slot']], `cause=${cause}`);
  }
});

test('table 3 — in-progress: block, notice, accumulate, merge, close, reopen, drop, split', () => {
  let r = S('in-progress', 'job.blocked', { by: ['p'] });
  assert.deepEqual([r.build_state, types(r)], ['blocked-provider', ['free-slot']]);

  r = S('in-progress', 'notice.arrived');
  assert.deepEqual([r.build_state, r.fields.notice_open], ['in-progress', true]);

  for (const k of ['requirement.changed', 'test.evolved', 'walk.flaw']) {
    r = S('in-progress', k);
    assert.deepEqual([r.build_state, r.changed, r.effects], ['in-progress', false, []], `ip + ${k}`);
  }

  // a NON-conversion merge fans a notice to users; a conversion merge does not. session_liveness 'live' ⇒ archive proceeds.
  r = S('in-progress', 'job.merged', {}, { kind: 'ordinary', of_this_module: true, session_liveness: 'live' });
  assert.deepEqual([r.build_state, types(r), r.flags], ['merged-frozen', ['archive-session', 'free-slot', 'freeze-frontier', 'notice->users'], []]);
  r = S('in-progress', 'job.merged', {}, { kind: 'conversion', of_this_module: true, session_liveness: 'live' });
  assert.deepEqual([r.build_state, types(r)], ['merged-frozen', ['archive-session', 'free-slot', 'freeze-frontier']]);

  // close landings
  r = S('in-progress', 'job.closed', { nothing_to_change: false }, { session_liveness: 'live' });
  assert.deepEqual([r.build_state, types(r)], ['needs-work', ['archive-session', 'free-slot']]);
  r = S('in-progress', 'job.closed', { nothing_to_change: true }, { done: true, has_other_open_work: false, session_liveness: 'live' });
  assert.equal(r.build_state, 'settled');
  r = S('in-progress', 'job.closed', { nothing_to_change: true }, { done: true, has_other_open_work: true, session_liveness: 'live' });
  assert.equal(r.build_state, 'needs-work');
  r = S('in-progress', 'job.closed', { nothing_to_change: true }, { done: false, session_liveness: 'live' });
  assert.equal(r.build_state, 'needs-work');

  // a job.opened on a live pr flags, no wipe, no state change
  r = S('in-progress', 'job.opened');
  assert.deepEqual([r.build_state, r.changed, r.flags], ['in-progress', false, ['reopen-live-pr']]);

  r = S('in-progress', 'tranche.dropped', {}, { conversion_reverted: true });
  assert.deepEqual([r.build_state, types(r), r.flags], ['needs-conversion', ['revert-conversion'], ['open-job-on-dropped-module']]);

  r = S('in-progress', 'module.split', { into: ['a'] });
  assert.deepEqual([r.build_state, types(r)], ['superseded', ['free-slot', 'make-successors', 'notice->users']]);
});

test('table 3 — in-progress: the archive-session HOLD when session_liveness is absent (finding e)', () => {
  const r = S('in-progress', 'job.merged', {}, { kind: 'ordinary', of_this_module: true, session_liveness: null });
  assert.equal(r.build_state, 'merged-frozen');
  assert.deepEqual(r.flags, ['stale-slot']);
  assert.deepEqual(r.holds, ['stale-slot']);
  assert.ok(r.effects.find((e) => e.type === 'archive-session' && e.held === true));
});

// ----------------------------------------------------------------------------------------------------------------------
// 4. blocked-provider
// ----------------------------------------------------------------------------------------------------------------------
test('table 4 — blocked-provider', () => {
  let r = S('blocked-provider', 'job.unblocked');
  assert.deepEqual([r.build_state, r.changed, r.effects], ['in-progress', true, []]);

  // this job merges (ARCH unblocked+merged): merged-frozen, NO free-slot (the slot was freed when it blocked)
  r = S('blocked-provider', 'job.merged', {}, { of_this_module: true, kind: 'ordinary', session_liveness: 'live' });
  assert.deepEqual([r.build_state, types(r)], ['merged-frozen', ['archive-session', 'freeze-frontier', 'notice->users']]);
  r = S('blocked-provider', 'job.merged', {}, { of_this_module: true, kind: 'conversion', session_liveness: 'live' });
  assert.deepEqual([r.build_state, types(r)], ['merged-frozen', ['archive-session', 'freeze-frontier']]);

  // a provider merged: every `by` merged ⇒ derived-unblock → in-progress; some `by` left ⇒ no change
  r = S('blocked-provider', 'job.merged', {}, { of_this_module: false, unblocks: true });
  assert.deepEqual([r.build_state, types(r)], ['in-progress', ['derived-unblock']]);
  r = S('blocked-provider', 'job.merged', {}, { of_this_module: false, unblocks: false });
  assert.deepEqual([r.build_state, r.changed, r.effects], ['blocked-provider', false, []]);

  // an additional block unions the by-sets (no change); a SECOND block is the design question → held-flaw
  r = S('blocked-provider', 'job.blocked', { by: ['q'] }, { blocked_twice: false });
  assert.deepEqual([r.build_state, r.changed], ['blocked-provider', false]);
  r = S('blocked-provider', 'job.blocked', { by: ['q'] }, { blocked_twice: true });
  assert.deepEqual([r.build_state, types(r)], ['held-flaw', ['design-question->ARCH']]);

  // a test run while blocked: the block dominates (history recorded elsewhere; no state change)
  r = S('blocked-provider', 'job.tests', { passed: false });
  assert.deepEqual([r.build_state, r.changed], ['blocked-provider', false]);

  // a blocked-provider close emits archive-session only — the slot was already freed when it blocked (table 4)
  r = S('blocked-provider', 'job.closed', { nothing_to_change: false }, { session_liveness: 'live' });
  assert.deepEqual([r.build_state, types(r)], ['needs-work', ['archive-session']]);
  r = S('blocked-provider', 'job.closed', { nothing_to_change: true }, { done: true, session_liveness: 'live' });
  assert.equal(r.build_state, 'settled');

  r = S('blocked-provider', 'tranche.dropped', {}, { conversion_reverted: true });
  assert.deepEqual([r.build_state, types(r)], ['needs-conversion', ['revert-conversion']]);
  r = S('blocked-provider', 'module.split', { into: ['a'] });
  assert.deepEqual([r.build_state, types(r)], ['superseded', ['make-successors', 'notice->users']]);
});

// ----------------------------------------------------------------------------------------------------------------------
// 5. held-flaw
// ----------------------------------------------------------------------------------------------------------------------
test('table 5 — held-flaw', () => {
  let r = S('held-flaw', 'job.opened');
  assert.deepEqual([r.build_state, r.fields.own_fail_count], ['in-progress', 0]);
  r = S('held-flaw', 'job.unblocked', {}, { done: false });
  assert.equal(r.build_state, 'needs-work');
  r = S('held-flaw', 'job.unblocked', {}, { done: true });
  assert.equal(r.build_state, 'settled');
  for (const k of ['walk.flaw', 'requirement.changed', 'notice.arrived', 'test.evolved']) {
    r = S('held-flaw', k);
    assert.deepEqual([r.build_state, r.changed], ['held-flaw', false], `held + ${k}`);
  }
  r = S('held-flaw', 'module.split', { into: ['a'] });
  assert.deepEqual([r.build_state, types(r)], ['superseded', ['make-successors', 'notice->users']]);
  r = S('held-flaw', 'tranche.dropped', {}, { conversion_reverted: true });
  assert.deepEqual([r.build_state, types(r)], ['needs-conversion', ['revert-conversion']]);
});

// ----------------------------------------------------------------------------------------------------------------------
// 6. ready-to-merge
// ----------------------------------------------------------------------------------------------------------------------
test('table 6 — ready-to-merge', () => {
  let r = S('ready-to-merge', 'job.merged', {}, { kind: 'ordinary', session_liveness: 'live' });
  assert.deepEqual([r.build_state, types(r)], ['merged-frozen', ['archive-session', 'free-slot', 'freeze-frontier', 'notice->users']]);
  r = S('ready-to-merge', 'job.merged', {}, { kind: 'conversion', session_liveness: 'live' });
  assert.deepEqual([r.build_state, types(r)], ['merged-frozen', ['archive-session', 'free-slot', 'freeze-frontier']]);

  // a provider job open is a HOLD within ready-to-merge (ruling 2: a hold, not a state, not an error)
  r = S('ready-to-merge', 'providerref.changed', {}, { provider_job_open: true });
  assert.deepEqual([r.build_state, r.changed, r.holds], ['ready-to-merge', false, ['provider-job-open']]);
  r = S('ready-to-merge', 'providerref.changed', {}, { provider_job_open: false });
  assert.deepEqual([r.build_state, r.changed, r.holds, r.flags], ['ready-to-merge', false, [], []]);
  r = S('ready-to-merge', 'job.opened', {}, { provider_job_open: true });
  assert.deepEqual([r.build_state, r.holds], ['ready-to-merge', ['provider-job-open']]);
  r = S('ready-to-merge', 'job.opened', {}, { provider_job_open: false });
  assert.deepEqual([r.build_state, r.flags], ['ready-to-merge', ['reopen-live-pr']]);

  // a notice arriving invalidates the standing pass → in-progress; a failing run re-opens per cause
  r = S('ready-to-merge', 'notice.arrived');
  assert.deepEqual([r.build_state, r.fields.notice_open], ['in-progress', true]);
  r = S('ready-to-merge', 'job.tests', { passed: false }, { cause: 'own-instability' }, F({ own_fail_count: 0 }));
  assert.deepEqual([r.build_state, r.fields.own_fail_count], ['in-progress', 1]);
  r = S('ready-to-merge', 'job.tests', { passed: false }, { cause: 'provider' });
  assert.deepEqual([r.build_state, types(r)], ['in-progress', []]);
  // a repeat PASS in ready-to-merge: the pass still stands — no change, no flag (PR 3 ruling (1), softened in PR 5)
  r = S('ready-to-merge', 'job.tests', { passed: true });
  assert.deepEqual([r.build_state, r.changed, r.flags, r.effects], ['ready-to-merge', false, [], []]);

  r = S('ready-to-merge', 'job.blocked', { by: ['p'] });
  assert.deepEqual([r.build_state, types(r)], ['blocked-provider', ['free-slot']]);
  r = S('ready-to-merge', 'job.closed', { nothing_to_change: false }, { session_liveness: 'live' });
  assert.deepEqual([r.build_state, types(r)], ['needs-work', ['archive-session', 'free-slot']]);
  r = S('ready-to-merge', 'module.split', { into: ['a'] });
  assert.deepEqual([r.build_state, types(r)], ['superseded', ['free-slot', 'make-successors', 'notice->users']]);
});

// ----------------------------------------------------------------------------------------------------------------------
// 7. merged-frozen
// ----------------------------------------------------------------------------------------------------------------------
test('table 7 — merged-frozen: change-signals carry to the next round; the round boundary resolves', () => {
  for (const k of ['notice.arrived', 'requirement.changed', 'test.evolved', 'walk.flaw', 'test.moved']) {
    const r = S('merged-frozen', k);
    assert.deepEqual([r.build_state, r.changed, r.fields.reentry_pending], ['merged-frozen', false, true], `mf + ${k}`);
  }
  // round boundary: reentry_pending ⇒ needs-work (cleared); else ⇒ settled where DONE holds, else needs-work (HOLD, fail-safe)
  let r = S('merged-frozen', 'round.advanced', {}, { done: true }, F({ reentry_pending: true }));
  assert.deepEqual([r.build_state, r.fields.reentry_pending], ['needs-work', false]);
  r = S('merged-frozen', 'round.advanced', {}, { done: true });
  assert.equal(r.build_state, 'settled');
  r = S('merged-frozen', 'round.advanced'); // DONE not fed / not proven
  assert.deepEqual([r.build_state, r.holds, r.flags], ['needs-work', ['done-unproven'], []]);

  r = S('merged-frozen', 'module.split', { into: ['a'] });
  assert.deepEqual([r.build_state, types(r)], ['superseded', ['make-successors', 'notice->users']]);
  r = S('merged-frozen', 'tranche.dropped', {}, { conversion_reverted: true });
  assert.deepEqual([r.build_state, types(r)], ['needs-conversion', ['revert-conversion']]);
  r = S('merged-frozen', 'job.opened');
  assert.deepEqual([r.build_state, r.fields.reentry_pending, r.flags], ['merged-frozen', true, ['job-on-frozen-module']]);
});

// ----------------------------------------------------------------------------------------------------------------------
// 8. settled
// ----------------------------------------------------------------------------------------------------------------------
test('table 8 — settled: re-entry into the current plan, or parked for the next round when frozen', () => {
  for (const k of ['requirement.changed', 'notice.arrived', 'test.evolved', 'walk.flaw', 'test.moved']) {
    let r = S('settled', k, {}, { before_frontier: false });
    assert.deepEqual([r.build_state, r.changed], ['needs-work', true], `settled (not frozen) + ${k}`);
    r = S('settled', k, {}, { before_frontier: true });
    assert.deepEqual([r.build_state, r.changed, r.fields.reentry_pending], ['settled', false, true], `settled (frozen) + ${k}`);
  }
  let r = S('settled', 'round.advanced', {}, {}, F({ reentry_pending: true }));
  assert.deepEqual([r.build_state, r.fields.reentry_pending], ['needs-work', false]);
  r = S('settled', 'round.advanced');
  assert.deepEqual([r.build_state, r.changed], ['settled', false]);

  r = S('settled', 'module.split', { into: ['a'] });
  assert.deepEqual([r.build_state, types(r)], ['superseded', ['make-successors', 'notice->users']]);
  r = S('settled', 'tranche.dropped', {}, { conversion_reverted: true });
  assert.deepEqual([r.build_state, types(r)], ['needs-conversion', ['revert-conversion']]);
  r = S('settled', 'job.opened');
  assert.deepEqual([r.build_state, r.changed, r.flags], ['settled', false, ['job-on-settled-module']]);
});

// ----------------------------------------------------------------------------------------------------------------------
// 9. superseded (absorbing)
// ----------------------------------------------------------------------------------------------------------------------
test('table 9 — superseded is absorbing', () => {
  let r = S('superseded', 'module.split', { into: ['a'] });
  assert.deepEqual([r.build_state, r.changed, r.flags], ['superseded', false, ['already-superseded']]);
  for (const k of ['job.merged', 'notice.arrived', 'job.opened', 'tranche.dropped', 'requirement.changed']) {
    r = S('superseded', k);
    assert.deepEqual([r.build_state, r.changed, r.effects, r.flags], ['superseded', false, [], []], `superseded + ${k}`);
  }
});

// ----------------------------------------------------------------------------------------------------------------------
// the totality default: any (state, event) not in the table ⇒ flag(impossible) + no change
// ----------------------------------------------------------------------------------------------------------------------
test('v17 — a job ending on a held-flaw, frozen or settled module keeps its owed effects; a closed conversion still needs doing', () => {
  // ARCH decided the design question by merging or closing the job (the slot was already freed)
  let r = S('held-flaw', 'job.merged', { pr: 1 }, { kind: 'ordinary', session_liveness: 'live' });
  assert.deepEqual([r.build_state, types(r)], ['merged-frozen', ['archive-session', 'freeze-frontier', 'notice->users']]);
  r = S('held-flaw', 'job.closed', { pr: 1 }, { session_liveness: 'live' });
  assert.deepEqual([r.build_state, types(r)], ['needs-work', ['archive-session']]);
  // an untracked job (opened while frozen or settled) merges or closes: the state stands, its archive and notice are owed
  for (const bs of ['merged-frozen', 'settled']) {
    r = S(bs, 'job.merged', { pr: 1 }, { kind: 'ordinary', session_liveness: 'live' });
    assert.deepEqual([r.build_state, r.flags, types(r)], [bs, [], ['archive-session', 'notice->users']], bs);
    r = S(bs, 'job.merged', { pr: 1 }, { kind: 'conversion', session_liveness: 'live' });
    assert.deepEqual(types(r), ['archive-session'], bs);
    r = S(bs, 'job.closed', { pr: 1 }, { session_liveness: 'live' });
    assert.deepEqual([r.build_state, types(r)], [bs, ['archive-session']], bs);
    assert.deepEqual(S(bs, 'job.tests', { pr: 1, passed: false }).flags, [], bs);
  }
  // a job closed unmerged on a module not yet converted: its conversion is still to do
  r = S('in-progress', 'job.closed', { pr: 1 }, { converted: false, session_liveness: 'live' });
  assert.equal(r.build_state, 'needs-conversion');
  r = S('blocked-provider', 'job.closed', { pr: 1 }, { converted: false, session_liveness: 'live' });
  assert.equal(r.build_state, 'needs-conversion');
  // an unblock after the block already ended (a provider merged): benign
  for (const bs of ['in-progress', 'ready-to-merge']) assert.deepEqual(S(bs, 'job.unblocked', { pr: 1 }).flags, [], bs);
});

test('totality — an unlisted (state, event) is flag(impossible) + no change', () => {
  const impossible = [
    ['blocked-provider', 'job.opened'],
    ['held-flaw', 'job.blocked'],
    ['needs-conversion', 'providerref.changed'],
    ['merged-frozen', 'providerref.changed'],
  ];
  for (const [bs, k] of impossible) {
    const r = S(bs, k, { pr: 1 });
    assert.deepEqual([r.build_state, r.changed, r.flags, r.effects], [bs, false, ['impossible'], []], `${bs} + ${k}`);
  }
});

// PR 5 (PR 3 ruling (1)): the benign cells PR 3 left `impossible` are no-change / no-flag now that the flags are read, so they
// surface no false anomaly — consistent with needs-work. A notice on a blocked job marks it (its pass must be re-run).
test('softened — the benign cells are no-change and raise no flag', () => {
  const benign = [
    ['in-progress', 'providerref.changed'], ['in-progress', 'iface.changed-by-job'], ['in-progress', 'test.moved'],
    ['ready-to-merge', 'providerref.changed'], ['ready-to-merge', 'iface.changed-by-job'], ['ready-to-merge', 'test.moved'],
    ['ready-to-merge', 'requirement.changed'], ['ready-to-merge', 'test.evolved'], ['ready-to-merge', 'walk.flaw'],
    ['blocked-provider', 'providerref.changed'], ['blocked-provider', 'iface.changed-by-job'], ['blocked-provider', 'test.moved'],
    ['blocked-provider', 'requirement.changed'], ['blocked-provider', 'test.evolved'], ['blocked-provider', 'walk.flaw'],
    ['held-flaw', 'providerref.changed'], ['held-flaw', 'iface.changed-by-job'], ['held-flaw', 'test.moved'],
    ['merged-frozen', 'iface.changed-by-job'],
  ];
  for (const [bs, k] of benign) {
    const r = S(bs, k, { pr: 1 });
    assert.deepEqual([r.build_state, r.changed, r.flags, r.effects, r.holds, r.fields], [bs, false, [], [], [], F()], `${bs} + ${k}`);
  }
  // a repeat pass in ready-to-merge stands
  let r = S('ready-to-merge', 'job.tests', { passed: true });
  assert.deepEqual([r.build_state, r.flags], ['ready-to-merge', []]);
  // a notice reaching a blocked job: no flag, notice_open set (the pass it had no longer stands once it is unblocked)
  r = S('blocked-provider', 'notice.arrived');
  assert.deepEqual([r.build_state, r.flags, r.fields.notice_open], ['blocked-provider', [], true]);
  // a tranche drop reaching a ready job: as for in-progress — reverted ⇒ needs-conversion + flag the open job; else no change
  r = S('ready-to-merge', 'tranche.dropped', {}, { conversion_reverted: true });
  assert.deepEqual([r.build_state, types(r), r.flags], ['needs-conversion', ['revert-conversion'], ['open-job-on-dropped-module']]);
  r = S('ready-to-merge', 'tranche.dropped', {}, { conversion_reverted: false });
  assert.deepEqual([r.build_state, r.flags], ['ready-to-merge', []]);
  // ready-to-merge's provider HOLD (ruling 2) is unchanged by the softening
  r = S('ready-to-merge', 'providerref.changed', {}, { provider_job_open: true });
  assert.deepEqual([r.build_state, r.holds, r.flags], ['ready-to-merge', ['provider-job-open'], []]);
});

test('shape — step returns full normalized fields and the transition kind set is complete', () => {
  const r = S('needs-work', 'requirement.changed');
  assert.deepEqual(Object.keys(r.fields).sort(), ['notice_open', 'own_fail_count', 'reentry_pending']);
  assert.equal(BUILD_STATES.length, 9);
  for (const k of ['job.opened', 'job.tests', 'job.merged', 'notice.arrived', 'module.split', 'round.advanced']) assert.ok(TRANSITION_KINDS.has(k));
});

// ----------------------------------------------------------------------------------------------------------------------
// the reducer's metadata / ordering rules (folded end-to-end through reducer.mjs), and the build_state dual-write
// ----------------------------------------------------------------------------------------------------------------------
let seq = 0;
const ev = (kind, body, at = `2026-12-06T00:${String(seq % 60).padStart(2, '0')}:00.000Z`) => ({ seq: ++seq, at, kind, body, actor: 'test' });
const decl = (name, converted = false, order = 1) => ev('module.declared', { modules: [{ name, order, uses: [], converted }] });
const flagsFor = (s, flag) => s.effects_log.filter((e) => e.flags.includes(flag));

test('ordering — a metadata fact (job.kind) before job.opened is queued and applied on open', () => {
  const s = fold([
    decl('m', false),
    ev('job.kind', { pr: 1, kind: 'conversion' }),   // arrives BEFORE the open
    ev('job.opened', { pr: 1, module: 'm' }),         // v8 body carries no kind
  ]);
  assert.equal(s.jobs['1'].kind, 'conversion');        // the queued kind was applied on open
  assert.equal(s.modules.m.build_state, 'in-progress'); // and the machine opened the conversion
});

test('ordering — a lifecycle fact before job.opened is flagged + queued, then replayed on open', () => {
  const evs = [
    decl('m', false),
    ev('job.tests', { pr: 1, passed: true }),   // arrives BEFORE the open: flagged + queued, not folded blind
    ev('job.opened', { pr: 1, module: 'm' }),    // replays the queued test
  ];
  const s = fold(evs);
  assert.equal(s.jobs['1'].tests.length, 1);                 // the test folded on replay, not lost
  assert.equal(flagsFor(s, 'lifecycle-before-opened').length, 1);
  // open (conversion) → in-progress, then the replayed pass (no open notice) → ready-to-merge
  assert.equal(s.modules.m.build_state, 'ready-to-merge');
  // the replay of the older queued event restored the fold position: s.seq is the job.opened's seq, not regressed lower
  assert.equal(s.seq, evs[evs.length - 1].seq);
});

test('ordering — job.opened on an already-live pr flags reopen-live-pr and does NOT wipe the row', () => {
  const s = fold([
    decl('m', false),
    ev('job.opened', { pr: 1, module: 'm' }),
    ev('job.tests', { pr: 1, passed: false, cause: 'own-instability' }),
    ev('job.opened', { pr: 1, module: 'm' }), // reopen the live pr
  ]);
  assert.equal(s.jobs['1'].tests.length, 1);              // the row was not wiped
  assert.equal(flagsFor(s, 'reopen-live-pr').length, 1);
});

test('ordering — contradictory terminal: the first terminal stands, the second flags', () => {
  const merged = fold([decl('m', false), ev('job.opened', { pr: 1, module: 'm' }), ev('job.merged', { pr: 1 }), ev('job.closed', { pr: 1 })]);
  assert.equal((merged.jobs['1'] || endedJob(merged, 1)).state, 'merged'); // merge stands; the later close flags
  assert.equal(flagsFor(merged, 'contradictory-terminal').length, 1);
  const closed = fold([decl('m', false), ev('job.opened', { pr: 1, module: 'm' }), ev('job.closed', { pr: 1 }), ev('job.merged', { pr: 1 })]);
  assert.equal((closed.jobs['1'] || endedJob(closed, 1)).state, 'closed'); // close stands; the later merge flags
  assert.equal(flagsFor(closed, 'contradictory-terminal').length, 1);
});

test('end-to-end — a conversion drains to merged-frozen; the derived-unblock takes a dependent back to in-progress', () => {
  seq = 100;
  const s = fold([
    ev('module.declared', { modules: [{ name: 'a', order: 1, uses: [], converted: false }, { name: 'b', order: 2, uses: ['a'], converted: false }] }),
    ev('job.opened', { pr: 1, module: 'a' }),                 // a's conversion
    ev('job.kind', { pr: 1, kind: 'conversion' }),
    ev('job.opened', { pr: 2, module: 'b' }),                 // b's conversion
    ev('job.kind', { pr: 2, kind: 'conversion' }),
    ev('job.blocked', { pr: 2, by: ['a'] }),                  // b blocked on a
    ev('job.tests', { pr: 1, passed: true }),                 // a passes → ready-to-merge
    ev('job.merged', { pr: 1, by: 'arch' }),                  // a merges → merged-frozen; endBlocks unblocks b
  ]);
  assert.equal(s.modules.a.build_state, 'merged-frozen');
  assert.equal(s.modules.a.converted, true);
  assert.equal(s.modules.b.build_state, 'in-progress');       // b's block ended (derived-unblock)
  assert.equal(s.jobs['2'].blocked, null);
  // the merge recorded its orchestration effects for a PR-4 layer
  const merge = s.effects_log.find((e) => e.pr === 1 && e.kind === 'job.merged');
  assert.ok(merge && merge.effects.some((x) => x.type === 'freeze-frontier') && merge.effects.some((x) => x.type === 'archive-session'));

  // the build-states view projects the machine's truth
  const bs = buildStates(s);
  assert.deepEqual([bs.a.build_state, bs.b.build_state], ['merged-frozen', 'in-progress']);
  assert.equal(bs.a.converted, true);
});

test('end-to-end — three own-instability fails take a module to held-flaw with the design question', () => {
  seq = 200;
  const s = fold([
    decl('m', false),
    ev('job.opened', { pr: 1, module: 'm' }),
    ev('job.kind', { pr: 1, kind: 'conversion' }),
    ev('job.tests', { pr: 1, passed: false, cause: 'own-instability' }),
    ev('job.tests', { pr: 1, passed: false, cause: 'own-instability' }),
    ev('job.tests', { pr: 1, passed: false, cause: 'own-instability' }),
  ]);
  assert.equal(s.modules.m.build_state, 'held-flaw');
  assert.equal(s.modules.m.own_fail_count, 3);
  assert.ok(s.effects_log.some((e) => e.effects.some((x) => x.type === 'design-question->ARCH')));
});

test('end-to-end — an undeclared module carries no build_state (the uses-known field-bag check is untouched)', () => {
  const s = fold([ev('job.opened', { pr: 9, module: 'mX' }), ev('job.tests', { pr: 9, passed: true })]);
  assert.equal(s.modules.mX, undefined);        // never declared ⇒ not tracked by the machine
  assert.equal(s.jobs['9'].state, 'open');       // the field-bag still folds the job
  assert.deepEqual(buildStates(s), {});
});

// ----------------------------------------------------------------------------------------------------------------------
// PR 4 — the orchestration layer: the merge transition's effects consumed across modules, the round boundary, the DONE feed
// ----------------------------------------------------------------------------------------------------------------------
test('step — the round boundary: needs-work settles where DONE holds; every other state passes it unchanged and unflagged', () => {
  let r = S('needs-work', 'round.advanced', {}, { done: true });
  assert.deepEqual([r.build_state, r.changed], ['settled', true]);
  r = S('needs-work', 'round.advanced');
  assert.deepEqual([r.build_state, r.changed, r.flags], ['needs-work', false, []]);
  for (const bs of ['needs-conversion', 'in-progress', 'blocked-provider', 'held-flaw', 'ready-to-merge', 'superseded']) {
    r = S(bs, 'round.advanced', {}, { done: true });
    assert.deepEqual([r.build_state, r.changed, r.flags, r.effects], [bs, false, [], []], `${bs} + round.advanced`);
  }
});

// A timestamped event on a 6 Dec clock (minutes from 10:00), so the time-ordered rules (notice vs pass) read plainly.
const tev = (min, kind, body) => ({ seq: ++seq, at: new Date(Date.parse('2026-12-06T10:00:00.000Z') + min * 60000).toISOString(), kind, body, actor: 'test' });
const ABC = (converted = true) => tev(0, 'module.declared', { modules: [
  { name: 'a', order: 1, uses: [], converted }, { name: 'b', order: 2, uses: ['a'], converted }, { name: 'c', order: 3, uses: ['b'], converted },
] });
// The round record as ARCH's `round open` writes it on the service backend: record.put {key, data: {data, words}}.
const roundRec = (min, round, modules = [], tranche = 't1') => tev(min, 'record.put', { key: 'round', data: { data: { tranche, round, since: 'x', modules }, words: '' } });
const fin = (...names) => names.map((module) => ({ module, state: 'finished', why: 'merged' }));

test('round boundary (ruling 2) — a seeded converted module stays needs-work until the boundary proves it settled', () => {
  seq = 300;
  let s = fold([ABC(), roundRec(1, 1)]); // a boundary with no per-module verdict: nothing proves DONE
  assert.deepEqual(['a', 'b', 'c'].map((m) => s.modules[m].build_state), ['needs-work', 'needs-work', 'needs-work']);
  // the round record's verdicts: finished proves DONE; has work refutes it
  s = fold([ABC(), roundRec(1, 1, [...fin('a', 'b'), { module: 'c', state: 'has work', why: 'R2 not met' }])]);
  assert.deepEqual(['a', 'b', 'c'].map((m) => s.modules[m].build_state), ['settled', 'settled', 'needs-work']);
  assert.deepEqual(s.round.resolved, { settled: ['a', 'b'], needs_work: [] });
  assert.deepEqual([s.round.tranche, s.round.round], ['t1', 1]);
  // a module not yet converted is never proven settled (DONE clause 1)
  s = fold([ABC(false), roundRec(1, 1, fin('a', 'b', 'c'))]);
  assert.equal(s.modules.a.build_state, 'needs-conversion');
});

test('round boundary — only a NEW tranche/round is a boundary: a rewrite of the same round, an empty record, an older round are not', () => {
  seq = 320;
  const base = [ABC(), roundRec(1, 1)];
  // the same round rewritten (next-job's round-record write) with verdicts: not a boundary, nothing resolves
  let s = fold([...base, roundRec(2, 1, fin('a', 'b', 'c'))]);
  assert.equal(s.modules.a.build_state, 'needs-work');
  // an empty record (the records being made) is not a round
  s = fold([ABC(), tev(1, 'record.put', { key: 'round', data: { data: {}, words: '' } }), roundRec(2, 1, fin('a'))]);
  assert.equal(s.modules.a.build_state, 'settled'); // the first real round record is the first boundary
  // an older round after a newer one is not a boundary
  s = fold([...base, roundRec(2, 2), roundRec(3, 1, fin('a'))]);
  assert.equal(s.round.round, 2);
  assert.equal(s.modules.a.build_state, 'needs-work');
  // a new tranche is a boundary; an explicit bare round.advanced advances the known round by one
  s = fold([...base, roundRec(2, 1, fin('a'), 't2')]);
  assert.deepEqual([s.round.tranche, s.round.round, s.modules.a.build_state], ['t2', 1, 'settled']);
  s = fold([...base, tev(2, 'round.advanced', { modules: fin('b') })]);
  assert.deepEqual([s.round.round, s.modules.b.build_state], [2, 'settled']);
});

// a, b, c converted and settled at round 1; then b re-enters, its job merges (the frontier freezes a and b), and notices
// reach a (frozen: parked for the next round) and c (after the frontier: re-enters the current plan).
const frontierRun = () => {
  seq = 400;
  return [
    ABC(), roundRec(1, 1, fin('a', 'b', 'c')),
    tev(2, 'requirement.changed', { module: 'b', req: 'R9', met: false }), // settled b re-enters the current plan (no frontier yet)
    tev(3, 'job.opened', { pr: 7, module: 'b' }), tev(3, 'job.kind', { pr: 7, kind: 'ordinary' }),
    tev(4, 'job.tests', { pr: 7, passed: true }),
    tev(5, 'job.merged', { pr: 7 }),
    tev(6, 'notice.arrived', { module: 'a', provider: 'x', pr: 99, items: ['X'], places: [] }),
    tev(6, 'notice.arrived', { module: 'c', provider: 'b', pr: 7, items: ['parse'], places: ['src/c.ts:3'] }),
  ];
};

test('freeze-frontier — a merge freezes it and every earlier module for the current plan; a later one still re-enters', () => {
  const s = fold(frontierRun());
  assert.deepEqual(s.frontier && [s.frontier.module, s.frontier.order, s.frontier.pr], ['b', 2, 7]);
  assert.equal(s.modules.b.build_state, 'merged-frozen');
  // a (order 1, at/before the frontier): stays settled, the re-entry parked for the NEXT round
  assert.deepEqual([s.modules.a.build_state, s.modules.a.reentry_pending], ['settled', true]);
  // c (order 3, after the frontier): re-enters the current plan
  assert.deepEqual([s.modules.c.build_state, s.modules.c.reentry_pending], ['needs-work', false]);
  // the derived plan: c is in it; a (settled) is not; b is frozen (merged this round), listed apart
  const p = buildPlan(s);
  assert.deepEqual(p.plan.map((x) => x.module), ['c']);
  assert.deepEqual(p.merged_frozen.map((x) => x.module), ['b']);
  assert.equal(p.settled, 1);
});

test('round boundary — merged-frozen resolves to settled (clean) or needs-work (reentry); parked re-entry lands; the frontier resets', () => {
  const s = fold([...frontierRun(), roundRec(7, 2)]);
  assert.equal(s.modules.b.build_state, 'settled');              // merged on a standing pass, no signal since: DONE
  assert.deepEqual([s.modules.a.build_state, s.modules.a.reentry_pending], ['needs-work', false]); // the parked re-entry lands
  assert.equal(s.modules.c.build_state, 'needs-work');           // its signal still stands (no job took it up)
  assert.equal(s.frontier, null);
  assert.deepEqual(s.round.resolved, { settled: ['b'], needs_work: ['a'] });
  // a merged-frozen module with a re-entry pending resolves to needs-work, not settled
  const s2 = fold([...frontierRun(), tev(6, 'test.evolved', { module: 'b' }), roundRec(7, 2)]);
  assert.deepEqual([s2.modules.b.build_state, s2.modules.b.reentry_pending], ['needs-work', false]);
  // the round record's has-work verdict refutes DONE for a clean merged-frozen module (fail-safe: needs-work)
  const s3 = fold([...frontierRun(), roundRec(7, 2, [{ module: 'b', state: 'has work', why: 'R10' }])]);
  assert.equal(s3.modules.b.build_state, 'needs-work');
  // a merge with no recorded pass is not proven DONE without a verdict
  seq = 450;
  const s4 = fold([ABC(), tev(1, 'job.opened', { pr: 8, module: 'a' }), tev(2, 'job.merged', { pr: 8 }), roundRec(3, 1)]);
  assert.equal(s4.modules.a.build_state, 'needs-work');
});

test('round boundary — a finished verdict the store took AFTER a signal settles what the signal raised; one older, or has work, does not', () => {
  // The narrowing: a and b settled in t1; t2's round opens with every requirement in scope until ARCH writes its scope, so the
  // tool tells the store of b's requirement the old scope left out (requirement.changed: b re-enters); ARCH's scope then leaves
  // it out again; the next round open's verdict for b, written from the facts after the signal, is `finished` — b settles.
  seq = 470;
  const narrowing = [ABC(), roundRec(1, 1, fin('a', 'b', 'c')), roundRec(2, 1, [], 't2'),
    tev(3, 'requirement.changed', { module: 'b', req: 'R4', work: ['R4'] })];
  let s = fold(narrowing);
  assert.equal(s.modules.b.build_state, 'needs-work');
  s = fold([...narrowing, roundRec(5, 2, fin('a', 'b', 'c'), 't2')]);
  assert.deepEqual([s.modules.b.build_state, s.round.resolved.settled], ['settled', ['b']]);
  // a `has work` verdict keeps it: the work the signal named stands
  s = fold([...narrowing, roundRec(5, 2, [{ module: 'b', state: 'has work', why: 'R4' }], 't2')]);
  assert.equal(s.modules.b.build_state, 'needs-work');
  // the guard: a signal AFTER the verdict is not answered by it — b, settled at round 2, re-enters on a flaw placed after, and a
  // later boundary whose verdict says it has work (or that gives none) keeps it; one at the same moment as the verdict refutes
  seq = 480;
  const after = [ABC(), roundRec(1, 1, fin('a', 'b', 'c')), tev(3, 'requirement.changed', { module: 'b', req: 'R4' }), roundRec(4, 2, fin('a', 'b', 'c')),
    tev(5, 'walk.flaw', { module: 'b', flaw: 'F1' })];
  s = fold(after);
  assert.equal(s.modules.b.build_state, 'needs-work');
  s = fold([...after, roundRec(6, 3, [...fin('a', 'c'), { module: 'b', state: 'has work', why: 'walk flaw F1' }])]);
  assert.equal(s.modules.b.build_state, 'needs-work');
  s = fold([...after, roundRec(6, 3)]);
  assert.equal(s.modules.b.build_state, 'needs-work');
  seq = 490;
  s = fold([ABC(), roundRec(1, 1, fin('a', 'b', 'c')), tev(3, 'requirement.changed', { module: 'b', req: 'R4' }), roundRec(3, 2, fin('a', 'b', 'c'))]);
  assert.equal(s.modules.b.build_state, 'needs-work');
  // every other clause still comes first: a re-entry pending, an open job
  seq = 495;
  s = fold([ABC(), roundRec(1, 1, fin('a', 'b', 'c')), tev(2, 'requirement.changed', { module: 'b', req: 'R4' }),
    tev(3, 'job.opened', { pr: 9, module: 'b' }), tev(3, 'job.kind', { pr: 9, kind: 'ordinary' }), roundRec(4, 2, fin('a', 'b', 'c'))]);
  assert.equal(s.modules.b.build_state, 'in-progress');
});

test('notice→users — a NON-conversion merge owes its fan-out until notify.done; a conversion merge sends none (a notice naming it is refused)', () => {
  seq = 500;
  const s = fold([
    ABC(false),
    tev(1, 'job.opened', { pr: 1, module: 'a' }), tev(1, 'job.kind', { pr: 1, kind: 'conversion' }),
    tev(2, 'job.opened', { pr: 2, module: 'b' }), tev(2, 'job.kind', { pr: 2, kind: 'conversion' }),
    tev(3, 'job.tests', { pr: 2, passed: true }),
    tev(4, 'job.merged', { pr: 1 }),                                                     // a's CONVERSION merges
    tev(5, 'notice.arrived', { module: 'b', provider: 'a', pr: 1, items: ['x'], places: [] }), // a stray notice from it
  ]);
  assert.deepEqual(s.notices_owed, {});                                     // a conversion merge owes no fan-out
  assert.equal(s.effects_log.filter((e) => e.flags.includes('notice-from-conversion')).length, 1);
  assert.equal(s.jobs['2'].notice_at, null);                                // the refused notice touches no job row
  assert.deepEqual([s.modules.b.build_state, s.modules.b.notice_open], ['ready-to-merge', false]); // nor the machine
  const merge = s.effects_log.find((e) => e.pr === 1 && e.kind === 'job.merged');
  assert.ok(!merge.effects.some((x) => x.type === 'notice->users'));

  // an ORDINARY merge owes its fan-out; each told user's notice reaches it; notify.done closes it
  seq = 520;
  const run = [
    ABC(),
    tev(1, 'job.opened', { pr: 5, module: 'a' }), tev(1, 'job.kind', { pr: 5, kind: 'ordinary' }),
    tev(2, 'job.opened', { pr: 6, module: 'b' }), tev(2, 'job.kind', { pr: 6, kind: 'ordinary' }),
    tev(3, 'job.tests', { pr: 6, passed: true }),   // b's pass stands: ready-to-merge
    tev(4, 'job.tests', { pr: 5, passed: true }),
    tev(5, 'job.merged', { pr: 5 }),                 // a merges: owes notice→users
  ];
  let t = fold(run);
  assert.deepEqual(Object.keys(t.notices_owed), ['5']);
  t = fold([...run, tev(6, 'notice.arrived', { module: 'b', provider: 'a', pr: 5, items: ['parse'], places: ['src/b.ts:1'] })]);
  assert.deepEqual([t.modules.b.build_state, t.modules.b.notice_open], ['in-progress', true]); // the pass no longer stands
  assert.ok(t.jobs['6'].notice_at);                                                         // the field-bag reads it too
  assert.equal(mergeQueueReady(t, 6), false);
  t = fold([...run, tev(6, 'notice.arrived', { module: 'b', provider: 'a', pr: 5, items: ['parse'] }), tev(7, 'notify.done', { pr: 5 })]);
  assert.deepEqual(t.notices_owed, {});
  // the standing() edge: a pass recorded AFTER the notice answers it — notice_open clears and the module is ready again
  t = fold([...run, tev(6, 'notice.arrived', { module: 'b', provider: 'a', pr: 5 }), tev(8, 'job.tests', { pr: 6, passed: true })]);
  assert.deepEqual([t.modules.b.build_state, t.modules.b.notice_open], ['ready-to-merge', false]);
});
const mergeQueueReady = (s, pr) => { const j = s.jobs[String(pr)]; const last = j.tests[j.tests.length - 1]; return !!(last && last.passed && !(j.notice_at && Date.parse(j.notice_at) >= Date.parse(last.at))); };

test('archive-session — the archive owed is keyed on the terminal transition (merge or close), never merged_at||closed_at', () => {
  seq = 600;
  const live = (min, sess) => tev(min, 'session.created', { session: sess, role: null, title: 'p a #1' });
  const s = fold([
    ABC(),
    live(0, 'S1'), live(0, 'S2'),
    tev(1, 'job.opened', { pr: 1, module: 'a' }), tev(1, 'job.session', { pr: 1, session: 'S1' }),
    tev(1, 'job.opened', { pr: 2, module: 'b' }), tev(1, 'job.session', { pr: 2, session: 'S2' }),
    tev(2, 'job.merged', { pr: 1 }),
    tev(3, 'job.closed', { pr: 1 }),   // contradictory: the merge stands, and so does its archive's key
    tev(2, 'job.closed', { pr: 2 }),   // a close owes an archive too — labelled a close, never "merged"
  ]);
  assert.deepEqual([s.archive_owed['1'].on, s.archive_owed['1'].held, s.archive_owed['1'].session], ['merge', false, 'S1']);
  assert.deepEqual([s.archive_owed['2'].on, s.archive_owed['2'].held], ['close', false]);
  // the session's archive settles it
  const t = fold([...[
    ABC(), live(0, 'S1'), tev(1, 'job.opened', { pr: 1, module: 'a' }), tev(1, 'job.session', { pr: 1, session: 'S1' }), tev(2, 'job.merged', { pr: 1 }),
  ], tev(3, 'session.archived', { session: 'S1' })]);
  assert.deepEqual(t.archive_owed, {});
  // no session named (imported history): nothing owed — not a lapse (the owner's 4 Dec decision); a job.session linked after
  // the merge keys the archive the merge owes; a session the store has not seen is owed but HELD until it learns of it
  seq = 650;
  const u0 = [ABC(), tev(1, 'job.opened', { pr: 3, module: 'c' }), tev(2, 'job.merged', { pr: 3 })];
  assert.deepEqual(fold(u0).archive_owed, {});
  const u1 = [...u0, tev(3, 'job.session', { pr: 3, session: 'S3' })];
  assert.deepEqual([fold(u1).archive_owed['3'].on, fold(u1).archive_owed['3'].held], ['merge', true]);
  const u = fold([...u1, live(4, 'S3')]);
  assert.deepEqual([u.archive_owed['3'].session, u.archive_owed['3'].held], ['S3', false]);
});

test('free-slot — the slot follows the slot-holding states: taken on open, freed on block and merge, retaken on unblock', () => {
  seq = 700;
  const run = [ABC(), tev(1, 'job.opened', { pr: 1, module: 'b' })];
  assert.deepEqual(Object.keys(fold(run).slot_holders), ['b']);
  assert.deepEqual(fold([...run, tev(2, 'job.blocked', { pr: 1, by: ['a'] })]).slot_holders, {});
  assert.deepEqual(Object.keys(fold([...run, tev(2, 'job.blocked', { pr: 1, by: ['a'] }), tev(3, 'job.unblocked', { pr: 1 })]).slot_holders), ['b']);
  const merged = fold([...run, tev(2, 'job.tests', { pr: 1, passed: true }), tev(3, 'job.merged', { pr: 1 })]);
  assert.deepEqual(merged.slot_holders, {});
  assert.deepEqual(buildPlan(merged).slots, { in_use: 0, finished: 0, holders: [], freed: [] });
});

test('derived-unblock is preserved — a provider merge ends a dependent\'s block (endBlocks) and it retakes its slot', () => {
  seq = 750;
  const s = fold([
    ABC(),
    tev(1, 'job.opened', { pr: 1, module: 'a' }), tev(1, 'job.opened', { pr: 2, module: 'b' }),
    tev(2, 'job.blocked', { pr: 2, by: ['a'] }),
    tev(3, 'job.tests', { pr: 1, passed: true }), tev(4, 'job.merged', { pr: 1 }),
  ]);
  assert.equal(s.jobs['2'].blocked, null);
  assert.equal(s.modules.b.build_state, 'in-progress');
  assert.deepEqual(Object.keys(s.slot_holders), ['b']);
});

test('done fed to job.closed — a nothing-to-change close settles where the store proves DONE (the earlier merge\'s pass stands)', () => {
  seq = 800;
  const run = [
    ABC(),
    tev(1, 'job.opened', { pr: 1, module: 'c' }), tev(2, 'job.tests', { pr: 1, passed: true }), tev(3, 'job.merged', { pr: 1 }),
    roundRec(4, 1),                                                           // c settles (merged on a standing pass)
    tev(5, 'notice.arrived', { module: 'c', provider: 'b', pr: 50 }),          // re-enters: needs-work
    tev(6, 'job.opened', { pr: 2, module: 'c' }), tev(6, 'job.kind', { pr: 2, kind: 'told' }),
  ];
  assert.equal(fold(run).modules.c.build_state, 'in-progress');
  assert.equal(fold([...run, tev(7, 'job.closed', { pr: 2, nothing_to_change: true })]).modules.c.build_state, 'settled');
  assert.equal(fold([...run, tev(7, 'job.closed', { pr: 2 })]).modules.c.build_state, 'needs-work'); // a plain close: work stands
});

test('reducer version bumped to 19 for the refold (the object passes each event\'s key into the fold)', () => { assert.equal(REDUCER_VERSION, 19); });

test('PR 6 — a block\'s end lands at ready-to-merge where the job\'s recorded pass stands (pass_stands), else in-progress', () => {
  let r = S('blocked-provider', 'job.unblocked', {}, { pass_stands: true });
  assert.deepEqual([r.build_state, r.changed, r.effects], ['ready-to-merge', true, []]);
  // a notice the pass has not answered keeps it in-progress
  r = S('blocked-provider', 'job.unblocked', {}, { pass_stands: true }, F({ notice_open: true }));
  assert.equal(r.build_state, 'in-progress');
  r = S('blocked-provider', 'job.merged', {}, { of_this_module: false, unblocks: true, pass_stands: true });
  assert.deepEqual([r.build_state, types(r)], ['ready-to-merge', ['derived-unblock']]);
  r = S('blocked-provider', 'job.merged', {}, { of_this_module: false, unblocks: true, pass_stands: false });
  assert.deepEqual([r.build_state, types(r)], ['in-progress', ['derived-unblock']]);
  // folded: a pass, a block, the provider's merge — the dependent is ready-to-merge and holds its slot again
  seq = 950;
  const s = fold([
    ABC(),
    tev(1, 'job.opened', { pr: 1, module: 'a' }), tev(1, 'job.opened', { pr: 2, module: 'b' }),
    tev(2, 'job.tests', { pr: 2, passed: true }), tev(3, 'job.blocked', { pr: 2, by: ['a'] }),
    tev(4, 'job.tests', { pr: 1, passed: true }), tev(5, 'job.merged', { pr: 1 }),
  ]);
  assert.deepEqual([s.modules.b.build_state, Object.keys(s.slot_holders)], ['ready-to-merge', ['b']]);
});

test('PR 6 (v12) — a tranche drop reverts only a merged conversion; an in-flight conversion job stays in-progress', () => {
  seq = 960;
  const s = fold([
    ev('module.declared', { modules: [{ name: 'a', order: 1, uses: [], converted: true }, { name: 'b', order: 2, uses: [], converted: false }] }),
    ev('job.opened', { pr: 1, module: 'b' }), ev('tranche.dropped', { tranche: 't' }),
  ]);
  assert.deepEqual([s.modules.a.build_state, s.modules.b.build_state, s.jobs['1'].kind], ['needs-conversion', 'in-progress', 'conversion']);
  assert.equal(flagsFor(s, 'open-job-on-dropped-module').length, 0);
});

test('softened, end-to-end — a provider notice reaching a blocked dependent raises no impossible flag', () => {
  seq = 900;
  const s = fold([
    ev('module.declared', { modules: [{ name: 'p', order: 1, uses: [], converted: true }, { name: 'd', order: 2, uses: ['p'], converted: true }] }),
    ev('job.opened', { pr: 1, module: 'd' }), ev('job.blocked', { pr: 1, by: ['q'] }),
    ev('notice.arrived', { module: 'd', provider: 'p', pr: 9 }),
    ev('job.tests', { pr: 1, passed: true }),
  ]);
  assert.equal(s.modules.d.build_state, 'blocked-provider');
  assert.equal(flagsFor(s, 'impossible').length, 0);
});
