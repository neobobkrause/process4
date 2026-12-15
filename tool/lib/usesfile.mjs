// A module's uses file (design part 2, section 7, "Who uses what"; build text 2c, "The uses file"):
// process/modules/<module>.uses.json, written by the tool, never by hand, from the module's code and tests (push, test,
// uses; usescmd.mjs). Its form:
//   { "module", "written": { "commit", "tool": <the tool's commit> }, "providers": [earlier modules used, in order],
//     "uses": [ { provider, item, itemKind, type, route: "direct" | { via, item }, standard,
//                 value: "member" | "whole" | "handed back" | "none", member,
//                 where: [ { file, side: "code", line, in } | { file, side: "test", line, test } ] } ],
//     "outside": [ { rule, file, side, line, item, relabels: { provider, item }, mayRefer: [modules] | ["^"] | ["*"], waitsOn, tests: [names] } ],
//     "orderFaults": [ { provider, item, itemKind, type, file, side, line, in | test } ],
//     "copies": [ { provider, item, file, pointer } ],
//     "packages": [ { package, facility } ],
//     "takesIn": [ { item, provider, providerItem, part: "errors" | "channels" } ] }
// A use's `type` is how it uses the item (call, read, write, construct, ...); `mock` where a test replaces or mocks the
// provider's member (mock.method, mock.module, an assignment over it). `packages` names each facility of a package or
// of the host the module's code and tests use, with its package (the host's: `node`). `takesIn` names, for each of the
// module's own items, the providers' items whose errors can pass through it or whose channels it reaches, so that a
// provider's change to one of those parts tells the item's users by a lookup (design part 2, section 7).
// `value`, on a use of a kind, a handle kind or a class only, says what its places do with the value: read or write the
// one `member` named; use it whole ("whole": hand it to a function, store, spread, compare, iterate, copy, write it as
// text, or anything not proved to be one of the others; "handed back": returned from an export of the module's
// interface code); or none of it ("none": name the kind, or hold the value under a name whose uses are listed apart).
// A use without `value` (a file written before it) reads as "whole": every reader reads a file an earlier tool wrote as
// that tool meant it, and `written.tool` is information only. A place where the module relabels another
// module's kind as a kind of its own (S4) gives the copy (`item`) and the kind it copies (`relabels`).
// In mayRefer, "^" stands for the module's own transitive providers (the modules it imports, directly or through them),
// worked out when who-is-told is read so it never goes stale: the bound of a place the tool cannot name the module for
// (the owner's Group 1-6 fold, Rule 1). "*" stands for every module earlier than this one (the order can change) and is
// kept only for an unresolved computed import, whose target could be any of them; it is also what a place with no
// `mayRefer` reads as, so a file an earlier tool wrote still tells of every earlier module, as that tool meant. A place
// in a test that no test case reaches gives `in` in place of `test`. Its `copies` (a copy in a JSON file) are hand-written
// in their authored home, the module's copies file beside it (process/modules/<module>.copies.json, a list of
// { provider, item, file, pointer }), and copied in, so the file is a function of the code and that home; a module with no
// copies file yet keeps the `copies` its uses file holds (build-plan redesign PR 9). Also here: declared uses, imports read
// from the text for a module with no uses file yet, and the facility list. The commands read a module's uses data through
// usesread.mjs; declaredUses, usersMap and authoredCopies take its reader, and read the file only where none is given.
import fs from 'node:fs';
import path from 'node:path';
import { readAt } from './config.mjs';
import { fileSpecifier, underPath } from './util.mjs';

const modulesDir = (cfg) => `${(cfg.process_folder || 'process/').replace(/\/?$/, '/')}modules/`;

/** Where a module's uses file is, relative to the product's top. */
export const usesPath = (cfg, module) => `${modulesDir(cfg)}${module}.uses.json`;

/** Is this path (relative to the product's top) a uses file? */
export const isUsesPath = (cfg, rel) => rel.startsWith(modulesDir(cfg)) && rel.endsWith('.uses.json');

/**
 * Whether a module has a uses file at a commit (default the working tree). The conversion writes it and every later job
 * rewrites it; a dropped tranche puts it back to main's, which for a pre-standard module is none (design part 3, section
 * 5), so its presence tracks whether the module is converted on that branch and is correct after a drop.
 */
export const hasUsesAt = (root, cfg, module, ref) => readAt(root, usesPath(cfg ?? configOf(root, ref), module), ref) !== null;

/** A module's uses file, read from the folder (or, with ref, from that commit), or null where it has none yet. */
export function readUses(root, module, { cfg, ref } = {}) {
  const text = readAt(root, usesPath(cfg ?? configOf(root, ref), module), ref);
  if (text === null) return null;
  try { return JSON.parse(text); } catch { return null; }
}

/** A reader of a folder's uses files alone (a product written out): (module) -> its uses data, or null. */
export const folderReader = (dir, cfg) => (module) => readUses(dir, module, { cfg });

function configOf(root, ref) {
  const text = readAt(root, 'process.json', ref);
  try { return { process_folder: 'process/', ...JSON.parse(text ?? '{}') }; } catch { return { process_folder: 'process/' }; }
}

/** The file's text: its keys in a fixed order, each listed item on a line of its own, so that a change reads as lines. */
export function usesText(data) {
  const KEYS = ['module', 'written', 'providers', 'uses', 'outside', 'orderFaults', 'copies', 'packages', 'takesIn'];
  const keys = [...KEYS.filter((k) => k in data), ...Object.keys(data).filter((k) => !KEYS.includes(k))];
  const lines = keys.map((k) => {
    const v = data[k];
    if (Array.isArray(v) && v.length && v.some((x) => x && typeof x === 'object')) return `  ${JSON.stringify(k)}: [\n${v.map((x) => `    ${JSON.stringify(x)}`).join(',\n')}\n  ]`;
    return `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`;
  });
  return `{\n${lines.join(',\n')}\n}\n`;
}

/** Writes a module's uses file into the folder; returns its path relative to the folder. */
export function writeUses(root, module, data, { cfg } = {}) {
  const rel = usesPath(cfg ?? configOf(root), module);
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), usesText(data));
  return rel;
}

/** The text an R14 place waits on where it may be an import, by a bare name, of a module the tool cannot resolve. */
export const UNRESOLVED_WAIT = 'ARCH: the facility list';
/** A place outside the standard the tool cannot name the module for, but which can only reach the module's own
 *  (transitive) providers (the owner's Group 1-6 fold, Rule 1): resolved against the module's import reach at
 *  who-is-told, so it never goes stale. `*` (ANY) is kept only for an unresolved computed import. */
export const PROVIDERS = '^';
/**
 * The modules a place outside the standard may refer to, as every reader reads it, in a file of any tool's writing:
 * its `mayRefer` (none written: every earlier module, `*`); but an R14 place refers to no product module (R14 is only
 * about facilities of Node, workerd, the language or a package), so it reads as none, except one that waits on
 * UNRESOLVED_WAIT, read as written: there a name the tool could not resolve may be a module of the product's own
 * (a workspace package, an alias), and in a file written before 26 Nov 2026 that kind cannot be told from the others
 * that wait on it.
 */
export const placeMayRefer = (o) => (o?.rule === 'R14' && o.waitsOn !== UNRESOLVED_WAIT ? [] : Array.isArray(o?.mayRefer) ? o.mayRefer.map(String) : ['*']);

/** Do two uses files say the same, apart from when and by what they were written? */
export const sameUses = (a, b) => !!a && !!b && usesText({ ...a, written: null }) === usesText({ ...b, written: null });

/** The hand-written copies in JSON files ({ provider, item, file, pointer }) a list holds (a uses file's `copies`). */
export const handCopies = (data) => (data?.copies ?? []).filter((c) => c && ['provider', 'item', 'file', 'pointer'].every((k) => typeof c[k] === 'string'));

/** Where a module's copies file is, the authored home of its `copies`, beside its uses file. */
export const copiesPath = (cfg, module) => `${modulesDir(cfg)}${module}.copies.json`;

/** Is this path (relative to the product's top) a copies file? */
export const isCopiesPath = (cfg, rel) => rel.startsWith(modulesDir(cfg)) && rel.endsWith('.copies.json');

/**
 * A module's hand-written copies in JSON files, from their authored home (read from the folder, or with ref from that
 * commit): its copies file, a JSON list of { provider, item, file, pointer }; where it has none, or none that reads as a
 * list, the `copies` its uses data holds, as written, so nothing is lost before a copies file is made. `read` gives that
 * uses data (usesread.mjs usesReader); by default the module's uses file, read where the copies file is.
 */
export function authoredCopies(root, module, { cfg, ref, read = null } = {}) {
  const c = cfg ?? configOf(root, ref);
  const text = readAt(root, copiesPath(c, module), ref);
  let list = null;
  if (text !== null) { try { list = JSON.parse(text); } catch { list = null; } }
  if (Array.isArray(list)) return handCopies({ copies: list });
  return handCopies(read ? read(module) : readUses(root, module, { cfg: c, ref }));
}

// ---- imports, for a module with no uses file yet ----

/** The specifiers a file's text writes out: import and export from (and @import), import(), require(), import '…';
 * and the calls of import() or require() with a name not written out (`cannot`). Read from the text, no reader. */
const WRITTEN = [/\bfrom\s*(['"])([^'"\n]+)\1/g, /(?<![.\w$])import\s*\(\s*(['"`])([^'"`\n$]+)\1\s*\)/g, /(?<![.\w$])import\s*(['"])([^'"\n]+)\1/g, /(?<![.\w$])require\s*\(\s*(['"`])([^'"`\n$]+)\1\s*\)/g];
const COMPUTED = /(?<![.\w$])(?:import|require)\s*\(\s*(?!['"`\s])[^)]/g;
export function importsOf(text) {
  const lineAt = (i) => text.slice(0, i).split('\n').length;
  const out = [];
  for (const re of WRITTEN) { re.lastIndex = 0; for (let m; (m = re.exec(text));) out.push({ spec: m[2], line: lineAt(m.index), text: m[0] }); }
  const cannot = [];
  COMPUTED.lastIndex = 0;
  for (let m; (m = COMPUTED.exec(text));) cannot.push({ line: lineAt(m.index), text: text.slice(m.index, m.index + 60).split('\n')[0] });
  return { specs: out.sort((a, b) => a.line - b.line), cannot };
}

/** The product's own package.json, or {}. */
export function ownPackage(root) {
  try { return JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) || {}; } catch { return {}; }
}

const CONDITIONS = ['import', 'node', 'require', 'default'];
/** A target of package.json's exports or imports map: a path, or the first of its conditions that gives one. */
function target(t) {
  if (typeof t === 'string') return t;
  if (Array.isArray(t)) { for (const x of t) { const r = target(x); if (r) return r; } return null; }
  if (t && typeof t === 'object') { for (const k of [...CONDITIONS, ...Object.keys(t)]) if (k in t) { const r = target(t[k]); if (r) return r; } }
  return null;
}
/** A key of an exports or imports map looked up, with one `*` as a wildcard (Node's documented algorithm). */
function lookUp(map, key) {
  if (!map || typeof map !== 'object') return null;
  if (key in map) return target(map[key]);
  for (const [k, v] of Object.entries(map)) {
    const star = k.indexOf('*');
    if (star < 0) continue;
    const pre = k.slice(0, star), post = k.slice(star + 1);
    if (key.startsWith(pre) && key.endsWith(post) && key.length >= pre.length + post.length) {
      const t = target(v);
      if (t) return t.split('*').join(key.slice(pre.length, key.length - post.length));
    }
  }
  return null;
}

/**
 * Resolves a specifier written in a product file to a product file: a written path; the product's own package name
 * (through its `exports`, or without them as a path from the top) or an imports-map name (`#…`), by Node's documented
 * algorithm (S1). Null where it is from outside the product or cannot be followed; `isOwn` tells which. No reader.
 */
export function makeResolver(tree) {
  const pkg = ownPackage(tree.root);
  const own = typeof pkg.name === 'string' && pkg.name ? pkg.name : null;
  const isOwn = (spec) => spec.startsWith('#') || (!!own && (spec === own || spec.startsWith(`${own}/`)));
  const isFile = (f) => { try { return fs.statSync(f).isFile(); } catch { return false; } };
  const fileAt = (rel) => {
    const base = path.resolve(tree.root, rel);
    return [base, `${base}.mjs`, `${base}.js`, `${base}.cjs`, `${base}.json`, path.join(base, 'index.mjs'), path.join(base, 'index.js')].find(isFile) ?? null;
  };
  const inside = (f) => (f && !path.relative(tree.root, f).startsWith('..') ? f : null);
  const find = (spec) => {
    if (spec.startsWith('#')) { const t = lookUp(pkg.imports, spec); return t && t.startsWith('.') ? inside(fileAt(t)) : null; }
    const sub = spec === own ? '.' : `./${spec.slice(own.length + 1)}`;
    if (pkg.exports !== undefined) {
      const ex = pkg.exports;
      const map = typeof ex === 'string' || Array.isArray(ex) || !Object.keys(ex || {}).some((k) => k.startsWith('.')) ? { '.': ex } : ex;
      const t = lookUp(map, sub);
      return t ? inside(fileAt(t)) : null;
    }
    return inside(sub === '.' ? fileAt(pkg.main || 'index.js') : fileAt(sub));
  };
  return {
    isOwn,
    resolve(spec, from) {
      if (spec.startsWith('.') || spec.startsWith('/')) return path.resolve(path.dirname(from), fileSpecifier(spec));
      return isOwn(spec) ? find(spec) : null;
    },
  };
}

/**
 * The other modules a module's files (code and tests) import, each with its places; and the imports the tool cannot
 * read or follow (`cannot`, with a why). Reads each file's text only: no reader is loaded.
 */
export function importedModules(tree, mod, { only = null } = {}) {
  const resolver = makeResolver(tree);
  const imported = new Map();
  const cannot = [];
  const rel = (f) => path.relative(tree.root, f).split(path.sep).join('/');
  for (const f of mod.files) {
    const { specs, cannot: computed } = importsOf(fs.readFileSync(f, 'utf8'));
    for (const c of computed) cannot.push({ at: `${rel(f)}:${c.line}`, why: 'an import of a name the tool cannot read', text: c.text });
    for (const { spec, line, text } of specs) {
      const target = resolver.resolve(spec, f);
      if (!target) {
        if (resolver.isOwn(spec)) cannot.push({ at: `${rel(f)}:${line}`, why: "an import by the product's own package name that the tool cannot follow to a file", text });
        continue;
      }
      const other = tree.moduleOfFile(target);
      if (!other || other === mod.id) continue;
      if (only && !only.has(rel(f))) continue;
      if (!imported.has(other)) imported.set(other, []);
      if (!imported.get(other).some((x) => x.at === `${rel(f)}:${line}`)) imported.get(other).push({ at: `${rel(f)}:${line}`, file: rel(f) });
    }
  }
  return { imported, cannot };
}

// `export … from '…'`, `export * from '…'` and `export * as n from '…'`, read from the text.
const RE_EXPORT = /(?<![\w$.])export\s*(?:type\s*)?(?:\*(?:\s*as\s+[\w$]+)?|\{[^}]*\})\s*from\s*(['"])([^'"\n]+)\1/g;

/**
 * The other modules a module hands on names of: from its uses file where it has one (a use of type `re-export`, and a
 * use of a module object, `*`, at a line of its code that is `export *`), else from its code's text. No reader.
 * @param uses the module's uses file, as read (its `uses`, each with `where`), or null
 */
export function reExportsOf(tree, mod, uses = null) {
  const out = new Set();
  if (uses) {
    const lineAt = (w) => { try { return fs.readFileSync(path.join(tree.root, w.file), 'utf8').split('\n')[(Number(w.line) || 1) - 1] ?? ''; } catch { return ''; } };
    for (const u of uses.uses ?? []) {
      if (u.type === 're-export' || (u.item === '*' && u.type === 'import' && (u.where ?? []).some((w) => /^\s*export\s*\*/.test(lineAt(w))))) out.add(u.provider);
    }
    out.delete(mod.id);
    return out;
  }
  const resolver = makeResolver(tree);
  for (const f of mod.src) {
    let text;
    try { text = fs.readFileSync(f, 'utf8'); } catch { continue; }
    for (const m of text.matchAll(RE_EXPORT)) {
      const target = resolver.resolve(m[2], f);
      const other = target && tree.moduleOfFile(target);
      if (other && other !== mod.id) out.add(other);
    }
  }
  return out;
}

/**
 * For a module with no uses file yet (design part 2, section 7, point 3): the modules it reaches through a module it
 * imports that re-exports them, and so on, each with the modules it imports that hand it on. Map(module -> [middle]).
 * @param usesOf (module) -> its uses file as read, or null
 */
export function reExportsReached(tree, mod, usesOf = () => null) {
  const direct = [...importedModules(tree, mod).imported.keys()];
  const out = new Map();
  const seen = new Set([mod.id, ...direct]);
  const todo = direct.map((x) => [x, x]);
  while (todo.length) {
    const [x, first] = todo.shift();
    const m = tree.byId.get(x);
    if (!m) continue;
    for (const r of reExportsOf(tree, m, usesOf(x))) {
      if (r === mod.id) continue;
      if (!direct.includes(r)) { if (!out.has(r)) out.set(r, []); if (!out.get(r).includes(first)) out.get(r).push(first); }
      if (!seen.has(r)) { seen.add(r); todo.push([r, first]); }
    }
  }
  return out;
}

// Calls that read a file or start a program by a path (fs, child_process, worker_threads), read from the text.
const BY_PATH = /(?<![\w$])(readFileSync|readFile|createReadStream|readdirSync|readdir|writeFileSync|writeFile|appendFileSync|appendFile|spawnSync|spawn|fork|execFileSync|execFile|execSync|Worker)\s*\(\s*/g;
const LITERAL = /(['"`])((?:(?!\1)[^\n\\$])*)\1/g;

/**
 * For a module with no uses file yet (design part 2, section 7, point 3): the other modules its files (code and tests)
 * import, read by path or whose program they start, each with how (`imports`, `names a path into`); and the places where
 * the tool cannot tell which (an import of a name it cannot read; a call that reads a file or starts a program by a path
 * that is not written out). A path is a written-out text in the file that names a file or folder of another module,
 * from the file's own folder or from the product's top. Reads each file's text only: no reader is loaded.
 */
export function reachedModules(tree, mod) {
  const { imported, cannot } = importedModules(tree, mod);
  const reached = new Map([...imported.keys()].map((m) => [m, ['imports']]));
  const out = [...cannot];
  const rel = (f) => path.relative(tree.root, f).split(path.sep).join('/');
  for (const f of mod.files) {
    let text;
    try { text = fs.readFileSync(f, 'utf8'); } catch { continue; }
    const lineAt = (i) => text.slice(0, i).split('\n').length;
    const specs = new Set(importsOf(text).specs.map((x) => x.spec));
    for (const m of text.matchAll(LITERAL)) {
      const lit = m[2];
      if (!lit || specs.has(lit) || !/[/.]/.test(lit) || /^[a-z]+:\/\//i.test(lit)) continue;
      for (const at of [path.resolve(path.dirname(f), lit), path.resolve(tree.root, lit)]) {
        if (path.relative(tree.root, at).startsWith('..')) continue;
        const other = tree.moduleOfFile(at);
        if (!other || other === mod.id) continue;
        if (!reached.has(other)) reached.set(other, []);
        if (!reached.get(other).includes('names a path into')) reached.get(other).push('names a path into');
      }
    }
    for (const m of text.matchAll(BY_PATH)) {
      const rest = text.slice(m.index + m[0].length, m.index + m[0].length + 80);
      if (/^(['"`])[^'"`$\n]*\1/.test(rest) || /^new URL\(\s*(['"`])[^'"`$\n]*\1/.test(rest)) continue;
      out.push({ at: `${rel(f)}:${lineAt(m.index)}`, why: `${m[1]} by a path the tool cannot read`, text: text.slice(m.index, m.index + 60).split('\n')[0] });
    }
  }
  return { reached, cannot: out };
}

/**
 * The modules a module reaches through its imports and paths, transitively: the closure of reachedModules over the import
 * graph (the module's own (transitive) providers). This is the bound of a `^` (PROVIDERS) place outside the standard,
 * resolved when who-is-told is worked out so it never goes stale in the file (the owner's Group 1-6 fold, Rule 1). The
 * second value is true where any module on the way could not have its imports read (the tool cannot tell its full reach),
 * so the place must still be told of any earlier module, as `*`. `cache` memoizes each module's direct reach across calls.
 */
export function transitiveReach(tree, mod, cache = new Map()) {
  const seen = new Set();
  let cannot = false;
  const stack = [mod.id];
  while (stack.length) {
    const id = stack.pop();
    let direct = cache.get(id);
    if (!direct) {
      const m = tree.byId.get(id);
      if (!m) { cache.set(id, { keys: [], cannot: false }); direct = cache.get(id); }
      else { const r = reachedModules(tree, m); direct = { keys: [...r.reached.keys()], cannot: r.cannot.length > 0 }; cache.set(id, direct); }
    }
    if (direct.cannot) cannot = true;
    for (const k of direct.keys) if (!seen.has(k)) { seen.add(k); stack.push(k); }
  }
  return { reach: seen, cannot };
}

/**
 * A module's declared uses (design part 2, section 6): the providers its uses file names, with its order faults and
 * places outside the standard; for a module with no uses file yet, the modules its files import (design part 2,
 * sections 7 and 8). `from` says which. `read` gives a module's uses data (usesread.mjs usesReader); by default its uses
 * file in the tree's folder.
 */
export function declaredUses(tree, mod, { read = null } = {}) {
  const data = read ? read(mod.id) : readUses(tree.root, mod.id, { cfg: tree.cfg });
  if (data) {
    return {
      from: 'uses file', file: usesPath(tree.cfg, mod.id), data,
      providers: [...new Set([...(data.providers ?? []), ...(data.orderFaults ?? []).map((o) => o.provider)])].filter((p) => p !== mod.id),
    };
  }
  const { imported, cannot } = importedModules(tree, mod);
  return { from: 'imports', file: usesPath(tree.cfg, mod.id), data: null, providers: [...imported.keys()], imported, cannot };
}

/**
 * What declaredUses reads of a module's uses data, its providers and its order faults' providers, alone: what a reader that
 * reads every module's uses for their providers (usersMap, usesOf) keeps of each set (usesread.mjs usesReader `keep`).
 */
export const providersOnly = (data) => ({ providers: data.providers, orderFaults: (data.orderFaults ?? []).map((o) => ({ provider: o?.provider })) });

/**
 * Each module's users, by their declared uses: the modules whose uses file (or, without one, imports) names it. `read` as
 * declaredUses takes it.
 */
export function usersMap(tree, { read = null } = {}) {
  const out = new Map(tree.modules.map((m) => [m.id, []]));
  for (const m of tree.modules) for (const p of declaredUses(tree, m, { read }).providers) if (out.has(p) && p !== m.id) out.get(p).push(m.id);
  return out;
}

/** Is a path (relative to the product's top) one of a module entry's test paths, by the longest matching path? */
export function sideOf(entry, rel) {
  let best = null, len = -1;
  for (const [paths, side] of [[entry.files ?? [], 'code'], [entry.tests ?? [], 'test']]) {
    for (const p of paths) if (underPath(rel, p) && p.length > len) { best = side; len = p.length; }
  }
  return best;
}

// ---- the facility list (R14) ----

/** Where the product's facility list is (build text 2c, "The facility list"), written by ARCH with the module list. */
export const facilitiesPath = (cfg) => `${modulesDir(cfg)}facilities.json`;

/**
 * The product's facility list (build text 2c, "Facilities"; R14): its pinned versions, its boundary modules, and the
 * facilities of the packages it uses (the host's, Node's and the language's, the tool classifies itself:
 * notice/facilities.json):
 *   { "versions": { "node", "workerd" }, "boundary": [modules], "facilities": [ { "name": "pg:Client.query", "reach": "in" | "out" } ] }
 * Read as { file, versions, boundary: Set of modules, reach: Map of name to "in" or "out" }. Null where the product has
 * none yet: then it has no boundary module and no package's facility is classified.
 */
export function readFacilities(tree) {
  const rel = facilitiesPath(tree.cfg);
  try {
    const d = JSON.parse(fs.readFileSync(path.join(tree.root, rel), 'utf8'));
    return {
      file: rel, versions: d.versions ?? {}, boundary: new Set(Array.isArray(d.boundary) ? d.boundary : []),
      reach: new Map((Array.isArray(d.facilities) ? d.facilities : []).filter((f) => f && typeof f.name === 'string').map((f) => [f.name, f.reach === 'out' ? 'out' : 'in'])),
    };
  } catch { return null; }
}

/**
 * Whether a place of a uses file is an `export * from` statement: the provider's own export list, read at that line, in the
 * first of `trees` (products written out) that holds the file. One reading for the notice (notice.mjs resolvesAnew) and for
 * the rows notify asks of the store for it (usesread.mjs narrowSides), so both follow the same modules.
 */
export function starExportAt(trees, w) {
  for (const t of trees) {
    let text;
    try { text = fs.readFileSync(path.join(t.root, w.file), 'utf8'); } catch { continue; }
    const line = text.split('\n')[(Number(w.line) || 1) - 1] ?? '';
    return /^\s*export\s*\*/.test(line);
  }
  return false;
}
