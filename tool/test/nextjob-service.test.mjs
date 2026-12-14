// next-job on the service backend (records store, design B3): the pick comes from the proven records-reading selector
// (chooseNext/workOf over readView, with repo access) — the same one the GitHub backend uses — with the store's current-purpose
// charter as an orthogonal kind-filter on top (the owner's "reuse the proven picker over the store records", 3 Dec; R10.1/R10.2).
// This makes refactor rounds work on this backend. The owner's stop is read from the dual stop record, and a service outage holds
// (fail-safe). The GitHub path is unchanged and covered by round.test.mjs / commands.test.mjs; these cover the service branch only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { branch, finishedCmd, nextJob, open, roundDoneCmd, roundOpenCmd } from '../lib/commands.mjs';
import { Fail, git } from '../lib/util.mjs';
import { config, converted, ctxFor, fakeGitHub, makeRepo, productFiles, noticeRoutes } from './helpers.mjs';

const STATE = { state: { url: 'https://svc.example', product: 'proddy' } };
const serviceFiles = () => ({ ...productFiles(), 'process.json': config(STATE) });

// A repo whose tranche branch holds the module files, so readView can load them.
function repo() {
  const root = makeRepo(serviceFiles());
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  return root;
}

// A fake state service: GET /records -> the records map (serviceReadRecords' shape), GET /next -> the /next view, GET
// /build-states and /build-plan -> the store's build_state answers (PR 8; by default none declared, so every module is read
// from the facts as before), POST /events -> captured. `fold` folds a change-signal into `states` as the reducer would (a
// settled module re-enters needs-work, or keeps settled with reentry_pending at/before the frontier). `old` answers 404 for the
// build_state views, as a service before them does. `down` throws an unreachable error, as a real outage does.
function fakeService({ records = {}, next = null, states = {}, plan = {}, fold = false, old = false, down = false, notices = [] } = {}) {
  const posted = [];
  const reads = [];
  const call = (_cfg, path, { method = 'GET', body } = {}) => {
    if (down) { const e = new Error('the state service did not answer'); e.unreachable = true; throw e; }
    if (method === 'GET') reads.push(path);
    if (method === 'GET' && /\/records(\?|$)/.test(path)) return records;
    if (method === 'GET' && /\/next(\?|$)/.test(path)) return next;
    if (method === 'GET' && /\/notices\?/.test(path)) return { notices };
    if (method === 'GET' && /\/build-(states|plan)$/.test(path)) {
      if (old) throw new Fail('the state service answered 404: no such route');
      return path.endsWith('states') ? states : plan;
    }
    if (method === 'POST' && /\/events$/.test(path)) {
      posted.push(body);
      const m = states[body.body?.module];
      const f = plan.frontier;
      if (fold && m && m.build_state === 'settled' && ['requirement.changed', 'walk.flaw', 'notice.arrived'].includes(body.kind)) {
        if (f && m.order <= f.order) m.reentry_pending = true; else m.build_state = 'needs-work';
      }
      return { seq: posted.length, at: '2026-12-01T00:00:00Z', duplicate: false };
    }
    { const a = noticeRoutes(method, path, body, typeof posted === 'undefined' ? [] : posted); if (a !== undefined) return a; }
    throw new Error(`fake service: no ${method} ${path}`);
  };
  return { call, posted, reads };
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

test('next-job on the service backend: no charter recorded is known none — the default purpose stands; only an answer with no charter holds (X1)', () => {
  // design part 2 §3: "With no purposes the default stands from the start, so nothing changes". The store answers that it
  // records no charter (the /next view's fed:false — this service sends kind 'ordinary' with it, an older one sent kind null;
  // an older one still sent an ordinary charter with no words): the default purpose stands and ordinary work is handed out
  // (X1 of the 9 Dec review). Only a view that carries no charter at all — the store could not say — holds (decision 6).
  const gh = fakeGitHub();
  converted(gh, ['dates', 'orders']); // orders has R2 not yet met: ordinary work the default purpose hands out
  for (const next of [
    { charter: { kind: 'ordinary', n: null, words: null, notices: 'hold', fed: false } },
    { charter: { kind: null, n: null, words: null, notices: 'hold', fed: false } },
    { charter: { kind: 'ordinary', n: null, words: null, notices: 'hold' } },
    { charter: { kind: 'ordinary', n: null, words: 'Refactor', notices: 'hold', fed: true } },
  ]) {
    const svc = fakeService({ records: baseRecords(), next });
    const { ctx, out } = ctxFor(repo(), gh, { serviceCall: svc.call });
    assert.equal(nextJob(ctx), 0);
    assert.match(out.join('\n'), /module: orders/, JSON.stringify(next));
  }
  // the store's answer carries no charter: what the purpose allows cannot be said, so none is handed out (fail-safe)
  const svc = fakeService({ records: baseRecords(), next: {} });
  const { ctx, out } = ctxFor(repo(), gh, { serviceCall: svc.call });
  assert.equal(nextJob(ctx), 0);
  assert.match(out.join('\n'), /gating-unknown: the store's answer carried no charter/);
  assert.doesNotMatch(out.join('\n'), /module: orders/);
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

// PR 8 of the build-plan redesign: on the service backend the picker follows the store's build_state (one consumer path) —
// GitHub's facts give the work's content, the store decides each module's state. The GitHub backend is unchanged (round.test).
const ORDINARY = { charter: { kind: 'ordinary', n: null, words: 'Refactor', notices: 'hold', fed: true } };
const st = (build_state, order, extra = {}) => ({ build_state, order, converted: build_state !== 'needs-conversion', own_fail_count: 0, reentry_pending: false, notice_open: false, ...extra });
const refactorRepo = () => { const gh = fakeGitHub(); converted(gh, ['dates', 'orders']); return gh; }; // orders has R2 not yet met

test('PR 8: next-job reads the store\'s build_state on the service backend, and hands out what the store holds needs-work', () => {
  const svc = fakeService({ records: baseRecords(), next: ORDINARY, states: { dates: st('settled', 1), orders: st('needs-work', 2) }, plan: { frontier: null, slots: { holders: [] } } });
  const { ctx, out } = ctxFor(repo(), refactorRepo(), { serviceCall: svc.call });
  assert.equal(nextJob(ctx), 0);
  assert.deepEqual(out.slice(0, 4), ['module: orders', 'branch: job/orders.2', 'work: R2', 'kind: ordinary']); // the output is unchanged
  assert.ok(svc.reads.some((p) => p.endsWith('/build-states')) && svc.reads.some((p) => p.endsWith('/build-plan')));
  assert.ok(!svc.posted.some((e) => /^store\.signal:/.test(e.key)), 'the store knew the work: nothing is told');
});

test('PR 8: a module the store holds frozen gets no job though GitHub\'s recompute gives one; round-done carries it to the next round', () => {
  // orders has R2 not yet met (GitHub's recompute would hand it out), but a merge at/before it froze it this round
  for (const [orders, frontier] of [[st('needs-work', 2), { module: 'orders', order: 2, pr: 50 }], [st('merged-frozen', 2), null]]) {
    const svc = fakeService({ records: baseRecords(), next: ORDINARY, states: { dates: st('settled', 1), orders }, plan: { frontier, slots: { holders: [] } } });
    const { ctx, out } = ctxFor(repo(), refactorRepo(), { serviceCall: svc.call });
    assert.equal(nextJob(ctx), 0);
    const text = out.join('\n');
    assert.doesNotMatch(text, /module: orders/, orders.build_state);
    assert.match(text, /none ready; slots in use 0 of 8/);
    assert.match(text, /waiting for the next round \(the store holds them frozen this round\): orders/);
    const put = svc.posted.filter((e) => e.kind === 'record.put' && e.body.key === 'round').at(-1);
    assert.ok(put.body.data.data.modules.some((m) => m.module === 'orders' && m.state === 'has work' && m.frozen === true), 'the round record mirrors it frozen');
    out.length = 0;
    assert.equal(roundDoneCmd(ctx), 0);
    assert.equal(out[0], 'done');
    assert.match(out.join('\n'), /orders: has work, carried into the next round \(.*frozen in the store/);
    out.length = 0;
    assert.equal(finishedCmd(ctx, 'orders'), 0);
    assert.match(out[0], /^not finished: .*its work waits for the next round/);
  }
});

test('a module the store holds settled while the repo gives it work: next-job derives no fact and tells the store nothing; no job, and the hold is named', () => {
  // Each act that gives work tells the store as it happens (decision 3, item 5), so next-job sends no store.signal: orders is held
  // (never a job the machine refuses: job-on-settled-module) and the line says how such a fact reached GitHub, and its repair.
  const svc = fakeService({ records: baseRecords(), next: ORDINARY, states: { dates: st('settled', 1), orders: st('settled', 2) }, plan: { frontier: null, slots: { holders: [] } }, fold: true });
  const { ctx, out } = ctxFor(repo(), refactorRepo(), { serviceCall: svc.call });
  assert.equal(nextJob(ctx), 0);
  assert.deepEqual(svc.posted.filter((e) => e.kind !== 'record.put').map((e) => e.key), []);
  const text = out.join('\n');
  assert.doesNotMatch(text, /module: orders/);
  assert.match(text, /held: the store holds orders settled and was not told of the work it has \(.*p4 merge <n> on its merged pull request\)/);
  // told (reentry_pending, at/before the frontier): frozen, carried into the next round, not held
  const svc3 = fakeService({ records: baseRecords(), next: ORDINARY, states: { dates: st('settled', 1), orders: st('settled', 2, { reentry_pending: true }) }, plan: { frontier: { module: 'orders', order: 2, pr: 50 }, slots: { holders: [] } } });
  const t3 = ctxFor(repo(), refactorRepo(), { serviceCall: svc3.call });
  assert.equal(nextJob(t3.ctx), 0);
  assert.match(t3.out.join('\n'), /waiting for the next round \(the store holds them frozen this round\): orders/);
  assert.doesNotMatch(t3.out.join('\n'), /module: orders|held: the store holds/);
});

test('PR 8: the store decides converted — a module it holds needs-conversion gets its conversion, never an ordinary job', () => {
  // GitHub shows orders' conversion merged; the store holds it needs-conversion (e.g. a drop reverted it), so the machine would
  // refuse an ordinary job (ordinary-job-before-conversion): the pick follows the store
  const svc = fakeService({ records: baseRecords(), next: ORDINARY, states: { dates: st('settled', 1), orders: st('needs-conversion', 2) }, plan: { frontier: null, slots: { holders: [] } } });
  const { ctx, out } = ctxFor(repo(), refactorRepo(), { serviceCall: svc.call });
  assert.equal(nextJob(ctx), 0);
  assert.deepEqual(out.slice(0, 4), ['module: orders', 'branch: job/orders.2', 'work: conversion: bring the module into the coding standard (its other work waits for its next job: R2)', 'kind: conversion']);
});

test('PR 8: the slots are the store\'s occupancy, and a job the store holds blocked is not counted nor handed out', () => {
  // share 1; dates has an open job pull request with no block record — the GitHub path counts it and hands out nothing. The store
  // holds it blocked-provider (its slot freed), so orders' work takes the free slot.
  const root = makeRepo({ ...serviceFiles(), 'process.json': config({ ...STATE, slots: { default: 8, share: 1 } }) });
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  const gh = refactorRepo();
  gh.createPR('o/product', { head: 'job/dates.2', base: 'tranche', title: 'dates: job 2', draft: false });
  const svc = fakeService({ records: baseRecords(), next: ORDINARY, states: { dates: st('blocked-provider', 1), orders: st('needs-work', 2) }, plan: { frontier: null, slots: { holders: [] } } });
  const { ctx, out } = ctxFor(root, gh, { serviceCall: svc.call });
  assert.equal(nextJob(ctx), 0);
  assert.match(out.join('\n'), /module: orders/);
  assert.match(out.join('\n'), /slots in use 1 of 1/);
  const put = svc.posted.filter((e) => e.kind === 'record.put' && e.body.key === 'round').at(-1);
  assert.ok(put.body.data.data.modules.some((m) => m.module === 'dates' && m.state === 'blocked'));
  // the store's occupancy full (its holder's session live): no free slot, as the store says
  const svc2 = fakeService({ records: baseRecords(), next: ORDINARY, states: { dates: st('in-progress', 1), orders: st('needs-work', 2) }, plan: { frontier: null, slots: { holders: [{ module: 'dates', pr: 1 }] } } });
  const t2 = ctxFor(root, gh, { serviceCall: svc2.call });
  assert.equal(nextJob(t2.ctx), 0);
  assert.match(t2.out.join('\n'), /no free slot: 1 in use of 1/);
});

test('PR 8: the halt and gating-unknown still hold on the store\'s path', () => {
  const states = { dates: st('settled', 1), orders: st('needs-work', 2) };
  const svc = fakeService({ records: baseRecords(), next: {}, states, plan: { frontier: null, slots: { holders: [] } } });
  const { ctx, out } = ctxFor(repo(), refactorRepo(), { serviceCall: svc.call });
  assert.equal(nextJob(ctx), 0);
  assert.match(out.join('\n'), /gating-unknown/);
  assert.doesNotMatch(out.join('\n'), /module: orders/);
  const halted = fakeService({ records: baseRecords({ stop: { data: { stopped: true, words: 'halt' }, words: '' } }), next: ORDINARY, states, plan: {} });
  assert.throws(() => nextJob(ctxFor(repo(), refactorRepo(), { serviceCall: halted.call }).ctx), /stop stands/);
});

test('PR 8: a service too old to answer the build_state views (404): the module states are worked out from GitHub, and it says so', () => {
  const svc = fakeService({ records: baseRecords(), next: ORDINARY, old: true });
  const { ctx, out } = ctxFor(repo(), refactorRepo(), { serviceCall: svc.call });
  assert.equal(nextJob(ctx), 0);
  assert.match(out[0], /^note: the state service does not answer \/build-states/);
  assert.equal(out[1], 'module: orders');
});

test('round open derives no change-signal: it writes the round record, its verdicts the facts\' (the DONE evidence)', () => {
  const svc = fakeService({ records: baseRecords(), states: { dates: st('settled', 1), orders: st('settled', 2) }, plan: { frontier: null, slots: { holders: [] } } });
  const { ctx, out } = ctxFor(repo(), refactorRepo(), { serviceCall: svc.call, nowMs: () => Date.parse('2026-12-02T10:00:00Z') });
  assert.equal(roundOpenCmd(ctx, {}), 0);
  assert.match(out.join('\n'), /opened t3 round 2/);
  assert.deepEqual(svc.posted.map((e) => e.kind), ['record.put'], 'the round record alone');
  const put = svc.posted.findIndex((e) => e.kind === 'record.put' && e.body.key === 'round');
  // the verdicts stay the facts' (the DONE evidence): orders has work, dates is finished
  const mods = svc.posted[put].body.data.data.modules;
  assert.equal(mods.find((m) => m.module === 'orders').state, 'has work');
  // at the boundary nothing is marked frozen: the record opens the next round, whose frontier is reset
  const svc2 = fakeService({ records: baseRecords(), states: { dates: st('settled', 1), orders: st('needs-work', 2) }, plan: { frontier: { module: 'orders', order: 2, pr: 50 }, slots: { holders: [] } } });
  assert.equal(roundOpenCmd(ctxFor(repo(), refactorRepo(), { serviceCall: svc2.call }).ctx, {}), 0);
  const entry = svc2.posted.find((e) => e.kind === 'record.put' && e.body.key === 'round').body.data.data.modules.find((m) => m.module === 'orders');
  assert.deepEqual([entry.state, entry.frozen], ['has work', undefined]);
});

test('PR 8: open writes the kind the store\'s build_state gives (as next-job picked it), so the machine takes the job', () => {
  const svc = fakeService({ records: baseRecords(), next: ORDINARY, states: { dates: st('settled', 1), orders: st('needs-conversion', 2) }, plan: {} });
  const gh = refactorRepo(); // GitHub shows orders' conversion merged
  const { ctx } = ctxFor(repo(), gh, { serviceCall: svc.call });
  branch(ctx, 'job/orders.2');
  assert.equal(open(ctx, { _: [], module: 'orders' }), 0);
  assert.equal(svc.posted.find((e) => e.kind === 'job.kind').body.kind, 'conversion');
  const svc2 = fakeService({ records: baseRecords(), next: ORDINARY, states: { dates: st('settled', 1), orders: st('needs-work', 2) }, plan: {} });
  const t2 = ctxFor(repo(), refactorRepo(), { serviceCall: svc2.call });
  branch(t2.ctx, 'job/orders.2');
  assert.equal(open(t2.ctx, { _: [], module: 'orders' }), 0);
  assert.equal(svc2.posted.find((e) => e.kind === 'job.kind').body.kind, 'ordinary');
});

test('round-done under a conversions-only charter: a converted module whose only work the charter does not hand out is carried into the next round (civicsmith, 11 Dec)', () => {
  // dates and orders converted; dates has a waiting notice, orders an unmet requirement (R2). Under conversions-only next-job
  // hands out neither ("none the charter (conversions-only) allows"), so the round cannot clear them: round-done carries them.
  const CONV = { charter: { kind: 'conversions-only', n: null, words: 'convert every module', notices: 'hold', fed: true } };
  const recs = () => baseRecords();
  const run = (next, states = {}) => {
    const svc = fakeService({ records: recs(), next, states, plan: { frontier: null, slots: { holders: [] } }, notices: [{ module: 'dates', provider: 'orders', pr: 7, items: [], line: 'x', job: null, failed: 'its tests failed' }] });
    const { ctx, out } = ctxFor(repo(), refactorRepo(), { serviceCall: svc.call });
    assert.equal(nextJob(ctx), 0);
    const pick = out.join('\n');
    out.length = 0;
    assert.equal(roundDoneCmd(ctx), 0);
    return { pick, text: out.join('\n'), first: out[0] };
  };
  const conv = run(CONV);
  assert.match(conv.pick, /none the charter \(conversions-only\) allows/);
  assert.equal(conv.first, 'done', conv.text);
  assert.match(conv.text, /dates: has work; its work \(notice from orders \(pull request 7\)\) is not the charter's \(conversions-only\); carried into the next round/);
  assert.match(conv.text, /orders: has work; its work \(R2\) is not the charter's \(conversions-only\); carried into the next round/);
  // the same with the store declaring the modules (its needs-work state): the store's path carries them the same way
  const declared = run(CONV, { dates: st('needs-work', 1), orders: st('needs-work', 2) });
  assert.equal(declared.first, 'done', declared.text);
  // the charter allows the work (ordinary; or notices 'work' for dates' told job): nothing changes — the round is not done
  const ord = run(ORDINARY);
  assert.equal(ord.first, 'not done');
  assert.doesNotMatch(ord.text, /is not the charter's/);
  const told = run({ charter: { ...CONV.charter, notices: 'work' } });
  assert.equal(told.first, 'not done');
  assert.match(told.text, /orders: has work; its work \(R2\) is not the charter's/);
  assert.doesNotMatch(told.text, /dates: has work; its work/);
  // the store's answer carries no charter (gating unknown): nothing is carried on a guess
  const unknown = run({});
  assert.equal(unknown.first, 'not done');
  assert.doesNotMatch(unknown.text, /is not the charter's/);
});
