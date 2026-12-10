// The one way the tool's commands read a module's uses data (PROCESS #74, the uses data out of GitHub, PR 1): each reader
// names the set it needs and gets it from here, so that where the data is kept can change in one place. A set is named by
// `at`, one of three forms:
//   { current: true }               the module's set as merged (the branch pull requests go into, as it stands);
//   { branch, head }                the set a branch holds at its head commit;
//   { pr, side: 'before' | 'after' } the sets either side of a pull request's merge (notify).
// Each form also carries what the uses files are read from: `dir`, a product written out or the checkout's folder; else
// `commit`, read from git in ctx.root; else the checkout's working tree. With `cfg`, the product's config there (else it is
// read where the file is). `ctx` is the command's context ({ root }, and the state service's transport where one is
// configured).
// Store mode (the uses data in the store only, U2; process/research/uses-store-only-09dec.md): a product is in store mode once
// its store records `uses.migrated` (GET /uses says `migrated`), read once for a command. There the store is the uses data's
// one home: every form is answered from the store's set for it (GET /uses/module, its header and rows read in pages bounded
// by bytes, the file put together again from them here), never from a uses file, whatever git still holds; a store that cannot be read stops the command with its
// reason, as nothing else holds the data (no fallback to the files, G6). Outside store mode every form is read from the uses
// files, exactly as each reader read them before.
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { loadConfig } from './config.mjs';
import { readUses, sameUses, transitiveReach, usesPath, writeUses } from './usesfile.mjs';
import { readStoreUses, selectUses, storeRowsNaming, targetUses } from './usesstore.mjs';
import { base, serviceView } from './stateservice.mjs';
import { Fail, git } from './util.mjs';
import { mark, note } from './times.mjs';
import { reassemble, rowNames, usesRows } from '../../service/src/usesrows.mjs';

const MARK = new WeakMap();

/**
 * What the product's store says of its uses data, read once for the command (`ctx`): { service } false where the process
 * config names no state service (the GitHub backend); else { service, storeOnly } (the store's GET /uses says
 * `caps.store_only`: a store from U1 on), `migrated` (it records `uses.migrated`), and `unsaid`, the reason where the store
 * cannot say (it cannot be reached, or it is rebuilding and its answer does not say), else null. A store with no uses index,
 * or one that refuses the question, is one from before store mode: no product is in store mode there, nor refused (unmigrated.mjs).
 * storeMode and the refusal of an un-migrated product (unmigrated.mjs) both read it here, so the store is asked once.
 */
export function storeMark(ctx) {
  if (MARK.has(ctx)) return MARK.get(ctx);
  const cfg = loadConfig(ctx.root) || {};
  const { url, product } = base(cfg);
  let out = { service: false, storeOnly: false, migrated: false, unsaid: null };
  if (url && product) {
    out = { ...out, service: true };
    let idx = null;
    try { idx = serviceView(cfg, 'uses', {}, { call: ctx.serviceCall }); } catch (e) {
      if (e?.unreachable) out.unsaid = `the store's uses index could not be read (${String(e.message).slice(0, 200)}), so whether the uses data is held there alone cannot be told, and this checkout holds no uses file; run the command again once the store answers`;
    }
    if (idx?.caps?.store_only) {
      out.storeOnly = true;
      if (idx.rebuilding && !('migrated' in idx)) out.unsaid = 'the store\'s uses index is rebuilding, and its answer does not say whether the uses data is held there alone, and this checkout holds no uses file; run the command again once it is rebuilt';
      else out.migrated = !!idx.migrated;
    }
  }
  MARK.set(ctx, out);
  return out;
}

/**
 * Whether the product is in store mode (its process config names a state service, and that store's GET /uses says
 * `migrated`), read once for the command (`ctx`, storeMark). A store with no uses index, or one from before store mode (no
 * `caps.store_only`), holds no product in store mode. Where the store cannot say (it cannot be reached, or it is rebuilding
 * and its answer does not say), the tree decides: a product is migrated only once its ARCH has deleted the uses files
 * (`uses.migrated` is sent after that, development stopped meanwhile), so a checkout, or its head commit, that still holds a
 * uses file is not in store mode and reads its files as before; one that holds none stops the command, as the uses data may
 * be held in the store alone and no reader can tell where to read it.
 * `ctx.usesFrom` ('store' or 'files'), set by `uses verify` alone, works a reader out one way or the other whatever the
 * store says, so that the two-way check compares the same command's output read from the files and from the store.
 */
export function storeMode(ctx) {
  if (ctx.usesFrom) return ctx.usesFrom === 'store';
  const m = storeMark(ctx);
  if (!m.service) return false;
  if (m.unsaid) {
    if (holdsUsesFiles(ctx.root, loadConfig(ctx.root) || {})) return false;
    throw new Fail(m.unsaid);
  }
  return m.storeOnly && m.migrated;
}

/**
 * Why a command may not run on this product (the owner's decision 5, 9 Dec: "the system should not run on an un-migrated
 * system"), or null where it may: its store holds products in store mode (`caps.store_only`) and has not recorded this one's
 * migration. Where the store cannot say, the tree decides as storeMode does: a checkout that still holds a uses file is not
 * migrated (refused), one that holds none is. The GitHub backend (no state service) is never refused.
 */
export function unmigratedReason(ctx) {
  const m = storeMark(ctx);
  if (!m.service) return null;
  const not = m.unsaid ? holdsUsesFiles(ctx.root, loadConfig(ctx.root) || {}) : m.storeOnly && !m.migrated;
  return not ? 'this product\'s uses data has not been moved into its store, and this tool reads it from the store alone: its ARCH runs `uses migrate`, `uses verify` and `uses migrate --mark` first' : null;
}

// Whether the checkout's folder, or its head commit, holds any uses file under the modules folder (a product not migrated).
function holdsUsesFiles(root, cfg) {
  const dir = dirname(usesPath(cfg, 'x'));
  const folder = join(root, dir);
  if (existsSync(folder) && readdirSync(folder).some((f) => f.endsWith('.uses.json'))) return true;
  const r = git(['ls-tree', '--name-only', 'HEAD', `${dir}/`], { cwd: root, allowFail: true });
  return r.code === 0 && r.stdout.split('\n').some((f) => f.endsWith('.uses.json'));
}

/** A failure that stops a command in store mode: the store's sets could not be read, and nothing else holds them. */
export function storeUnread(e, what = 'the uses data') {
  if (e instanceof Fail && /^the store's uses/.test(e.message)) return e;
  return new Fail(`the store's uses could not be read for ${what} (${String(e?.message || e).slice(0, 200)}); the store alone holds the uses data, so nothing is read in its place: run the command again once it answers`);
}

const ASK = 40; // modules to a question (the service's bound)
// A set is read a page of rows at a time, each page about this many bytes (the service answers at most 8 MB a page, and 400
// KB where it does not know `cap`), and put together here: a whole set asked for in one answer (`whole=on`, to 45 MB) ran the
// store out of memory (process/research/store-stalls-09dec.md). Each page is given WHOLE_TIMEOUT, as the whole set was
// (process/research/uses-whole-timeout-09dec.md); every other read keeps its own timeout.
export const USES_PAGE = 4 * 1024 * 1024;
export const WHOLE_TIMEOUT = 60000;
// A set that changes while its pages are read (made current, or replaced on its branch, meanwhile) is read again from its
// start, at most this many times more.
const REREAD = 2;

// The question's side, for GET /uses/module: the current sets; a branch's (its own, else the current set); a merge's side.
const sideOf = (at) => (at.pr != null && at.side ? { pr: at.pr, side: at.side } : at.branch ? { branch: at.branch } : {});

/**
 * Each named module's uses data in the store's set that `at` names (store mode): module -> the file put together again from
 * the set's rows (whole; a set sent in store mode carries no `written`), or null where it has none on that side. A branch
 * with no set of a module reads its current set (the store answers so); a merge's side that did not replace a module reads
 * its current set (the two sides differ only in the modules the merge replaced). A commit named alone is the set as merged:
 * the store addresses no set by an arbitrary commit. Each set's header and rows are read in pages (GET /uses/module with
 * `after` and `cap`, no `whole`) and put together here with the store's own reassemble, the very object `whole=on` gives. A
 * store that cannot be read stops the command (storeUnread).
 * With `each`, nothing is kept here: each module's data (or null) is handed to `each(module, data)` as its question (ASK
 * modules) is answered, each module once, and the caller keeps what it needs of it, so no more than one question's sets are
 * held at a time (a product's every set together ran ARCH's machine out of memory, 9 Dec); the answer is then the modules
 * handed, in that order.
 */
export function storeUses(ctx, modules, at = {}, { each = null } = {}) {
  const cfg = loadConfig(ctx.root) || {};
  const call = { call: ctx.serviceCall, timeoutMs: WHOLE_TIMEOUT };
  const out = new Map();
  const given = [];
  const give = each ? (m, d) => { if (!out.has(m)) { out.set(m, true); given.push(m); } each(m, d); } : (m, d) => out.set(m, d);
  const what = (ms) => `${ms.slice(0, 3).join(', ')}${ms.length > 3 ? ' and more' : ''}`;
  // a read, so asked once more where the store did not answer: about 1 in 20 of the largest sets' reads came back as a server
  // error on 9 Dec, the next read of the same set whole
  const page = (ms, side, after) => {
    const once = () => serviceView(cfg, 'uses/module', { modules: ms.join(','), ...side, after, cap: USES_PAGE, paged: 'on' }, call) || {};
    try { try { return once(); } catch (e) { if (!e?.unreachable) throw e; return once(); } } catch (e) { throw storeUnread(e, what(ms)); }
  };
  // the sets of `ms` on `side`, read page by page from their first row: { sets, rows: module -> [row], none, missing }, or
  // null where a set changed while it was read
  const pages = (ms, side) => {
    let sets = null; let none = []; let missing = [];
    const rows = {};
    let after = 0;
    for (;;) {
      const r = page(ms, side, after);
      const now = r.sets || {};
      if (!sets) { sets = now; none = r.none || []; missing = r.missing || []; } else if (Object.keys(sets).some((m) => now[m]?.set !== sets[m].set)) return null;
      for (const x of r.rows || []) if (sets[x.module]?.set === x.set) (rows[x.module] ||= []).push(x.row);
      if (r.next == null || r.next <= after) break;
      after = r.next;
    }
    return { sets, rows, none, missing };
  };
  const ask = (ms, side) => {
    const missing = [];
    for (let i = 0; i < ms.length; i += ASK) {
      const part = ms.slice(i, i + ASK);
      let got = null;
      for (let n = 0; !got && n <= REREAD; n++) got = pages(part, side);
      if (!got) throw storeUnread(new Error('its sets changed each time they were read'), what(part));
      // the question's sets put together first, then handed on (a failure of the caller's `each` is its own, not the store's)
      const sets = [];
      for (const [m, e] of Object.entries(got.sets)) {
        try { sets.push([m, reassemble(e.head, got.rows[m] || [])]); } catch (err) { throw storeUnread(new Error(`its set could not be put together again (${err.message})`), m); }
      }
      for (const [m, d] of sets) give(m, d);
      for (const m of got.none) give(m, null);
      missing.push(...got.missing);
    }
    return missing;
  };
  const want = [...new Set([].concat(modules))];
  const side = sideOf(at);
  const missing = ask(want, side);
  // a merge's side with no set of its own for the module: the merge did not replace it, so it reads its current set
  for (const m of side.pr != null ? ask(missing, {}) : missing) give(m, null);
  for (const m of want) if (!out.has(m)) give(m, null);
  return each ? given : out;
}

/** A reader of a folder's uses files alone (a product written out, which the caller has filled where it must). */
export const folderReader = (dir, cfg) => (module) => readUses(dir, module, { cfg });

/**
 * A reader of the set `at` names: (module) -> its uses data, or null where it has none (or none that reads). In store mode
 * from the store, each module asked once; `prefetch` names the modules a reader will ask, asked together at the first read.
 * `keep` (data -> the part of it the reader needs) is what the reader holds of each module's set in store mode, taken as
 * each question's sets arrive (storeUses `each`), so a reader that prefetches every module holds no more than one question's
 * whole sets at a time; it is given only data, never null. Outside store mode each file is read when asked, whole.
 */
export function usesReader(ctx, at = {}, { prefetch = null, keep = null } = {}) {
  if (storeMode(ctx)) {
    const got = new Map();
    let first = true;
    return (module) => {
      if (!got.has(module)) {
        const want = first && prefetch ? [...new Set([module, ...prefetch])] : [module];
        first = false;
        storeUses(ctx, want, at, { each: (m, d) => got.set(m, d && keep ? keep(d) : d) });
      }
      return got.get(module) ?? null;
    };
  }
  const root = at.dir ?? ctx.root;
  const ref = at.dir ? undefined : at.commit;
  return (module) => readUses(root, module, { cfg: at.cfg, ref });
}

/**
 * The modules among `modules` whose uses in the set `at` name one of `names`, as a provider, a use's provider or an order
 * fault's provider: for code that asks only who names a module (usescmd.mjs modulesToWrite). In store mode, among the current
 * sets (`at` names them: the store's index of names answers those alone), from the store's targeted index: the rows naming
 * them (GET /uses/rows, of kinds use, mock and order-fault), only their modules kept, never every module's set; a set's
 * `providers` are its uses' providers (notice/refs.mjs), so its rows say all its header does. Else each module's file in turn.
 */
export function usesNaming(ctx, names, modules, at = { current: true }) {
  const want = new Set(names);
  if (!want.size) return new Set();
  const named = new Set();
  if (storeMode(ctx)) {
    const cfg = loadConfig(ctx.root) || {};
    const each = (x) => { if (want.has(x.row?.v?.provider)) named.add(x.module); };
    try { storeRowsNaming(cfg, { call: ctx.serviceCall }, [...want].sort(), { kinds: ['use', 'mock', 'order-fault'], each }); } catch (e) { throw storeUnread(e, `the modules naming ${[...want].slice(0, 3).join(', ')}${want.size > 3 ? ' and more' : ''}`); }
  } else {
    const read = usesReader(ctx, at);
    for (const m of modules) {
      const d = read(m);
      if ([...(d?.providers ?? []), ...(d?.uses ?? []).map((u) => u.provider), ...(d?.orderFaults ?? []).map((u) => u.provider)].some((p) => want.has(p))) named.add(m);
    }
  }
  return new Set(modules.filter((m) => named.has(m)));
}

/** Each named module's uses data in the set `at` names: module -> data, or null where it has none. */
export function usesFor(ctx, modules, at = {}) {
  if (storeMode(ctx)) return storeUses(ctx, modules, at);
  const read = usesReader(ctx, at);
  return new Map([].concat(modules).map((m) => [m, read(m)]));
}

/**
 * Whether a module's uses differ between two sets (each `at` with its `commit`; `to.cfg` names where the file is): whether
 * git sees its uses file differ between the two commits. In store mode, whether the store's two sets say the same (apart
 * from when they were written: usesfile.mjs sameUses): the branch's set against the current one, as the store addresses no
 * set by the commit where the branch left its base (G2).
 */
export function usesDiffer(ctx, module, from, to) {
  if (storeMode(ctx)) {
    const a = storeUses(ctx, [module], from).get(module);
    const b = storeUses(ctx, [module], to).get(module);
    return !(a == null && b == null) && !sameUses(a, b);
  }
  return !!git(['diff', '--name-only', from.commit, to.commit, '--', usesPath(to.cfg, module)], { cwd: ctx.root });
}

/**
 * Puts the store's sets (`at`) of the named modules into a product written out at `dir` as their uses files, and takes away
 * the file of each that has none there (store mode), so code that reads the folder's files reads the store's data, never a
 * file git still holds. With `all`, every uses file the folder holds goes first. Returns the modules written.
 */
export function fillFolder(ctx, dir, cfg, modules, at = {}, { all = false } = {}) {
  if (all) clearUses(dir, cfg);
  return putFiles(ctx, dir, cfg, modules, at);
}

// The store's sets (`at`) of the modules each as its uses file in the folder, or no file where it has none, each written as
// its question's sets arrive and then let go (storeUses `each`); `only` (module -> whether it is written in at all) leaves
// the others as they are. The modules written.
function putFiles(ctx, dir, cfg, modules, at, only = () => true) {
  const written = [];
  storeUses(ctx, modules, at, {
    each: (m, data) => {
      if (!only(m)) return;
      if (data) { writeUses(dir, m, data, { cfg }); written.push(m); } else rmSync(join(dir, usesPath(cfg, m)), { force: true });
    },
  });
  return written.sort();
}

/** Every uses file of a product written out at `dir` taken away (store mode: git's files are not the data). */
export function clearUses(dir, cfg) {
  const folder = join(dir, dirname(usesPath(cfg, 'x')));
  if (!existsSync(folder)) return;
  for (const f of readdirSync(folder)) if (f.endsWith('.uses.json')) rmSync(join(folder, f), { force: true });
}

/**
 * Puts each named module's uses file into a product written out at `dir` (at.commit its commit), for code that reads the
 * files of a side's folder (related). The folder holds the commit's files already; on the service backend a module whose
 * current set in the store is that very file is put together from the store's rows (usesstore.mjs readStoreUses). Returns
 * { store, files } (the modules read each way), or null on the GitHub backend. In store mode the store's set that `at` names
 * is put in, whatever the folder held: { store, files: [] }.
 */
export function fillSide(ctx, dir, modules, at) {
  if (storeMode(ctx)) return { store: fillFolder(ctx, dir, loadConfig(dir) || {}, [].concat(modules), at), files: [] };
  return readStoreUses(ctx, [{ dir, commit: at.commit }], { modules: [].concat(modules) });
}

/**
 * The two sides of a merge for the notice (`sides`: each { dir, tree, at }, at.commit its commit), filled for a change to
 * the modules `seeds`: on the service backend, the modules whose uses the notice must read are found from the store's
 * index and put together from its rows where it holds the file each side holds (usesstore.mjs targetUses). Returns what
 * targetUses returns ({ only, store, files, total }), or null on the GitHub backend, where the folders hold every file. In
 * store mode from the store's sets alone (storeSides), with `held`.
 */
export function fillSides(ctx, sides, { seeds, all = false }) {
  if (storeMode(ctx)) return storeSides(ctx, sides, seeds, { all });
  return targetUses(ctx, sides.map((s) => ({ dir: s.dir, commit: s.at.commit, tree: s.tree })), seeds);
}

/**
 * notify in store mode (`sides`: the product written out before and after the merge of pull request at.pr, each { dir,
 * tree, at }): every uses file git wrote out is taken away, and the modules whose uses the notice must read are found from
 * the store alone — the rows naming the changed providers among the current sets (GET /uses/rows), and the rows of the sets
 * the merge replaced (its before side, read whole: the two sides differ only in those modules), followed hop by hop as
 * targetUses follows them (selectUses) — and only their sets are written in, each side's from that side. Which modules have
 * a set on each side (`held`: { before, after }) is said apart, as the notice reads a module with a set it did not read as
 * one naming none of the changed modules, and one with none from its code. With `all` (a notice that reads every module's
 * uses: a new name answered by the gathered tables), every module's set on each side is written in. A store that cannot be
 * read stops the command. Returns { only, store, files: [], total, held }.
 */
export function storeSides(ctx, sides, seeds, { all = false } = {}) {
  const cfg = loadConfig(ctx.root) || {};
  const call = { call: ctx.serviceCall };
  const [B, A] = sides;
  const pr = A.at.pr;
  for (const s of sides) clearUses(s.dir, s.tree.cfg);
  let idx;
  try { idx = serviceView(cfg, 'uses', {}, call) || {}; } catch (e) { throw storeUnread(e, `the notice of pull request ${pr}`); }
  // the modules the merge replaced, and their set on each side (null: none); every other module is its current set both sides
  const replaced = new Map();
  for (const [m, list] of Object.entries(idx.past || {})) {
    const p = (list || []).find((x) => String(x.pr) === String(pr));
    if (p) replaced.set(m, { before: p.set ?? null, after: p.stale ? idx.modules?.[m]?.set ?? null : p.after ?? null });
  }
  const hasOn = (m, side) => (replaced.has(m) ? replaced.get(m)[side] != null : !!idx.modules?.[m]);
  const ids = [...new Set(sides.flatMap((s) => s.tree.modules.map((m) => m.id)))];
  const held = { before: ids.filter((m) => hasOn(m, 'before')).sort(), after: ids.filter((m) => hasOn(m, 'after')).sort() };
  const total = new Set([...held.before, ...held.after]).size;
  // each side's sets of the modules written into its folder as they arrive, a question at a time (putFiles), never all held
  const put = (s, modules, side) => putFiles(ctx, s.dir, s.tree.cfg, modules, { pr, side }, (m) => hasOn(m, side));
  if (all) {
    note(`reading the uses of ${total} module(s) …`);
    const store = new Set([...put(B, held.before, 'before'), ...put(A, held.after, 'after')]);
    return { only: null, store: [...store].sort(), files: [], total, held };
  }
  // the before sets of the modules the merge replaced, read whole, their rows asked of here (each set's rows kept as it
  // arrives); the rest asked of the store
  const local = [];
  storeUses(ctx, [...replaced.keys()].filter((m) => hasOn(m, 'before')), { pr, side: 'before' }, {
    each: (m, data) => { if (hasOn(m, 'before') && data && typeof data === 'object') for (const row of usesRows(data).rows) local.push({ module: m, row }); },
  });
  const kinds = ['use', 'mock', 'outside', 'order-fault', 'copy'];
  const rowsNaming = (names) => {
    const want = new Set(names);
    let rows;
    try { rows = storeRowsNaming(cfg, call, names, { kinds }); } catch (e) { throw storeUnread(e, `the notice of pull request ${pr}`); }
    return [...rows, ...local.filter((x) => kinds.includes(x.row.k) && rowNames(x.row).some((n) => want.has(n.name)))];
  };
  const trees = sides.map((s) => s.tree);
  const indexOf = (id) => trees.map((t) => t.byId.get(id)?.index).find((i) => i !== undefined) ?? -1;
  const caches = new Map(trees.map((t) => [t, new Map()]));
  const reachOf = (u) => new Set(trees.filter((t) => t.byId.has(u)).flatMap((t) => [...transitiveReach(t, t.byId.get(u), caches.get(t)).reach]));
  // a module with no set on a side is read from its code there, re-exports included (as targetUses follows them)
  const lacking = ids.filter((m) => sides.some((s, i) => s.tree.byId.has(m) && !hasOn(m, i === 0 ? 'before' : 'after')));
  const extra = lacking.some((m) => !hasOn(m, 'before') && !hasOn(m, 'after')) ? lacking : [];
  const { selected } = selectUses({ seeds, extra, rowsNaming, indexOf, reachOf });
  const chosen = [...selected].sort();
  // (a timed run, times.mjs: the rows that name the changed modules apart from the sets then read whole, and a line said first)
  mark('the rows naming the changed modules');
  note(`reading the uses of ${chosen.length} module(s) …`);
  const store = new Set([
    ...put(B, chosen.filter((m) => hasOn(m, 'before')), 'before'),
    ...put(A, chosen.filter((m) => hasOn(m, 'after')), 'after'),
  ]);
  return { only: chosen, store: [...store].sort(), files: [], total, held };
}

/** The checkout's branch and head commit as an `at` ({ branch, head, dir }), each null where git cannot say. */
export function checkoutAt(root) {
  const b = git(['branch', '--show-current'], { cwd: root, allowFail: true });
  const h = git(['rev-parse', '-q', '--verify', 'HEAD'], { cwd: root, allowFail: true });
  return { branch: b.code === 0 && b.stdout.trim() ? b.stdout.trim() : null, head: h.code === 0 ? h.stdout.trim() : null, dir: root };
}
