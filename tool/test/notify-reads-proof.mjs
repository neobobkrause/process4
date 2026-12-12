// A comparison, not a gate (run: node test/notify-reads-proof.mjs [unconverted|converted|both] [how many changes]): for every
// recorded change of the notice's two proof products (fixtures/notice-proof, and the converted proof of
// process/research/precision-26nov/converted-proof), who is told and each told module's reasons, byte for byte, through every
// way notify reads the uses in store mode (usesread.mjs storeSides), against the notice over the whole uses files in the
// folders:
// - `whole`: the sets of the modules whose rows name a changed module, each side's set read for itself (as the tool read them
//   before the rows alone were read: `ctx.noticeSets === 'whole'`);
// - `narrow`: the rows the notice can use alone, asked narrowly (`under`, `items`, `hands`) of a store that says narrow_rows;
// - `cached`: the narrow way with this machine's cache of the places that name no one module (usescache.mjs), one folder
//   for the whole run, so most changes find most sets kept and read the rest;
// - `old-store`: the same tool against a store from before the narrow question (its caps do not say narrow_rows);
// - `old-tool`, where P4_OLD_TOOL names a checkout of the tool from before (its tool/ and service/ folders): that tool's
//   storeSides against this store, and every answer this store gave it the same, byte for byte, as its own store's answers.
// Each change's store holds every module's uses file as its current set, and a merge (pull request 7) that replaced the
// provider's set (its uses as the tool writes them after the change) and, for every other change, the first module the
// folders' notice tells (its set after the change the same data, sent again), so the replaced sets' two sides are read too.
// For two changes of every three the notice is told which modules are converted (`mayTell`): every module but one, so that
// converted modules with no cleared mark, and one unconverted, are read every way (the owner's decision B, 12 Dec 2026).
// Prints the counts; exits 1 on any difference.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { notice } from '../lib/notice/notice.mjs';
import { changedFacts } from '../lib/notice/notices.mjs';
import { loadTree } from '../lib/notice/model.mjs';
import { storeSides } from '../lib/usesread.mjs';
import { branchSet } from '../lib/usesstore.mjs';
import { importedModules, readUses, usesPath, usesText } from '../lib/usesfile.mjs';
import { usesData } from '../lib/usescmd.mjs';
import { FIXTURE, SERIES, buildTrees, listChanges, readChange } from './notice-replay.mjs';
import { memoryStore } from './usesservice.mjs';

export const CONVERTED = new URL('../../process/research/precision-26nov/converted-proof/', import.meta.url).pathname;
const which = process.argv[2] || 'both';
const most = Number(process.argv[3]) || Infinity;
export const PR = 7;
const C0 = 'a'.repeat(40), C1 = 'b'.repeat(40);
const OLD = process.env.P4_OLD_TOOL || null;
const old = OLD ? {
  storeSides: (await import(pathToFileURL(path.join(OLD, 'tool/lib/usesread.mjs')).href)).storeSides,
  memoryStore: (await import(pathToFileURL(path.join(OLD, 'tool/test/usesservice.mjs')).href)).memoryStore,
} : null;

export const cfgRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'p4-reads-proof-'));
fs.writeFileSync(path.join(cfgRoot, 'process.json'), JSON.stringify({ state: { url: 'https://svc.example', product: 'proof' } }));

// The store of one change: every module's file before it as its current set, then the merge replacing `replaced` (module ->
// its data after the merge).
export function storeOf(make, files, replaced) {
  const svc = make({ product: 'proof' });
  const post = (e) => svc.call(null, '/p/proof/events', { method: 'POST', body: e });
  for (const [m, data] of Object.entries(files)) for (const e of branchSet(m, { branch: null, commit: C0, data, store: true }).events) post(e);
  for (const [m, data] of Object.entries(replaced)) for (const e of branchSet(m, { branch: 'job/x.1', commit: C1, data, store: true }).events) post(e);
  post({ key: `uses.merged:job/x.1:${PR}`, kind: 'uses.merged', body: { branch: 'job/x.1', pr: PR, commit: C1, head: C1 } });
  return svc;
}

// A notice's told modules and reasons, and its changed items, as text: what is compared.
// (with the modules left untold as not converted, and those converted that only a place naming no module would have told)
const told = (r) => JSON.stringify([r.told, r.untold ?? null, r.placesOnly ?? null]);
const changed = (r) => JSON.stringify({ changed: r.changed, stillTypeChecks: r.stillTypeChecks ?? null });

// One folder of this machine's cache (usescache.mjs) for every change of a run: a set's id names its content, so an entry
// written for one change answers every later change whose store holds the same set, and only the sets a change's own
// entries make new are read again (as on a product, where a merge replaces a set or two).
export const cacheDir = path.join(cfgRoot, 'uses-cache');

function viaStore({ before, after, provider, named, svc, mode, sides = storeSides, mayTell = null }) {
  const ctx = { root: cfgRoot, serviceCall: svc.call, ...(mode === 'whole' ? { noticeSets: 'whole' } : {}), ...(mode === 'cached' ? { usesCacheDir: cacheDir } : {}), log: () => {} };
  const side = (dir, s) => ({ dir, tree: loadTree(dir), at: { pr: PR, side: s } });
  const both = [side(before, 'before'), side(after, 'after')];
  // what changed, read from the code alone in folders with no uses file (as notify's reader reads it, notify.mjs readFacts)
  let factsRead = 0;
  const facts = () => { factsRead += 1; return [changedFacts(loadTree(before), loadTree(after), { module: provider, conversion: false }, named)]; };
  let target = sides(ctx, both, [provider], { facts });
  const run = (t) => notice(loadTree(before), loadTree(after), provider, { named, mayTell, usesOnly: t.only, usesHeld: t.held });
  let r = run(target);
  let again = false;
  if (target.held && r.usesWhole) { again = true; target = sides(ctx, both, [provider], { all: true }); r = run(target); }
  return { r, target, again, factsRead };
}

export const counts = {};
export const diffs = [];
const place = (file, line) => ({ file, line });

/**
 * The uses data with entries put in that the proof products' own files do not hold (none has a place relabelling a kind, a
 * re-export, an order fault, a copy, a mock, a `*` place, a cleared mark or an entry cut into parts), each naming the
 * changed module: every way of the reads then meets each of them, the folders' notice the same data. `v` picks the variant;
 * where it drops a module's set (one imported by none of its readers but through a module now re-exporting the provider),
 * that module has no uses file anywhere. Returns the module dropped, or null.
 */
function inject(files, tree, provider, items, v) {
  const order = tree.modules.map((m) => m.id).filter((m) => files[m]);
  const at = order.indexOf(provider);
  const later = order.slice(at + 1), earlier = order.slice(0, at);
  const T = items[0] ?? 'nothing';
  const add = (m, key, x) => { if (m && files[m]) files[m] = { ...files[m], [key]: [...(files[m][key] ?? []), x] }; };
  const [l1, l2, l3] = later;
  // a kind relabelled from the changed item (S4), read in a later module
  add(l1, 'outside', { rule: 'S4', file: 'src/relabel.mjs', line: 2, item: 'OwnKind', relabels: { provider, item: T }, mayRefer: [] });
  add(l2 ?? l1, 'uses', { provider: l1, item: 'OwnKind.part', itemKind: 'kind', type: 'read', route: 'direct', standard: true, value: 'member', member: 'part', where: [place('src/reads-own.mjs', 4)] });
  // places that may refer to any earlier module: one with `*`, one with no mayRefer written
  add(l1, 'outside', { rule: 'R1', file: 'src/any.mjs', line: 5, mayRefer: ['*'] });
  add(l3 ?? l1, 'outside', { rule: 'R6', file: 'src/none.mjs', line: 6 });
  // an order fault naming the changed module, in an earlier module where there is one
  add(earlier[0] ?? l2 ?? l1, 'orderFaults', { provider, item: T, module: provider, file: 'src/fault.mjs', line: 7 });
  // a copy and a mock of the changed item
  add(later.at(-1), 'copies', { provider, item: T, file: 'data/copy.json', pointer: '/a' });
  add(later.at(-1), 'uses', { provider, item: T, itemKind: 'function', type: 'mock', route: 'direct', standard: true, where: [place('test/mock.test.mjs', 8)] });
  // a use of a member of the changed item, so large it is cut into parts
  add(l2 ?? l1, 'uses', { provider, item: `${T}.deep`, itemKind: 'function', type: 'call', route: 'direct', standard: true, value: 'whole',
    where: Array.from({ length: 1500 }, (_, i) => ({ file: `src/big/part-${i % 40}.mjs`, line: i + 1, in: `aFunctionWithAName${i}` })) });
  if (v % 2 === 1 && l1) files[l1] = { ...files[l1], cleared: true };
  // a module's file written before the marks of what each use does with a value (the notice reads it as whole)
  if (v % 4 === 3 && l2) files[l2] = { ...files[l2], uses: files[l2].uses.map(({ value, member, ...u }) => u) };
  // the changed module's module object imported (a new name of it then makes the rows alone not enough)
  if (v % 5 === 4) add(later.at(-1), 'uses', { provider, item: '*', itemKind: 'module', type: 'import', route: 'direct', standard: true, where: [place('src/star.mjs', 1)] });
  if (v % 3 !== 2) return null;
  // a module re-exporting the changed module, and a later module importing it in code with no uses file at all
  for (const u of [...later].reverse()) {
    const mod = tree.byId.get(u);
    const imported = [...importedModules(tree, mod).imported.keys()].filter((x) => x !== provider && x !== u && files[x]);
    if (!imported.length) continue;
    add(imported[0], 'uses', { provider, item: T, itemKind: 'function', type: 're-export', route: 'direct', standard: true, where: [place('src/again.mjs', 1)] });
    delete files[u];
    return u;
  }
  return null;
}

export function compare(product, change, injected) {
  const { base, before, after } = buildTrees(change);
  const key = `${product}${injected ? ' (entries put in)' : ''}`;
  const c = counts[key] ||= { changes: 0, told: 0, reasons: 0, compared: 0, narrowRows: 0, narrowWhole: 0, fellBack: 0, everySet: 0, again: 0, dropped: 0, oldAnswers: 0, asked: {} };
  const where = `${key} ${change.series}/${change.id}`;
  try {
    const provider = change.provider;
    const named = (change.meaning ?? []).map((x) => ({ found: 'named', ...x }));
    const tb = loadTree(before), ta = loadTree(after);
    const ids = tb.modules.map((m) => m.id);
    const files = Object.fromEntries(ids.map((m) => [m, readUses(before, m, { cfg: tb.cfg })]).filter(([, d]) => d));
    let dropped = null;
    if (injected) {
      const f = changedFacts(tb, ta, { module: provider, conversion: false }, named);
      dropped = inject(files, tb, provider, f.telling.filter((x) => !/[.#]/.test(x)), c.changes);
      if (dropped) c.dropped += 1;
    }
    // the folders: each module's whole file on both sides, the provider's after the merge as the tool writes it
    const replaced = { [provider]: usesData(ta, provider, C1) };
    const write = () => {
      for (const [dir, t] of [[before, tb], [after, ta]]) {
        for (const m of ids) {
          const data = dir === after && replaced[m] ? replaced[m] : files[m];
          const file = path.join(dir, usesPath(t.cfg, m));
          if (data) fs.writeFileSync(file, usesText(data)); else fs.rmSync(file, { force: true });
        }
      }
    };
    write();
    // Which modules are converted (decision B, 12 Dec 2026: a converted module counts as cleared, mark or no mark), for two
    // changes of every three: every module but one later than the provider, which keeps the phase and is left untold.
    const laterOf = ids.filter((m) => files[m]).slice(ids.filter((m) => files[m]).indexOf(provider) + 1);
    const mayTell = c.changes % 3 === 0 ? null : ids.filter((m) => m !== (laterOf[2] ?? laterOf[0]));
    let want = notice(loadTree(before), loadTree(after), provider, { named, mayTell });
    const first = want.told[0]?.user;
    if (c.changes % 2 === 1 && first && first !== provider && files[first]) {
      replaced[first] = { ...files[first], uses: [...files[first].uses] };
      write();
      want = notice(loadTree(before), loadTree(after), provider, { named, mayTell });
    }
    c.changes += 1;
    c.placesOnly = (c.placesOnly ?? 0) + (want.placesOnly?.length ?? 0);
    c.untold = (c.untold ?? 0) + (want.untold?.length ?? 0);
    c.told += want.told.length;
    c.reasons += want.told.reduce((n, t) => n + t.reasons.length, 0);
    for (const mode of ['whole', 'narrow', 'cached', 'old-store']) {
      const svc = storeOf(memoryStore, files, replaced);
      if (mode === 'old-store') svc.o.noNarrow = true;
      const got = viaStore({ before, after, provider, named, svc, mode, mayTell });
      c.compared += 1;
      if (mode === 'narrow') {
        if (got.target.narrow) { c.narrowRows += got.target.narrow.rows.length; c.narrowWhole += got.target.narrow.whole.length; } else if (got.target.only === null) c.everySet += 1; else c.fellBack += 1;
        if (!got.factsRead && got.target.only !== null) diffs.push(`${where}: the narrow read was not asked`);
        for (const x of svc.reads.filter((y) => /^GET \/uses\/rows/.test(y))) {
          const q = new URLSearchParams(x.split('?')[1]);
          const k = q.has('under') ? 'under' : q.has('items') ? 'items' : q.has('hands') ? 'hands' : /^[*^,]+$/.test(q.get('names')) ? '*,^' : `kinds ${q.get('kinds')}`;
          c.asked[k] = (c.asked[k] ?? 0) + 1;
        }
        // every question for uses rows by item is narrowed (a place outside the standard and an order fault are asked whole)
        // (but of a module that hands a changed module's new names on: every use row naming it)
        const handing = got.target.narrow?.handing ?? [];
        if (got.target.narrow && svc.reads.some((x) => /^GET \/uses\/rows/.test(x) && /kinds=[^&]*use/.test(x) && !/(under|items|hands)=/.test(x) && !new URLSearchParams(x.split('?')[1]).get('names').split(',').every((n) => handing.includes(n)))) diffs.push(`${where}: a rows question by item that is not narrow`);
      }
      if (mode === 'cached') {
        // the places that name no one module: asked across every module only where many sets are lacking
        if (!got.target.narrow && got.target.only !== null) diffs.push(`${where} cached: the rows alone were not read`);
        c.cachedAsks = (c.cachedAsks ?? 0) + svc.reads.filter((x) => /^GET \/uses\/rows/.test(x) && /^[*^,]+$/.test(new URLSearchParams(x.split('?')[1]).get('names'))).length;
        c.cachedSetReads = (c.cachedSetReads ?? 0) + svc.reads.filter((x) => /^GET \/uses\/module/.test(x) && !/[?&](pr|limit)=/.test(x)).length;
      }
      if (got.again) c.again += 1;
      if (told(got.r) !== told(want)) diffs.push(`${where} ${mode}: told ${told(got.r).slice(0, 300)} | folders ${told(want).slice(0, 300)}`);
      if (changed(got.r) !== changed(want)) diffs.push(`${where} ${mode}: changed items differ`);
    }
    if (old) {
      // the tool from before against this store, and every answer this store gave it as the store from before gives it
      const answers = (make) => {
        const svc = storeOf(make, files, replaced);
        const seen = [];
        // (the index's caps say narrow_rows where this store answers: the one difference meant, taken out to compare the rest)
        const call = (cfg, p, o = {}) => {
          const a = svc.call(cfg, p, o);
          if ((o.method || 'GET') !== 'GET') return a;
          const shown = /\/uses$/.test(p) && a?.caps ? { ...a, caps: Object.fromEntries(Object.entries(a.caps).filter(([k]) => k !== 'narrow_rows')) } : a;
          seen.push(`${p}\n${JSON.stringify(shown)}`);
          return a;
        };
        const got = viaStore({ before, after, provider, named, svc: { call }, mode: 'old-tool', sides: old.storeSides, mayTell });
        return { got, seen };
      };
      const now = answers(memoryStore);
      const was = answers(old.memoryStore);
      c.compared += 1;
      c.oldAnswers += now.seen.length;
      if (told(now.got.r) !== told(want)) diffs.push(`${where} old-tool: told differs`);
      if (now.seen.length !== was.seen.length || now.seen.some((x, i) => x !== was.seen[i])) {
        const i = now.seen.findIndex((x, j) => x !== was.seen[j]);
        diffs.push(`${where} old-tool: answer ${i} differs from the old store's: ${String(now.seen[i]).slice(0, 300)} | ${String(was.seen[i]).slice(0, 300)}`);
      }
    }
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
}

// ---- a new plain name of a changed module (usesread.mjs narrowSides; notice.mjs resolvesAnew) ----
// The proof products' own changes add no name that a module hands on by `export *`, so each case is made here on a recorded
// change: the provider gains an exported function after the change; a later module holds an import of its module object at a
// line that is an `export *` (a file of the folders written for it) or at one that is not; other modules use the new name
// through that module, as its provider and by a route through it, and hold places outside the standard and an order fault
// that name it. Each case through the whole sets and through the rows alone, against the folders' notice, byte for byte.
export const NEW_CASES = ['reached', 'not reached', 'reached, two hops', 'reached, the handing module replaced by the merge', 'reached, the import cut into parts', 'two changed modules'];
const STAR_FILE = 'p4-proof-export-star.txt'; // line 1 is no export, line 2 is `export *`
const NEW_NAME = 'brandNewName', NEW_NAME_2 = 'otherNewName';
const addName = (dir, module, name) => {
  const f = path.join(dir, module, 'src/index.mjs');
  if (!fs.existsSync(f)) return false;
  fs.appendFileSync(f, `\n/**\n * A name the module did not have before.\n * @returns {number}\n */\nexport function ${name}() { return 1; }\n`);
  return true;
};

export function compareNew(product, change, kind) {
  const { base, before, after } = buildTrees(change);
  const key = `${product} (a new name: ${kind})`;
  const c = counts[key] ||= { changes: 0, skipped: 0, told: 0, reasons: 0, compared: 0, narrow: 0, fellBack: 0, handing: 0, resolved: 0, telling: 0, asked: {} };
  const where = `${key} ${change.series}/${change.id}`;
  try {
    const named = (change.meaning ?? []).map((x) => ({ found: 'named', ...x }));
    const tb0 = loadTree(before);
    const ids = tb0.modules.map((m) => m.id);
    const files = Object.fromEntries(ids.map((m) => [m, readUses(before, m, { cfg: tb0.cfg })]).filter(([, d]) => d));
    const order = ids.filter((m) => files[m]);
    const later = order.slice(order.indexOf(change.provider) + 1);
    const two = kind === 'two changed modules';
    if (!files[change.provider] || later.length < (two ? 5 : 4)) { c.skipped += 1; return; }
    const providers = two ? [change.provider, later[0]] : [change.provider];
    const names = two ? [NEW_NAME, NEW_NAME_2] : [NEW_NAME];
    for (const dir of [before, after]) fs.writeFileSync(path.join(dir, STAR_FILE), '// the names a module hands on\nexport * from \'./elsewhere.mjs\';\n');
    if (!providers.every((p, i) => addName(after, p, names[i]))) { c.skipped += 1; return; }
    const add = (m, k, x) => { files[m] = { ...files[m], [k]: [...(files[m][k] ?? []), x] }; };
    const star = (provider, line, more = {}) => ({ provider, item: '*', itemKind: 'module', type: 'import', route: 'direct', standard: true, where: [place(STAR_FILE, line)], ...more });
    const use = (provider, item, file, more = {}) => ({ provider, item, itemKind: 'function', type: 'call', route: 'direct', standard: true, value: 'whole', where: [place(file, 3)], ...more });
    const rest = two ? later.slice(1) : later;
    const [h, u1, u2, u3] = rest;
    const reached = kind !== 'not reached';
    // the module that hands the provider on (or only imports its module object), and the uses of the new name through it
    const cut = kind === 'reached, the import cut into parts';
    add(h, 'uses', star(change.provider, reached && !cut ? 2 : 1, cut ? { where: [...Array.from({ length: 1500 }, (_, i) => ({ file: `src/big/part-${i % 40}.mjs`, line: i + 1, in: `aFunctionWithAName${i}` })), place(STAR_FILE, 2)] } : {}));
    add(u1, 'uses', use(h, NEW_NAME, 'src/through.mjs'));
    add(u2, 'uses', use(order[0] === h ? order[1] : order[0], `${NEW_NAME}.part`, 'src/by-route.mjs', { route: { via: h, item: 'somethingElse' } }));
    add(u2, 'outside', { rule: 'R1', file: 'src/names-it.mjs', line: 4, mayRefer: [h] });
    add(u3, 'outside', { rule: 'R6', file: 'src/providers.mjs', line: 5, mayRefer: ['^'] });
    add(u3, 'outside', { rule: 'R1', file: 'src/any.mjs', line: 6, mayRefer: ['*'] });
    add(order[0], 'orderFaults', { provider: h, item: 'x', module: h, file: 'src/fault.mjs', line: 7 });
    if (kind === 'reached, two hops') {
      add(u1, 'uses', star(h, 2));
      add(u3, 'uses', use(u1, NEW_NAME, 'src/second-hop.mjs'));
      add(u3, 'outside', { rule: 'R1', file: 'src/names-second.mjs', line: 8, mayRefer: [u1] });
    }
    if (two) {
      // the second changed module, handed on by another module, its new name used through that one
      add(u2, 'uses', star(providers[1], 2));
      add(u3, 'uses', use(u2, NEW_NAME_2, 'src/through-second.mjs'));
    }
    const tb = loadTree(before), ta = loadTree(after);
    const replaced = Object.fromEntries(providers.map((p) => [p, usesData(ta, p, C1)]));
    if (kind === 'reached, the handing module replaced by the merge') replaced[h] = { ...files[h], uses: [...files[h].uses] };
    for (const [dir, t] of [[before, tb], [after, ta]]) {
      for (const m of ids) {
        const data = dir === after && replaced[m] ? replaced[m] : files[m];
        const file = path.join(dir, usesPath(t.cfg, m));
        if (data) fs.writeFileSync(file, usesText(data)); else fs.rmSync(file, { force: true });
      }
    }
    const want = providers.map((p) => notice(loadTree(before), loadTree(after), p, { named }));
    const resolves = want.flatMap((r) => r.told.flatMap((t) => t.reasons)).filter((r) => r.changes.some((x) => / now reaches it through a re-export$/.test(x))).length;
    if (!want.every((r, i) => r.fresh.includes(names[i]))) diffs.push(`${where}: the new name was not read as new`);
    if (reached !== resolves > 0) diffs.push(`${where}: ${resolves} reason(s) of a name resolving anew, where ${reached ? 'some' : 'none'} were meant`);
    c.changes += 1;
    c.resolved += resolves;
    c.told += want.reduce((n, r) => n + r.told.length, 0);
    c.reasons += want.reduce((n, r) => n + r.told.reduce((k, t) => k + t.reasons.length, 0), 0);
    for (const mode of ['whole', 'narrow', 'cached']) {
      const svc = storeOf(memoryStore, files, replaced);
      const ctx = { root: cfgRoot, serviceCall: svc.call, ...(mode === 'whole' ? { noticeSets: 'whole' } : {}), ...(mode === 'cached' ? { usesCacheDir: cacheDir } : {}), log: () => {} };
      const side = (dir, s) => ({ dir, tree: loadTree(dir), at: { pr: PR, side: s } });
      const facts = () => providers.map((p) => changedFacts(loadTree(before), loadTree(after), { module: p, conversion: false }, named));
      const target = storeSides(ctx, [side(before, 'before'), side(after, 'after')], providers, { facts });
      const got = providers.map((p) => notice(loadTree(before), loadTree(after), p, { named, usesOnly: target.only, usesHeld: target.held }));
      c.compared += 1;
      if (mode === 'cached' && !target.narrow) diffs.push(`${where} cached: the rows alone were not read`);
      if (mode === 'narrow') {
        if (target.narrow) { c.narrow += 1; c.handing += target.narrow.handing.length; } else c.fellBack += 1;
        if (facts().some((f) => f.telling.length)) c.telling += 1;
        if (!target.narrow) diffs.push(`${where}: the rows alone were not read`);
        else if (reached !== target.narrow.handing.length > 0) diffs.push(`${where}: ${target.narrow.handing.length} module(s) found handing the new name on`);
        for (const x of svc.reads.filter((y) => /^GET \/uses\/rows/.test(y))) {
          const q = new URLSearchParams(x.split('?')[1]);
          const k = q.has('under') ? 'under' : q.has('items') ? 'items' : q.has('hands') ? 'hands' : /^[*^,]+$/.test(q.get('names')) ? '*,^' : /use/.test(q.get('kinds')) ? 'every use of a handing module' : `kinds ${q.get('kinds')}`;
          c.asked[k] = (c.asked[k] ?? 0) + 1;
          // a question for uses rows with no item is asked of a handing module alone
          if (k === 'every use of a handing module' && !q.get('names').split(',').every((n) => target.narrow?.handing.includes(n))) diffs.push(`${where}: every use row asked of ${q.get('names')}, which hands nothing on`);
        }
      }
      for (const [i, r] of got.entries()) {
        if (told(r) !== told(want[i])) diffs.push(`${where} ${mode} (${providers[i]}): told ${told(r).slice(0, 300)} | folders ${told(want[i]).slice(0, 300)}`);
        if (changed(r) !== changed(want[i])) diffs.push(`${where} ${mode} (${providers[i]}): changed items differ`);
      }
    }
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const products = which === 'both' ? ['unconverted', 'converted'] : [which];
  const t0 = Date.now();
  for (const product of products) {
    const fixture = product === 'converted' ? CONVERTED : FIXTURE;
    let n = 0;
    for (const series of SERIES) {
      for (const id of listChanges(series, fixture)) {
        if (n++ >= most) break;
        const change = readChange(series, id, fixture);
        compare(product, change, false);
        compare(product, change, true);
        for (const kind of NEW_CASES) compareNew(product, change, kind);
      }
    }
    for (const k of Object.keys(counts).filter((x) => x.startsWith(product))) console.log(`${k}: ${JSON.stringify(counts[k])}`);
  }
  console.log(`differences: ${diffs.length} (${Math.round((Date.now() - t0) / 1000)} s)`);
  for (const d of diffs.slice(0, 40)) console.log(`  ${d}`);
  fs.rmSync(cfgRoot, { recursive: true, force: true });
  process.exitCode = diffs.length ? 1 : 0;
}
