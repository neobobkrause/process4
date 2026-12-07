// The one way the tool's commands read a module's uses data (PROCESS #74, the uses data out of GitHub, PR 1): each reader
// names the set it needs and gets it from here, so that where the data is kept can change in one place. A set is named by
// `at`, one of three forms:
//   { current: true }               the module's set as merged (the branch pull requests go into, as it stands);
//   { branch, head }                the set a branch holds at its head commit;
//   { pr, side: 'before' | 'after' } the sets either side of a pull request's merge (notify).
// Each form also carries what the uses files are read from: `dir`, a product written out or the checkout's folder; else
// `commit`, read from git in ctx.root; else the checkout's working tree. With `cfg`, the product's config there (else it is
// read where the file is). Today every form is read from the uses files, exactly as each reader read them before; the state
// service's sets are read through the same calls later, the backend chosen here, so no reader changes. `ctx` is the
// command's context ({ root }, and the state service's transport where one is configured).
import { readUses, usesPath } from './usesfile.mjs';
import { readStoreUses, targetUses } from './usesstore.mjs';
import { git } from './util.mjs';

/** A reader of the set `at` names: (module) -> its uses data, or null where it has none (or none that reads). */
export function usesReader(ctx, at = {}) {
  const root = at.dir ?? ctx.root;
  const ref = at.dir ? undefined : at.commit;
  return (module) => readUses(root, module, { cfg: at.cfg, ref });
}

/** Each named module's uses data in the set `at` names: module -> data, or null where it has none. */
export function usesFor(ctx, modules, at = {}) {
  const read = usesReader(ctx, at);
  return new Map([].concat(modules).map((m) => [m, read(m)]));
}

/**
 * Whether a module's uses differ between two sets (each `at` with its `commit`; `to.cfg` names where the file is): today,
 * whether git sees its uses file differ between the two commits.
 */
export function usesDiffer(ctx, module, from, to) {
  return !!git(['diff', '--name-only', from.commit, to.commit, '--', usesPath(to.cfg, module)], { cwd: ctx.root });
}

/**
 * Puts each named module's uses file into a product written out at `dir` (at.commit its commit), for code that reads the
 * files of a side's folder (related). The folder holds the commit's files already; on the service backend a module whose
 * current set in the store is that very file is put together from the store's rows (usesstore.mjs readStoreUses). Returns
 * { store, files } (the modules read each way), or null on the GitHub backend.
 */
export function fillSide(ctx, dir, modules, at) {
  return readStoreUses(ctx, [{ dir, commit: at.commit }], { modules: [].concat(modules) });
}

/**
 * The two sides of a merge for the notice (`sides`: each { dir, tree, at }, at.commit its commit), filled for a change to
 * the modules `seeds`: on the service backend, the modules whose uses the notice must read are found from the store's
 * index and put together from its rows where it holds the file each side holds (usesstore.mjs targetUses). Returns what
 * targetUses returns ({ only, store, files, total }), or null on the GitHub backend, where the folders hold every file.
 */
export function fillSides(ctx, sides, { seeds }) {
  return targetUses(ctx, sides.map((s) => ({ dir: s.dir, commit: s.at.commit, tree: s.tree })), seeds);
}

/** The checkout's branch and head commit as an `at` ({ branch, head, dir }), each null where git cannot say. */
export function checkoutAt(root) {
  const b = git(['branch', '--show-current'], { cwd: root, allowFail: true });
  const h = git(['rev-parse', '-q', '--verify', 'HEAD'], { cwd: root, allowFail: true });
  return { branch: b.code === 0 && b.stdout.trim() ? b.stdout.trim() : null, head: h.code === 0 ? h.stdout.trim() : null, dir: root };
}
