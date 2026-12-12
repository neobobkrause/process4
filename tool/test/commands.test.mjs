import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { CONVERSION_MARK, JOB_MARK, RECORD_MARK, branch, close, fitReport, latestVersion, merge, open, push, ready, results, stateWrite } from '../lib/commands.mjs';
import { block, parseBlock } from '../lib/github.mjs';
import { NOTICE_LIMIT, cutReason, writeNotice } from '../lib/noticecomments.mjs';
import { mark } from '../lib/state.mjs';
import { TEST_MARK, jobNotices, noticeAfterTests, noticesUnanswered, recordNeed, recordStands } from '../lib/testrecord.mjs';
import { usesOnly } from '../lib/testrun.mjs';
import { MEANING_MARK, USES_MARK, jobBlockOf } from '../lib/round.mjs';
import { Fail, git, parseArgs } from '../lib/util.mjs';
import { commit, config, converted, ctxFor, fakeGitHub, makeRepo, productFiles, write } from './helpers.mjs';

function product() {
  const root = makeRepo(productFiles());
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  return root;
}
const remote = (root, b) => git(['ls-remote', '--heads', 'origin', `refs/heads/${b}`], { cwd: root }).split(/\s/)[0];


// A block carries the time it was written (`blocked.at`, build text 5b section 5); compared here without it.
const noAt = (d) => (d?.blocked ? { ...d, blocked: Object.fromEntries(Object.entries(d.blocked).filter(([k]) => k !== 'at')) } : d);

test('branch makes a job branch from the tranche with one empty commit, without moving the checkout', () => {
  const root = product();
  const { ctx, out } = ctxFor(root, fakeGitHub());
  const before = git(['rev-parse', 'HEAD'], { cwd: root });
  assert.equal(branch(ctx, 'job/orders/1'), 0);
  const tip = remote(root, 'job/orders/1');
  assert.equal(git(['rev-parse', `${tip}^`], { cwd: root }), remote(root, 'tranche'));
  assert.equal(git(['diff', '--name-only', `${tip}^`, tip], { cwd: root }), '');
  assert.equal(git(['rev-parse', 'HEAD'], { cwd: root }), before);
  assert.equal(git(['branch', '--show-current'], { cwd: root }), 'main');
  branch(ctx, 'job/orders/1');
  assert.match(out.join('\n'), /exists already/);
  assert.throws(() => branch(ctx, 'tranche'), /job\/<module>\.<n> or work\/<what>/);
});

test('without a process config, branch starts from the repository\'s default branch', () => {
  const root = makeRepo();
  const { ctx } = ctxFor(root, fakeGitHub());
  branch(ctx, 'work/first-content');
  assert.equal(git(['rev-parse', `${remote(root, 'work/first-content')}^`], { cwd: root }), remote(root, 'main'));
});

test('push sends the current branch, never forced, and refuses the tranche and main', () => {
  const root = product();
  const { ctx } = ctxFor(root, fakeGitHub());
  assert.throws(() => push(ctx, { _: [] }), /not a working branch/);
  git(['checkout', '-q', '-b', 'job/orders/1'], { cwd: root });
  const sha = commit(root, { 'src/orders/index.mjs': 'export const o = 2;\n' });
  assert.equal(push(ctx, { _: [] }), 0);
  // The push carries the job's module's uses file, written by the tool from the code as pushed, in a commit of its own.
  assert.equal(remote(root, 'job/orders/1'), git(['rev-parse', 'HEAD'], { cwd: root }));
  assert.equal(git(['rev-parse', 'HEAD^'], { cwd: root }), sha);
  assert.equal(git(['diff', '--name-only', sha, 'HEAD'], { cwd: root }), 'process/modules/orders.uses.json');
  // Pushed again with nothing changed, it writes nothing more.
  const tip = git(['rev-parse', 'HEAD'], { cwd: root });
  assert.equal(push(ctx, { _: [] }), 0);
  assert.equal(git(['rev-parse', 'HEAD'], { cwd: root }), tip);
  // Someone else's commit now stands there: the push is refused, never forced.
  const other = git(['commit-tree', 'HEAD^{tree}', '-p', 'main', '-m', 'other'], { cwd: root });
  git(['push', '-q', '--force', 'origin', `${other}:refs/heads/job/orders/1`], { cwd: root });
  assert.throws(() => push(ctx, { _: [] }), /git push failed/);
  assert.equal(remote(root, 'job/orders/1'), other);
});

test('push first brings in the tool\'s own commits on the remote branch (a start commit, a restart merge), and only those', () => {
  const root = product();
  const { ctx } = ctxFor(root, fakeGitHub());
  const main = git(['rev-parse', 'main'], { cwd: root });
  // branch's start commit stands on GitHub; the session made its own branch from the same base and worked on it.
  const start = git(['commit-tree', `${main}^{tree}`, '-p', main, '-m', 'Start job/orders/1'], { cwd: root });
  git(['push', '-q', 'origin', `${start}:refs/heads/job/orders/1`], { cwd: root });
  git(['checkout', '-q', '-b', 'job/orders/1', main], { cwd: root });
  commit(root, { 'src/orders/index.mjs': 'export const o = 2;\n' });
  assert.equal(push(ctx, { _: [] }), 0);
  assert.equal(git(['merge-base', '--is-ancestor', start, remote(root, 'job/orders/1')], { cwd: root, allowFail: true }).code, 0);
  // open's restart merge lands on GitHub after the session cloned: the next push brings it in too.
  const tip = remote(root, 'job/orders/1');
  const merged = git(['commit-tree', `${tip}^{tree}`, '-p', tip, '-p', main, '-m', 'Merge tranche into job/orders/1 at a restart (bring it onto the current version)'], { cwd: root });
  git(['push', '-q', 'origin', `${merged}:refs/heads/job/orders/1`], { cwd: root });
  commit(root, { 'src/orders/index.mjs': 'export const o = 3;\n' });
  assert.equal(push(ctx, { _: [] }), 0);
  assert.equal(git(['merge-base', '--is-ancestor', merged, remote(root, 'job/orders/1')], { cwd: root, allowFail: true }).code, 0);
  // Anyone else's commit is never brought in: the push is refused, as before.
  const other = git(['commit-tree', `${merged}^{tree}`, '-p', remote(root, 'job/orders/1'), '-m', 'someone else'], { cwd: root });
  git(['push', '-q', 'origin', `${other}:refs/heads/job/orders/1`], { cwd: root });
  commit(root, { 'src/orders/index.mjs': 'export const o = 4;\n' });
  assert.throws(() => push(ctx, { _: [] }), /git push failed/);
  assert.equal(remote(root, 'job/orders/1'), other);
});

test('push brings in a start commit made from a base that moved on after the checkout was cloned (civicsmith, 12 Dec)', () => {
  const root = product();
  const { ctx } = ctxFor(root, fakeGitHub());
  const main = git(['rev-parse', 'main'], { cwd: root });
  // the base takes a merge on GitHub that this checkout never fetched; branch then makes the start commit on the new tip
  const moved = git(['commit-tree', `${main}^{tree}`, '-p', main, '-m', 'Merge pull request #9 from work/other'], { cwd: root });
  const start = git(['commit-tree', `${moved}^{tree}`, '-p', moved, '-m', 'Start work/record-2'], { cwd: root });
  git(['push', '-q', 'origin', `${start}:refs/heads/work/record-2`], { cwd: root });
  git(['checkout', '-q', '-b', 'work/record-2', main], { cwd: root });
  commit(root, { 'notes.md': 'a record\n' });
  assert.equal(push(ctx, { _: [] }), 0);
  assert.equal(git(['merge-base', '--is-ancestor', start, remote(root, 'work/record-2')], { cwd: root, allowFail: true }).code, 0);
  // someone else's commit above the start commit is still never brought in
  const other = git(['commit-tree', `${start}^{tree}`, '-p', remote(root, 'work/record-2'), '-m', 'someone else'], { cwd: root });
  git(['push', '-q', 'origin', `${other}:refs/heads/work/record-2`], { cwd: root });
  commit(root, { 'notes.md': 'a second record\n' });
  assert.throws(() => push(ctx, { _: [] }), /git push failed/);
});

test('a restart merge that lands while the push runs is brought in and the push sent again, once (civicsmith, 10 Dec)', () => {
  const root = product();
  const { ctx } = ctxFor(root, fakeGitHub());
  const main = git(['rev-parse', 'main'], { cwd: root });
  git(['checkout', '-q', '-b', 'job/orders/1', main], { cwd: root });
  commit(root, { 'src/orders/index.mjs': 'export const o = 2;\n' });
  assert.equal(push(ctx, { _: [] }), 0);
  commit(root, { 'src/orders/index.mjs': 'export const o = 3;\n' });
  // ARCH's correction lands its restart merge on GitHub after the push looked, just before it sends
  const now = ctx.nowMs;
  let landed = null;
  ctx.nowMs = () => {
    if (!landed) {
      const tip = remote(root, 'job/orders/1');
      landed = git(['commit-tree', `${tip}^{tree}`, '-p', tip, '-p', main, '-m', 'Merge tranche into job/orders/1 at a restart (bring it onto the current version)'], { cwd: root });
      git(['push', '-q', 'origin', `${landed}:refs/heads/job/orders/1`], { cwd: root });
    }
    return now();
  };
  assert.equal(push(ctx, { _: [] }), 0);
  assert.equal(git(['merge-base', '--is-ancestor', landed, remote(root, 'job/orders/1')], { cwd: root, allowFail: true }).code, 0);
  assert.equal(remote(root, 'job/orders/1'), git(['rev-parse', 'HEAD'], { cwd: root }));
});

test('a conversion job\'s push marks its module\'s uses file cleared, and the mark stays; an ordinary job\'s does not set it', () => {
  const root = product();
  const gh = fakeGitHub();
  const { ctx } = ctxFor(root, gh);
  git(['checkout', '-q', '-b', 'job/orders/1'], { cwd: root });
  commit(root, { 'src/orders/index.mjs': 'export const o = 2;\n' });
  const pr = gh.createPR('o/product', { head: 'job/orders/1', base: 'tranche', draft: true });
  gh.addComment('o/product', pr.number, block(JOB_MARK, { module: 'orders', work: ['R2'], kind: 'ordinary' }));
  assert.equal(push(ctx, { _: [] }), 0);
  const read = () => JSON.parse(git(['show', 'HEAD:process/modules/orders.uses.json'], { cwd: root }));
  assert.equal(read().cleared, undefined);
  const root2 = product();
  const gh2 = fakeGitHub();
  const { ctx: ctx2 } = ctxFor(root2, gh2);
  git(['checkout', '-q', '-b', 'job/orders/1'], { cwd: root2 });
  commit(root2, { 'src/orders/index.mjs': 'export const o = 2;\n' });
  const pr2 = gh2.createPR('o/product', { head: 'job/orders/1', base: 'tranche', draft: true });
  gh2.addComment('o/product', pr2.number, block(JOB_MARK, { module: 'orders', work: ['conversion: bring the module into the coding standard'], kind: 'conversion' }));
  assert.equal(push(ctx2, { _: [] }), 0);
  assert.equal(JSON.parse(git(['show', 'HEAD:process/modules/orders.uses.json'], { cwd: root2 })).cleared, true);
  // A later ordinary push keeps the mark.
  gh2.s.comments.length = 0;
  gh2.addComment('o/product', pr2.number, block(JOB_MARK, { module: 'orders', work: ['R2'], kind: 'ordinary' }));
  commit(root2, { 'src/orders/index.mjs': 'export const o = 3;\n' });
  assert.equal(push(ctx2, { _: [] }), 0);
  assert.equal(JSON.parse(git(['show', 'HEAD:process/modules/orders.uses.json'], { cwd: root2 })).cleared, true);
});

test('push keeps to the role\'s share of GitHub\'s six pushes a minute to the repository; branch counts as a push', () => {
  const root = product();
  const { ctx, out } = ctxFor(root, fakeGitHub(), { role: 'job' });
  git(['checkout', '-q', '-b', 'work/x'], { cwd: root });
  for (let i = 0; i < 3; i++) push(ctx, { _: [] });
  branch(ctx, 'work/y');
  // a job's share is 0.325 a minute: one push every 185 s
  assert.deepEqual(out.filter((l) => l.startsWith('(waited')), ['(waited 185 s)', '(waited 185 s)', '(waited 185 s)']);
});

test('push --blocked writes the job\'s record on its pull request, rewritten in place', () => {
  const root = product();
  const gh = fakeGitHub();
  converted(gh, ['dates', 'orders']);
  const { ctx } = ctxFor(root, gh);
  git(['checkout', '-q', '-b', 'job/orders/1'], { cwd: root });
  gh.createPR('o/product', { head: 'job/orders/1', base: 'tranche', draft: true });
  push(ctx, { _: ['dates refuses a leap day'], blocked: 'dates' });
  push(ctx, { _: ['dates refuses any day'], blocked: 'dates' });
  const recs = gh.s.comments.map((c) => parseBlock(c.body, RECORD_MARK)).filter(Boolean);
  assert.deepEqual(recs.map((r) => noAt(r.data)), [{ blocked: { by: 'dates', why: 'dates refuses any day' } }]);
  assert.throws(() => push(ctx, { _: [], blocked: true }), /--blocked <module>/);
});

test('push --meaning declares a change of meaning in the pull request\'s meaning comment; a later line for the item takes its place', () => {
  const root = product();
  const gh = fakeGitHub();
  converted(gh, ['dates', 'orders']);
  const { ctx, out } = ctxFor(root, gh);
  git(['checkout', '-q', '-b', 'job/orders/1'], { cwd: root });
  gh.createPR('o/product', { head: 'job/orders/1', base: 'tranche', draft: true });
  push(ctx, { _: ['the whole stay; one night', 'a day; a day and a time'], meaning: ['total', 'parseDay'] });
  assert.match(out.join('\n'), /declared on pull request 1: a change of meaning of total \(the whole stay; one night\)/);
  assert.doesNotMatch(out.join('\n'), /conversion's merge tells no one/); // an ordinary job's declaration is carried by its notice
  push(ctx, { _: ['dates refuses a leap day', 'the whole stay; two nights'], blocked: 'dates', meaning: 'total' });
  const meaning = gh.s.comments.map((c) => parseBlock(c.body, MEANING_MARK)).filter(Boolean);
  assert.deepEqual(meaning.map((r) => r.data), [{ meaning: [{ item: 'parseDay', line: 'a day; a day and a time' }, { item: 'total', line: 'the whole stay; two nights' }] }]);
  const recs = gh.s.comments.map((c) => parseBlock(c.body, RECORD_MARK)).filter(Boolean);
  assert.deepEqual(recs.map((r) => noAt(r.data)), [{ blocked: { by: 'dates', why: 'dates refuses a leap day' } }]);
  assert.throws(() => push(ctx, { _: [], meaning: 'total' }), /say --meaning <item> "<what it was; what it is now>"/);
  assert.throws(() => push(ctx, { _: ['x'], meaning: true }), /say --meaning/);
});

test('open --module writes the job block from the requirements and waiting work, and prints the job text', () => {
  const root = product();
  const gh = fakeGitHub();
  converted(gh, ['dates', 'orders']);
  const { ctx, out } = ctxFor(root, gh);
  const f = join(root, 'ww.json');
  writeFileSync(f, JSON.stringify({ work: [
    { module: 'orders', kind: 'walk-flaw', flaw: 't1-1-I-1-1', link: 'L' },
    { module: 'dates', kind: 'job-flaw', from: 'orders', words: 'a leap day is refused' }] }));
  stateWrite(ctx, 'waiting-work', { _: [], create: true, from: f });
  branch(ctx, 'job/orders/1');
  assert.equal(open(ctx, { _: [], module: 'orders' }), 0);
  const pr = gh.s.prs[0];
  assert.deepEqual([pr.head.ref, pr.base.ref, pr.draft], ['job/orders/1', 'tranche', true]);
  const job = gh.s.comments.map((c) => parseBlock(c.body, JOB_MARK)).find(Boolean).data;
  assert.deepEqual(job, { module: 'orders', work: ['R2', 'walk flaw t1-1-I-1-1 L'], kind: 'ordinary' });
  const ww = parseBlock(gh.s.comments.find((c) => c.body.includes(mark('waiting-work'))).body, mark('waiting-work')).data;
  assert.deepEqual(ww.work.map((w) => w.module), ['dates']);
  const text = out.join('\n');
  assert.match(text, /You are the job for the module orders of o\/product\. Your branch is job\/orders\/1; your pull request is https:\/\/gh\/pr\//);
  assert.match(text, /First command, the fetch line: node process\/p4-fetch\.mjs\./);
  assert.doesNotMatch(text, /<fetch line>|<module>|<branch>|<pull request>/);
  // A job reads its block with the same command.
  out.length = 0;
  git(['checkout', '-q', '-b', 'job/orders/1'], { cwd: root });
  open(ctx, { _: [] });
  assert.equal(gh.s.prs.length, 1);
  assert.match(out.join('\n'), /job block:[\s\S]*"walk flaw t1-1-I-1-1 L"/);
});

test('open --module copies the module\'s meaning entries from waiting work into the job block\'s meaning', () => {
  const root = product();
  const gh = fakeGitHub();
  converted(gh, ['dates', 'orders']);
  const { ctx } = ctxFor(root, gh);
  const f = join(root, 'ww.json');
  writeFileSync(f, JSON.stringify({ work: [{ module: 'orders', kind: 'meaning', item: 'total', line: 'the whole stay; one night' },
    { module: 'dates', kind: 'meaning', item: 'parseDay', line: 'a day; a day and a time' }] }));
  stateWrite(ctx, 'waiting-work', { _: [], create: true, from: f });
  branch(ctx, 'job/orders/1');
  assert.equal(open(ctx, { _: [], module: 'orders' }), 0);
  const job = gh.s.comments.map((c) => parseBlock(c.body, JOB_MARK)).find(Boolean).data;
  assert.deepEqual(job.meaning, [{ item: 'total', line: 'the whole stay; one night' }]);
  assert.ok(job.work.includes('change of meaning of total: the whole stay; one night'));
  const ww = parseBlock(gh.s.comments.find((c) => c.body.includes(mark('waiting-work'))).body, mark('waiting-work')).data;
  assert.deepEqual(ww.work.map((w) => w.module), ['dates']);
});

test('a job whose only work is notices is told; with other work it is ordinary and keeps the uses', () => {
  const root = makeRepo({ ...productFiles(), 'process/modules/orders.md': '- **R1** [met] one\n' });
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  const gh = fakeGitHub();
  converted(gh, ['dates', 'orders']);
  const { ctx } = ctxFor(root, gh);
  const f = join(root, 'ww.json');
  writeFileSync(f, JSON.stringify({ work: [{ module: 'orders', kind: 'notice', from: 'dates', merged: 7, uses: [{ module: 'dates', entry: 'd' }] }] }));
  stateWrite(ctx, 'waiting-work', { _: [], create: true, from: f });
  branch(ctx, 'job/orders/1');
  open(ctx, { _: [], module: 'orders' });
  const job = gh.s.comments.map((c) => parseBlock(c.body, JOB_MARK)).find(Boolean).data;
  assert.equal(job.kind, 'told');
  assert.deepEqual(job.uses, [{ module: 'dates', entry: 'd' }]);
});

test('open --module copies each waiting notice\'s reasons for its module from the notice comments on the merged pull request', () => {
  // The owner's decision B of 25 Nov 2026: the waiting-work entry names the notice; its reasons are on the merged pull request.
  const root = makeRepo({ ...productFiles(), 'process/modules/orders.md': '- **R1** [met] one\n' });
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  const gh = fakeGitHub();
  converted(gh, ['dates', 'orders']);
  const { ctx } = ctxFor(root, gh);
  const day = { module: 'dates', entry: 'Day', changes: ['bound changed'], lines: ['src/orders/index.mjs:6'], through: null };
  const big = Array.from({ length: 30 }, (_, i) => ({ ...day, entry: `e${i}`, before: { handsBack: 'x'.repeat(3000) }, after: { handsBack: 'y'.repeat(3000) } }));
  writeNotice(gh, 'o/product', 7, 'dates', [['report', [day]], ['orders', big]]);
  writeNotice(gh, 'o/product', 9, 'dates', [['orders', [day]]]);
  assert.ok(gh.s.comments.filter((c) => c.on === 7).length > 1);
  const f = join(root, 'ww.json');
  writeFileSync(f, JSON.stringify({ work: [
    { module: 'orders', kind: 'notice', from: 'dates', merged: 7 },
    { module: 'orders', kind: 'notice', from: 'dates', merged: 8, uses: [{ module: 'dates', entry: 'old' }] },
    { module: 'orders', kind: 'notice', from: 'dates', merged: 9 },
    { module: 'report', kind: 'notice', from: 'dates', merged: 7 },
  ] }));
  stateWrite(ctx, 'waiting-work', { _: [], create: true, from: f });
  branch(ctx, 'job/orders/1');
  open(ctx, { _: [], module: 'orders' });
  const job = gh.s.comments.map((c) => parseBlock(c.body, JOB_MARK)).find(Boolean).data;
  assert.equal(job.kind, 'told');
  assert.deepEqual(job.work, ['notice from dates (pull request 7)', 'notice from dates (pull request 8)', 'notice from dates (pull request 9)']);
  // Every part's reasons of this module, in order; an older entry that carries its reasons, as is; not another module's.
  // Too large whole for one comment, the reasons go in without their before and after (choice 6).
  assert.deepEqual(job.uses, [...big.map(cutReason), { module: 'dates', entry: 'old' }, day]);
  // The notices it carries, so a re-run of notify skips it whatever its state (no repeats).
  assert.deepEqual(job.notices, [{ from: 'dates', merged: 7 }, { from: 'dates', merged: 8 }, { from: 'dates', merged: 9 }]);
  const waiting = parseBlock(gh.s.comments.find((c) => c.body.includes(mark('waiting-work'))).body, mark('waiting-work')).data.work;
  assert.deepEqual(waiting.map((w) => w.module), ['report']);
});

test('open --module of a waiting notice with no reasons on its pull request fails plainly and opens nothing', () => {
  const root = makeRepo({ ...productFiles(), 'process/modules/orders.md': '- **R1** [met] one\n' });
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  const gh = fakeGitHub();
  converted(gh, ['dates', 'orders']);
  const { ctx } = ctxFor(root, gh);
  const f = join(root, 'ww.json');
  writeFileSync(f, JSON.stringify({ work: [{ module: 'orders', kind: 'notice', from: 'dates', merged: 7 }] }));
  stateWrite(ctx, 'waiting-work', { _: [], create: true, from: f });
  branch(ctx, 'job/orders/1');
  assert.throws(() => open(ctx, { _: [], module: 'orders' }), /the notice from dates \(pull request 7\) has no reasons for orders on its pull request; run notify 7 again, then open/);
  assert.equal(gh.s.prs.length, 0);
});

test('open --title opens a draft into the tranche, or into main with --into-main', () => {
  const root = product();
  const gh = fakeGitHub();
  converted(gh, ['dates', 'orders']);
  const { ctx } = ctxFor(root, gh);
  git(['checkout', '-q', '-b', 'work/reqs'], { cwd: root });
  open(ctx, { _: [], title: 'Requirement text' });
  git(['checkout', '-q', '-b', 'work/tranche-end'], { cwd: root });
  open(ctx, { _: [], title: 'Tranche 1', 'into-main': true });
  assert.deepEqual(gh.s.prs.map((p) => [p.head.ref, p.base.ref, p.draft]), [['work/reqs', 'tranche', true], ['work/tranche-end', 'main', true]]);
  assert.throws(() => open(ctx, { _: [], module: 'orders' }), /no branch job\/orders/);
});

// A pass recorded for a pull request's head (tests once, in the job), so that ready marks it.
const passFor = (gh, pr) => gh.addComment('o/product', pr.number, block(TEST_MARK, { commit: pr.head.sha, notice_seq: 0, scope: 'whole module', result: 'pass', passed: 1, failed: 0 }));

test('ready on a conversion job writes the conversion\'s report: places gone by rule, copies, places still outside and what they wait on, time, cost', () => {
  const place = (rule, line, more = {}) => ({ rule, file: 'src/orders/index.mjs', side: 'code', line, mayRefer: ['dates'], ...more });
  const uses = (outside, copies = []) => ({ module: 'orders', providers: ['dates'], uses: [], outside, orderFaults: [], copies });
  // The base, read as `uses` reads it: orders reaches dates' file, which dates' entry names no interface file of, twice (S5).
  const root = makeRepo(productFiles());
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  git(['checkout', '-q', '-b', 'job/orders.2'], { cwd: root });
  commit(root, { 'process/modules/orders.uses.json': uses([place('R1', 3, { waitsOn: 'dates: a reader of its days' })], [{ provider: 'dates', item: 'd', file: 'test/orders/days.json', pointer: '/first' }]) });
  git(['push', '-q', 'origin', 'job/orders.2'], { cwd: root });
  git(['checkout', '-q', 'main'], { cwd: root });
  const gh = fakeGitHub();
  const { ctx, out } = ctxFor(root, gh);
  const pr = gh.createPR('o/product', { head: 'job/orders.2', base: 'tranche', draft: true });
  pr.created_at = '2026-11-20T07:50:00Z';
  gh.addComment('o/product', pr.number, block(JOB_MARK, { module: 'orders', work: ['conversion: bring the module into the coding standard'], kind: 'conversion' }));
  passFor(gh, pr);
  assert.equal(ready(ctx, pr.number), 0);
  const rep = gh.s.comments.map((c) => parseBlock(c.body, CONVERSION_MARK)).find(Boolean).data;
  assert.deepEqual(rep, { converted: { S5: 2 }, copies: ['test/orders/days.json /first dates d'], waits: ['R1 src/orders/index.mjs:3: dates: a reader of its days'], time: '2h 10m', cost: 'unmeasured' });
  assert.match(out.join('\n'), /the conversion's report is written on pull request 1: S5 2; 1 place\(s\) still outside/);
});

test('the conversion report is cut to fit one comment when its waits are too long (fault jurisdictions #7: HTTP 422)', () => {
  const small = { converted: { S5: 1 }, copies: ['a'], waits: ['R1 x:1: y'], time: '0h 1m', cost: 'unmeasured' };
  assert.equal(fitReport(small), small); // fits already: returned unchanged
  // A barely-converted Worker module: thousands of outside places overflow GitHub's 65,536-char comment.
  const waits = Array.from({ length: 5000 }, (_, i) => `R16 src/worker/index.mjs:${i}: workerd SqlStorage row ${i} decoded from the module's own storage`);
  const big = { converted: 'unknown: the base could not be read', copies: [], waits, time: '3h 0m', cost: 'unmeasured' };
  assert.ok(block(CONVERSION_MARK, big).length >= NOTICE_LIMIT); // the unbounded report would be refused
  const fit = fitReport(big);
  assert.ok(block(CONVERSION_MARK, fit).length < NOTICE_LIMIT); // the bounded one fits
  assert.ok(fit.waits.length > 0 && fit.waits.length < waits.length); // kept a prefix, not all, not none
  assert.match(fit.waits_cut, new RegExp(`${waits.length - fit.waits.length} of ${waits.length} left out`)); // full count kept
});

test('ready marks ready and reads it back', () => {
  const gh = fakeGitHub();
  converted(gh, ['dates', 'orders']);
  const { ctx, out } = ctxFor(makeRepo(), gh);
  passFor(gh, gh.createPR('o/product', { head: 'work/x', base: 'tranche', draft: true }));
  ready(ctx, 1);
  assert.match(out.join('\n'), /ready; the required run module-tests has been asked for/);
  const stuck = fakeGitHub({ markReady: () => {} });
  passFor(stuck, stuck.createPR('o/product', { head: 'work/x', base: 'tranche', draft: true }));
  assert.throws(() => ready(ctxFor(makeRepo(), stuck).ctx, 1), /still a draft/);
});

test('ready says plainly where there is nothing to mark: already ready, merged or closed', () => {
  const gh = fakeGitHub();
  converted(gh, ['dates', 'orders']);
  const { ctx, out } = ctxFor(makeRepo(), gh);
  const a = gh.createPR('o/product', { head: 'work/a', base: 'tranche', draft: false });
  gh.s.wfruns.push({ id: 5, name: 'module-tests', head_sha: a.head.sha, status: 'in_progress', conclusion: null, created_at: '1', html_url: 'W5' });
  const merged = gh.createPR('o/product', { head: 'work/b', base: 'tranche', draft: false });
  merged.state = 'closed'; merged.merged_at = '2026-11-25T02:40:00Z';
  const closed = gh.createPR('o/product', { head: 'work/c', base: 'tranche', draft: true });
  closed.state = 'closed';
  assert.equal(ready(ctx, 1), 0);
  assert.equal(ready(ctx, 2), 0);
  assert.equal(ready(ctx, 3), 0);
  const text = out.join('\n');
  assert.match(text, /pull request 1 is ready already; nothing marked \(module-tests on hhhhhhhhhh is in_progress: W5\)/);
  assert.match(text, /pull request 2 is merged; there is nothing to mark ready/);
  assert.match(text, /pull request 3 is closed; there is nothing to mark ready/);
  assert.deepEqual(gh.s.calls, []); // a run on the head, in any state, is left
});

test('ready on a ready pull request whose head has no required run puts it to draft and marks it ready again (civicsmith #2085)', () => {
  const gh = fakeGitHub();
  converted(gh, ['dates', 'orders']);
  const { ctx, out } = ctxFor(makeRepo(), gh);
  const marked = gh.markReady;
  gh.markReady = (slug, n) => { gh.s.calls.push(['ready', n]); marked(slug, n); };
  const pr = gh.createPR('o/product', { head: 'work/a', base: 'tranche', draft: false });
  passFor(gh, pr);
  assert.equal(ready(ctx, pr.number), 0);
  assert.deepEqual(gh.s.calls, [['draft', 1], ['ready', 1]]);
  assert.equal(pr.draft, false);
  assert.match(out.join('\n'), /no module-tests run on hhhhhhhhhh: put pull request 1 to draft and marked it ready again, so GitHub starts module-tests/);
  // merge names `ready` where GitHub expects the required check and none exists on the head
  const refused = fakeGitHub({ mergePR: () => ({ merged: false, message: 'Required status check "module-tests" is expected.' }) });
  converted(refused, ['dates', 'orders']);
  refused.createPR('o/product', { head: 'work/a', base: 'tranche', draft: false });
  assert.throws(() => merge(ctxFor(makeRepo(), refused).ctx, 1), /is expected\.; no module-tests run exists on hhhhhhhhhh: run ready 1, which starts it/);
});

test('merge refused while the required run is in progress prints GitHub\'s words and says to merge once results says passed', () => {
  const refused = fakeGitHub({ mergePR: () => ({ merged: false, message: 'Required status check "module-tests" is in progress.' }) });
  converted(refused, ['dates', 'orders']);
  refused.createPR('o/product', { head: 'work/a', base: 'tranche', draft: false });
  assert.throws(() => merge(ctxFor(makeRepo(), refused).ctx, 1), /is in progress\.; the newest module-tests run on hhhhhhhhhh has not ended \(a pass while it was a draft checked nothing\): run merge 1 again once results 1 says passed/);
});

test('merge refused because another merge moved the base in the same moment asks GitHub once more, and once only (civicsmith, 12 Dec)', () => {
  let asked = 0;
  const gh = fakeGitHub({ mergePR: () => (++asked === 1 ? { merged: false, message: 'Base branch was modified. Review and try the merge again.' } : { merged: true, sha: 'm'.repeat(40) }) });
  converted(gh, ['dates', 'orders']);
  gh.createPR('o/product', { head: 'work/a', base: 'tranche', draft: false });
  const { ctx, out } = ctxFor(makeRepo(), gh);
  assert.equal(merge(ctx, 1), 0);
  assert.equal(asked, 2);
  assert.ok(out.some((l) => /base branch was modified by another merge: asking once more/.test(l)), out.join('\n'));
  let again = 0;
  const still = fakeGitHub({ mergePR: () => { again++; return { merged: false, message: 'Base branch was modified. Review and try the merge again.' }; } });
  converted(still, ['dates', 'orders']);
  still.createPR('o/product', { head: 'work/a', base: 'tranche', draft: false });
  assert.throws(() => merge(ctxFor(makeRepo(), still).ctx, 1), /Base branch was modified/);
  assert.equal(again, 2);
});

// The owner's decision of 11 December 2026: a refusal while the newest required run is in progress waits for it to end (up
// to ten minutes, saying so) and asks once more; the run must still pass, as GitHub's rule.
test('merge refused while the required run is in progress waits for the run to end and asks GitHub once more', () => {
  let asked = 0;
  const gh = fakeGitHub({ mergePR: (slug, n, sha) => {
    asked += 1;
    gh.s.calls.push(['merge', n, sha]);
    return gh.s.wfruns[0].status === 'completed' && gh.s.wfruns[0].conclusion === 'success' ? { merged: true, sha: 'm'.repeat(40) } : { merged: false, message: `Required status check "module-tests" is ${gh.s.wfruns[0].status === 'completed' ? 'failing' : 'in progress'}.` };
  } });
  converted(gh, ['dates', 'orders']);
  const pr = gh.createPR('o/product', { head: 'work/a', base: 'tranche', draft: false });
  const run = { id: 5, name: 'module-tests', head_sha: pr.head.sha, status: 'in_progress', conclusion: null, created_at: '1', html_url: 'W5' };
  gh.s.wfruns.push(run);
  const { ctx, out } = ctxFor(makeRepo(), gh);
  const wait = ctx.wait;
  let waited = 0;
  ctx.wait = (ms) => { wait(ms); waited += ms; if (waited >= 90000) Object.assign(run, { status: 'completed', conclusion: 'success' }); };
  assert.equal(merge(ctx, 1), 0);
  assert.equal(asked, 2);
  const text = out.join('\n');
  assert.match(text, /the newest module-tests run on hhhhhhhhhh is in progress: waiting for it to end \(up to ten minutes\), then asking GitHub once more/);
  assert.match(text, /the newest module-tests run on hhhhhhhhhh has ended \(success\); asking GitHub once more/);
  assert.match(text, /merged pull request 1 into tranche/);
  // A run that fails is not merged: GitHub's second refusal is printed.
  asked = 0; waited = 0;
  Object.assign(run, { status: 'in_progress', conclusion: null });
  const pr2 = gh.createPR('o/product', { head: 'work/b', base: 'tranche', draft: false });
  ctx.wait = (ms) => { wait(ms); waited += ms; if (waited >= 30000) Object.assign(run, { status: 'completed', conclusion: 'failure' }); };
  assert.throws(() => merge(ctx, pr2.number), /GitHub did not merge pull request 2: Required status check "module-tests" is failing\./);
  assert.equal(asked, 2);
  // A run still going after ten minutes: one ask only, and the refusal as before.
  asked = 0; out.length = 0;
  Object.assign(run, { status: 'in_progress', conclusion: null });
  ctx.wait = wait;
  const pr3 = gh.createPR('o/product', { head: 'work/c', base: 'tranche', draft: false });
  assert.throws(() => merge(ctx, pr3.number), /is in progress\.; the newest module-tests run on hhhhhhhhhh has not ended/);
  assert.equal(asked, 1);
  assert.match(out.join('\n'), /has not ended in ten minutes/);
  assert.equal(out.filter((l) => /^\(waited 30 s\)$/.test(l)).length, 20);
});

test('results reads the required run on the head commit', () => {
  const gh = fakeGitHub();
  converted(gh, ['dates', 'orders']);
  const { ctx, out } = ctxFor(makeRepo(), gh);
  const pr = gh.createPR('o/product', { head: 'job/orders/1', base: 'tranche', draft: false });
  results(ctx, 1);
  gh.s.runs.push({ id: 1, sha: pr.head.sha, name: 'module-tests', status: 'completed', conclusion: 'failure', started_at: '1', html_url: 'R1' });
  gh.s.runs.push({ id: 2, sha: pr.head.sha, name: 'module-tests', status: 'completed', conclusion: 'success', started_at: '2', html_url: 'R2' });
  results(ctx, 1);
  gh.s.runs.push({ id: 3, sha: pr.head.sha, name: 'module-tests', status: 'completed', conclusion: 'failure', started_at: '3', html_url: 'R3' });
  gh.s.logs[3] = 'line 1\nnot ok 1 - orders refuses 1000\n';
  results(ctx, 1);
  assert.deepEqual(out.filter((l) => !l.startsWith('test record:')).map((l) => l.split(':')[0]), ['waiting', 'passed', 'failed (failure)', 'line 1\nnot ok 1 - orders refuses 1000']);
});

test('merge obeys the owner\'s hold, waits a minute after the last merge, and merges at the head commit', () => {
  const root = product();
  const gh = fakeGitHub();
  converted(gh, ['dates', 'orders']);
  const { ctx, out } = ctxFor(root, gh);
  const pr = gh.createPR('o/product', { head: 'job/orders/1', base: 'tranche', draft: false });
  const f = join(root, 'n.json');
  writeFileSync(f, JSON.stringify({ notes: [{ kind: 'held-merge', pull_request: 1, written: '2026-11-20T09:00Z', words: 'Instruction: hold orders' }] }));
  stateWrite(ctx, 'standing-notes', { _: [], create: true, from: f });
  assert.equal(merge(ctx, 1), 0);
  assert.deepEqual(gh.s.calls.filter((c) => c[0] === 'merge'), []);
  assert.match(out.join('\n'), /held: the owner holds pull request 1/);
  writeFileSync(f, JSON.stringify({ notes: [{ kind: 'held-merge', pull_request: 1, written: '2026-11-20T09:00Z', ended: 'approved' }] }));
  stateWrite(ctx, 'standing-notes', { _: [], from: f });
  gh.s.prs.push({ number: 50, state: 'closed', merged_at: '2026-11-20T09:59:30Z', head: { ref: 'job/dates/1' }, base: { ref: 'tranche' } });
  assert.equal(merge(ctx, 1), 0);
  assert.deepEqual(gh.s.calls.filter((c) => c[0] === 'merge'), [['merge', 1, pr.head.sha]]);
  assert.match(out.join('\n'), /waiting 30 s since the last merge[\s\S]*merged pull request 1 into tranche/);
});

// The owner's decision of 24 Nov 2026, item 3: a job merges once no job is open among the modules it uses.
function usingProduct() {
  const mod = (name) => ({ name, files: [`src/${name}/`], tests: [`test/${name}/`] });
  const root = makeRepo({
    'process.json': config(),
    'package.json': { name: 'shop', type: 'module', exports: { '.': './src/orders/index.mjs', './tax': './src/tax/index.mjs' } },
    'process/modules/order.txt': 'base\ntax\ndates\npricing\norders\nlate\n',
    'process/modules/base.json': mod('base'),
    'process/modules/tax.json': mod('tax'),
    'process/modules/dates.json': mod('dates'),
    'process/modules/pricing.json': mod('pricing'),
    // pricing imports nothing; its uses file names dates (a use the tool found by another route)
    'process/modules/pricing.uses.json': { module: 'pricing', providers: ['dates'], uses: [], outside: [], orderFaults: [], copies: [] },
    'process/modules/orders.json': mod('orders'),
    'process/modules/late.json': mod('late'),
    'src/base/index.mjs': 'export const b = 1;\n',
    'src/base/legacy.cjs': 'module.exports = 1;\n',
    'src/tax/index.mjs': 'export const t = 1;\n',
    'src/dates/index.mjs': 'export const d = 1;\n',
    // pricing imports nothing; its uses file names dates (a use the import scan cannot see, such as a file read by path)
    'src/pricing/index.mjs': 'export const p = 1;\n',
    'process/modules/pricing.uses.json': { module: 'pricing', providers: ['dates'], outside: [], orderFaults: [], copies: [],
      uses: [{ provider: 'dates', item: 'd', itemKind: 'value', type: 'read', route: 'direct', standard: true, where: [{ file: 'src/pricing/index.mjs', side: 'code', line: 1 }] }] },
    // orders: pricing by import, base by require, tax by the product's own package name in a test, late (later) by import
    'src/orders/index.mjs': "import { p } from '../pricing/index.mjs';\nimport { l } from '../late/index.mjs';\nexport const o = p + l;\n",
    'src/orders/old.mjs': "import { createRequire } from 'node:module';\nconst require = createRequire(import.meta.url);\nexport const x = require('../base/legacy.cjs');\n",
    'test/orders/a.test.mjs': "import { t } from 'shop/tax';\nt;\n",
    'src/late/index.mjs': 'export const l = 1;\n',
  });
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  return root;
}

test('merge of a job waits for an open job of each earlier module it uses DIRECTLY, by its uses file or by import where it has none, not theirs in turn (the Group 1-6 fold, 3e)', () => {
  const root = usingProduct();
  const gh = fakeGitHub();
  converted(gh, ['dates', 'orders']);
  const { ctx, out } = ctxFor(root, gh);
  const jobs = Object.fromEntries(['base', 'tax', 'dates', 'pricing', 'late', 'orders'].map((m) => [m, gh.createPR('o/product', { head: `job/${m}.1`, base: 'tranche', draft: false })]));
  const n = jobs.orders.number;
  assert.equal(merge(ctx, n), 0);
  // orders uses base (require), tax (test import) and pricing (import) directly; dates only through pricing, so it does
  // not hold orders' merge (the transitive wait is dropped — the notice carries any ripple after pricing merges).
  assert.deepEqual(out.filter((l) => l.startsWith('waits for')), [
    `waits for base (pull request ${jobs.base.number})`, `waits for tax (pull request ${jobs.tax.number})`,
    `waits for pricing (pull request ${jobs.pricing.number})`]);
  assert.match(out.at(-1), new RegExp(`pull request ${n} not merged`));
  assert.deepEqual(gh.s.calls.filter((c) => c[0] === 'merge'), []);
  // A blocked direct provider holds no one; pricing blocked leaves only base and tax, and dates (reached only through
  // pricing) is never waited on.
  gh.addComment('o/product', jobs.pricing.number, block(RECORD_MARK, { blocked: { by: 'dates', why: 'dates refuses a leap day' } }));
  out.length = 0;
  merge(ctx, n);
  assert.deepEqual(out.filter((l) => l.startsWith('waits for')).map((l) => l.split(' ')[2]), ['base', 'tax']);
  // Once base and tax have merged or closed, it merges: pricing is blocked (holds no one) and late is later in the order.
  for (const m of ['base', 'tax']) jobs[m].state = 'closed';
  out.length = 0;
  assert.equal(merge(ctx, n), 0);
  assert.deepEqual(gh.s.calls.filter((c) => c[0] === 'merge'), [['merge', n, jobs.orders.head.sha]]);
  assert.match(out.join('\n'), new RegExp(`merged pull request ${n} into tranche`));
});

test('merge of a job waits for a module its head newly imports, though the tranche does not show the use', () => {
  const root = usingProduct();
  const gh = fakeGitHub();
  converted(gh, ['dates', 'orders']);
  const { ctx, out } = ctxFor(root, gh);
  // The job's branch adds an import of dates to late, on its head commit only.
  git(['checkout', '-q', '-b', 'job/late.1'], { cwd: root });
  commit(root, { 'src/late/index.mjs': "import { d } from '../dates/index.mjs';\nexport const l = d;\n" });
  git(['push', '-q', 'origin', 'job/late.1'], { cwd: root });
  git(['checkout', '-q', 'main'], { cwd: root });
  const dates = gh.createPR('o/product', { head: 'job/dates.1', base: 'tranche', draft: false });
  const late = gh.createPR('o/product', { head: 'job/late.1', base: 'tranche', draft: false });
  assert.equal(merge(ctx, late.number), 0);
  assert.deepEqual(out.filter((l) => l.startsWith('waits for')), [`waits for dates (pull request ${dates.number})`]);
  assert.deepEqual(gh.s.calls.filter((c) => c[0] === 'merge'), []);
});

test('merge of a job refuses when a notice reached it after its tests ran', () => {
  const root = product();
  const gh = fakeGitHub();
  converted(gh, ['dates', 'orders']);
  const { ctx } = ctxFor(root, gh);
  const pr = gh.createPR('o/product', { head: 'job/orders.1', base: 'tranche', draft: false });
  gh.addComment('o/product', pr.number, block(JOB_MARK, { module: 'orders', work: ['R2', 'notice from dates (pull request 4)'], kind: 'ordinary', notice_seq: 1, notices: [{ from: 'dates', merged: 4 }] }));
  const rec = gh.addComment('o/product', pr.number, block(TEST_MARK, { commit: pr.head.sha, notice_seq: 0, result: 'pass' }));
  assert.throws(() => merge(ctx, pr.number), /a notice reached orders's job after its tests ran; it must run p4 test again/);
  assert.deepEqual(gh.s.calls.filter((c) => c[0] === 'merge'), []);
  gh.editComment('o/product', rec.id, block(TEST_MARK, { commit: pr.head.sha, notice_seq: 1, result: 'pass' }));
  assert.equal(merge(ctx, pr.number), 0);
  assert.deepEqual(gh.s.calls.filter((c) => c[0] === 'merge'), [['merge', pr.number, pr.head.sha]]);
});

// civicsmith, 12 Dec (contradiction, pull request 2412): notify wrote a notice into the job's block while merge waited after
// its notice-count check, and GitHub merged the job. merge reads the job's notices again after every wait, and once merged,
// puts a notice its tests did not answer back into waiting work, as close does.
function racedJob() {
  const root = product();
  const gh = fakeGitHub();
  converted(gh, ['dates', 'orders']);
  const { ctx, out } = ctxFor(root, gh);
  const f = join(root, 'ww.json');
  writeFileSync(f, JSON.stringify({ work: [] }));
  stateWrite(ctx, 'waiting-work', { _: [], create: true, from: f });
  const pr = gh.createPR('o/product', { head: 'job/orders.1', base: 'tranche', draft: false });
  const jb = gh.addComment('o/product', pr.number, block(JOB_MARK, { module: 'orders', work: ['R2', 'notice from dates (pull request 4)'], kind: 'ordinary', notice_seq: 1, notices: [{ from: 'dates', merged: 4 }] }));
  gh.addComment('o/product', pr.number, block(TEST_MARK, { commit: pr.head.sha, notice_seq: 1, result: 'pass' }));
  // notify's write of the notice of merge 9 into the block, as toOpenJobs makes it
  const notice = () => gh.editComment('o/product', jb.id, block(JOB_MARK, { module: 'orders', work: ['R2', 'notice from dates (pull request 4)', 'notice from tax (pull request 9)'], kind: 'ordinary', notice_seq: 2, notices: [{ from: 'dates', merged: 4 }, { from: 'tax', merged: 9 }] }));
  const ww = () => parseBlock(gh.s.comments.find((c) => c.body.includes(mark('waiting-work'))).body, mark('waiting-work')).data.work || [];
  return { gh, ctx, out, pr, notice, ww };
}

test('merge reads the job\'s notices again after its waits: a notice that reached the job while it waited for the merge rate holds it', () => {
  const { gh, ctx, out, pr, notice, ww } = racedJob();
  gh.s.prs.push({ number: 50, state: 'closed', merged_at: '2026-11-20T09:59:30Z', head: { ref: 'job/dates/1' }, base: { ref: 'tranche' } });
  const wait = ctx.wait;
  ctx.wait = (ms) => { wait(ms); notice(); };
  assert.throws(() => merge(ctx, pr.number), /a notice reached orders's job after its tests ran; it must run p4 test again/);
  assert.match(out.join('\n'), /waiting 30 s since the last merge/);
  assert.deepEqual(gh.s.calls.filter((c) => c[0] === 'merge'), [], 'GitHub is not asked');
  assert.deepEqual(ww(), []);
});

test('merge puts back a notice that reached the job after its last read, before GitHub merged it: it waits for the module\'s next job', () => {
  const { gh, ctx, out, pr, notice, ww } = racedJob();
  // the write lands after merge's last read (the client's waits are over) and before GitHub merges
  gh.mergePR = (slug, n, sha, title, before) => { before?.(); notice(); gh.s.calls.push(['merge', n, sha]); return { merged: true, sha: 'm'.repeat(40) }; };
  assert.equal(merge(ctx, pr.number), 0);
  assert.deepEqual(gh.s.calls.filter((c) => c[0] === 'merge'), [['merge', pr.number, pr.head.sha]]);
  // the notice the tests answered (merge 4, at count 1) stays answered; merge 9's (count 2) goes back
  assert.deepEqual(ww().map((w) => [w.module, w.kind, w.from, w.merged]), [['orders', 'notice', 'tax', 9]]);
  assert.match(out.join('\n'), /merged pull request \d+ into tranche[\s\S]*waiting work: orders \(notice from tax, pull request 9\); pull request \d+ merged with tests that did not answer them, so they wait for orders's next job/);
  // a run again of merge, the pull request merged, rewrites the same entry
  Object.assign(pr, { state: 'closed', merged_at: '2026-11-20T10:01:00Z', merge_commit_sha: 'm'.repeat(40) });
  assert.equal(merge(ctx, pr.number), 0);
  assert.deepEqual(ww().map((w) => [w.module, w.from, w.merged]), [['orders', 'tax', 9]]);
});

test('merge prints GitHub\'s refusal', () => {
  const gh = fakeGitHub({ mergePR: () => ({ message: 'Required status check "module-tests" is expected.' }) });
  const { ctx } = ctxFor(product(), gh);
  gh.createPR('o/product', { head: 'job/orders/1', base: 'tranche', draft: false });
  assert.throws(() => merge(ctx, 1), /Required status check "module-tests" is expected/);
});

test('with no process.json, branch and open take --into, so a first pull request needs no config written first', () => {
  const root = makeRepo();
  git(['push', '-q', 'origin', 'main:refs/heads/p4-tranche'], { cwd: root });
  commit(root, { 'x.txt': 'later on main\n' });
  git(['push', '-q', 'origin', 'main'], { cwd: root });
  const gh = fakeGitHub();
  converted(gh, ['dates', 'orders']);
  const { ctx } = ctxFor(root, gh);
  branch(ctx, 'work/first-content', 'p4-tranche');
  assert.equal(git(['rev-parse', `${remote(root, 'work/first-content')}^`], { cwd: root }), remote(root, 'p4-tranche'));
  git(['checkout', '-q', '-b', 'work/first-content'], { cwd: root });
  open(ctx, { _: [], title: 'First content', into: 'p4-tranche' });
  assert.equal(gh.s.prs[0].base.ref, 'p4-tranche');
  assert.throws(() => branch(ctx, 'work/y', true), /--into <branch>/);
});

test('results passes over a run cancelled by a newer one', () => {
  const gh = fakeGitHub();
  converted(gh, ['dates', 'orders']);
  const { ctx, out } = ctxFor(makeRepo(), gh);
  const pr = gh.createPR('o/product', { head: 'job/orders/1', base: 'tranche', draft: false });
  gh.s.runs.push({ id: 1, sha: pr.head.sha, name: 'module-tests', status: 'completed', conclusion: 'success', started_at: '1', html_url: 'R1' });
  gh.s.runs.push({ id: 2, sha: pr.head.sha, name: 'module-tests', status: 'completed', conclusion: 'cancelled', started_at: '2', html_url: 'R2' });
  results(ctx, 1);
  assert.match(out.join('\n'), /^test record: does not stand: no test record; run p4 test\npassed: .*R1$/);
});

test('results says waiting, not failed, when the only run on the head was cancelled by the newer one (fault k)', () => {
  const gh = fakeGitHub();
  converted(gh, ['dates', 'orders']);
  const { ctx, out } = ctxFor(makeRepo(), gh);
  const pr = gh.createPR('o/product', { head: 'job/orders/1', base: 'tranche', draft: false });
  gh.s.runs.push({ id: 2, sha: pr.head.sha, name: 'module-tests', status: 'completed', conclusion: 'cancelled', started_at: '2', html_url: 'R2' });
  results(ctx, 1);
  assert.match(out.join('\n'), /\nwaiting: .*no run that was not cancelled yet/);
  assert.doesNotMatch(out.join('\n'), /failed/);
});

test('push --blocked records two blocking modules, repeated or with a comma (fault n)', () => {
  const root = product();
  const gh = fakeGitHub();
  converted(gh, ['dates', 'orders']);
  const { ctx } = ctxFor(root, gh);
  git(['checkout', '-q', '-b', 'job/orders/1'], { cwd: root });
  gh.createPR('o/product', { head: 'job/orders/1', base: 'tranche', draft: true });
  push(ctx, { _: ['both refuse a leap day'], blocked: ['dates', 'pricing'] });
  let recs = gh.s.comments.map((c) => parseBlock(c.body, RECORD_MARK)).filter(Boolean);
  assert.deepEqual(recs.map((r) => noAt(r.data)), [{ blocked: { by: ['dates', 'pricing'], why: 'both refuse a leap day' } }]);
  push(ctx, { _: ['still'], blocked: 'dates,pricing' });
  recs = gh.s.comments.map((c) => parseBlock(c.body, RECORD_MARK)).filter(Boolean);
  assert.deepEqual(recs[0].data.blocked.by, ['dates', 'pricing']);
  assert.throws(() => push(ctx, { _: ['x'], blocked: ['dates', true] }), /--blocked <module>/);
  assert.throws(() => push(ctx, { _: ['x'], blocked: 'Dates!' }), /not a module's name/);
});

test('a job branch is made beside an old flat job/<module> branch, and open finds the newest of either form', () => {
  // civicsmith (23 Nov 2026): a product kept job/<module> branches from an earlier process, and GitHub cannot hold
  // job/<module>/<n> beside one ("directory file conflict"). job/<module>.<n> is a flat name beside it.
  const root = product();
  const gh = fakeGitHub();
  converted(gh, ['dates', 'orders']);
  const { ctx } = ctxFor(root, gh);
  const f = join(root, 'ww.json');
  writeFileSync(f, JSON.stringify({ work: [] }));
  stateWrite(ctx, 'waiting-work', { _: [], create: true, from: f });
  git(['push', '-q', 'origin', 'main:refs/heads/job/orders'], { cwd: root });
  git(['push', '-q', 'origin', 'main:refs/heads/job/dates/3'], { cwd: root });
  assert.equal(branch(ctx, 'job/orders.1'), 0);
  assert.ok(remote(root, 'job/orders.1'));
  assert.ok(remote(root, 'job/orders'));
  assert.equal(open(ctx, { _: [], module: 'orders' }), 0);
  assert.equal(gh.s.prs[0].head.ref, 'job/orders.1');
  assert.equal(gh.s.prs[0].title, 'orders: job 1');
  assert.equal(open(ctx, { _: [], module: 'dates' }), 0);
  assert.equal(gh.s.prs[1].head.ref, 'job/dates/3');
  assert.throws(() => open(ctx, { _: [], module: 'pricing' }), /no branch job\/pricing\.<n>/);
});

test('open works from a detached checkout (fault o)', () => {
  const root = product();
  const gh = fakeGitHub();
  converted(gh, ['dates', 'orders']);
  const { ctx, out } = ctxFor(root, gh);
  git(['checkout', '-q', '--detach'], { cwd: root });
  open(ctx, { _: [], title: 'Requirement text', branch: 'work/req' });
  assert.equal(gh.s.prs[0].head.ref, 'work/req');
  assert.throws(() => open(ctx, { _: [], title: 'No branch' }), /detached; name the branch with --branch/);
  assert.match(out.join('\n'), /pull request 1/);
});

test('latest-version prints the newest main commit of the process repository', () => {
  // a stand-in process repository: a repo with a bare origin whose main tip is known
  const proc = makeRepo({ 'README.md': 'process\n' });
  const bare = git(['remote', 'get-url', 'origin'], { cwd: proc });
  const tip = git(['rev-parse', 'HEAD'], { cwd: proc });
  const root = product();
  write(root, { 'process.json': config({ process: { repository: bare, version: '4.0.0', commit: 'a'.repeat(40) } }) });
  const { ctx, out } = ctxFor(root, fakeGitHub());
  assert.equal(latestVersion(ctx), 0);
  assert.equal(out[0], tip);
  assert.match(out[1], /newer than the pinned a{40}/);
  // when the pin already equals latest, it says so
  write(root, { 'process.json': config({ process: { repository: bare, version: '4.0.0', commit: tip } }) });
  const second = ctxFor(root, fakeGitHub());
  assert.equal(latestVersion(second.ctx), 0);
  assert.equal(second.out[1], 'already the pinned version');
});

test('push --same records, on the pull request, an item whose domain and range are the same, with its line; --meaning and --same pair with their own lines', () => {
  const root = product();
  const gh = fakeGitHub();
  converted(gh, ['dates', 'orders']);
  const { ctx, out } = ctxFor(root, gh);
  git(['checkout', '-q', '-b', 'job/orders/1'], { cwd: root });
  gh.createPR('o/product', { head: 'job/orders/1', base: 'tranche', draft: true });
  push(ctx, parseArgs(['--same', 'total', 'an equivalent rewrite of the sum', '--meaning', 'parseDay', 'a day; a day and a time']));
  push(ctx, parseArgs(['--same', 'tax', 'a computed fact wider than the change']));
  // as p4.mjs hands it on: the command's own word taken off the words given
  const viaMain = parseArgs(['push', '--same', 'fee', 'the same fee, computed once']);
  viaMain._ = viaMain._.slice(1);
  push(ctx, viaMain);
  assert.equal(push(ctx, Object.assign(parseArgs(['push']), { _: [] })), 0);
  const data = gh.s.comments.map((c) => parseBlock(c.body, MEANING_MARK)).filter(Boolean).map((r) => r.data);
  assert.deepEqual(data, [{ meaning: [{ item: 'parseDay', line: 'a day; a day and a time' }],
    same: [{ item: 'total', why: 'an equivalent rewrite of the sum' }, { item: 'tax', why: 'a computed fact wider than the change' }, { item: 'fee', why: 'the same fee, computed once' }] }]);
  assert.match(out.join('\n'), /recorded on pull request 1: total keeps its domain and range \(an equivalent rewrite of the sum\); it tells no one/);
  assert.throws(() => push(ctx, parseArgs(['--same', 'total'])), /say --same <item> "<why its domain and range are the same>"/);
  assert.throws(() => push(ctx, parseArgs(['--same', 'total', 'why', 'stray'])), /no flag takes/);
});

test('push --notice-nothing records that the notices that reached an open job need no change: its pass stands for them', () => {
  const root = product();
  const gh = fakeGitHub();
  converted(gh, ['dates', 'orders']);
  const { ctx, out } = ctxFor(root, gh);
  git(['checkout', '-q', '-b', 'job/orders/1'], { cwd: root });
  const pr = gh.createPR('o/product', { head: 'job/orders/1', base: 'tranche', draft: true });
  gh.addComment('o/product', pr.number, block(JOB_MARK, { module: 'orders', work: ['notice from dates (pull request 4)'], kind: 'ordinary', notice_seq: 1 }));
  push(ctx, parseArgs(['--blocked', 'dates', 'dates refuses a leap day']));
  push(ctx, parseArgs(['--notice-nothing', 'orders reads no day the notice names']));
  const rec = gh.s.comments.map((c) => parseBlock(c.body, RECORD_MARK)).find(Boolean).data;
  assert.deepEqual(noAt(rec), { blocked: { by: 'dates', why: 'dates refuses a leap day' }, notice_needs_no_change: { notice_seq: 1, why: 'orders reads no day the notice names' } });
  // a later flag keeps it
  push(ctx, parseArgs(['--unblocked', 'ARCH ended the block']));
  assert.deepEqual(gh.s.comments.map((c) => parseBlock(c.body, RECORD_MARK)).find(Boolean).data, { notice_needs_no_change: { notice_seq: 1, why: 'orders reads no day the notice names' }, unblocked: 'ARCH ended the block' });
  // one writer for each record: the job block is ARCH's, and the job's session never writes it
  const jb = gh.s.comments.map((c) => parseBlock(c.body, JOB_MARK)).find(Boolean).data;
  assert.deepEqual(jb, { module: 'orders', work: ['notice from dates (pull request 4)'], kind: 'ordinary', notice_seq: 1 });
  const jobRecord = gh.s.comments.map((c) => parseBlock(c.body, RECORD_MARK)).find(Boolean).data;
  // the pass recorded before the notice stands for it, read from the job's record; a later notice does not
  const record = { commit: 'a'.repeat(40), notice_seq: 0, result: 'pass', passed: 1, scope: 'whole module' };
  assert.equal(recordStands(record, 'a'.repeat(40), jb, { jobRecord }).ok, true);
  assert.equal(recordStands(record, 'a'.repeat(40), jb).ok, false);
  assert.equal(recordStands(record, 'a'.repeat(40), { ...jb, notice_seq: 2 }, { jobRecord }).ok, false);
  assert.match(out.join('\n'), /need no change \(orders reads no day the notice names\); its recorded pass stands for them/);
  assert.throws(() => push(ctx, parseArgs(['--notice-nothing'])), /say --notice-nothing "<why>"/);
  assert.throws(() => push(ctx, parseArgs(['--notice', '1'])), /only with --notice-nothing/);
});

test('push --notice-nothing answers only the notices up to the count the job names, or the block\'s count as it records; a notice that arrives later is not answered', () => {
  const root = product();
  const gh = fakeGitHub();
  converted(gh, ['dates', 'orders']);
  const { ctx, out } = ctxFor(root, gh);
  git(['checkout', '-q', '-b', 'job/orders/1'], { cwd: root });
  const pr = gh.createPR('o/product', { head: 'job/orders/1', base: 'tranche', draft: true });
  gh.addComment('o/product', pr.number, block(JOB_MARK, { module: 'orders', work: ['notice from dates (pull request 4)', 'notice from money (pull request 5)'], kind: 'ordinary', notice_seq: 2 }));
  // the job read its block when it held one notice; notify has added a second since: the job answers the first only
  push(ctx, parseArgs(['--notice-nothing', 'orders reads no day', '--notice', '1']));
  const jobRecord = () => gh.s.comments.map((x) => parseBlock(x.body, RECORD_MARK)).find(Boolean).data;
  assert.deepEqual(jobRecord().notice_needs_no_change, { notice_seq: 1, why: 'orders reads no day' });
  assert.match(out.join('\n'), /to notice 1, need no change \(orders reads no day\); its recorded pass stands for them; notice\(s\) 2 to 2 still need the job's answer/);
  const jb = gh.s.comments.map((x) => parseBlock(x.body, JOB_MARK)).find(Boolean).data;
  assert.equal(jb.notice_needs_no_change, undefined);
  const record = { commit: 'a'.repeat(40), notice_seq: 0, result: 'pass', passed: 1, scope: 'whole module' };
  assert.equal(recordStands(record, 'a'.repeat(40), jb, { jobRecord: jobRecord() }).ok, false);
  assert.equal(noticeAfterTests(record, jb, jobRecord()), true);
  assert.throws(() => push(ctx, parseArgs(['--notice-nothing', 'x', '--notice', '3'])), /counts 2 notice\(s\); there is no notice 3/);
  assert.throws(() => push(ctx, parseArgs(['--notice-nothing', 'x', '--notice', 'two'])), /say --notice <n>/);
  // named nothing: the block's count as it records, and a notice notify adds after that is not answered
  push(ctx, parseArgs(['--notice-nothing', 'orders reads no money either']));
  assert.deepEqual(jobRecord().notice_needs_no_change, { notice_seq: 2, why: 'orders reads no money either' });
  assert.equal(recordStands(record, 'a'.repeat(40), jb, { jobRecord: jobRecord() }).ok, true);
  assert.equal(recordStands(record, 'a'.repeat(40), { ...jb, notice_seq: 3 }, { jobRecord: jobRecord() }).ok, false);
});

test('a test record stands for a later head that differs from its commit only in the process version process.json names (a version move); any other config change does not', () => {
  const root = product();
  git(['checkout', '-q', '-b', 'job/orders/1'], { cwd: root });
  const tested = git(['rev-parse', 'HEAD'], { cwd: root });
  const cfg = JSON.parse(git(['show', 'HEAD:process.json'], { cwd: root }));
  commit(root, { 'process.json': { ...cfg, process: { ...cfg.process, commit: 'b'.repeat(40), version: '4.0.1' } } }, 'version move');
  const moved = git(['rev-parse', 'HEAD'], { cwd: root });
  commit(root, { 'process.json': { ...cfg, process: { ...cfg.process, commit: 'b'.repeat(40), version: '4.0.1' }, node: '24' } }, 'another setting');
  const other = git(['rev-parse', 'HEAD'], { cwd: root });
  const only = usesOnly(root, 'job/orders/1');
  assert.equal(only(tested, moved), true);
  assert.equal(only(tested, other), false);
  const record = { commit: tested, notice_seq: 0, result: 'pass', passed: 1, scope: 'whole module' };
  assert.equal(recordStands(record, moved, null, { usesOnly: only }).ok, true);
});

test('a test record stands for a later head that differs from its commit only in the module\'s uses file; scope nothing needs none once the notices need no change', () => {
  const root = product();
  git(['checkout', '-q', '-b', 'job/orders/1'], { cwd: root });
  const tested = git(['rev-parse', 'HEAD'], { cwd: root });
  commit(root, { 'process/modules/orders.uses.json': { module: 'orders', providers: [], uses: [] } }, 'uses file');
  const usesHead = git(['rev-parse', 'HEAD'], { cwd: root });
  commit(root, { 'src/orders/index.mjs': 'export const o = 2;\n' }, 'code');
  const codeHead = git(['rev-parse', 'HEAD'], { cwd: root });
  const record = { commit: tested, notice_seq: 0, result: 'pass', passed: 1, scope: 'whole module' };
  const only = usesOnly(root, 'job/orders/1');
  assert.equal(only(tested, usesHead), true);
  assert.equal(only(tested, codeHead), false);
  assert.equal(usesOnly(root, 'job/dates/1')(tested, usesHead), false);
  assert.match(recordStands(record, usesHead, null, { usesOnly: only }).why, /differs only in the module's uses file/);
  assert.equal(recordStands(record, codeHead, null, { usesOnly: only }).ok, false);
  const nothing = { scope: 'nothing', why: "no changed file is under a module's code or tests" };
  assert.equal(recordNeed(nothing, { notice_seq: 1 }).needed, true);
  assert.equal(recordNeed(nothing, { notice_seq: 1 }, { notice_needs_no_change: { notice_seq: 1, why: 'x' } }).needed, false);
  // the job block's copy is not read: only the job's record, which the job alone writes
  assert.equal(recordNeed(nothing, { notice_seq: 1, notice_needs_no_change: { notice_seq: 1, why: 'x' } }).needed, true);
  assert.equal(noticeAfterTests({ notice_seq: 0 }, { notice_seq: 2 }, { notice_needs_no_change: { notice_seq: 1 } }), true);
  // a record's count above the block's (the store counts the job's notices; the required run reads the block alone) answers
  // every notice that block counts
  assert.equal(recordNeed(nothing, { notice_seq: 2 }, { notice_needs_no_change: { notice_seq: 3, why: 'x' } }).needed, false);
  assert.equal(noticeAfterTests({ notice_seq: 0 }, { notice_seq: 4 }, { notice_needs_no_change: { notice_seq: 3 } }), true);
  // a told job: its test record, or its record that it found nothing to change
  assert.equal(recordNeed(nothing, { kind: 'told' }).needed, true);
  assert.match(recordNeed(nothing, { kind: 'told' }, { nothing_to_change: 'nothing reaches orders' }).why, /found nothing to change \(nothing reaches orders\)/);
  assert.equal(recordNeed(nothing, { kind: 'told' }, { nothing_to_change: 'nothing reaches orders' }).needed, false);
});

test('the notices a job\'s tests did not answer: each counted above the test record and the job\'s record, by its own count or its place', () => {
  const n = (from, merged, x = {}) => ({ from, merged, ...x });
  // open wrote a (count 0 or less); b and c reached it after, counts 1 and 2 by their places
  const jb = { work: ['notice from p (pull request 1)'], notice_seq: 2, notices: [n('a', 2), n('b', 3), n('c', 4)] };
  const names = (l) => l.map((x) => x.from);
  assert.deepEqual(names(noticesUnanswered({ notice_seq: 0 }, jb)), ['b', 'c']);
  assert.deepEqual(names(noticesUnanswered({ notice_seq: 1 }, jb)), ['c']);
  assert.deepEqual(noticesUnanswered({ notice_seq: 2 }, jb), []);
  assert.deepEqual(names(noticesUnanswered(null, jb, { notice_needs_no_change: { notice_seq: 1 } })), ['c']);
  assert.deepEqual(noticesUnanswered(null, jb, { notice_needs_no_change: { notice_seq: 2 } }), []);
  // a work line of a block from before `notices` is the oldest; an entry that names its count (reasons rewritten) is read by it
  assert.deepEqual(jobNotices(jb).map((x) => x.from), ['p', 'a', 'b', 'c']);
  const rewritten = { ...jb, notice_seq: 3, notices: [n('a', 2, { seq: 3 }), n('b', 3), n('c', 4)] };
  assert.deepEqual(names(noticesUnanswered({ notice_seq: 2 }, rewritten)), ['a', 'c']);
});

test('close --nothing-to-change: where the tool rewrites the module\'s uses file, it pushes it and marks the pull request ready with no test; otherwise it closes unmerged', () => {
  const root = product();
  git(['checkout', '-q', '-b', 'job/orders/2', 'origin/tranche'], { cwd: root });
  git(['push', '-q', 'origin', 'job/orders/2'], { cwd: root });
  const gh = fakeGitHub();
  converted(gh, ['dates', 'orders']);
  const { ctx, out } = ctxFor(root, gh);
  const pr = gh.createPR('o/product', { head: 'job/orders/2', base: 'tranche', draft: true });
  pr.head.sha = git(['rev-parse', 'HEAD'], { cwd: root });
  gh.addComment('o/product', pr.number, block(JOB_MARK, { module: 'orders', work: ['notice from dates (pull request 4)'], kind: 'told', notice_seq: 1 }));
  assert.equal(close(ctx, pr.number, { _: [], 'nothing-to-change': 'orders uses nothing the notice names' }), 0);
  const text = out.join('\n');
  assert.match(text, /wrote process\/modules\/orders\.uses\.json/);
  assert.match(text, /the uses file of orders differs from tranche's: pull request 1 merges, with no test/);
  assert.match(text, /no test record needed: scope nothing/);
  assert.equal(pr.state, 'open');
  assert.equal(pr.draft, false);
  assert.notEqual(remote(root, 'job/orders/2'), pr.head.sha);
  const rec = gh.s.comments.map((c) => parseBlock(c.body, RECORD_MARK)).find(Boolean).data;
  assert.deepEqual(rec, { nothing_to_change: 'orders uses nothing the notice names', notice_needs_no_change: { notice_seq: 1, why: 'orders uses nothing the notice names' } });
  // a job whose branch holds no change to its uses file is closed unmerged
  git(['checkout', '-q', 'main'], { cwd: root });
  git(['push', '-q', 'origin', 'origin/tranche:refs/heads/job/dates/3'], { cwd: root });
  const other = gh.createPR('o/product', { head: 'job/dates/3', base: 'tranche', draft: true });
  close(ctx, other.number, { _: [], 'nothing-to-change': 'nothing reaches dates' });
  assert.equal(other.state, 'closed');
  assert.match(out.join('\n'), /closed pull request 2 unmerged/);
});

// Choice 6: a starting job's block is kept under the size of one comment, as notify keeps a running job's, and a job's
// pull request that opened while GitHub refused its block gets its block at the next open.
const limited = () => fakeGitHub({
  addComment(slug, n, body) {
    if (body.length > 65536) throw new Fail('GitHub refused: gh: Validation Failed (HTTP 422); Body is too long (maximum is 65536 characters)');
    const c = { id: this.s.nextComment++, on: n, body }; this.s.comments.push(c); return c;
  },
});

test('open --module keeps a starting job\'s block to one comment: before and after first, then the reasons spill into further comments (rule 4)', () => {
  const root = makeRepo({ ...productFiles(), 'process/modules/orders.md': '- **R1** [met] one\n' });
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  const gh = limited();
  converted(gh, ['dates', 'orders']);
  const { ctx } = ctxFor(root, gh);
  const r = (i, size) => ({ module: 'dates', entry: `e${i}`, changes: ['bound changed'], lines: [`src/orders/index.mjs:${i}`, 'z'.repeat(size)], through: null, before: { handsBack: 'x'.repeat(2000) }, after: { handsBack: 'y'.repeat(2000) } });
  // Notice 7: small reasons that fit once cut; notice 8: reasons too large even cut (their lines alone pass the limit).
  writeNotice(gh, 'o/product', 7, 'dates', [['orders', Array.from({ length: 30 }, (_, i) => r(i, 10))]]);
  writeNotice(gh, 'o/product', 8, 'dates', [['orders', Array.from({ length: 20 }, (_, i) => r(i, 3000))]]);
  const f = join(root, 'ww.json');
  writeFileSync(f, JSON.stringify({ work: [{ module: 'orders', kind: 'notice', from: 'dates', merged: 7 }, { module: 'orders', kind: 'notice', from: 'dates', merged: 8 }] }));
  stateWrite(ctx, 'waiting-work', { _: [], create: true, from: f });
  branch(ctx, 'job/orders/1');
  assert.equal(open(ctx, { _: [], module: 'orders' }), 0);
  const c = gh.s.comments.find((x) => parseBlock(x.body, JOB_MARK));
  // every comment on the job's pull request stays under one comment's size; the block names its further parts
  const mine = gh.s.comments.filter((x) => x.on === c.on);
  assert.ok(mine.every((x) => x.body.length < 60000));
  const head = parseBlock(c.body, JOB_MARK).data;
  const parts = mine.filter((x) => parseBlock(x.body, USES_MARK));
  assert.ok(head.uses_parts >= 1);
  assert.equal(parts.length, head.uses_parts);
  // read back as one: all 50 reasons, cut, in order — none collapsed to the whole module's tests (the 29 Nov fold, rule 4)
  const job = jobBlockOf(mine).data;
  assert.equal(job.uses.length, 50);
  assert.ok(job.uses.every((u) => u.before === undefined && /left out/.test(u.cut) && !u.whole));
  assert.deepEqual(job.uses.map((u) => u.lines[0]), [...Array.from({ length: 30 }, (_, i) => `src/orders/index.mjs:${i}`), ...Array.from({ length: 20 }, (_, i) => `src/orders/index.mjs:${i}`)]);
  assert.equal(job.uses_parts, undefined);
  assert.deepEqual(job.notices, [{ from: 'dates', merged: 7 }, { from: 'dates', merged: 8 }]);
});

test('open --module gives a job\'s pull request that has no block its block, and opens no second pull request', () => {
  const root = makeRepo({ ...productFiles(), 'process/modules/orders.md': '- **R1** [met] one\n' });
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  const gh = fakeGitHub();
  converted(gh, ['dates', 'orders']);
  const { ctx } = ctxFor(root, gh);
  writeNotice(gh, 'o/product', 7, 'dates', [['orders', [{ module: 'dates', entry: 'Day', changes: ['bound changed'], lines: ['src/orders/index.mjs:6'], through: null }]]]);
  const f = join(root, 'ww.json');
  writeFileSync(f, JSON.stringify({ work: [{ module: 'orders', kind: 'notice', from: 'dates', merged: 7 }] }));
  stateWrite(ctx, 'waiting-work', { _: [], create: true, from: f });
  branch(ctx, 'job/orders/1');
  // As on civicsmith (filings, 1669): the pull request opened, and GitHub refused its block.
  const pr = gh.createPR('o/product', { head: 'job/orders/1', base: 'tranche', draft: true });
  assert.equal(open(ctx, { _: [], module: 'orders' }), 0);
  assert.equal(gh.s.prs.length, 1);
  const blocks = gh.s.comments.filter((c) => c.on === pr.number && parseBlock(c.body, JOB_MARK));
  assert.equal(blocks.length, 1);
  assert.deepEqual(parseBlock(blocks[0].body, JOB_MARK).data.notices, [{ from: 'dates', merged: 7 }]);
  // Its notice has left waiting work; a second open only prints the block.
  assert.deepEqual(parseBlock(gh.s.comments.find((c) => c.body.includes(mark('waiting-work'))).body, mark('waiting-work')).data.work, []);
  open(ctx, { _: [], module: 'orders' });
  assert.equal(gh.s.comments.filter((c) => c.on === pr.number && parseBlock(c.body, JOB_MARK)).length, 1);
});

test('state write refuses a handover over 8,000 bytes, its JSON and words together, naming the size; other records are not capped', () => {
  const root = makeRepo();
  const gh = fakeGitHub();
  const { ctx, out } = ctxFor(root, gh);
  const f = join(root, 'h.txt');
  const json = JSON.stringify({ written: '2026-12-04T10:00Z' });
  writeFileSync(f, `${json}\n${'w'.repeat(8000 - json.length)}\n`); // exactly 8,000: kept
  assert.equal(stateWrite(ctx, 'handover-process', { _: [], create: true, process: true, from: f }), 0);
  assert.match(out.join('\n'), /wrote handover-process/);
  writeFileSync(f, `${json}\n${'w'.repeat(8001 - json.length)}\n`);
  assert.throws(() => stateWrite(ctx, 'handover-process', { _: [], from: f }), /the handover-process record is 8001 bytes \(its JSON and words\), over the 8000-byte handover cap/);
  assert.throws(() => stateWrite(ctx, 'handover-lane-ux', { _: [], from: f }), /8000-byte handover cap/);
  writeFileSync(f, JSON.stringify({ changes: ['x'.repeat(9000)] }));
  assert.equal(stateWrite(ctx, 'changes', { _: [], from: f }), 0);
});

// The 1b restart fix: a job branch made before a version move is advanced onto its base (the tranche) when ARCH
// re-opens it, so the restarted session's fetch line reads the new process.json (the new pinned version), not the old.
test('open advances a pre-version-move job branch onto the tranche before printing the restart', () => {
  const root = product();
  const gh = fakeGitHub();
  converted(gh, ['dates', 'orders']);
  const { ctx, out } = ctxFor(root, gh);
  const f = join(root, 'ww.json');
  writeFileSync(f, JSON.stringify({ work: [] }));
  stateWrite(ctx, 'waiting-work', { _: [], create: true, from: f });
  branch(ctx, 'job/orders/1');
  assert.equal(open(ctx, { _: [], module: 'orders' }), 0);
  const cut = remote(root, 'job/orders/1');
  // a version move lands a new commit on the tranche after the branch was cut
  git(['fetch', '-q', 'origin', 'refs/heads/tranche'], { cwd: root });
  git(['checkout', '-q', '-B', 'movetranche', 'FETCH_HEAD'], { cwd: root });
  const moved = commit(root, { 'process.json': config({ process: { repository: 'https://github.com/o/process4', version: '4.0.1', commit: 'b'.repeat(40) } }) });
  git(['push', '-q', 'origin', 'HEAD:refs/heads/tranche'], { cwd: root });
  git(['checkout', '-q', 'main'], { cwd: root });
  // the restart: ARCH re-opens the job's branch to hand the new session its instructions
  out.length = 0;
  assert.equal(open(ctx, { _: [], branch: 'job/orders/1' }), 0);
  const tip = remote(root, 'job/orders/1');
  assert.notEqual(tip, cut);
  assert.equal(git(['merge-base', '--is-ancestor', moved, tip], { cwd: root, allowFail: true }).code, 0);
  assert.equal(JSON.parse(git(['show', `${tip}:process.json`], { cwd: root })).process.commit, 'b'.repeat(40));
  assert.match(out.join('\n'), /lacked tranche's newest commit .* merged it in and pushed .* current version/);
  assert.equal(gh.s.prs.length, 1);
  // idempotent: a second open pushes nothing more (the base is now an ancestor)
  open(ctx, { _: [], branch: 'job/orders/1' });
  assert.equal(remote(root, 'job/orders/1'), tip);
});

test('open leaves a pre-move branch untouched when the advance conflicts, and still prints the job\'s text with the merge by hand as its first step', () => {
  const root = product();
  const gh = fakeGitHub();
  converted(gh, ['dates', 'orders']);
  const { ctx, out } = ctxFor(root, gh);
  const f = join(root, 'ww.json');
  writeFileSync(f, JSON.stringify({ work: [] }));
  stateWrite(ctx, 'waiting-work', { _: [], create: true, from: f });
  branch(ctx, 'job/orders/1');
  assert.equal(open(ctx, { _: [], module: 'orders' }), 0);
  // the job branch changes process.json one way...
  git(['fetch', '-q', 'origin', 'refs/heads/job/orders/1'], { cwd: root });
  git(['checkout', '-q', '-B', 'jobwt', 'FETCH_HEAD'], { cwd: root });
  commit(root, { 'process.json': config({ process: { repository: 'https://github.com/o/process4', version: '4.0.1', commit: 'c'.repeat(40) } }) });
  git(['push', '-q', 'origin', 'HEAD:refs/heads/job/orders/1'], { cwd: root });
  const jobtip = git(['rev-parse', 'HEAD'], { cwd: root });
  // ...and the tranche changes the same lines another way (a conflicting version move)
  git(['fetch', '-q', 'origin', 'refs/heads/tranche'], { cwd: root });
  git(['checkout', '-q', '-B', 'trwt', 'FETCH_HEAD'], { cwd: root });
  commit(root, { 'process.json': config({ process: { repository: 'https://github.com/o/process4', version: '4.0.2', commit: 'b'.repeat(40) } }) });
  git(['push', '-q', 'origin', 'HEAD:refs/heads/tranche'], { cwd: root });
  git(['checkout', '-q', 'main'], { cwd: root });
  // open still prints the job's text, with the merge by hand as the job's own first step; the branch is left as it is
  const at = out.length;
  assert.equal(open(ctx, { _: [], branch: 'job/orders/1' }), 0);
  assert.ok(out.slice(at).some((l) => /does not merge cleanly with tranche .*The job's session does this first.*merge tranche into job\/orders\/1 by hand/.test(l)), out.slice(at).join('\n'));
  assert.ok(out.slice(at).length > 1, 'the job\'s text follows');
  assert.equal(remote(root, 'job/orders/1'), jobtip);
});

// civicsmith ARCH #79 (11 Dec): a told job read its block with `open` after a notice, and `open` merged the tranche (now
// holding the provider's merge) into its branch and pushed, so its head moved off its tested commit; its `push
// --notice-nothing` then let no recorded pass stand (the verdict: "the test record is for <tested>, not the head"). The
// restart merge is for a version move alone: with none, re-opening an open job leaves its branch where it is.
test('a notice answered by push --notice-nothing after the job re-reads its block with open: its recorded pass stands at the head it was tested at', () => {
  const root = product();
  const gh = fakeGitHub();
  converted(gh, ['dates', 'orders']);
  const { ctx, out } = ctxFor(root, gh);
  const f = join(root, 'ww.json');
  writeFileSync(f, JSON.stringify({ work: [] }));
  stateWrite(ctx, 'waiting-work', { _: [], create: true, from: f });
  branch(ctx, 'job/orders/1');
  assert.equal(open(ctx, { _: [], module: 'orders' }), 0);
  const pr = gh.s.prs[0];
  // the job works and pushes, and its tests pass at that head
  git(['fetch', '-q', 'origin', 'refs/heads/job/orders/1'], { cwd: root });
  git(['checkout', '-q', '-B', 'job/orders/1', 'FETCH_HEAD'], { cwd: root });
  commit(root, { 'src/orders/index.mjs': "import { d } from '../dates/index.mjs';\nexport const o = d + 1;\n" });
  push(ctx, { _: [] });
  const tested = remote(root, 'job/orders/1');
  pr.head.sha = tested;
  gh.addComment('o/product', pr.number, block(TEST_MARK, { commit: tested, notice_seq: 0, scope: 'whole module', modules: ['orders'], passed: 3, failed: 0, result: 'pass', fails_total: 0 }));
  // the provider's job merges into the tranche (its code, no version move), and notify adds its notice to the job block
  git(['fetch', '-q', 'origin', 'refs/heads/tranche'], { cwd: root });
  git(['checkout', '-q', '-B', 'movetranche', 'FETCH_HEAD'], { cwd: root });
  commit(root, { 'src/dates/index.mjs': 'export const d = 2;\n' });
  git(['push', '-q', 'origin', 'HEAD:refs/heads/tranche'], { cwd: root });
  git(['checkout', '-q', 'job/orders/1'], { cwd: root });
  const jbc = gh.s.comments.find((c) => parseBlock(c.body, JOB_MARK));
  gh.editComment('o/product', jbc.id, block(JOB_MARK, { ...parseBlock(jbc.body, JOB_MARK).data, notice_seq: 1, work: ['notice from dates (pull request 4)'] }));
  // the job reads its block again, and answers that the notice needs no change
  out.length = 0;
  assert.equal(open(ctx, { _: [] }), 0);
  assert.equal(remote(root, 'job/orders/1'), tested, 'reading the block moves no head');
  assert.doesNotMatch(out.join('\n'), /merged it in and pushed/);
  push(ctx, parseArgs(['--notice-nothing', 'orders reads d only as a number', '--notice', '1']));
  assert.equal(remote(root, 'job/orders/1'), tested, 'the notice-nothing push moves no head');
  pr.head.sha = remote(root, 'job/orders/1');
  const comments = gh.comments('o/product', pr.number);
  const jb = jobBlockOf(comments).data;
  const jobRecord = comments.map((c) => parseBlock(c.body, RECORD_MARK)).find(Boolean).data;
  const record = comments.map((c) => parseBlock(c.body, TEST_MARK)).find(Boolean).data;
  const st = recordStands(record, pr.head.sha, jb, { usesOnly: usesOnly(root, 'job/orders/1'), jobRecord });
  assert.equal(st.ok, true, st.why);
  // a later notice it has not answered still needs its tests again
  assert.equal(recordStands(record, pr.head.sha, { ...jb, notice_seq: 2 }, { usesOnly: usesOnly(root, 'job/orders/1'), jobRecord }).ok, false);
});
