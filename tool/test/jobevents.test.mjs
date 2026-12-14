// The live job-event mirror (tool/lib/jobevents.mjs): as the job commands run they also send the job's lifecycle facts to
// the state service, under the same natural keys import and reconcile use, so a fact collapses to one event. A no-op with no
// service; a fact not recorded fails the command, naming it (build-plan redesign decision 6: no spool).
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { actingSession, jobKey, sendJobEvent, sendModuleUses } from '../lib/jobevents.mjs';
import { config, ctxFor, fakeGitHub, makeRepo, productFiles, noticeRoutes } from './helpers.mjs';


const STATE = { state: { url: 'https://svc.example', product: 'proddy' } };
const serviceRepo = () => makeRepo({ ...productFiles(), 'process.json': config(STATE) });

function fakeService({ down = false, throwError = null } = {}) {
  const posted = [];
  const call = (_cfg, path, { method = 'GET', body } = {}) => {
    if (method === 'POST' && /\/events$/.test(path)) {
      if (down) { const e = new Error('the state service did not answer'); e.unreachable = true; throw e; }
      if (throwError) throw new Error(throwError);
      posted.push(body);
      return { seq: posted.length, at: '2026-12-01T00:00:00Z', duplicate: false };
    }
    { const a = noticeRoutes(method, path, body, typeof posted === 'undefined' ? [] : posted); if (a !== undefined) return a; }
    throw new Error(`fake service: no ${method} ${path}`);
  };
  return { call, posted };
}

test('jobKey is the shared natural key import and reconcile use', () => {
  assert.equal(jobKey('opened', 123), 'import:job.opened:123');
  assert.equal(jobKey('merged', 7), 'import:job.merged:7');
  assert.equal(jobKey('tests', 7, 'abc123'), 'import:job.tests:7:abc123');
  assert.equal(jobKey('closed', 7, ''), 'import:job.closed:7');
});

test('actingSession reads the harness session id, or null', () => {
  assert.equal(actingSession({ CLAUDE_CODE_REMOTE_SESSION_ID: 'session_xxxxxxxxxxxxxxxx' }), 'session_xxxxxxxxxxxxxxxx');
  assert.equal(actingSession({}), null);
});

test('sendJobEvent is a no-op where no state service is configured', () => {
  const svc = fakeService();
  const { ctx } = ctxFor(makeRepo(productFiles()), fakeGitHub(), { serviceCall: svc.call });
  const r = sendJobEvent(ctx, 'opened', 5, { pr: 5, module: 'orders', kind: 'ordinary' });
  assert.deepEqual(r, { skipped: true });
  assert.equal(svc.posted.length, 0);
});

test('sendJobEvent sends the event with a job.<kind> kind and the shared key where a service is configured', () => {
  const svc = fakeService();
  const { ctx } = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: svc.call });
  const r = sendJobEvent(ctx, 'opened', 5, { pr: 5, module: 'orders', kind: 'ordinary', session: null, started_by: 'session_aaaaaaaaaaaaaaaa' });
  assert.deepEqual(r, { sent: true, duplicate: false });
  assert.equal(svc.posted.length, 1);
  assert.equal(svc.posted[0].kind, 'job.opened');
  assert.equal(svc.posted[0].key, 'import:job.opened:5');
  assert.deepEqual(svc.posted[0].body, { pr: 5, module: 'orders', kind: 'ordinary', session: null, started_by: 'session_aaaaaaaaaaaaaaaa' });
});

test('sendJobEvent carries the extra key part (a test record commit)', () => {
  const svc = fakeService();
  const { ctx } = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: svc.call });
  sendJobEvent(ctx, 'tests', 5, { pr: 5, passed: true }, { extra: 'deadbeef' });
  assert.equal(svc.posted[0].key, 'import:job.tests:5:deadbeef');
});

test('sendJobEvent fails the command on a service outage, naming what it did and the fact; nothing is spooled (decision 6)', () => {
  const svc = fakeService({ down: true });
  const { ctx } = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: svc.call });
  assert.throws(() => sendJobEvent(ctx, 'merged', 9, { pr: 9 }, { did: 'merged pull request 9 on GitHub' }), (e) => {
    assert.equal(e.notRecorded, true);
    assert.match(e.message, /^merged pull request 9 on GitHub, but the store did not record job\.merged of pull request 9 \(.*\); run the same command again once the store answers$/);
    return true;
  });
});

test('sendJobEvent fails on a refusal too, saying the store refused the fact; with `held`, a 409 counts as recorded', () => {
  const svc = fakeService({ throwError: 'the state service answered 409: conflicting body' });
  const { ctx } = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: svc.call });
  assert.throws(() => sendJobEvent(ctx, 'closed', 9, { pr: 9 }), (e) => !e.notRecorded && /the store refused job\.closed of pull request 9 \(.*409/.test(e.message));
  assert.deepEqual(sendJobEvent(ctx, 'mergedby', 9, { pr: 9, by: 's' }, { held: true }), { held: true });
});

const USES = { module: 'orders', written: { commit: 'c', tool: 't' }, providers: ['dates'], uses: [], outside: [], orderFaults: [], copies: [], packages: [] };

test('sendModuleUses sends a partial module.declared with a module\'s head providers; no-op without a service', () => {
  const svc = fakeService();
  const repo = makeRepo({ ...productFiles(), 'process.json': config(STATE), 'process/modules/orders.uses.json': USES });
  const { ctx } = ctxFor(repo, fakeGitHub(), { serviceCall: svc.call });
  const r = sendModuleUses(ctx, ['orders']);
  assert.deepEqual(r.sent, ['orders']);
  const ev = svc.posted.find((e) => e.kind === 'module.declared');
  assert.deepEqual(ev.body.modules, [{ name: 'orders', uses: ['dates'] }]);
  assert.ok(ev.key.startsWith('module.uses:orders:'));
  // no service configured: a no-op, nothing posted
  const svc2 = fakeService();
  const { ctx: ctx2 } = ctxFor(makeRepo({ ...productFiles(), 'process/modules/orders.uses.json': USES }), fakeGitHub(), { serviceCall: svc2.call });
  assert.deepEqual(sendModuleUses(ctx2, ['orders']), { skipped: true });
  assert.equal(svc2.posted.length, 0);
  // a module with no uses file at head is skipped (import/reconcile cover imports-based providers)
  const svc3 = fakeService();
  const { ctx: ctx3 } = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: svc3.call });
  assert.deepEqual(sendModuleUses(ctx3, ['dates']).sent, []);
  assert.equal(svc3.posted.length, 0);
});

// The notice→users mirror: the merge tells the store each told module, with the items of the provider it was told of.

