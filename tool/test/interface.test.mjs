// The tool interface (tool/lib/interface.mjs, build-plan redesign PR 7): the four decision-questions answered from the state
// service's views through an injected transport (no network, no child), as plain text within the byte cap. The fake service
// refuses any non-GET, so the tests also prove the interface never writes.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { askCmd, answer, fit, ASK_MAX } from '../lib/interface.mjs';
import { main } from '../p4.mjs';
import { Fail } from '../lib/util.mjs';
import { config, converted, ctxFor, fakeGitHub, makeRepo, productFiles } from './helpers.mjs';
import { git } from '../lib/util.mjs';

function fakeService(answers = {}) {
  const seen = [];
  const call = (_cfg, path, { method = 'GET' } = {}) => {
    seen.push(`${method} ${path}`);
    if (method !== 'GET') throw new Error(`the interface must not ${method} the service`);
    const view = path.match(/\/p\/[^/]+\/([a-z-]+)(\?.*)?$/)?.[1];
    if (view && view in answers) return typeof answers[view] === 'function' ? answers[view](path) : answers[view];
    if (view === 'notices') return { notices: [] }; // none waits
    throw new Fail(`the state service answered 404: no GET /${view}`);
  };
  return { call, seen };
}

const STATE = { state: { url: 'https://svc.example', product: 'proddy' } };
const serviceRepo = () => makeRepo({ ...productFiles(), 'process.json': config(STATE) });
const ask = (answers, a, gh = fakeGitHub()) => {
  const svc = fakeService(answers);
  const { ctx, out } = ctxFor(serviceRepo(), gh, { serviceCall: svc.call });
  assert.equal(askCmd(ctx, { _: [], ...a }), 0);
  return { text: out.join('\n'), seen: svc.seen };
};

const NEXT = { charter: { kind: 'ordinary', n: null, words: 'every kind', notices: 'hold', fed: true }, next: { module: 'm4', kind: 'conversion' }, why: 'the earliest conversion the charter (ordinary) allows, earliest first' };
const QUEUE = {
  rule_y: false, halt: null,
  ready: [
    { pr: 2, module: 'm2', ready_since: '2026-12-06T10:00:00Z', waited_min: 12, verdict: 'waits', uses_known: true, holders: [{ pr: 1, module: 'm1' }], build_state: 'ready-to-merge', tracked: true },
    { pr: 9, module: 'mX', ready_since: '2026-12-06T10:05:00Z', waited_min: 7, verdict: 'unknown', uses_known: false, holders: [], build_state: null, tracked: false },
  ],
  not_ready: [
    { pr: 1, module: 'm1', why: 'no test run recorded', build_state: 'in-progress', tracked: true },
    { pr: 3, module: 'm3', why: 'held-flaw: a design question is with ARCH (its own runs failed, or it was blocked twice); not ready until ARCH restarts or ends the work', build_state: 'held-flaw', tracked: true },
  ],
};
const PLAN = {
  purpose: { index: 0, kind: 'ordinary', name: 'default', focus: null, condition: 'no unmet requirement remains', n: null },
  focus: { kind: 'ordinary', n: null, notices: 'hold', words: 'every kind', fed: true }, gating: 'known', halt: null,
  round: { tranche: 't1', round: 2, since: '2026-12-06T09:00:00Z' },
  frontier: { module: 'm0', order: 0, pr: 7, at: '2026-12-06T09:30:00Z' },
  plan: [
    { module: 'm1', order: 1, build_state: 'in-progress', work: 'ordinary', frozen: false, reentry_pending: false, notice_open: false },
    { module: 'm2', order: 2, build_state: 'ready-to-merge', work: 'ordinary', frozen: false, reentry_pending: false, notice_open: true },
    { module: 'm4', order: 4, build_state: 'needs-conversion', work: 'conversion', frozen: false, reentry_pending: false, notice_open: false },
  ],
  outside_focus: [], held: [{ module: 'm3', order: 3 }], merged_frozen: [{ module: 'm0', order: 0, reentry_pending: true }], settled: 5, superseded: 0,
  slots: { in_use: 2, holders: [{ module: 'm1', pr: 1 }, { module: 'mX', pr: 9, untracked: true }], freed: [] },
  archive_owed: [{ pr: 7, module: 'm0', session: 'S7', on: 'merge', at: '2026-12-06T09:30:00Z' }], notices_owed: [{ pr: 7, module: 'm0', at: '2026-12-06T09:30:00Z' }],
};

// A product whose tranche branch holds its modules (readView reads them there), both converted on GitHub; orders has R2 not
// yet met, so next-job's pick is orders' ordinary work, while the store's /next view (NEXT) names a conversion.
const RECORDS = { round: { data: { tranche: 't3', round: 1, modules: [] }, words: '' }, 'standing-notes': { data: { notes: [] }, words: '' }, 'waiting-work': { data: { work: [] }, words: '' } };
function pickRepo() {
  const root = serviceRepo();
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  return root;
}
const askPicked = (answers, a, records = RECORDS) => {
  const svc = fakeService({ records, 'build-states': {}, ...answers });
  const gh = fakeGitHub();
  converted(gh, ['dates', 'orders']);
  const { ctx, out } = ctxFor(pickRepo(), gh, { serviceCall: svc.call });
  assert.equal(askCmd(ctx, { _: [], ...a }), 0);
  return { text: out.join('\n'), seen: svc.seen };
};

test('ask next: the next start, the merges with what holds each, what is not ready, design questions, untracked jobs, slots', () => {
  const { text, seen } = askPicked({ next: NEXT, 'merge-queue': QUEUE, 'build-plan': PLAN }, { _: ['next'] });
  assert.match(text, /^# ask next: what runs next/);
  assert.match(text, /halt: none/);
  // the next start is next-job's own pick (a converted module's unmet requirement), not the view's conversions-only m4 (G6c)
  assert.match(text, /start next: orders \(ordinary\) — next-job's pick: R2$/m);
  assert.doesNotMatch(text, /start next: m4/);
  assert.match(text, /m2 \(2\): waits for m1 \(1\); ready 12 min/);
  assert.match(text, /mX \(9\): unknown — the store does not know its module's uses .*\[untracked\]/);
  assert.match(text, /m3 \(3, held-flaw\): held-flaw: a design question is with ARCH/);
  assert.match(text, /design questions with ARCH .*\n {2}m3/);
  assert.match(text, /untracked open jobs: 1 — the machine does not track it/);
  assert.match(text, /slots: 2 running/);
  assert.ok(seen.every((s) => s.startsWith('GET ')), 'ask next writes nothing: the store is told nothing, no round record');
  assert.deepEqual(seen.map((s) => s.match(/proddy\/([a-z-]+)/)[1]).slice(-3), ['next', 'merge-queue', 'build-plan']);
});

test('ask next names a told module next-job would hand out (a notice row waiting in the store, its try failed)', () => {
  const notices = { notices: [{ module: 'dates', provider: 'orders', pr: 7, items: [], line: 'x', job: null, failed: 'its tests failed' }] };
  const { text } = askPicked({ next: NEXT, 'merge-queue': QUEUE, 'build-plan': PLAN, notices }, { _: ['next'] });
  assert.match(text, /start next: dates \(told\) — next-job's pick: notice from orders/);
});

test('ask next says it cannot say where next-job\'s pick cannot be worked out, rather than naming the view\'s conversion', () => {
  const { text } = ask({ next: NEXT, 'merge-queue': QUEUE, 'build-plan': PLAN }, { _: ['next'] });
  assert.match(text, /start next: none — cannot say: next-job's pick could not be worked out/);
  assert.doesNotMatch(text, /start next: m4/);
});

test('ask next with the owner\'s stop names nothing, as next-job hands out nothing', () => {
  const stopped = { ...RECORDS, stop: { data: { stopped: true, words: 'Instruction: stop.' }, words: '' } };
  const { text } = askPicked({ next: NEXT, 'merge-queue': QUEUE, 'build-plan': PLAN }, { _: ['next'] }, stopped);
  assert.match(text, /start next: none — the owner's stop stands: "Instruction: stop\."/);
});

test('ask next surfaces the halt and names nothing; no charter recorded reads as the default purpose, not unknown (X1)', () => {
  const halt = { words: 'Instruction: stop proddy development.', at: '2026-12-06T08:00:00Z' };
  const n = { charter: { kind: 'ordinary', n: null, words: null, notices: 'hold', fed: false }, next: null, why: 'the owner\'s stop stands: "Instruction: stop proddy development."' };
  const { text } = ask({ next: n, 'merge-queue': { ...QUEUE, halt, ready: [{ ...QUEUE.ready[0], verdict: 'held', held_by: 'halt' }] }, 'build-plan': { ...PLAN, halt } }, { _: ['next'] });
  assert.match(text, /HALT: the owner's stop stands: "Instruction: stop proddy development\." \(since 2026-12-06T08:00:00Z\)/);
  assert.match(text, /focus: none recorded — the default purpose stands \(ordinary/);
  assert.doesNotMatch(text, /GATING UNKNOWN|gating-unknown|not fed/);
  assert.match(text, /m2 \(2\): held by the owner's stop/);
  // an older service's answer for no charter (kind null, fed false) reads the same: known none, the default stands
  const old = ask({ next: { ...n, charter: { kind: null, n: null, words: null, notices: 'hold', fed: false } }, 'merge-queue': QUEUE, 'build-plan': PLAN }, { _: ['next'] }).text;
  assert.match(old, /focus: none recorded — the default purpose stands/);
});

test('ask depends <module>: its state and job, providers and users with theirs, its merge and what it holds', () => {
  const d = {
    module: 'm2', declared: true, build_state: 'ready-to-merge', order: 2, converted: true, frozen: false, reentry_pending: false, notice_open: false, own_fail_count: 1,
    design_question_at: null, halt: null,
    job: { pr: 2, kind: 'ordinary', tracked: true, build_state: 'ready-to-merge', ready: true, blocked: false, held: false, why: null },
    merge: { verdict: 'waits', holders: ['m1'], uses_known: true },
    providers: [{ module: 'm1', declared: true, order: 1, build_state: 'in-progress', job: { pr: 1, kind: 'ordinary', tracked: true, build_state: 'in-progress', ready: false, blocked: false, held: false, why: 'no test run recorded' } }],
    users: [{ module: 'm3', declared: true, order: 3, build_state: 'blocked-provider', job: { pr: 3, kind: 'ordinary', tracked: true, build_state: 'blocked-provider', ready: false, blocked: true, held: false, why: 'blocked by m2', by: 'm2' } }],
    holds: [{ module: 'm5', pr: 5 }],
  };
  const { text, seen } = ask({ depends: d }, { _: ['depends', 'm2'] });
  assert.ok(seen[0].includes('/depends?module=m2'), seen[0]);
  assert.match(text, /^# ask depends m2: what depends on what/);
  assert.match(text, /m2: ready-to-merge, order 2; converted; 1 own failed run/);
  assert.match(text, /its job 2 \(ordinary, ready-to-merge\): ready \(its pass stands\)/);
  assert.match(text, /its merge: waits for m1/);
  assert.match(text, /uses \(its providers\): 1\n {2}m1 \(order 1\): in-progress; job 1 .*no test run recorded — holds its merge/);
  assert.match(text, /used by \(its users\): 1\n {2}m3 \(order 3\): blocked-provider; job 3 .*blocked by m2/);
  assert.match(text, /its open job holds the merge of: m5 \(5\)/);
});

test('ask depends: an undeclared module is "cannot say", and a held-flaw module names its design question', () => {
  const u = ask({ depends: { module: 'zz', declared: false, providers: [], users: [], job: null } }, { _: ['depends', 'zz'] }).text;
  assert.match(u, /cannot say: zz is not declared in the store, so its providers and users are not known/);
  const h = ask({ depends: { module: 'm3', declared: true, build_state: 'held-flaw', order: 3, converted: true, design_question_at: '2026-12-06T10:04:00Z', job: { pr: 3, kind: 'ordinary', tracked: true, build_state: 'held-flaw', held: true }, merge: null, providers: [], users: [], holds: [] } }, { _: ['depends', 'm3'] }).text;
  assert.match(h, /design question with ARCH since 2026-12-06T10:04:00Z/);
  assert.match(h, /job 3 \(ordinary, held-flaw\): held-flaw: a design question is with ARCH/);
});

test('ask happened and ask why <module>: worked out from the round\'s job rows, the notices not dealt with and the module\'s state', () => {
  const LEDGER = { jobs: [
    { pr: 6, module: 'm9', kind: 'ordinary', opened: '2026-12-06T08:00:00Z', runs: 1, last_run: { at: '2026-12-06T08:30:00Z', passed: true }, ready_since: '2026-12-06T08:30:00Z', ended: '2026-12-06T08:40:00Z', end_state: 'merged', blocked: null },
    { pr: 7, module: 'm0', kind: 'ordinary', opened: '2026-12-06T09:05:00Z', runs: 2, last_run: { at: '2026-12-06T09:20:00Z', passed: true }, ready_since: '2026-12-06T09:20:00Z', ended: '2026-12-06T09:30:00Z', end_state: 'merged', blocked: null },
    { pr: 1, module: 'm1', kind: 'ordinary', opened: '2026-12-06T09:40:00Z', runs: 1, last_run: { at: '2026-12-06T09:50:00Z', passed: false }, ready_since: null, ended: null, end_state: 'open', blocked: null },
  ] };
  const NOTICES = [{ module: 'm1', provider: 'm0', pr: 7, items: ['parseDay'], line: 'parseDay: its bound narrowed', job: 1 }, { module: 'm8', provider: 'm9', pr: 5, items: [], line: '', job: null }];
  const D3 = { module: 'm3', declared: true, build_state: 'held-flaw', design_question_at: '2026-12-06T10:04:00Z' };
  const h = ask({ 'build-plan': PLAN, ledger: LEDGER, notices: { notices: NOTICES }, depends: D3 }, { _: ['happened'] }).text;
  assert.match(h, /^# ask happened: what happened in t1 round 2, since 2026-12-06T09:00:00Z, newest first \(9 event\(s\)\)/);
  assert.equal(h.includes('m9 (6)'), false, 'a job of an earlier round is not this round\'s');
  assert.match(h, /\n {2}2026-12-06T10:04:00Z m3 held: a design question is with ARCH\n {2}2026-12-06T09:50:00Z m1 \(1\) failed \(its run 1\)\n {2}2026-12-06T09:40:00Z m1 \(1\) opened \(ordinary\)\n {2}2026-12-06T09:30:00Z m0 \(7\) merged\n {2}2026-12-06T09:30:00Z m1 told of m0's merge #7 \(items parseDay\): parseDay: its bound narrowed; on its job 1\n/);
  assert.match(h, /\(an earlier round\) m8 told of m9's merge #5; waiting to be tried$/);
  const D1 = { module: 'm1', declared: true, build_state: 'in-progress', converted: true, notice_open: true, own_fail_count: 1, design_question_at: null, signal_at: '2026-12-06T09:45:00Z', reentry_pending: false,
    job: { pr: 1, kind: 'ordinary', tracked: true, build_state: 'in-progress', ready: false, why: 'its newest run failed (2026-12-06T09:50:00Z)' } };
  const w = ask({ 'build-plan': PLAN, notices: (path) => ({ notices: path.includes('module=m1') ? [NOTICES[0]] : [] }), depends: D1 }, { _: ['why', 'm1'] }).text;
  assert.equal(w, ['# ask why m1: why it is in the build plan', 'm1: in-progress, in the build plan',
    "  a notice not dealt with: m0's merge #7 (items parseDay): parseDay: its bound narrowed; on its job 1",
    '  a notice reached its open job after its tests: its pass no longer counts until it runs them again', '  1 failed run(s) of its own',
    '  its job 1 (ordinary, in-progress): its newest run failed (2026-12-06T09:50:00Z)',
    "  a change signalled at 2026-12-06T09:45:00Z that no job took up (a requirement or its tests changed, a walk found a flaw, or a provider's reference moved)"].join('\n'));
});

test('ask ahead: the derived plan in order with its holds, the frontier, the purpose, what the round owes', () => {
  const { text, seen } = ask({ 'build-plan': PLAN }, { _: ['ahead'] });
  assert.equal(seen.length, 1);
  assert.match(text, /focus: ordinary, the owner's words: "every kind"/);
  assert.match(text, /purpose: default \(ordinary\); it ends when no unmet requirement remains/);
  assert.match(text, /round: t1 round 2, since 2026-12-06T09:00:00Z/);
  assert.match(text, /merge-frontier: m0 \(order 0, pr 7\) — it and every earlier module are frozen/);
  assert.match(text, /plan: 3 module\(s\)\n {2}1\. m1: in-progress, ordinary\n {2}2\. m2: ready-to-merge, ordinary, notice unanswered\n {2}4\. m4: needs-conversion, conversion/);
  assert.match(text, /held with ARCH \(a design question\): 1\n {2}m3/);
  assert.match(text, /m0 \(re-enters\)/);
  assert.match(text, /settled: 5; superseded: 0/);
  assert.match(text, /owed: 1 archive\(s\)\n/);
  // no charter recorded: the default purpose stands (X1), nothing held for it; no modules at all: cannot say
  const g = ask({ 'build-plan': { ...PLAN, focus: { kind: 'ordinary', n: null, notices: 'hold', words: null, fed: false } } }, { _: ['ahead'] }).text;
  assert.match(g, /focus: none recorded — the default purpose stands/);
  assert.match(g, /1\. m1: in-progress, ordinary\n/);
  const empty = ask({ 'build-plan': { ...PLAN, frontier: null, plan: [], held: [], merged_frozen: [], settled: 0, archive_owed: [], notices_owed: [] } }, { _: ['ahead'] }).text;
  assert.match(empty, /cannot say: the store holds no declared module/);
});

test('every answer is bounded: --max cuts the lists, counting what it left out, and never passes the cap', () => {
  const many = { ...PLAN, plan: Array.from({ length: 400 }, (_, i) => ({ module: `module-${i}`, order: i, build_state: 'needs-work', work: 'ordinary', frozen: false, reentry_pending: false, notice_open: false })) };
  const big = ask({ 'build-plan': many }, { _: ['ahead'] }).text;
  assert.ok(Buffer.byteLength(big) <= ASK_MAX, Buffer.byteLength(big));
  assert.match(big, /\(\+\d+ more\)/);
  const small = ask({ 'build-plan': many }, { _: ['ahead'], max: '600' }).text;
  assert.ok(Buffer.byteLength(small) <= 600, Buffer.byteLength(small));
  // fit itself: a text that no list cut can shrink is cut at a line, marked, within the cap
  const t = fit(() => Array.from({ length: 100 }, (_, i) => `line ${i} ${'x'.repeat(40)}`).join('\n'), 500);
  assert.ok(Buffer.byteLength(t) <= 500);
  assert.match(t, /cut to fit the byte cap/);
});

test('cannot say where the service does not answer the view (an older p4-state, 404); other failures stay failures', () => {
  const { text } = ask({}, { _: ['depends', 'm1'] });
  assert.match(text, /^# ask depends m1\ncannot say: the state service does not answer \/depends/);
  const read = () => { throw new Error('boom'); };
  assert.throws(() => answer(read, 'ahead'), /boom/);
});

test('ask refuses a bad question, a depends with no module, a bad --max, and a product with no service', () => {
  const svc = fakeService({});
  const { ctx } = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: svc.call });
  assert.throws(() => askCmd(ctx, { _: ['whence'] }), /ask next \| depends <module> \| happened \| ahead \| why <module>/);
  assert.throws(() => askCmd(ctx, { _: ['moved'] }), /ask next \| depends <module> \| happened/);
  assert.throws(() => askCmd(ctx, { _: ['why'] }), /ask why <module>/);
  assert.throws(() => askCmd(ctx, { _: ['depends'] }), /ask depends <module>/);
  assert.throws(() => askCmd(ctx, { _: ['next'], max: 'lots' }), /--max/);
  assert.equal(svc.seen.length, 0);
  const { ctx: noSvc } = ctxFor(makeRepo({ ...productFiles(), 'process.json': config() }), fakeGitHub(), { serviceCall: svc.call });
  assert.throws(() => askCmd(noSvc, { _: ['next'] }), /no state service is configured/);
});

test('ask is one command in the table, with its help', () => {
  const out = [];
  assert.equal(main(['ask', '--help'], { log: (l) => out.push(l) }), 0);
  assert.match(out[0], /^ask <next \| depends <module> \| happened \| ahead \| why <module>>/);
});

