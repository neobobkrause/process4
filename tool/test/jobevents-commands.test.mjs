// The live job-event mirror, at the command sites (records-store unit 2). jobevents.test.mjs proves the helper; these prove
// that the commands call it with the right kind, key and body. push --blocked/--unblocked and test touch no shared state, so
// a fake service that handles only POST /events is enough (open and merge also read the state backend and are covered there).
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { JOB_MARK, branch, open, push, ready } from '../lib/commands.mjs';
import { testCmd } from '../lib/testrun.mjs';
import { block, parseBlock } from '../lib/github.mjs';
import { jobKey, testsBody, testsInstance } from '../lib/jobevents.mjs';
import { TEST_MARK, testRecordOf } from '../lib/testrecord.mjs';
import { git } from '../lib/util.mjs';
import { commit, config, converted, ctxFor, fakeGitHub, makeRepo, productFiles, noticeRoutes } from './helpers.mjs';


const STATE = { state: { url: 'https://svc.example', product: 'proddy' } };
const serviceFiles = () => ({ ...productFiles(), 'process.json': config(STATE) });

// A fake state service that captures the events posted to it; it answers no GET but the build states (`states`, which
// ready reads for a held-flaw job), so a command that read the state backend otherwise would fail loudly rather than pass
// silently — these tests use only commands that do not.
function fakeService(states = {}) {
  const posted = [];
  const call = (_cfg, path, { method = 'GET', body } = {}) => {
    if (method === 'POST' && /\/events$/.test(path)) {
      const duplicate = posted.some((e) => e.key === body.key); // the same key again: the store holds it
      posted.push(body);
      return { seq: posted.length, at: '2026-12-01T00:00:00Z', duplicate };
    }
    if (method === 'GET' && /\/build-states$/.test(path)) return states;
    { const a = noticeRoutes(method, path, body, typeof posted === 'undefined' ? [] : posted); if (a !== undefined) return a; }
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
  assert.match(ev.key, new RegExp(`^import:job\\.blocked:${pr.number}:\\d{4}-\\d\\d-\\d\\dT[\\d:]+Z$`)); // keyed by this block's own time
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
  assert.equal(ev.key, `import:job.unblocked:${pr.number}:2026-11-20T10:00:00Z`);
  assert.deepEqual(ev.body, { pr: pr.number });
});

test('a job blocked, unblocked and blocked again sends two blocks under distinct keys, each end keyed by its block', () => {
  // civicsmith capture, 7 Dec: the second block reused the first's key and the service refused it (409), so it never landed.
  const root = makeRepo(serviceFiles());
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  git(['checkout', '-q', '-b', 'job/orders/1'], { cwd: root });
  const gh = fakeGitHub();
  const svc = fakeService();
  const { ctx } = ctxFor(root, gh, { serviceCall: svc.call });
  gh.createPR('o/product', { head: 'job/orders/1', base: 'tranche', draft: true });
  gh.s.time = '2026-12-04T10:28:00Z';
  assert.equal(push(ctx, { _: ['needs acquisition'], blocked: 'dates' }), 0);
  gh.s.time = '2026-12-06T23:46:00Z';
  assert.equal(push(ctx, { _: [], unblocked: 'going on' }), 0);
  gh.s.time = '2026-12-07T01:50:00Z';
  assert.equal(push(ctx, { _: ['needs acquisition and provenance'], blocked: ['dates', 'prices'] }), 0);
  const keys = svc.posted.filter((e) => /^job\.(un)?blocked$/.test(e.kind)).map((e) => e.key);
  // each block is keyed by its own time (blocked.at); the unblock by the block it ends; the second block is a fact of its own
  const inst = (k) => k.split(':').slice(3).join(':');
  assert.deepEqual(keys.map((k) => k.split(':').slice(0, 3).join(':')), ['import:job.blocked:1', 'import:job.unblocked:1', 'import:job.blocked:1']);
  assert.equal(inst(keys[1]), inst(keys[0]));
  assert.notEqual(inst(keys[2]), inst(keys[0]));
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

test('test sends job.tests with passed and the run (its commit and the id the command made, written in its record) as the key\'s extra', () => {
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
  // the key names the run (its commit and its id, written in the test record), so every run is its own fact (part 3)
  const rec = testRecordOf(gh.comments('o/product', pr.number)).data;
  assert.match(rec.run, /^[0-9a-f]{16}$/);
  assert.equal(ev.key, `import:job.tests:${pr.number}:${sha}:run-${rec.run}`);
  assert.equal(ev.key, jobKey('tests', pr.number, testsInstance(rec)), 'state import and reconcile read the same key from the record');
  // the cause rides the mirror body, defaulting to unknown where the caller supplied none (PR 1 plumbing); ran_at and run name the run
  assert.deepEqual(ev.body, { pr: pr.number, passed: true, count: 1, cause: 'unknown', ran_at: '2026-11-20T10:00Z', run: rec.run, notice_seq: 0 });
  // a second passing run at the same head in the same minute is a second fact, under a key of its own
  assert.equal(testCmd(ctx, pr.number, { runner }), 0);
  const both = [...new Set(svc.posted.filter((e) => e.kind === 'job.tests').map((e) => e.key))];
  assert.equal(both.length, 2, 'the second run is a fact of its own (its last run re-sent first is a duplicate)');
  assert.deepEqual(svc.posted.map((e) => e.kind).slice(0, 2), ['job.head', 'job.tests']);
  // the store decides, part 2: the head the run was at goes first
  assert.deepEqual(svc.posted[0].body, { pr: pr.number, head: sha });
});

test('test --provider sends a fail as cause provider, with the provider and why, on the job.tests body', () => {
  const root = makeRepo(serviceFiles());
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  git(['checkout', '-q', '-b', 'job/orders/1'], { cwd: root });
  const gh = fakeGitHub();
  const svc = fakeService();
  const { ctx } = ctxFor(root, gh, { serviceCall: svc.call });
  const pr = gh.createPR('o/product', { head: 'job/orders/1', base: 'tranche', draft: true });
  gh.addComment('o/product', pr.number, block(JOB_MARK, { module: 'orders', work: ['R2'], kind: 'ordinary' }));
  const sha = commit(root, { 'src/orders/index.mjs': USES });
  git(['push', '-q', 'origin', 'HEAD:refs/heads/job/orders/1'], { cwd: root });
  pr.head.sha = sha;
  const runner = () => [{ name: 'orders', ok: false, passed: 1, failed: 1, code: 1, out: 'R2', check: { code: 0, out: '' } }];
  assert.equal(testCmd(ctx, pr.number, { runner, provider: { module: 'dates', why: 'its day changed' } }), 1);
  const ev = svc.posted.find((e) => e.kind === 'job.tests');
  const rec = testRecordOf(gh.comments('o/product', pr.number)).data;
  assert.equal(ev.key, `import:job.tests:${pr.number}:${sha}:run-${rec.run}`);
  assert.deepEqual(ev.body, { pr: pr.number, passed: false, count: 1, cause: 'provider', provider: 'dates', why: 'its day changed', ran_at: '2026-11-20T10:00Z', run: rec.run, notice_seq: 0 });
  // state import and reconcile read the same body from the record, so a repair collapses onto the live send
  assert.deepEqual(testsBody(pr.number, rec), ev.body);
});

// v8: the live open mirror sends the CANONICAL shared fact job.opened {pr, module} (byte-identical to the import/reconcile
// send under the shared key, so it collapses instead of 409ing), plus the live-only kind and starting session on their own
// separate keys job.kind {pr, kind} / job.starter {pr, started_by} ("Decision: B", 4 Dec 2026).
test('open sends a canonical job.opened plus separate job.kind and job.starter', () => {
  const was = process.env.CLAUDE_CODE_REMOTE_SESSION_ID;
  process.env.CLAUDE_CODE_REMOTE_SESSION_ID = 'session_aaaaaaaaaaaaaaaa';
  try {
    const root = makeRepo({ ...serviceFiles(), 'process/modules/orders.md': '- **R1** [met] one\n' });
    git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
    const gh = fakeGitHub();
    converted(gh, ['dates', 'orders']); // orders is converted, so its next job is not a conversion
    const posted = [];
    // a notice waiting for orders (a notice row in the store) makes the job's kind 'told'
    const records = { round: { data: {}, words: '' } };
    const call = (_cfg, path, { method = 'GET', body } = {}) => {
      if (method === 'GET' && /\/records(\?|$)/.test(path)) return records;
      if (method === 'GET' && /\/notices\?/.test(path)) return { notices: [{ module: 'orders', provider: 'dates', pr: 7, items: [], line: 'x', job: null, failed: 'its tests failed' }] };
      if (method === 'GET' && /\/build-(states|plan)$/.test(path)) return {}; // PR 8: open reads the store's build_state (none declared)
      if (method === 'POST' && /\/events$/.test(path)) { posted.push(body); return { seq: posted.length, at: '2026-12-01T00:00:00Z', duplicate: false }; }
      { const a = noticeRoutes(method, path, body, typeof posted === 'undefined' ? [] : posted); if (a !== undefined) return a; }
      throw new Error(`fake service: no ${method} ${path}`);
    };
    const { ctx } = ctxFor(root, gh, { serviceCall: call });
    branch(ctx, 'job/orders/1');
    assert.equal(open(ctx, { _: [], module: 'orders' }), 0);
    const jobBlock = gh.s.comments.map((c) => parseBlock(c.body, JOB_MARK)).find(Boolean).data;
    assert.equal(jobBlock.kind, 'told');
    const pr = gh.s.prs.find((p) => p.head.ref === 'job/orders/1');
    const opened = posted.find((e) => e.kind === 'job.opened');
    const kindEv = posted.find((e) => e.kind === 'job.kind');
    const starterEv = posted.find((e) => e.kind === 'job.starter');
    // the shared fact is canonical: exactly {pr, module}, no kind/session/started_by
    assert.deepEqual(opened.body, { pr: pr.number, module: 'orders' });
    assert.equal(opened.key, `import:job.opened:${pr.number}`);
    // the kind and starter ride their own separate keys
    assert.deepEqual(kindEv.body, { pr: pr.number, kind: 'told' });
    assert.equal(kindEv.key, `import:job.kind:${pr.number}`);
    assert.deepEqual(starterEv.body, { pr: pr.number, started_by: 'session_aaaaaaaaaaaaaaaa' });
    assert.equal(starterEv.key, `import:job.starter:${pr.number}`);
  } finally {
    if (was === undefined) delete process.env.CLAUDE_CODE_REMOTE_SESSION_ID; else process.env.CLAUDE_CODE_REMOTE_SESSION_ID = was;
  }
});

test('open on a pull request whose opening the store holds in an older, wider body goes on (409 on job.opened is held)', () => {
  // civicsmith capture, 10 Dec: `open --module capture` on pull request 1964 (opened 4 Dec by a tool that sent the kind and
  // starter inside job.opened) exited 1 on the store's 409, printing no job block and merging no tranche work.
  const root = makeRepo({ ...serviceFiles(), 'process/modules/orders.md': '- **R1** [met] one\n' });
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  const gh = fakeGitHub();
  converted(gh, ['dates', 'orders']);
  const posted = [];
  const records = { 'waiting-work': { data: { work: [] }, words: '' }, round: { data: {}, words: '' } };
  const call = (_cfg, path, { method = 'GET', body } = {}) => {
    if (method === 'GET' && /\/records(\?|$)/.test(path)) return records;
    if (method === 'GET' && /\/build-(states|plan)$/.test(path)) return {};
    if (method === 'POST' && /\/events$/.test(path)) {
      if (body.kind === 'job.opened') throw new Error(`the state service answered 409: key ${body.key} was used for a different event (seq 1869)`);
      posted.push(body); return { seq: posted.length, at: '2026-12-01T00:00:00Z', duplicate: false };
    }
    { const a = noticeRoutes(method, path, body, typeof posted === 'undefined' ? [] : posted); if (a !== undefined) return a; }
    throw new Error(`fake service: no ${method} ${path}`);
  };
  const { ctx } = ctxFor(root, gh, { serviceCall: call });
  branch(ctx, 'job/orders/1');
  assert.equal(open(ctx, { _: [], module: 'orders' }), 0);
  assert.ok(posted.some((e) => e.kind === 'job.kind'), 'the rest of the opening is still sent');
});

test('ready with no test run needed tells the store as a pass, so the store can merge the job (audit 2, 1)', () => {
  const root = makeRepo(serviceFiles());
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  git(['checkout', '-q', '-b', 'job/orders/1'], { cwd: root });
  const gh = fakeGitHub();
  const svc = fakeService();
  const { ctx } = ctxFor(root, gh, { serviceCall: svc.call });
  const pr = gh.createPR('o/product', { head: 'job/orders/1', base: 'tranche', draft: true });
  gh.addComment('o/product', pr.number, block(JOB_MARK, { module: 'orders', work: ['R2'], kind: 'ordinary' }));
  pr.head.sha = git(['rev-parse', 'HEAD'], { cwd: root }); // no module file changed: scope nothing
  assert.equal(ready(ctx, pr.number), 0);
  const ev = svc.posted.find((e) => e.kind === 'job.tests');
  assert.ok(ev, 'a job.tests answer was posted');
  assert.equal(ev.key, `import:job.tests:${pr.number}:${pr.head.sha}:none`);
  assert.deepEqual([ev.body.passed, ev.body.answered], [true, 'no test run needed']);
  // the store decides, part 2: the mark, with the head it was made at, after the answer
  const kinds = svc.posted.map((e) => e.kind);
  assert.deepEqual(kinds.slice(kinds.indexOf('job.tests')), ['job.tests', 'job.head', 'job.ready']);
  assert.deepEqual(svc.posted.find((e) => e.kind === 'job.head'), { key: `import:job.head:${pr.number}:${pr.head.sha}`, kind: 'job.head', body: { pr: pr.number, head: pr.head.sha }, actor: null });
  assert.deepEqual(svc.posted.find((e) => e.kind === 'job.ready'), { key: `import:job.ready:${pr.number}`, kind: 'job.ready', body: { pr: pr.number }, actor: null });
  // a re-run (decision 6): ready already, the mark is sent again under the same keys. Its head has no required run, so it
  // is put to draft and marked ready again (civicsmith #2085); the store's facts are unchanged: no new kind, the same keys.
  const before = svc.posted.length;
  assert.equal(ready(ctx, pr.number), 0);
  assert.deepEqual(gh.s.calls.filter((c) => c[0] === 'draft'), [['draft', pr.number]]);
  assert.equal(pr.draft, false);
  const again = svc.posted.slice(before);
  assert.ok(again.every((e) => svc.posted.slice(0, before).some((x) => x.key === e.key)), 'only keys the store holds already');
  assert.deepEqual(again.map((e) => e.key).filter((k) => /job\.(head|ready)/.test(k)), [`import:job.head:${pr.number}:${pr.head.sha}`, `import:job.ready:${pr.number}`]);
});

test('ready does not mark a job the store holds held-flaw (a design question with ARCH), and sends nothing', () => {
  const root = makeRepo(serviceFiles());
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  git(['checkout', '-q', '-b', 'job/orders/1'], { cwd: root });
  const gh = fakeGitHub();
  const svc = fakeService({ orders: { build_state: 'held-flaw' } });
  const { ctx } = ctxFor(root, gh, { serviceCall: svc.call });
  const pr = gh.createPR('o/product', { head: 'job/orders/1', base: 'tranche', draft: true });
  gh.addComment('o/product', pr.number, block(JOB_MARK, { module: 'orders', work: ['R2'], kind: 'ordinary' }));
  pr.head.sha = git(['rev-parse', 'HEAD'], { cwd: root });
  assert.throws(() => ready(ctx, pr.number), /not marked ready: the store holds orders held-flaw/);
  assert.equal(gh.getPR('o/product', pr.number).draft, true);
  assert.deepEqual(svc.posted, []);
});

test('push to a job\'s open pull request sends its new head (job.head), keyed by the commit', () => {
  const root = makeRepo(serviceFiles());
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  git(['checkout', '-q', '-b', 'job/orders/1'], { cwd: root });
  const gh = fakeGitHub();
  const svc = fakeService();
  const { ctx } = ctxFor(root, gh, { serviceCall: svc.call });
  assert.equal(push(ctx, { _: [] }), 0);
  assert.equal(svc.posted.filter((e) => e.kind === 'job.head').length, 0, 'no pull request open yet: no head to tell');
  const pr = gh.createPR('o/product', { head: 'job/orders/1', base: 'tranche', draft: true });
  commit(root, { 'src/orders/note.txt': 'x\n' }, 'orders: a change');
  assert.equal(push(ctx, { _: [] }), 0);
  const sha = git(['rev-parse', 'HEAD'], { cwd: root });
  assert.deepEqual(svc.posted.filter((e) => e.kind === 'job.head'), [{ key: `import:job.head:${pr.number}:${sha}`, kind: 'job.head', body: { pr: pr.number, head: sha }, actor: null }]);
});

test('push --notice-nothing tells the store a pass where the recorded pass stands at the head for the notices it answers; at a head moved off it by other code, nothing (civicsmith ARCH #79)', () => {
  const root = makeRepo(serviceFiles());
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  git(['checkout', '-q', '-b', 'job/orders/1'], { cwd: root });
  const gh = fakeGitHub();
  const svc = fakeService();
  const { ctx } = ctxFor(root, gh, { serviceCall: svc.call });
  const pr = gh.createPR('o/product', { head: 'job/orders/1', base: 'tranche', draft: true });
  gh.addComment('o/product', pr.number, block(JOB_MARK, { module: 'orders', work: ['R2', 'notice from dates (pull request 4)'], kind: 'ordinary', notice_seq: 1 }));
  commit(root, { 'src/orders/index.mjs': USES });
  push(ctx, { _: [] });
  pr.head.sha = git(['rev-parse', 'HEAD'], { cwd: root });
  const rec = gh.addComment('o/product', pr.number, block(TEST_MARK, { commit: pr.head.sha, notice_seq: 0, scope: 'whole module', modules: ['orders'], passed: 2, failed: 0, result: 'pass', fails_total: 0 }));
  assert.equal(push(ctx, { _: [], 'notice-nothing': 'orders reads d only as a number', notice: '1' }), 0);
  const ev = svc.posted.find((e) => e.kind === 'job.tests');
  assert.ok(ev, 'the answer was sent as a pass');
  assert.equal(ev.key, `import:job.tests:${pr.number}:${pr.head.sha}:answered:1`);
  assert.deepEqual([ev.body.passed, ev.body.answered], [true, 'notice needs no change']);
  // the record at a commit the head differs from in other code: the answer is recorded, and the store told nothing
  gh.editComment('o/product', rec.id, block(TEST_MARK, { commit: git(['rev-parse', 'HEAD^^'], { cwd: root }), notice_seq: 0, scope: 'whole module', modules: ['orders'], passed: 2, failed: 0, result: 'pass', fails_total: 0 }));
  const before = svc.posted.filter((e) => e.kind === 'job.tests').length;
  assert.equal(push(ctx, { _: [], 'notice-nothing': 'orders reads d only as a number', notice: '1' }), 0);
  assert.equal(svc.posted.filter((e) => e.kind === 'job.tests').length, before);
});
