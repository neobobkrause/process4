// The rich uses data in the state service (build-plan redesign PR 9; the redesign rule, item 5): a module's uses file as it
// stands at a commit where its code merged is sent to the store once, at that merge (jobevents.mjs sendUsesProjections), as
// `uses.projected {module, commit, reader_version, blob, uses}`, keyed by module + commit + reader version; and `notify` and
// `related`, on the service backend, read each module's uses from the store's projection where it holds the one their commit
// needs, and from the uses file otherwise, exactly as before. The projection IS the uses file's content, so what they read
// is the same either way: the store's projection stands for a module's uses file at a commit only where the git object it
// was read from (its `blob`) is the one that commit holds, and its reader version is this tool's. On the GitHub backend
// nothing here runs. The uses files stay in git and `push` still writes them (a later change may retire them).
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, readAt } from './config.mjs';
import { base, serviceView } from './stateservice.mjs';
import { usesPath, usesText } from './usesfile.mjs';
import { git } from './util.mjs';

let pin = null;
/** The language reader the tool pins (its one dependency, at one exact version): the projection's `reader_version`. */
export function readerPin() {
  if (pin) return pin;
  const pkg = JSON.parse(readFileSync(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8'));
  pin = `typescript ${pkg.dependencies?.typescript ?? 'unknown'}`;
  return pin;
}

// A projection's content stays well under the service's one-event limit (256 KB); a larger one is sent without it
// (`uses: null`), and its readers read the uses file.
export const USES_PROJECTION_CAP = 200 * 1024;

/** A module's uses projection at a commit: its uses file there, with the git object it was read from; null where it has none. */
export function usesProjection(root, cfg, commit, module) {
  const rel = usesPath(cfg, module);
  const blob = git(['rev-parse', '-q', '--verify', `${commit}:${rel}`], { cwd: root, allowFail: true });
  const text = blob.code === 0 ? readAt(root, rel, commit) : null;
  let uses = null;
  try { uses = text === null ? null : JSON.parse(text); } catch { uses = null; }
  if (!uses || typeof uses !== 'object' || Array.isArray(uses) || JSON.stringify(uses).length > USES_PROJECTION_CAP) uses = null;
  return { module, commit, reader_version: readerPin(), blob: blob.code === 0 ? blob.stdout.trim() : null, uses };
}

/** Each module's uses-file object id at a commit, by path (git ls-tree of the modules folder). */
function blobsAt(root, cfg, commit) {
  const dir = `${dirname(usesPath(cfg, 'x'))}/`;
  const r = git(['ls-tree', '-r', commit, '--', dir], { cwd: root, allowFail: true });
  const out = new Map();
  if (r.code !== 0) return out;
  for (const line of r.stdout.split('\n')) { const m = /^\d+ blob ([0-9a-f]+)\t(.+)$/.exec(line); if (m) out.set(m[2], m[1]); }
  return out;
}

/**
 * On the service backend, puts each module's uses from the store into the product written out at a commit (`sides`: each
 * { dir, commit }), where the store's latest projection is of the very uses file that commit holds (the same object id)
 * and of this tool's reader (only the `modules` named, where named); every other module's uses file is read as written out. Returns { store, files } (the modules
 * read each way), or null on the GitHub backend, where nothing is read. Fail-safe: a store that cannot be read, or answers
 * without the view (an older service), leaves the written-out files as they are, with a note.
 */
export function readStoreUses(ctx, sides, { modules = null } = {}) {
  const cfg = loadConfig(ctx.root) || {};
  if (!base(cfg).url) return null;
  const call = ctx.serviceCall ? { call: ctx.serviceCall } : {};
  const fromStore = new Set(); const fromFiles = new Set();
  try {
    const idx = serviceView(cfg, 'uses', {}, call)?.modules || {};
    const want = new Map(); // module -> [{ path, blob }]
    for (const side of sides) {
      const sideCfg = loadConfig(side.dir) || {};
      const blobs = blobsAt(ctx.root, sideCfg, side.commit);
      for (const [path, blob] of blobs) {
        if (!path.endsWith('.uses.json')) continue;
        const module = path.slice(path.lastIndexOf('/') + 1, -'.uses.json'.length);
        if (usesPath(sideCfg, module) !== path || (modules && !modules.includes(module))) continue;
        const e = idx[module];
        if (e && e.has && e.blob === blob && e.reader_version === readerPin()) (want.get(module) ?? want.set(module, []).get(module)).push({ file: join(side.dir, path), blob });
        else fromFiles.add(module);
      }
    }
    // the contents, a bounded answer at a time (the service names the rest `deferred`)
    let todo = [...want.keys()];
    const got = {};
    while (todo.length) {
      const r = serviceView(cfg, 'uses', { modules: todo.join(',') }, call) || {};
      Object.assign(got, r.projections || {});
      const next = Array.isArray(r.deferred) ? r.deferred : [];
      if (!next.length || next.length >= todo.length) break;
      todo = next;
    }
    for (const [module, places] of want) {
      const p = got[module];
      for (const at of places) {
        if (p && p.uses && typeof p.uses === 'object' && p.blob === at.blob && p.reader_version === readerPin()) { writeFileSync(at.file, usesText(p.uses)); fromStore.add(module); }
        else fromFiles.add(module);
      }
    }
  } catch (e) {
    ctx.log(`note: the store's uses could not be read (${e.message}); the uses files are read`);
  }
  for (const m of fromStore) fromFiles.delete(m);
  return { store: [...fromStore].sort(), files: [...fromFiles].sort() };
}
