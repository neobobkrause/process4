// The purposes and controls on the new store (tool/lib/build/controls.mjs), against the store on workerd.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { failure, product, startStore, openJob } from './build-records-helpers.mjs';
import * as C from '../lib/build/controls.mjs';

let s;
before(async () => { s = await startStore(); });
after(() => s.stop());

const file = (v) => { const f = join(mkdtempSync(join(tmpdir(), 'p4-ctl-')), 'f.json'); writeFileSync(f, JSON.stringify(v)); return f; };

test('design "A full round", R4: plan set and plan advance record unrecorded merges first; the step to a purpose that sends notices after one that sent none tells every converted module and names the open jobs told', async () => {
  const p = await product(s);
  C.planSetCmd(p.ctx, { from: file([{ name: 'convert all', kind: 'conversions-only', work: ['conversion', 'requirement'], notices: 'none', condition: 'every module converted' }, { name: 'the rest', kind: 'ordinary' }]) });
  const st = await s.get(p.name, '/settings');
  assert.deepEqual(st.purposes.map((x) => [x.name, x.kind, x.condition, x.notices, x.current]), [['convert all', 'conversions-only', 'every module converted', false, true], ['the rest', 'ordinary', null, true, false]]);
  C.planCmd(p.ctx);
  assert.match(p.out.join('\n'), /> 1\. convert all: conversions-only \{"work":\["conversion","requirement"\]\}, sends no notices; condition: every module converted/);
  // the purpose's focus allows requirement work too, so orders' job opens on its work (requirement 2)
  await openJob(s, p.name, { pr: '7', module: 'orders', kind: 'ordinary' });
  C.planAdvanceCmd(p.ctx, {});
  assert.match(p.out.join('\n'), /a full round begins[\s\S]*told: pull request 7 \(orders\)/);
  const dates = await s.get(p.name, '/module', { name: 'dates' });
  assert.equal(dates.notices[0].provider, '', 'a whole-module notice');
  // past the last purpose, the default stands; a further advance changes nothing
  C.planAdvanceCmd(p.ctx, {});
  assert.match(p.out.at(-1), /^left purpose 2; current: the default purpose \(default, sends notices\)$|^left purpose 2; current: the default purpose \(default\)$/);
  assert.deepEqual((await s.get(p.name, '/settings')).current, { place: null, name: null, kind: 'default', focus: null, condition: null, notices: true });
  C.planAdvanceCmd(p.ctx, {});
  assert.match(p.out.at(-1), /default purpose stands/);
});

test('R27, round-stop decision: plan advance under a scheduled stop at the end of the purpose sets the stop and does not advance', async () => {
  const p = await product(s);
  C.planSetCmd(p.ctx, { from: file([{ name: 'a', kind: 'ordinary' }, { name: 'b', kind: 'ordinary', n: 1 }]) });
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
  assert.match(failure(() => C.roundOpenCmd(p.ctx, { tranche: 't2' })), /stop stands/, 'a tranche is not opened while the stop stands');
  await s.post(p.name, '/stop', { stopped: false, words: 'go on' });
  C.roundOpenCmd(p.ctx, { tranche: 't2' });
  assert.match(p.out.at(-1), /holds main already: nothing to take in/);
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

test('process/decisions/write-budget.md ("ARCH sees the pool (p4 pool: used, by whom, what remains)"): pool prints the hour\'s writes by the role that made them', async () => {
  const p = await product(s);
  const cfg = { state: { url: s.url, product: p.name } };
  for (const role of ['job', 'job', 'arch']) assert.equal(C.writeLease(cfg, role).go, true);
  C.poolCmd(p.ctx, {});
  const out = p.out.join('\n');
  assert.match(out, /the hour: 3 used/);
  assert.match(out, /the hour by role: job 2, arch 1/);
});

test('R4: plan advance moves one purpose at a time (audit 51: a removed flag gets no refusal of its own); a purpose names its name', async () => {
  const p = await product(s);
  C.planSetCmd(p.ctx, { from: file([{ name: 'a', kind: 'ordinary' }, { name: 'b', kind: 'ordinary' }, { name: 'c', kind: 'ordinary' }]) });
  assert.equal(C.planAdvanceCmd(p.ctx, { to: 3 }), 0);
  assert.equal((await s.get(p.name, '/settings')).current.name, 'b');
  assert.match(failure(() => C.planSetCmd(p.ctx, { from: file([{ kind: 'ordinary' }]) })), /names its name/);
});

test('design "A full round": with no stand-in, plan set records the merges of the shared code not yet recorded first, through merge.mjs', async () => {
  const p = await product(s);
  const { pushShared } = await import('./build-records-helpers.mjs');
  const sha = pushShared(p.root, { 'process/modules/orders.md': 'Length: 8 lines.\n\n# orders\n\nNext number: 3\n\n- **R1** [met] one\n- **R2** [met] two\n' }, 'Merge pull request 8');
  C.planSetCmd(p.ctx, { from: file([{ name: 'all', kind: 'ordinary' }]) });
  assert.equal((await s.get(p.name, '/settings')).commit, sha, 'the merge is recorded before the purposes are set');
  assert.equal((await s.get(p.name, '/settings')).purposes.length, 1);
});

test('audit 42, 58, R8 ("Eight slots unless you say otherwise"; the glossary: "You set the number"): slots only reads; the number comes from the coordinator\'s slot-number note on his word', async () => {
  const p = await product(s);
  C.slotsCmd(p.ctx, { _: ['3'] });
  assert.equal((await s.get(p.name, '/settings')).slots, 8, 'no setter: the number is not changed');
  assert.match(p.out.join('\n'), /"number": 8/);
});

test('audit 38, R8 ("Running jobs, walks and check sessions stay within the number"): sessions --from takes a walking session\'s role from its title "<product> walk #<n>", as a real listing gives it', async () => {
  const p = await product(s);
  C.sessionsCmd(p.ctx, { from: file([{ id: 'session_W1', title: 'o/product walk #1', status: 'running' }]) });
  assert.match(p.out.at(-1), /sessions: 1 recorded/);
  assert.equal((await s.get(p.name, '/slots')).walks, 1);
});

test('audit 92, R27 (a stop "at the end of ... a purpose"): a stop scheduled for the end of a named purpose fires only when that purpose is left', async () => {
  const p = await product(s);
  C.planSetCmd(p.ctx, { from: file([{ name: 'a', kind: 'ordinary' }, { name: 'b', kind: 'ordinary' }, { name: 'c', kind: 'ordinary' }]) });
  await s.post(p.name, '/stop/scheduled', { at: 'purpose', words: 'stop at the end of b', purpose: 'b' });
  C.planAdvanceCmd(p.ctx, {});
  let st = await s.get(p.name, '/settings');
  assert.deepEqual([st.current.name, !!st.stop?.stopped], ['b', false], 'leaving a, the stop named for b does not fire');
  C.planAdvanceCmd(p.ctx, {});
  st = await s.get(p.name, '/settings');
  assert.deepEqual([st.current.name, st.stop.stopped, st.stop.words, st.scheduled], ['b', true, 'stop at the end of b', null], 'leaving b, it fires and b stays current');
});

test('audit 16, R33 ("a message received twice is recognised ... and applied once"), design section 2 conversion reports: report take reads the report, prints it, then deletes the report it read: an answer lost on the way loses no report; run again, none waits', async () => {
  const { spawnSync } = await import('node:child_process');
  const { fileURLToPath } = await import('node:url');
  const { Fail } = await import('../lib/util.mjs');
  const child = fileURLToPath(new URL('../../service/lib/sync-call.mjs', import.meta.url));
  const p = await product(s);
  await s.post(p.name, '/report', { module: 'orders', text: '{ "converted": { "S1": 2 } }' });
  // the store does the deletion, and its answer is lost on the way back
  p.ctx.storeTransport = ({ method, path, body }) => {
    const out = JSON.parse(spawnSync(process.execPath, [child], { input: JSON.stringify({ url: s.url + path, key: s.keys.writer, method, body, timeoutMs: 30000 }), encoding: 'utf8' }).stdout);
    if (method === 'POST' && path.endsWith('/report/take')) { const e = new Fail('the store did not answer POST /report/take'); e.unreachable = true; throw e; }
    return out.body;
  };
  try { C.reportTakeCmd(p.ctx, 'orders'); } catch { /* the lost answer fails the command */ }
  delete p.ctx.storeTransport;
  C.reportTakeCmd(p.ctx, 'orders');
  assert.match(p.out.join('\n'), /"S1": 2/, 'the report was printed before its deletion was asked for');
  assert.deepEqual((await s.get(p.name, '/reports')).modules, []);
  assert.match(p.out.at(-1), /no conversion report of orders waits/);
});
