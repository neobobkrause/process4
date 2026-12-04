// The owner's "Decision: As recommended" (3 Dec 2026): the tool prints a warning when the copy that runs is not the
// commit the product's process.json names. A print, never a gate.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { versionWarning } from '../lib/config.mjs';

const A = 'a'.repeat(40);
const B = 'b'.repeat(40);
const cfg = (commit) => ({ process: { repository: 'https://github.com/neobobkrause/process4', commit } });

test('warns when the running copy differs from the commit process.json names', () => {
  const w = versionWarning(cfg(A), B, {});
  assert.match(w, /^warning: this copy of the tool is bbbbbbbbbb, but process\.json names aaaaaaaaaa\./);
  assert.match(w, /fetch the copy the fetch line names/);
});

test('says nothing where they agree, where either is not a commit, or with no process config', () => {
  assert.equal(versionWarning(cfg(A), A, {}), null);
  assert.equal(versionWarning(cfg(A), 'process4-tool 0.1.0', {}), null);
  assert.equal(versionWarning(cfg('main'), B, {}), null);
  assert.equal(versionWarning(null, B, {}), null);
  assert.equal(versionWarning({}, B, {}), null);
});

test("says nothing on GitHub's machines, where the required run uses the base's version on purpose", () => {
  assert.equal(versionWarning(cfg(A), B, { GITHUB_ACTIONS: 'true' }), null);
});
