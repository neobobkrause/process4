// next-job on the service backend (records store, design B3): the pick comes from the proven records-reading selector
// (chooseNext/workOf over readView, with repo access) — the same one the GitHub backend uses — with the store's current-purpose
// charter as an orthogonal kind-filter on top (the owner's "reuse the proven picker over the store records", 3 Dec; R10.1/R10.2).
// This makes refactor rounds work on this backend. The owner's stop is read from the dual stop record, and a service outage holds
// (fail-safe). The GitHub path is unchanged and covered by round.test.mjs / commands.test.mjs; these cover the service branch only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nextJob, roundOpenCmd } from '../lib/commands.mjs';
import { git } from '../lib/util.mjs';
import { config, converted, ctxFor, fakeGitHub, makeRepo, productFiles } from './helpers.mjs';

const STATE = { state: { url: 'https://svc.example', product: 'proddy' } };
const serviceFiles = () => ({ ...productFiles(), 'process.json': config(STATE) });

// A repo whose tranche branch holds the module files, so readView can load them.
function repo() {
  const root = makeRepo(serviceFiles());
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  return root;
}

// A fake state service: GET /records -> the records map (serviceReadRecords' shape), GET /next -> the /next view, POST
// /events -> captured. `down` throws an unreachable error, as a real outage does.
function fakeService({ records = {}, next = null, down = false } = {}) {
  const posted = [];
  const call = (_cfg, path, { method = 'GET', body } = {}) => {
    if (down) { const e = new Error('the state service did not answer'); e.unreachable = true; throw e; }
    if (method === 'GET' && /\/records$/.test(path)) return records;
    if (method === 'GET' && /\/next(\?|$)/.test(path)) return next;
    if (method === 'POST' && /\/events$/.test(path)) { posted.push(body); return { seq: posted.length, at: '2026-12-01T00:00:00Z', duplicate: false }; }
    throw new Error(`fake service: no ${method} ${path}`);
  };
  return { call, posted };
}

const baseRecords = (over = {}) => ({
  round: { data: { tranche: 't3', round: 1, modules: [] }, words: '' },
  'standing-notes': { data: { notes: [] }, words: '' },
  'waiting-work': { data: { work: [] }, words: '' },
  ...over,
});

test('next-job on the service backend drives a conversion round: the proven selector picks the earliest unconverted module', () => {
  // dates is first in order and unconverted, so the proven selector (not the removed /next view) picks its conversion. The
  // /next call now carries only the charter (the store's current purpose); the pick itself is the tool's, over the records.
  const svc = fakeService({
    records: baseRecords(),
    next: { charter: { kind: 'conversions-only', n: null, words: 'convert every module', notices: 'hold' } },
  });
  const { ctx, out } = ctxFor(repo(), fakeGitHub(), { serviceCall: svc.call });
  assert.equal(nextJob(ctx), 0);
  const text = out.join('\n');
  assert.match(text, /module: dates/);
  assert.match(text, /branch: job\/dates\.1/);
  assert.match(text, /kind: conversion/);
  // the round record was written (a record.put event for round, carrying the dates entry)
  const roundPut = svc.posted.find((e) => e.kind === 'record.put' && e.body.key === 'round');
  assert.ok(roundPut, 'the round record was written');
  assert.ok(roundPut.body.data.data.modules.some((m) => m.module === 'dates' && m.state === 'open'));
});

test('next-job on the service backend drives a REFACTOR round: a converted module\'s unmet requirement becomes ordinary work', () => {
  // The fault this change fixes: the removed /next view could not surface a converted module's work (unmet requirements, flaws),
  // so a refactor/default round stalled. Now the tool's proven selector reads the repo and the records, so the round hands out work.
  const gh = fakeGitHub();
  converted(gh, ['dates', 'orders']); // both converted in a prior tranche; orders.md still has R2 not yet met
  const svc = fakeService({ records: baseRecords(), next: { charter: { kind: 'ordinary', n: null, words: 'Refactor', notices: 'hold' } } });
  const { ctx, out } = ctxFor(repo(), gh, { serviceCall: svc.call });
  assert.equal(nextJob(ctx), 0);
  const text = out.join('\n');
  assert.match(text, /module: orders/);         // orders has R2 not yet met (dates has none)
  assert.match(text, /branch: job\/orders\.2/); // its conversion was job 1
  assert.match(text, /kind: ordinary/);
  assert.match(text, /work: R2/);
  const roundPut = svc.posted.find((e) => e.kind === 'record.put' && e.body.key === 'round');
  assert.ok(roundPut.body.data.data.modules.some((m) => m.module === 'orders' && m.state === 'open'));
});

test('next-job on the service backend hands out a flaw from the waiting-work record in a refactor round', () => {
  // A converted module with no unmet requirement of its own still gets work from the waiting-work record (a walk flaw), which the
  // tool reads from the store records via readView — the record carried into the store is now read, not dead weight.
  const gh = fakeGitHub();
  converted(gh, ['dates', 'orders']);
  const recs = baseRecords({ 'waiting-work': { data: { work: [{ ref: 'dates #4', module: 'dates', kind: 'flaw', from: 'a walk', words: 'a defect a walk found' }] }, words: '' } });
  const svc = fakeService({ records: recs, next: { charter: { kind: 'ordinary', n: null, words: 'Refactor', notices: 'hold' } } });
  const { ctx, out } = ctxFor(repo(), gh, { serviceCall: svc.call });
  assert.equal(nextJob(ctx), 0);
  const text = out.join('\n');
  assert.match(text, /module: dates/);          // dates is earlier in order, so its flaw work ranks first
  assert.match(text, /kind: ordinary/);
  assert.match(text, /a defect a walk found/);
});

test('next-job on the service backend hands out nothing when the charter holds every module with work', () => {
  // every module converted; orders has an unmet requirement (ordinary work), but a conversions-only charter holds it — the
  // charter is the orthogonal kind-filter on top of the proven selector (R10.2).
  const gh = fakeGitHub();
  converted(gh, ['dates', 'orders']);
  const svc = fakeService({ records: baseRecords(), next: { charter: { kind: 'conversions-only', n: null, words: 'conversions only', notices: 'hold' } } });
  const { ctx, out } = ctxFor(repo(), gh, { serviceCall: svc.call });
  assert.equal(nextJob(ctx), 0);
  assert.match(out.join('\n'), /none the charter \(conversions-only\) allows/);
});

test('next-job on the service backend holds (gating-unknown) when the store holds no charter — never "allow all" (PR 5, (f))', () => {
  // After a bring-up the store-only charter is null. The service's /next view says so (fed:false); an older service sent the null
  // charter as an ordinary one with no words; a view with no charter at all is the same. Each holds the pick (fail-safe) rather
  // than handing out every kind of work — until ARCH's plan set / charter set feeds the gating.
  const gh = fakeGitHub();
  converted(gh, ['dates', 'orders']); // orders has R2 not yet met: ordinary work an ordinary charter would hand out
  for (const next of [
    { charter: { kind: null, n: null, words: null, notices: 'hold', fed: false } },
    { charter: { kind: 'ordinary', n: null, words: null, notices: 'hold' } },
    {},
  ]) {
    const svc = fakeService({ records: baseRecords(), next });
    const { ctx, out } = ctxFor(repo(), gh, { serviceCall: svc.call });
    assert.equal(nextJob(ctx), 0);
    const text = out.join('\n');
    assert.match(text, /gating-unknown: the store holds no charter/, JSON.stringify(next));
    assert.doesNotMatch(text, /module: orders/);
  }
  // fed (an ordinary charter with its words, fed:true): the same work is handed out
  const svc = fakeService({ records: baseRecords(), next: { charter: { kind: 'ordinary', n: null, words: 'Refactor', notices: 'hold', fed: true } } });
  const { ctx, out } = ctxFor(repo(), gh, { serviceCall: svc.call });
  assert.equal(nextJob(ctx), 0);
  assert.match(out.join('\n'), /module: orders/);
});

test('next-job on the service backend skips a job number whose branch still exists on origin (a dropped tranche left it)', () => {
  const root = repo();
  // a surviving branch from a dropped tranche: git keeps it, so its number must not be reused (fault: branch reuse after a drop)
  git(['push', '-q', 'origin', 'main:refs/heads/job/dates.1'], { cwd: root });
  const svc = fakeService({ records: baseRecords(), next: { charter: { kind: 'conversions-only', n: null, words: 'x', notices: 'hold' } } });
  const { ctx, out } = ctxFor(root, fakeGitHub(), { serviceCall: svc.call });
  assert.equal(nextJob(ctx), 0);
  assert.match(out.join('\n'), /branch: job\/dates\.2/);
});

test('next-job on the service backend holds (fail-safe) when the service is unreachable', () => {
  const svc = fakeService({ down: true });
  const { ctx, out } = ctxFor(repo(), fakeGitHub(), { serviceCall: svc.call });
  assert.equal(nextJob(ctx), 0);
  assert.match(out.join('\n'), /unreachable, so the next job cannot be chosen; none handed out \(fail-safe\)/);
});

test('round open advances the round within the tranche and stamps the round\'s start (since)', () => {
  const svc = fakeService({ records: baseRecords() }); // tranche t3, round 1
  const { ctx, out } = ctxFor(repo(), fakeGitHub(), { serviceCall: svc.call, nowMs: () => Date.parse('2026-12-02T10:00:00Z') });
  assert.equal(roundOpenCmd(ctx, {}), 0);
  assert.match(out.join('\n'), /opened t3 round 2 \(since 2026-12-02T10:00:00/);
  const put = svc.posted.find((e) => e.kind === 'record.put' && e.body.key === 'round');
  assert.ok(put, 'the round record was written');
  assert.deepEqual([put.body.data.data.tranche, put.body.data.data.round, put.body.data.data.since], ['t3', 2, '2026-12-02T10:00:00.000Z']);
});

test('round open --tranche opens a new tranche at round 1, start stamped, no module entries yet', () => {
  const svc = fakeService({ records: baseRecords() });
  const { ctx, out } = ctxFor(repo(), fakeGitHub(), { serviceCall: svc.call, nowMs: () => Date.parse('2026-12-02T11:00:00Z') });
  assert.equal(roundOpenCmd(ctx, { tranche: 't4' }), 0);
  assert.match(out.join('\n'), /opened t4 round 1/);
  const put = svc.posted.find((e) => e.kind === 'record.put' && e.body.key === 'round');
  assert.deepEqual([put.body.data.data.tranche, put.body.data.data.round], ['t4', 1]);
  assert.deepEqual(put.body.data.data.modules, []);
  assert.equal(put.body.data.data.since, '2026-12-02T11:00:00.000Z');
});

test('round open arms the owner\'s scheduled stop at the named round\'s end instead of opening the next round', () => {
  const recs = baseRecords({ 'standing-notes': { data: { notes: [{ kind: 'stop-after-round', round: 1, words: 'stop after round 1', written: '2026-12-02T09:00Z' }] } }, words: '' });
  const svc = fakeService({ records: recs }); // current round 1; opening round 2 crosses the end of round 1
  const { ctx, out } = ctxFor(repo(), fakeGitHub(), { serviceCall: svc.call, nowMs: () => Date.parse('2026-12-02T12:00:00Z') });
  assert.equal(roundOpenCmd(ctx, {}), 0);
  assert.match(out.join('\n'), /scheduled stop at the end of round 1 has come; development is stopped/);
  const stopPut = svc.posted.find((e) => e.kind === 'record.put' && e.body.key === 'stop');
  assert.ok(stopPut && stopPut.body.data.data.stopped === true, 'the stop was armed');
  assert.equal(stopPut.body.data.data.words, 'stop after round 1');
  assert.ok(!svc.posted.some((e) => e.kind === 'record.put' && e.body.key === 'round'), 'the next round was not opened');
  const notesPut = svc.posted.find((e) => e.kind === 'record.put' && e.body.key === 'standing-notes');
  assert.ok(notesPut && (notesPut.body.data.data.notes || []).every((n) => n.kind !== 'stop-after-round'), 'the fired note was dropped');
});

test('round open opens the next round normally when the scheduled stop names a later round', () => {
  const recs = baseRecords({ 'standing-notes': { data: { notes: [{ kind: 'stop-after-round', round: 5, words: 'stop after round 5', written: '2026-12-02T09:00Z' }] } }, words: '' });
  const svc = fakeService({ records: recs });
  const { ctx, out } = ctxFor(repo(), fakeGitHub(), { serviceCall: svc.call, nowMs: () => Date.parse('2026-12-02T12:00:00Z') });
  assert.equal(roundOpenCmd(ctx, {}), 0);
  assert.match(out.join('\n'), /opened t3 round 2/);
  assert.ok(!svc.posted.some((e) => e.kind === 'record.put' && e.body.key === 'stop'), 'no stop armed for a later round');
});

test('next-job arms the scheduled stop when the round is already past the named one (defensive)', () => {
  const recs = baseRecords({
    round: { data: { tranche: 't3', round: 3, modules: [] }, words: '' },
    'standing-notes': { data: { notes: [{ kind: 'stop-after-round', round: 2, words: 'stop after round 2', written: '2026-12-02T09:00Z' }] } },
  });
  const svc = fakeService({ records: recs, next: { next: { module: 'orders', kind: 'ordinary' }, charter: { kind: 'ordinary' }, why: 'x' } });
  const { ctx, out } = ctxFor(repo(), fakeGitHub(), { serviceCall: svc.call, nowMs: () => Date.parse('2026-12-02T12:00:00Z') });
  assert.equal(nextJob(ctx), 0);
  assert.match(out.join('\n'), /scheduled stop at the end of round 2 has come; development is stopped; none handed out/);
  assert.ok(svc.posted.some((e) => e.kind === 'record.put' && e.body.key === 'stop' && e.body.data.data.stopped === true), 'the stop was armed');
});

test('next-job on the service backend still refuses while the owner\'s stop stands (the dual record)', () => {
  const svc = fakeService({
    records: baseRecords({ stop: { data: { stopped: true, words: 'halt everything' }, words: '' } }),
    next: { next: { module: 'orders', kind: 'ordinary' }, charter: { kind: 'ordinary' }, why: 'x' },
  });
  const { ctx } = ctxFor(repo(), fakeGitHub(), { serviceCall: svc.call });
  assert.throws(() => nextJob(ctx), /stop stands/);
});
