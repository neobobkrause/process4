// Regression: the reader's directory walks must not loop on a directory symlink that points back up the tree
// (civicsmith pdf-reader #8, 3 Dec 2026: `p4 check` overflowed the stack — "Maximum call stack size exceeded" — on a
// worktree whose node_modules symlinked into the checkout). Two walks: loadTree's (model.mjs) and otherFiles' (refs.mjs).
//
// NOTE on reproduction: the production crash needs a filesystem that reports a directory symlink as a real directory
// through readdir's d_type (some container overlays do); this test's filesystem reports it as a symlink, which the walks
// already skip, so this cannot reproduce the overflow here. What it locks: the walks TERMINATE and still enumerate the
// real files when a cyclic directory symlink is present. The real-path cycle guard added to loadTree's walk breaks the
// loop whatever the filesystem reports; otherFiles now uses lstat so it never follows a symlink.
import assert from 'node:assert/strict';
import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { loadTree } from '../lib/notice/model.mjs';
import { caseProduct, read } from './refs-helpers.mjs';

test('loadTree terminates and enumerates real files when a directory symlink loops back into the tree', () => {
  const root = caseProduct({ 'src/u/data.txt': 'hello\n' });
  symlinkSync(root, join(root, 'src/u/loop'), 'dir'); // a directory symlink pointing back to the product root
  let tree;
  assert.doesNotThrow(() => { tree = loadTree(root); });
  // the module's real file is still found
  assert.ok(tree.modules.find((m) => m.id === 'u'));
  assert.equal(tree.moduleOfFile(join(root, 'src/u/index.mjs')), 'u');
});

test('the reference reader (otherFiles) does not follow a directory symlink that loops', () => {
  const root = caseProduct({ 'src/u/data.txt': 'hello\n' });
  symlinkSync(root, join(root, 'src/u/loop'), 'dir');
  assert.doesNotThrow(() => read(root, 'u'));
});

// Regression: civicsmith capture-requests #3 (7 Dec 2026) — `p4 check` overflowed the stack ("Maximum call stack size
// exceeded", model.mjs walk) on a checkout holding six worker worktrees under .claude/worktrees. The walk spread each
// folder's whole list into push; past some 100,000 paths the spread itself overflows. It now fills one list.
test('loadTree walks a checkout with more files than a spread can carry', () => {
  const root = caseProduct({ 'src/u/data.txt': 'hello\n' });
  const many = join(root, '.claude/worktrees/w/files');
  mkdirSync(many, { recursive: true });
  for (let i = 0; i < 150_000; i++) writeFileSync(join(many, `f${i}`), '');
  let tree;
  assert.doesNotThrow(() => { tree = loadTree(root); });
  assert.equal(tree.moduleOfFile(join(root, 'src/u/index.mjs')), 'u');
});
