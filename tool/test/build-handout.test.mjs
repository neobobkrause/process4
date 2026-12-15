// Handing out work on the new store (tool/lib/build/handout.mjs), against the store on workerd. The GitHub given to the
// commands fails at any call: the plan is the store's alone, nothing read from pull requests (design section 7).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { product, startStore, openJob } from './build-records-helpers.mjs';
import * as H from '../lib/build/handout.mjs';

let s;
before(async () => { s = await startStore(); });
after(() => s.stop());

test('R2, R9, design section 7: next-job names the earliest module with work, from /plan alone (GitHub is never called)', async () => {
  const p = await product(s, { fill: { modules: [{ name: 'dates', place: 0, converted: false }, { name: 'orders', place: 1, converted: false }] } });
  H.nextJobCmd(p.ctx);
  const out = p.out.join('\n');
  assert.match(out, /module: dates\nwork: conversion: bring the module into the coding standard; requirements|module: dates\nwork: conversion/);
  assert.match(out, /kind: conversion/);
  assert.match(out, /open --module dates/);
});

test('R26: while the owner\'s stop stands next-job hands out nothing', async () => {
  const p = await product(s, { fill: { modules: [{ name: 'dates', place: 0, converted: false }, { name: 'orders', place: 1, converted: false }] } });
  await s.post(p.name, '/stop', { stopped: true, words: 'halt' });
  H.nextJobCmd(p.ctx);
  assert.match(p.out.join('\n'), /stop stands: none handed out/);
});

test('R10, R25, design Told: where only notices wait and a slot is free, next-job says to start a check session', async () => {
  const p = await product(s, { settle: false });
  H.nextJobCmd(p.ctx);
  assert.match(p.out.join('\n'), /check: 2 module\(s\) wait[\s\S]*start a check session/);
});

test('R8: with no free slot next-job hands out nothing and says so', async () => {
  const p = await product(s, { fill: { slots: 0, modules: [{ name: 'dates', place: 0, converted: false }, { name: 'orders', place: 1, converted: false }] } });
  H.nextJobCmd(p.ctx);
  assert.match(p.out.join('\n'), /no free slot/);
});

test('R18, R20: merge-queue lists the ready jobs earliest in the order first, each with what it waits for', async () => {
  const p = await product(s, { uses: { orders: { uses: [{ provider: 'dates', item: 'd', type: 'call', where: [{ file: 'src/orders/index.mjs', line: 2 }] }] } } });
  await s.post(p.name, '/flaw', { module: 'dates', words: 'a flaw' });
  await s.post(p.name, '/flaw', { module: 'orders', words: 'another' });
  await openJob(s, p.name, { pr: '2', module: 'orders', kind: 'ordinary' });
  await openJob(s, p.name, { pr: '1', module: 'dates', kind: 'ordinary' });
  await s.post(p.name, '/ready', { pr: '2', ready: true });
  await s.post(p.name, '/ready', { pr: '1', ready: true });
  H.mergeQueueCmd(p.ctx);
  assert.deepEqual(p.out, ['1 (dates): may merge', '2 (orders): waits for the open job of dates (pull request 1), which it uses']);
  H.owedCmd(p.ctx);
  assert.match(p.out.join('\n'), /merge: pull request 1 \(dates\)/);
});

test('R45: brief is one short block from the store', async () => {
  const p = await product(s);
  H.briefCmd(p.ctx, { max: 2000 });
  assert.match(p.out[0], /development runs\nt1, round 1; purpose default/);
});

test('audit 49, R8 ("running plus finished-and-waiting stay within 1.5 times it"): where that cap is what binds, next-job and brief name it (⌈1.5 × 1⌉ = 2: round.md point 1)', async () => {
  const p = await product(s, { fill: { slots: 1 } });
  await s.post(p.name, '/flaw', { module: 'orders', words: 'a flaw' });
  await openJob(s, p.name, { pr: '1', module: 'dates', kind: 'ordinary' });
  await s.post(p.name, '/ready', { pr: '1', ready: true });
  await openJob(s, p.name, { pr: '2', module: 'orders', kind: 'ordinary' });
  await s.post(p.name, '/ready', { pr: '2', ready: true });
  H.nextJobCmd(p.ctx);
  assert.match(p.out.join('\n'), /no free slot: slots in use 0 of 1; running plus finished-and-waiting 2 of 2 \(1\.5 times the slots\) binds/);
  H.briefCmd(p.ctx, {});
  assert.match(p.out.at(-1), /slots: 0 of 1 in use, 0 free; running plus finished-and-waiting 2 of 2 \(1\.5 times the slots\) binds/);
});
