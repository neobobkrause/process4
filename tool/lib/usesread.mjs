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
// one home: every form is answered from the store's rows for it (GET /uses/of, read in pages bounded by bytes, the file put
// together again from them here: usesrows.mjs fileOf), never from a uses file, whatever git still holds; a store that cannot
// be read stops the command with its reason, as nothing else holds the data (no fallback to the files, G6). Outside store
// mode every form is read from the uses files, exactly as each reader read them before.
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { loadConfig } from './config.mjs';
import { readUses, starExportAt, usesPath, writeUses } from './usesfile.mjs';
import { selectUses, storeRows, storeRowsNaming } from './usesstore.mjs';
import { base, serviceView } from './stateservice.mjs';
import { Fail, git } from './util.mjs';
import { mark, note } from './times.mjs';
import { fileOf } from '../../service/src/usesrows.mjs';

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
 */
export function storeMode(ctx) {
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
  return not ? 'this product\'s uses data has not been moved into its store, and this tool reads it from the store alone: its ARCH runs `uses migrate` and `uses migrate --mark` first' : null;
}

// Whether the checkout's folder, or its head commit, holds any uses file under the modules folder (a product not migrated).
function holdsUsesFiles(root, cfg) {
  const dir = dirname(usesPath(cfg, 'x'));
  const folder = join(root, dir);
  if (existsSync(folder) && readdirSync(folder).some((f) => f.endsWith('.uses.json'))) return true;
  const r = git(['ls-tree', '--name-only', 'HEAD', `${dir}/`], { cwd: root, allowFail: true });
  return r.code === 0 && r.stdout.split('\n').some((f) => f.endsWith('.uses.json'));
}

/** A failure that stops a command in store mode: the store's uses could not be read, and nothing else holds them. */
export function storeUnread(e, what = 'the uses data') {
  if (e instanceof Fail && /^the store's uses/.test(e.message)) return e;
  return new Fail(`the store's uses could not be read for ${what} (${String(e?.message || e).slice(0, 200)}); the store alone holds the uses data, so nothing is read in its place: run the command again once it answers`);
}

const ASK = 40; // modules to a question (the service's bound)
// A module's rows are read a page at a time, each page about this many bytes (the service answers at most 8 MB a page, and 400
// KB where it does not know `cap`), and put together here. Each page is given WHOLE_TIMEOUT
// (process/research/uses-whole-timeout-09dec.md); every other read keeps its own timeout.
export const USES_PAGE = 4 * 1024 * 1024;
export const WHOLE_TIMEOUT = 60000;

// The line `at` names, for GET /uses/of: a branch's (its rows over the current ones), else the current rows.
const lineOf = (at) => at.branch || '';

/**
 * Each named module's uses data as the store's rows that `at` names give it (store mode): module -> the file put together
 * again from its rows (usesrows.mjs fileOf), or null where it has no uses there. A branch with no rows of a module reads its
 * current rows (the store answers so). A commit named alone is the rows as merged: the store addresses no rows by an
 * arbitrary commit. A store that cannot be read stops the command (storeUnread).
 * With `each`, nothing is kept here: each module's data (or null) is handed to `each(module, data)` as its question (ASK
 * modules) is answered, each module once, and the caller keeps what it needs of it, so no more than one question's modules
 * are held at a time (a product's every module together ran ARCH's machine out of memory, 9 Dec); the answer is then the
 * modules handed, in that order.
 */
export function storeUses(ctx, modules, at = {}, { each = null } = {}) {
  const cfg = loadConfig(ctx.root) || {};
  const call = { call: ctx.serviceCall, timeoutMs: WHOLE_TIMEOUT };
  const out = new Map();
  const given = [];
  const give = each ? (m, d) => { if (!out.has(m)) { out.set(m, true); given.push(m); } each(m, d); } : (m, d) => out.set(m, d);
  const what = (ms) => `${ms.slice(0, 3).join(', ')}${ms.length > 3 ? ' and more' : ''}`;
  const want = [...new Set([].concat(modules))];
  for (let i = 0; i < want.length; i += ASK) {
    const part = want.slice(i, i + ASK);
    let got;
    try { got = storeRows(cfg, call, part, { line: lineOf(at), cap: USES_PAGE }); } catch (e) { throw storeUnread(e, what(part)); }
    for (const m of part) give(m, got.none.includes(m) ? null : fileOf(m, got.rows[m] || []));
  }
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
 * rows (`at` names them: the store's lookup by name answers those alone): the rows naming them (GET /uses/users, of kinds
 * use, mock and order-fault), only their modules kept, never every module's rows; a module's `providers` are its uses'
 * providers (notice/refs.mjs), so its rows say all of them. Else each module's file in turn.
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
 * git sees its uses file differ between the two commits. In store mode, whether the branch (`to`) holds rows of its own for
 * the module (the store keeps a branch's row only where it differs from the current one), or uses for a module with none
 * current, as the store addresses no rows by the commit where the branch left its base (G2).
 */
export function usesDiffer(ctx, module, from, to) {
  if (storeMode(ctx)) {
    let idx;
    try { idx = serviceView(loadConfig(ctx.root) || {}, 'uses', {}, { call: ctx.serviceCall }) || {}; } catch (e) { throw storeUnread(e, module); }
    const n = idx.lines?.[lineOf(to)]?.[module];
    return n != null && (n > 0 || !idx.modules?.[module]);
  }
  return !!git(['diff', '--name-only', from.commit, to.commit, '--', usesPath(to.cfg, module)], { cwd: ctx.root });
}

/**
 * Puts the store's uses (`at`) of the named modules into a product written out at `dir` as their uses files, and takes away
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
 * Puts each named module's uses file into a product written out at `dir`, for code that reads the files of a side's folder
 * (related): in store mode the store's rows that `at` names, whatever the folder held: { store, files: [] }. Elsewhere the
 * folder holds the commit's files already: null.
 */
export function fillSide(ctx, dir, modules, at) {
  if (storeMode(ctx)) return { store: fillFolder(ctx, dir, loadConfig(dir) || {}, [].concat(modules), at), files: [] };
  return null;
}

/**
 * The two sides of a merge for the notice (`sides`: each { dir, tree, at }, at.commit its commit), filled for a change to
 * the modules `seeds`: in store mode from the store's rows alone (storeSides), with `held`; `facts` (() -> what changed in
 * each seed, read from its code: notify.mjs changedFacts) lets it read only the rows the notice can use. Elsewhere null: the
 * folders hold every file.
 */
export function fillSides(ctx, sides, { seeds, all = false, facts = null }) {
  if (storeMode(ctx)) return storeSides(ctx, sides, seeds, { all, facts });
  return null;
}

/**
 * notify in store mode (`sides`: the product written out before and after the merge of pull request at.pr, each { dir,
 * tree, at }): every uses file git wrote out is taken away, and the modules whose uses the notice must read are found from
 * the store alone, and only what the notice reads of them is written in. Which modules have a set on each side (`held`:
 * { before, after }) is said apart, as the notice reads a module with a set it did not read as one naming none of the
 * changed modules, and one with none from its code. Each module's rows are its current ones on both sides (the merge has
 * made the job's rows current; the store keeps no rows a merge replaced), read once and written into both folders. A store
 * that cannot be read stops the command. Returns { only, store, files: [], total, held }.
 * Three ways, each telling exactly what every module's whole uses tell (test/notify-reads.test.mjs):
 * - the rows alone (narrowSides): where `facts` says which items of the changed modules changed, only the rows the notice
 *   can use are asked for, and each module that has any is written as a uses file of those rows alone;
 * - the whole uses of the modules whose rows name a changed module (the current rows naming the changed providers, GET
 *   /uses/users, followed hop by hop: selectUses): where the rows alone cannot be proved to tell the same (narrowSides says
 *   where);
 * - with `all`, or where `facts` says a changed module has a new name the gathered tables answer (the notice then reads
 *   every module's uses: notice.mjs resolvesAnew), every module's set.
 * `ctx.noticeSets === 'whole'` (tests) reads as before the rows alone were read: the second way, so
 * that the two can be compared.
 */
export function storeSides(ctx, sides, seeds, { all = false, facts = null } = {}) {
  const cfg = loadConfig(ctx.root) || {};
  const call = { call: ctx.serviceCall };
  const pr = sides[1].at.pr;
  for (const s of sides) clearUses(s.dir, s.tree.cfg);
  const index = () => { try { return serviceView(cfg, 'uses', {}, call) || {}; } catch (e) { throw storeUnread(e, `the notice of pull request ${pr}`); } };
  const idx = index();
  const asBefore = ctx.noticeSets === 'whole';
  // what changed is read from the code first (a reader's run of many seconds: notify.mjs readFacts)
  const what = !all && !asBefore && typeof facts === 'function' ? facts() : null;
  const hasOn = (m) => !!idx.modules?.[m];
  const ids = [...new Set(sides.flatMap((s) => s.tree.modules.map((m) => m.id)))];
  const withSet = ids.filter(hasOn).sort();
  const held = { before: withSet, after: withSet };
  const total = withSet.length;
  // the modules' whole uses, each read once and written into both folders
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
  // a module with no uses on a side is read from its code there, re-exports included (as selectUses follows them)
  const extra = ids.filter((m) => !hasOn(m));
  if (what) {
    // a new name the gathered tables answer: the notice reads every module's uses, so every module's are read, once
    if (what.some((f) => (f.fresh || []).some((x) => /^[a-z]+:/.test(x)))) return everySet();
    return narrowSides(ctx, cfg, call, sides, seeds, what, { total, held, pr, extra, put });
  }
  const kinds = ['use', 'mock', 'outside', 'order-fault', 'copy'];
  const large = asBefore ? {} : { cap: USES_PAGE, timeoutMs: WHOLE_TIMEOUT };
  const rowsNaming = (names) => { try { return storeRowsNaming(cfg, call, names, { kinds, ...large }); } catch (e) { throw storeUnread(e, `the notice of pull request ${pr}`); } };
  const { selected } = selectUses({ seeds, extra, rowsNaming });
  const chosen = [...selected].sort();
  // (a timed run, times.mjs: the rows that name the changed modules apart from the uses then read whole, and a line said first)
  mark('the rows naming the changed modules');
  note(`reading the uses of ${chosen.length} module(s) …`);
  return { only: chosen, store: put(chosen).sort(), files: [], total, held };
}

const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const LIST_OF_KIND = { use: 'uses', mock: 'uses', outside: 'outside', 'order-fault': 'orderFaults', copy: 'copies' };
const UNDER = 12; // items to a question by `under` (the service's bound)
const ITEMS = 20; // items to a question by `items`, beside a question's other values
const handsOn = (row) => (row.k === 'use' || row.k === 'mock') && isObj(row.v) && (row.v.type === 're-export' || (row.v.item === '*' && row.v.type === 'import'));
const relabelOf = (row) => (row.k === 'outside' && isObj(row.v) && row.v.rule === 'S4' && typeof row.v.item === 'string' && isObj(row.v.relabels) && typeof row.v.relabels.provider === 'string' ? row.v.relabels : null);

/**
 * A uses file of some of a module's rows alone (`rows`, each { key, k, v } once): each list's entries in key order, as the
 * whole file put together from its rows holds them (usesrows.mjs fileOf). Only what the notice reads of a uses file is in it
 * (notice.mjs usesRead).
 */
export function narrowFile(module, rows) {
  const out = { module, uses: [], outside: [], orderFaults: [], copies: [] };
  for (const r of [...rows].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))) { const list = out[LIST_OF_KIND[r.k]]; if (list) list.push(r.v); }
  return out;
}

/**
 * notify's sides from the rows the notice can use alone (store mode). `facts`: for each
 * changed module read (a seed), { module, telling (its changed items that tell), handles (the handle kinds a changed member
 * is of), through (whether an item changed only inside kinds told member by member), fresh (its new items) }, as the reader
 * works them out from its code alone (notice.mjs changedItems). What the notice reads of a module's uses (notice.mjs
 * notice, usesRead), and so what is asked for, of every module's current rows:
 * - a use, mock or copy of a changed module's item that changed, or of a member or field of one (`matches`), or of the
 *   handle kind a changed member is of: the rows naming the module by those items (`under`, `items`);
 * - a place outside the standard and an order fault that name a changed module: those rows whole, whatever the item;
 * - a kind relabelled from a changed module's (an S4 place listing what it `relabels`), and each use of that kind in any
 *   module: the rows naming the relabelling module by that kind;
 * - where some module has no set on either side (it is read from its code, and what its imports hand on from the uses of
 *   the modules that have one: usesfile.mjs reExportsReached): the rows that hand a changed module on, and those that hand
 *   those modules on, hop by hop (`hands`), as selectUses follows them;
 * Every module with any such row is written into both folders as a uses file of those rows alone (narrowFile). Read whole all
 * the same: a module whose rows cannot say whether its file marks what each use does with a value (`value`), where an item
 * changed only inside kinds told member by member (the notice reads that of the whole file).
 * - where a changed module has a new plain name (a name may then resolve anew through an `export *`: notice.mjs
 *   resolvesAnew): each import of its module object (`*`), and, hop by hop, of each module that hands it on by an `export *`
 *   (read at the import's places in the two folders, as the notice reads them): every use and mock row naming that module, and,
 *   as it is then told of as a changed module is, its places outside the standard and its order faults (said in the
 *   answer's `narrow.handing`).
 */
function narrowSides(ctx, cfg, call, sides, seeds, facts, { held, total, pr, extra, put }) {
  const seedSet = new Set(seeds);
  const rowsOf = new Map(); // module -> Map(key -> row): the rows the notice can use
  const keep = (x) => {
    if (!rowsOf.has(x.module)) rowsOf.set(x.module, new Map());
    rowsOf.get(x.module).set(x.key, { key: x.key, ...x.row });
  };
  const ask = (names, o) => { try { return storeRowsNaming(cfg, call, names, { ...o, cap: USES_PAGE, timeoutMs: WHOLE_TIMEOUT }); } catch (e) { throw storeUnread(e, `the notice of pull request ${pr}`); } };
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
    // holds them all), and its places outside the standard and order faults (asked with the changed modules', below).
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
    for (const x of rows) if (x.row.k === 'use' && isStar(x.row.v) && at(x.row.v.where)) out.add(x.module);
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
  for (const [m, rows] of rowsOf) if (!whole.has(m)) files.set(m, narrowFile(m, [...rows.values()]));
  for (const [m, data] of files) for (const s of sides) writeUses(s.dir, m, data, { cfg: s.tree.cfg });
  const rest = [...whole].sort();
  if (rest.length) note(`reading the uses of ${rest.length} module(s) whole …`);
  const written = new Set([...files.keys(), ...put(rest)]);
  const only = [...new Set([...files.keys(), ...rest])].sort();
  return { only, store: [...written].sort(), files: [], total, held, narrow: { rows: [...files.keys()].sort(), whole: rest, handing: [...handing].sort() } };
}

/** The checkout's branch and head commit as an `at` ({ branch, head, dir }), each null where git cannot say. */
export function checkoutAt(root) {
  const b = git(['branch', '--show-current'], { cwd: root, allowFail: true });
  const h = git(['rev-parse', '-q', '--verify', 'HEAD'], { cwd: root, allowFail: true });
  return { branch: b.code === 0 && b.stdout.trim() ? b.stdout.trim() : null, head: h.code === 0 ? h.stdout.trim() : null, dir: root };
}
