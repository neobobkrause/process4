// A5 (design part 6 §7, approved 30 Nov): the tool declines work while the owner's stop stands. The gate is `stopGate`, and
// next-job, open (a job), merge and walk open call it first. It is fail-safe: where the shared state cannot be read (the
// service unreachable), a stop cannot be ruled out, so it declines; where no shared state exists yet, no stop can stand.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { merge, nextJob, stopGate } from '../lib/commands.mjs';
import { walkOpen } from '../lib/walk.mjs';
import { PRODUCT_RECORDS, create, writeRecord } from '../lib/state.mjs';
import { config, ctxFor, fakeGitHub, makeRepo, productFiles } from './helpers.mjs';

const STOP = { stopped: true, account: 'the first account', since: '2026-11-27T06:06Z', words: 'Instruction: stop all work' };

// A GitHub-backend repo (productFiles names no state service) with the shared-state issue made and, optionally, a stop set.
function repoWithStop(stop) {
  const gh = fakeGitHub();
  const { issue, records } = create(gh, 'o/product', PRODUCT_RECORDS, () => {});
  if (stop) writeRecord(gh, 'o/product', issue, records, 'stop', stop);
  const { ctx, out } = ctxFor(makeRepo(productFiles()), gh);
  return { ctx, out, gh };
}

test('stopGate declines with the owner\'s words when a stop stands (records passed)', () => {
  const { ctx } = ctxFor(makeRepo(productFiles()), fakeGitHub());
  assert.throws(() => stopGate(ctx, { stop: { data: STOP } }), /stop stands: "Instruction: stop all work"/);
});

test('stopGate proceeds on a cleared stop or no stop record (records passed)', () => {
  const { ctx } = ctxFor(makeRepo(productFiles()), fakeGitHub());
  assert.doesNotThrow(() => stopGate(ctx, { stop: { data: { stopped: false } } }));
  assert.doesNotThrow(() => stopGate(ctx, {}));
});

test('stopGate self-reads the GitHub state: declines on a standing stop, proceeds with no issue', () => {
  const standing = repoWithStop(STOP);
  assert.throws(() => stopGate(standing.ctx), /stop stands/);
  // No shared-state issue at all: no stop can stand, so it proceeds.
  const { ctx } = ctxFor(makeRepo(productFiles()), fakeGitHub());
  assert.doesNotThrow(() => stopGate(ctx));
});

test('stopGate is fail-safe: an unreachable state service makes it decline', () => {
  const STATE = { state: { url: 'https://svc.example', product: 'proddy' } };
  const root = makeRepo({ ...productFiles(), 'process.json': config(STATE) });
  const call = () => { const e = new Error('the state service did not answer'); e.unreachable = true; throw e; };
  const { ctx } = ctxFor(root, fakeGitHub(), { serviceCall: call });
  assert.throws(() => stopGate(ctx), /unreachable|declining/);
});

test('next-job declines while a stop stands', () => {
  const { ctx } = repoWithStop(STOP);
  assert.throws(() => nextJob(ctx), /stop stands/);
});

test('merge declines while a stop stands, before it needs the pull request', () => {
  const { ctx } = repoWithStop(STOP);
  assert.throws(() => merge(ctx, 5), /stop stands/); // PR 5 does not exist; the gate fires first
});

test('walk open declines while a stop stands', () => {
  const { ctx } = repoWithStop(STOP);
  assert.throws(() => walkOpen(ctx, 'internal'), /stop stands/);
});

test('merge proceeds past the gate when the stop is cleared (then fails only for the missing PR)', () => {
  const { ctx } = repoWithStop({ stopped: false });
  // The stop does not block it; it gets past the gate and only then fails because PR 5 is absent.
  assert.throws(() => merge(ctx, 5), /there is no pull request 5/);
});
