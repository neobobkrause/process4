// The views as pure functions over a folded log: no service needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fold, validate } from '../src/reducer.mjs';
import { mergeQueue, anomalies, next, owed, brief, ledger, statuses, dashboard, planView, planProgress, rolesFromRecord, withStop, buildPlan, depends, happened } from '../src/views.mjs';

let seq = 0;
const ev = (at, kind, body, actor = null) => ({ seq: ++seq, at: `2026-11-26T${at}:00.000Z`, kind, body, actor });
const mods = (n, conv = 0) => ev('20:00', 'module.declared', { modules: Array.from({ length: n }, (_, i) => ({ name: `m${i + 1}`, order: i + 1, converted: i < conv, uses: i ? [`m${i}`] : [] })) });

test('merge queue: a ready job waits on a provider job, and rule Y frees it when the provider opened after its tests', () => {
  const s = fold([
    mods(5, 5),
    ev('21:00', 'job.opened', { pr: 10, module: 'm5', kind: 'ordinary', session: 'S5' }),
    ev('21:10', 'job.tests', { pr: 10, passed: true }),
    ev('21:05', 'job.opened', { pr: 11, module: 'm2', kind: 'ordinary' }),
    ev('21:20', 'job.opened', { pr: 12, module: 'm3', kind: 'conversion' }),
  ]);
  const off = mergeQueue(s, { now: '2026-11-26T21:30:00.000Z' });
  assert.equal(off.ready[0].verdict, 'waits');
  assert.deepEqual(off.ready[0].holders.map((h) => h.module).sort(), ['m2', 'm3']);
  assert.equal(off.ready[0].waited_min, 20);
  const on = mergeQueue(s, { now: '2026-11-26T21:30:00.000Z', y: true });
  assert.deepEqual(on.ready[0].holders.map((h) => [h.module, h.under_y]).sort(), [['m2', 'holds'], ['m3', 'free']]);
  assert.equal(on.ready[0].verdict, 'waits');
});

test('merge queue: a provider job held as a design question (held-flaw) holds no one, as a blocked job holds no one', () => {
  // civicsmith, 10 Dec: control-plane (ready) waited six hours on screens-inquiry, whose job was held-flaw after its third
  // failed run. No job runs on a held-flaw module until ARCH restarts or ends the work, so it must not hold its users.
  const s = fold([
    mods(3, 3),
    ev('21:00', 'job.opened', { pr: 20, module: 'm2', kind: 'ordinary' }),
    ev('21:01', 'job.tests', { pr: 20, passed: false, cause: 'held-flaw' }),
    ev('21:05', 'job.opened', { pr: 21, module: 'm3', kind: 'ordinary' }),
    ev('21:10', 'job.tests', { pr: 21, passed: true }),
  ]);
  assert.equal(s.modules.m2.build_state, 'held-flaw');
  const q = mergeQueue(s, { now: '2026-11-26T21:30:00.000Z' });
  const r = q.ready.find((x) => x.pr === 21);
  assert.equal(r.verdict, 'merges');
  assert.deepEqual(r.holders, []);
  assert.match(q.not_ready.find((x) => x.pr === 20).why, /^held-flaw/);
});

test('merge queue: a ready job whose module was never declared is "unknown" (uses unrecorded), never "merges"', () => {
  // No module.declared for mX: the store cannot know its uses, so a provider might hold it unseen. The view says "unknown"
  // (uses_known false) rather than "merges", and the merge gate then holds (fail-safe) instead of forcing a merge.
  const s = fold([
    ev('21:00', 'job.opened', { pr: 7, module: 'mX', kind: 'ordinary' }),
    ev('21:10', 'job.tests', { pr: 7, passed: true }),
  ]);
  const q = mergeQueue(s, { now: '2026-11-26T21:30:00.000Z' });
  assert.equal(q.ready[0].verdict, 'unknown');
  assert.equal(q.ready[0].uses_known, false);
  // A declared module with nothing open to hold it does merge, and is marked uses_known.
  const s2 = fold([mods(3, 3), ev('21:00', 'job.opened', { pr: 8, module: 'm3' }), ev('21:10', 'job.tests', { pr: 8, passed: true })]);
  const r = mergeQueue(s2, { now: '2026-11-26T21:30:00.000Z' }).ready[0];
  assert.equal(r.verdict, 'merges');
  assert.equal(r.uses_known, true);
});

test('job.tests carries an optional cause: a supplied cause folds and stores, none defaults to unknown, invalid rejected', () => {
  const s = fold([
    mods(3, 3),
    ev('21:00', 'job.opened', { pr: 1, module: 'm3' }),
    ev('21:10', 'job.tests', { pr: 1, passed: false, cause: 'provider' }),
    ev('21:20', 'job.tests', { pr: 1, passed: true }),
  ]);
  const tests = s.jobs['1'].tests;
  assert.equal(tests[0].cause, 'provider'); // a supplied cause is stored on the entry
  assert.equal(tests[1].cause, 'unknown'); // none supplied defaults to unknown (today's cause-blind behaviour, made explicit)
  // validate accepts the four causes and an absent cause; it rejects anything else
  for (const c of ['own-instability', 'provider', 'held-flaw', 'unknown']) assert.doesNotThrow(() => validate('job.tests', { pr: 1, passed: true, cause: c }));
  assert.doesNotThrow(() => validate('job.tests', { pr: 1, passed: true }));
  assert.throws(() => validate('job.tests', { pr: 1, passed: true, cause: 'nope' }), /own-instability\|provider\|held-flaw\|unknown/);
});

test('merge queue: a notice after the tests makes the job not ready; an upper-bound opening gives "unknown" under Y', () => {
  const s = fold([
    mods(3, 3),
    ev('21:00', 'job.opened', { pr: 1, module: 'm3' }),
    ev('21:10', 'job.tests', { pr: 1, passed: true }),
    ev('21:20', 'job.opened', { pr: 2, module: 'm1', bound: 'no-later-than' }),
  ]);
  assert.equal(mergeQueue(s, { now: '2026-11-26T21:30:00.000Z', y: true }).ready[0].verdict, 'unknown');
  const s2 = fold([...[mods(3, 3), ev('21:00', 'job.opened', { pr: 1, module: 'm3' }), ev('21:10', 'job.tests', { pr: 1, passed: true })], ev('21:12', 'notice.arrived', { module: 'm3', from: 'm1' })]);
  const q = mergeQueue(s2, { now: '2026-11-26T21:30:00.000Z' });
  assert.equal(q.ready.length, 0);
  assert.match(q.not_ready[0].why, /notice/);
});

test('anomalies: merged not archived, open with no session, over slots, outside the charter, scope against charter', () => {
  const s = fold([
    mods(4, 0),
    ev('20:01', 'charter.set', { words: 'Instruction: convert every module in order, conversions only', kind: 'conversions-only' }),
    ev('20:02', 'slots.set', { number: 1 }),
    ev('20:04', 'session.created', { session: 'A', title: 'proddy m1 #1' }),
    ev('20:05', 'job.opened', { pr: 1, module: 'm1', kind: 'conversion', session: 'A' }),
    ev('20:06', 'job.merged', { pr: 1 }),
    ev('20:07', 'job.opened', { pr: 2, module: 'm2', kind: 'conversion' }),
    ev('20:08', 'job.opened', { pr: 3, module: 'm3', kind: 'ordinary', session: 'C' }),
    ev('20:09', 'scope.widen', { by: 'ARCH', what: 'm4' }),
  ]);
  const a = anomalies(s, { now: '2026-11-26T21:00:00.000Z' });
  assert.deepEqual(a.merged_not_archived.map((x) => x.pr), [1]);
  assert.deepEqual(a.open_no_session.map((x) => x.pr), [2]);
  assert.deepEqual(a.over_slots, { in_use: 2, number: 1 });
  assert.deepEqual(a.outside_charter.map((x) => x.pr), [3]);
  assert.equal(a.scope_vs_charter.length, 1);
  const s2 = fold([...[mods(1, 0), ev('20:05', 'job.opened', { pr: 1, module: 'm1', kind: 'conversion', session: 'A' }), ev('20:06', 'job.merged', { pr: 1 })], ev('20:07', 'session.archived', { session: 'A' })]);
  assert.equal(anomalies(s2, { now: '2026-11-26T21:00:00.000Z' }).merged_not_archived.length, 0);
});

// The owner's "Decision: as recommended" (4 Dec 2026; process/research/panel-staleness-04dec.md): merged-not-archived counts
// only a job whose session the store has recorded and not archived. A job with no session (the ~590 imported from GitHub) or
// one naming a session the store never recorded is history, not a lapse, and is not counted; nor is one ended inside grace.
test('anomalies: merged-not-archived counts only jobs whose session is recorded and not archived', () => {
  const s = fold([
    mods(6, 0),
    ev('20:00', 'session.created', { session: 'LIVE', title: 'proddy m1 #1' }),
    ev('20:00', 'session.created', { session: 'DONE', title: 'proddy m2 #1' }),
    // a recorded, unarchived session whose job merged: the one real lapse
    ev('20:01', 'job.opened', { pr: 1, module: 'm1', kind: 'conversion', session: 'LIVE' }),
    ev('20:02', 'job.merged', { pr: 1 }),
    // a recorded session, archived: no lapse
    ev('20:01', 'job.opened', { pr: 2, module: 'm2', kind: 'conversion', session: 'DONE' }),
    ev('20:02', 'job.merged', { pr: 2 }),
    ev('20:03', 'session.archived', { session: 'DONE' }),
    // imported history: no session at all, merged and closed
    ev('20:01', 'job.opened', { pr: 3, module: 'm3', kind: 'conversion' }),
    ev('20:02', 'job.merged', { pr: 3 }),
    ev('20:01', 'job.opened', { pr: 4, module: 'm4', kind: 'ordinary' }),
    ev('20:02', 'job.closed', { pr: 4 }),
    // a session id the store never recorded (no session fact): history it cannot archive
    ev('20:01', 'job.opened', { pr: 5, module: 'm5', kind: 'conversion', session: 'GHOST' }),
    ev('20:02', 'job.merged', { pr: 5 }),
  ]);
  const a = anomalies(s, { now: '2026-11-26T21:00:00.000Z' });
  assert.deepEqual(a.merged_not_archived.map((x) => x.pr), [1]);
  assert.equal(a.merged_not_archived[0].session, 'LIVE');
  // inside the grace minutes it is not yet flagged
  assert.equal(anomalies(s, { now: '2026-11-26T20:05:00.000Z' }).merged_not_archived.length, 0);
  // the dashboard's count (the panel's tile) is the same list's length
  assert.equal(dashboard(s, { now: '2026-11-26T21:00:00.000Z' }).anomaly_counts.merged_not_archived, 1);
});

test('R7.1: a tranche.dropped reverts converted-state for conversions at or before the drop, keeping those merged since', () => {
  // Mirrors the GitHub path (round.mjs hasConverted, drop/converted fix #44): after a drop, a module is converted only where
  // its conversion merged since the drop. m1 converted before the drop reverts; m2 converted after the drop stands; m3 never
  // converted stays not-converted. Without this the live store carried a dropped conversion as converted until reconcile/import.
  const s = fold([
    mods(3, 0),
    ev('20:05', 'job.opened', { pr: 1, module: 'm1', kind: 'conversion', session: 'A' }),
    ev('20:06', 'job.merged', { pr: 1 }),
    ev('20:10', 'tranche.dropped', { tranche: 't3' }),
    ev('20:15', 'job.opened', { pr: 2, module: 'm2', kind: 'conversion', session: 'B' }),
    ev('20:16', 'job.merged', { pr: 2 }),
  ]);
  assert.equal(s.modules.m1.converted, false, 'the pre-drop conversion reverts');
  assert.equal(s.modules.m1.converted_at, undefined, 'its stale converted time is cleared');
  assert.equal(s.modules.m2.converted, true, 'a conversion merged after the drop stands');
  assert.equal(s.modules.m3.converted, false, 'a module never converted stays not-converted');
  // A freshly dropped tranche with nothing converted since leaves every module not-converted.
  const fresh = fold([mods(2, 0), ev('20:05', 'job.opened', { pr: 1, module: 'm1', kind: 'conversion' }), ev('20:06', 'job.merged', { pr: 1 }), ev('20:10', 'tranche.dropped', { tranche: 't4' })]);
  assert.equal(fresh.modules.m1.converted, false);
  // validate: a tranche.dropped needs a tranche name.
  assert.doesNotThrow(() => validate('tranche.dropped', { tranche: 't3' }));
  assert.throws(() => validate('tranche.dropped', {}), /tranche.dropped: \{tranche\}/);
});

test('next: surfaces the earliest conversion the charter allows; a converted module\'s work is the tool\'s to pick', () => {
  // The store can see conversions (converted-ness + order); a converted module's work (unmet requirements, flaws, notices) needs
  // the repo, so next() names no converted-module work — the tool's next-job (chooseNext/workOf) picks it. mods(4,2): m1,m2 conv.
  const base = [mods(4, 2)];
  const conv = next(fold([...base, ev('20:03', 'charter.set', { words: 'conversions only', kind: 'conversions-only' })]));
  assert.deepEqual(conv.next, { module: 'm3', kind: 'conversion' }); // m3 is the earliest unconverted
  assert.deepEqual([conv.charter.kind, conv.charter.notices], ['conversions-only', 'hold']); // the charter (with notices) is surfaced
  // every module converted: no conversion is waiting -> next null, and next() says the tool chooses the converted-module work
  const ordinary = ev('20:02', 'charter.set', { words: 'every kind', kind: 'ordinary' });
  const allConverted = next(fold([mods(3, 3), ordinary]));
  assert.equal(allConverted.next, null);
  assert.match(allConverted.why, /no conversion is waiting; next-job \(the tool\) chooses/);
  // first-n stops once its modules are all converted
  const firstN = next(fold([...base, ev('20:03', 'charter.set', { words: 'the first 2, then stop', kind: 'first-n', n: 2 })]));
  assert.equal(firstN.next, null);
  assert.match(firstN.why, /charter is done/);
  // the owner's stop halts it
  const stopped = next(fold([...base, ev('20:04', 'stop.set', { words: 'stop' })]));
  assert.match(stopped.why, /stop stands/);
  // an unordered module (ordinary charter) -> cannot say
  const unordered = next(fold([...base, ordinary, ev('20:05', 'module.declared', { modules: [{ name: 'x', order: null }] })]));
  assert.match(unordered.why, /order is not recorded/);
  // no charter at all: the store knows it has none, so the default purpose stands (ordinary) and the earliest conversion is
  // named — known none is not unknown (X1 of the 9 Dec review; design part 2 §3)
  const unset = next(fold(base));
  assert.deepEqual([unset.next, unset.gating, unset.charter.fed, unset.charter.kind], [{ module: 'm3', kind: 'conversion' }, undefined, false, 'ordinary']);
});

test('owed: ARCH owes the archive, notify and a merge that no longer waits; a job owes a test run after a notice', () => {
  const s = fold([
    mods(3, 3),
    ev('20:00', 'session.created', { session: 'ARCH1', role: 'arch' }),
    ev('20:01', 'job.opened', { pr: 1, module: 'm1', session: 'J1', started_by: 'ARCH1' }),
    ev('20:02', 'job.merged', { pr: 1, by: 'ARCH1' }),
    ev('20:03', 'job.opened', { pr: 2, module: 'm2', session: 'J2', started_by: 'ARCH1' }),
    ev('20:04', 'job.tests', { pr: 2, passed: true }),
    ev('20:05', 'job.opened', { pr: 3, module: 'm3', session: 'J3', started_by: 'ARCH1' }),
    ev('20:06', 'job.tests', { pr: 3, passed: true }),
    ev('20:07', 'notice.arrived', { module: 'm3', from: 'm1' }),
  ]);
  const a = owed(s, { session: 'ARCH1', now: '2026-11-26T20:30:00.000Z' });
  assert.deepEqual(a.owed.map((x) => `${x.act} ${x.pr}`).sort(), ['archive 1', 'merge 2', 'notify 1']);
  assert.deepEqual(owed(s, { session: 'J3', now: '2026-11-26T20:30:00.000Z' }).owed.map((x) => x.act), ['test again']);
});

// v8: the shared keyed facts are canonical and the live-only metadata rides its own kinds (job.kind/job.starter/job.mergedby).
test('v8: the canonical shared facts plus the separate metadata events set kind/started_by/merged_by, in either order', () => {
  // The live shape: a canonical job.opened {pr, module}, then its kind and starter on their own keys; a canonical job.merged
  // {pr}, with the merging session on job.mergedby. The order of the metadata events relative to the shared fact must not matter.
  const s = fold([
    mods(2, 0),
    ev('20:00', 'job.opened', { pr: 1, module: 'm1' }),
    ev('20:00', 'job.kind', { pr: 1, kind: 'conversion' }),
    ev('20:00', 'job.starter', { pr: 1, started_by: 'ARCH1' }),
    // (each with a session not archived: a merged job owed its session's archive keeps its row)
    ev('20:00', 'job.session', { pr: 1, session: 'S1' }),
    ev('20:01', 'job.session', { pr: 2, session: 'S2' }),
    ev('20:00', 'session.created', { session: 'S1' }), ev('20:00', 'session.created', { session: 'S2' }),
    ev('20:05', 'job.merged', { pr: 1 }),
    ev('20:05', 'job.mergedby', { pr: 1, by: 'ARCH1' }),
    // the reverse order for a second job: metadata arrives before the shared fact it decorates
    ev('20:01', 'job.opened', { pr: 2, module: 'm2' }),
    ev('20:02', 'job.mergedby', { pr: 2, by: 'ARCH2' }),
    ev('20:02', 'job.merged', { pr: 2 }),
  ]);
  assert.equal(s.jobs['1'].kind, 'conversion');
  assert.equal(s.jobs['1'].started_by, 'ARCH1');
  assert.equal(s.jobs['1'].merged_by, 'ARCH1');
  // a conversion job that merged marks its module converted — the canonical job.opened + separate job.kind still drive it
  assert.equal(s.modules.m1.converted, true);
  // job 2: job.mergedby arrived first; job.merged must not overwrite the already-set merged_by with null/actor
  assert.equal(s.jobs['2'].merged_by, 'ARCH2');
});

test('v8 backward compat: an old-shape job.opened (kind/session/started_by) and job.merged (by) still fold correctly', () => {
  const s = fold([
    mods(2, 0),
    ev('20:00', 'job.opened', { pr: 1, module: 'm1', kind: 'conversion', session: 'J1', started_by: 'ARCH1' }),
    ev('20:05', 'job.merged', { pr: 1, by: 'ARCH1' }),
  ]);
  assert.equal(s.jobs['1'].kind, 'conversion');
  assert.equal(s.jobs['1'].session, 'J1');
  assert.equal(s.jobs['1'].started_by, 'ARCH1');
  assert.equal(s.jobs['1'].merged_by, 'ARCH1');
  assert.equal(s.modules.m1.converted, true);
});

test('v8 owed routing: an imported job (canonical opened, no starter) has started_by null and its archive routes to ARCH', () => {
  // Import/reconcile send only the canonical job.opened {pr, module} and job.merged {pr} — no job.starter/job.mergedby, since
  // GitHub carries no session info. So started_by and merged_by stay null, and ARCH (the fallback) owes the archive and notify.
  const s = fold([
    mods(2, 2),
    ev('20:00', 'session.created', { session: 'ARCH1', role: 'arch' }),
    ev('20:01', 'job.opened', { pr: 1, module: 'm1' }), // imported: no session, no starter
    ev('20:01', 'job.kind', { pr: 1, kind: 'ordinary' }),
    ev('20:02', 'job.merged', { pr: 1 }),
  ]);
  assert.equal(s.jobs['1'].started_by, null);
  assert.equal(s.jobs['1'].merged_by, null);
  const a = owed(s, { session: 'ARCH1', now: '2026-11-26T20:30:00.000Z' });
  // an imported job (merged_by null) routes its notify to ARCH (isArch && !merger): the merge transition owes the fan-out
  assert.ok(a.owed.some((x) => x.act === 'notify' && x.pr === 1), 'ARCH owes the notify of the imported job');
  // PR 6: the archive owed is the terminal transition's record (s.archive_owed): an imported job names no session, so it is
  // history the store cannot archive and owes none (the owner's 4 Dec decision) — no more "archive, session: not recorded"
  assert.ok(!a.owed.some((x) => x.act === 'archive'), 'an imported job with no session owes no archive');
  // a starter-less job whose session IS named routes its archive to ARCH
  const s2 = fold([...[mods(2, 2), ev('20:00', 'session.created', { session: 'ARCH1', role: 'arch' }), ev('20:00', 'session.created', { session: 'J', title: 'proddy m1 #1' })],
    ev('20:01', 'job.opened', { pr: 1, module: 'm1' }), ev('20:01', 'job.session', { pr: 1, session: 'J' }), ev('20:02', 'job.merged', { pr: 1 })]);
  assert.deepEqual(owed(s2, { session: 'ARCH1', now: '2026-11-26T20:30:00.000Z' }).owed.filter((x) => x.act === 'archive').map((x) => [x.pr, x.session, x.on]), [[1, 'J', 'merge']]);
});

test('module.declared merges: a partial uses refresh keeps order and converted; a full declare replaces', () => {
  // A full declaration (import/reconcile) carries order/uses/converted; a partial one (a push's live uses refresh) carries
  // only name+uses and must not reset the order or converted state already known.
  const s = fold([
    ev('20:00', 'module.declared', { modules: [{ name: 'a', order: 1, uses: [], converted: true }, { name: 'b', order: 2, uses: ['a'], converted: true }] }),
    ev('20:01', 'module.declared', { modules: [{ name: 'b', uses: ['a', 'x'] }] }),
  ]);
  // v9 adds the per-module machine's build_state + fields ALONGSIDE the order/uses/converted field-bag (dual-write). A declared,
  // converted module seeds fail-safe to `needs-work` (in the plan until PR 4 proves it settled); a partial uses refresh keeps it.
  assert.deepEqual(s.modules.b, { order: 2, uses: ['a', 'x'], converted: true, build_state: 'needs-work', own_fail_count: 0, reentry_pending: false, notice_open: false });
  assert.deepEqual(s.modules.a, { order: 1, uses: [], converted: true, build_state: 'needs-work', own_fail_count: 0, reentry_pending: false, notice_open: false });
  const s2 = fold([
    ev('20:00', 'module.declared', { modules: [{ name: 'b', order: 2, uses: ['a'], converted: true }] }),
    ev('20:02', 'module.declared', { modules: [{ name: 'b', order: 3, uses: [], converted: false }] }),
  ]);
  // the second declare explicitly un-converts b (converted:false), so the machine returns it to needs-conversion.
  assert.deepEqual(s2.modules.b, { order: 3, uses: [], converted: false, build_state: 'needs-conversion', own_fail_count: 0, reentry_pending: false, notice_open: false });
  // the partial refresh is what makes the merge gate see a provider the module gained: with m3 declared with no providers,
  // an open job on m1 does not hold m3 (it would merge — the empty-uses hazard); after a push refreshes m3's head uses to
  // include m1, the same open job holds it (fail-safe/correct).
  const decl = ev('20:00', 'module.declared', { modules: [{ name: 'm1', order: 1, uses: [], converted: true }, { name: 'm2', order: 2, uses: [], converted: true }, { name: 'm3', order: 3, uses: [], converted: true }] });
  const jobs = [ev('21:00', 'job.opened', { pr: 1, module: 'm3' }), ev('21:05', 'job.tests', { pr: 1, passed: true }), ev('21:07', 'job.opened', { pr: 2, module: 'm1' })];
  const now = '2026-11-26T21:30:00.000Z';
  const before = mergeQueue(fold([decl, ...jobs]), { now }).ready.find((x) => x.pr === 1);
  assert.equal(before.verdict, 'merges'); // m3 has no recorded providers, so nothing holds it
  const after = mergeQueue(fold([decl, ...jobs, ev('21:08', 'module.declared', { modules: [{ name: 'm3', uses: ['m1'] }] })]), { now }).ready.find((x) => x.pr === 1);
  assert.equal(after.verdict, 'waits');
  assert.ok(after.holders.some((h) => h.module === 'm1'));
});

test('ledger: per-job stage times, run counts, a current block, and medians; open jobs run up to now', () => {
  const s = fold([
    mods(3, 3),
    // a merged job: opened 21:00, first (failing) test 21:10, passing test 21:20 (ready), merged 21:35
    ev('21:00', 'job.opened', { pr: 1, module: 'm1', kind: 'ordinary', session: 'J1' }),
    ev('21:10', 'job.tests', { pr: 1, passed: false }),
    ev('21:20', 'job.tests', { pr: 1, passed: true }),
    ev('21:35', 'job.merged', { pr: 1 }),
    // an open job, currently blocked since 21:15
    ev('21:05', 'job.opened', { pr: 2, module: 'm2', kind: 'conversion', session: 'J2' }),
    ev('21:15', 'job.blocked', { pr: 2, by: 'm1', why: 'needs the interface' }),
  ]);
  const l = ledger(s, { now: '2026-11-26T21:45:00.000Z' });
  assert.deepEqual(l.jobs.map((j) => j.pr), [1, 2]); // sorted by opening time
  const a = l.jobs[0];
  assert.deepEqual([a.runs, a.passes, a.fails], [2, 1, 1]);
  assert.equal(a.to_first_test_min, 10);
  assert.equal(a.to_ready_min, 20); // ready at the passing run, 21:20
  assert.equal(a.ready_to_end_min, 15); // 21:20 -> 21:35
  assert.equal(a.total_min, 35); // 21:00 -> merged 21:35, not now
  assert.equal(a.end_state, 'merged');
  const b = l.jobs[1];
  assert.equal(b.to_ready_min, null); // never passed
  assert.equal(b.total_min, 40); // open: 21:05 -> now 21:45
  assert.deepEqual([b.blocked.by, b.blocked.for_min], ['m1', 30]);
  assert.deepEqual([l.totals.jobs, l.totals.open, l.totals.merged, l.totals.blocked], [2, 1, 1, 1]);
  assert.equal(l.totals.median_total_min, 35); // only the one done job
  // with no now, an open job's running total is left null rather than NaN
  assert.equal(ledger(s).jobs[1].total_min, null);
});

test('statuses: roles resolved by name to the live session with its generation; slots and session counts', () => {
  const s = fold([
    mods(3, 3),
    ev('20:00', 'slots.set', { number: 8 }),
    // role sessions, by title (no explicit role field, as a harness listing gives): an older ARCH archived, a newer live
    ev('20:01', 'session.created', { session: 'A1', title: 'proddy ARCH #1' }),
    ev('20:02', 'session.archived', { session: 'A1' }),
    ev('20:03', 'session.created', { session: 'A2', title: 'proddy ARCH #2' }),
    ev('20:04', 'session.created', { session: 'C1', title: 'proddy coordinator #1' }),
    ev('20:05', 'session.created', { session: 'P9', title: 'PROCESS #9' }),
    // a job session (linked by the mirror) and a walk session — not counted as roles
    ev('20:06', 'session.created', { session: 'J1', title: 'proddy m2 #4' }),
    ev('20:07', 'job.opened', { pr: 2, module: 'm2', session: 'J1' }),
    ev('20:08', 'session.created', { session: 'W1', title: 'proddy walk #1' }),
    // a second open job, blocked: holds no slot
    ev('20:09', 'job.opened', { pr: 3, module: 'm3', session: 'J3b' }),
    ev('20:10', 'job.blocked', { pr: 3, by: 'm2' }),
    ev('20:11', 'session.created', { session: 'J3b', title: 'proddy m3 #5' }),
  ]);
  const st = statuses(s, { now: '2026-11-26T21:00:00.000Z' });
  assert.equal(st.roles.arch.session, 'A2'); // the live ARCH, not the archived #1
  assert.equal(st.roles.arch.generation, 2);
  assert.equal(st.roles.coordinator.session, 'C1');
  assert.equal(st.roles.process.session, 'P9');
  assert.equal(st.roles.process.generation, 9);
  assert.equal(st.roles.arch.conflict, null);
  assert.deepEqual([st.slots.number, st.slots.in_use, st.slots.free], [8, 2, 6]); // m2 (open, not blocked) + 1 walk; m3 blocked
  assert.equal(st.counts.job_sessions, 2); // J1 and J3b are both live sessions linked to open jobs (blocked or not)
  assert.equal(st.counts.walk_sessions, 1);
  assert.equal(st.counts.role_sessions, 3); // ARCH, coordinator, PROCESS
  assert.equal(st.counts.blocked_jobs, 1);
  // a conflict: two live sessions both titled ARCH
  const s2 = fold([ev('20:03', 'session.created', { session: 'A2', title: 'proddy ARCH #2' }), ev('20:05', 'session.created', { session: 'A3', title: 'proddy ARCH #3' })]);
  assert.deepEqual(statuses(s2, {}).roles.arch.conflict.sort(), ['A2', 'A3']);
  assert.equal(statuses(s2, {}).roles.arch.generation, 3);
});

test('dashboard: composes running/halted, tranche/round, focus, slots, job counts, roles and latest words', () => {
  const s = fold([
    mods(3, 3),
    ev('20:00', 'slots.set', { number: 8 }),
    ev('20:01', 'charter.set', { words: 'conversions only', kind: 'conversions-only' }),
    ev('20:02', 'session.created', { session: 'A2', title: 'proddy ARCH #2' }),
    ev('20:03', 'job.opened', { pr: 1, module: 'm1', kind: 'conversion', session: 'J1' }),
    ev('20:04', 'job.tests', { pr: 1, passed: true }),
    ev('20:05', 'owner.words', { text: 'Decision: build it' }),
  ]);
  const d = dashboard(s, { now: '2026-11-26T21:00:00.000Z', round: { scope: { tranche: 't3' }, round: 2 } });
  assert.equal(d.running, true);
  assert.equal(d.stop, null);
  assert.deepEqual([d.tranche, d.round], ['t3', 2]);
  assert.deepEqual([d.focus.kind, d.focus.words], ['conversions-only', 'conversions only']);
  assert.equal(d.slots.number, 8);
  assert.equal(d.slots.in_use, 1);
  assert.equal(d.jobs.open, 1);
  assert.equal(d.roles.arch.session, 'A2');
  assert.equal(d.words_recorded, 1);
  assert.deepEqual([d.latest_words[0].marked, d.latest_words[0].text], [true, 'Decision: build it']);
  // a stop makes it halted; the round record may be absent (tranche/round null)
  const s2 = fold([ev('20:06', 'stop.set', { words: 'hold on' })]);
  const d2 = dashboard(s2, { now: '2026-11-26T21:00:00.000Z' });
  assert.equal(d2.running, false);
  assert.equal(d2.stop.words, 'hold on');
  assert.deepEqual([d2.tranche, d2.round], [null, null]);
});

test('plan_progress: a conversion purpose reports converted-of-total with the remainder broken down', () => {
  // The readout the owner asked for (his 3 Dec "Decision: 1, A"): how many of the plan's modules are converted, and the rest
  // split into in-progress, blocked and not-started. mods(5,2): m1,m2 converted. m3 has an open conversion job (in progress);
  // m4's open job is blocked; m5 has no job (to start).
  const s = fold([
    mods(5, 2),
    ev('20:01', 'charter.set', { words: 'conversions only', kind: 'conversions-only' }),
    ev('20:02', 'job.opened', { pr: 1, module: 'm3', kind: 'conversion', session: 'J1' }),
    ev('20:03', 'job.opened', { pr: 2, module: 'm4', kind: 'conversion', session: 'J2' }),
    ev('20:04', 'job.blocked', { pr: 2, by: 'm2', why: 'needs m2 widened' }),
  ]);
  const pp = planProgress(s);
  assert.deepEqual([pp.total, pp.converted, pp.in_progress, pp.blocked, pp.not_started], [5, 2, 1, 1, 1]);
  assert.equal(pp.kind, 'conversions-only');
  // it rides on the dashboard object
  const d = dashboard(s, { now: '2026-11-26T21:00:00.000Z' });
  assert.deepEqual([d.plan_progress.converted, d.plan_progress.total], [2, 5]);
  // first-n scopes the count to the first n modules
  const sN = fold([mods(5, 2), ev('20:01', 'charter.set', { words: 'first 3', kind: 'first-n', n: 3 })]);
  assert.equal(planProgress(sN).total, 3);
  // an ordinary charter is not measured as conversion progress (its completion is not module-conversion), and no charter is null
  assert.equal(planProgress(fold([mods(5, 2), ev('20:01', 'charter.set', { words: 'ordinary', kind: 'ordinary' })])), null);
  assert.equal(planProgress(fold([mods(5, 2)])), null);
});

test('dashboard: the owner stop and slot number come from the shared-state records (no stop.set/slots.set event source)', () => {
  // The real world (and what `state import` populates): the stop is a `stop` record and the slot number a `standing-notes`
  // record; neither emits an event, so the event-folded state has no stop and no slots. The worker passes the records in.
  const s = fold([
    mods(3, 3),
    ev('20:03', 'job.opened', { pr: 1, module: 'm1', kind: 'conversion', session: 'J1' }), // one open job -> in_use 1
  ]);
  // no record passed: the event-derived fallback — running, slot number unknown (the old, blind behaviour)
  const blind = dashboard(s, { now: '2026-11-26T21:00:00.000Z' });
  assert.equal(blind.running, true);
  assert.equal(blind.slots.number, null);
  // the records passed in (as the worker reads them from the records table) drive running/stop and the slot number
  const stop = { stopped: true, since: '2026-12-02T15:26Z', words: 'Instruction: stop all work' };
  const notes = { notes: [
    { kind: 'held-merge', pull_request: 7, written: '2026-12-02T10:00Z' },
    { kind: 'slot-number', number: 6, written: '2026-11-20T10:30Z' },
    { kind: 'slot-number', number: 8, written: '2026-12-01T09:00Z' }, // the latest slot-number note wins
  ] };
  const d = dashboard(s, { now: '2026-11-26T21:00:00.000Z', stop, notes });
  assert.equal(d.running, false);
  assert.deepEqual([d.stop.words, d.stop.at], ['Instruction: stop all work', '2026-12-02T15:26Z']);
  assert.deepEqual([d.slots.number, d.slots.in_use, d.slots.free], [8, 1, 7]);
  // a cleared stop record -> running again, stop null
  const d2 = dashboard(s, { now: '2026-11-26T21:00:00.000Z', stop: { stopped: false }, notes });
  assert.equal(d2.running, true);
  assert.equal(d2.stop, null);
});

test('dashboard R4.1: the stop record halts the derived views — no next module, a ready job not flagged as stuck', () => {
  // The stop lives only in the `stop` RECORD (no stop.set event), so the event-folded state reads "running". The dashboard
  // must thread the record stop into the derived views, or it shows work proceeding under a halt: a `next` module to pick up
  // and a ready job flagged as stuck. R4.1.
  const s = fold([
    mods(3, 0),                                                  // three modules, none converted
    ev('20:02', 'charter.set', { words: 'conversions only', kind: 'conversions-only' }), // the gating is fed (PR 5)
    ev('20:03', 'slots.set', { number: 8 }),
    ev('20:04', 'job.opened', { pr: 1, module: 'm1', kind: 'conversion', session: 'J1' }),
    ev('20:05', 'job.tests', { pr: 1, passed: true }),           // m1 ready; nothing holds it (m1 uses nothing)
  ]);
  const run = dashboard(s, { now: '2026-11-26T22:00:00.000Z' });
  assert.equal(run.running, true);
  assert.equal(run.jobs.ready, 1);
  assert.ok(run.jobs.next && run.jobs.next.module);              // a next module is named while running
  assert.equal(run.anomaly_counts.ready_waiting, 1);            // the un-held ready job reads as stuck while running
  // the owner's stop record stands: next is null-with-stop and the ready job is no longer an anomaly (the stop holds it)
  const stop = { stopped: true, since: '2026-12-02T15:26Z', words: 'Instruction: stop all work' };
  const d = dashboard(s, { now: '2026-11-26T22:00:00.000Z', stop });
  assert.equal(d.running, false);
  assert.equal(d.jobs.next, null);
  assert.match(d.jobs.next_why, /stop stands/);
  assert.equal(d.anomaly_counts.ready_waiting, 0);
});

test('dashboard R4.4: "this round" counts are scoped to the round boundary when the round record marks it, else to date', () => {
  // The store attributes a job to a round only where the round record marks the round's start (round.since). Two jobs end
  // before a round starts, one after, one stays open.
  const s = fold([
    mods(4, 0),
    ev('20:00', 'job.opened', { pr: 1, module: 'm1', kind: 'conversion' }),
    ev('20:05', 'job.merged', { pr: 1 }),
    ev('20:06', 'job.opened', { pr: 2, module: 'm2', kind: 'ordinary' }),
    ev('20:07', 'job.closed', { pr: 2 }),
    ev('21:00', 'job.opened', { pr: 3, module: 'm3', kind: 'conversion' }),
    ev('21:05', 'job.merged', { pr: 3 }),
    ev('21:06', 'job.opened', { pr: 4, module: 'm4', kind: 'ordinary', session: 'J4' }),
  ]);
  // the same with the round the store holds begun at 20:30 (a merged or closed job's row goes once nothing is owed on it:
  // the round's own counts count it, reducer.mjs endJobRow)
  const r = fold([
    mods(4, 0),
    ev('20:00', 'job.opened', { pr: 1, module: 'm1', kind: 'conversion' }),
    ev('20:05', 'job.merged', { pr: 1 }),
    ev('20:06', 'job.opened', { pr: 2, module: 'm2', kind: 'ordinary' }),
    ev('20:07', 'job.closed', { pr: 2 }),
    ev('20:30', 'record.put', { key: 'round', data: { data: { round: 2, since: '2026-11-26T20:30:00.000Z' }, words: '' } }),
    ev('21:00', 'job.opened', { pr: 3, module: 'm3', kind: 'conversion' }),
    ev('21:05', 'job.merged', { pr: 3 }),
    ev('21:06', 'job.opened', { pr: 4, module: 'm4', kind: 'ordinary', session: 'J4' }),
  ]);
  // no round boundary: counts are to date (window 'overall') — every merged/closed job counts
  const overall = dashboard(s, { now: '2026-11-26T22:00:00.000Z', round: { round: 2 } });
  assert.equal(overall.jobs.window, 'overall');
  assert.equal(overall.jobs.since, null);
  assert.deepEqual([overall.jobs.merged, overall.jobs.closed], [2, 1]);
  // a round that started at 20:30: only jobs that ended at/after it count (pr3 merged; nothing closed); open is live either way
  const scoped = dashboard(r, { now: '2026-11-26T22:00:00.000Z', round: { round: 2, since: '2026-11-26T20:30:00.000Z' } });
  assert.equal(scoped.jobs.window, 'round');
  assert.equal(scoped.jobs.since, '2026-11-26T20:30:00.000Z');
  assert.deepEqual([scoped.jobs.merged, scoped.jobs.closed, scoped.jobs.open], [1, 0, 1]);
  // the boundary may also sit in round.scope.since
  const viaScope = dashboard(r, { now: '2026-11-26T22:00:00.000Z', round: { round: 2, scope: { since: '2026-11-26T20:30:00.000Z' } } });
  assert.deepEqual([viaScope.jobs.window, viaScope.jobs.merged], ['round', 1]);
});

test('dashboard R4.3: feeds mark which store-only facts are fed, so the panel can tell "not fed yet" from empty', () => {
  // a bare import: module/job events but no plan, charter or session feed (plan set / charter set / sessions --from not run)
  const bare = fold([mods(3, 0), ev('20:03', 'job.opened', { pr: 1, module: 'm1', kind: 'conversion' })]);
  assert.deepEqual(dashboard(bare, { now: '2026-11-26T21:00:00.000Z' }).feeds, { any: true, plan: false, charter: false, roles: false });
  // a genuinely empty store: no events at all
  assert.deepEqual(dashboard(fold([]), {}).feeds, { any: false, plan: false, charter: false, roles: false });
  // once fed: a plan (which syncs the charter) and a role session
  const fed = fold([
    mods(3, 0),
    ev('20:01', 'plan.set', { purposes: [{ kind: 'conversions-only', name: 'Convert' }] }),
    ev('20:02', 'session.created', { session: 'A2', title: 'proddy ARCH #2' }),
  ]);
  assert.deepEqual(dashboard(fed, { now: '2026-11-26T21:00:00.000Z' }).feeds, { any: true, plan: true, charter: true, roles: true });
});

test('R2.1/R6.3/R9.1 bring-up round-trip: a bare import is honest-but-degraded; ARCH re-setting the plan and feeding sessions makes it correct', () => {
  // The documented bring-up/cut-over path (requirements-register "bring-up checklist"): import carries only what GitHub holds
  // (modules, the job lifecycle, the eight records), NOT the store-only charter/plan or the session facts (R2.1). So right after
  // a bare import the dashboard is honest-but-degraded: no plan/charter/roles fed (R4.3), next() falls back to ordinary "every
  // kind, earliest first" rather than the owner's sequence; merged-not-archived stays quiet for the imported history, whose
  // sessions the store never recorded (R2.4; scoped 4 Dec 2026). ARCH then re-sets the plan/charter and runs sessions --from (R6.3, R9.1), after which
  // the views are correct. This encodes that civicsmith's imminent bring-up path works as documented.
  const imported = fold([
    mods(3, 1), // m1 converted (a prior tranche), m2/m3 not — the state import carries converted-state from GitHub
    ev('20:03', 'job.opened', { pr: 1, module: 'm1', kind: 'conversion', session: 'ARCH-prev' }),
    ev('20:04', 'job.merged', { pr: 1 }),
  ]);
  // Degraded but honest: nothing store-only is fed.
  assert.deepEqual(dashboard(imported, { now: '2026-11-26T21:00:00.000Z' }).feeds, { any: true, plan: false, charter: false, roles: false });
  const n1 = next(imported, { now: '2026-11-26T21:00:00.000Z' });
  assert.equal(n1.charter.words, null, 'no charter recorded after a bare import');
  // X1 (9 Dec): with no charter recorded the default purpose stands — ordinary, every kind, earliest first — not a hold
  assert.deepEqual(n1.next, { module: 'm2', kind: 'conversion' }, 'without a charter, the default purpose stands');
  assert.deepEqual([n1.charter.fed, n1.charter.kind], [false, 'ordinary']);
  assert.equal(anomalies(imported, { now: '2026-11-26T21:00:00.000Z' }).gating_unknown, null, 'no charter is no anomaly');
  // the pre-import merge names a session the store never recorded: history, not a lapse, so it is not flagged (4 Dec 2026)
  assert.equal(anomalies(imported, { now: '2026-11-26T21:00:00.000Z' }).merged_not_archived.length, 0, 'an unrecorded session is history, not a lapse');
  // ARCH re-sets the plan (syncs the charter) and feeds the session listing (sessions --from): the documented re-set.
  const brought_up = fold([
    mods(3, 1),
    ev('20:03', 'job.opened', { pr: 1, module: 'm1', kind: 'conversion', session: 'ARCH-prev' }),
    ev('20:04', 'job.merged', { pr: 1 }),
    ev('20:10', 'plan.set', { purposes: [{ kind: 'conversions-only', name: 'Convert every module', condition: 'every module converted' }, { kind: 'ordinary', name: 'Refactor' }] }),
    ev('20:11', 'session.created', { session: 'ARCH-now', role: 'ARCH', title: 'proddy ARCH' }),
    ev('20:12', 'session.archived', { session: 'ARCH-prev' }),
  ]);
  assert.deepEqual(dashboard(brought_up, { now: '2026-11-26T21:00:00.000Z' }).feeds, { any: true, plan: true, charter: true, roles: true }, 'fed after the re-set');
  const n2 = next(brought_up, { now: '2026-11-26T21:00:00.000Z' });
  assert.equal(n2.charter.kind, 'conversions-only', 'the plan drives the charter after the re-set');
  assert.deepEqual(n2.next, { module: 'm2', kind: 'conversion' });
  assert.equal(n2.charter.fed, true);
  assert.equal(anomalies(brought_up, { now: '2026-11-26T21:00:00.000Z' }).merged_not_archived.length, 0, 'quiet once the session feed carries the archive');
});

test('dashboard surfaces a pending scheduled round-stop from the standing notes (the round-stop switch)', () => {
  const s = fold([mods(3, 0)]);
  const notes = { notes: [{ kind: 'stop-after-round', round: 4, words: 'stop after round 4', written: '2026-12-02T09:00Z' }] };
  assert.deepEqual(dashboard(s, { now: '2026-11-26T21:00:00.000Z', notes }).round_stop, { round: 4, words: 'stop after round 4' });
  assert.equal(dashboard(s, { now: '2026-11-26T21:00:00.000Z', notes: { notes: [] } }).round_stop, null);
  assert.equal(dashboard(s, { now: '2026-11-26T21:00:00.000Z' }).round_stop, null);
});

test('dashboard surfaces a pending scheduled purpose-stop from the standing notes (stop-at-end-of-purpose)', () => {
  const s = fold([mods(3, 0)]);
  const notes = { notes: [{ kind: 'stop-after-purpose', purpose: 'Convert everything', words: 'stop at the end of the convert purpose', written: '2026-12-03T09:00Z' }] };
  assert.deepEqual(dashboard(s, { now: '2026-11-26T21:00:00.000Z', notes }).purpose_stop, { purpose: 'Convert everything', words: 'stop at the end of the convert purpose' });
  assert.equal(dashboard(s, { now: '2026-11-26T21:00:00.000Z', notes: { notes: [] } }).purpose_stop, null);
  assert.equal(dashboard(s, { now: '2026-11-26T21:00:00.000Z' }).purpose_stop, null);
});

test('plan.set stores the plan and syncs the charter to the current purpose; plan.advance moves current and re-derives', () => {
  const purposes = [
    { kind: 'conversions-only', name: 'Convert every module', focus: 'conversions', condition: 'every module converted' },
    { kind: 'ordinary', name: 'Refactor', focus: 'refactoring' },
    { kind: 'ordinary', name: 'Default — unmet requirements, flaws & notices' },
  ];
  const s = fold([mods(3, 0), ev('20:01', 'plan.set', { purposes })]);
  assert.equal(s.plan.current, 0);
  assert.equal(s.plan.purposes.length, 3);
  // the gating charter follows the current purpose, so next/the merge gate are unchanged
  assert.deepEqual([s.charter.kind, s.charter.words, s.charter.notices], ['conversions-only', 'Convert every module', 'hold']);
  assert.equal(s.charter_log.length, 1);
  // advance by one -> the second purpose; the charter re-derives
  const s1 = fold([mods(3, 0), ev('20:01', 'plan.set', { purposes }), ev('20:02', 'plan.advance', {})]);
  assert.equal(s1.plan.current, 1);
  assert.deepEqual([s1.charter.kind, s1.charter.words], ['ordinary', 'Refactor']);
  // advance to a named index
  const s2 = fold([mods(3, 0), ev('20:01', 'plan.set', { purposes }), ev('20:02', 'plan.advance', { to: 2 })]);
  assert.equal(s2.plan.current, 2);
  assert.match(s2.charter.words, /^Default/);
  // advance past the end -> clamped to length (exhausted), the charter becomes the default purpose
  const s3 = fold([mods(3, 0), ev('20:01', 'plan.set', { purposes }), ev('20:02', 'plan.advance', { to: 9 })]);
  assert.equal(s3.plan.current, 3);
  assert.deepEqual([s3.charter.kind, s3.charter.words], ['ordinary', 'default']);
});

test('plan.advance: repeated advances each recompute current (they do not latest-wins-collapse); --to is an absolute recompute', () => {
  // finding (c): once the tool keys each advance freshly, two SEPARATE advance events both reach the fold; the reducer must
  // step current 0 -> 1 -> 2 (recompute current := current + 1), NOT collapse the pair to a single move.
  const purposes = [
    { kind: 'conversions-only', name: 'Convert every module' },
    { kind: 'ordinary', name: 'Refactor' },
    { kind: 'ordinary', name: 'Default' },
  ];
  const s = fold([
    mods(3, 0), ev('20:01', 'plan.set', { purposes }),
    ev('20:02', 'plan.advance', {}), ev('20:03', 'plan.advance', {}),
  ]);
  assert.equal(s.plan.current, 2);
  assert.deepEqual([s.charter.kind, s.charter.words], ['ordinary', 'Default']);
  // a named --to is absolute: the same `to` twice leaves current where it is (idempotent, never an off-by-one)
  const s2 = fold([
    mods(3, 0), ev('20:01', 'plan.set', { purposes }),
    ev('20:02', 'plan.advance', { to: 1 }), ev('20:03', 'plan.advance', { to: 1 }),
  ]);
  assert.equal(s2.plan.current, 1);
  assert.deepEqual([s2.charter.kind, s2.charter.words], ['ordinary', 'Refactor']);
});

test('a purpose set to send no notices makes the charter\'s notices none, which /next carries; advancing past it, hold again', () => {
  const purposes = [{ kind: 'ordinary', name: 'Refactor', notices: 'none' }, { kind: 'ordinary', name: 'Build' }];
  const s = fold([mods(3, 0), ev('20:01', 'plan.set', { purposes })]);
  assert.equal(s.charter.notices, 'none');
  assert.equal(next(s, { now: '2026-11-26T21:00:00.000Z' }).charter.notices, 'none');
  assert.equal(fold([mods(3, 0), ev('20:01', 'plan.set', { purposes }), ev('20:02', 'plan.advance', {})]).charter.notices, 'hold');
  assert.equal(fold([mods(3, 0), ev('20:01', 'plan.set', { purposes: [purposes[1], purposes[0]] }), ev('20:02', 'plan.advance', {})]).charter.notices, 'none');
  // a charter set while that purpose is current keeps its notices none; under another purpose it is as before
  assert.equal(fold([mods(3, 0), ev('20:01', 'plan.set', { purposes }), ev('20:02', 'charter.set', { words: 'w', kind: 'ordinary' })]).charter.notices, 'none');
  assert.equal(fold([mods(3, 0), ev('20:01', 'plan.set', { purposes, current: 1 }), ev('20:02', 'charter.set', { words: 'w', kind: 'ordinary' })]).charter.notices, 'hold');
});

test('plan.set honours current and carries first-n n into the charter; validate guards the purposes', () => {
  const purposes = [{ kind: 'first-n', name: 'First eight', n: 8 }, { kind: 'ordinary', name: 'Then the rest' }];
  const s = fold([ev('20:01', 'plan.set', { purposes, current: 0 })]);
  assert.deepEqual([s.charter.kind, s.charter.n], ['first-n', 8]);
  const s2 = fold([ev('20:01', 'plan.set', { purposes, current: 1 })]);
  assert.deepEqual([s2.plan.current, s2.charter.words], [1, 'Then the rest']);
  validate('plan.set', { purposes }); // name + kind on every purpose passes
  validate('plan.advance', {}); // no required fields
  assert.throws(() => validate('plan.set', { purposes: [{ name: 'x', kind: 'nope' }] }), /plan\.set/);
  assert.throws(() => validate('plan.set', { purposes: [{ kind: 'ordinary' }] }), /plan\.set/);
  assert.throws(() => validate('plan.set', { purposes: 'not an array' }), /plan\.set/);
});

test('planView and dashboard: current with its index, next ahead, done behind; null with no plan', () => {
  const purposes = [
    { kind: 'conversions-only', name: 'Convert every module' },
    { kind: 'ordinary', name: 'Refactor' },
    { kind: 'ordinary', name: 'Default' },
  ];
  const s = fold([mods(3, 0), ev('20:01', 'plan.set', { purposes }), ev('20:02', 'plan.advance', {})]);
  const pv = planView(s);
  assert.deepEqual([pv.current.index, pv.current.name], [1, 'Refactor']);
  assert.deepEqual(pv.next.map((p) => p.name), ['Default']);
  assert.deepEqual(pv.done.map((p) => p.name), ['Convert every module']);
  assert.equal(planView(fold([])), null);
  // the dashboard carries the plan beside the focus (which the current purpose drives)
  const d = dashboard(s, { now: '2026-11-26T21:00:00.000Z' });
  assert.deepEqual([d.plan.current.name, d.focus.words], ['Refactor', 'Refactor']);
  assert.equal(d.plan.next.length, 1);
  assert.equal(dashboard(fold([]), {}).plan, null);
});

test('brief: bounded; lists are cut to fit', () => {
  const evs = [mods(300, 0), ev('20:01', 'charter.set', { words: 'conversions only', kind: 'conversions-only' })];
  for (let i = 1; i <= 300; i++) evs.push(ev('20:02', 'job.opened', { pr: i, module: `m${i}`, kind: 'ordinary' }));
  const s = fold(evs);
  const big = brief(s, { role: 'arch', now: '2026-11-26T22:00:00.000Z', max: 1e9 });
  const small = brief(s, { role: 'arch', now: '2026-11-26T22:00:00.000Z', max: 4000 });
  assert.ok(big.bytes > 4000);
  assert.ok(small.bytes <= 4000, `${small.bytes}`);
  assert.ok(small.list_cap < 50);
});

// civicsmith ARCH #47, 4 Dec 2026: `p4 statuses` read slots.number null while a slot-number note stood, since the store has
// no slots.set event; the dashboard read the note. statuses now reads the standing-notes record when it is passed in.
test('statuses takes the slot number from the standing-notes record, as the dashboard does', () => {
  const s = fold([]);
  assert.equal(statuses(s, {}).slots.number, null);
  const notes = { notes: [{ kind: 'slot-number', number: 3, written: '2026-12-03T10:00Z' }, { kind: 'slot-number', number: 0, written: '2026-12-03T22:17Z' }] };
  assert.deepEqual(statuses(s, { notes }).slots, { number: 0, cap: 0, in_use: 0, running: 0, finished: 0, combined: 0, free: 0 });
  assert.equal(dashboard(s, { notes }).slots.number, 0);
});

test('an open conversion job stays tracked through a reconcile and a close-and-reopen (v17; civicsmith capture, 4 Dec)', () => {
  const s = fold([
    mods(4, 0),
    ev('20:00', 'job.opened', { pr: 1, module: 'm3', kind: 'conversion' }),
    ev('20:01', 'job.blocked', { pr: 1, by: 'm1', why: 'needs m1' }),
    mods(4, 0), // a reconcile: m3 is not converted (true: its conversion is open), which must not reset its machine
    ev('20:02', 'job.closed', { pr: 1 }), // the conversion is closed unmerged and redone in a new pull request
    ev('20:03', 'job.opened', { pr: 2, module: 'm3', kind: 'conversion' }),
    mods(4, 0),
    ev('20:04', 'job.tests', { pr: 2, passed: true, cause: 'unknown' }),
  ]);
  assert.equal(s.modules.m3.build_state, 'ready-to-merge');
  assert.ok(s.slot_holders.m3, 'the reopened conversion holds its slot');
  assert.ok(!(s.effects_log || []).some((x) => (x.flags || []).some((f) => ['second-conversion', 'lifecycle-before-opened', 'impossible'].includes(f))));
});

test('v18: a run held under the old key is not a second run; a block keeps its own time; a re-record replaces the block', () => {
  const keyed = (e, key) => ({ ...e, key });
  // the same failing run, first under the commit-only key (no ran_at), then re-sent by reconcile with ran_at: one run
  let s = fold([
    mods(3, 0),
    ev('20:00', 'job.opened', { pr: 1, module: 'm3', kind: 'conversion' }),
    ev('20:10', 'job.tests', { pr: 1, passed: false, count: 3, cause: 'unknown' }),
    ev('20:40', 'job.tests', { pr: 1, passed: false, count: 3, cause: 'unknown', ran_at: '2026-11-26T20:10Z' }),
  ]);
  assert.deepEqual([s.jobs['1'].tests.length, s.modules.m3.own_fail_count], [1, 1]);
  // a re-run at the same head that passes is its own run
  s = fold([...[mods(3, 0), ev('20:00', 'job.opened', { pr: 1, module: 'm3', kind: 'conversion' })],
    ev('20:10', 'job.tests', { pr: 1, passed: false, count: 3, ran_at: '2026-11-26T20:10Z' }),
    ev('20:11', 'job.tests', { pr: 1, passed: true, count: 3, ran_at: '2026-11-26T20:11Z' })]);
  assert.deepEqual([s.jobs['1'].tests.length, s.modules.m3.build_state], [2, 'ready-to-merge']);
  // a block written at 20:05 that reaches the store at 20:30, after its provider merged at 20:20, has already ended
  s = fold([
    mods(3, 0),
    ev('20:00', 'job.opened', { pr: 1, module: 'm1', kind: 'conversion' }),
    ev('20:01', 'job.opened', { pr: 3, module: 'm3', kind: 'conversion' }),
    ev('20:20', 'job.merged', { pr: 1 }),
    keyed(ev('20:30', 'job.blocked', { pr: 3, by: 'm1', why: 'needs m1' }), 'import:job.blocked:3:2026-11-26T20:05:00Z'),
  ]);
  assert.deepEqual([s.jobs['3'].blocked, s.modules.m3.build_state], [null, 'in-progress']);
  // a block ARCH writes again names its new modules, as the tool reads it (not a union), from its new time
  s = fold([
    mods(3, 0),
    ev('20:01', 'job.opened', { pr: 3, module: 'm3', kind: 'conversion' }),
    keyed(ev('20:02', 'job.blocked', { pr: 3, by: 'm1', why: 'needs m1' }), 'import:job.blocked:3:2026-11-26T20:02:00Z'),
    keyed(ev('20:03', 'job.blocked', { pr: 3, by: 'm2', why: 'needs m2' }), 'import:job.blocked:3:2026-11-26T20:03:00Z'),
  ]);
  assert.deepEqual([s.jobs['3'].blocked.by, s.jobs['3'].blocked.at], ['m2', '2026-11-26T20:03:00Z']);
  // reconcile's repair of an unblock does nothing to a job that is not blocked in the store
  s = fold([
    mods(3, 0),
    ev('20:01', 'job.opened', { pr: 3, module: 'm3', kind: 'conversion' }),
    ev('20:02', 'job.tests', { pr: 3, passed: false, cause: 'provider' }),
    ev('20:03', 'job.unblocked', { pr: 3, from_record: true }),
  ]);
  assert.equal(s.modules.m3.build_state, 'in-progress'); // a provider-caused failure blocks nothing (decision 4)
});

test('a re-block lands as a new block; a re-assertion of the block in force is one block, not blocked twice (v17)', () => {
  const base = [
    mods(4, 0),
    ev('20:00', 'job.opened', { pr: 3, module: 'm3', kind: 'conversion' }),
    ev('20:01', 'job.blocked', { pr: 3, by: 'm1', why: 'needs m1 widened' }),
  ];
  // the block still in force, written again (ARCH naming one more): one block, as the tool reads it (v18: not a union)
  let s = fold([...base, ev('20:02', 'job.blocked', { pr: 3, by: ['m1', 'm2'], why: 'needs m1 and m2' })]);
  assert.equal(s.modules.m3.build_state, 'blocked-provider');
  assert.deepEqual(s.jobs['3'].blocked.by, ['m1', 'm2']);
  // ended, then blocked again by another module: a new block, not twice
  s = fold([...base, ev('20:02', 'job.unblocked', { pr: 3 }), ev('20:03', 'job.blocked', { pr: 3, by: 'm2', why: 'needs m2' })]);
  assert.equal(s.modules.m3.build_state, 'blocked-provider');
  // ended, then blocked again by the same module (civicsmith capture, 7 Dec): the block lands, the ended one is remembered
  s = fold([...base, ev('20:02', 'job.unblocked', { pr: 3 }), ev('20:03', 'job.blocked', { pr: 3, by: ['m1', 'm2'], why: 'needs m1 and m2' })]);
  assert.equal(s.modules.m3.build_state, 'blocked-provider');
  assert.deepEqual([s.jobs['3'].blocked.by, s.jobs['3'].blocked_past], [['m1', 'm2'], ['m1']]);
});

test('a block ends when each module it names merges after it was recorded, as on the GitHub path (blockOf)', () => {
  const s = fold([
    mods(4, 0),
    ev('20:00', 'job.opened', { pr: 1, module: 'm1', kind: 'conversion' }),
    ev('20:01', 'job.opened', { pr: 2, module: 'm2', kind: 'conversion' }),
    ev('20:02', 'job.opened', { pr: 3, module: 'm3', kind: 'conversion' }),
    ev('20:03', 'job.opened', { pr: 4, module: 'm4', kind: 'conversion' }),
    ev('20:05', 'job.blocked', { pr: 3, by: 'm1', why: 'needs m1 widened' }),
    ev('20:06', 'job.blocked', { pr: 4, by: ['m1', 'm2'], why: 'needs both' }),
    ev('20:10', 'job.merged', { pr: 1 }),
  ]);
  // PR 6: read off the build_state — m3's one blocker merged after the block (derived-unblock), m4 still waits on m2
  assert.deepEqual([s.modules.m3.build_state, s.modules.m4.build_state], ['in-progress', 'blocked-provider']);
  assert.match(mergeQueue(s, {}).not_ready.find((x) => x.pr === 4).why, /^blocked by m1,m2/);
  const s2 = fold([
    mods(4, 0),
    ev('20:00', 'job.opened', { pr: 1, module: 'm1', kind: 'conversion' }),
    ev('20:01', 'job.opened', { pr: 2, module: 'm2', kind: 'conversion' }),
    ev('20:03', 'job.opened', { pr: 4, module: 'm4', kind: 'conversion' }),
    ev('20:06', 'job.blocked', { pr: 4, by: ['m1', 'm2'], why: 'needs both' }),
    ev('20:10', 'job.merged', { pr: 1 }),
    ev('20:12', 'job.merged', { pr: 2 }),
  ]);
  assert.equal(s2.modules.m4.build_state, 'in-progress'); // each blocker merged after the block
  // a merge recorded before the block does not end it
  const s3 = fold([
    mods(4, 0),
    ev('20:00', 'job.opened', { pr: 1, module: 'm1', kind: 'conversion' }),
    ev('20:01', 'job.opened', { pr: 3, module: 'm3', kind: 'conversion' }),
    ev('20:04', 'job.merged', { pr: 1 }),
    ev('20:05', 'job.blocked', { pr: 3, by: 'm1', why: 'still wrong after m1' }),
  ]);
  assert.equal(s3.modules.m3.build_state, 'blocked-provider');
  assert.equal(statuses(s3, {}).counts.blocked_jobs, 1);
  // and the merge gate no longer holds the unblocked job as blocked
  assert.ok(!mergeQueue(s, {}).not_ready.some((x) => x.pr === 3 && /blocked/.test(x.why)));
});

// The owner's "Decision: as recommended" (4 Dec 2026; process/research/panel-staleness-04dec.md): the panel's Standing roles
// card resolves each role from the roles RECORD (ROOT's single-writer authority), not from the session-fact inference, which
// named old holders (sessions ended at refreshes and account switches, never recorded archived) with conflicts that did not
// exist. Title and generation come from the session fact where one exists; else the session id alone. Never a conflict.
test('dashboard roles: resolved from the roles record, with title/generation from a session fact, and no false conflicts', () => {
  const s = fold([
    // the old cohort, never recorded archived: statuses() infers these, with conflicts
    ev('20:00', 'session.created', { session: 'C26', title: 'proddy coordinator #26' }),
    ev('20:00', 'session.created', { session: 'C27', title: 'proddy coordinator #27' }),
    ev('20:00', 'session.created', { session: 'W41', title: 'proddy watcher #41' }),
    ev('20:00', 'session.created', { session: 'W40', title: 'proddy watcher #40' }),
    ev('20:00', 'session.created', { session: 'R20', title: 'proddy ROOT #20' }),
    // the current holders: one with a session fact, the rest without
    ev('20:01', 'session.created', { session: 'C29', title: 'proddy coordinator #29' }),
  ]);
  const inferred = statuses(s, {}).roles;
  assert.ok(inferred.watcher.conflict, 'the inference shows a conflict the record does not have');
  const record = { root: 'R21', watcher: { session: 'W45', generation: 45 }, arch: 'A51', coordinator: 'C29', process: 'none', lanes: 'ignored', updated: '2026-12-04' };
  const d = dashboard(s, { now: '2026-12-04T05:33:00.000Z', roles: record });
  assert.equal(d.roles_source, 'record');
  assert.deepEqual(Object.keys(d.roles).sort(), ['arch', 'coordinator', 'process', 'root', 'watcher'], 'only role keys; other fields are not roles');
  // a holder with a session fact keeps its title and generation
  assert.deepEqual(d.roles.coordinator, { session: 'C29', title: 'proddy coordinator #29', generation: 29, conflict: null, source: 'record' });
  // no session fact: the session id, and a generation only where the record itself carries one
  assert.deepEqual([d.roles.root.session, d.roles.root.title, d.roles.root.generation], ['R21', null, null]);
  assert.deepEqual([d.roles.watcher.session, d.roles.watcher.title, d.roles.watcher.generation], ['W45', null, 45]);
  assert.equal(d.roles.arch.session, 'A51');
  // an empty holder ('none') is shown with no session
  assert.equal(d.roles.process.session, null);
  // never a conflict, whatever the session facts say
  assert.ok(Object.values(d.roles).every((r) => r.conflict === null));
  assert.equal(d.feeds.roles, true);
  // no roles record written (the worker passes null): no roles, and the feed reads not fed — not the inferred old cohort
  const none = dashboard(s, { now: '2026-12-04T05:33:00.000Z', roles: null });
  assert.deepEqual(none.roles, {});
  assert.equal(none.feeds.roles, false);
  // a caller passing no roles at all (older callers) keeps the inferred roles
  const legacy = dashboard(s, { now: '2026-12-04T05:33:00.000Z' });
  assert.equal(legacy.roles_source, 'sessions');
  assert.deepEqual(legacy.roles, inferred);
  // rolesFromRecord is null-safe and ignores a garbled record
  assert.deepEqual(rolesFromRecord(s, null), {});
  assert.deepEqual(rolesFromRecord(s, ['x']), {});
  assert.deepEqual(rolesFromRecord(s, 'x'), {});
  // the record is not the pacer's input: statuses (liveFleet's /statuses) is unchanged by it
  assert.deepEqual(statuses(s, {}).roles, inferred);
});

test('withStop: the stop record makes the anomalies stop-aware, as the dashboard is, so the tile and its list agree', () => {
  const s = fold([mods(2, 2), ev('20:00', 'job.opened', { pr: 1, module: 'm2', session: 'J' }), ev('20:05', 'job.tests', { pr: 1, passed: true })]);
  const now = '2026-11-26T22:00:00.000Z';
  assert.equal(anomalies(s, { now }).ready_waiting.length, 1, 'running: a ready job nothing holds is flagged');
  const stop = { stopped: true, words: 'Instruction: stop.', since: '2026-11-26T21:00:00.000Z' };
  const { sv, stopped, stopInfo } = withStop(s, stop);
  assert.equal(stopped, true);
  assert.deepEqual(stopInfo, { words: 'Instruction: stop.', at: '2026-11-26T21:00:00.000Z' });
  const list = anomalies(sv, { now });
  assert.equal(list.ready_waiting.length, 0, 'halted: the stop gates the merge, so the wait is expected');
  assert.equal(dashboard(s, { now, stop }).anomaly_counts.ready_waiting, list.ready_waiting.length, 'the tile counts what the list shows');
  // no record, or a record saying running: the event state as it is
  assert.equal(withStop(s, null).sv, s);
  assert.equal(withStop(s, { stopped: false }).stopped, false);
});

// The DERIVED build plan (build-plan redesign PR 4): the modules not settled, in module order, filtered by the current focus.
test('build plan: derived from build_state (not settled, in the table\'s in-plan states) and filtered by the purpose/focus', () => {
  const rr = (at, round, modules) => ev(at, 'record.put', { key: 'round', data: { data: { tranche: 't', round, since: at, modules }, words: '' } });
  const base = [
    mods(5, 2), // m1, m2 converted (seeded needs-work); m3..m5 needs-conversion
    rr('20:01', 1, [{ module: 'm1', state: 'finished' }]), // the boundary proves m1 settled; m2 has no verdict: stays in the plan
    ev('20:02', 'job.opened', { pr: 3, module: 'm3' }),     // m3's conversion: in-progress
    ev('20:03', 'job.opened', { pr: 4, module: 'm4' }), ev('20:03', 'job.kind', { pr: 4, kind: 'conversion' }),
    ev('20:04', 'job.blocked', { pr: 4, by: ['m2'] }),      // m4's conversion waits on m2
  ];
  // no charter: the default purpose stands (X1 of the 9 Dec review; design part 2 §3) — every module not settled is in the
  // plan, in order, none held; the focus is ordinary and says no charter is recorded (fed: false)
  let p = buildPlan(fold(base));
  assert.deepEqual(p.plan.map((x) => [x.module, x.build_state, x.work, x.held]), [
    ['m2', 'needs-work', 'ordinary', undefined], ['m3', 'in-progress', 'conversion', undefined],
    ['m4', 'blocked-provider', 'conversion', undefined], ['m5', 'needs-conversion', 'conversion', undefined],
  ]);
  assert.deepEqual([p.settled, p.outside_focus, p.focus.kind, p.focus.fed, p.gating, p.round.round], [1, [], 'ordinary', false, 'known', 1]);
  // an ordinary charter: the focus is known, every module not settled, in order, none held
  p = buildPlan(fold([...base, ev('20:05', 'charter.set', { words: 'every kind', kind: 'ordinary' })]));
  assert.deepEqual([p.plan.map((x) => x.module), p.plan.some((x) => x.held), p.focus.kind, p.gating], [['m2', 'm3', 'm4', 'm5'], false, 'ordinary', 'known']);
  assert.deepEqual(p.slots.holders.map((h) => h.module), ['m3']);
  // a conversions-only purpose: m2's ordinary work is left for later — except that the blocked conversion m4 waits on m2
  // (the owner's "Decision: A"), so m2 stays in focus
  const purpose = (kind, n) => ev('20:05', 'plan.set', { purposes: [{ kind, name: `p ${kind}`, ...(n ? { n } : {}) }] });
  p = buildPlan(fold([...base, purpose('conversions-only')]));
  assert.deepEqual(p.plan.map((x) => x.module), ['m2', 'm3', 'm4', 'm5']);
  assert.deepEqual([p.purpose.name, p.focus.kind], ['p conversions-only', 'conversions-only']);
  p = buildPlan(fold([...base, ev('20:04', 'job.unblocked', { pr: 4 }), purpose('conversions-only')]));
  assert.deepEqual([p.plan.map((x) => x.module), p.outside_focus], [['m3', 'm4', 'm5'], ['m2']]);
  // first-n: only the first n modules by order
  p = buildPlan(fold([...base, ev('20:04', 'job.unblocked', { pr: 4 }), purpose('first-n', 3)]));
  assert.deepEqual([p.plan.map((x) => x.module), p.outside_focus], [['m3'], ['m2', 'm4', 'm5']]);
});

// ---------------------------------------------------------------------------------------------------------------------------
// PR 5 — the FED conditions: halt (d), session liveness (e), gating fed (f)
// ---------------------------------------------------------------------------------------------------------------------------
const stopRec = (at, data) => ev(at, 'record.put', { key: 'stop', data: { data, words: '' } }); // as stateservice writes it
const ordinaryCharter = ev('20:00', 'charter.set', { words: 'every kind', kind: 'ordinary' });

test('halt (d): the stop RECORD folds into the state, so owed / next / brief / the merge queue hold — no withStop needed', () => {
  const base = [
    mods(3, 2), ordinaryCharter,
    ev('20:01', 'session.created', { session: 'A', role: 'arch', title: 'proddy ARCH #1' }),
    ev('20:02', 'job.opened', { pr: 1, module: 'm2', session: 'J' }), ev('20:03', 'job.tests', { pr: 1, passed: true }),
  ];
  const now = '2026-11-26T22:00:00.000Z';
  const run = fold(base);
  assert.equal(run.stop, null);
  assert.equal(mergeQueue(run, { now }).ready[0].verdict, 'merges');
  assert.deepEqual(owed(run, { session: 'A', now }).owed.map((x) => x.act), ['merge']);
  assert.deepEqual(next(run, { now }).next, { module: 'm3', kind: 'conversion' });

  const halted = fold([...base, stopRec('20:10', { stopped: true, words: 'Instruction: stop.', since: '2026-11-26T20:10:00.000Z', by: 'owner' })]);
  assert.deepEqual([halted.stop.words, halted.stop.at, halted.stop.source], ['Instruction: stop.', '2026-11-26T20:10:00.000Z', 'record']);
  const q = mergeQueue(halted, { now });
  assert.deepEqual([q.halt.words, q.ready[0].verdict, q.ready[0].held_by], ['Instruction: stop.', 'held', 'halt']);
  const o = owed(halted, { session: 'A', now });
  assert.deepEqual([o.owed.filter((x) => x.act === 'merge').length, o.stop, o.held_by_stop.map((x) => x.pr)], [0, 'Instruction: stop.', [1]]);
  assert.equal(next(halted, { now }).next, null);
  assert.match(next(halted, { now }).why, /stop stands/);
  const b = brief(halted, { role: 'arch', session: 'A', now }).text;
  assert.match(b, /STOP: "Instruction: stop\."/);
  assert.match(b, /every merge held by the owner's stop/);
  assert.match(b, /owed by A: 0/);
  assert.equal(anomalies(halted, { now }).ready_waiting.length, 0, 'held by the stop: not a stuck job');
  const d = dashboard(halted, { now }); // no record passed: the folded stop alone halts it
  assert.deepEqual([d.running, d.jobs.ready, d.jobs.held_by_stop, d.jobs.waiting, d.jobs.next], [false, 1, 1, 0, null]);
  assert.deepEqual(buildPlan(halted).halt, { words: 'Instruction: stop.', at: '2026-11-26T20:10:00.000Z' });

  // the stop lifted (the record rewritten as not stopped), or a fresh empty stop record: running again
  for (const lift of [stopRec('20:20', { stopped: false, words: 'Instruction: lift.' }), stopRec('20:20', {})]) {
    const lifted = fold([...base, stopRec('20:10', { stopped: true, words: 'x' }), lift]);
    assert.equal(lifted.stop, null);
    assert.equal(mergeQueue(lifted, { now }).ready[0].verdict, 'merges');
    assert.equal(owed(lifted, { session: 'A', now }).owed.length, 1);
  }
  // a bare (unwrapped) record value folds the same
  assert.equal(fold([...base, ev('20:10', 'record.put', { key: 'stop', data: { stopped: true, words: 'bare' } })]).stop.words, 'bare');
  // an explicit record passed to withStop decides (the worker reads the same records table the fold wrote)
  assert.equal(withStop(halted, { stopped: false }).sv.stop, null);
});

test('session liveness (e): an ended or archived session frees its slot; occupancy counts reconciled-live sessions only', () => {
  const base = [
    mods(4, 4), ordinaryCharter,
    ev('20:00', 'slots.set', { number: 2 }),
    ev('20:01', 'session.created', { session: 'J1', title: 'proddy m1 #1' }), ev('20:01', 'session.created', { session: 'J2', title: 'proddy m2 #1' }),
    ev('20:01', 'session.created', { session: 'W1', title: 'proddy walk #1' }),
    ev('20:02', 'job.opened', { pr: 1, module: 'm1', session: 'J1' }), ev('20:02', 'job.opened', { pr: 2, module: 'm2', session: 'J2' }),
  ];
  const now = '2026-11-26T22:00:00.000Z';
  let s = fold(base);
  assert.equal(statuses(s, {}).slots.in_use, 3); // two jobs + one live walker
  assert.equal(buildPlan(s).slots.in_use, 2);
  assert.deepEqual(anomalies(s, { now }).over_slots, null);
  // the walker's session ends (reconciled, not yet archived) and J1 is archived: both slots free
  s = fold([...base, ev('20:05', 'session.liveness', { session: 'W1', live: false }), ev('20:05', 'session.archived', { session: 'J1' })]);
  const st = statuses(s, {});
  assert.deepEqual([st.slots.in_use, st.counts.walk_sessions, st.counts.slots_freed_by_session_end], [1, 0, 1]);
  const bp = buildPlan(s);
  assert.deepEqual([bp.slots.in_use, bp.slots.holders.map((h) => h.module), bp.slots.freed.map((h) => [h.module, h.session])], [1, ['m2'], [['m1', 'archived']]]);
  // a session reconciled as ended (not archived) frees the job's slot too, and the archive it will owe is still owed
  s = fold([...base, ev('20:05', 'session.liveness', { session: 'J2', live: false })]);
  assert.equal(buildPlan(s).slots.in_use, 1);
  assert.equal(s.sessions.J2.ended, '2026-11-26T20:05:00.000Z');
  // confirmed live again: it holds its slot; an archive is final (a liveness fact never revives it)
  s = fold([...base, ev('20:05', 'session.liveness', { session: 'J2', live: false }), ev('20:06', 'session.liveness', { session: 'J2', live: true })]);
  assert.equal(buildPlan(s).slots.in_use, 2);
  s = fold([...base, ev('20:05', 'session.archived', { session: 'J2' }), ev('20:06', 'session.liveness', { session: 'J2', live: true })]);
  assert.equal(buildPlan(s).slots.in_use, 1);
  // next: with two slots and both jobs live there is no free slot; once one session ends a slot is free
  const conv = [mods(4, 2), ordinaryCharter, ev('20:00', 'slots.set', { number: 2 }),
    ev('20:01', 'session.created', { session: 'J1', title: 'proddy m1 #1' }), ev('20:01', 'session.created', { session: 'J2', title: 'proddy m2 #1' }),
    ev('20:02', 'job.opened', { pr: 1, module: 'm1', session: 'J1' }), ev('20:02', 'job.opened', { pr: 2, module: 'm2', session: 'J2' })];
  assert.match(next(fold(conv), { now }).why, /no free slot \(2 running of 2\)/);
  assert.deepEqual(next(fold([...conv, ev('20:05', 'session.liveness', { session: 'J2', live: false })]), { now }).next, { module: 'm3', kind: 'conversion' });
  // validation
  assert.doesNotThrow(() => validate('session.liveness', { session: 'S', live: false }));
  assert.throws(() => validate('session.liveness', { session: 'S' }), /session.liveness/);
});

test("slots: a finished (ready-to-merge) job frees its running slot; the combined cap bounds the pile (the owner's 6 Dec 2026 decision)", () => {
  const now = '2026-11-26T22:00:00.000Z';
  const base = [mods(6, 2), ordinaryCharter, ev('20:00', 'slots.set', { number: 2 }),
    ev('20:01', 'job.opened', { pr: 1, module: 'm1' }), ev('20:02', 'job.tests', { pr: 1, passed: true }), // m1 -> ready-to-merge (finished)
    ev('20:03', 'job.opened', { pr: 2, module: 'm2' })]; // m2 in-progress (running)
  let s = fold(base);
  assert.deepEqual([s.modules.m1.build_state, s.modules.m2.build_state], ['ready-to-merge', 'in-progress']);
  const sl = statuses(s, {}).slots;
  assert.deepEqual([sl.number, sl.cap, sl.running, sl.finished, sl.combined, sl.free], [2, 3, 1, 1, 2, 1]);
  assert.deepEqual(next(s, { now }).next, { module: 'm3', kind: 'conversion' }); // the finished job freed a running slot
  // running cap: a second running job fills the number; no new start, though a finished job sits
  s = fold([...base, ev('20:04', 'job.opened', { pr: 3, module: 'm3' })]);
  assert.match(next(s, { now }).why, /no free slot \(2 running of 2\)/);
  // combined cap: 1 running + 2 finished = 3 open = cap (ceil(1.5*2)); no new start though running 1 < 2
  s = fold([mods(6, 2), ordinaryCharter, ev('20:00', 'slots.set', { number: 2 }),
    ev('20:01', 'job.opened', { pr: 1, module: 'm1' }), ev('20:02', 'job.tests', { pr: 1, passed: true }),
    ev('20:03', 'job.opened', { pr: 2, module: 'm2' }), ev('20:04', 'job.tests', { pr: 2, passed: true }),
    ev('20:05', 'job.opened', { pr: 3, module: 'm3' })]);
  assert.deepEqual([s.modules.m1.build_state, s.modules.m2.build_state, s.modules.m3.build_state], ['ready-to-merge', 'ready-to-merge', 'in-progress']);
  assert.deepEqual([statuses(s, {}).slots.running, statuses(s, {}).slots.finished, statuses(s, {}).slots.combined, statuses(s, {}).slots.free], [1, 2, 3, 0]);
  assert.match(next(s, { now }).why, /pile holds the cap \(3 open of a cap of 3, number 2\)/);
});

test('session liveness (e): a session named but absent HOLDs the archive and flags stale-slot; feeding it lifts both', () => {
  const now = '2026-11-26T22:00:00.000Z';
  const base = [
    mods(2, 2), ordinaryCharter,
    ev('20:02', 'job.opened', { pr: 1, module: 'm1' }), ev('20:02', 'job.session', { pr: 1, session: 'GHOST' }),
    ev('20:03', 'job.tests', { pr: 1, passed: true }), ev('20:04', 'job.merged', { pr: 1 }),
    ev('20:05', 'job.opened', { pr: 2, module: 'm2' }), ev('20:05', 'job.session', { pr: 2, session: 'GHOST2' }),
  ];
  let s = fold(base);
  assert.deepEqual([s.archive_owed['1'].held, s.archive_owed['1'].on], [true, 'merge']);
  const a = anomalies(s, { now });
  assert.deepEqual(a.stale_slots.map((x) => [x.pr, x.session]), [[1, 'GHOST'], [2, 'GHOST2']]);
  // the open job naming an unknown session keeps its slot (fail-safe), marked stale
  assert.deepEqual(buildPlan(s).slots.holders, [{ module: 'm2', pr: 2, build_state: 'in-progress', stale: true }]);
  assert.equal(statuses(s, {}).counts.stale_slots, 1);
  // the reconciliation feeds the liveness: the hold lifts and the flag clears
  s = fold([...base, ev('20:06', 'session.liveness', { session: 'GHOST', live: false }), ev('20:06', 'session.liveness', { session: 'GHOST2', live: true })]);
  assert.equal(s.archive_owed['1'].held, false);
  assert.deepEqual(anomalies(s, { now }).stale_slots, []);
  // a job that names NO session is history (the 4 Dec decision): no archive owed, no stale-slot flag in the transition log
  s = fold([mods(1, 1), ordinaryCharter, ev('20:02', 'job.opened', { pr: 3, module: 'm1' }), ev('20:03', 'job.merged', { pr: 3 })]);
  assert.deepEqual(s.archive_owed, {});
  assert.equal(s.effects_log.filter((e) => e.flags.includes('stale-slot')).length, 0);
  assert.deepEqual(anomalies(s, { now }).stale_slots, []);
});

test('no charter recorded is known none, not unknown: the default purpose stands everywhere (X1, 9 Dec); a set charter gates', () => {
  // design part 2 §3: "With no purposes the default stands from the start, so nothing changes". The store answers for its own
  // state, so it never reads it as unknown; only the tool, where the store cannot answer, holds (round.mjs gatingUnknown).
  const now = '2026-11-26T22:00:00.000Z';
  const unset = fold([mods(3, 1)]);
  assert.equal(anomalies(unset, { now }).gating_unknown, null);
  assert.equal(dashboard(unset, { now }).gating, 'known');
  assert.deepEqual(dashboard(unset, { now }).jobs.next, { module: 'm2', kind: 'conversion' });
  assert.match(brief(unset, { role: 'arch', now }).text, /charter: none recorded — the default purpose stands/);
  assert.deepEqual([buildPlan(unset).gating, buildPlan(unset).focus.kind, buildPlan(unset).focus.fed], ['known', 'ordinary', false]);
  assert.deepEqual([next(unset, { now }).charter.kind, next(unset, { now }).charter.fed], ['ordinary', false]);
  // a charter set by charter.set or plan.set (each lands one) gates by its kind
  for (const feed of [ordinaryCharter, ev('20:01', 'plan.set', { purposes: [{ kind: 'conversions-only', name: 'Convert' }] })]) {
    const s = fold([mods(3, 1), feed]);
    assert.equal(anomalies(s, { now }).gating_unknown, null);
    assert.equal(dashboard(s, { now }).gating, 'known');
    assert.equal(next(s, { now }).charter.fed, true);
    assert.deepEqual(next(s, { now }).next, { module: 'm2', kind: 'conversion' });
  }
});

test('effects_log keeps a bounded tail (PR 3 ruling (6))', async () => {
  const { EFFECTS_LOG_CAP } = await import('../src/reducer.mjs');
  const evs = [ev('20:00', 'module.declared', { modules: [{ name: 'a', order: 1, converted: false }] })];
  // each job.tests before its job.opened is flagged lifecycle-before-opened: one entry each
  for (let i = 0; i < EFFECTS_LOG_CAP + 50; i++) evs.push(ev('20:01', 'job.tests', { pr: 10000 + i, passed: false }));
  const s = fold(evs);
  assert.equal(s.effects_log.length, EFFECTS_LOG_CAP);
  assert.equal(s.effects_log[s.effects_log.length - 1].pr, 10000 + EFFECTS_LOG_CAP + 49);
});

// ---------------------------------------------------------------------------------------------------------------------------
// PR 6 — the views read the one build_state; the field-bag readers are retired
// ---------------------------------------------------------------------------------------------------------------------------
const NOW = '2026-11-26T22:00:00.000Z';

test('finding (b) structural: merged-not-archived is the MERGE transition\'s archive owed — a closed job never reads as merged', () => {
  const s = fold([
    mods(3, 3), ordinaryCharter,
    ev('20:00', 'session.created', { session: 'JM', title: 'proddy m1 #1' }), ev('20:00', 'session.created', { session: 'JC', title: 'proddy m2 #1' }),
    ev('20:01', 'job.opened', { pr: 1, module: 'm1', session: 'JM' }), ev('20:02', 'job.tests', { pr: 1, passed: true }), ev('20:03', 'job.merged', { pr: 1 }),
    ev('20:01', 'job.opened', { pr: 2, module: 'm2', session: 'JC' }), ev('20:03', 'job.closed', { pr: 2 }),
  ]);
  assert.deepEqual([s.modules.m1.build_state, s.modules.m2.build_state], ['merged-frozen', 'needs-work']);
  // the close owes its archive too (on: close) — owed's act — but only the merge is the merged-not-archived anomaly
  assert.deepEqual(Object.values(s.archive_owed).map((a) => [a.pr, a.on]).sort(), [[1, 'merge'], [2, 'close']]);
  const a = anomalies(s, { now: NOW });
  assert.deepEqual(a.merged_not_archived.map((x) => [x.pr, x.session, x.ended]), [[1, 'JM', '2026-11-26T20:03:00.000Z']]);
  assert.equal(dashboard(s, { now: NOW }).anomaly_counts.merged_not_archived, 1);
  // a contradictory close after the merge leaves the first terminal standing: still owed on the merge, still one anomaly
  const s2 = fold([...[mods(1, 1), ordinaryCharter, ev('20:00', 'session.created', { session: 'JM', title: 'proddy m1 #1' })],
    ev('20:01', 'job.opened', { pr: 1, module: 'm1', session: 'JM' }), ev('20:03', 'job.merged', { pr: 1 }), ev('20:04', 'job.closed', { pr: 1 })]);
  assert.deepEqual(anomalies(s2, { now: NOW }).merged_not_archived.map((x) => x.pr), [1]);
  // the session archived: the archive owed settles, and the anomaly with it
  assert.deepEqual(anomalies(fold([...[mods(1, 1), ev('20:00', 'session.created', { session: 'JM', title: 'x' })],
    ev('20:01', 'job.opened', { pr: 1, module: 'm1', session: 'JM' }), ev('20:03', 'job.merged', { pr: 1 }), ev('20:04', 'session.archived', { session: 'JM' })]), { now: NOW }).merged_not_archived, []);
});

test('merge queue reads build_state: rows carry it; held-flaw and a provider-cause block are not ready; a pass carries across a block', () => {
  const base = [mods(3, 3), ordinaryCharter, ev('20:01', 'job.opened', { pr: 1, module: 'm3' })];
  // in-progress (no run) → not ready, tracked; ready-to-merge → ready, merges
  let q = mergeQueue(fold(base), { now: NOW });
  assert.deepEqual(q.not_ready.map((x) => [x.pr, x.build_state, x.tracked]), [[1, 'in-progress', true]]);
  q = mergeQueue(fold([...base, ev('20:02', 'job.tests', { pr: 1, passed: true })]), { now: NOW });
  assert.deepEqual(q.ready.map((x) => [x.pr, x.build_state, x.verdict, x.ready_since]), [[1, 'ready-to-merge', 'merges', '2026-11-26T20:02:00.000Z']]);
  // three own-instability failures: held-flaw — a later pass does not make it ready (the design question is with ARCH)
  const own = (at) => ev(at, 'job.tests', { pr: 1, passed: false, cause: 'own-instability' });
  const held = fold([...base, own('20:02'), own('20:03'), own('20:04'), ev('20:05', 'job.tests', { pr: 1, passed: true })]);
  assert.equal(held.modules.m3.build_state, 'held-flaw');
  q = mergeQueue(held, { now: NOW });
  assert.deepEqual([q.ready.length, q.not_ready[0].build_state], [0, 'held-flaw']);
  assert.match(q.not_ready[0].why, /held-flaw/);
  assert.equal(buildPlan(held).slots.in_use, 0, 'held-flaw frees its slot');
  // a failure whose cause is the provider is not counted and blocks nothing (decision 4, 7 Dec 2026): a later pass is ready
  const prov = fold([...base, ev('20:02', 'job.tests', { pr: 1, passed: false, cause: 'provider' }), ev('20:03', 'job.tests', { pr: 1, passed: true })]);
  q = mergeQueue(prov, { now: NOW });
  assert.deepEqual([q.ready.length, prov.modules.m3.build_state], [1, 'ready-to-merge']);
  assert.equal(dashboard(prov, { now: NOW }).jobs.blocked, 0);
  // a pass recorded before the block stands once the block ends (explicitly, or by the provider's merge): ready-to-merge
  for (const end of [[ev('20:04', 'job.unblocked', { pr: 1 })], [ev('20:03', 'job.opened', { pr: 2, module: 'm2' }), ev('20:04', 'job.merged', { pr: 2 })]]) {
    const s = fold([...base, ev('20:02', 'job.tests', { pr: 1, passed: true }), ev('20:03', 'job.blocked', { pr: 1, by: 'm2' }), ...end]);
    assert.equal(s.modules.m3.build_state, 'ready-to-merge');
    const r = mergeQueue(s, { now: NOW }).ready.find((x) => x.pr === 1);
    assert.deepEqual([r.verdict, r.ready_since], ['merges', '2026-11-26T20:02:00.000Z']);
  }
  // ... but not where a notice reached it after that pass (it runs its tests again)
  const noticed = fold([...base, ev('20:02', 'job.tests', { pr: 1, passed: true }), ev('20:03', 'job.blocked', { pr: 1, by: 'm2' }),
    ev('20:04', 'notice.arrived', { module: 'm3', provider: 'm1', pr: 77 }), ev('20:05', 'job.unblocked', { pr: 1 })]);
  assert.deepEqual([noticed.modules.m3.build_state, noticed.modules.m3.notice_open], ['in-progress', true]);
  assert.equal(mergeQueue(noticed, { now: NOW }).ready.length, 0);
});

test('an open job the machine does not track is read off its own history (interim, until PR 8) and marked tracked:false', () => {
  // m1 settled at a round boundary; a notice for it, at/before the merge-frontier, parks as reentry_pending (it stays settled);
  // the authoritative picker (GitHub path) still hands out its told job, which the machine flags (job-on-settled-module).
  const rr = (at, round, modules) => ev(at, 'record.put', { key: 'round', data: { data: { tranche: 't', round, since: at, modules }, words: '' } });
  const s = fold([
    mods(3, 3), ordinaryCharter,
    rr('20:00', 1, [{ module: 'm1', state: 'finished' }]),
    ev('20:01', 'job.opened', { pr: 2, module: 'm2' }), ev('20:02', 'job.tests', { pr: 2, passed: true }), ev('20:03', 'job.merged', { pr: 2 }),
    ev('20:04', 'notice.arrived', { module: 'm1', provider: 'm2', pr: 2 }),
    ev('20:05', 'job.opened', { pr: 3, module: 'm1' }), ev('20:05', 'job.kind', { pr: 3, kind: 'told' }),
    ev('20:06', 'job.tests', { pr: 3, passed: true }),
  ]);
  assert.deepEqual([s.modules.m1.build_state, s.modules.m1.reentry_pending], ['settled', true]);
  const r = mergeQueue(s, { now: NOW }).ready.find((x) => x.pr === 3);
  assert.deepEqual([r.tracked, r.build_state, r.verdict, r.ready_since], [false, 'settled', 'merges', '2026-11-26T20:06:00.000Z']);
  // its slot is counted (fail-safe for capacity), marked untracked
  assert.deepEqual(buildPlan(s).slots.holders, [{ module: 'm1', pr: 3, build_state: 'settled', untracked: true }]);
  assert.equal(statuses(s, {}).slots.in_use, 1);
  // a job on a module never declared: read off its history too, verdict unknown (its uses are not recorded)
  const u = mergeQueue(fold([ev('21:00', 'job.opened', { pr: 7, module: 'mX' }), ev('21:10', 'job.tests', { pr: 7, passed: true })]), { now: NOW }).ready[0];
  assert.deepEqual([u.tracked, u.build_state, u.verdict, u.uses_known], [false, null, 'unknown', false]);
});

test('owed reads the orchestration records: archive_owed (merge or close), notices_owed (closed by notify.done), notice_open', () => {
  const base = [
    mods(3, 3), ordinaryCharter,
    ev('20:00', 'session.created', { session: 'ARCH1', role: 'arch' }),
    ev('20:00', 'session.created', { session: 'J1', title: 'proddy m1 #1' }), ev('20:00', 'session.created', { session: 'J2', title: 'proddy m2 #1' }),
    ev('20:01', 'job.opened', { pr: 1, module: 'm1', session: 'J1', started_by: 'ARCH1' }), ev('20:02', 'job.tests', { pr: 1, passed: true }),
    ev('20:03', 'job.merged', { pr: 1, by: 'ARCH1' }),
    ev('20:01', 'job.opened', { pr: 2, module: 'm2', session: 'J2', started_by: 'ARCH1' }), ev('20:04', 'job.closed', { pr: 2 }),
    // m3's job was open when pull request 1 merged (20:03): its notice reaches the job (one opened after the merge and not
    // told of it is not reached: latenotice.test.mjs)
    ev('20:02', 'job.opened', { pr: 3, module: 'm3', session: 'J3' }), ev('20:06', 'job.tests', { pr: 3, passed: true }),
    ev('20:07', 'notice.arrived', { module: 'm3', provider: 'm1', pr: 1 }),
  ];
  let s = fold(base);
  let a = owed(s, { session: 'ARCH1', now: NOW });
  assert.deepEqual(a.owed.filter((x) => x.act === 'archive').map((x) => [x.pr, x.on]).sort(), [[1, 'merge'], [2, 'close']]);
  assert.deepEqual(a.owed.filter((x) => x.act === 'notify').map((x) => x.pr), [1]);
  assert.deepEqual(owed(s, { session: 'J3', now: NOW }).owed.map((x) => x.act), ['test again']);
  assert.equal(s.modules.m3.notice_open, true);
  // notify.done closes the owed fan-out; J1's archive settles its archive owed; a pass after the notice answers it
  s = fold([...base, ev('20:08', 'notify.done', { pr: 1 }), ev('20:08', 'session.archived', { session: 'J1' }), ev('20:09', 'job.tests', { pr: 3, passed: true })]);
  a = owed(s, { session: 'ARCH1', now: NOW });
  assert.deepEqual(a.owed.filter((x) => x.act !== 'merge').map((x) => `${x.act} ${x.pr}`), ['archive 2']);
  assert.deepEqual(owed(s, { session: 'J3', now: NOW }).owed, []);
  // a conversion merge owes no notice — nor does a merge whose kind is named conversion only after it (v12)
  const conv = fold([mods(1, 0), ordinaryCharter, ev('20:00', 'session.created', { session: 'ARCH1', role: 'arch' }),
    ev('20:01', 'job.opened', { pr: 1, module: 'm1' }), ev('20:02', 'job.merged', { pr: 1 })]);
  assert.deepEqual(owed(conv, { session: 'ARCH1', now: NOW }).owed.filter((x) => x.act === 'notify'), []);
  const late = fold([mods(1, 1), ordinaryCharter, ev('20:00', 'session.created', { session: 'ARCH1', role: 'arch' }),
    ev('20:01', 'job.opened', { pr: 1, module: 'm1' }), ev('20:02', 'job.merged', { pr: 1 })]);
  assert.deepEqual(Object.keys(late.notices_owed), ['1']);
  assert.deepEqual(fold([...[mods(1, 1), ev('20:01', 'job.opened', { pr: 1, module: 'm1' }), ev('20:02', 'job.merged', { pr: 1 })], ev('20:03', 'job.kind', { pr: 1, kind: 'conversion' })]).notices_owed, {});
  // the job row no longer carries notify_done (the field-bag write nothing reads)
  assert.equal('notify_done' in late.jobs['1'], false);
});

test('next and plan progress read build_state: needs-conversion is the waiting conversion; a drop leaves an in-flight conversion in hand', () => {
  const conv = ev('20:00', 'charter.set', { words: 'conversions only', kind: 'conversions-only' });
  const s = fold([mods(4, 1), conv, ev('20:01', 'job.opened', { pr: 2, module: 'm2' })]);
  assert.deepEqual([s.modules.m2.build_state, next(s, { now: NOW }).next], ['in-progress', { module: 'm3', kind: 'conversion' }]);
  // v12: a tranche drop reverts only a conversion that had merged — m1's (converted) reverts; m2's in-flight conversion stands
  const d = fold([mods(4, 1), conv, ev('20:01', 'job.opened', { pr: 2, module: 'm2' }), ev('20:02', 'tranche.dropped', { tranche: 't1' })]);
  assert.deepEqual([d.modules.m1.build_state, d.modules.m2.build_state], ['needs-conversion', 'in-progress']);
  assert.deepEqual(next(d, { now: NOW }).next, { module: 'm1', kind: 'conversion' });
  assert.deepEqual(planProgress(d), { purpose: null, kind: 'conversions-only', total: 4, converted: 0, in_progress: 1, blocked: 0, not_started: 3 });
  // first-n: done once its modules are past needs-conversion with nothing in hand
  const fn = (evs) => next(fold([mods(4, 0), ev('20:00', 'charter.set', { words: 'first 1', kind: 'first-n', n: 1 }), ...evs]), { now: NOW });
  assert.deepEqual(fn([]).next, { module: 'm1', kind: 'conversion' });
  assert.match(fn([ev('20:01', 'job.opened', { pr: 1, module: 'm1' })]).why, /no conversion is waiting/);
  assert.match(fn([ev('20:01', 'job.opened', { pr: 1, module: 'm1' }), ev('20:02', 'job.merged', { pr: 1 })]).why, /charter is done/);
});

test('v12: a module first declared after its job opened seeds its machine from that job (tracked, not stranded idle)', () => {
  const s = fold([
    ordinaryCharter,
    ev('20:01', 'job.opened', { pr: 1, module: 'mNew' }), ev('20:02', 'job.tests', { pr: 1, passed: true }),
    ev('20:03', 'job.opened', { pr: 2, module: 'mBlk' }), ev('20:04', 'job.blocked', { pr: 2, by: 'mNew' }),
    ev('20:05', 'module.declared', { modules: [{ name: 'mNew', uses: [] }, { name: 'mBlk', uses: ['mNew'] }] }), // a push's partial refresh
  ]);
  assert.deepEqual([s.modules.mNew.build_state, s.modules.mBlk.build_state], ['ready-to-merge', 'blocked-provider']);
  const r = mergeQueue(s, { now: NOW }).ready.find((x) => x.pr === 1);
  assert.deepEqual([r.tracked, r.verdict], [true, 'merges']);
  // its merge then freezes it and ends the dependent's block, as for a module declared first
  const m = fold([...[ordinaryCharter, ev('20:01', 'job.opened', { pr: 1, module: 'mNew' }), ev('20:02', 'job.tests', { pr: 1, passed: true }),
    ev('20:03', 'job.opened', { pr: 2, module: 'mBlk' }), ev('20:04', 'job.blocked', { pr: 2, by: 'mNew' }),
    ev('20:05', 'module.declared', { modules: [{ name: 'mNew', uses: [] }, { name: 'mBlk', uses: ['mNew'] }] })], ev('20:06', 'job.merged', { pr: 1 })]);
  assert.deepEqual([m.modules.mNew.build_state, m.modules.mBlk.build_state, m.modules.mNew.converted], ['merged-frozen', 'in-progress', true]);
});

// PR 7: the tool interface's two sources — what depends on what, and what has happened.
test('depends: a module\'s providers and users with their build states and open jobs, the merge its job waits on, and what it holds', () => {
  // m1 <- m2 <- m3 (each uses the one before); m1's job is open, m2's job passed and waits for it
  const s = fold([mods(3, 3), ordinaryCharter,
    ev('20:01', 'job.opened', { pr: 1, module: 'm1' }),
    ev('20:02', 'job.opened', { pr: 2, module: 'm2' }), ev('20:03', 'job.tests', { pr: 2, passed: true })]);
  const d2 = depends(s, { module: 'm2', now: NOW });
  assert.deepEqual([d2.declared, d2.build_state, d2.order, d2.job.pr, d2.job.ready], [true, 'ready-to-merge', 2, 2, true]);
  assert.deepEqual(d2.merge, { verdict: 'waits', holders: ['m1'], uses_known: true });
  assert.deepEqual(d2.providers.map((p) => [p.module, p.build_state, p.job && p.job.pr]), [['m1', 'in-progress', 1]]);
  assert.deepEqual(d2.users.map((u) => [u.module, u.build_state, u.job]), [['m3', 'needs-work', null]]);
  const d1 = depends(s, { module: 'm1', now: NOW });
  assert.deepEqual([d1.providers, d1.users.map((u) => u.module), d1.holds], [[], ['m2'], [{ module: 'm2', pr: 2 }]]);
  assert.equal(d1.merge, null, 'its job has not passed: it is in no merge row');
  // undeclared: cannot be placed (fail-safe — the tool says "cannot say")
  const u = depends(s, { module: 'nope', now: NOW });
  assert.deepEqual([u.declared, u.providers, u.users, u.job], [false, [], [], null]);
  assert.equal(depends(s, {}).declared, false);
  // held-flaw: the design question with ARCH is dated from the transition that sent it
  const own = (at) => ev(at, 'job.tests', { pr: 3, passed: false, cause: 'own-instability' });
  const h = fold([mods(3, 3), ordinaryCharter, ev('20:01', 'job.opened', { pr: 3, module: 'm3' }), own('20:02'), own('20:03'), own('20:04')]);
  const d3 = depends(h, { module: 'm3', now: NOW });
  assert.deepEqual([d3.build_state, d3.design_question_at, d3.job.held], ['held-flaw', '2026-11-26T20:04:00.000Z', true]);
});

test('happened: lifecycle and recorded transitions newest first, one entry each, with effects/flags; since and limit bound it', () => {
  const s = fold([mods(2, 2), ordinaryCharter,
    ev('20:01', 'job.opened', { pr: 1, module: 'm1' }), ev('20:02', 'job.tests', { pr: 1, passed: false }),
    ev('20:03', 'job.tests', { pr: 1, passed: true }), ev('20:04', 'job.merged', { pr: 1 }),
    ev('20:05', 'job.closed', { pr: 1 })]); // a close after the merge: flagged, the merge stands
  const h = happened(s, {});
  assert.deepEqual(h.events.map((e) => e.what), ['job.closed', 'merged', 'passed', 'failed', 'opened']);
  assert.deepEqual(h.events[0].flags, ['contradictory-terminal']);
  assert.ok(h.events[1].effects.includes('freeze-frontier'), JSON.stringify(h.events[1]));
  assert.equal(h.events[3].cause, 'unknown');
  assert.equal(h.events.filter((e) => e.what === 'job.merged').length, 0, 'the merge and its transition are one entry');
  const since = happened(s, { since: '2026-11-26T20:03:00.000Z', limit: 2 });
  assert.deepEqual([since.total, since.events.length, since.more, since.events.map((e) => e.what)], [3, 2, 1, ['job.closed', 'merged']]);
  assert.deepEqual(happened(fold([]), {}).events, []);
});
