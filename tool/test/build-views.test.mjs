// What the roles and the owner read, on the new store (tool/lib/build/views.mjs), against the store on workerd.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { product, startStore, openJob } from './build-records-helpers.mjs';
import * as V from '../lib/build/views.mjs';
import { storeFor } from '../lib/store.mjs';

let s;
before(async () => { s = await startStore(); });
after(() => s.stop());

test('R42, R43: dashboard prints the store\'s dashboard; --html renders the panel from it, the stop shown halted', async () => {
  const p = await product(s);
  await s.post(p.name, '/stop', { stopped: true, words: 'Instruction: stop.' });
  V.dashboardCmd(p.ctx, {});
  assert.equal(JSON.parse(p.out[0]).running, false);
  V.dashboardCmd(p.ctx, { html: true });
  const html = p.out[1];
  assert.match(html, /<!DOCTYPE html>|<html/i);
  assert.match(html, /Halted/);
  assert.match(html, /Instruction: stop\./);
  // audit round 4, jobs new 8: the halted line names everything the stop holds, as the code holds it (a check session and a
  // tranche's opening among them), and what still lands
  for (const held of ['next-job', 'opening a job', 'starting a check session or giving it a module', 'a job&rsquo;s merge', 'a tranche&rsquo;s opening', 'its end', 'a drop', 'walks decline', 'any other pull request that changes a module&rsquo;s files', 'not part of the build and changes no module&rsquo;s files']) assert.ok(html.includes(held), held);
});

test('R43, panel-plan decision: under a conversion purpose the panel shows how many modules are converted', async () => {
  const p = await product(s, { fill: { purposes: [{ name: 'convert every module', kind: 'conversions-only', notices: false }], current: 0, modules: [{ name: 'dates', place: 0, converted: true }, { name: 'orders', place: 1, converted: false }] } });
  V.dashboardCmd(p.ctx, { html: true });
  assert.match(p.out[0], /1 of 2 modules converted/);
});

test('process/decisions/panel-plan.md ("the figure is ... the first n for a first-n charter"): under a first-n purpose the panel\'s progress counts the first n modules only', async () => {
  const p = await product(s, { fill: { purposes: [{ name: 'convert the first', kind: 'first-n', focus: { n: 1 }, notices: false }], current: 0, modules: [{ name: 'dates', place: 0, converted: true }, { name: 'orders', place: 1, converted: false }] } });
  const pp = V.panelData(storeFor(p.ctx)).dashboard.plan_progress;
  assert.deepEqual([pp.total, pp.converted, pp.not_started], [1, 1, 0]);
  V.dashboardCmd(p.ctx, { html: true });
  assert.match(p.out[0], /1 of 1 modules converted/);
});

test('R45: ask next, ahead, why, happened and told answer from the store, short and already reasoned', async () => {
  const p = await product(s, { uses: { orders: { uses: [{ provider: 'dates', item: 'd', type: 'call', where: [{ file: 'src/orders/index.mjs', line: 2 }] }] } } });
  await s.post(p.name, '/flaw', { module: 'orders', words: 'a leap day is refused' });
  V.askCmd(p.ctx, { _: ['next'] });
  assert.match(p.out.at(-1), /next start: orders/);
  V.askCmd(p.ctx, { _: ['why', 'orders'] });
  assert.match(p.out.at(-1), /open flaw \d+: a leap day is refused/);
  V.askCmd(p.ctx, { _: ['ahead'] });
  assert.match(p.out.at(-1), /orders: 1 flaw\(s\); for a job/);
  V.askCmd(p.ctx, { _: ['depends', 'orders'] });
  assert.match(p.out.at(-1), /uses: dates\n  dates: settled/);
  V.askCmd(p.ctx, { _: ['happened'] });
  assert.match(p.out.at(-1), /flaws of this tranche:\n  \d+ orders: open/);
  V.askCmd(p.ctx, { _: ['told', '9'] });
  assert.match(p.out.at(-1), /no open job and no merge/);
  V.askCmd(p.ctx, { _: ['next'], max: 40 });
  assert.ok(Buffer.byteLength(p.out.at(-1)) <= 40, 'cut to the byte cap');
});

test('R43: statuses prints the roles, slots and session counts', async () => {
  const p = await product(s);
  V.statusesCmd(p.ctx);
  assert.equal(JSON.parse(p.out[0]).counts.open_jobs, 0);
});

test('audit 40, R42 and R45 ("what runs next"): ask next and the dashboard\'s next name a told module that starts at once, above the slots', async () => {
  const p = await product(s, { fill: { slots: 1 } });
  await openJob(s, p.name, { pr: '1', module: 'orders', kind: 'ordinary' });
  await s.post(p.name, '/merge', { commit: 'm1', compared: p.tip, kind: 'other', changed: [{ module: 'dates', files: true, items: [] }] });
  await s.post(p.name, '/session', { id: 'k', role: 'check' });
  const t = await s.post(p.name, '/check/take', { session: 'k' });
  await s.post(p.name, '/check/result', { session: 'k', module: 'dates', pass: false, rows: t.rows.map(({ provider, item, part, count }) => ({ provider, item, part, count })) });
  V.askCmd(p.ctx, { _: ['next'] });
  assert.match(p.out.at(-1), /next start: dates \(told and earlier than the latest running job: it starts at once, above the slots\)/);
  V.dashboardCmd(p.ctx, {});
  assert.deepEqual(JSON.parse(p.out.at(-1)).next, ['dates']);
});

test('audit 70, R46 ("You get an account after each round"): ask happened --round <n> prints the round\'s account: its merges, the flaws they fixed, the flaws set aside, the jobs blocked', async () => {
  const p = await product(s);
  const f = await s.post(p.name, '/flaw', { module: 'orders', words: 'a leap day is refused' });
  const g = await s.post(p.name, '/flaw', { module: 'dates', words: 'not this tranche' });
  await s.post(p.name, '/flaw/aside', { id: g.id });
  await openJob(s, p.name, { pr: '4', module: 'orders', kind: 'ordinary' });
  await s.post(p.name, '/merge', { commit: 'm1', compared: p.tip, pr: '4', changed: [] });
  await s.post(p.name, '/round', { tranche: 't1', number: 2 }); // dates is frozen until round 1 ends (requirement 3)
  await openJob(s, p.name, { pr: '5', module: 'dates', kind: 'ordinary' });
  await s.post(p.name, '/block', { pr: '5', block: 'waits for a design answer' });
  V.askCmd(p.ctx, { _: ['happened'], round: '1' });
  const out = p.out.at(-1);
  assert.match(out, /^the account of round 1: 1 merge\(s\)\n {2}1\. ordinary orders \(4\), m1/);
  assert.match(out, new RegExp(`flaws fixed: ${f.id} orders: a leap day is refused`));
  assert.match(out, new RegExp(`flaws set aside: ${g.id} dates: not this tranche`));
  assert.match(out, /blocked: dates \(5\): waits for a design answer/);
});
