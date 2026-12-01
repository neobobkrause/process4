// The modules a module uses, for merge (design part 2, section 8; build text 1b, command 6): the providers its uses
// file names (usesfile.mjs), and for a module with no uses file yet the modules its code and tests import — its direct
// providers only, not theirs in turn (the owner's Group 1-6 fold, 3e: the merge wait is to direct providers; the notice
// carries any transitive ripple post-merge). Read at the tranche branch's newest commit and at the job's head, the
// union. No checker runs: a uses file is read as it stands, and imports are read from each file's text.
import path from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { loadTree } from './notice/model.mjs';
import { declaredUses } from './usesfile.mjs';
import { writeOut } from './notify.mjs';

/**
 * The modules a module uses directly, in module order, each with its ground. Given several trees (the tranche's newest
 * commit and the job's head), a module's direct uses are the union of what each tree shows; the order is the first
 * tree's, then any module only a later tree has. Only the direct providers: the merge wait does not close over theirs
 * in turn (the owner's Group 1-6 fold, 3e).
 */
export function usesOf(trees, moduleId) {
  trees = [].concat(trees);
  const out = new Map();
  for (const tree of trees) {
    const mod = tree.byId.get(moduleId);
    if (!mod) continue;
    const d = declaredUses(tree, mod);
    for (const p of d.providers) if (p !== moduleId && tree.byId.has(p) && !out.has(p)) out.set(p, d.from === 'uses file' ? 'its uses file' : 'imports');
  }
  const order = orderOf(trees);
  return [...out].sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0])).map(([module, how]) => ({ module, how }));
}

const orderOf = (trees) => [...new Set(trees.flatMap((t) => t.modules.map((x) => x.id)))];

/**
 * The modules earlier in the order that a module uses directly, read at one or more commits (the tranche branch's newest
 * first, whose order counts), each written out to a folder outside the checkout; the union of its direct uses.
 */
export function earlierUsesAt(root, shas, moduleId) {
  const base = mkdtempSync(path.join(tmpdir(), 'p4-uses-'));
  try {
    const trees = [...new Set([].concat(shas))].map((sha) => loadTree(writeOut(root, sha, base)));
    const order = orderOf(trees);
    if (!order.includes(moduleId)) return [];
    return usesOf(trees, moduleId).filter((u) => order.indexOf(u.module) < order.indexOf(moduleId));
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
}

/**
 * Every module's direct providers at one commit, as module-name arrays, keyed by module name — the same reading the merge
 * wait uses (a module's uses file where it has one, else its imports), for the records store to mirror (design part 2 §8).
 * The product tree is built once (not per module), so this is one code read for the whole list. Order-filtered to earlier
 * modules only, as earlierUsesAt is.
 */
export function allDirectUsesAt(root, sha) {
  const base = mkdtempSync(path.join(tmpdir(), 'p4-uses-'));
  try {
    const tree = loadTree(writeOut(root, sha, base));
    const order = tree.modules.map((m) => m.id);
    const out = new Map();
    for (let i = 0; i < order.length; i++) {
      const id = order[i];
      out.set(id, usesOf([tree], id).filter((u) => order.indexOf(u.module) < i).map((u) => u.module));
    }
    return out;
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
}
