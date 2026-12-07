// Stage B read-only reports (tool/lib/reports.mjs): each reads one derived view from the state service through an injected
// transport (no network, no child) and prints it. The fake service refuses any non-GET, so the tests also prove the reports
// never write.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { briefCmd, planCmd, owedCmd, anomaliesCmd, mergeQueueCmd, ledgerCmd, statusesCmd, dashboardCmd } from '../lib/reports.mjs';
import { config, converted, ctxFor, fakeGitHub, makeRepo, productFiles } from './helpers.mjs';
import { git } from '../lib/util.mjs';

// A state service held in memory: it answers GET /p/<product>/<view> with a canned value and records every call. Any
// non-GET throws, so a report that writes would fail the test.
function fakeService(answers = {}) {
  const seen = [];
  const call = (_cfg, path, { method = 'GET' } = {}) => {
    seen.push(`${method} ${path}`);
    if (method !== 'GET') throw new Error(`a report must not ${method} the service`);
    const view = path.match(/\/p\/[^/]+\/([a-z-]+)(\?.*)?$/)?.[1];
    if (view && view in answers) return answers[view];
    throw new Error(`fake service: no canned answer for ${path}`);
  };
  return { call, seen };
}

const STATE = { state: { url: 'https://svc.example', product: 'proddy' } };
const serviceRepo = () => makeRepo({ ...productFiles(), 'process.json': config(STATE) });

test('brief reads /brief and prints the rendered text, with role, session, y and max', () => {
  const svc = fakeService({ brief: { bytes: 42, list_cap: 50, over_max: false, text: '# brief: arch session_z' } });
  const { ctx, out } = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: svc.call });
  assert.equal(briefCmd(ctx, { role: 'arch', session: 'session_z', y: true, max: '4000', _: [] }), 0);
  assert.ok(out.includes('# brief: arch session_z'));
  assert.equal(svc.seen.length, 1);
  const p = svc.seen[0];
  assert.ok(p.startsWith('GET /p/proddy/brief?'), p);
  for (const bit of ['role=arch', 'session=session_z', 'y=on', 'max=4000']) assert.ok(p.includes(bit), `${bit} in ${p}`);
});

test('brief with no flags sends a bare path: the view fills its own defaults', () => {
  const svc = fakeService({ brief: { text: 'x' } });
  const { ctx } = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: svc.call });
  assert.equal(briefCmd(ctx, { _: [] }), 0);
  assert.equal(svc.seen[0], 'GET /p/proddy/brief');
});

test('brief passes --now and --asof through to the view, url-encoded', () => {
  const svc = fakeService({ brief: { text: 'x' } });
  const { ctx } = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: svc.call });
  briefCmd(ctx, { now: '2026-12-01T00:00:00Z', asof: '2026-11-30T00:00:00Z', _: [] });
  const p = svc.seen[0];
  assert.ok(p.includes('now=2026-12-01T00%3A00%3A00Z'), p);
  assert.ok(p.includes('asof=2026-11-30T00%3A00%3A00Z'), p);
});

test('plan reads /next and prints it as JSON', () => {
  const svc = fakeService({ next: { next: { module: 'orders', kind: 'ordinary' }, why: 'the earliest work' } });
  const { ctx, out } = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: svc.call });
  assert.equal(planCmd(ctx, { _: [] }), 0);
  assert.ok(svc.seen[0].startsWith('GET /p/proddy/next'), svc.seen[0]);
  assert.ok(out.join('\n').includes('"module": "orders"'));
});

test('owed without --session fails plainly and makes no call', () => {
  const svc = fakeService({ owed: {} });
  const { ctx } = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: svc.call });
  assert.throws(() => owedCmd(ctx, { _: [] }), /--session/);
  assert.equal(svc.seen.length, 0);
});

test('owed reads /owed with the session and rule Y', () => {
  const svc = fakeService({ owed: { session: 's1', role: 'arch', owed: [{ act: 'merge', pr: 7 }] } });
  const { ctx, out } = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: svc.call });
  assert.equal(owedCmd(ctx, { session: 's1', y: true, _: [] }), 0);
  const p = svc.seen[0];
  assert.ok(p.includes('/owed?'), p);
  assert.ok(p.includes('session=s1') && p.includes('y=on'), p);
  assert.ok(out.join('\n').includes('"act": "merge"'));
});

test('anomalies reads /anomalies with grace and rule Y', () => {
  const svc = fakeService({ anomalies: { merged_not_archived: [], ready_waiting: [] } });
  const { ctx } = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: svc.call });
  assert.equal(anomaliesCmd(ctx, { y: true, grace: '30', _: [] }), 0);
  const p = svc.seen[0];
  assert.ok(p.startsWith('GET /p/proddy/anomalies?'), p);
  assert.ok(p.includes('grace=30') && p.includes('y=on'), p);
});

test('merge-queue reads /merge-queue; --y turns rule Y on; every call is a GET', () => {
  const svc = fakeService({ 'merge-queue': { rule_y: true, ready: [], not_ready: [] } });
  const { ctx, out } = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: svc.call });
  assert.equal(mergeQueueCmd(ctx, { y: true, _: [] }), 0);
  assert.ok(svc.seen[0].startsWith('GET /p/proddy/merge-queue?y=on'), svc.seen[0]);
  assert.ok(out.join('\n').includes('"rule_y": true'));
  assert.ok(svc.seen.every((s) => s.startsWith('GET ')));
});

test('ledger reads /ledger as JSON and passes --now and --asof through', () => {
  const svc = fakeService({ ledger: { now: '2026-12-01T00:00:00Z', totals: { jobs: 2 }, jobs: [{ pr: 1, module: 'orders' }] } });
  const { ctx, out } = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: svc.call });
  assert.equal(ledgerCmd(ctx, { now: '2026-12-01T00:00:00Z', asof: '2026-11-30T00:00:00Z', _: [] }), 0);
  const p = svc.seen[0];
  assert.ok(p.startsWith('GET /p/proddy/ledger?'), p);
  assert.ok(p.includes('now=2026-12-01T00%3A00%3A00Z') && p.includes('asof=2026-11-30T00%3A00%3A00Z'), p);
  assert.ok(out.join('\n').includes('"module": "orders"'));
  assert.ok(svc.seen.every((s) => s.startsWith('GET ')));
});

test('statuses reads /statuses as JSON and passes --now and --asof through; every call is a GET', () => {
  const svc = fakeService({ statuses: { roles: { arch: { session: 'A2', generation: 2 } }, slots: { number: 8, in_use: 3, free: 5 } } });
  const { ctx, out } = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: svc.call });
  assert.equal(statusesCmd(ctx, { now: '2026-12-01T00:00:00Z', asof: '2026-11-30T00:00:00Z', _: [] }), 0);
  const p = svc.seen[0];
  assert.ok(p.startsWith('GET /p/proddy/statuses?'), p);
  assert.ok(p.includes('now=2026-12-01T00%3A00%3A00Z') && p.includes('asof=2026-11-30T00%3A00%3A00Z'), p);
  assert.ok(out.join('\n').includes('"session": "A2"'));
  assert.ok(svc.seen.every((s) => s.startsWith('GET ')));
});

test('dashboard reads /dashboard as JSON, passes --y and --now (no --asof), every call a GET', () => {
  const svc = fakeService({ dashboard: { running: true, tranche: 't3', round: 2, jobs: { open: 1 } } });
  const { ctx, out } = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: svc.call });
  assert.equal(dashboardCmd(ctx, { y: true, now: '2026-12-01T00:00:00Z', asof: '2026-11-30T00:00:00Z', _: [] }), 0);
  const p = svc.seen[0];
  assert.ok(p.startsWith('GET /p/proddy/dashboard?'), p);
  assert.ok(p.includes('y=on') && p.includes('now=2026-12-01T00%3A00%3A00Z'), p);
  assert.ok(!p.includes('asof'), `dashboard does not pass asof: ${p}`);
  assert.ok(out.join('\n').includes('"tranche": "t3"'));
  assert.ok(svc.seen.every((s) => s.startsWith('GET ')));
});

test('dashboard --html fetches the dashboard and anomalies views and prints the rendered page, not JSON', () => {
  const svc = fakeService({
    dashboard: { now: '2026-12-01T00:00:00Z', running: true, stop: null, tranche: 't3', round: 2, focus: null, plan: null, slots: { number: 8, in_use: 3, free: 5 }, jobs: { open: 3, ready: 1, waiting: 0, blocked: 0, merged: 4, closed: 0, next: { module: 'orders', kind: 'conversion' }, next_why: null }, roles: {}, anomaly_counts: { ready_waiting: 0, open_no_session: 0, merged_not_archived: 0, over_slots: 0, outside_charter: 0, scope_vs_charter: 0 }, words_recorded: 0, latest_words: [] },
    anomalies: { merged_not_archived: [], ready_waiting: [], open_no_session: [], over_slots: null, outside_charter: [], scope_vs_charter: [] },
    'merge-queue': { rule_y: false, ready: [{ pr: 41, module: 'orders', verdict: 'merges', waited_min: 3, held_by: [] }], not_ready: [{ pr: 42, module: 'dates', why: 'in progress' }] },
  });
  const { ctx, out } = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: svc.call });
  assert.equal(dashboardCmd(ctx, { html: true, now: '2026-12-01T00:00:00Z', _: [] }), 0);
  const text = out.join('\n');
  assert.ok(text.startsWith('<!doctype html>'), 'prints HTML, not JSON');
  assert.ok(text.includes('<title>Development Control Panel</title>'));
  assert.ok(text.includes('Instruction: stop proddy development.'), 'the halt command uses the product');
  assert.ok(text.includes('orders'), 'the next job reaches the page');
  // The three views were read, each as a GET (the merge-queue feeds the Open-jobs drill-down).
  assert.ok(svc.seen.some((s) => s.startsWith('GET /p/proddy/dashboard?')), svc.seen.join(' '));
  assert.ok(svc.seen.some((s) => s.startsWith('GET /p/proddy/anomalies?')), svc.seen.join(' '));
  assert.ok(svc.seen.some((s) => s.startsWith('GET /p/proddy/merge-queue?')), svc.seen.join(' '));
  assert.ok(svc.seen.every((s) => s.startsWith('GET ')));
});

test('dashboard without --html still prints JSON; it reads /dashboard and what next-job\'s pick reads, never anomalies', () => {
  const svc = fakeService({ dashboard: { running: true, tranche: 't3', round: 2, jobs: { open: 1 } } });
  const { ctx, out } = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: svc.call });
  assert.equal(dashboardCmd(ctx, { now: '2026-12-01T00:00:00Z', _: [] }), 0);
  const text = out.join('\n');
  assert.ok(text.includes('"tranche": "t3"'), 'JSON output');
  assert.ok(!text.includes('<!doctype html>'), 'no HTML');
  assert.ok(svc.seen[0].startsWith('GET /p/proddy/dashboard'), svc.seen.join(' '));
  assert.ok(svc.seen.every((s) => s.startsWith('GET ') && !s.includes('/anomalies')), svc.seen.join(' '));
  // this fake answers no /records, so next-job's pick cannot be worked out: the panel says so, and names no job
  const d = JSON.parse(text);
  assert.equal(d.jobs.next, null);
  assert.match(d.jobs.next_why, /^cannot say: next-job's pick could not be worked out/);
});

// G6c (simulator-findings-07dec): the panel's next job is next-job's own pick, not the /next view's conversions-only one. Both
// modules converted on GitHub; orders has R2 not yet met; the store's dashboard view names dates' conversion.
test('dashboard names next-job\'s pick as the next job, over the view\'s conversions-only answer, and writes nothing', () => {
  const records = { round: { data: { tranche: 't3', round: 1, modules: [] }, words: '' }, 'standing-notes': { data: { notes: [] }, words: '' }, 'waiting-work': { data: { work: [] }, words: '' } };
  const dashboard = { running: true, tranche: 't3', round: 1, slots: { number: 8, in_use: 0 }, jobs: { open: 0, next: { module: 'dates', kind: 'conversion' }, next_why: null } };
  const svc = fakeService({ dashboard, records, 'build-states': {}, 'build-plan': {}, next: { charter: { kind: 'ordinary', n: null, words: 'Refactor', notices: 'hold', fed: true } } });
  const gh = fakeGitHub();
  converted(gh, ['dates', 'orders']);
  const root = serviceRepo();
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  const { ctx, out } = ctxFor(root, gh, { serviceCall: svc.call });
  assert.equal(dashboardCmd(ctx, { _: [] }), 0);
  const d = JSON.parse(out.join('\n'));
  assert.deepEqual(d.jobs.next, { module: 'orders', kind: 'ordinary' });
  assert.equal(d.jobs.next_why, null);
  assert.ok(svc.seen.every((s) => s.startsWith('GET ')), svc.seen.join(' '));
});

test('a report fails plainly when no state service is configured, and makes no call', () => {
  const svc = fakeService({ brief: { text: 'x' } });
  const root = makeRepo(productFiles()); // process.json names no state service
  const { ctx } = ctxFor(root, fakeGitHub(), { serviceCall: svc.call });
  assert.throws(() => briefCmd(ctx, { _: [] }), /no state service is configured/);
  assert.equal(svc.seen.length, 0);
});
