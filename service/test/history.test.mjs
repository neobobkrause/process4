// The bounded versioning window (build-plan redesign PR 10, v14): the three change-questions answered from s.history — why a
// module re-entered the plan, what moved since the last round, what a merge told whom — its retention, and its rebuild from the
// log (the window is derived; the log is never pruned).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fold, apply, initial } from '../src/reducer.mjs';
import { why, moved, told, ROUND_MOVES_CAP, WHY_CAUSES_CAP, MERGES_CAP } from '../src/history.mjs';
import { ledger, dashboard } from '../src/views.mjs';

let seq = 0;
const at = (hm) => `2026-12-06T${hm}:00.000Z`;
const ev = (hm, kind, body) => ({ seq: ++seq, at: at(hm), kind, body, actor: null });
const roundRec = (hm, tranche, round, finished = []) => ev(hm, 'record.put', { key: 'round', data: { data: { tranche, round, since: at(hm), modules: finished.map((module) => ({ module, state: 'finished' })) }, words: '' } });
const declare = ev('08:00', 'module.declared', { modules: [
  { name: 'm1', order: 1, converted: true, uses: [] },
  { name: 'm2', order: 2, converted: true, uses: ['m1'] },
  { name: 'm3', order: 3, converted: true, uses: ['m1'] },
] });
const charter = ev('08:01', 'charter.set', { words: 'every kind', kind: 'ordinary' });

// Round 1 settles everything; m1 re-enters on a requirement change, merges (freezing the frontier at m1) and tells m2 and m3;
// a walk flaw and an evolved test then park m1's re-entry for the next round; m2 answers its notice with a pass, m3 does not.
const story = () => [
  declare, charter,
  roundRec('09:00', 't1', 1, ['m1', 'm2', 'm3']),
  ev('09:10', 'requirement.changed', { module: 'm1', req: 'R7 dates are ISO' }),
  ev('09:11', 'job.opened', { pr: 1, module: 'm1' }),
  ev('09:12', 'job.tests', { pr: 1, passed: true }),
  ev('09:13', 'job.merged', { pr: 1 }),
  ev('09:14', 'notice.arrived', { module: 'm2', provider: 'm1', pr: 1, items: ['parseDay'], places: ['src/m2/a.ts:4'] }),
  ev('09:14', 'notice.arrived', { module: 'm3', provider: 'm1', pr: 1, items: ['parseDay', 'MAX'], places: [] }),
  ev('09:15', 'notify.done', { pr: 1 }),
  ev('09:16', 'walk.flaw', { module: 'm1', flaw: 'off by one', link: 'issue 9' }),
  ev('09:17', 'test.evolved', { module: 'm1' }),
  ev('09:20', 'job.opened', { pr: 2, module: 'm2' }),
  ev('09:21', 'job.tests', { pr: 2, passed: true }),
];

test('why: a re-entry straight into the plan names its signal; a parked one gathers its signals and enters at the boundary', () => {
  const s = fold(story());
  const w2 = why(s, { module: 'm2' });
  assert.deepEqual([w2.declared, w2.reentry.status, w2.reentry.from, w2.reentry.to, w2.reentry.by, w2.reentry.entered_at], [true, 'entered', 'settled', 'needs-work', 'notice.arrived', at('09:14')]);
  assert.deepEqual(w2.reentry.causes.map((c) => [c.kind, c.provider, c.pr, c.items]), [['notice.arrived', 'm1', 1, ['parseDay']]]);
  // m1: entered on the requirement change, then merged; the walk flaw and the evolved test after its merge are parked
  const p = why(s, { module: 'm1' });
  assert.deepEqual([p.build_state, p.reentry_pending, p.reentry.status, p.reentry.from, p.reentry.parked_at], ['merged-frozen', true, 'pending', 'merged-frozen', at('09:16')]);
  assert.deepEqual(p.reentry.causes.map((c) => c.kind), ['test.evolved', 'walk.flaw'], 'newest first');
  assert.deepEqual([p.reentry.causes[1].flaw, p.reentry.causes[1].link], ['off by one', 'issue 9']);
  // the next round boundary takes the parked re-entry into the plan, with the signals that parked it
  const s2 = fold([...story(), roundRec('10:00', 't1', 2)]);
  const e = why(s2, { module: 'm1' });
  assert.deepEqual([e.build_state, e.reentry.status, e.reentry.by, e.reentry.entered_at, e.reentry.to, e.reentry.round], ['needs-work', 'entered', 'round.advanced', at('10:00'), 'needs-work', { tranche: 't1', round: 2 }]);
  assert.deepEqual(e.reentry.causes.map((c) => c.kind), ['test.evolved', 'walk.flaw']);
  // a requirement change re-entering a settled module directly
  const r = why(fold([declare, charter, roundRec('09:00', 't1', 1, ['m1', 'm2', 'm3']), ev('09:10', 'requirement.changed', { module: 'm3', req: 'R1' })]), { module: 'm3' });
  assert.deepEqual([r.reentry.status, r.reentry.causes[0].kind, r.reentry.causes[0].req], ['entered', 'requirement.changed', 'R1']);
  // never re-entered, and undeclared
  assert.equal(why(fold([declare]), { module: 'm1' }).reentry, null);
  assert.deepEqual([why(s, { module: 'zz' }).declared, why(s, {}).declared], [false, false]);
});

test('why: a merged module the round cannot prove done re-enters with the hold named; a drop re-enters as a revert', () => {
  const s = fold([declare, charter, ev('09:00', 'job.opened', { pr: 1, module: 'm1' }), ev('09:01', 'job.merged', { pr: 1 }), roundRec('10:00', 't1', 1)]);
  const w = why(s, { module: 'm1' }).reentry;
  assert.deepEqual([w.status, w.from, w.to, w.by, w.causes[0].hold], ['entered', 'merged-frozen', 'needs-work', 'round.advanced', 'done-unproven']);
  const d = fold([declare, charter, roundRec('09:00', 't1', 1, ['m1']), ev('09:30', 'tranche.dropped', { tranche: 't1' })]);
  const x = why(d, { module: 'm1' }).reentry;
  assert.deepEqual([x.from, x.to, x.causes[0].kind, x.causes[0].tranche], ['settled', 'needs-conversion', 'tranche.dropped', 't1']);
});

test('moved: the current round\'s build_state moves per module, newest first; a named round; the boundary\'s own moves', () => {
  const s = fold(story());
  const m = moved(s, {});
  assert.deepEqual([m.found, m.tranche, m.round, m.since, m.current, m.aged], [true, 't1', 1, at('09:00'), true, 0]);
  const m1 = m.modules.find((x) => x.module === 'm1');
  assert.deepEqual([m1.from, m1.to, m1.parked], ['needs-work', 'merged-frozen', true]); // from the boundary's settling on
  assert.deepEqual(m1.kinds, ['round.advanced', 'requirement.changed', 'job.opened', 'job.tests', 'job.merged', 'walk.flaw']);
  assert.ok(m.moves.some((x) => x.module === 'm3' && x.from === 'needs-work' && x.to === 'settled' && x.kind === 'round.advanced'), 'the boundary\'s resolutions are the new round\'s first moves');
  assert.deepEqual(m.moves[0], { at: at('09:21'), seq: m.moves[0].seq, module: 'm2', from: 'in-progress', to: 'ready-to-merge', kind: 'job.tests', pr: 2 });
  assert.equal(m.moves.filter((x) => x.parked).length, 1, 'the second parked signal is a cause, not another move');
  // limit bounds the list; the total is given
  const lim = moved(s, { limit: 3 });
  assert.deepEqual([lim.moves.length, lim.more, lim.total], [3, m.total - 3, m.total]);
  // a later round: the current window is round 2; round 1 is still kept and can be named
  const s2 = fold([...story(), roundRec('10:00', 't1', 2)]);
  const c = moved(s2, {});
  assert.deepEqual([c.round, c.modules.find((x) => x.module === 'm1').to], [2, 'needs-work']);
  assert.deepEqual([moved(s2, { round: 1 }).found, moved(s2, { round: 1 }).current, moved(s2, { round: 1 }).total], [true, false, m.total]);
  // nothing recorded yet
  assert.equal(moved(fold([]), {}).found, false);
});

test('told: a merge\'s fan-out — each user, its items and places, its state when told, and whether it answered', () => {
  const t = told(fold(story()), { pr: 1 });
  assert.deepEqual([t.found, t.module, t.kind, t.at, t.tranche, t.round, t.owed, t.done_at, t.answered], [true, 'm1', 'ordinary', at('09:13'), 't1', 1, false, at('09:15'), 1]);
  const u = Object.fromEntries(t.told.map((x) => [x.module, x]));
  assert.deepEqual([u.m2.items, u.m2.places, u.m2.state, u.m2.answered], [['parseDay'], ['src/m2/a.ts:4'], 'settled', { at: at('09:21'), by: 'pass', pr: 2 }]);
  assert.deepEqual([u.m3.items, u.m3.answered], [['parseDay', 'MAX'], null]);
  // a nothing-to-change close answers too
  const s = fold([...story(), ev('09:30', 'job.opened', { pr: 3, module: 'm3' }), ev('09:31', 'job.closed', { pr: 3, nothing_to_change: true })]);
  assert.deepEqual(told(s, { pr: 1 }).told.find((x) => x.module === 'm3').answered, { at: at('09:31'), by: 'nothing-to-change', pr: 3 });
  // a conversion merge tells nobody; an unmerged pr and an unknown one are said plainly
  const c = fold([declare, charter, ev('09:00', 'job.opened', { pr: 5, module: 'm2', kind: 'conversion' }), ev('09:01', 'job.merged', { pr: 5 }), ev('09:02', 'job.opened', { pr: 6, module: 'm3' })]);
  assert.deepEqual([told(c, { pr: 5 }).found, told(c, { pr: 5 }).kind, told(c, { pr: 5 }).told], [true, 'conversion', []]);
  assert.match(told(c, { pr: 6 }).why, /has not merged \(open\)/);
  assert.match(told(c, { pr: 99 }).why, /knows no pull request 99/);
  assert.equal(told(c, {}).found, false);
});

test('retention: rounds older than the previous age out; a new tranche ages out the old merges (not one still owed); caps hold', () => {
  const s = fold([...story(), ev('09:40', 'job.opened', { pr: 7, module: 'm3' }), ev('09:41', 'job.tests', { pr: 7, passed: true }), ev('09:42', 'job.merged', { pr: 7 }),
    roundRec('10:00', 't1', 2), roundRec('11:00', 't1', 3)]);
  assert.deepEqual(s.history.rounds.map((w) => w.round), [2, 3]);
  const gone = moved(s, { round: 1 });
  assert.deepEqual([gone.found, gone.kept.map((k) => k.round)], [false, [2, 3]]);
  assert.match(gone.why, /not in the window/);
  assert.equal(told(s, { pr: 1 }).found, true, 'the same tranche keeps its merges');
  const t2 = fold([...story(), ev('09:40', 'job.opened', { pr: 7, module: 'm3' }), ev('09:41', 'job.tests', { pr: 7, passed: true }), ev('09:42', 'job.merged', { pr: 7 }), roundRec('12:00', 't2', 1)]);
  const old = told(t2, { pr: 1 });
  // (the merge's job row went once nothing was owed on it: reducer.mjs release)
  assert.deepEqual([old.found, old.job], [false, null]);
  assert.deepEqual([told(t2, { pr: 7 }).found, told(t2, { pr: 7 }).owed], [true, true], 'a merge whose fan-out is still owed stays');
  // why keeps each module's latest re-entry and its newest causes only
  const many = fold([declare, charter, ev('09:00', 'job.opened', { pr: 1, module: 'm1' }), ev('09:01', 'job.merged', { pr: 1 }),
    ...Array.from({ length: WHY_CAUSES_CAP + 3 }, (_, i) => ev('09:02', 'walk.flaw', { module: 'm1', flaw: `f${i}` }))]);
  const w = why(many, { module: 'm1' }).reentry;
  assert.deepEqual([w.causes.length, w.more, w.causes[0].flaw], [WHY_CAUSES_CAP, 3, `f${WHY_CAUSES_CAP + 2}`]);
  // a round keeps its newest ROUND_MOVES_CAP moves, the rest counted
  const churn = [declare, charter, roundRec('09:00', 't1', 1)];
  for (let i = 0; i < ROUND_MOVES_CAP / 2 + 50; i++) churn.push(ev('09:10', 'job.opened', { pr: 100 + i, module: 'm1' }), ev('09:10', 'job.closed', { pr: 100 + i }));
  const cm = moved(fold(churn), { limit: 5 });
  assert.deepEqual([cm.total, cm.aged, cm.moves.length], [ROUND_MOVES_CAP, (ROUND_MOVES_CAP / 2 + 50) * 2 - ROUND_MOVES_CAP, 5]);
  // the merges kept are capped, the oldest aging out
  const ms = [];
  for (let i = 0; i < MERGES_CAP + 5; i++) ms.push(ev('09:10', 'job.opened', { pr: 1000 + i, module: 'mx' }), ev(`09:${String(11 + Math.floor(i / 10)).padStart(2, '0')}`, 'job.merged', { pr: 1000 + i }));
  const mm = fold(ms);
  assert.equal(Object.keys(mm.history.merges).length, MERGES_CAP);
  assert.equal(told(mm, { pr: 1000 }).found, false);
  assert.equal(told(mm, { pr: 1000 + MERGES_CAP + 4 }).found, true);
});

test('a refold from the log rebuilds the same window; a snapshot plus its tail folds to it too; other views are unchanged', () => {
  const events = [...story(), roundRec('10:00', 't1', 2), ev('10:05', 'requirement.changed', { module: 'm3', req: 'R2' })];
  const a = fold(events);
  const b = fold(events);
  assert.deepEqual(a.history, b.history);
  // the object's path: a snapshot (JSON) at some seq, then the tail applied to it
  const snap = JSON.parse(JSON.stringify(fold(events.slice(0, 9))));
  for (const e of events.slice(9)) apply(snap, e);
  assert.deepEqual(JSON.parse(JSON.stringify(snap.history)), JSON.parse(JSON.stringify(a.history)));
  assert.deepEqual(Object.keys(initial().history).sort(), ['merges', 'rounds', 'why']);
  // the ledger gains the store's round window (additive); the dashboard falls back to it where the record marks no start
  const l = ledger(a, { now: at('12:00') });
  assert.deepEqual(l.round, { tranche: 't1', round: 2, since: at('10:00'), merged: 0, closed: 0 });
  assert.equal(ledger(fold([declare]), {}).round, null);
  const d = dashboard(a, { now: at('12:00'), round: { round: 2 } });
  assert.deepEqual([d.jobs.window, d.jobs.since, d.tranche, d.round], ['round', at('10:00'), 't1', 2]);
});
