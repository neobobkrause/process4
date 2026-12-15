// What the roles and the owner read, on the new store (tool/lib/build/views.mjs), against the store on workerd.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { product, startStore } from './build-records-helpers.mjs';
import * as V from '../lib/build/views.mjs';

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
});

test('R43, panel-plan decision: under a conversion purpose the panel shows how many modules are converted', async () => {
  const p = await product(s, { fill: { purposes: [{ name: 'convert every module', kind: 'conversions-only', notices: false }], current: 0, modules: [{ name: 'dates', place: 0, converted: true }, { name: 'orders', place: 1, converted: false }] } });
  V.dashboardCmd(p.ctx, { html: true });
  assert.match(p.out[0], /1 of 2 modules converted/);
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
