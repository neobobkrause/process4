// The product as the notice reads it, from the Process4 forms (build text 2, sections 3 and 7): process.json names
// the process folder and the language reader's code files; <process folder>/modules/order.txt gives the order; each
// module's entry <name>.json gives its files, tests and interface files (`public`). A file belongs to the module with
// the longest matching path. A module's declared uses are not here: they are the providers its reading of its code names, or
// where no reading is given the modules its files import (usesfile.mjs, declaredUses). Replaces the proof's loader of its own
// modules.json.
import fs from 'node:fs';
import path from 'node:path';
import { loadConfig, loadModules } from '../config.mjs';
import { fail, underPath } from '../util.mjs';

/** A glob of the config's `language_reader.source` (or `exclude`) as a test of a path relative to the product's top. */
export function globTest(patterns) {
  const res = [].concat(patterns).map((g) => {
    let re = '';
    for (let i = 0; i < g.length; i++) {
      const c = g[i];
      if (c === '*' && g[i + 1] === '*') { i++; if (g[i + 1] === '/') { i++; re += '(?:.*/)?'; } else re += '.*'; }
      else if (c === '*') re += '[^/]*';
      else if (c === '?') re += '[^/]';
      else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }
    return new RegExp(`^${re}$`);
  });
  return (rel) => res.some((r) => r.test(rel));
}

/** Every file under the folder, as paths relative to it with '/', sorted. `seen` holds the real paths of the directories
 *  already entered, so a directory cycle is broken: a symlink pointing back up the tree is entered once and not followed
 *  round and round. Some container filesystems report such a symlink as a real directory through readdir's d_type, so the
 *  guard is on the real path, not on the entry kind, which the filesystem may get wrong (civicsmith pdf-reader #8, 3 Dec
 *  2026: `p4 check` overflowed the stack on a worktree whose `node_modules` symlinked back into the checkout). */
function walk(root, rel = '', seen = new Set(), out = []) {
  const dir = path.join(root, rel);
  let real; try { real = fs.realpathSync(dir); } catch { return out; }
  if (seen.has(real)) return out;
  seen.add(real);
  // One list for the whole walk, never a folder's list spread into push: a spread of some 100,000 paths overflows the
  // stack (civicsmith capture-requests #3, 7 Dec 2026: six worker worktrees under .claude/worktrees).
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === '.git') continue;
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) walk(root, r, seen, out);
    else if (e.isFile()) out.push(r);
  }
  return out;
}

/** The module that owns a path, and whether it is one of its tests: the longest matching path of any entry. */
export function owner(entries, rel) {
  let best = null;
  let len = -1;
  for (const e of entries) {
    for (const [paths, isTest] of [[e.files, false], [e.tests, true]]) {
      for (const p of paths) if (underPath(rel, p) && p.length > len) { best = { name: e.name, isTest }; len = p.length; }
    }
  }
  return best;
}

/**
 * The files a module's items are read from: its code files, and its interface files under its tests (a helper for other
 * modules' tests, build text 2, section 3). The listing is made over the interface files (build text 2b, section 6), and
 * an item's means from the code it is written in; drawn from the code files alone, such a helper's exports were in no
 * listing, and a change to one told no one (civicsmith, 11 Dec 2026: pdf-worker's test/subject.mjs).
 * @param mod a module of loadTree
 */
export const itemFiles = (mod) => [...mod.src, ...mod.public.filter((f) => !mod.src.includes(f))];

/**
 * Loads a product folder (a working tree, or a commit written out).
 * @param {string} root the folder that holds process.json
 */
export function loadTree(root) {
  root = path.resolve(root);
  const cfg = loadConfig(root) || fail(`${root} has no process.json`);
  const entries = loadModules(root, cfg);
  if (!entries.length) fail(`${root} has no module order file under ${cfg.process_folder}`);
  const isCode = globTest(cfg.language_reader?.source ?? ['**/*.mjs']);
  // Files the config leaves out of the reader (vendored copies, committed built bundles): no module's, never read as
  // the product's code. Without the field, nothing is left out.
  const isLeftOut = globTest(cfg.language_reader?.exclude ?? []);
  const modules = entries.map((e, index) => ({
    id: e.name, index, entry: e, public: [], src: [], tests: [], files: [],
  }));
  const byId = new Map(modules.map((m) => [m.id, m]));
  for (const rel of walk(root).sort((a, b) => (path.join(root, a) < path.join(root, b) ? -1 : 1))) {
    if (!isCode(rel) || isLeftOut(rel)) continue;
    const o = owner(entries, rel);
    if (!o) continue;
    const m = byId.get(o.name);
    const abs = path.join(root, rel);
    (o.isTest ? m.tests : m.src).push(abs);
    m.files.push(abs);
  }
  // An interface file may lie under the module's tests: "a helper for other modules' tests is one too" (build text 2,
  // section 3). Drawn from src alone, such a helper's exports were in no listing, and every use of them by another
  // module's tests was an S5 place (civicsmith, 10 Dec 2026: some 32,000 on interface-shell's harness.mjs).
  for (const m of modules) {
    for (const p of m.entry.public ?? []) {
      for (const f of m.files) if (underPath(path.relative(root, f).split(path.sep).join('/'), p) && !m.public.includes(f)) m.public.push(f);
    }
  }
  const owners = new Map();
  // A path under a node_modules or .git folder is never a product module's own code — walk() leaves those out of a
  // module's files the same way. A declaration the reader resolves into one (a package's .d.ts that augments a host
  // global, such as esbuild's `declare global { interface URL {} }`) must not be attributed to the module whose folder
  // happens to hold that node_modules, or plain uses of the host global become false order faults against it.
  const underVendor = (r) => /(^|\/)(node_modules|\.git)\//.test(r);
  const moduleOfFile = (file) => {
    if (owners.has(file)) return owners.get(file);
    const rel = path.relative(root, file);
    const r = rel.split(path.sep).join('/');
    const m = rel.startsWith('..') || path.isAbsolute(rel) || underVendor(r) || isLeftOut(r) ? null : owner(entries, r)?.name ?? null;
    owners.set(file, m);
    return m;
  };
  return { root, cfg, modules, byId, moduleOfFile, allFiles: modules.flatMap((m) => m.files) };
}
