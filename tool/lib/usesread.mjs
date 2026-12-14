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
import { readUses, sameUses, starExportAt, usesPath, writeUses } from './usesfile.mjs';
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

// The question's side, for GET /uses/module: the current sets; a branch's (its own, else the current set).
const sideOf = (at) => (at.branch ? { branch: at.branch } : {});

/**
 * Each named module's uses data in the store's set that `at` names (store mode): module -> the file put together again from
 * the set's rows (whole; a set sent in store mode carries no `written`), or null where it has none on that side. A branch
 * with no set of a module reads its current set (the store answers so). A commit named alone is the set as merged:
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
  for (const m of ask(want, sideOf(at))) give(m, null);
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
 * store mode from the store's sets alone (storeSides), with `held`; `facts` (() -> what changed in each seed, read from its
 * code: notify.mjs changedFacts) lets it read only the rows the notice can use.
 */
export function fillSides(ctx, sides, { seeds, all = false, facts = null }) {
  if (storeMode(ctx)) return storeSides(ctx, sides, seeds, { all, facts });
  return targetUses(ctx, sides.map((s) => ({ dir: s.dir, commit: s.at.commit, tree: s.tree })), seeds);
}

/**
 * notify in store mode (`sides`: the product written out before and after the merge of pull request at.pr, each { dir,
 * tree, at }): every uses file git wrote out is taken away, and the modules whose uses the notice must read are found from
 * the store alone, and only what the notice reads of them is written in. Which modules have a set on each side (`held`:
 * { before, after }) is said apart, as the notice reads a module with a set it did not read as one naming none of the
 * changed modules, and one with none from its code. Each module's set is its current one on both sides (the merge has made
 * the job's sets current; the store keeps no set a merge replaced), read once and written into both folders. A store that
 * cannot be read stops the command. Returns { only, store, files: [], total, held }.
 * Three ways, each telling exactly what every module's whole set tells (test/notify-reads.test.mjs):
 * - the rows alone (narrowSides): where the store takes the narrow question (`caps.narrow_rows`) and `facts` says which
 *   items of the changed modules changed, only the rows the notice can use are asked for, and each module that has any is
 *   written as a uses file of those rows alone;
 * - whole sets of the modules whose rows name a changed module (the rows naming the changed providers among the current
 *   sets, GET /uses/rows, followed hop by hop as targetUses follows them:
 *   selectUses): against a store from before the narrow question, and wherever the rows alone cannot be proved to tell the
 *   same (narrowSides says where);
 * - with `all`, or where `facts` says a changed module has a new name the gathered tables answer (the notice then reads
 *   every module's uses: notice.mjs resolvesAnew), every module's set.
 * `ctx.noticeSets === 'whole'` (tests, and uses verify --reads) reads as before the rows alone were read: the second way, so
 * that the two can be compared.
 */
export function storeSides(ctx, sides, seeds, { all = false, facts = null } = {}) {
  const cfg = loadConfig(ctx.root) || {};
  const call = { call: ctx.serviceCall };
  const pr = sides[1].at.pr;
  for (const s of sides) clearUses(s.dir, s.tree.cfg);
  const index = () => { try { return serviceView(cfg, 'uses', {}, call) || {}; } catch (e) { throw storeUnread(e, `the notice of pull request ${pr}`); } };
  let idx = index();
  const asBefore = ctx.noticeSets === 'whole';
  // what changed is read from the code first (a reader's run of many seconds: notify.mjs readFacts), and the index again
  // after it, so that the sets the rows are then compared with are those current when the rows are read
  let what = null;
  if (!all && !asBefore && idx.caps?.narrow_rows && typeof facts === 'function') { what = facts(); idx = index(); }
  const hasOn = (m) => !!idx.modules?.[m];
  const ids = [...new Set(sides.flatMap((s) => s.tree.modules.map((m) => m.id)))];
  const withSet = ids.filter(hasOn).sort();
  const held = { before: withSet, after: withSet };
  const total = withSet.length;
  // the modules' whole sets, each read once and written into both folders
  const put = (modules) => {
    const written = new Set();
    storeUses(ctx, modules.filter(hasOn), {}, {
      each: (m, data) => {
        for (const s of sides) { if (data) writeUses(s.dir, m, data, { cfg: s.tree.cfg }); else rmSync(join(s.dir, usesPath(s.tree.cfg, m)), { force: true }); }
        if (data) written.add(m);
      },
    });
    return [...written];
  };
  const everySet = () => {
    note(`reading the uses of ${total} module(s) …`);
    return { only: null, store: put(withSet).sort(), files: [], total, held };
  };
  if (all) return everySet();
  // a module with no set on a side is read from its code there, re-exports included (as targetUses follows them)
  const extra = ids.filter((m) => !hasOn(m));
  if (what && idx.caps?.narrow_rows) {
    // a new name the gathered tables answer: the notice reads every module's uses, so every set is read, once
    if (what.some((f) => (f.fresh || []).some((x) => /^[a-z]+:/.test(x)))) return everySet();
    const got = narrowSides(ctx, cfg, call, sides, seeds, what, { idx, held, total, pr, extra, put });
    if (got) return got;
  }
  const kinds = ['use', 'mock', 'outside', 'order-fault', 'copy'];
  const large = !asBefore && idx.caps?.narrow_rows ? { cap: USES_PAGE, timeoutMs: WHOLE_TIMEOUT } : {};
  const rowsNaming = (names) => { try { return storeRowsNaming(cfg, call, names, { kinds, ...large }); } catch (e) { throw storeUnread(e, `the notice of pull request ${pr}`); } };
  const { selected } = selectUses({ seeds, extra, rowsNaming });
  const chosen = [...selected].sort();
  // (a timed run, times.mjs: the rows that name the changed modules apart from the sets then read whole, and a line said first)
  mark('the rows naming the changed modules');
  note(`reading the uses of ${chosen.length} module(s) …`);
  return { only: chosen, store: put(chosen).sort(), files: [], total, held };
}

// A change of a set while the rows alone were read: the sets are read whole in their place.
class SetChanged extends Error {}
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const LIST_OF_KIND = { use: 'uses', mock: 'uses', outside: 'outside', 'order-fault': 'orderFaults', copy: 'copies' };
const UNDER = 12; // items to a question by `under` (the service's bound)
const ITEMS = 20; // items to a question by `items`, beside a question's other values
const handsOn = (row) => (row.k === 'use' || row.k === 'mock') && isObj(row.v) && (row.v.type === 're-export' || (row.v.item === '*' && row.v.type === 'import'));
const relabelOf = (row) => (row.k === 'outside' && isObj(row.v) && row.v.rule === 'S4' && typeof row.v.item === 'string' && isObj(row.v.relabels) && typeof row.v.relabels.provider === 'string' ? row.v.relabels : null);

/**
 * A uses file of some of a set's rows alone (`rows`, each once): its lists in their order, each entry as the whole file holds
 * it (an entry cut into parts put together again: usesrows.mjs reassemble). Null where a part of an entry is missing. Only
 * what the notice reads of a uses file is in it (notice.mjs usesRead).
 */
export function narrowFile(module, rows) {
  const lists = { uses: new Map(), outside: new Map(), orderFaults: new Map(), copies: new Map() };
  for (const r of rows) {
    const list = lists[LIST_OF_KIND[r.k]];
    if (!list) continue;
    if (r.p == null) { list.set(r.i, { v: r.v }); continue; }
    if (!list.has(r.i)) list.set(r.i, { n: r.n, f: r.f, ps: [] });
    const e = list.get(r.i);
    if (!e.ps) return null;
    e.ps[r.p] = r.v;
  }
  const out = { module };
  for (const [key, list] of Object.entries(lists)) {
    out[key] = [];
    for (const i of [...list.keys()].sort((a, b) => a - b)) {
      const e = list.get(i);
      if (!e.ps) { out[key].push(e.v); continue; }
      if (e.ps.length !== e.n) return null;
      for (let p = 0; p < e.n; p++) if (e.ps[p] === undefined) return null;
      out[key].push({ ...e.ps[0], [e.f]: e.ps.flatMap((x) => x[e.f]) });
    }
  }
  return out;
}

/**
 * notify's sides from the rows the notice can use alone (store mode, a store with `caps.narrow_rows`). `facts`: for each
 * changed module read (a seed), { module, telling (its changed items that tell), handles (the handle kinds a changed member
 * is of), through (whether an item changed only inside kinds told member by member), fresh (its new items) }, as the reader
 * works them out from its code alone (notice.mjs changedItems). What the notice reads of a module's uses (notice.mjs
 * notice, usesRead), and so what is asked for, of every module's current set:
 * - a use, mock or copy of a changed module's item that changed, or of a member or field of one (`matches`), or of the
 *   handle kind a changed member is of: the rows naming the module by those items (`under`, `items`);
 * - a place outside the standard and an order fault that name a changed module: those rows whole, whatever the item;
 * - a kind relabelled from a changed module's (an S4 place listing what it `relabels`), and each use of that kind in any
 *   module: the rows naming the relabelling module by that kind;
 * - where some module has no set on either side (it is read from its code, and what its imports hand on from the uses of
 *   the modules that have one: usesfile.mjs reExportsReached): the rows that hand a changed module on, and those that hand
 *   those modules on, hop by hop (`hands`), as selectUses follows them;
 * Every module with any such row is written into both folders as a uses file of those rows alone (narrowFile). Read whole all the same: a module whose rows cannot say
 * whether its file marks what each use does with a value (`value`), where an item changed only inside kinds told member by
 * member (the notice reads that of the whole file), and one with a part of an entry missing.
 * - where a changed module has a new plain name (a name may then resolve anew through an `export *`: notice.mjs
 *   resolvesAnew): each import of its module object (`*`), and, hop by hop, of each module that hands it on by an `export *`
 *   (read at the import's places in the two folders, as the notice reads them): every use and mock row naming that module, and,
 *   as it is then told of as a changed module is, its places outside the standard and its order faults (said in the
 *   answer's `narrow.handing`).
 * Null, for every selected module's set to be read whole as before (storeSides), where a set changed while its rows were read.
 */
function narrowSides(ctx, cfg, call, sides, seeds, facts, { idx, held, total, pr, extra, put }) {
  const fail = (e) => { throw e instanceof SetChanged ? e : storeUnread(e, `the notice of pull request ${pr}`); };
  const seedSet = new Set(seeds);
  const rowsOf = new Map(); // module -> Map(place -> row): the rows the notice can use
  const keep = (x) => {
    if (idx.modules?.[x.module]?.set !== x.set) throw new SetChanged(x.module);
    if (!rowsOf.has(x.module)) rowsOf.set(x.module, new Map());
    rowsOf.get(x.module).set(`${x.row.k === 'mock' ? 'use' : x.row.k}|${x.row.i}|${x.row.p ?? ''}`, x.row);
  };
  const ask = (names, o) => { try { return storeRowsNaming(cfg, call, names, { ...o, cap: USES_PAGE, timeoutMs: WHOLE_TIMEOUT }); } catch (e) { return fail(e); } };
  try {
    // a changed module's changed items, and what is under them; the handle kinds; its module object where it has a new plain name
    const trees = [sides[1].tree, sides[0].tree]; // as the notice reads an `export *` line: after first (notice.mjs resolvesAnew)
    const handing = new Set(); // the modules that hand a changed module's names on by `export *`, and those that hand those on
    const everyUse = new Map(); // a handing module -> every use and mock row naming it (asked once)
    for (const f of facts) {
      if (!seedSet.has(f.module)) continue;
      const plain = (f.fresh || []).filter((x) => !/[.#:]/.test(x));
      const under = [...new Set(f.telling || [])];
      const items = [...new Set([...(f.handles || []), ...(plain.length ? ['*'] : [])])];
      const got = [];
      for (let i = 0; i < under.length; i += UNDER) got.push(...ask([f.module], { kinds: ['use', 'mock', 'copy'], under: under.slice(i, i + UNDER) }));
      for (let i = 0; i < items.length; i += ITEMS) got.push(...ask([f.module], { kinds: ['use', 'mock', 'copy'], items: items.slice(i, i + ITEMS) }));
      for (const x of got) keep(x);
      if (!plain.length) continue;
      // A new plain name may resolve anew through a module that hands the changed module's names on by `export *` (notice.mjs
      // resolvesAnew): the notice follows each import of the module object (`*`) that stands at an `export *` line, hop by
      // hop, and for each module that hands on so reads every use of the new names through it (as its provider, or by a
      // route through it), then tells of that module as of a changed one. So, hop by hop: the rows importing the module
      // object (asked above by the item `*`; of a handing module, among every use row naming it), each tried at its places
      // as the notice tries it (starExportAt, the same code on the same two folders); and of each module that hands on,
      // every use and mock row naming it (a route's item is the middle module's, not the name used, so no question by item
      // holds them all), and its places outside the standard and order faults (asked with the changed modules', below). A
      // module whose importing rows cannot be put together (a part missing) is taken as handing on: more rows are read, never
      // fewer.
      const mine = new Set(); // as resolvesAnew's handsOn, for this changed module
      const todo = [f.module];
      while (todo.length) {
        const p = todo.shift();
        const rows = p === f.module ? got : everyUseOf(p);
        for (const m of starExporters(rows, p)) {
          if (m === f.module || mine.has(m)) continue;
          mine.add(m); handing.add(m); todo.push(m);
        }
      }
    }
    // (hoisted: declared as functions so the loop above reads top to bottom)
    function everyUseOf(m) {
      if (!everyUse.has(m)) {
        const rows = ask([m], { kinds: ['use', 'mock'] });
        for (const x of rows) keep(x);
        everyUse.set(m, rows);
      }
      return everyUse.get(m);
    }
    // the modules with an import of `p`'s module object at an `export *` line, among `rows`
    function starExporters(rows, p) {
      const isStar = (v) => isObj(v) && v.provider === p && v.item === '*' && v.type === 'import';
      const at = (where) => (Array.isArray(where) ? where : []).some((w) => isObj(w) && starExportAt(trees, w));
      const out = new Set();
      const cut = new Map(); // `${module}|${i}` -> { n, seen, hit } of an entry cut into parts
      for (const x of rows) {
        if (x.row.k !== 'use' || !isStar(x.row.v)) continue;
        if (x.row.p == null) { if (at(x.row.v.where)) out.add(x.module); continue; }
        const k = `${x.module}|${x.row.i}`;
        if (!cut.has(k)) cut.set(k, { module: x.module, n: x.row.n, seen: new Set(), hit: false });
        const c = cut.get(k);
        c.seen.add(x.row.p);
        if (at(x.row.v.where)) c.hit = true;
      }
      for (const c of cut.values()) if (c.hit || c.seen.size !== c.n) out.add(c.module);
      return out;
    }
    const tellers = [...new Set([...seedSet, ...handing])];
    // the places outside the standard and the order faults that name a changed module (or one that hands its new names on)
    const named = ask([...tellers].sort(), { kinds: ['outside', 'order-fault'] });
    for (const x of named) keep(x);
    // the kinds relabelled from a changed module's, and their uses anywhere
    const copies = new Map(); // relabelling module -> its kinds
    for (const x of named) {
      const r = relabelOf(x.row);
      if (!r || !seedSet.has(r.provider) || /[.#]/.test(x.row.v.item)) continue;
      if (!copies.has(x.module)) copies.set(x.module, new Set());
      copies.get(x.module).add(x.row.v.item);
    }
    for (const [m, kindsOf] of copies) {
      const under = [...kindsOf].sort();
      for (let i = 0; i < under.length; i += UNDER) for (const x of ask([m], { kinds: ['use', 'mock'], under: under.slice(i, i + UNDER) })) keep(x);
    }
    // where a module is read from its code: the rows that hand a changed module on, hop by hop
    if (extra.length) {
      const names = new Set([...tellers, ...extra]);
      const asked = new Set();
      for (;;) {
        const now = [...names].filter((n) => !asked.has(n)).sort();
        if (!now.length) break;
        for (const n of now) asked.add(n);
        for (const x of ask(now, { kinds: ['use', 'mock'], hands: true })) {
          if (!handsOn(x.row) || !names.has(x.row.v.provider) || x.row.v.provider === x.module) continue;
          keep(x);
          names.add(x.module);
        }
      }
    }
    mark('the rows naming the changed modules');
    // a module read whole all the same: whether its file marks what each use does with a value cannot be said from its rows
    const whole = new Set();
    if (facts.some((f) => f.through)) {
      for (const [m, rows] of rowsOf) {
        const uses = [...rows.values()].filter((r) => r.k === 'use' || r.k === 'mock');
        if (uses.some((r) => seedSet.has(r.v?.provider)) && !uses.some((r) => typeof r.v?.value === 'string')) whole.add(m);
      }
    }
    const files = new Map();
    for (const [m, rows] of rowsOf) {
      if (whole.has(m)) continue;
      const data = narrowFile(m, [...rows.values()]);
      if (data) files.set(m, data); else whole.add(m);
    }
    // nothing is written until every row is read: a set that changed meanwhile leaves the folders to the whole sets
    for (const [m, data] of files) for (const s of sides) writeUses(s.dir, m, data, { cfg: s.tree.cfg });
    const rest = [...whole].sort();
    if (rest.length) note(`reading the uses of ${rest.length} module(s) whole …`);
    const written = new Set([...files.keys(), ...put(rest)]);
    const only = [...new Set([...files.keys(), ...rest])].sort();
    return { only, store: [...written].sort(), files: [], total, held, narrow: { rows: [...files.keys()].sort(), whole: rest, handing: [...handing].sort() } };
  } catch (e) {
    if (!(e instanceof SetChanged)) throw e;
    for (const s of sides) clearUses(s.dir, s.tree.cfg);
    return null;
  }
}

/** The checkout's branch and head commit as an `at` ({ branch, head, dir }), each null where git cannot say. */
export function checkoutAt(root) {
  const b = git(['branch', '--show-current'], { cwd: root, allowFail: true });
  const h = git(['rev-parse', '-q', '--verify', 'HEAD'], { cwd: root, allowFail: true });
  return { branch: b.code === 0 && b.stdout.trim() ? b.stdout.trim() : null, head: h.code === 0 ? h.stdout.trim() : null, dir: root };
}
