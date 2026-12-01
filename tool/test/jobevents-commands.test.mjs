// The live job-event mirror, at the command sites (records-store unit 2). jobevents.test.mjs proves the helper; these prove
// that the commands call it with the right kind, key and body. push --blocked/--unblocked and test touch no shared state, so
// a fake service that handles only POST /events is enough (open and merge also read the state backend and are covered there).
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { JOB_MARK, push } from '../lib/commands.mjs';
import { testCmd } from '../lib/testrun.mjs';
import { block } from '../lib/github.mjs';
import { git } from '../lib/util.mjs';
import { commit, config, ctxFor, fakeGitHub, makeRepo, productFiles } from './helpers.mjs';

process.env.P4_SPOOL_DIR = mkdtempSync(join(tmpdir(), 'p4-jobevents-cmd-spool-'));

const STATE = { state: { url: 'https://svc.example', product: 'proddy' } };
const serviceFiles = () => ({ ...productFiles(), 'process.json': config(STATE) });

// A fake state service that captures the events posted to it; it answers no GET, so a command that read the state backend
// here would fail loudly rather than pass silently — these tests use only commands that do not.
function fakeService() {
  const posted = [];
  const call = (_cfg, path, { method = 'GET', body } = {}) => {
    if (method === 'POST' && /\/events$/.test(path)) { posted.push(body); return { seq: posted.length, at: '2026-12-01T00:00:00Z', duplicate: false }; }
    throw new Error(`fake service: no ${method} ${path}`);
  };
  return { call, posted };
}

const USES = "import { d } from '../dates/index.mjs';\nexport const o = d + 1;\n";

test('push --blocked sends job.blocked with the block\'s by and why', () => {
  const root = makeRepo(serviceFiles());
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  git(['checkout', '-q', '-b', 'job/orders/1'], { cwd: root });
  const gh = fakeGitHub();
  const svc = fakeService();
  const { ctx } = ctxFor(root, gh, { serviceCall: svc.call });
  const pr = gh.createPR('o/product', { head: 'job/orders/1', base: 'tranche', draft: true });
  assert.equal(push(ctx, { _: ['dates refuses a leap day'], blocked: 'dates' }), 0);
  const ev = svc.posted.find((e) => e.kind === 'job.blocked');
  assert.ok(ev, 'a job.blocked event was posted');
  assert.equal(ev.key, `import:job.blocked:${pr.number}`);
  assert.deepEqual(ev.body, { pr: pr.number, by: 'dates', why: 'dates refuses a leap day' });
});

test('push --unblocked sends job.unblocked', () => {
  const root = makeRepo(serviceFiles());
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  git(['checkout', '-q', '-b', 'job/orders/1'], { cwd: root });
  const gh = fakeGitHub();
  const svc = fakeService();
  const { ctx } = ctxFor(root, gh, { serviceCall: svc.call });
  const pr = gh.createPR('o/product', { head: 'job/orders/1', base: 'tranche', draft: true });
  assert.equal(push(ctx, { _: [], unblocked: 'dates merged; going on' }), 0);
  const ev = svc.posted.find((e) => e.kind === 'job.unblocked');
  assert.ok(ev, 'a job.unblocked event was posted');
  assert.equal(ev.key, `import:job.unblocked:${pr.number}`);
  assert.deepEqual(ev.body, { pr: pr.number });
});

test('push on a work/ branch (not a job) sends no job event', () => {
  const root = makeRepo(serviceFiles());
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  git(['checkout', '-q', '-b', 'work/a-change'], { cwd: root });
  const gh = fakeGitHub();
  const svc = fakeService();
  const { ctx } = ctxFor(root, gh, { serviceCall: svc.call });
  gh.createPR('o/product', { head: 'work/a-change', base: 'tranche', draft: true });
  assert.equal(push(ctx, { _: [], unblocked: 'going on' }), 0);
  assert.equal(svc.posted.length, 0);
});

test('test sends job.tests with passed and the commit as the key\'s extra', () => {
  const root = makeRepo(serviceFiles());
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  git(['checkout', '-q', '-b', 'job/orders/1'], { cwd: root });
  const gh = fakeGitHub();
  const svc = fakeService();
  const { ctx } = ctxFor(root, gh, { serviceCall: svc.call });
  const pr = gh.createPR('o/product', { head: 'job/orders/1', base: 'tranche', draft: true });
  gh.addComment('o/product', pr.number, block(JOB_MARK, { module: 'orders', work: ['R2'], kind: 'ordinary' }));
  // One commit on the branch, pushed, with the pull request's head at it (as p4 test requires).
  const sha = commit(root, { 'src/orders/index.mjs': USES });
  git(['push', '-q', 'origin', 'HEAD:refs/heads/job/orders/1'], { cwd: root });
  pr.head.sha = sha;
  const runner = () => [{ name: 'orders', ok: true, passed: 1, failed: 0, code: 0, check: { code: 0, out: '' } }];
  assert.equal(testCmd(ctx, pr.number, { runner }), 0);
  const ev = svc.posted.find((e) => e.kind === 'job.tests');
  assert.ok(ev, 'a job.tests event was posted');
  assert.equal(ev.key, `import:job.tests:${pr.number}:${sha}`);
  assert.deepEqual(ev.body, { pr: pr.number, passed: true, count: 1 });
});
