// The purposes and controls on the new store (tool/lib/build/controls.mjs), against the store on workerd.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { failure, product, startStore } from './build-records-helpers.mjs';
import * as C from '../lib/build/controls.mjs';

let s;
before(async () => { s = await startStore(); });
after(() => s.stop());

const file = (v) => { const f = join(mkdtempSync(join(tmpdir(), 'p4-ctl-')), 'f.json'); writeFileSync(f, JSON.stringify(v)); return f; };
const recorder = (calls) => () => { calls.push('recordUnrecorded'); };

test('design "A full round", R4: plan set and plan advance record unrecorded merges first; the step to a purpose that sends notices after one that sent none tells every converted module and names the open jobs told', async () => {
  const p = await product(s);
  const calls = [];
  p.ctx.recordUnrecorded = recorder(calls);
  C.planSetCmd(p.ctx, { from: file([{ kind: 'conversions-only', notices: 'none' }, { kind: 'ordinary' }]) });
  assert.deepEqual(calls, ['recordUnrecorded']);
  const st = await s.get(p.name, '/settings');
  assert.deepEqual(st.purposes.map((x) => [x.kind, x.notices, x.current]), [['conversions-only', false, true], ['ordinary', true, false]]);
  await s.post(p.name, '/job/open', { pr: '7', module: 'orders', kind: 'ordinary' });
  C.planAdvanceCmd(p.ctx, {});
  assert.deepEqual(calls, ['recordUnrecorded', 'recordUnrecorded'], 'recorded before the advance');
  assert.match(p.out.join('\n'), /a full round begins[\s\S]*told: pull request 7 \(orders\)/);
  const dates = await s.get(p.name, '/module', { name: 'dates' });
  assert.equal(dates.notices[0].provider, '', 'a whole-module notice');
  // past the last purpose, the default stands; a further advance changes nothing
  C.planAdvanceCmd(p.ctx, {});
  assert.deepEqual((await s.get(p.name, '/settings')).current, { place: null, kind: 'default', focus: null, notices: true });
  C.planAdvanceCmd(p.ctx, {});
  assert.match(p.out.at(-1), /default purpose stands/);
});

test('R27, round-stop decision: plan advance under a scheduled stop at the end of the purpose sets the stop and does not advance', async () => {
  const p = await product(s);
  p.ctx.recordUnrecorded = () => {};
  C.planSetCmd(p.ctx, { from: file([{ kind: 'ordinary' }, { kind: 'ordinary', n: 1 }]) });
  await s.post(p.name, '/stop/scheduled', { at: 'purpose', words: 'stop after this purpose' });
  C.planAdvanceCmd(p.ctx, {});
  const st = await s.get(p.name, '/settings');
  assert.equal(st.stop.stopped, true);
  assert.equal(st.stop.words, 'stop after this purpose');
  assert.equal(st.scheduled, null);
  assert.equal(st.current.place, 0, 'not advanced');
});

test('R27, round-stop decision: round open fires a scheduled stop at the end of the round instead of opening; else it opens the next', async () => {
  const p = await product(s);
  C.roundOpenCmd(p.ctx, {});
  assert.equal((await s.get(p.name, '/settings')).round.number, 2);
  await s.post(p.name, '/stop/scheduled', { at: 'round', words: 'stop after round 2' });
  C.roundOpenCmd(p.ctx, {});
  const st = await s.get(p.name, '/settings');
  assert.equal(st.round.number, 2, 'not opened');
  assert.equal(st.stop.stopped, true);
  C.roundOpenCmd(p.ctx, { tranche: 't2' });
  assert.deepEqual([(await s.get(p.name, '/settings')).round.tranche, (await s.get(p.name, '/settings')).round.number], ['t2', 1]);
});

test('design section 2 requirements, build text 5: scope widen replaces the requirement rows from the requirements files at the shared tip', async () => {
  const p = await product(s, { fill: { round: { tranche: 't1', number: 1, scope: { tranche: 't1', holds: ['dates'] } } } });
  assert.deepEqual((await s.get(p.name, '/module', { name: 'orders' })).requirements, []);
  C.scopeWidenCmd(p.ctx, { modules: 'orders R2' });
  assert.deepEqual((await s.get(p.name, '/module', { name: 'orders' })).requirements, ['R2']);
  assert.deepEqual((await s.get(p.name, '/plan')).hand_out, ['orders']);
});

test('R7: a flaw is recorded once, set aside by ARCH it stops being work; the design question is settled', async () => {
  const p = await product(s);
  C.flawCmd(p.ctx, { module: 'orders', words: 'a leap day is refused' });
  C.flawCmd(p.ctx, { module: 'orders', words: 'a leap day is refused' });
  assert.match(p.out.join('\n'), /holds that flaw already/);
  assert.deepEqual((await s.get(p.name, '/plan')).hand_out, ['orders']);
  const id = (await s.get(p.name, '/module', { name: 'orders' })).flaws[0].id;
  C.flawAsideCmd(p.ctx, String(id));
  assert.deepEqual((await s.get(p.name, '/plan')).hand_out, []);
  C.questionSettleCmd(p.ctx, 'orders');
  assert.match(p.out.join('\n'), /no failed runs counted/);
});

test('R41: a dead check session is archived through sessions; the notice rows it held wait again', async () => {
  const p = await product(s, { settle: false });
  await s.post(p.name, '/session', { id: 'check-1', role: 'check' });
  const t = await s.post(p.name, '/check/take', { session: 'check-1' });
  assert.equal(t.module, 'dates');
  C.sessionsCmd(p.ctx, { from: file([{ id: 'check-1', status: 'archived' }, { id: 'sw', role: 'walk', status: 'running' }]) });
  assert.equal((await s.get(p.name, '/module', { name: 'dates' })).held, null);
  assert.deepEqual((await s.get(p.name, '/statuses')).counts.walk_sessions, 1);
  assert.equal((await s.get(p.name, '/statuses')).counts.check_sessions, 0);
});

test('R38: the pacer\'s push lease, write lease and statuses over the new store', async () => {
  const p = await product(s);
  const cfg = { state: { url: s.url, product: p.name } };
  for (let i = 0; i < 6; i++) assert.equal(C.pushLease(cfg, 'o/product', 'job').go, true);
  assert.equal(C.pushLease(cfg, 'o/product', 'job').go, false, 'six pushes in any 63.2 s');
  assert.equal(C.writeLease(cfg, 'job').go, true);
  assert.equal(C.statuses(cfg).counts.open_jobs, 0);
  assert.equal(C.stopped(cfg), false);
  p.ctx.role = 'arch';
  C.poolReserveCmd(p.ctx, { _: ['10'] });
  C.poolCmd(p.ctx, {});
  assert.match(p.out.join('\n'), /whose reserve is 10/);
});

test('design section 6: words and charter set have no home in the store, and say so', async () => {
  const p = await product(s);
  assert.match(failure(() => C.wordsCmd(p.ctx, { _: ['Decision: x'] })), /decision record/);
  assert.match(failure(() => C.charterSetCmd(p.ctx, {})), /plan set/);
  assert.match(failure(() => C.planAdvanceCmd(p.ctx, { to: 3 })), /one purpose at a time/);
});

test('design "A full round": with no stand-in, plan set records the merges of the shared code not yet recorded first, through merge.mjs', async () => {
  const p = await product(s);
  const { pushShared } = await import('./build-records-helpers.mjs');
  const sha = pushShared(p.root, { 'process/modules/orders.md': 'Length: 8 lines.\n\n# orders\n\nNext number: 3\n\n- **R1** [met] one\n- **R2** [met] two\n' }, 'Merge pull request 8');
  C.planSetCmd(p.ctx, { from: file([{ kind: 'ordinary' }]) });
  assert.equal((await s.get(p.name, '/settings')).commit, sha, 'the merge is recorded before the purposes are set');
  assert.equal((await s.get(p.name, '/settings')).purposes.length, 1);
});

test('design section 5: the round\'s walks are in the store alone: a walk recorded, then recorded without flaws', async () => {
  const p = await product(s);
  C.setWalk(p.ctx, 'internal', false);
  C.setWalk(p.ctx, 'internal', true);
  assert.deepEqual(C.roundWalks(p.ctx), [{ name: 'internal', clean: true }]);
});
