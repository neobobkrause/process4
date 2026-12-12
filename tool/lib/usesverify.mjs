// uses verify [--merges N]: the migration's two-way check (the uses data in the store only, U3; the decided safe shape, step
// 3; process/research/uses-store-only-09dec.md), run by the product's ARCH after `uses migrate` has sent both lines and before
// any uses file is deleted. It reads git, GitHub and the store, and writes nothing but its own record:
// (a) every module's uses file put together again from the store's rows (its current set, and its set on main) and compared
//     byte for byte with git's file at the tranche tip and at main: a set whose text is not the file's, or a module with a
//     file on one side and none on the other, is a difference;
// (b) behaviour both ways: over the last N merged pull requests into the tranche branch (default 5), each merge's notices
//     worked out reading the files and reading the store (store mode forced for the check alone: ctx.usesFrom), nothing
//     posted (notify.mjs mergeNotices), and the told modules and what each is told compared (a merge whose notify is done
//     with the users' uses read at the tip both ways, below); then, at the tip, each told
//     module's related tests (with the reasons it was told) and its check, worked out both ways and compared.
// Each difference is printed and the command exits 1. On a clean check it writes the store's `uses-verify` record ({ tip,
// main, sets, mainSets, merges, passed, at }), which `uses migrate --mark` reads before it records the migration.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig, readAt } from './config.mjs';
import { branchTip, chosenModules, migrationTip, modulesWithUses, serviceCfg, storeLine, usesIndexOrFail } from './migrate.mjs';
import { mergeNotices, writeOut } from './notify.mjs';
import { check } from './notice/check.mjs';
import { loadTree } from './notice/model.mjs';
import { relatedList } from './notice/related.mjs';
import { loadReader } from './notice/ts.mjs';
import { serviceReadRecords, serviceWriteRecord } from './stateservice.mjs';
import { usesPath, usesText } from './usesfile.mjs';
import { storeMode, storeUses, usesReader } from './usesread.mjs';
import { blobId } from './usesstore.mjs';
import { Fail, fail, git, now } from './util.mjs';

export const VERIFY_RECORD = 'uses-verify';
const MERGES = 5;

// GitHub as the check reads it: the reads the notices make, each asked once for both ways; anything else refused, so the
// check can write nothing there (a notice is worked out, never posted).
const READS = ['getPR', 'comments', 'allPRs'];
function readOnly(gh) {
  const seen = new Map();
  return new Proxy(gh, {
    get(t, k) {
      if (!READS.includes(k)) return typeof t[k] === 'function' ? () => { throw new Error(`uses verify reads GitHub only (${String(k)} was asked)`); } : t[k];
      return (...args) => {
        const key = `${String(k)}:${JSON.stringify(args)}`;
        if (!seen.has(key)) seen.set(key, t[k](...args));
        return seen.get(key);
      };
    },
  });
}

// The line where two texts first differ (1-based), for a difference's words.
function firstLine(a, b) {
  const x = a.split('\n'), y = b.split('\n');
  let i = 0;
  while (i < x.length && i < y.length && x[i] === y[i]) i += 1;
  return i + 1;
}

/**
 * (a) Each module's set on one line of the store against git's uses file at that line's commit, byte for byte: the set put
 * together again (usesText) must have the very object id git's file has. Returns the differences' words.
 */
function compareLine(ctx, svcCfg, idx, line, only = null) {
  const cfg = loadConfig(ctx.root, line.commit) || svcCfg;
  const inGit = modulesWithUses(ctx.root, cfg, line.commit).filter((m) => !only || only.has(m));
  // each set compared as its question's sets arrive, none held after (storeUses `each`); the differences in module order
  const found = [];
  const each = (m, data) => {
    const rel = usesPath(cfg, m);
    const r = git(['rev-parse', '-q', '--verify', `${line.commit}:${rel}`], { cwd: ctx.root, allowFail: true });
    const blob = r.code === 0 ? r.stdout.trim() : null;
    if (blob && !data) found.push([m, `${m}: git holds its uses file at ${line.name} (${line.commit.slice(0, 10)}), the store no set there`]);
    else if (!blob && data) found.push([m, `${m}: the store holds a set at ${line.name}, git no uses file there (${line.commit.slice(0, 10)})`]);
    else if (blob && data) {
      const text = usesText(data);
      if (blobId(text, blob) !== blob) found.push([m, `${m}: the store's set at ${line.name}, put together again, is not git's file byte for byte (from line ${firstLine(text, readAt(ctx.root, rel, line.commit) ?? '')})`]);
    }
  };
  if (only) storeUses(ctx, [...only].sort(), line.at === 'main' ? { branch: 'main' } : { current: true }, { each });
  else storeLine(ctx, idx, line.at, inGit, { each });
  return found.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, words]) => words);
}

// A told module's reasons as compared: the same data reads the same reasons, in the same order.
const toldMap = (told) => new Map(told.map((t) => [`${t.from} -> ${t.module}`, t]));
// What a reason names, as a difference's line shows it; of a told module's reasons, the first NAMES_SHOWN and how many more
// (the two whole lists of one merge on civicsmith, 12 Dec 2026, were 1.6 MB of one line, and the same both ways).
const nameOf = (r) => r.item || r.mock || r.outside || r.orderFault || 'no item';
const NAMES_SHOWN = 20;
const named = (t) => {
  const all = [...new Set(t.uses.flatMap((r) => [r.item, r.mock, r.outside, r.orderFault].filter(Boolean)))];
  return `${all.slice(0, NAMES_SHOWN).join(', ') || 'no item'}${all.length > NAMES_SHOWN ? `, and ${all.length - NAMES_SHOWN} more` : ''} [${t.uses.length} reason(s)]`;
};
const REASONS_SHOWN = 3; // differing reasons whose differing fields are shown
const VALUE_SHOWN = 300; // characters of a differing field's value
const shown = (v) => { const t = v === undefined ? 'absent' : JSON.stringify(v); return t.length > VALUE_SHOWN ? `${t.slice(0, VALUE_SHOWN)}… (${t.length} characters)` : t; };

/**
 * Where two lists of one told module's reasons differ, in words: how many reasons differ, and for the first REASONS_SHOWN of
 * them the name of each field that differs with its value each way, cut to VALUE_SHOWN characters. The names a line lists
 * (`named`) are only `item`, `mock`, `outside` and `orderFault`; the comparison is of every field of every reason, in order
 * (found, namedBy, changes, why, items, route, copy, members, places, before, after, cut, typeError, whole, noUsesFile and
 * the order of the keys themselves), so two lists that print the same names can still differ: this says in what.
 * @param a,b the reasons each way  @param first,second what each way is called
 */
export function reasonsDiffer(a, b, [first, second] = ['the first', 'the second']) {
  const parts = [];
  if (a.length !== b.length) parts.push(`${a.length} reason(s) ${first}, ${b.length} ${second}`);
  const at = [];
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) if (JSON.stringify(a[i]) !== JSON.stringify(b[i])) at.push(i);
  // the same reasons in another order: said so, as no field of any one reason then differs
  const sorted = (l) => l.map((r) => JSON.stringify(r)).sort().join('\n');
  if (at.length && a.length === b.length && sorted(a) === sorted(b)) parts.push('the same reasons in another order');
  parts.push(`${at.length} reason(s) differ`);
  for (const i of at.slice(0, REASONS_SHOWN)) {
    const x = a[i], y = b[i];
    if (!x || !y) { parts.push(`reason ${i + 1} (${nameOf(x || y)}) only ${x ? first : second}`); continue; }
    const fields = [...new Set([...Object.keys(x), ...Object.keys(y)])].filter((k) => JSON.stringify(x[k]) !== JSON.stringify(y[k]));
    const words = fields.map((k) => `${k}: ${shown(x[k])} ${first}, ${shown(y[k])} ${second}`);
    if (!fields.length) words.push(`the same fields in another order of keys: ${Object.keys(x).join(',')} ${first}, ${Object.keys(y).join(',')} ${second}`);
    parts.push(`reason ${i + 1} (${shown(nameOf(x))}${nameOf(x) === nameOf(y) ? '' : `, ${shown(nameOf(y))} ${second}`}) differs in ${words.join('; ')}`);
  }
  if (at.length > REASONS_SHOWN) parts.push(`and ${at.length - REASONS_SHOWN} more differing reason(s) not shown`);
  return parts.join('; ');
}

/** (b) One merge's notices, worked out both ways (`both`: from -> mergeNotices' answer, or { error }), compared. */
function compareNotices(n, both, [first, second] = ['reading the files', 'reading the store']) {
  const { files, store } = both;
  if (files.error || store.error) {
    if (first !== 'reading the files') return [`pull request ${n}: its notices could not be worked out ${files.error && store.error ? 'either way' : files.error ? first : second} (${files.error || store.error})`];
    return files.error === store.error ? [`pull request ${n}: its notices could not be worked out either way (${files.error})`]
      : [`pull request ${n}: its notices ${files.error ? `could not be worked out from the files (${files.error})` : 'were worked out from the files'}, ${store.error ? `not from the store (${store.error})` : 'and from the store'}`];
  }
  const f = toldMap(files.told), s = toldMap(store.told);
  const out = [];
  for (const k of [...new Set([...f.keys(), ...s.keys()])].sort()) {
    const a = f.get(k), b = s.get(k);
    if (!b) out.push(`pull request ${n}: ${k.split(' -> ')[1]} is told of ${k.split(' -> ')[0]} ${first}, not ${second}`);
    else if (!a) out.push(`pull request ${n}: ${k.split(' -> ')[1]} is told of ${k.split(' -> ')[0]} ${second}, not ${first}`);
    else if (JSON.stringify(a.uses) !== JSON.stringify(b.uses)) out.push(`pull request ${n}: what ${a.module} is told of ${a.from} differs (${first.replace(/^reading /, '')}: ${named(a)}; ${second.replace(/^reading /, '')}: ${named(b)}): ${reasonsDiffer(a.uses, b.uses, [first, second])}`);
  }
  return out;
}

// One output worked out both ways, its Fail kept as its words (the other way may say the same).
function bothWays(work) {
  const out = {};
  for (const from of ['files', 'store']) {
    try { out[from] = work(from); } catch (e) { if (!(e instanceof Fail)) throw e; out[from] = { error: e.message }; }
  }
  return out;
}
const same = (both) => JSON.stringify(both.files) === JSON.stringify(both.store);

/**
 * uses verify --reads [--merges N]: notify's two ways of reading the uses in store mode, compared over the last N merged pull
 * requests into the tranche branch (default 5), on a product in store mode (process/research/notify-algorithm-12dec.md,
 * "Built"). Each merge's notices are worked out twice, nothing posted (mergeNotices), both from the store:
 * - as before 12 Dec 2026: the whole set of every module whose rows name a changed module (`noticeSets: 'whole'`), no cache
 *   on this machine, a reading process for the facts and another for the notices;
 * - as notify now reads: the rows the notice can use alone, the places that name no one module through this machine's
 *   cache, one reading process.
 * The told modules and each one's reasons are compared, as part (b) compares the files and the store. It reads git, GitHub
 * and the store and writes nothing: no record (part (a), the related tests and the checks are not run), no event; only this
 * machine's cache is filled, as a notify fills it. A merge during which the store's sets changed is worked out again, twice at
 * most, as the two ways would then have read different sets. Each difference is printed and the command exits 1.
 */
function readsVerify(ctx, a) {
  const merges = a.merges === undefined ? MERGES : Number(a.merges);
  if (!Number.isInteger(merges) || merges < 1) fail('say --merges <a count>');
  const { cfg: svcCfg, product } = serviceCfg(ctx);
  if (!storeMode(ctx)) fail('uses verify --reads compares the two ways notify reads the store\'s sets: this product\'s uses data is not held in its store alone');
  const { branch, tip } = migrationTip(ctx, svcCfg);
  const gh = readOnly(ctx.gh);
  const ways = { whole: { noticeSets: 'whole', usesCache: false, oneReader: false }, rows: {} };
  const way = (name) => ({ ...ctx, gh, log: () => {}, timesTo: () => {}, usesFrom: 'store', ...ways[name] });
  const prs = gh.allPRs(ctx.slug, branch).filter((p) => p.base?.ref === branch && p.merged_at && p.merge_commit_sha)
    .sort((x, y) => (x.merged_at < y.merged_at ? 1 : x.merged_at > y.merged_at ? -1 : y.number - x.number)).slice(0, merges);
  const setsOf = () => JSON.stringify(Object.entries(usesIndexOrFail(ctx, svcCfg, 'nothing is compared').modules || {}).map(([m, e]) => [m, e.set]).sort());
  const diffs = [];
  let toldInAll = 0;
  for (const pr of prs) {
    let both = null;
    let held = false;
    for (let i = 0; i < 3 && !held; i += 1) {
      const before = setsOf();
      both = {};
      for (const name of ['whole', 'rows']) {
        try { both[name] = mergeNotices(way(name), pr.number, pr, {}); } catch (e) { if (!(e instanceof Fail)) throw e; both[name] = { error: e.message }; }
      }
      held = setsOf() === before;
    }
    if (!held) { diffs.push(`pull request ${pr.number}: the store's sets changed each time its notices were worked out, so the two ways read different sets: run it again once nothing is sent`); continue; }
    const found = compareNotices(pr.number, { files: both.whole, store: both.rows }, ['reading the whole sets', 'reading the rows alone']);
    diffs.push(...found);
    const told = both.rows.told || [];
    toldInAll += told.length;
    ctx.log(`pull request ${pr.number}: ${both.rows.conversion ? 'a conversion\'s merge, which tells no one' : `${told.length} told module(s), ${told.reduce((k, t) => k + (t.uses || []).length, 0)} reason(s)`}: ${found.length ? `${found.length} difference(s)` : 'the same reading the whole sets and reading the rows alone'}`);
  }
  ctx.log(`uses verify --reads at ${branch} ${tip.slice(0, 10)} (${product}): ${prs.length} merge(s), ${toldInAll} told module(s) in all, each merge's notices worked out from the whole sets (as before 12 Dec 2026) and from the rows alone (this machine's cache, one reading process)`);
  if (diffs.length) {
    for (const d of diffs) ctx.log(`  differs: ${d}`);
    ctx.log(`${diffs.length} difference(s) between the two ways of reading: tell PROCESS, and run notify with P4_USES_CACHE=off and P4_ONE_READER=off meanwhile`);
    return 1;
  }
  ctx.log('no difference: who is told, and every reason, is the same both ways; nothing is written');
  return 0;
}

export function usesVerify(ctx, a) {
  if (a.reads) return readsVerify(ctx, a);
  // --modules: the named modules alone, part (a) only unless --merges is given; such a check records nothing, so only a check
  // of every module lets uses migrate --mark record the migration (the owner's decision of 9 Dec, with PROCESS's guard)
  const merges = a.merges === undefined ? (a.modules === undefined ? MERGES : 0) : Number(a.merges);
  if (!Number.isInteger(merges) || merges < 0) fail('say --merges <a count>');
  const { cfg: svcCfg, product } = serviceCfg(ctx);
  const { branch, tip } = migrationTip(ctx, svcCfg);
  const main = branchTip(ctx, 'main') || fail('main could not be fetched from origin');
  const idx = usesIndexOrFail(ctx, svcCfg, 'nothing is checked');
  const diffs = [];
  const only = a.modules === undefined ? null : chosenModules(a, new Set([
    ...modulesWithUses(ctx.root, loadConfig(ctx.root, tip) || svcCfg, tip), ...modulesWithUses(ctx.root, loadConfig(ctx.root, main) || svcCfg, main),
    ...Object.keys(idx.modules || {}), ...Object.keys(idx.branch?.main || {})]));

  // (a) both lines, byte for byte
  const lines = [{ name: `${branch}'s tip`, commit: tip, at: 'current' }, { name: 'main', commit: main, at: 'main' }];
  for (const line of lines) diffs.push(...compareLine(ctx, svcCfg, idx, line, only));

  // (b) behaviour both ways over the last merges into the tranche branch; GitHub read, never written
  const gh = readOnly(ctx.gh);
  const way = (from) => ({ ...ctx, gh, log: () => {}, usesFrom: from });
  const prs = merges ? gh.allPRs(ctx.slug, branch).filter((p) => p.base?.ref === branch && p.merged_at && p.merge_commit_sha)
    .sort((x, y) => (x.merged_at < y.merged_at ? 1 : x.merged_at > y.merged_at ? -1 : y.number - x.number)).slice(0, merges) : [];
  const told = [];
  // A merge whose notify is not done: the store still keeps the sets it replaced (its past entries for the pull request), so
  // its true before and after are compared both ways. An older one: the store keeps no set it replaced, so the users' uses
  // are read on both sides at the tip both ways (the files at the tip, the current sets), the changed module's items still
  // from the code at the merge's two commits: otherwise a user whose uses changed since would differ for no fault of the store.
  const keeps = (n) => Object.values(idx.past || {}).some((list) => (list || []).some((p) => String(p.pr) === String(n)));
  for (const pr of prs) {
    const atMerge = keeps(pr.number);
    ctx.log(`pull request ${pr.number}: ${atMerge ? 'compared at its merge (the store keeps the sets it replaced)' : 'compared with the users\' uses read at the tip both ways (its notify is done: the store keeps no set it replaced)'}`);
    const both = bothWays((from) => mergeNotices(way(from), pr.number, pr, atMerge ? {} : { usesAtTip: tip }));
    diffs.push(...compareNotices(pr.number, both));
    if (both.files.told && both.store.told) {
      const s = toldMap(both.store.told);
      for (const t of both.files.told) if (s.has(`${t.from} -> ${t.module}`)) told.push({ pr: pr.number, ...t });
    }
  }
  // related and check of each told module at the tip, both ways: the tip written out, its folder's files the files' way
  let checked = 0;
  if (told.length) {
    const base = mkdtempSync(join(tmpdir(), 'p4-verify-'));
    try {
      const dir = writeOut(ctx.root, tip, base);
      loadReader();
      const users = new Set(loadTree(dir).modules.map((m) => m.id));
      const seen = new Set();
      for (const t of told.filter((x) => users.has(x.module))) {
        const key = `${t.module}:${JSON.stringify(t.uses)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const rel = bothWays((from) => relatedList({ dir, gitRoot: ctx.root, base: tip, after: tip, module: t.module, uses: t.uses, ctx: way(from), usesAt: { current: true } }));
        if (!same(rel)) diffs.push(`${t.module}: its related tests for the notice of pull request ${t.pr} differ (the files: ${rel.files.files?.length ?? rel.files.error} file(s); the store: ${rel.store.files?.length ?? rel.store.error})`);
      }
      for (const m of [...new Set(told.map((t) => t.module))].filter((x) => users.has(x)).sort()) {
        const c = bothWays((from) => {
          const tree = loadTree(dir);
          const r = check(tree, m, { files: null, read: usesReader(way(from), from === 'store' ? { current: true } : { dir: tree.root, cfg: tree.cfg }) });
          return { refusals: r.refusals, cannotTell: r.cannotTell };
        });
        checked += 1;
        if (!same(c)) diffs.push(`${m}: its check at the tip differs (the files: ${c.files.refusals?.length ?? c.files.error} disagreement(s); the store: ${c.store.refusals?.length ?? c.store.error})`);
      }
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  }

  // the store unchanged while it was checked (development is stopped; a set sent meanwhile was not checked)
  const after = usesIndexOrFail(ctx, svcCfg, 'the check cannot say it held');
  const setsOf = (x) => ({ sets: Object.fromEntries(Object.entries(x.modules || {}).map(([m, e]) => [m, e.set]).sort()), mainSets: Object.fromEntries(Object.entries(x.branch?.main || {}).map(([m, e]) => [m, e.none ? null : e.set]).sort()) });
  const held = setsOf(idx);
  if (JSON.stringify(setsOf(after)) !== JSON.stringify(held)) diffs.push('the store\'s sets changed while they were checked: run uses verify again once nothing is sent');

  const sets = only ? `${only.size} named module(s) (${[...only].sort().join(', ')})` : `${Object.keys(held.sets).length} current set(s), ${Object.keys(held.mainSets).length} on main`;
  const head = `uses verify at ${branch} ${tip.slice(0, 10)} and main ${main.slice(0, 10)} (${product}): ${sets}; ${prs.length} merge(s), ${new Set(told.map((t) => t.module)).size} told module(s), ${checked} checked, both ways`;
  ctx.log(head);
  if (diffs.length) {
    for (const d of diffs) ctx.log(`  differs: ${d}`);
    ctx.log(`${diffs.length} difference(s): nothing is recorded, and uses migrate --mark is refused until uses verify passes`);
    return 1;
  }
  if (only) {
    ctx.log('no difference in the modules named: nothing is recorded, as only a check of every module lets uses migrate --mark record the migration');
    return 0;
  }
  const data = { tip, main, ...held, merges: prs.map((p) => p.number), passed: true, at: now() };
  const { records } = serviceReadRecords(svcCfg, { call: ctx.serviceCall });
  serviceWriteRecord(svcCfg, VERIFY_RECORD, data, `uses verify passed at ${tip.slice(0, 10)} (main ${main.slice(0, 10)})`, { call: ctx.serviceCall, prev: records[VERIFY_RECORD] });
  ctx.log(`no difference: the ${VERIFY_RECORD} record is written; once the uses files are deleted by a pull request, uses migrate --mark records the migration`);
  return 0;
}
