// Fail if not recorded (build-plan redesign decision 6): a command whose fact the store does not take fails, with one plain
// line naming what it did on GitHub, the fact, and to run the same command again once the store answers; nothing is spooled.
// Running it again sends the same fact under the same key and succeeds, not failing on GitHub's "already done". Proven here
// for merge (a pull request merged on GitHub whose job.merged the store refused, and one whose branch's uses.merged it did not
// record), state write (the owner's stop, through the store's real fold: test/sim/store.mjs) and a job fact (test's run).
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { JOB_MARK, close, merge, stateWrite } from '../lib/commands.mjs';
import { testCmd } from '../lib/testrun.mjs';
import { block, parseBlock } from '../lib/github.mjs';
import { readSpool } from '../lib/spool.mjs';
import { TEST_MARK } from '../lib/testrecord.mjs';
import { jobKey, testsInstance } from '../lib/jobevents.mjs';
import { git } from '../lib/util.mjs';
import { commit, config, ctxFor, fakeGitHub, makeRepo, productFiles, mergeCommit } from './helpers.mjs';
import { makeClock } from './sim/product.mjs';
import { simStore } from './sim/store.mjs';
import { memoryStore } from './usesservice.mjs';
import { withUsesFiles } from './usesfiles.mjs';

process.env.P4_SPOOL_DIR = mkdtempSync(join(tmpdir(), 'p4-write-order-spool-'));

const STATE = { state: { url: 'https://svc.example', product: 'proddy' } };
const serviceFiles = () => ({ ...productFiles(), 'process.json': config(STATE) });
const AGAIN = /run the same command again once the store answers$/;

// A store that answers reads; `o.writes` false refuses every write as the Worker's "not recorded" 500 does (an unreachable
// failure, as syncCall makes a 5xx). It keeps the keys it took, so a re-send is answered duplicate.
function store({ queue = { ready: [], not_ready: [] } } = {}) {
  const o = { writes: true };
  const posted = [];
  const keys = new Set();
  const call = (_cfg, path, { method = 'GET', body } = {}) => {
    if (method === 'GET' && /\/records(\?|$)/.test(path)) return { 'standing-notes': { data: { notes: [] }, words: '' } };
    if (method === 'GET' && /\/merge-queue(\?|$)/.test(path)) return queue;
    if (method === 'GET' && /\/uses$/.test(path)) return { modules: {}, caps: {} }; // a store that counts no notices
    if (method === 'POST' && /\/events$/.test(path)) {
      if (!o.writes) { const e = new Error('the state service answered 500: not recorded'); e.unreachable = true; throw e; }
      const duplicate = keys.has(body.key);
      keys.add(body.key);
      if (!duplicate) posted.push(body);
      return { seq: posted.length, duplicate };
    }
    throw new Error(`fake service: no ${method} ${path}`);
  };
  return { call, posted, o };
}

test('merge: GitHub merged, the store refused the merge\'s facts: the command fails naming both; a re-run records it, GitHub not asked again', () => {
  const gh = fakeGitHub();
  const pr = gh.createPR('o/product', { head: 'job/orders.1', base: 'tranche', draft: false });
  const svc = store({ queue: { ready: [{ pr: pr.number, module: 'orders', verdict: 'merges', uses_known: true, holders: [] }], not_ready: [] } });
  const { ctx } = ctxFor(makeRepo(serviceFiles()), gh, { serviceCall: svc.call });
  svc.o.writes = false;
  assert.throws(() => merge(ctx, pr.number), (e) => {
    assert.equal(e.notRecorded, true);
    assert.match(e.message, new RegExp(`^merged pull request ${pr.number} on GitHub, but the store did not record job\\.mergedby of pull request ${pr.number} \\(`));
    assert.match(e.message, AGAIN);
    return true;
  });
  assert.equal(gh.s.calls.filter((c) => c[0] === 'merge').length, 1);
  assert.deepEqual(readSpool('proddy'), [], 'nothing is spooled');
  Object.assign(gh.getPR('o/product', pr.number), { state: 'closed', merged_at: '2026-11-20T10:00:00Z', merge_commit_sha: 'm'.repeat(40) }); // as GitHub holds it
  // the store answers again: the same command records the merge and succeeds
  svc.o.writes = true;
  const { ctx: again, out } = ctxFor(makeRepo(serviceFiles()), gh, { serviceCall: svc.call });
  assert.equal(merge(again, pr.number), 0);
  assert.equal(gh.s.calls.filter((c) => c[0] === 'merge').length, 1, 'GitHub is not asked to merge again');
  assert.deepEqual(svc.posted.map((e) => e.key), [`import:job.mergedby:${pr.number}`, `import:job.merged:${pr.number}`]);
  assert.match(out.join('\n'), /is merged already .*its merge is recorded in the store/);
  // once more: both are duplicates, and it still succeeds
  assert.equal(merge(again, pr.number), 0);
  assert.equal(svc.posted.length, 2);
});

test('state write stop: the store refuses the write: the command fails, the stop is not in the store; a re-run writes it (G5)', () => {
  const clock = makeClock();
  const st = simStore({ clock, product: 'proddy' });
  const { ctx } = ctxFor(makeRepo(serviceFiles()), fakeGitHub(), { serviceCall: st.call });
  const file = join(mkdtempSync(join(tmpdir(), 'p4-stop-')), 'stop.json');
  writeFileSync(file, JSON.stringify({ stopped: true, words: 'Instruction: stop', since: clock.iso(), by: 'the owner' }));
  st.o.outage = 'write5xx';
  assert.throws(() => stateWrite(ctx, 'stop', { _: [], from: file }), (e) => e.notRecorded && /^the store did not record the stop record \(.*not recorded.*\); run the same command again once the store answers$/.test(e.message));
  st.o.outage = null;
  assert.equal(st.rec('stop'), null, 'the store holds no stop: the owner was told it did not land');
  assert.deepEqual(readSpool('proddy'), []);
  // the same command again: the store lacks it, so it is written
  assert.equal(stateWrite(ctx, 'stop', { _: [], from: file }), 0);
  assert.equal(st.rec('stop').stopped, true);
  const n = st.events().length;
  // and again: the store holds the same record, so nothing is written
  assert.equal(stateWrite(ctx, 'stop', { _: [], from: file }), 0);
  assert.equal(st.events().length, n);
});

test('test: the run is written on GitHub, its job.tests not recorded: the command fails; a re-run records that run and runs nothing', () => {
  const root = makeRepo(serviceFiles());
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  git(['checkout', '-q', '-b', 'job/orders/1'], { cwd: root });
  const gh = fakeGitHub();
  const svc = store();
  const { ctx, out } = ctxFor(root, gh, { serviceCall: svc.call });
  const pr = gh.createPR('o/product', { head: 'job/orders/1', base: 'tranche', draft: true });
  gh.addComment('o/product', pr.number, block(JOB_MARK, { module: 'orders', work: ['R2'], kind: 'ordinary' }));
  const sha = commit(root, { 'src/orders/index.mjs': "export const o = 1;\n" });
  git(['push', '-q', 'origin', 'HEAD:refs/heads/job/orders/1'], { cwd: root });
  pr.head.sha = sha;
  let ran = 0;
  const runner = () => { ran += 1; return [{ name: 'orders', ok: true, passed: 1, failed: 0, code: 0, check: { code: 0, out: '' } }]; };
  svc.o.writes = false;
  assert.throws(() => testCmd(ctx, pr.number, { runner }), (e) => e.notRecorded
    && new RegExp(`^wrote the test record \\(pass\\) on pull request ${pr.number}, but the store did not record job\\.head of pull request ${pr.number} `).test(e.message) && AGAIN.test(e.message)); // its head goes first (part 2)
  assert.equal(ran, 1);
  const record = () => gh.s.comments.map((c) => parseBlock(c.body, TEST_MARK)).find(Boolean)?.data;
  const first = record();
  assert.equal(first.result, 'pass');
  // the store answers: the same command sends that run's fact under its own key and runs nothing
  svc.o.writes = true;
  out.length = 0;
  assert.equal(testCmd(ctx, pr.number, { runner }), 0);
  assert.equal(ran, 1, 'nothing ran again');
  assert.deepEqual(record(), first, 'the record is not rewritten');
  assert.deepEqual(svc.posted.map((e) => e.key), [`import:job.tests:${pr.number}:${sha}:run-${first.run}`, `import:job.head:${pr.number}:${sha}`]);
  assert.match(out.join('\n'), /was not in the store; it is recorded now, and nothing was run/);
  // once the run is held, test runs the tests as before (the re-sent run answers duplicate)
  assert.equal(testCmd(ctx, pr.number, { runner }), 0);
  assert.equal(ran, 2);
});

test('test pauses before acting when the store does not answer: the last run is re-sent first, so nothing is pushed or written', () => {
  const root = makeRepo(serviceFiles());
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  git(['checkout', '-q', '-b', 'job/orders/1'], { cwd: root });
  const gh = fakeGitHub();
  const svc = store();
  const { ctx } = ctxFor(root, gh, { serviceCall: svc.call });
  const pr = gh.createPR('o/product', { head: 'job/orders/1', base: 'tranche', draft: true });
  gh.addComment('o/product', pr.number, block(JOB_MARK, { module: 'orders', work: ['R2'], kind: 'ordinary' }));
  const sha = commit(root, { 'src/orders/index.mjs': "export const o = 1;\n" });
  git(['push', '-q', 'origin', 'HEAD:refs/heads/job/orders/1'], { cwd: root });
  pr.head.sha = sha;
  let ran = 0;
  const runner = () => { ran += 1; return [{ name: 'orders', ok: false, passed: 0, failed: 1, code: 1, check: { code: 0, out: '' }, out: '' }]; };
  assert.equal(testCmd(ctx, pr.number, { runner }), 1);
  const before = JSON.stringify(gh.s.comments);
  svc.o.writes = false;
  assert.throws(() => testCmd(ctx, pr.number, { runner }), (e) => e.notRecorded && /^the store did not record job\.tests/.test(e.message));
  assert.equal(ran, 1, 'no test ran');
  assert.equal(JSON.stringify(gh.s.comments), before, 'nothing written on GitHub');
});

test('close records the job\'s own facts GitHub holds before it closes: a run the job owed a re-run of is not lost (part 3)', () => {
  const root = makeRepo(serviceFiles());
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  git(['checkout', '-q', '-b', 'job/orders/1'], { cwd: root });
  const gh = fakeGitHub();
  const svc = store();
  const { ctx, out } = ctxFor(root, gh, { serviceCall: svc.call });
  const pr = gh.createPR('o/product', { head: 'job/orders/1', base: 'tranche', draft: true });
  gh.addComment('o/product', pr.number, block(JOB_MARK, { module: 'orders', work: ['R2'], kind: 'ordinary' }));
  const sha = commit(root, { 'src/orders/index.mjs': "export const o = 1;\n" });
  git(['push', '-q', 'origin', 'HEAD:refs/heads/job/orders/1'], { cwd: root });
  pr.head.sha = sha;
  const runner = () => [{ name: 'orders', ok: true, passed: 1, failed: 0, code: 0, check: { code: 0, out: '' } }];
  // the job's run is written on GitHub; the store takes none of it, and the job's session goes before it runs test again
  svc.o.writes = false;
  assert.throws(() => testCmd(ctx, pr.number, { runner }), (e) => e.notRecorded);
  const rec = gh.s.comments.map((c) => parseBlock(c.body, TEST_MARK)).find(Boolean).data;
  // the pull request is closed while the store does not answer: nothing is closed on GitHub (the facts go first)
  assert.throws(() => close(ctx, pr.number, { _: [] }), (e) => e.notRecorded && !/closed pull request/.test(e.message));
  assert.equal(gh.getPR('o/product', pr.number).state, 'open');
  svc.o.writes = true;
  out.length = 0;
  assert.equal(close(ctx, pr.number, { _: [] }), 0);
  const keys = svc.posted.map((e) => e.key);
  const run = keys.indexOf(jobKey('tests', pr.number, testsInstance(rec)));
  assert.ok(run >= 0, 'the run is recorded');
  assert.ok(run < keys.indexOf(jobKey('closed', pr.number)), 'before the close');
  assert.ok(keys.indexOf(jobKey('head', pr.number, sha)) < keys.indexOf(jobKey('closed', pr.number)));
  assert.match(out.join('\n'), /recorded 2 fact\(s\) of pull request \d+ the store lacked/);
});

test('merge: GitHub merged, the store did not record the branch\'s uses.merged: the command fails naming both; a re-run records it (part 3)', () => {
  const root = makeRepo(serviceFiles());
  const gh = fakeGitHub();
  const pr = gh.createPR('o/product', { head: 'job/orders.1', base: 'tranche', draft: false });
  pr.head.sha = 'a'.repeat(40);
  const merged = mergeCommit(root, pr, pr.head.sha);
  gh.mergePR = (slug, n, head) => { gh.s.calls.push(['merge', n, head]); return { merged: true, sha: merged }; };
  const svc = memoryStore({ product: 'proddy' });
  let down = false;
  const sent = [];
  const queue = { ready: [{ pr: pr.number, module: 'orders', verdict: 'merges', uses_known: true, holders: [] }], not_ready: [] };
  const call = (cfg, path, o = {}) => {
    if (/\/merge-queue/.test(path)) return queue;
    if (down && o.method === 'POST' && o.body?.kind === 'uses.merged') { const e = new Error('the state service answered 500: not recorded'); e.unreachable = true; throw e; }
    if (o.method === 'POST' && o.body?.kind === 'uses.merged') sent.push(o.body.body);
    return svc.call(cfg, path, o);
  };
  const { ctx } = ctxFor(root, gh, { serviceCall: call });
  down = true;
  assert.throws(() => merge(ctx, pr.number), (e) => e.notRecorded
    && new RegExp(`^merged pull request ${pr.number} on GitHub, but the store did not record the merge of job/orders\\.1's uses sets`).test(e.message) && AGAIN.test(e.message));
  Object.assign(pr, { state: 'closed', merged_at: '2026-11-20T10:00:00Z', merge_commit_sha: merged });
  down = false;
  assert.equal(merge(ctx, pr.number), 0);
  assert.equal(gh.s.calls.filter((c) => c[0] === 'merge').length, 1, 'GitHub is not asked to merge again');
  // (the branch held no set: the store answers it a duplicate, which changes nothing)
  assert.deepEqual(sent, [{ branch: 'job/orders.1', pr: pr.number, commit: merged, head: 'a'.repeat(40) }]);
});

test('close --nothing-to-change records the close as one that found nothing to change, under a key of its own; its re-run collapses (G6 b)', () => {
  const root = makeRepo(withUsesFiles(serviceFiles())); // each module's uses file as its code gives it, so the close does not rewrite one
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  git(['checkout', '-q', '-b', 'job/orders/1'], { cwd: root });
  git(['push', '-q', 'origin', 'HEAD:refs/heads/job/orders/1'], { cwd: root });
  const gh = fakeGitHub();
  const st = simStore({ clock: makeClock(), product: 'proddy' });
  const svc = { posted: [] };
  // the store does not answer the close's own fact (it takes the rest); the facts it took anew are kept
  let refuseClose = true;
  const call = (cfg, path, o = {}) => {
    if (refuseClose && o.method === 'POST' && o.body?.kind === 'job.closed') { const e = new Error('the state service answered 500: not recorded'); e.unreachable = true; throw e; }
    const r = st.call(cfg, path, o);
    if (o.method === 'POST' && /\/events$/.test(path) && !r?.duplicate) svc.posted.push(o.body);
    return r;
  };
  const { ctx } = ctxFor(root, gh, { serviceCall: call });
  const pr = gh.createPR('o/product', { head: 'job/orders/1', base: 'tranche', draft: true });
  gh.addComment('o/product', pr.number, block(JOB_MARK, { module: 'orders', work: ['notice from dates'], kind: 'told', notice_seq: 1 }));
  pr.head.sha = git(['rev-parse', 'HEAD'], { cwd: root });
  // GitHub closes it; the store does not record the close: the command fails, naming both
  assert.throws(() => close(ctx, pr.number, { _: [], 'nothing-to-change': 'the notice changes nothing here' }), (e) => e.notRecorded && /closed pull request/.test(e.message));
  assert.equal(gh.getPR('o/product', pr.number).state, 'closed');
  refuseClose = false;
  // the re-run, with the flag or without it (the job's record says it found nothing), sends the one fact; again, it collapses
  assert.equal(close(ctx, pr.number, { _: [] }), 0);
  assert.equal(close(ctx, pr.number, { _: [], 'nothing-to-change': 'the notice changes nothing here' }), 0);
  const closes = svc.posted.filter((e) => e.kind === 'job.closed');
  assert.deepEqual(closes.map((e) => [e.key, e.body]), [[jobKey('closed', pr.number, 'nothing-to-change'), { pr: pr.number, nothing_to_change: true }]]);
  // a plain close (no record that it found nothing) keeps the plain key and body, as import and reconcile send it
  const p2 = gh.createPR('o/product', { head: 'job/orders/1', base: 'tranche', draft: true });
  gh.addComment('o/product', p2.number, block(JOB_MARK, { module: 'orders', work: ['R2'], kind: 'ordinary' }));
  p2.head.sha = pr.head.sha;
  assert.equal(close(ctx, p2.number, { _: [] }), 0);
  const last = svc.posted.filter((e) => e.kind === 'job.closed').at(-1);
  assert.deepEqual([last.key, last.body], [jobKey('closed', p2.number), { pr: p2.number }]);
});
