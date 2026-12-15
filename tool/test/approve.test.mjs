// `approve <pr>` and `approve <pr> --land` (tool/lib/own/approve.mjs; process/research/finishing-a-change-15dec.md, "The
// change", point 3): the hand-work around the owner's one dialog for a change to Process4. Real git repositories (a bare
// origin) and the suite's GitHub in memory, here one that merges for real on the origin and runs the required run as the
// workflow does: at `opened` and `ready_for_review`, a draft passing at once, a ready pull request judged by the real
// `self-test verdict` and `gate verdict` against main's file as it stands when the run begins. The commands run through
// tool/p4.mjs's dispatch, as a session runs them.
import assert from 'node:assert/strict';
import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { auditRecord, auditRecordOf, gateVerdict } from '../lib/gate.mjs';
import { block } from '../lib/github.mjs';
import { SELFTEST_MARK, changedPaths, selfTestRecordOf, selfTestVerdict, suitesFor } from '../lib/selftest.mjs';
import { Fail, git } from '../lib/util.mjs';
import { main } from '../p4.mjs';
import { commit, ctxFor, fakeGitHub, makeRepo } from './helpers.mjs';

const FILE = 'process/approved-changes.md';
const OPENING = '# Approved changes to Process4\n\n## The lines\n\n';
const SLUG = 'o/process4';
const quiet = { log: () => {}, summary: null };

/**
 * Process4's own repository with the owner's file on main, and its GitHub. `w.p4(...)` runs one command in the session's
 * checkout; `w.change(files)` makes a pull request of a work branch (a draft, the checkout left on its branch).
 */
function world() {
  const root = makeRepo({ 'README.md': 'Process4\n', 'tool/p4.mjs': '// the tool\n', [FILE]: OPENING });
  const origin = git(['remote', 'get-url', 'origin'], { cwd: root });
  let t = Date.parse('2026-11-20T10:00:00Z');
  const tick = () => { t += 1000; return new Date(t).toISOString().replace('.000Z', 'Z'); };
  const tipOf = (b) => git(['ls-remote', '--heads', origin, `refs/heads/${b}`]).split(/\s/)[0] || null;
  const gh = fakeGitHub();
  const plain = { getPR: gh.getPR, prForBranch: gh.prForBranch };
  const fresh = (p) => { if (p && p.state === 'open') p.head.sha = tipOf(p.head.ref) || p.head.sha; return p; };
  gh.getPR = (slug, n) => fresh(plain.getPR(slug, n));
  gh.prForBranch = (slug, b) => fresh(plain.prForBranch(slug, b));
  // the required run tool-tests, as the workflow runs it: judged when it begins, against the base as it stands then
  const run = (pr) => {
    const head = tipOf(pr.head.ref);
    let conclusion = 'success';
    if (pr.draft === false) {
      const base = tipOf('main');
      const comments = gh.comments(SLUG, pr.number);
      const paths = changedPaths(origin, base, head);
      const approvals = git(['show', `${base}:${FILE}`], { cwd: origin });
      try {
        selfTestVerdict(origin, { head, paths, record: selfTestRecordOf(comments), ...quiet });
        gateVerdict(origin, { head, pr: pr.number, approvals, record: auditRecordOf(comments), paths, ...quiet });
      } catch (e) { if (!(e instanceof Fail)) throw e; conclusion = 'failure'; }
    }
    gh.s.wfruns.push({ id: gh.s.wfruns.length + 1, name: 'tool-tests', head_sha: head, status: 'completed', conclusion, created_at: tick(), html_url: `W${gh.s.wfruns.length + 1}`, base_file: pr.draft === false ? tipOf('main') : null });
  };
  gh.createPR = (slug, { head, base, title, draft }) => {
    const pr = { number: gh.s.next++, state: 'open', draft, title, created_at: tick(), html_url: `https://gh/pr/${gh.s.next - 1}`, head: { ref: head, sha: tipOf(head) }, base: { ref: base, sha: tipOf(base) } };
    gh.s.prs.push(pr);
    run(pr);
    return pr;
  };
  gh.markReady = (slug, n) => { const pr = gh.getPR(slug, n); pr.draft = false; gh.s.calls.push(['ready', n]); run(pr); };
  gh.mergePR = (slug, n, sha) => {
    const pr = gh.getPR(slug, n);
    if (pr.draft !== false) throw new Fail('gh: Pull Request is still a draft (HTTP 405)');
    const newest = gh.s.wfruns.filter((r) => r.head_sha === sha).slice(-1)[0];
    if (!newest) return { merged: false, message: 'Required status check "tool-tests" is expected.' };
    if (newest.conclusion !== 'success') return { merged: false, message: 'Required status check "tool-tests" is failing.' };
    const dir = mkdtempSync(join(tmpdir(), 'p4-gh-merge-'));
    let m;
    try {
      const at = tick();
      git(['clone', '-q', '-b', pr.base.ref, origin, dir]);
      git(['fetch', '-q', 'origin', sha], { cwd: dir });
      git(['-c', 'user.name=GitHub', '-c', 'user.email=gh@example.com', 'merge', '-q', '--no-ff', '-m', `Merge pull request #${n} from ${pr.head.ref}`, sha], { cwd: dir, env: { ...process.env, GIT_AUTHOR_DATE: at, GIT_COMMITTER_DATE: at } });
      git(['push', '-q', 'origin', pr.base.ref], { cwd: dir });
      m = git(['rev-parse', 'HEAD'], { cwd: dir });
      Object.assign(pr, { state: 'closed', merged_at: at, merge_commit_sha: m });
    } finally { rmSync(dir, { recursive: true, force: true }); }
    gh.s.calls.push(['merge', n, sha]);
    return { merged: true, sha: m };
  };
  const { ctx } = ctxFor(root, gh, { slug: SLUG, nowMs: () => t, wait: (ms) => { t += ms; } });
  const w = { root, origin, gh, ctx, tipOf };
  w.p4 = (...argv) => {
    const out = [];
    const was = console.log;
    console.log = (...x) => out.push(x.map(String).join(' '));
    try {
      const { root: _r, log: _l, ...keep } = ctx;
      const code = main(argv, { ...keep, root, log: (l) => out.push(String(l)) });
      return { code, out: out.join('\n'), lines: out };
    } finally { console.log = was; }
  };
  w.change = (files, name = 'work/change') => {
    git(['checkout', '-q', '-b', name, 'main'], { cwd: root });
    const head = commit(root, files, 'the change');
    git(['push', '-q', 'origin', name], { cwd: root });
    const pr = gh.createPR(SLUG, { head: name, base: 'main', title: 'a change', draft: true });
    return { number: pr.number, head, pr };
  };
  /** The self-test record for the pull request's head, every suite it needs passed (as `self-test` writes it). */
  w.selfTested = (c, commitOf = c.head) => {
    const suites = suitesFor(changedPaths(root, 'main', c.head)).map((suite) => ({ suite, passed: true, runtime_s: 1 }));
    gh.addComment(SLUG, c.number, block(SELFTEST_MARK, { commit: commitOf, suites, node: 'v22', written: 'now' }, 'the record'));
  };
  w.audited = (c, departures = [{ text: 'one', open: false }], commitOf = c.head) => auditRecord({ ...ctx, log: () => {} }, c.number, { commit: commitOf, departures });
  w.branch = () => git(['branch', '--show-current'], { cwd: root });
  w.file = () => readFileSync(join(root, FILE), 'utf8');
  /** What the session does with the edit tool, once the owner allows it in the dialog. */
  w.edit = (line) => appendFileSync(join(root, FILE), `${line}\n`);
  w.status = () => git(['status', '--porcelain'], { cwd: root });
  return w;
}

const lineOf = (c, { full = 'no', audit = 'yes', date = '2026-11-20', head = c.head, pr = c.number } = {}) => `${date} | pull request ${pr} | approved: yes | full path: ${full} | audit: ${audit} | version: commit ${head}`;
const APPROVE = (c, audit = 'yes') => ['approve', String(c.number), '--full-path', 'no', '--audit', audit];
const LAND = (c) => ['approve', String(c.number), '--land'];
/** The branch of the line approving the change at its head: named for the pull request and that head. */
const LB = (c) => `work/approve-${c.number}-${c.head.slice(0, 10)}`;
/** A change ready for the owner's line: its self-test record and its audit record stand for its head. */
function readyChange(w) {
  const c = w.change({ 'tool/lib/new.mjs': 'export const x = 1;\n' });
  w.selfTested(c);
  w.audited(c);
  return c;
}
/** approve run, and the line it printed added with the edit tool: the state --land starts from. */
function allowed(w, c) {
  const r = w.p4(...APPROVE(c));
  assert.equal(r.code, 0, r.out);
  w.edit(lineOf(c));
}

test('approve refuses, in one plain sentence and changing nothing, a pull request that is not open, is not a process change, has no self-test record for its head, or (with --audit yes) no audit record for its head without an open departure', () => {
  const w = world();
  const refused = (c, re, audit = 'yes') => {
    const r = w.p4(...APPROVE(c, audit));
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, re);
    assert.equal(r.lines.length, 1, 'one sentence');
    assert.equal(w.tipOf(LB(c)), null, 'no branch is made');
    assert.equal(w.branch(), 'work/change', 'the checkout is where it was');
    assert.equal(w.status(), '');
  };
  let r = w.p4('approve', '1', '--full-path', 'no');
  assert.match(r.out, /p4 approve: say --full-path <yes\|no> --audit <yes\|no>/);
  r = w.p4('approve', '99', '--full-path', 'no', '--audit', 'no');
  assert.match(r.out, /p4 approve: there is no pull request 99/);

  const c = w.change({ 'tool/lib/new.mjs': 'export const x = 1;\n' });
  // no self-test record, then one for another commit
  refused(c, /p4 approve: no self-test record for \w{10}, which needs tool-fast/);
  w.selfTested(c, 'b'.repeat(40));
  refused(c, /p4 approve: the self-test record is for bbbbbbbbbb, not the head/);
  w.gh.s.comments.length = 0;
  w.selfTested(c);
  // --audit yes: no audit record; one for another commit; one with an open departure. --audit no asks for none.
  refused(c, /p4 approve: pull request 1 has no audit record; --audit yes needs the audit record to stand for the head/);
  w.audited(c, [{ text: 'one', open: false }], 'b'.repeat(40));
  refused(c, /p4 approve: the audit record is for bbbbbbbbbb, not the head/);
  w.audited(c, [{ text: 'one', open: true }]);
  refused(c, /p4 approve: the audit record for \w{10} has an open departure/);
  w.audited(c);
  // closed
  w.gh.getPR(SLUG, c.number).state = 'closed';
  refused(c, /p4 approve: pull request 1 is closed, not open/);
  w.gh.getPR(SLUG, c.number).state = 'open';
  // not a process change: nothing of the tool, the service, the shims, a workflow or a governing text
  git(['checkout', '-q', 'main'], { cwd: w.root });
  const d = w.change({ 'process/research/note.md': 'a note\n' }, 'work/note');
  r = w.p4(...APPROVE(d, 'no'));
  assert.equal(r.code, 1);
  assert.match(r.out, /p4 approve: pull request 2 is not a process change/);
  assert.equal(w.tipOf(LB(d)), null);
});

test('approve refuses a working tree that is not clean before making anything, and in a product it is refused as a command of Process4\'s own repository', () => {
  const w = world();
  const c = readyChange(w);
  writeFileSync(join(w.root, 'scratch.txt'), 'not committed\n');
  const r = w.p4(...APPROVE(c));
  assert.equal(r.code, 1);
  assert.match(r.out, /p4 approve: the working tree is not clean/);
  assert.equal(w.tipOf(LB(c)), null);
  assert.equal(w.branch(), 'work/change');

  const product = makeRepo({ 'process.json': { tranche_branch: 'tranche' } });
  const out = [];
  const was = console.log;
  console.log = (l) => out.push(String(l));
  try { assert.equal(main(['approve', '1', '--land'], { root: product, slug: 'o/product', gh: fakeGitHub(), log: (l) => out.push(String(l)) }), 1); } finally { console.log = was; }
  assert.match(out.join('\n'), /approve is a command of Process4's own repository, not of a product/);
});

test('approve makes work/approve-<pr>-<first 10 of the head> from main\'s newest commit, leaves the checkout on it holding exactly what main holds, and prints the exact line and what to do with it; it never writes the owner\'s file', () => {
  const w = world();
  const c = readyChange(w);
  // main moved on after the checkout was cloned: the branch is from main's newest commit on GitHub
  const other = mkdtempSync(join(tmpdir(), 'p4-other-'));
  git(['clone', '-q', '-b', 'main', w.origin, other]);
  for (const [k, v] of [['user.email', 'o@example.com'], ['user.name', 'Other']]) git(['config', k, v], { cwd: other });
  commit(other, { 'process/research/other.md': 'another merge\n' }, 'main moves on');
  git(['push', '-q', 'origin', 'main'], { cwd: other });
  const mainNow = w.tipOf('main');

  const r = w.p4(...APPROVE(c));
  assert.equal(r.code, 0, r.out);
  assert.equal(w.branch(), LB(c));
  const start = w.tipOf(LB(c));
  assert.equal(git(['rev-parse', 'HEAD'], { cwd: w.root }), start);
  assert.equal(git(['rev-parse', `${start}^`], { cwd: w.root }), mainNow);
  assert.equal(git(['diff', '--name-only', mainNow, 'HEAD'], { cwd: w.root }), '', 'nothing but main');
  const line = `2026-11-20 | pull request 1 | approved: yes | full path: no | audit: yes | version: commit ${c.head}`;
  const at = r.lines.indexOf(line);
  assert.ok(at > 0, r.out);
  assert.equal(r.lines[at + 1], `Add it as the last line of ${FILE} with the edit tool, which shows the owner the dialog, and then run approve 1 --land.`);
  assert.equal(r.lines[at + 2], 'ok');
  // the file is the owner's: neither the checkout's nor GitHub's copy was written
  assert.equal(w.file(), OPENING);
  assert.equal(w.status(), '');
  assert.equal(git(['show', `${start}:${FILE}`], { cwd: w.root, allowFail: true }).stdout, OPENING);
  assert.equal(w.gh.s.prs.length, 1, 'no pull request is opened');
  // with the weight he said: the flags are the line's fields
  git(['checkout', '-q', 'work/change'], { cwd: w.root });
  const again = w.p4('approve', '1', '--full-path', 'yes', '--audit', 'no');
  assert.equal(again.code, 0, again.out);
  assert.ok(again.lines.includes(`2026-11-20 | pull request 1 | approved: yes | full path: yes | audit: no | version: commit ${c.head}`), again.out);
  assert.match(again.out, /work\/approve-1-\w{10} exists already from an earlier run and holds nothing but main: the checkout is on it/);
  assert.equal(w.branch(), LB(c));
  assert.equal(w.tipOf(LB(c)), start, 'nothing is pushed for a branch that exists');
});

test('approve uses the branch an earlier run left only where it holds nothing but main, bringing main\'s newer commits into the checkout; where main approves this head already it says so and stops', () => {
  const w = world();
  const c = readyChange(w);
  assert.equal(w.p4(...APPROVE(c)).code, 0);
  // an earlier run's line, pushed and never merged: the branch holds a change main does not
  w.edit(lineOf(c, { head: 'd'.repeat(40) }));
  git(['commit', '-q', '-m', 'an earlier line', '--', FILE], { cwd: w.root });
  git(['push', '-q', 'origin', LB(c)], { cwd: w.root });
  git(['checkout', '-q', 'work/change'], { cwd: w.root });
  git(['branch', '-q', '-D', LB(c)], { cwd: w.root });
  let r = w.p4(...APPROVE(c));
  assert.equal(r.code, 1);
  assert.match(r.out, /p4 approve: work\/approve-1-\w{10} exists on GitHub from an earlier run and holds a change main does not hold/);
  assert.equal(w.branch(), 'work/change');

  // that line merged into main (for another head): the branch holds nothing but main again, and main has moved past it
  const lp = w.gh.createPR(SLUG, { head: LB(c), base: 'main', title: 'the line', draft: true });
  w.gh.markReady(SLUG, lp.number);
  assert.equal(w.gh.mergePR(SLUG, lp.number, lp.head.sha).merged, true);
  r = w.p4(...APPROVE(c));
  assert.equal(r.code, 0, r.out);
  assert.equal(w.branch(), LB(c));
  assert.equal(git(['diff', '--name-only', w.tipOf('main'), 'HEAD'], { cwd: w.root }), '');
  assert.equal(w.file(), git(['show', `${w.tipOf('main')}:${FILE}`], { cwd: w.root, allowFail: true }).stdout);
  assert.ok(r.lines.includes(lineOf(c)), r.out);

  // main holds the line for this very head: nothing to add
  const v = world();
  const e = readyChange(v);
  allowed(v, e);
  git(['commit', '-q', '-m', 'the line', '--', FILE], { cwd: v.root });
  git(['push', '-q', 'origin', LB(e)], { cwd: v.root });
  const p = v.gh.createPR(SLUG, { head: LB(e), base: 'main', title: 'the line', draft: true });
  v.gh.markReady(SLUG, p.number);
  v.gh.mergePR(SLUG, p.number, p.head.sha);
  git(['checkout', '-q', 'work/change'], { cwd: v.root });
  r = v.p4(...APPROVE(e));
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /on main holds the owner's line of 2026-11-20 approving pull request 1 at \w{10} already: no line is to be added; run approve 1 --land/);
  assert.equal(v.branch(), 'work/change');
});

test('approve --land refuses, committing and opening nothing, a checkout on another branch, no added line, more than one added line, a line not of the form, and other changes beside the line', () => {
  const w = world();
  const c = readyChange(w);
  const nothing = (re) => {
    const head = git(['rev-parse', 'HEAD'], { cwd: w.root });
    const r = w.p4(...LAND(c));
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, re);
    assert.equal(git(['rev-parse', 'HEAD'], { cwd: w.root }), head, 'nothing is committed');
    assert.equal(w.gh.s.prs.length, 1, 'no pull request is opened');
    assert.deepEqual(w.gh.s.calls.filter((x) => x[0] === 'merge'), []);
  };
  // the fault of 15 December: the line on the change's own branch
  w.edit(lineOf(c));
  nothing(/p4 approve: the checkout is on work\/change, not work\/approve-1-\w{10}/);
  git(['checkout', '-q', '--', FILE], { cwd: w.root });

  assert.equal(w.p4(...APPROVE(c)).code, 0);
  nothing(/work\/approve-1-\w{10} holds no line yet: add the line approve 1 printed as the last line/);
  w.edit(lineOf(c));
  w.edit(lineOf(c, { pr: 2 }));
  nothing(/process\/approved-changes\.md on work\/approve-1-\w{10} has 2 lines added to main's, not exactly one/);
  writeFileSync(join(w.root, FILE), `${OPENING.replace('# Approved', '# The approved')}${lineOf(c)}\n`);
  nothing(/differs from main's by more than one line added at its end/);
  writeFileSync(join(w.root, FILE), `${OPENING}- ${lineOf(c)}\n`);
  nothing(/the added line is not of the file's form/);
  writeFileSync(join(w.root, FILE), `${OPENING}${lineOf(c, { pr: 2 })}\n`);
  nothing(/the added line names pull request 2, not 1/);
  writeFileSync(join(w.root, FILE), `${OPENING}${lineOf(c)}\n`);
  writeFileSync(join(w.root, 'README.md'), 'Process4, and more\n');
  nothing(/the working tree holds changes other than the line in process\/approved-changes\.md \(README\.md\)/);
});

/** A commit added to the change after the owner allowed the line, with the records PROCESS then writes for the new head. */
function headMoves(w, c) {
  const other = mkdtempSync(join(tmpdir(), 'p4-other-'));
  git(['clone', '-q', '-b', 'work/change', w.origin, other]);
  for (const [k, v] of [['user.email', 'o@example.com'], ['user.name', 'Other']]) git(['config', k, v], { cwd: other });
  const head = commit(other, { 'tool/lib/new.mjs': 'export const x = 2;\n' }, 'one more commit');
  git(['push', '-q', 'origin', 'work/change'], { cwd: other });
  git(['fetch', '-q', 'origin', 'work/change'], { cwd: w.root });
  const moved = { ...c, head };
  w.gh.s.comments.length = 0;
  w.selfTested(moved);
  w.audited(moved);
  return moved;
}

test('the head moved after the owner allowed the line: approve --land commits his file on that head\'s line branch in the checkout only, pushes and opens nothing, and says approve is to be run again; approve then gives a new branch and line with no shell edit of his file, and the new line lands', () => {
  const w = world();
  const c = readyChange(w);
  allowed(w, c);
  const start = w.tipOf(LB(c));
  const moved = headMoves(w, c);
  for (const round of [1, 2]) {
    const r = w.p4(...LAND(c));
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, new RegExp(`the added line names another commit: it approves ${c.head.slice(0, 10)}, and the head of pull request 1 is now ${moved.head.slice(0, 10)} \\(the head moved\\)\\. The line is committed on ${LB(c)} in this checkout only, not pushed and not landed; run approve 1 --full-path <yes\\|no> --audit <yes\\|no> again`));
    assert.equal(w.status(), '', `the tree is clean (run ${round})`);
    assert.equal(git(['log', '-1', '--format=%s'], { cwd: w.root }), `A line for pull request 1 at ${c.head.slice(0, 10)}, whose head has moved; not landed`);
    assert.equal(git(['diff', '--name-only', 'HEAD~1', 'HEAD'], { cwd: w.root }), FILE, 'that file alone');
    assert.equal(git(['rev-list', '--count', `${start}..HEAD`], { cwd: w.root }), '1', 'committed once');
    assert.equal(w.tipOf(LB(c)), start, 'nothing is pushed');
    assert.equal(w.gh.s.prs.length, 1, 'nothing is opened');
  }
  // approve again: a branch named for the new head, holding exactly main, and the new line
  let r = w.p4(...APPROVE(moved));
  assert.equal(r.code, 0, r.out);
  assert.notEqual(LB(moved), LB(c));
  assert.equal(w.branch(), LB(moved));
  assert.equal(w.file(), OPENING, 'the earlier line is not on it');
  assert.ok(r.lines.includes(lineOf(moved)), r.out);
  w.edit(lineOf(moved));
  r = w.p4(...LAND(moved));
  assert.equal(r.code, 0, r.out);
  assert.equal(w.gh.getPR(SLUG, 1).merged_at && w.gh.s.calls.filter((x) => x[0] === 'merge').pop()[2], moved.head);
  assert.equal(git(['show', `main:${FILE}`], { cwd: w.root }), `${OPENING}${lineOf(moved)}`.trimEnd(), 'main holds the new line alone');
});

test('a line branch pushed for an earlier head never stands in the way: after the head moved, approve makes the new head\'s branch and the new line lands; a checkout on the earlier head\'s branch with the new line is refused', () => {
  const w = world();
  const c = readyChange(w);
  allowed(w, c);
  // the line was committed and pushed, and its pull request never opened
  const create = w.gh.createPR;
  w.gh.createPR = () => { w.gh.createPR = create; throw new Fail('GitHub refused: HTTP 502'); };
  assert.equal(w.p4(...LAND(c)).code, 1);
  const pushed = w.tipOf(LB(c));
  assert.equal(pushed, git(['rev-parse', 'HEAD'], { cwd: w.root }));
  const moved = headMoves(w, c);
  let r = w.p4(...LAND(c));
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /the head moved/);
  assert.deepEqual([w.status(), w.tipOf(LB(c)), w.gh.s.prs.length], ['', pushed, 1]);
  r = w.p4(...APPROVE(moved));
  assert.equal(r.code, 0, r.out);
  assert.equal(w.branch(), LB(moved));
  w.edit(lineOf(moved));
  // the line for the new head on the earlier head's branch is not the line's branch
  git(['stash', 'push', '-q', '-m', 'p4-test-line'], { cwd: w.root });
  git(['checkout', '-q', LB(c)], { cwd: w.root });
  git(['reset', '-q', '--hard', 'main'], { cwd: w.root });
  w.edit(lineOf(moved));
  r = w.p4(...LAND(moved));
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, new RegExp(`the checkout is on ${LB(c)}, not ${LB(moved)}, the branch of the line it holds`));
  git(['checkout', '-q', '--', FILE], { cwd: w.root });
  git(['checkout', '-q', LB(moved)], { cwd: w.root });
  git(['stash', 'pop', '-q'], { cwd: w.root });
  r = w.p4(...LAND(moved));
  assert.equal(r.code, 0, r.out);
  assert.ok(w.gh.getPR(SLUG, 1).merged_at);
  assert.ok(git(['show', `main:${FILE}`], { cwd: w.root }).endsWith(lineOf(moved)));
});

test('approve --land carries a correct line through: the line merged into main, then the change judged by a required run begun after it and merged, the checkout left on main\'s newest commit; run a second time it says it is done', () => {
  const w = world();
  const c = readyChange(w);
  allowed(w, c);
  const r = w.p4(...LAND(c));
  assert.equal(r.code, 0, r.out);
  // the line's own pull request: that file alone, into main, merged first
  const lp = w.gh.s.prs[1];
  assert.deepEqual([lp.head.ref, lp.base.ref, lp.state, !!lp.merged_at], [LB(c), 'main', 'closed', true]);
  assert.deepEqual(changedPaths(w.root, `${lp.merge_commit_sha}^1`, lp.merge_commit_sha), [FILE]);
  assert.equal(git(['show', `${lp.merge_commit_sha}:${FILE}`], { cwd: w.root }), `${OPENING}${lineOf(c)}`.trimEnd());
  // then the change, at the head the line names, on a run that read main with the line
  const pr = w.gh.getPR(SLUG, c.number);
  assert.ok(pr.merged_at > lp.merged_at);
  assert.deepEqual(w.gh.s.calls.filter((x) => x[0] === 'merge'), [['merge', lp.number, lp.head.sha], ['merge', c.number, c.head]]);
  const judged = w.gh.s.wfruns.filter((x) => x.head_sha === c.head).slice(-1)[0];
  assert.deepEqual([judged.conclusion, judged.base_file], ['success', lp.merge_commit_sha]);
  assert.ok(judged.created_at > lp.merged_at);
  assert.match(r.out, /waiting 5\d s since the last merge into o\/process4/, 'paced as merge is');
  // the checkout
  const main = w.tipOf('main');
  assert.equal(main, pr.merge_commit_sha);
  assert.deepEqual([w.branch(), git(['rev-parse', 'HEAD'], { cwd: w.root }), w.status()], ['main', main, '']);
  assert.match(r.out, new RegExp(`the checkout is on main at its newest commit ${main.slice(0, 10)}`));
  assert.ok(git(['show', `main:${FILE}`], { cwd: w.root }).endsWith(lineOf(c)));
  assert.equal(git(['show', 'main:tool/lib/new.mjs'], { cwd: w.root }), 'export const x = 1;');

  const again = w.p4(...LAND(c));
  assert.equal(again.code, 0, again.out);
  assert.match(again.out, /pull request 1 is merged already \(\w{40}\): it is done; nothing is left to land/);
  assert.equal(w.gh.s.calls.filter((x) => x[0] === 'merge').length, 2);
  assert.equal(w.tipOf('main'), main);
});

test('a change that was ready before its line merged is not merged on its old run: approve --land puts it to draft and ready again, so the run that counts read main with the line', () => {
  const w = world();
  const c = readyChange(w);
  // marked ready before the line: its run read main without the line, and failed
  w.gh.markReady(SLUG, c.number);
  assert.equal(w.gh.s.wfruns.slice(-1)[0].conclusion, 'failure');
  allowed(w, c);
  const r = w.p4(...LAND(c));
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /put pull request 1 to draft and marked it ready again, so GitHub starts tool-tests/);
  assert.deepEqual(w.gh.s.calls.filter((x) => x[0] === 'draft'), [['draft', 1]]);
  assert.ok(w.gh.getPR(SLUG, 1).merged_at);
});

test('approve --land run again after a failure goes on from where it stands: the line merged once, the change\'s run not started twice, nothing committed again', () => {
  const w = world();
  const c = readyChange(w);
  allowed(w, c);
  // GitHub refuses the change's merge once, after the line merged and the change's run passed
  const mergePR = w.gh.mergePR;
  let refuse = true;
  w.gh.mergePR = (slug, n, sha) => {
    if (n === c.number && refuse) { refuse = false; return { merged: false, message: 'Merge conflict checking in progress' }; }
    return mergePR(slug, n, sha);
  };
  let r = w.p4(...LAND(c));
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /p4 approve: GitHub did not merge pull request 1: Merge conflict checking in progress/);
  const lp = w.gh.s.prs[1];
  assert.ok(lp.merged_at);
  assert.equal(w.branch(), LB(c));
  const runs = w.gh.s.wfruns.length;
  const readies = w.gh.s.calls.filter((x) => x[0] === 'ready').length;

  r = w.p4(...LAND(c));
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /on main holds the owner's line approving pull request 1 at \w{10} already: going on from there/);
  assert.equal(w.gh.s.prs.length, 2, 'no second pull request for the line');
  assert.equal(w.gh.s.wfruns.length, runs, 'the run begun after the line stands: none is started again');
  assert.equal(w.gh.s.calls.filter((x) => x[0] === 'ready').length, readies);
  assert.ok(w.gh.getPR(SLUG, 1).merged_at);
  assert.equal(w.branch(), 'main');

  // and where it stopped before the line was pushed: the commit made once, then carried through
  const v = world();
  const e = readyChange(v);
  allowed(v, e);
  const create = v.gh.createPR;
  v.gh.createPR = () => { v.gh.createPR = create; throw new Fail('GitHub refused: HTTP 502'); };
  r = v.p4(...LAND(e));
  assert.equal(r.code, 1, r.out);
  const committed = git(['rev-parse', 'HEAD'], { cwd: v.root });
  assert.equal(v.tipOf(LB(e)), committed, 'committed and pushed');
  r = v.p4(...LAND(e));
  assert.equal(r.code, 0, r.out);
  assert.equal(v.gh.s.prs[1].head.sha, committed, 'the same commit: nothing committed again');
  assert.ok(v.gh.getPR(SLUG, 1).merged_at);
});
