// The records-check gate (build text 1 §6; "Decision: GitHub always checks test results and never reruns tests that have
// already passed", 4 Dec 2026): self-test runs each suite the change needs once in the session and writes the SHA-named record
// comment; self-test verdict, on GitHub's machines, reads it and runs no test. These cover which suites a change needs, the
// verdict's pass/refuse logic and the record the run writes, with the suites' runner injected (no real suite runs here); the
// end-to-end read on CI is exercised by the gate's own pull request.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { SUITES, selfTest, selfTestVerdict, selfTestRecordOf, suitesFor, changedPaths } from '../lib/selftest.mjs';
import { commit, makeRepo, write } from './helpers.mjs';
import { git } from '../lib/util.mjs';

const H = 'a'.repeat(40);
const B = 'b'.repeat(40);
const all = ['tool-fast', 'notice-proof', 'service'];
const pass = (suite, runtime_s = 40) => ({ suite, passed: true, runtime_s });
const rec = (over = {}) => ({ commit: H, suites: all.map((s) => pass(s)), node: 'v22', written: '2026-12-04T10:00Z', ...over });
const q = { log: () => {} };
const WF = '.github/workflows/tool-tests.yml';

test('suitesFor: the suites a change needs, by the workflow\'s patterns, in run order', () => {
  assert.deepEqual(suitesFor([]), []);
  assert.deepEqual(suitesFor(['design/part-1.md', 'process/README.md', 'starting_texts/00-index.md']), []);
  assert.deepEqual(suitesFor(['tool/lib/charter.mjs']), ['tool-fast']);
  assert.deepEqual(suitesFor(['shims/module-tests.yml']), ['tool-fast']);
  assert.deepEqual(suitesFor(['starting_texts/job.md']), ['tool-fast']);
  assert.deepEqual(suitesFor(['starting_texts/walking-session.md']), ['tool-fast']);
  assert.deepEqual(suitesFor(['tool/lib/selftest.mjs']), ['tool-fast']); // the gate's own code is covered by the fast suite
  for (const p of ['tool/lib/notice/who.mjs', 'tool/lib/usesfile.mjs', 'tool/lib/config.mjs', 'tool/lib/util.mjs', 'tool/package.json',
    'tool/package-lock.json', 'tool/test/notice-proof.test.mjs', 'tool/test/notice-replay.mjs', 'tool/test/usesfiles.mjs',
    'tool/test/fixtures/notice-proof/expected.json']) assert.deepEqual(suitesFor([p]), ['tool-fast', 'notice-proof'], p);
  assert.deepEqual(suitesFor(['service/wrangler.toml']), ['service']);
  assert.deepEqual(suitesFor([WF]), all);
  assert.deepEqual(suitesFor(['service/x', 'tool/lib/util.mjs']), all);
  assert.deepEqual(suitesFor(['tool/lib/notice']), ['tool-fast']); // a file, not the folder: not in the closure
});

test('audit 67, 68 (no silent skip): the tool\'s fast suite installs the service\'s packages before it runs, and a change to the service\'s package files asks for it too', () => {
  const steps = SUITES['tool-fast'].steps.map(([cmd, args]) => [cmd, ...args].join(' '));
  const install = steps.findIndex((s) => /^npm ci .*--prefix \.\.\/service$/.test(s));
  assert.ok(install >= 0, steps.join('; '));
  assert.ok(install < steps.indexOf('npm run test:fast'), 'installed before the tests run');
  for (const p of ['service/package.json', 'service/package-lock.json']) assert.deepEqual(suitesFor([p]), ['tool-fast', 'notice-proof', 'service'], p);
});

test('changedPaths reads the change from where the head left the base, so later base commits do not count', () => {
  const root = makeRepo({ 'README.md': 'x' });
  const base0 = git(['rev-parse', 'HEAD'], { cwd: root });
  git(['checkout', '-q', '-b', 'work/x'], { cwd: root });
  const head = commit(root, { 'tool/lib/charter.mjs': 'x' });
  git(['checkout', '-q', 'main'], { cwd: root });
  const base1 = commit(root, { 'service/wrangler.toml': 'x' });
  assert.deepEqual(changedPaths(root, base0, head), ['tool/lib/charter.mjs']);
  assert.deepEqual(changedPaths(root, base1, head), ['tool/lib/charter.mjs']);
});

test('changedPaths names a file moved out of a folder under its old name too, and quotes no path, so its suites are still needed', () => {
  const root = makeRepo({ 'README.md': 'x', 'tool/lib/x.mjs': 'export const x = 1;\n' });
  const base = git(['rev-parse', 'HEAD'], { cwd: root });
  mkdirSync(join(root, 'process'));
  git(['mv', 'tool/lib/x.mjs', 'process/x.mjs'], { cwd: root });
  git(['commit', '-q', '-m', 'move'], { cwd: root });
  const moved = git(['rev-parse', 'HEAD'], { cwd: root });
  assert.deepEqual(changedPaths(root, base, moved).sort(), ['process/x.mjs', 'tool/lib/x.mjs']);
  assert.deepEqual(suitesFor(changedPaths(root, base, moved)), ['tool-fast']);
  const odd = commit(root, { 'tool/lib/ü"b.mjs': 'x' });
  assert.deepEqual(changedPaths(root, moved, odd), ['tool/lib/ü"b.mjs']);
  assert.deepEqual(suitesFor(changedPaths(root, moved, odd)), ['tool-fast']);
});

test('self-test verdict passes for a record of the head that lists every needed suite as passed, and refuses otherwise', () => {
  const v = (record, paths = [WF]) => selfTestVerdict(null, { head: H, record, paths, ...q });
  assert.equal(v(rec()), 0);
  // only the needed suites count: a tool-only change needs no service entry
  assert.equal(v(rec({ suites: [pass('tool-fast')] }), ['tool/lib/charter.mjs']), 0);
  // nothing needed: passes with no record at all
  assert.equal(v(null, ['design/part-1.md']), 0);
  assert.throws(() => v(null), /no self-test record .* needs tool-fast, notice-proof, service; run p4 self-test at the head/);
  assert.throws(() => v(rec({ commit: B })), /is for bbbbbbbbbb, not the head aaaaaaaaaa; run p4 self-test at the head/);
  assert.throws(() => v(rec({ suites: [pass('tool-fast'), pass('service')] })), /does not list notice-proof, which the change needs/);
  assert.throws(() => v(rec({ suites: [pass('tool-fast')] }), ['tool/lib/x.mjs', 'service/x']), /does not list service/);
  assert.throws(() => v(rec({ suites: undefined })), /does not list tool-fast, notice-proof, service/); // not the new shape
  assert.throws(() => v(rec({ suites: [pass('tool-fast'), { suite: 'notice-proof', passed: false, runtime_s: 9 }, pass('service')] })), /says notice-proof did not pass/);
  assert.throws(() => selfTestVerdict(null, { head: 'not-a-sha', record: rec(), paths: [], ...q }), /--head <the head commit>/);
  assert.throws(() => selfTestVerdict(null, { head: H, record: rec(), ...q }), /--base <the base commit>/);
});

test('self-test verdict reads the needed suites from the checkout and writes the summary with each suite\'s runtime', () => {
  const root = makeRepo({ 'README.md': 'x' });
  const base = git(['rev-parse', 'HEAD'], { cwd: root });
  const head = commit(root, { 'service/wrangler.toml': 'x' });
  const out = [];
  assert.equal(selfTestVerdict(root, { base, head, record: rec({ commit: head, suites: [pass('service', 12)] }), log: (l) => out.push(l) }), 0);
  assert.match(out.join('\n'), /- service: passed in 12s/);
  assert.throws(() => selfTestVerdict(root, { base, head, record: rec({ commit: head, suites: [pass('tool-fast')] }), log: () => {} }), /does not list service/);
});

test('self-test runs each needed suite once, in order, and writes one SHA-named record, rewritten in place; a failure records it', () => {
  const root = makeRepo({ 'README.md': 'x' });
  const base = git(['rev-parse', 'HEAD'], { cwd: root });
  const head = commit(root, { 'tool/lib/util.mjs': 'x', 'service/wrangler.toml': 'x' });
  const comments = [];
  const pr = { number: 7, head: { sha: head, ref: 'work/x' }, base: { sha: base, ref: 'main' } };
  const gh = {
    prForBranch: () => pr,
    getPR: () => pr,
    comments: () => comments,
    addComment: (_s, _n, body) => comments.push({ id: comments.length + 1, body }),
    editComment: (_s, id, body) => { comments.find((c) => c.id === id).body = body; },
    // a ready pull request: the gate run that started before the record failed, so a pass asks GitHub to run it again
    runsForHead: () => [{ id: 41, name: 'tool-tests', status: 'completed', conclusion: 'failure', created_at: '2026-12-04T09:59Z' },
      { id: 40, name: 'other', status: 'completed', conclusion: 'failure', created_at: '2026-12-04T09:59Z' }],
    rerunRun: (_s, id) => { reran.push(id); return true; },
  };
  const reran = [];
  const ctx = { root, slug: 'o/p', gh, log: () => {}, nowMs: () => Date.parse('2026-12-04T10:00:00Z') };
  const ran = [];
  const runner = (fails) => (suite) => { ran.push(suite); return { passed: suite !== fails, runtime_s: 30, output: `${suite} out` }; };
  assert.equal(selfTest(ctx, null, { run: runner(null) }), 0);
  assert.deepEqual(ran, all);
  assert.deepEqual(reran, [41]); // only the tool-tests run, and only after a pass
  const d1 = selfTestRecordOf(comments);
  assert.equal(d1.commit, head);
  assert.deepEqual(d1.suites, all.map((s) => pass(s, 30)));
  assert.equal(selfTestVerdict(root, { base, head, record: d1, ...q }), 0);
  // the owner, 15 December 2026: "no test is ever rerun, no matter how little time it takes. The second "run" should never
  // be more than a check that the first run passed." At the same commit nothing runs: the record is checked and stands
  ran.length = 0;
  assert.equal(selfTest(ctx, 7, { run: runner(null) }), 0);
  assert.deepEqual(ran, []);
  assert.deepEqual(selfTestRecordOf(comments).suites, all.map((s) => ({ ...pass(s, 30), at: head })));
  // a new commit that changes no file a suite loads: still nothing runs, and the record stands for the new head
  const head2 = commit(root, { 'process/note.md': 'x' });
  pr.head.sha = head2;
  assert.equal(selfTest(ctx, 7, { run: runner(null) }), 0);
  assert.deepEqual(ran, []);
  assert.equal(selfTestRecordOf(comments).commit, head2);
  assert.equal(selfTestVerdict(root, { base, head: head2, record: selfTestRecordOf(comments), ...q }), 0);
  // a commit that changes the state service alone: the service's suite runs (and the fast suite, which loads the store's
  // code), the notice proof too where a file it loads changed; here service/wrangler.toml is the service suite's alone
  const head3 = commit(root, { 'service/wrangler.toml': 'y' });
  pr.head.sha = head3;
  assert.equal(selfTest(ctx, 7, { run: runner('service') }), 1);
  assert.deepEqual(ran, ['service']); // only the suite whose code changed runs; a failure records it (exit 1)
  assert.equal(comments.length, 1); // rewritten in place, not a second comment
  assert.deepEqual(reran, [41, 41, 41]); // one for each pass before; a failure asks for no re-run
  assert.equal(selfTestRecordOf(comments).suites.find((s) => s.suite === 'service').passed, false);
  assert.throws(() => selfTestVerdict(root, { base, head: head3, record: selfTestRecordOf(comments), ...q }), /says service did not pass/);
  // a suite that FAILED is not run again on code that has not changed either: the record keeps the fail until the code changes
  ran.length = 0;
  assert.equal(selfTest(ctx, 7, { run: runner(null) }), 1);
  assert.deepEqual(ran, []);
  const head4 = commit(root, { 'service/wrangler.toml': 'z' });
  pr.head.sha = head4;
  assert.equal(selfTest(ctx, 7, { run: runner(null) }), 0);
  assert.deepEqual(ran, ['service']);
});

test('self-test needs a clean checkout at the head, and where no suite is needed runs none and writes nothing', () => {
  const root = makeRepo({ 'README.md': 'x' });
  const base = git(['rev-parse', 'HEAD'], { cwd: root });
  const head = commit(root, { 'design/part-1.md': 'x' });
  const comments = [];
  const pr = { number: 7, head: { sha: head, ref: 'work/x' }, base: { sha: base, ref: 'main' } };
  const gh = { prForBranch: () => pr, getPR: () => pr, comments: () => comments, addComment: () => comments.push(1), editComment: () => {} };
  const ctx = { root, slug: 'o/p', gh, log: () => {}, nowMs: () => 0 };
  const never = () => { throw new Error('ran a suite'); };
  assert.equal(selfTest(ctx, null, { run: never }), 0);
  assert.equal(comments.length, 0);
  assert.throws(() => selfTest({ ...ctx, gh: { ...gh, getPR: () => ({ ...pr, head: { sha: base } }) } }, 7, { run: never }), /push first/);
  write(root, { 'x.txt': 'y' });
  assert.throws(() => selfTest(ctx, null, { run: never }), /not committed/);
  commit(root, { 'x.txt': 'y' }); // HEAD moves past the head
  assert.throws(() => selfTest(ctx, null, { run: never }), /push first/);
});

test('suitesFor: the check session\'s starting text, filled by the tool, needs the fast suite; the store the tool\'s tests run needs it too', () => {
  assert.deepEqual(suitesFor(['starting_texts/check-session.md']), ['tool-fast']);
  assert.deepEqual(suitesFor(['service/src/store/merge.mjs']), ['tool-fast', 'notice-proof', 'service']);
  assert.deepEqual(suitesFor(['service/src/store/told.mjs']), ['tool-fast', 'notice-proof', 'service']);
  assert.deepEqual(suitesFor(['tool/lib/mergeread.mjs']), ['tool-fast', 'notice-proof']);
});

test('audit rounds 2 and 3 (the notice proof is asked for by every change to code it runs): the proof runs the store\'s own merge step on workerd, so every file of the store, the helper that starts it and the service\'s package files need the notice proof', () => {
  for (const p of ['service/src/store/uses.mjs', 'service/src/store/schema.mjs', 'service/src/store/rows.mjs', 'service/src/store/told.mjs', 'service/src/store/merge.mjs', 'service/src/store/writes.mjs', 'service/src/store-worker.js']) {
    assert.deepEqual(suitesFor([p]), ['tool-fast', 'notice-proof', 'service'], p);
  }
  assert.deepEqual(suitesFor(['service/test/store-local.mjs']), ['tool-fast', 'notice-proof', 'service']);
  assert.deepEqual(suitesFor(['service/package-lock.json']), ['tool-fast', 'notice-proof', 'service']);
  assert.deepEqual(suitesFor(['tool/test/told-lookup.mjs']), ['tool-fast'], 'the lookup over rows written for the unit tests: the proof no longer loads it');
});

// Every file a set of entry files loads through relative imports (static, re-exports, and dynamic imports of a literal), as
// paths from the repository's root.
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
function loads(entries) {
  const seen = new Set();
  const stack = entries.map((f) => resolve(ROOT, f));
  while (stack.length) {
    const f = stack.pop();
    if (seen.has(f)) continue;
    seen.add(f);
    const re = /(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]|import\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g;
    for (const m of readFileSync(f, 'utf8').matchAll(re)) {
      const spec = m[1] || m[2] || m[3];
      if (!spec.startsWith('.')) continue;
      const p = resolve(dirname(f), spec.split(/[?#]/)[0]);
      if (existsSync(p)) stack.push(p);
    }
  }
  return [...seen].map((f) => relative(ROOT, f));
}

test('audit round 3 N25, N26, N32: every suite is asked for by every file it loads: the notice proof by each file its imports reach (tool/lib/pace.mjs among them); the tool\'s fast suite by each file its tests import, the service\'s test helpers among them, and by each starting text its tests read', () => {
  for (const p of loads(['tool/test/notice-proof.test.mjs'])) assert.ok(suitesFor([p]).includes('notice-proof'), p);
  assert.deepEqual(suitesFor(['tool/lib/pace.mjs']), ['tool-fast', 'notice-proof']);
  const fast = readdirSync(join(ROOT, 'tool/test')).filter((f) => f.endsWith('.test.mjs') && f !== 'notice-proof.test.mjs').map((f) => `tool/test/${f}`);
  for (const p of loads([...fast, 'tool/p4.mjs'])) assert.ok(suitesFor([p]).includes('tool-fast'), p);
  assert.deepEqual(suitesFor(['service/test/small-product.mjs']), ['tool-fast', 'service']);
  for (const t of ['arch', 'check-session', 'coordinator', 'job', 'lane', 'process', 'root', 'walking-session', 'watcher']) assert.deepEqual(suitesFor([`starting_texts/${t}.md`]), ['tool-fast'], t);
  assert.ok(!existsSync(join(ROOT, 'service/lib/store-local.mjs')), 'the test-only helper lives with the tests');
});
