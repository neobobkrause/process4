// A5 (design part 6 §7, approved 30 Nov): the tool declines a product's development while the owner's stop stands. The gate
// is `stopGate`, and next-job, open (a job), a job's merge and walk open call it. A non-job merge — a record of the owner's
// words, the version-move config, the state config — is administration, not development (part 4 §10 scopes the stop to jobs;
// part 6 §7 lands an update's merges while stopped), so merge gates only a job PR. It is fail-safe: where the shared state
// cannot be read (the service unreachable), a stop cannot be ruled out, so it declines; where no shared state exists yet, no
// stop can stand.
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

test('merge of a JOB pull request declines while a stop stands', () => {
  const { ctx, gh } = repoWithStop(STOP);
  gh.s.prs.push({ number: 7, state: 'open', draft: false, title: 'dates: job 2', head: { ref: 'job/dates.2', sha: 'd'.repeat(40) }, base: { ref: 'tranche' } });
  assert.throws(() => merge(ctx, 7), /stop stands/);
});

test('merge of a non-job pull request (a record/config/version move) proceeds past the stop gate while stopped', () => {
  const { ctx, out, gh } = repoWithStop(STOP);
  // The owner's own stop record PR, and the version-move/state-config PRs, are administration, not a job: the stop must not
  // block them, or the stop could not be recorded and an update could not land (design part 4 §10, part 6 §7).
  gh.s.prs.push({ number: 8, state: 'open', draft: false, title: "record: the owner's stop", head: { ref: 'work/stop-record', sha: 'e'.repeat(40) }, base: { ref: 'main' } });
  assert.doesNotThrow(() => merge(ctx, 8));
  assert.ok(out.some((l) => /merged pull request 8/.test(l)), 'the non-job merge lands while stopped');
});

test('walk open declines while a stop stands', () => {
  const { ctx } = repoWithStop(STOP);
  assert.throws(() => walkOpen(ctx, 'internal'), /stop stands/);
});

test('a JOB merge proceeds past the gate when the stop is cleared (then fails only for the missing PR)', () => {
  const { ctx } = repoWithStop({ stopped: false });
  // The stop does not block it; it gets past the gate and only then fails because PR 5 is absent.
  assert.throws(() => merge(ctx, 5), /there is no pull request 5/);
});
