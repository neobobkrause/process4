// The commands of Process4's own repository, which has no process.json and no store (the store and notice design of 14
// December 2026, section 5: "Process4's own repository has no store; its three records stay on its GitHub issue and that code
// stays"): tool/lib/own/pulls.mjs (push, open, ready, results, merge, close), own/records.mjs (state write) and branch.mjs
// (branch, and the push every command shares). The tests of these commands' behaviour on main
// (`git show origin/main:tool/test/commands.test.mjs`), ported to the code that now carries it, each named after the fault
// or decision it locks (audit round 2: "the tests of Process4's own-repository commands were deleted"). Real git repositories
// (a bare origin), a GitHub in memory; the commands through tool/p4.mjs's dispatch where the test is of the command as a
// session runs it.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { branch } from '../lib/branch.mjs';
import { close, merge, open, push, ready, results } from '../lib/own/pulls.mjs';
import { stateWrite } from '../lib/own/records.mjs';
import { git } from '../lib/util.mjs';
import { main } from '../p4.mjs';
import { commit, ctxFor, fakeGitHub, isolated, makeRepo } from './helpers.mjs';

// Process4's own repository: its tool is in it (the required check is tool-tests), and it has no process.json.
const own = () => makeRepo({ 'README.md': 'Process4\n', 'tool/p4.mjs': '// the tool\n' });
const remote = (root, b) => git(['ls-remote', '--heads', 'origin', `refs/heads/${b}`], { cwd: root }).split(/\s/)[0];
const RESTART = (b) => `Merge main into ${b} at a restart (bring it onto the current version)`;
/** One command through tool/p4.mjs's dispatch, as a session runs it in this checkout: { code, out }. */
function p4(root, gh, ...argv) {
  const out = [];
  const was = console.log;
  console.log = (...x) => out.push(x.map(String).join(' '));
  try {
    const code = main(argv, { root, slug: 'o/process4', gh, ...isolated(), log: (l) => out.push(String(l)), wait: () => {} });
    return { code, out: out.join('\n') };
  } finally { console.log = was; }
}

test('branch makes a work branch from the default branch with one empty commit, without moving the checkout; a second time it says it exists', () => {
  const root = own();
  const { ctx, out } = ctxFor(root, fakeGitHub());
  const before = git(['rev-parse', 'HEAD'], { cwd: root });
  assert.equal(branch(ctx, 'work/record-1'), 0);
  const tip = remote(root, 'work/record-1');
  assert.equal(git(['rev-parse', `${tip}^`], { cwd: root }), remote(root, 'main'));
  assert.equal(git(['diff', '--name-only', `${tip}^`, tip], { cwd: root }), '', 'one empty start commit');
  assert.equal(git(['log', '-1', '--format=%s', tip], { cwd: root }), 'Start work/record-1');
  assert.equal(git(['rev-parse', 'HEAD'], { cwd: root }), before);
  assert.equal(git(['branch', '--show-current'], { cwd: root }), 'main');
  branch(ctx, 'work/record-1');
  assert.match(out.join('\n'), /exists already/);
  assert.throws(() => branch(ctx, 'tranche'), /job\/<module>\.<n> or work\/<what>/);
});

test('with no process.json, branch and open take --into, so a first pull request needs no config written first', () => {
  const root = own();
  git(['push', '-q', 'origin', 'main:refs/heads/p4-tranche'], { cwd: root });
  commit(root, { 'x.txt': 'later on main\n' });
  git(['push', '-q', 'origin', 'main'], { cwd: root });
  const gh = fakeGitHub();
  const { ctx } = ctxFor(root, gh);
  branch(ctx, 'work/first-content', 'p4-tranche');
  assert.equal(git(['rev-parse', `${remote(root, 'work/first-content')}^`], { cwd: root }), remote(root, 'p4-tranche'));
  git(['checkout', '-q', '-b', 'work/first-content'], { cwd: root });
  open(ctx, { _: [], title: 'First content', into: 'p4-tranche' });
  assert.equal(gh.s.prs[0].base.ref, 'p4-tranche');
  assert.throws(() => branch(ctx, 'work/y', true), /--into <branch>/);
});

test('push sends the current branch, never forced, and refuses main; pushed again with nothing new it writes nothing', () => {
  const root = own();
  const { ctx } = ctxFor(root, fakeGitHub());
  assert.throws(() => push(ctx), /not a working branch/);
  git(['checkout', '-q', '-b', 'work/record-1'], { cwd: root });
  const sha = commit(root, { 'notes.md': 'a record\n' });
  assert.equal(push(ctx), 0);
  assert.equal(remote(root, 'work/record-1'), sha);
  assert.equal(push(ctx), 0);
  assert.equal(remote(root, 'work/record-1'), sha);
  // someone else's commit now stands there: the push is refused, never forced
  const other = git(['commit-tree', 'HEAD^{tree}', '-p', 'main', '-m', 'other'], { cwd: root });
  git(['push', '-q', '--force', 'origin', `${other}:refs/heads/work/record-1`], { cwd: root });
  commit(root, { 'notes.md': 'a second record\n' });
  assert.throws(() => push(ctx), /git push failed/);
  assert.equal(remote(root, 'work/record-1'), other);
});

test('audit round 2 ("own/pulls.mjs refuses a job\'s flags"): push in Process4\'s own repository has no refusal of its own for a job\'s flags; it pushes', () => {
  const root = own();
  const gh = fakeGitHub();
  git(['checkout', '-q', '-b', 'work/record-1'], { cwd: root });
  const sha = commit(root, { 'notes.md': 'a record\n' });
  const r = p4(root, gh, 'push', '--blocked', 'dates', 'why');
  assert.equal(r.code, 0, r.out);
  assert.doesNotMatch(r.out, /is a job's/);
  assert.equal(remote(root, 'work/record-1'), sha);
  gh.createPR('o/process4', { head: 'work/record-1', base: 'main', draft: true });
  const c = p4(root, gh, 'close', '--nothing-to-change', 'why');
  assert.equal(c.code, 0, c.out);
  assert.equal(gh.s.prs[0].state, 'closed');
});

test('push first brings in the tool\'s own commits on the remote branch (a start commit, a restart merge), and only those (civicsmith, 7 Dec)', () => {
  const root = own();
  const { ctx } = ctxFor(root, fakeGitHub());
  const main0 = git(['rev-parse', 'main'], { cwd: root });
  // branch's start commit stands on GitHub; the session made its own branch from the same base and worked on it
  const start = git(['commit-tree', `${main0}^{tree}`, '-p', main0, '-m', 'Start work/record-1'], { cwd: root });
  git(['push', '-q', 'origin', `${start}:refs/heads/work/record-1`], { cwd: root });
  git(['checkout', '-q', '-b', 'work/record-1', main0], { cwd: root });
  commit(root, { 'notes.md': 'a record\n' });
  assert.equal(push(ctx), 0);
  assert.equal(git(['merge-base', '--is-ancestor', start, remote(root, 'work/record-1')], { cwd: root, allowFail: true }).code, 0);
  // a restart merge lands on GitHub after the session cloned: the next push brings it in too
  const tip = remote(root, 'work/record-1');
  const merged = git(['commit-tree', `${tip}^{tree}`, '-p', tip, '-p', main0, '-m', RESTART('work/record-1')], { cwd: root });
  git(['push', '-q', 'origin', `${merged}:refs/heads/work/record-1`], { cwd: root });
  commit(root, { 'notes.md': 'a second record\n' });
  assert.equal(push(ctx), 0);
  assert.equal(git(['merge-base', '--is-ancestor', merged, remote(root, 'work/record-1')], { cwd: root, allowFail: true }).code, 0);
  // anyone else's commit is never brought in: the push is refused, as before
  const other = git(['commit-tree', `${merged}^{tree}`, '-p', remote(root, 'work/record-1'), '-m', 'someone else'], { cwd: root });
  git(['push', '-q', 'origin', `${other}:refs/heads/work/record-1`], { cwd: root });
  commit(root, { 'notes.md': 'a third record\n' });
  assert.throws(() => push(ctx), /git push failed/);
  assert.equal(remote(root, 'work/record-1'), other);
});

test('push brings in a start commit made from a base that moved on after the checkout was cloned (civicsmith, 12 Dec)', () => {
  const root = own();
  const { ctx } = ctxFor(root, fakeGitHub());
  const main0 = git(['rev-parse', 'main'], { cwd: root });
  const moved = git(['commit-tree', `${main0}^{tree}`, '-p', main0, '-m', 'Merge pull request #9 from work/other'], { cwd: root });
  const start = git(['commit-tree', `${moved}^{tree}`, '-p', moved, '-m', 'Start work/record-2'], { cwd: root });
  git(['push', '-q', 'origin', `${start}:refs/heads/work/record-2`], { cwd: root });
  git(['checkout', '-q', '-b', 'work/record-2', main0], { cwd: root });
  commit(root, { 'notes.md': 'a record\n' });
  assert.equal(push(ctx), 0);
  assert.equal(git(['merge-base', '--is-ancestor', start, remote(root, 'work/record-2')], { cwd: root, allowFail: true }).code, 0);
  const other = git(['commit-tree', `${start}^{tree}`, '-p', remote(root, 'work/record-2'), '-m', 'someone else'], { cwd: root });
  git(['push', '-q', 'origin', `${other}:refs/heads/work/record-2`], { cwd: root });
  commit(root, { 'notes.md': 'a second record\n' });
  assert.throws(() => push(ctx), /git push failed/);
});

test('a restart merge that lands while the push runs is brought in and the push sent again, once (civicsmith, 10 Dec)', () => {
  const root = own();
  const { ctx } = ctxFor(root, fakeGitHub());
  const main0 = git(['rev-parse', 'main'], { cwd: root });
  git(['checkout', '-q', '-b', 'work/record-1', main0], { cwd: root });
  commit(root, { 'notes.md': 'a record\n' });
  assert.equal(push(ctx), 0);
  commit(root, { 'notes.md': 'a second record\n' });
  // a restart merge lands on GitHub after the push looked, just before it sends
  const now = ctx.nowMs;
  let landed = null;
  ctx.nowMs = () => {
    if (!landed) {
      const tip = remote(root, 'work/record-1');
      landed = git(['commit-tree', `${tip}^{tree}`, '-p', tip, '-p', main0, '-m', RESTART('work/record-1')], { cwd: root });
      git(['push', '-q', 'origin', `${landed}:refs/heads/work/record-1`], { cwd: root });
    }
    return now();
  };
  assert.equal(push(ctx), 0);
  assert.equal(git(['merge-base', '--is-ancestor', landed, remote(root, 'work/record-1')], { cwd: root, allowFail: true }).code, 0);
  assert.equal(remote(root, 'work/record-1'), git(['rev-parse', 'HEAD'], { cwd: root }));
});

test('push keeps to the role\'s share of GitHub\'s six pushes a minute to the repository; branch counts as a push', () => {
  const root = own();
  const { ctx, out } = ctxFor(root, fakeGitHub(), { role: 'job' });
  git(['checkout', '-q', '-b', 'work/x'], { cwd: root });
  for (let i = 0; i < 3; i++) push(ctx);
  branch(ctx, 'work/y');
  // a job's share is 0.325 a minute: one push every 185 s
  assert.deepEqual(out.filter((l) => l.startsWith('(waited')), ['(waited 185 s)', '(waited 185 s)', '(waited 185 s)']);
});

test('open --title opens a draft into the default branch, or the one named; with one open already it prints it; it works from a detached checkout with --branch (fault o)', () => {
  const root = own();
  git(['push', '-q', 'origin', 'main:refs/heads/other'], { cwd: root });
  const gh = fakeGitHub();
  const { ctx, out } = ctxFor(root, gh);
  git(['checkout', '-q', '-b', 'work/reqs'], { cwd: root });
  open(ctx, { _: [], title: 'Requirement text' });
  open(ctx, { _: [], title: 'Again' });
  git(['checkout', '-q', '-b', 'work/into-other'], { cwd: root });
  open(ctx, { _: [], title: 'Into other', into: 'other' });
  assert.deepEqual(gh.s.prs.map((p) => [p.head.ref, p.base.ref, p.draft]), [['work/reqs', 'main', true], ['work/into-other', 'other', true]]);
  git(['checkout', '-q', '--detach'], { cwd: root });
  open(ctx, { _: [], title: 'Detached', branch: 'work/detached' });
  assert.equal(gh.s.prs[2].head.ref, 'work/detached');
  assert.throws(() => open(ctx, { _: [], title: 'No branch' }), /the checkout is on no branch/);
  assert.match(out.join('\n'), /pull request 1: https:\/\/gh\/pr\/1\npull request 1: https:\/\/gh\/pr\/1/);
});

test('ready marks ready and reads it back; a pull request GitHub leaves a draft fails plainly', () => {
  const gh = fakeGitHub();
  const { ctx, out } = ctxFor(own(), gh);
  gh.createPR('o/process4', { head: 'work/x', base: 'main', draft: true });
  assert.equal(ready(ctx, 1), 0);
  assert.match(out.join('\n'), /pull request 1 is open and ready; the required run tool-tests has been asked for/);
  const stuck = fakeGitHub({ markReady: () => {} });
  stuck.createPR('o/process4', { head: 'work/x', base: 'main', draft: true });
  assert.throws(() => ready(ctxFor(own(), stuck).ctx, 1), /still a draft/);
});

test('ready says plainly where there is nothing to mark: already ready with a run on its head, merged or closed', () => {
  const gh = fakeGitHub();
  const { ctx, out } = ctxFor(own(), gh);
  const a = gh.createPR('o/process4', { head: 'work/a', base: 'main', draft: false });
  gh.s.wfruns.push({ id: 5, name: 'tool-tests', head_sha: a.head.sha, status: 'in_progress', conclusion: null, created_at: '1', html_url: 'W5' });
  const merged = gh.createPR('o/process4', { head: 'work/b', base: 'main', draft: false });
  merged.state = 'closed'; merged.merged_at = '2026-11-25T02:40:00Z';
  const closed = gh.createPR('o/process4', { head: 'work/c', base: 'main', draft: true });
  closed.state = 'closed';
  for (const n of [1, 2, 3]) assert.equal(ready(ctx, n), 0);
  const text = out.join('\n');
  assert.match(text, /pull request 1 is ready already; nothing marked \(tool-tests on hhhhhhhhhh is in_progress: W5\)/);
  assert.match(text, /pull request 2 is merged; there is nothing to mark ready/);
  assert.match(text, /pull request 3 is closed; there is nothing to mark ready/);
  assert.deepEqual(gh.s.calls, [], 'a run on the head, in any state, is left');
});

test('ready on a ready pull request whose head has no required run puts it to draft and marks it ready again (civicsmith #2085); merge names ready where GitHub expects the check and none exists', () => {
  const gh = fakeGitHub();
  const { ctx, out } = ctxFor(own(), gh);
  const marked = gh.markReady;
  gh.markReady = (slug, n) => { gh.s.calls.push(['ready', n]); marked(slug, n); };
  const pr = gh.createPR('o/process4', { head: 'work/a', base: 'main', draft: false });
  assert.equal(ready(ctx, pr.number), 0);
  assert.deepEqual(gh.s.calls, [['draft', 1], ['ready', 1]]);
  assert.equal(pr.draft, false);
  assert.match(out.join('\n'), /no tool-tests run on hhhhhhhhhh: put pull request 1 to draft and marked it ready again, so GitHub starts tool-tests/);
  const refused = fakeGitHub({ mergePR: () => ({ merged: false, message: 'Required status check "tool-tests" is expected.' }) });
  refused.createPR('o/process4', { head: 'work/a', base: 'main', draft: false });
  assert.throws(() => merge(ctxFor(own(), refused).ctx, 1), /is expected\.; no tool-tests run exists on hhhhhhhhhh: run ready 1, which starts it/);
});

test('results reads the required run on the head commit: waiting, passed, failed with the last lines of its output', () => {
  const gh = fakeGitHub();
  const { ctx, out } = ctxFor(own(), gh);
  const pr = gh.createPR('o/process4', { head: 'work/x', base: 'main', draft: false });
  results(ctx, 1);
  gh.s.runs.push({ id: 1, sha: pr.head.sha, name: 'tool-tests', status: 'completed', conclusion: 'failure', started_at: '1', html_url: 'R1' });
  gh.s.runs.push({ id: 2, sha: pr.head.sha, name: 'tool-tests', status: 'completed', conclusion: 'success', started_at: '2', html_url: 'R2' });
  results(ctx, 1);
  gh.s.runs.push({ id: 3, sha: pr.head.sha, name: 'tool-tests', status: 'completed', conclusion: 'failure', started_at: '3', html_url: 'R3' });
  gh.s.logs[3] = 'line 1\nnot ok 1 - the gate refuses\n';
  results(ctx, 1);
  assert.deepEqual(out.map((l) => l.split(':')[0]), ['waiting', 'passed', 'failed (failure)', 'line 1\nnot ok 1 - the gate refuses']);
});

test('results passes over a run cancelled by a newer one', () => {
  const gh = fakeGitHub();
  const { ctx, out } = ctxFor(own(), gh);
  const pr = gh.createPR('o/process4', { head: 'work/x', base: 'main', draft: false });
  gh.s.runs.push({ id: 1, sha: pr.head.sha, name: 'tool-tests', status: 'completed', conclusion: 'success', started_at: '1', html_url: 'R1' });
  gh.s.runs.push({ id: 2, sha: pr.head.sha, name: 'tool-tests', status: 'completed', conclusion: 'cancelled', started_at: '2', html_url: 'R2' });
  results(ctx, 1);
  assert.match(out.join('\n'), /^passed: .*R1$/);
});

test('results says waiting, not failed, when the only run on the head was cancelled by the newer one (fault k)', () => {
  const gh = fakeGitHub();
  const { ctx, out } = ctxFor(own(), gh);
  const pr = gh.createPR('o/process4', { head: 'work/x', base: 'main', draft: false });
  gh.s.runs.push({ id: 2, sha: pr.head.sha, name: 'tool-tests', status: 'completed', conclusion: 'cancelled', started_at: '2', html_url: 'R2' });
  results(ctx, 1);
  assert.match(out.join('\n'), /^waiting: .*no run that was not cancelled yet/);
  assert.doesNotMatch(out.join('\n'), /failed/);
});

test('merge waits a minute after the last merge into the repository, and merges at the head commit; prints GitHub\'s refusal', () => {
  const gh = fakeGitHub();
  const { ctx, out } = ctxFor(own(), gh);
  const pr = gh.createPR('o/process4', { head: 'work/x', base: 'main', draft: false });
  gh.s.prs.push({ number: 50, state: 'closed', merged_at: '2026-11-20T09:59:30Z', head: { ref: 'work/y' }, base: { ref: 'main' } });
  assert.equal(merge(ctx, pr.number), 0);
  assert.deepEqual(gh.s.calls.filter((c) => c[0] === 'merge'), [['merge', 1, pr.head.sha]]);
  assert.match(out.join('\n'), /waiting 30 s since the last merge[\s\S]*merged pull request 1 into main/);
  const no = fakeGitHub({ mergePR: () => ({ message: 'Pull Request is not mergeable' }) });
  no.createPR('o/process4', { head: 'work/x', base: 'main', draft: false });
  assert.throws(() => merge(ctxFor(own(), no).ctx, 1), /GitHub did not merge pull request 1: Pull Request is not mergeable/);
});

test('merge refused while the required run is in progress, where none is in progress on the head, prints GitHub\'s words and says to merge once results says passed', () => {
  const refused = fakeGitHub({ mergePR: () => ({ merged: false, message: 'Required status check "tool-tests" is in progress.' }) });
  refused.createPR('o/process4', { head: 'work/a', base: 'main', draft: false });
  assert.throws(() => merge(ctxFor(own(), refused).ctx, 1), /is in progress\.; the newest tool-tests run on hhhhhhhhhh has not ended: run merge 1 again once results 1 says passed/);
});

test('merge refused because another merge moved the base in the same moment asks GitHub once more, and once only (civicsmith, 12 Dec)', () => {
  let asked = 0;
  const gh = fakeGitHub({ mergePR: () => (++asked === 1 ? { merged: false, message: 'Base branch was modified. Review and try the merge again.' } : { merged: true, sha: 'm'.repeat(40) }) });
  gh.createPR('o/process4', { head: 'work/a', base: 'main', draft: false });
  const { ctx, out } = ctxFor(own(), gh);
  assert.equal(merge(ctx, 1), 0);
  assert.equal(asked, 2);
  assert.ok(out.some((l) => /base branch was modified by another merge: asking once more/.test(l)), out.join('\n'));
  let again = 0;
  const still = fakeGitHub({ mergePR: () => { again++; return { merged: false, message: 'Base branch was modified. Review and try the merge again.' }; } });
  still.createPR('o/process4', { head: 'work/a', base: 'main', draft: false });
  assert.throws(() => merge(ctxFor(own(), still).ctx, 1), /Base branch was modified/);
  assert.equal(again, 2);
});

// The owner's decision of 11 December 2026: a refusal while the newest required run is in progress waits for it to end (up
// to ten minutes, saying so) and asks once more; the run must still pass, as GitHub's rule.
test('merge refused while the required run is in progress waits for the run to end and asks GitHub once more (the owner\'s decision of 11 December 2026)', () => {
  let asked = 0;
  const gh = fakeGitHub({ mergePR: (slug, n, sha) => {
    asked += 1;
    gh.s.calls.push(['merge', n, sha]);
    return gh.s.wfruns[0].status === 'completed' && gh.s.wfruns[0].conclusion === 'success' ? { merged: true, sha: 'm'.repeat(40) } : { merged: false, message: `Required status check "tool-tests" is ${gh.s.wfruns[0].status === 'completed' ? 'failing' : 'in progress'}.` };
  } });
  const pr = gh.createPR('o/process4', { head: 'work/a', base: 'main', draft: false });
  const run = { id: 5, name: 'tool-tests', head_sha: pr.head.sha, status: 'in_progress', conclusion: null, created_at: '1', html_url: 'W5' };
  gh.s.wfruns.push(run);
  const { ctx, out } = ctxFor(own(), gh);
  const wait = ctx.wait;
  let waited = 0;
  ctx.wait = (ms) => { wait(ms); waited += ms; if (waited >= 90000) Object.assign(run, { status: 'completed', conclusion: 'success' }); };
  assert.equal(merge(ctx, 1), 0);
  assert.equal(asked, 2);
  const text = out.join('\n');
  assert.match(text, /the newest tool-tests run on hhhhhhhhhh is in progress: waiting for it to end \(up to ten minutes\), then asking GitHub once more/);
  assert.match(text, /the newest tool-tests run on hhhhhhhhhh has ended \(success\); asking GitHub once more/);
  assert.match(text, /merged pull request 1 into main/);
  // a run that fails is not merged: GitHub's second refusal is printed
  asked = 0; waited = 0;
  Object.assign(run, { status: 'in_progress', conclusion: null });
  const pr2 = gh.createPR('o/process4', { head: 'work/b', base: 'main', draft: false });
  ctx.wait = (ms) => { wait(ms); waited += ms; if (waited >= 30000) Object.assign(run, { status: 'completed', conclusion: 'failure' }); };
  assert.throws(() => merge(ctx, pr2.number), /GitHub did not merge pull request 2: Required status check "tool-tests" is failing\./);
  assert.equal(asked, 2);
  // a run still going after ten minutes: one ask only, and the refusal as before
  asked = 0; out.length = 0;
  Object.assign(run, { status: 'in_progress', conclusion: null });
  ctx.wait = wait;
  const pr3 = gh.createPR('o/process4', { head: 'work/c', base: 'main', draft: false });
  assert.throws(() => merge(ctx, pr3.number), /is in progress\.; the newest tool-tests run on hhhhhhhhhh has not ended/);
  assert.equal(asked, 1);
  assert.match(out.join('\n'), /has not ended in ten minutes/);
  assert.equal(out.filter((l) => /^\(waited 30 s\)$/.test(l)).length, 20);
});

test('close closes the pull request unmerged; one closed or merged already fails plainly', () => {
  const gh = fakeGitHub();
  const { ctx, out } = ctxFor(own(), gh);
  gh.createPR('o/process4', { head: 'work/a', base: 'main', draft: true });
  assert.equal(close(ctx, 1), 0);
  assert.deepEqual([gh.s.prs[0].state, out.at(-1)], ['closed', 'closed pull request 1 unmerged']);
  assert.throws(() => close(ctx, 1), /pull request 1 is closed already/);
});

test('state write refuses a handover over 8,000 bytes, its JSON and words together, naming the size; other records are not capped', () => {
  const root = own();
  const gh = fakeGitHub();
  const { ctx, out } = ctxFor(root, gh);
  const f = join(root, 'h.txt');
  const json = JSON.stringify({ written: '2026-12-04T10:00Z' });
  writeFileSync(f, `${json}\n${'w'.repeat(8000 - json.length)}\n`); // exactly 8,000: kept
  assert.equal(stateWrite(ctx, 'handover-process', { _: [], create: true, from: f }), 0);
  assert.match(out.join('\n'), /wrote handover-process/);
  writeFileSync(f, `${json}\n${'w'.repeat(8001 - json.length)}\n`);
  assert.throws(() => stateWrite(ctx, 'handover-process', { _: [], from: f }), /the handover-process record is 8001 bytes \(its JSON and words\), over the 8000-byte handover cap/);
  writeFileSync(f, JSON.stringify({ changes: ['x'.repeat(9000)] }));
  assert.equal(stateWrite(ctx, 'changes', { _: [], from: f }), 0);
});

test('the commands through tool/p4.mjs in Process4\'s own repository: a product\'s command fails plainly, saying no store is configured', () => {
  const root = own();
  const r = p4(root, fakeGitHub(), 'failed-runs', '3');
  assert.equal(r.code, 1);
  assert.match(r.out, /no store is configured: this repository has no process\.json, and failed-runs is a product's command, on its store/);
});
