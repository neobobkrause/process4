// The commands of Process4's own repository, which has no process.json and no store (the store and notice design of 14
// December 2026, section 5: "Process4's own repository has no store; its three records stay on its GitHub issue and that code
// stays"): tool/lib/own/pulls.mjs (push, open, ready, results, merge, close), own/records.mjs (state write) and branch.mjs
// (branch, and the push every command shares). The tests of these commands' behaviour on main
// (`git show origin/main:tool/test/commands.test.mjs`), ported to the code that now carries it, each named after the fault
// or decision it locks (audit round 2: "the tests of Process4's own-repository commands were deleted"). Real git repositories
// (a bare origin), a GitHub in memory; the commands through tool/p4.mjs's dispatch where the test is of the command as a
// session runs it.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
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

test('branch makes a work branch from the default branch with one empty commit and leaves the checkout on it; a second time it says it exists', () => {
  const root = own();
  const { ctx, out } = ctxFor(root, fakeGitHub());
  assert.equal(branch(ctx, 'work/record-1'), 0);
  const tip = remote(root, 'work/record-1');
  assert.equal(git(['rev-parse', `${tip}^`], { cwd: root }), remote(root, 'main'));
  assert.equal(git(['diff', '--name-only', `${tip}^`, tip], { cwd: root }), '', 'one empty start commit');
  assert.equal(git(['log', '-1', '--format=%s', tip], { cwd: root }), 'Start work/record-1');
  // the fault of 15 December 2026 (process/research/finishing-a-change-15dec.md): the checkout stayed where it was, and the
  // next commit went to the wrong branch
  assert.equal(git(['branch', '--show-current'], { cwd: root }), 'work/record-1');
  assert.equal(git(['rev-parse', 'HEAD'], { cwd: root }), tip);
  assert.match(out.join('\n'), /the checkout is on work\/record-1/);
  // a commit made next is the new branch's, and pushes
  const sha = commit(root, { 'notes.md': 'a record\n' });
  assert.equal(push(ctx), 0);
  assert.equal(remote(root, 'work/record-1'), sha);
  git(['checkout', '-q', 'main'], { cwd: root });
  branch(ctx, 'work/record-1');
  assert.match(out.join('\n'), /work\/record-1 exists already at \w{40}\nthe checkout is on main$/);
  assert.equal(git(['branch', '--show-current'], { cwd: root }), 'main');
  assert.throws(() => branch(ctx, 'tranche'), /job\/<module>\.<n> or work\/<what>/);
});

test('branch refuses nothing for the working tree: its changes are carried to the work branch; where git will not switch, the branch is still made and the last line says, in capitals, where the checkout still is; a job\'s branch never takes the checkout', () => {
  const root = own();
  const { ctx, out } = ctxFor(root, fakeGitHub());
  writeFileSync(join(root, 'README.md'), 'changed, not committed\n');
  writeFileSync(join(root, 'scratch.txt'), 'untracked\n');
  assert.equal(branch(ctx, 'work/record-1'), 0);
  assert.equal(git(['branch', '--show-current'], { cwd: root }), 'work/record-1');
  assert.equal(git(['status', '--porcelain'], { cwd: root }), ' M README.md\n?? scratch.txt', 'the changes are carried, none lost');
  assert.equal(out[out.length - 1], 'the checkout is on work/record-1');

  // a job's branch is another session's work: made and pushed, the checkout left where it is (ARCH's hand-out)
  assert.equal(branch(ctx, 'job/orders.1'), 0);
  assert.ok(remote(root, 'job/orders.1'));
  assert.equal(git(['branch', '--list', 'job/orders.1'], { cwd: root }), '');
  assert.equal(out[out.length - 1], 'the checkout is on work/record-1');

  // main has moved in a file the checkout changed: git will not switch, and nothing is lost or refused
  git(['checkout', '-q', '--', 'README.md'], { cwd: root });
  git(['checkout', '-q', 'main'], { cwd: root });
  commit(root, { 'README.md': 'Process4, newer on main\n' });
  git(['push', '-q', 'origin', 'main'], { cwd: root });
  git(['checkout', '-q', '-b', 'work/older', 'HEAD~1'], { cwd: root });
  writeFileSync(join(root, 'README.md'), 'changed here, not committed\n');
  assert.equal(branch(ctx, 'work/record-2'), 0);
  assert.ok(remote(root, 'work/record-2'), 'the branch is made and pushed');
  assert.equal(git(['branch', '--show-current'], { cwd: root }), 'work/older');
  assert.equal(readFileSync(join(root, 'README.md'), 'utf8'), 'changed here, not committed\n');
  assert.match(out[out.length - 1], /^THE CHECKOUT IS STILL ON work\/older: git would not switch to work\/record-2/);
});

test('branch where the checkout has a local branch of that name already puts the checkout on it, and the next push brings the start commit in', () => {
  const root = own();
  const { ctx, out } = ctxFor(root, fakeGitHub());
  git(['checkout', '-q', '-b', 'work/record-1'], { cwd: root });
  const mine = commit(root, { 'notes.md': 'a record made before the branch was on GitHub\n' });
  git(['checkout', '-q', 'main'], { cwd: root });
  assert.equal(branch(ctx, 'work/record-1'), 0);
  assert.equal(git(['branch', '--show-current'], { cwd: root }), 'work/record-1');
  assert.equal(git(['rev-parse', 'HEAD'], { cwd: root }), mine, 'its commits are kept');
  assert.match(out.join('\n'), /the local branch the checkout had already/);
  const start = remote(root, 'work/record-1');
  assert.equal(push(ctx), 0);
  for (const c of [start, mine]) assert.equal(git(['merge-base', '--is-ancestor', c, remote(root, 'work/record-1')], { cwd: root, allowFail: true }).code, 0);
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
  assert.equal(git(['branch', '--show-current'], { cwd: root }), 'work/first-content');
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

// ---- audit round 3 N28: the own-repository behaviours main's code had that no test covered ----

const first = (r) => r.out.split('\n')[0];

test('audit round 3 N28: merge of a pull request merged already says so and merges nothing; close of a merged one fails plainly; open without --title says so, and --into-main opens into main; results while the run is in progress says waiting', () => {
  const root = own();
  git(['push', '-q', 'origin', 'main:refs/heads/other'], { cwd: root });
  const gh = fakeGitHub();
  const { ctx, out } = ctxFor(root, gh);
  const m = gh.createPR('o/process4', { head: 'work/m', base: 'main', draft: false });
  m.state = 'closed'; m.merged_at = '2026-12-01T00:00:00Z'; m.merge_commit_sha = 'c'.repeat(40);
  assert.equal(merge(ctx, m.number), 0);
  assert.equal(out.at(-1), `pull request 1 is merged already (${'c'.repeat(40)}); nothing merged`);
  assert.deepEqual(gh.s.calls, [], 'GitHub is asked nothing');
  assert.throws(() => close(ctx, 1), /pull request 1 is merged already/);
  git(['checkout', '-q', '-b', 'work/t'], { cwd: root });
  assert.throws(() => open(ctx, { _: [] }), /say --title "<title>"/);
  assert.equal(gh.s.prs.length, 1, 'nothing opened');
  assert.equal(open(ctx, { _: [], title: 'Into main', 'into-main': true, into: 'other' }), 0);
  assert.deepEqual([gh.s.prs[1].head.ref, gh.s.prs[1].base.ref, gh.s.prs[1].draft], ['work/t', 'main', true]);
  gh.s.runs.push({ id: 9, sha: gh.s.prs[1].head.sha, name: 'tool-tests', status: 'in_progress', conclusion: null, started_at: '1', html_url: 'R9' });
  out.length = 0;
  assert.equal(results(ctx, 2), 0);
  assert.equal(out.join('\n'), 'waiting: tool-tests on hhhhhhhhhh is in_progress: R9');
});

test('audit round 3 N28: ready, results and close through tool/p4.mjs find a merged or closed pull request by --branch (its last pull request), and say plainly what they can do', () => {
  const root = own();
  const gh = fakeGitHub();
  const m = gh.createPR('o/process4', { head: 'work/m', base: 'main', draft: false });
  m.state = 'closed'; m.merged_at = '2026-12-01T00:00:00Z';
  const c = gh.createPR('o/process4', { head: 'work/c', base: 'main', draft: true });
  c.state = 'closed';
  let r = p4(root, gh, 'ready', '--branch', 'work/m');
  assert.deepEqual([r.code, first(r)], [0, 'pull request 1 is merged; there is nothing to mark ready']);
  r = p4(root, gh, 'ready', '--branch', 'work/c');
  assert.deepEqual([r.code, first(r)], [0, 'pull request 2 is closed; there is nothing to mark ready']);
  r = p4(root, gh, 'results', '--branch', 'work/m');
  assert.deepEqual([r.code, first(r)], [0, 'waiting: tool-tests on hhhhhhhhhh has not started']);
  r = p4(root, gh, 'close', '--branch', 'work/m');
  assert.equal(r.code, 1);
  assert.match(r.out, /pull request 1 is merged already/);
  r = p4(root, gh, 'close', '--branch', 'work/c');
  assert.equal(r.code, 1);
  assert.match(r.out, /pull request 2 is closed already/);
  assert.deepEqual(gh.s.calls, [], 'nothing is changed on GitHub');
  r = p4(root, gh, 'ready', '--branch', 'work/none');
  assert.equal(r.code, 1);
  assert.match(r.out, /no pull request for the branch work\/none; name it by its number/);
});

test('audit round 3 N28: state read --repository <owner/name> reads another repository\'s records issue, a GitHub address taken as its name', () => {
  const root = own();
  const gh = fakeGitHub();
  const other = ctxFor(root, gh, { slug: 'o/other' });
  assert.equal(stateWrite(other.ctx, undefined, { _: [], create: true }), 0);
  const r = p4(root, gh, 'state', 'read', 'lanes', '--repository', 'https://github.com/o/other.git');
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /^issue \d+ of o\/other\n== lanes\n/);
});

test('audit round 3 N28: self-test, self-test verdict (with its --base and --head checks), gate verdict and audit record through tool/p4.mjs\'s dispatch in Process4\'s own repository', () => {
  const root = own();
  const base = git(['rev-parse', 'HEAD'], { cwd: root });
  git(['checkout', '-q', '-b', 'work/st'], { cwd: root });
  commit(root, { 'notes.txt': 'a file no suite covers\n' });
  git(['push', '-q', 'origin', 'work/st'], { cwd: root });
  const head = git(['rev-parse', 'HEAD'], { cwd: root });
  const gh = fakeGitHub();
  const pr = gh.createPR('o/process4', { head: 'work/st', base: 'main', draft: false });
  pr.head.sha = head;
  pr.base.sha = base;
  let r = p4(root, gh, 'self-test');
  assert.deepEqual([r.code, first(r)], [0, 'pull request 1 changes no file any suite covers: no suite is needed, and the gate needs no record']);
  r = p4(root, gh, 'self-test', 'verdict', '--head', head);
  assert.equal(r.code, 1);
  assert.match(r.out, /say --base <the base commit>/);
  r = p4(root, gh, 'self-test', 'verdict', '--base', base, '--head', 'abc');
  assert.equal(r.code, 1);
  assert.match(r.out, /say --head <the head commit>/);
  r = p4(root, gh, 'self-test', 'verdict', '--base', base, '--head', head);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /Passed: the change touches no file any suite covers/);
  r = p4(root, gh, 'gate', 'verdict', '--base', base, '--head', head);
  assert.equal(r.code, 1);
  assert.match(r.out, /say --pr <the pull request's number>/);
  r = p4(root, gh, 'gate', 'verdict', '--base', base, '--head', head, '--pr', '1');
  assert.deepEqual([r.code, first(r)], [0, 'Passed: pull request 1 is not a process change.']);
  r = p4(root, gh, 'audit', 'record', '1');
  assert.equal(r.code, 1);
  assert.match(r.out, /say --from <file>/);
  const f = join(root, '..', `audit-${process.pid}.json`);
  writeFileSync(f, JSON.stringify({ commit: head, departures: [{ text: 'one', open: false }] }));
  r = p4(root, gh, 'audit', 'record', '1', '--from', f);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /wrote the audit record on pull request 1 for .*: 0 open departures/);
  assert.equal(gh.s.comments.filter((c) => c.on === 1).length, 1);
});
