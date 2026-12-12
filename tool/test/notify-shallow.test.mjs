// notify reads a merge's two sides; in a role's fresh checkout (a shallow clone) the merge commit may be the clone's edge,
// present with no parent. mergeParent brings the parent in (civicsmith ARCH #91, 12 Dec 2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { git } from '../lib/util.mjs';
import { mergeParent } from '../lib/notify.mjs';

const env = { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
function origin() {
  const dir = mkdtempSync(join(tmpdir(), 'p4-shallow-origin-'));
  git(['init', '-q', '-b', 'main', dir], { cwd: dir });
  git(['config', 'uploadpack.allowAnySHA1InWant', 'true'], { cwd: dir });
  const commit = (name) => { writeFileSync(join(dir, name), name); git(['add', name], { cwd: dir }); git(['commit', '-q', '-m', name], { cwd: dir, env }); return git(['rev-parse', 'HEAD'], { cwd: dir }); };
  const shas = ['a', 'b', 'c', 'd'].map(commit);
  return { dir, shas };
}

test('the merge commit is the shallow clone\'s edge: its parent is fetched, one commit deeper', () => {
  const { dir, shas } = origin();
  const clone = mkdtempSync(join(tmpdir(), 'p4-shallow-clone-'));
  git(['clone', '-q', '--depth=2', pathToFileURL(dir).href, clone], { cwd: clone });
  const edge = shas[2]; // d and c are held; c is the edge, b is not there
  assert.equal(git(['cat-file', '-e', `${edge}^{commit}`], { cwd: clone, allowFail: true }).code, 0);
  assert.notEqual(git(['cat-file', '-e', `${edge}^1^{commit}`], { cwd: clone, allowFail: true }).code, 0);
  assert.equal(mergeParent(clone, edge), shas[1]);
  assert.equal(git(['cat-file', '-e', `${shas[1]}^{tree}`], { cwd: clone, allowFail: true }).code, 0);
  // a commit held with its parent is left alone, and one the clone lacks is fetched
  assert.equal(mergeParent(clone, shas[3]), shas[2]);
});

test('a merge commit the clone lacks altogether is fetched with its parent', () => {
  const { dir, shas } = origin();
  const clone = mkdtempSync(join(tmpdir(), 'p4-shallow-clone-'));
  git(['clone', '-q', '--depth=1', pathToFileURL(dir).href, clone], { cwd: clone });
  assert.equal(mergeParent(clone, shas[1]), shas[0]);
});
