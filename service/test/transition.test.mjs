// The per-module build-state machine (transition.mjs): a cell-by-cell walk of the full (state x event) transition table of
// process/research/build-plan-state-machine-05dec.md (sections 1-9), plus the impossible-pair default, the condition-absent
// HOLDs (the totality principle), and the reducer's metadata/ordering rules (folded through reducer.mjs). PR 3 of the
// build-plan redesign.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { step, BUILD_STATES, initialFields, TRANSITION_KINDS } from '../src/transition.mjs';
import { fold, REDUCER_VERSION } from '../src/reducer.mjs';
import { buildStates } from '../src/views.mjs';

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

  // provider → blocked-provider (own_fail_count untouched); held-flaw cause → held-flaw
  r = S('in-progress', 'job.tests', { passed: false }, { cause: 'provider' }, F({ own_fail_count: 1 }));
  assert.deepEqual([r.build_state, r.fields.own_fail_count, types(r)], ['blocked-provider', 1, ['free-slot']]);
  r = S('in-progress', 'job.tests', { passed: false }, { cause: 'held-flaw' });
  assert.deepEqual([r.build_state, types(r)], ['held-flaw', ['design-question->ARCH', 'free-slot']]);

  // cause absent/unknown → no increment, HOLD(cause-unknown) + flag(missing-cause)
  for (const cause of [undefined, 'unknown']) {
    r = S('in-progress', 'job.tests', { passed: false, ...(cause ? { cause } : {}) }, cause ? { cause } : {}, F({ own_fail_count: 1 }));
    assert.deepEqual([r.build_state, r.changed, r.fields.own_fail_count, r.holds, r.flags], ['in-progress', false, 1, ['cause-unknown'], ['missing-cause']], `cause=${cause}`);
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
  assert.deepEqual([r.build_state, types(r)], ['blocked-provider', ['free-slot']]);
  // a repeat PASS in ready-to-merge is not a table cell: impossible (no change)
  r = S('ready-to-merge', 'job.tests', { passed: true });
  assert.deepEqual([r.build_state, r.changed, r.flags], ['ready-to-merge', false, ['impossible']]);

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
  // round boundary: reentry_pending ⇒ needs-work (cleared); else ⇒ settled
  let r = S('merged-frozen', 'round.advanced', {}, {}, F({ reentry_pending: true }));
  assert.deepEqual([r.build_state, r.fields.reentry_pending], ['needs-work', false]);
  r = S('merged-frozen', 'round.advanced');
  assert.equal(r.build_state, 'settled');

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
test('totality — an unlisted (state, event) is flag(impossible) + no change', () => {
  const impossible = [
    ['in-progress', 'providerref.changed'], ['in-progress', 'iface.changed-by-job'], ['in-progress', 'test.moved'],
    ['blocked-provider', 'notice.arrived'], ['blocked-provider', 'requirement.changed'], ['blocked-provider', 'job.opened'],
    ['held-flaw', 'job.merged'], ['held-flaw', 'job.tests'], ['held-flaw', 'job.blocked'],
    ['ready-to-merge', 'requirement.changed'], ['ready-to-merge', 'tranche.dropped'],
    ['needs-conversion', 'providerref.changed'], ['settled', 'job.tests'], ['settled', 'job.merged'],
    ['merged-frozen', 'job.tests'], ['merged-frozen', 'job.merged'],
  ];
  for (const [bs, k] of impossible) {
    const r = S(bs, k, { pr: 1 });
    assert.deepEqual([r.build_state, r.changed, r.flags, r.effects], [bs, false, ['impossible'], []], `${bs} + ${k}`);
  }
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
  assert.equal(merged.jobs['1'].state, 'merged'); // merge stands; the later close flags
  assert.equal(flagsFor(merged, 'contradictory-terminal').length, 1);
  const closed = fold([decl('m', false), ev('job.opened', { pr: 1, module: 'm' }), ev('job.closed', { pr: 1 }), ev('job.merged', { pr: 1 })]);
  assert.equal(closed.jobs['1'].state, 'closed'); // close stands; the later merge flags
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

test('reducer version bumped to 9 for the refold', () => { assert.equal(REDUCER_VERSION, 9); });
