// The records-check gate (build text 1 §6): self-test runs the notice proof once in the session and writes the SHA-named
// record comment; self-test verdict, on GitHub's machines, reads it and runs the proof none. These cover the verdict's
// pass/refuse logic and the record the run writes; the end-to-end read on CI is exercised by the gate's own pull request.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { selfTest, selfTestVerdict, selfTestRecordOf, SELFTEST_SUITE } from '../lib/selftest.mjs';
import { makeRepo } from './helpers.mjs';
import { git } from '../lib/util.mjs';

const H = 'a'.repeat(40);
const rec = (over = {}) => ({ suite: SELFTEST_SUITE, commit: H, passed: true, runtime_s: 130, node: 'v22', written: '2026-12-02T10:00Z', ...over });
const q = { log: () => {} };

test('self-test verdict passes only for a record of this suite, that passed, and that is for the head commit', () => {
  assert.equal(selfTestVerdict(null, { head: H, record: rec(), ...q }), 0);
  assert.throws(() => selfTestVerdict(null, { head: H, record: null, ...q }), /no self-test record/);
  assert.throws(() => selfTestVerdict(null, { head: H, record: rec({ passed: false }), ...q }), /did not pass/);
  assert.throws(() => selfTestVerdict(null, { head: H, record: rec({ commit: 'b'.repeat(40) }), ...q }), /not the head/);
  assert.throws(() => selfTestVerdict(null, { head: H, record: rec({ suite: 'other' }), ...q }), /not notice-proof/);
  assert.throws(() => selfTestVerdict(null, { head: 'not-a-sha', record: rec(), ...q }), /--head <the head commit>/);
});

test('self-test runs the proof once and writes a SHA-named record comment, rewritten in place; a failure records a non-pass', () => {
  const root = makeRepo({ 'README.md': 'x' });
  const head = git(['rev-parse', 'HEAD'], { cwd: root });
  const comments = [];
  const gh = {
    prForBranch: () => ({ number: 7, head: { sha: head, ref: 'work/x' } }),
    getPR: () => ({ number: 7, head: { sha: head, ref: 'work/x' } }),
    comments: () => comments,
    addComment: (_s, _n, body) => comments.push({ id: comments.length + 1, body }),
    editComment: (_s, id, body) => { comments.find((c) => c.id === id).body = body; },
  };
  const ctx = { root, slug: 'o/p', gh, log: () => {}, nowMs: () => Date.parse('2026-12-02T10:00:00Z') };
  // a passing proof: the record names the head and says passed; the gate then passes for that head
  assert.equal(selfTest(ctx, null, { run: () => ({ passed: true, runtime_s: 125, output: 'ok' }) }), 0);
  const d1 = selfTestRecordOf(comments);
  assert.deepEqual([d1.suite, d1.commit, d1.passed, d1.runtime_s], [SELFTEST_SUITE, head, true, 125]);
  assert.equal(selfTestVerdict(null, { head, record: selfTestRecordOf(comments), ...q }), 0);
  // a failing proof rewrites the one record (exit 1) to say so, and the gate then refuses
  assert.equal(selfTest(ctx, null, { run: () => ({ passed: false, runtime_s: 90, output: 'boom' }) }), 1);
  assert.equal(comments.length, 1); // rewritten in place, not a second comment
  assert.equal(selfTestRecordOf(comments).passed, false);
  assert.throws(() => selfTestVerdict(null, { head, record: selfTestRecordOf(comments), ...q }), /did not pass/);
});
