// The product model (notice/model.mjs): moduleOfFile attributes a file to the module that owns it, but never a path
// under a node_modules or .git folder — walk() already leaves those out of a module's files. This guards the fault
// civicsmith's pdf-pixels met (3 Dec 2026): a package's .d.ts under <module>/node_modules that augments a host global
// (esbuild's `declare global { interface URL {} }`) was attributed to the module whose folder held it, so plain uses of
// the host global became false order faults against that module. process/research/node-modules-dts-global-03dec.md.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { loadTree } from '../lib/notice/model.mjs';
import { caseProduct } from './refs-helpers.mjs';

test('moduleOfFile: a module\'s own file is attributed to it', () => {
  const root = caseProduct({});
  const tree = loadTree(root);
  assert.equal(tree.moduleOfFile(join(root, 'src/u/index.mjs')), 'u');
});

test('moduleOfFile: a path under the module\'s node_modules is not the module (returns null)', () => {
  const root = caseProduct({
    'src/u/node_modules/esbuild/lib/main.d.ts': 'export {};\ndeclare global { interface URL { fromEsbuild: number } }\n',
  });
  const tree = loadTree(root);
  // Previously this returned 'u' (the folder owner), making esbuild's global-URL augmentation look like u declaring URL.
  assert.equal(tree.moduleOfFile(join(root, 'src/u/node_modules/esbuild/lib/main.d.ts')), null);
  // The module's real file is still attributed, so the exclusion is narrow.
  assert.equal(tree.moduleOfFile(join(root, 'src/u/index.mjs')), 'u');
});

test('moduleOfFile: a path under a .git folder is not a module', () => {
  const root = caseProduct({ 'src/u/.git/config': 'x\n' });
  const tree = loadTree(root);
  assert.equal(tree.moduleOfFile(join(root, 'src/u/.git/config')), null);
});
