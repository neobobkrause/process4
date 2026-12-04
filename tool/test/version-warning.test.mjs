// The owner's "Decision: As recommended" (3 Dec 2026): the tool prints a warning when the copy that runs is not the
// commit the product's process.json names. A print, never a gate.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { versionWarning, trancheConfig } from '../lib/config.mjs';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const A = 'a'.repeat(40);
const B = 'b'.repeat(40);
const cfg = (commit) => ({ process: { repository: 'https://github.com/neobobkrause/process4', commit } });

test('warns when the running copy differs from the commit process.json names', () => {
  const w = versionWarning(cfg(A), B, {});
  assert.match(w, /^warning: this copy of the tool is bbbbbbbbbb, but process\.json names aaaaaaaaaa\./);
  assert.match(w, /tell ARCH\. Never move your copy to another version yourself\./);
  assert.doesNotMatch(w, /fetch the copy/);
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

test("compares with the tranche branch's version, not a job branch's lagging process.json (4 Dec 2026)", () => {
  const dir = mkdtempSync(join(tmpdir(), 'p4-vw-'));
  const g = (...a) => execFileSync('git', a, { cwd: dir, stdio: 'pipe' }).toString();
  try {
    g('init', '-q'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't');
    const put = (commit) => { writeFileSync(join(dir, 'process.json'), JSON.stringify({ process: { commit }, tranche_branch: 'p4-tranche' })); g('add', '.'); g('commit', '-qm', commit.slice(0, 4)); };
    put(A); // the job branch was made before the move: it still names A
    const old = g('rev-parse', 'HEAD').trim();
    put(B); // the version move landed on the tranche: B
    g('update-ref', 'refs/remotes/origin/p4-tranche', 'HEAD');
    g('checkout', '-q', old);
    const t = trancheConfig(dir, { tranche_branch: 'p4-tranche' });
    assert.equal(t.process.commit, B);
    assert.equal(versionWarning(t, B, {}), null); // running the tranche's version: no warning, though the branch names A
    assert.match(versionWarning(t, A, {}, 'the tranche branch (p4-tranche)'), /the tranche branch \(p4-tranche\) names bbbbbbbbbb/);
    assert.equal(trancheConfig(dir, { tranche_branch: 'no-such' }), null); // unreadable: say nothing
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
