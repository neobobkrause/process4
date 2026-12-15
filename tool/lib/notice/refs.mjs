// Who uses what (design part 2, section 7): every reference of one module's code and tests to another module's items,
// read under the coding standard (build text 2, section 10: S1 to S13, R1 to R23 (R19 lifted to guidance; R9 unused), and the type
// checker's settings), and every place that breaks the standard, with its rule. One program: the module's files, with
// the strict settings and the host description of ts.mjs's makeStandardProgram; the providers' interface files are what
// the module reaches. The uses file (usesfile.mjs) is written from what this returns. Nothing here refuses anything.
//
// A reference is found three ways (every-reference §1):
//   by name: an import, a namespace member, a type in a comment, `extends`, a member read, call or write;
//   by channel: a file, program or worker reached by a path the tool evaluates, a name carried through a door's table,
//     a module named in mock.module, a marked copy;
//   by type: the result of a call, each side of a conversion (an argument, a return, an initializer or assignment with
//     a stated kind, a cast, a field of an object written in place), a value handed to a reflective read, and the
//     members the language calls by itself (toString, valueOf, then, toJSON, Symbol.iterator, Symbol.hasInstance).
// Each is named by the provider's listing (listing.mjs) and attributed to the item that holds its declaration.
// A use of a kind, a handle kind or a class also says what it does with the value (`value`): wherever a value of such a
// kind stands, in code or tests, the place is a read of one named member of it, the whole value, or neither (the value
// goes on under a name of the module's own, or into an expression judged where it stands); anything the walk cannot
// prove to be a member or neither is the whole value.
import fs from 'node:fs';
import { isBuiltin } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ts, loadReader, makeStandardProgram, forEachNode, lineOf, tagsOf, tagText, typeText } from './ts.mjs';
import { makeLister } from './listing.mjs';
import { closedTable } from './tables.mjs';
import { carrierOf } from './carriers.mjs';
import { errorAssertionSpans, isTestCall } from './check.mjs';
import { authoredCopies, makeResolver, PROVIDERS, readFacilities, sideOf, UNRESOLVED_WAIT } from '../usesfile.mjs';
import { underPath } from '../util.mjs';

let HOST_FACILITIES = null;
/** The tool's classification of Node's facilities (facilities-build.mjs): name -> 'in' | 'out'. */
export function hostFacilities() {
  if (!HOST_FACILITIES) {
    const d = JSON.parse(fs.readFileSync(fileURLToPath(new URL('./facilities.json', import.meta.url)), 'utf8'));
    HOST_FACILITIES = new Map([...d.in.map((n) => [n, 'in']), ...(d.tests ?? []).map((n) => [n, 'tests']), ...d.out.map((n) => [n, 'out'])]);
  }
  return HOST_FACILITIES;
}

/** The host whose facilities the tool describes (notice/facilities.json pins Node): the package of a host facility. */
export const HOST = 'node';
const TOOL_ROOT = fileURLToPath(new URL('../../', import.meta.url));
/** The package a specifier names (`pg`, `@scope/x` from `@scope/x/sub`); a name of Node's own modules is the host's. */
export function packageName(spec) {
  if (/^node:/.test(spec)) return HOST;
  const parts = spec.split('/');
  return spec.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
}
/** workerd, the other host a product runs on: its facilities are described by this package's declarations. */
export const WORKERD = 'workerd';
const WORKERD_TYPES = '@cloudflare/workers-types';
/** A specifier that names a module of the host: Node's own (`node:fs`, `fs`) or workerd's (`cloudflare:sockets`). */
export const isHostModule = (spec) => /^(node|cloudflare):/.test(spec) || isBuiltin(spec);
/** A declaration in the language's own library (TypeScript's lib files), not in a description of Node or workerd. */
const isLanguageFile = (f) => /\/typescript\/lib\/lib\.[^/]*\.d\.ts$/.test(f.split(path.sep).join('/'));
/**
 * Whether a facility the tool reads is Node's or workerd's, not the language's: its package is the host, and its
 * declaration is not in the language's library. A use of one the tool's classification leaves out is a note on a host
 * facility the tool does not know (build text 2c, "The uses file"): `uses` prints it; the uses file does not keep it.
 */
export function isHostFacility(sym, pkg = packageOf(sym)) {
  if (pkg === WORKERD) return true;
  if (pkg !== HOST) return false;
  // node's (or the language the host extends), not purely the language's: declared in the tool's host description
  // (node.d.ts/host.d.ts, under the tool folder but not the TypeScript library). Read across every declaration, so a
  // package that augments the type (adds a member) does not hide that the host declares it (the owner's decision B).
  const root = TOOL_ROOT.split(path.sep).join('/');
  return (sym?.declarations ?? []).some((d) => { const f = (d.getSourceFile().fileName ?? '').split(path.sep).join('/'); return !!f && f.startsWith(root) && !isLanguageFile(f); });
}
/**
 * The package that gives a facility, by where its declaration is (build text 2c, "Facilities": the tool classifies the
 * host's, ARCH the packages'): the language's library and the tool's own description of the host (both under the
 * tool's folder) and @types/node, the host (`node`); @cloudflare/workers-types, `workerd`; under any other node_modules
 * folder, that package, from the path after the last node_modules/ (`@a/b` for a scoped one; its @types package for one
 * without its own types). A declaration in the product's own files, or none at all (a member a kind operator such as
 * Record makes), is no facility: null.
 */
export function packageOf(sym) {
  const files = (sym?.declarations ?? []).map((d) => (d.getSourceFile().fileName ?? '').split(path.sep).join('/')).filter(Boolean);
  if (!files.length) return null;
  const root = TOOL_ROOT.split(path.sep).join('/');
  // The owner's decision B (2 Dec 2026): a type the host or the language declares stays the host's, even where a package
  // augments it (adds a member). The host's and the language's declarations are under the tool folder (the tool's own
  // description and the pinned TypeScript library); workerd's are @cloudflare/workers-types. These win over a package's
  // augmentation, whichever declaration the checker happens to list first.
  if (files.some((f) => f.startsWith(root))) return HOST;
  for (const f of files) {
    const at = f.lastIndexOf('/node_modules/');
    if (at < 0) continue; // a declaration in the product's own files (or none): no facility of a package
    let name = packageName(f.slice(at + '/node_modules/'.length));
    if (name === WORKERD_TYPES) return WORKERD;
    if (name.startsWith('@types/')) { name = name.slice(7); name = name.includes('__') ? `@${name.replace('__', '/')}` : name; }
    return name === 'node' ? HOST : name;
  }
  return null;
}

/**
 * A facility's qualified name, as the tool's classification and the facility list name it: the host's by its qualified
 * declaration, a module's name without its quotes (node:fs.readFileSync); a package's as `package:Export.member`
 * (pg:Client.query), the path to the package's file left out, so the name is the same on every machine. A member of an
 * unnamed kind is named by the declaration the kind is written in (console.log).
 * Shared by refs.mjs and facilities-build.mjs, so a use and the classification name a facility alike.
 */
export function qualifiedName(checker, sym, pkg = packageOf(sym)) {
  const fq = (s) => checker.getFullyQualifiedName(s);
  let name = fq(sym);
  if (/^__type\./.test(name)) {
    const trail = [sym.name];
    for (let p = sym.declarations?.[0]?.parent; p; p = p.parent) {
      if (ts.isTypeNode(p) || ts.isParameter(p) || ts.isTypeParameterDeclaration(p)) continue;
      const s = p.symbol ?? (p.name && checker.getSymbolAtLocation(p.name));
      if (!s) break;
      const n = fq(s);
      if (/^__type(\.|$)/.test(n)) { trail.unshift(s.name); continue; }
      name = `${n}.${trail.join('.')}`;
      break;
    }
  }
  // a member read on a choice of object kinds the library or a description names as one (IteratorResult's done and value):
  // named by that name, as the classification names it, not by the bare member
  const union = sym.links?.containingType;
  if (union && union.flags & ts.TypeFlags.Union && union.aliasSymbol && union.types.every((u) => u.flags & ts.TypeFlags.Object) && name === sym.name) {
    const key = /^__@([A-Za-z]+)@\d+$/.exec(String(sym.escapedName));
    name = `${fq(union.aliasSymbol)}.${key ? `[Symbol.${key[1]}]` : sym.name}`;
  }
  name = name.replace(/^global\./, '');
  if (pkg && pkg !== HOST) name = `${pkg}:${name.replace(/^"[^"]*"\.?/, '')}`;
  return name;
}

/** Every module earlier than the one read: "may refer to any of them". Used only where the mechanism is an unresolved
 *  computed import/require, whose target could be any earlier module. PROVIDERS ('^') is the narrower bound otherwise. */
export const ANY = '*';
/** The checker's codes for a name of Node's (or Bun's) it has no description of: "Cannot find name 'process'. Do you
 * need to install type definitions for node?". */
const HOST_NAMES = new Set([2580, 2591, 2867, 2868]);
/** "Module '"x"' has no exported member 'y'" (with or without a suggestion). */
const NO_EXPORT = new Set([2305, 2614, 2724]);
/** "Property 'y' does not exist on type 'X'" (with or without a suggestion). */
const NO_MEMBER = new Set([2339, 2551]);
/** "Cannot find name 'x'" (with or without a suggestion). */
const NO_NAME = new Set([2304, 2552]);
/**
 * The global names of the hosts (Node 22's globals.html; the WHATWG and Web Crypto interfaces Node and workerd both
 * give; workerd's own), whatever the tool's description of them: a complaint that one cannot be found is a gap in the
 * description, never the product's.
 */
const HOST_GLOBALS = new Set(['process', 'Buffer', 'global', 'globalThis', 'require', 'module', 'exports', '__dirname', '__filename',
  'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate', 'queueMicrotask', 'structuredClone',
  'console', 'crypto', 'Crypto', 'SubtleCrypto', 'CryptoKey', 'CryptoKeyPair', 'performance', 'fetch', 'Request', 'Response', 'Headers', 'FormData',
  'AbortController', 'AbortSignal', 'Event', 'EventTarget', 'CustomEvent', 'MessageChannel', 'MessagePort', 'MessageEvent', 'BroadcastChannel',
  'WebSocket', 'URL', 'URLSearchParams', 'URLPattern', 'TextEncoder', 'TextDecoder', 'TextEncoderStream', 'TextDecoderStream', 'atob', 'btoa',
  'Blob', 'File', 'ReadableStream', 'ReadableStreamDefaultReader', 'ReadableStreamBYOBReader', 'ReadableByteStreamController',
  'ReadableStreamDefaultController', 'WritableStream', 'WritableStreamDefaultWriter', 'TransformStream', 'TransformStreamDefaultController',
  'ByteLengthQueuingStrategy', 'CountQueuingStrategy', 'CompressionStream', 'DecompressionStream', 'DOMException', 'navigator', 'caches',
  'HTMLRewriter', 'scheduler', 'WorkerGlobalScope', 'DigestStream', 'FixedLengthStream', 'IdentityTransformStream']);
/**
 * The checker's complaints about a call: the number of its arguments, an argument the parameter will not take (an
 * object written in place with a member the parameter does not name, or one missing), no signature that matches,
 * nothing to call.
 */
export const SIGNATURE = new Set([2554, 2555, 2556, 2557, 2575, 2345, 2769, 2353, 2561, 2322, 2559, 2739, 2740, 2741, 2349, 2351]);

/**
 * Whether a checker's complaint stands only because the tool's description of Node or workerd lacks what the code
 * uses (the owner's decisions of 26 and 27 Nov 2026: such a gap never refuses code, and a note standing only on it is
 * not kept): one of the hosts' global names (TypeScript's own codes for Node's, or a host global the description
 * leaves out); a member a host module does not export; a member of a kind Node's or workerd's description declares, read
 * or taken apart; a call of a facility the description declares, whose arguments its signature there does not take (a
 * signature the description writes too small: `new TextDecoder(label, options)`). Shared by the reading (refs.mjs) and
 * the check (check.mjs), so both judge alike.
 */
export function makeHostGap(checker) {
  const typeAt = (n) => { try { return checker.getTypeAtLocation(n); } catch { return undefined; } };
  const resolved = (s) => { if (s && s.flags & ts.SymbolFlags.Alias) { try { return checker.getAliasedSymbol(s); } catch { return undefined; } } return s; };
  const hostKind = (t) => [t?.aliasSymbol, t?.symbol].some((s) => !!s && isHostFacility(s));
  /** The call whose callee, or one of whose arguments (an object or list written in place included), is at node. */
  function callAt(node) {
    let cur = node;
    for (let i = 0; i < 16 && cur?.parent; i++) {
      const p = cur.parent;
      if (ts.isCallExpression(p) || ts.isNewExpression(p)) return p.expression === cur || (p.arguments ?? []).includes(cur) ? p : null;
      if ((ts.isPropertyAccessExpression(p) && p.name === cur) || ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p) || ts.isObjectLiteralExpression(p)
        || ts.isArrayLiteralExpression(p) || ts.isParenthesizedExpression(p) || ts.isSpreadElement(p) || ts.isSpreadAssignment(p)) { cur = p; continue; }
      return null;
    }
    return null;
  }
  const findClass = (n) => { for (let p = n?.parent; p; p = p.parent) if (ts.isClassLike(p)) return p; return undefined; };
  /** Whether a class, or a class it extends in the product, extends one imported from a host module. */
  function extendsHost(cls, depth = 0) {
    if (!cls || depth > 6) return false;
    for (const h of cls.heritageClauses ?? []) {
      if (h.token !== ts.SyntaxKind.ExtendsKeyword) continue;
      for (const t of h.types) {
        let s; let root = t.expression;
        while (ts.isPropertyAccessExpression(root)) root = root.expression; // cf.DurableObject: the namespace's import
        try { s = checker.getSymbolAtLocation(t.expression); } catch { s = undefined; }
        let rs;
        try { rs = root !== t.expression ? checker.getSymbolAtLocation(root) : undefined; } catch { rs = undefined; }
        for (const d of [...(s?.declarations ?? []), ...(rs?.declarations ?? [])]) {
          let imp = d;
          while (imp && !ts.isImportDeclaration(imp)) imp = imp.parent;
          if (imp && ts.isStringLiteral(imp.moduleSpecifier) && isHostModule(imp.moduleSpecifier.text)) return true;
        }
        const base = (resolved(s)?.declarations ?? []).find((x) => ts.isClassLike(x) && !x.getSourceFile().isDeclarationFile);
        if (base && extendsHost(base, depth + 1)) return true;
      }
    }
    return false;
  }
  return function hostGap(d, msg, node) {
    if (HOST_NAMES.has(d.code)) return true;
    if (NO_NAME.has(d.code)) return !!node && ts.isIdentifier(node) && HOST_GLOBALS.has(node.text);
    if (NO_EXPORT.has(d.code)) { const m = /'"([^"]+)"'/.exec(msg)?.[1]; return !!m && isHostModule(m); }
    if (NO_MEMBER.has(d.code) && node?.parent) {
      if (ts.isPropertyAccessExpression(node.parent) && node.parent.name === node) return hostKind(typeAt(node.parent.expression));
      if (ts.isBindingElement(node.parent) && (node.parent.propertyName ?? node.parent.name) === node) return hostKind(typeAt(node.parent.parent));
    }
    if (SIGNATURE.has(d.code) && node) {
      const call = callAt(node);
      const callee = call && (ts.isPropertyAccessExpression(call.expression) ? call.expression.name : call.expression);
      if (!callee) return false;
      // A class that extends a host module's class (workerd's DurableObject from cloudflare:workers): its constructor is
      // the host's, which the tool's description may lack, so a complaint about the arguments of `new` or `super(...)`
      // stands only on that gap (civicsmith's agent-runner, 7 Dec 2026).
      const cls = call.expression.kind === ts.SyntaxKind.SuperKeyword ? findClass(call)
        : ts.isNewExpression(call) ? typeAt(call.expression)?.symbol?.declarations?.find((x) => ts.isClassLike(x)) : undefined;
      if (extendsHost(cls)) return true;
      const s = resolved(checker.getSymbolAtLocation(callee));
      if (s && (s.declarations ?? []).length && isHostFacility(s)) return true;
      let sig;
      try { sig = checker.getResolvedSignature(call); } catch { sig = undefined; }
      const decl = sig?.declaration;
      return !!decl && !!decl.symbol && isHostFacility(decl.symbol);
    }
    return false;
  };
}

const PROTOCOL = ['then', 'toJSON', 'valueOf', 'toString', 'constructor'];
const PRIMITIVE = ['toString', 'valueOf'];
const HOOKS = new Set(['before', 'after', 'beforeEach', 'afterEach']);
/** Facilities that are never on a facility list (study-references §1.5), each with the rule it breaks. */
const NEVER = new Map([
  ['SymbolConstructor.for', 'S8'], ['SymbolConstructor.keyFor', 'S8'], ['eval', 'S9'], ['Function', 'S9'],
  ['FunctionConstructor', 'S9'], ['Object.constructor', 'S9'], ['"node:vm"', 'S9'], ['"node:module".register', 'S2'],
  ['"node:module".registerHooks', 'S2'], ['ErrorConstructor.prepareStackTrace', 'R14'], ['ErrorConstructor.stackTraceLimit', 'R14'],
  ['"node:inspector"', 'R14'], ['BufferConstructor.allocUnsafe', 'R14'], ['BufferConstructor.allocUnsafeSlow', 'R14'],
]);
const REGEXP_STATIC = /^RegExpConstructor\.(\$\d|\$_|input|lastMatch|lastParen|leftContext|rightContext|\$&|\$\+|\$`|\$')$/;
/**
 * The rule a facility that is never on any list breaks (study-references.md 1.5), or null: by its qualified name, a
 * module's name with or without its quotes. The tool's classification (facilities-build.mjs) leaves these out.
 */
export function neverRule(name) {
  const q = name.replace(/^(node:[^.]+)/, '"$1"');
  for (const n of [name, q]) {
    if (NEVER.has(n)) return NEVER.get(n);
    if (REGEXP_STATIC.test(n)) return 'S8';
    const k = [...NEVER.keys()].find((x) => n.startsWith(`${x}.`));
    if (k) return NEVER.get(k);
  }
  return null;
}
/** Named process-wide channels (S8). */
const CHANNELS = new Set(['"node:diagnostics_channel".channel', '"node:worker_threads".BroadcastChannel', '"node:worker_threads".setEnvironmentData', '"node:worker_threads".getEnvironmentData', 'NodeProcess.on', 'NodeProcess.once', 'NodeProcess.emit']);
/** Activity a module's evaluation must not start (R21: servers, listeners, workers, child processes, file and network
 *  reach-out), and what a test may not rely on (R22). A bare intra-process timer is not among them: the owner's Group 1-6
 *  fold lifted the timer part of R21 (timers now classify `in`; a reach-out in a timer's callback is still caught by R14). */
const STARTS = /^(NodeProcess\.on|NodeProcess\.once|"node:worker_threads"\.Worker|"node:child_process"\..*|"node:fs"\..*|"node:fs\/promises"\..*|fetch|.*\.listen|.*\.on)$/;
const TIMERS = new Set(['setTimeout', 'setInterval', 'setImmediate']);
const REFLECT_WRITES = new Set(['ObjectConstructor.assign', 'ObjectConstructor.defineProperty', 'ObjectConstructor.defineProperties', 'ObjectConstructor.setPrototypeOf', 'Reflect.set', 'Reflect.defineProperty', 'Reflect.setPrototypeOf', 'Reflect.deleteProperty']);
const REFLECT_READS = new Set(['ObjectConstructor.keys', 'ObjectConstructor.values', 'ObjectConstructor.entries', 'ObjectConstructor.assign', 'JSON.stringify', 'structuredClone', 'StringConstructor', 'ObjectConstructor.fromEntries']);
const WIDENS = new Set(['ObjectConstructor.values', 'ObjectConstructor.entries', 'ObjectConstructor.assign']);
/** Host facilities whose arguments name files, programs, workers or modules (S2, S5, S6), and which arguments. */
const FS = /^"node:fs(\/promises)?"\.(\w+)$/;
/** File functions that take an open file's descriptor, not a path (fs.html: closeSync(fd) and its kin). */
const BY_DESCRIPTOR = new Set(['closeSync', 'close', 'fstatSync', 'fstat', 'fsyncSync', 'readSync', 'writeSync', 'ftruncateSync', 'fchmodSync', 'fchownSync']);
/** How many test cases a place names before counting the rest (namedTests). */
const TESTS_NAMED = 3;

/** The facilities that hand back a temporary folder: one the module makes (mkdtemp) or the system's (tmpdir). */
const TEMP_FOLDERS = new Set(['"node:fs".mkdtempSync', '"node:fs".mkdtemp', '"node:fs/promises".mkdtemp', '"node:fs".promises.mkdtemp', '"node:os".tmpdir']);
const TWO_PATHS = new Set(['renameSync', 'copyFileSync', 'rename', 'copyFile', 'cp', 'cpSync', 'linkSync', 'symlinkSync']);
const PROGRAMS = /^"node:child_process"\.(spawn|spawnSync|execFile|execFileSync|fork|exec|execSync)$/;
const WILD = '\u0000';
/** Own text (ownText, R2): how far it is followed (nested steps, and expressions looked at for one question), and the
 * language's own methods that only cut, join or measure text. */
const OWN_DEPTH = 12;
const OWN_STEPS = 256;
const OWN_TEXT_METHODS = new Set(['slice', 'substring', 'substr', 'trim', 'trimStart', 'trimEnd', 'split', 'replace', 'replaceAll', 'toString', 'at', 'charAt', 'join', 'concat', 'subarray', 'padStart', 'padEnd', 'toLowerCase', 'toUpperCase', 'normalize', 'indexOf', 'lastIndexOf', 'search']);
const OWN_OUTPUTS = new Set(['stdout', 'stderr']);
const OWN_STARTS = new Set(['spawn', 'execFile', 'exec', 'fork']);
const OWN_LISTENS = new Set(['on', 'once', 'addListener', 'prependListener']);
const OWN_EACH = new Set(['forEach', 'map', 'filter', 'flatMap', 'find', 'some', 'every']);
/** Methods that add to a list where it stands (what they add must be own text), and those that change a list or buffer otherwise. */
const OWN_ADDS = new Set(['push', 'unshift']);
const OWN_CHANGES = new Set(['splice', 'fill', 'copyWithin', 'set', 'write', 'pop', 'shift', 'sort', 'reverse', 'swap16', 'swap32', 'swap64']);
/** An item's kind in the uses file's words (build text 2c): the listing's kinds of plain data are types. */
const itemKind = (k) => (k === 'kind' ? 'type' : k === 'handle kind' ? 'handle type' : k ?? 'item');
/** The items whose uses say what of the value they use (build text 2c, the uses file's `value`): kinds of plain data,
 * handle kinds and classes. */
const KIND_ITEMS = new Set(['type', 'handle type', 'class']);
/** Uses of such an item that name it or hold its value under a name, using no member of it: each use of the value is
 * listed apart, where the value stands (the value's walk below). */
const NAMING = new Set(['import', 'type named', 're-export', 'receive', 'construct']);
/** Members of a list, a map, a set or a promise that hand on its contents, without using them, to where they are
 * read apart: the result of the access, or a function written in place whose parameters take them. */
const HOLDER_MEMBERS = new Set(['length', 'size', 'at', 'get', 'has', 'keys', 'values', 'entries', 'slice', 'pop', 'shift', 'reverse', 'toReversed']);
const CALLBACK_MEMBERS = new Set(['map', 'filter', 'find', 'findLast', 'findIndex', 'findLastIndex', 'some', 'every', 'forEach', 'flatMap', 'reduce', 'reduceRight', 'then', 'catch', 'finally', 'sort', 'toSorted']);
/** The reads of a prepared statement of the module's own database (node:sqlite): what it hands back is the module's own. */
const SQL_READS = new Set(['get', 'all', 'iterate']);
/** The reads of a Durable Object SQL cursor of the module's own storage (workerd ctx.storage.sql.exec(...)): one(),
 * toArray(), raw() and next() hand back what the module wrote, as a node:sqlite statement's get/all/iterate do. */
const SQL_STORAGE_READS = new Set(['one', 'toArray', 'raw', 'next']);

/**
 * @param tree the product (model.mjs)
 * @param moduleId the module read
 * @param opts { facilities: the facility list (default: the product's, usesfile.mjs readFacilities), read: a module's
 *   uses data, for the copies of a module with no copies file yet (default its uses file) }
 * @returns {{ module, providers, uses, outside, orderFaults, copies, marked, candidates, facilities }}
 */
export function readReferences(tree, moduleId, opts = {}) {
  loadReader();
  const mod = tree.byId.get(moduleId);
  if (!mod) throw new Error(`no such module: ${moduleId}`);
  const facilityList = opts.facilities !== undefined ? opts.facilities : readFacilities(tree);
  const rel = (f) => path.relative(tree.root, f).split(path.sep).join('/');
  const indexOf = (id) => tree.byId.get(id)?.index ?? Infinity;
  const text = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };

  // The program: the module's files; the interface files of every module that answers an operation or owns a table,
  // so that a name carried through a door finds its module; then the interface files of every module reached.
  const tableFiles = tree.modules.filter((m) => m.id !== mod.id).flatMap((m) => m.public.filter((f) => /@(optable|storedrows)\b/.test(text(f))));
  let program = makeStandardProgram([...mod.files, ...tableFiles]);
  const reached = new Set();
  for (const sf of program.getSourceFiles()) { const m = sf.isDeclarationFile ? null : tree.moduleOfFile(sf.fileName); if (m && m !== mod.id) reached.add(m); }
  const extra = [...reached].flatMap((m) => tree.byId.get(m).public).filter((f) => !program.getSourceFile(f));
  if (extra.length) program = makeStandardProgram([...mod.files, ...tableFiles, ...extra], program);
  const checker = program.getTypeChecker();
  const files = mod.files.map((f) => program.getSourceFile(f)).filter(Boolean);
  // The checker's complaints, read before anything is written out (listing.mjs writes declarations out).
  const complaints = new Map(files.map((sf) => [sf, [...program.getSyntacticDiagnostics(sf), ...program.getSemanticDiagnostics(sf)]]));

  // ---- the providers' listings: an item is named as its module's listing names it ----
  const lister = makeLister(program, tree);
  const listings = new Map();
  const listingOf = (m) => { if (!listings.has(m)) listings.set(m, lister.list(tree.byId.get(m))); return listings.get(m); };
  const entries = new Map();
  /** The item a declaration of another product module belongs to: the smallest listed range that holds it. */
  function entryOf(decl) {
    if (entries.has(decl)) return entries.get(decl);
    let out = null;
    const sf = decl.getSourceFile();
    const m = tree.moduleOfFile(sf.fileName);
    if (hostExpando(decl)) out = null;
    else if (m && m !== mod.id && ts.isSourceFile(decl)) {
      // the module object itself (import * as W, import()): named by its members where they are read
      out = { module: m, item: '*', kind: 'module', listed: tree.byId.get(m).public.includes(sf.fileName), decl };
    } else if (m && m !== mod.id) {
      const l = sf.isDeclarationFile ? null : listingOf(m);
      // located by its name, so a kind is not mistaken for its last member; a kind written in place, by its start
      const dn = ts.getNameOfDeclaration(decl);
      const at = dn ? dn.end - 1 : decl.getStart(sf);
      let best = null;
      for (const r of l?.ranges ?? []) if (r.file === sf.fileName && r.start <= at && at < r.end && (!best || r.end - r.start < best.end - best.start)) best = r;
      if (best) out = { module: m, item: best.entry, kind: itemKind(l.entries[best.entry]?.kind), listed: true, decl };
      else out = { module: m, item: `${rel(sf.fileName)}:${nameOf(decl)}`, kind: sf.isDeclarationFile ? 'declaration file' : 'not in the interface', listed: false, decl };
    }
    entries.set(decl, out);
    return out;
  }
  // the name as the language finds it: a member set by this.x = is named x, not left unnamed
  const nameOf = (d) => { const n = ts.isSourceFile(d) ? null : ts.getNameOfDeclaration(d); return n && (ts.isIdentifier(n) || ts.isStringLiteral(n) || ts.isPrivateIdentifier(n)) ? n.text : n?.getText?.() ?? (ts.isSourceFile(d) ? '*' : '(unnamed)'); };
  const isHostFile = (sf) => sf.isDeclarationFile && !tree.moduleOfFile(sf.fileName);
  /** A host global's name where a product's JavaScript file writes one of its members (process.env.X = ...): the
   * language records it as a declaration of the global, but the global stays the host's, never the writer's. */
  const hostExpando = (d) => ts.isIdentifier(d) && !d.getSourceFile().isDeclarationFile
    && (checker.getSymbolAtLocation(d)?.declarations ?? []).some((x) => isHostFile(x.getSourceFile()));
  const resolve = (sym) => { if (sym && sym.flags & ts.SymbolFlags.Alias) { try { return checker.getAliasedSymbol(sym); } catch { return undefined; } } return sym; };

  // ---- places: file, side, line; for code the function it is in, for tests each test case's full name ----
  const testIndexes = new Map();
  function testIndex(sf) {
    if (testIndexes.has(sf)) return testIndexes.get(sf);
    const calls = new Map();
    const idx = { calls, leaves: [] };
    testIndexes.set(sf, idx);
    const unnamed = [];
    forEachNode(sf, (n) => {
      if (!isTestCall(n) || HOOKS.has(calleeName(n))) return;
      const a0 = n.arguments[0];
      let parent = null;
      for (let p = n.parent; p; p = p.parent) if (calls.has(p)) { parent = calls.get(p); break; }
      const written = a0 && (ts.isStringLiteral(a0) || ts.isNoSubstitutionTemplateLiteral(a0)) ? a0.text : null;
      if (written === null) unnamed.push(n);
      const name = written ?? `<name not written out, line ${lineOf(n)}>`;
      calls.set(n, { node: n, name, full: parent ? `${parent.full} > ${name}` : name, suite: /^(describe|suite)$/.test(calleeName(n)), parent });
    });
    idx.leaves = [...calls.values()].filter((c) => !c.suite);
    // S12: a test's name is written out, so a place can name it
    for (const n of unnamed) place('S12', n, { what: 'a test whose name is not written out', mayRefer: [], waitsOn: 'this module: a written-out name' });
    return idx;
  }
  const calleeName = (call) => (ts.isIdentifier(call.expression) ? call.expression.text : ts.isPropertyAccessExpression(call.expression) ? call.expression.name.text : '');
  const isNamedFunction = (p) => ts.isFunctionDeclaration(p) || ts.isMethodDeclaration(p)
    || ((ts.isArrowFunction(p) || ts.isFunctionExpression(p)) && p.parent && (ts.isVariableDeclaration(p.parent) || ts.isPropertyAssignment(p.parent)));
  // Every reference, in the module's test files, to each function declared there: who calls a helper.
  let helperRefs = null;
  function refsToHelpers() {
    if (helperRefs) return helperRefs;
    helperRefs = new Map();
    for (const sf of files) {
      if (!mod.tests.includes(sf.fileName)) continue;
      forEachNode(sf, (n) => {
        if (!ts.isIdentifier(n)) return;
        const s = resolve(checker.getSymbolAtLocation(n));
        const d = s?.valueDeclaration;
        if (!d || d.name === n || !mod.tests.includes(d.getSourceFile().fileName)) return;
        if (!helperRefs.has(s)) helperRefs.set(s, []);
        helperRefs.get(s).push(n);
      });
    }
    return helperRefs;
  }
  const fnTests = new Map();
  function testsOfFunction(fn) {
    if (fnTests.has(fn)) return fnTests.get(fn);
    fnTests.set(fn, []);
    const holder = ts.isFunctionDeclaration(fn) || ts.isMethodDeclaration(fn) ? fn : fn.parent;
    const sym = holder?.name ? checker.getSymbolAtLocation(holder.name) : undefined;
    const out = new Set();
    for (const r of (sym && refsToHelpers().get(sym)) ?? []) for (const t of testsAt(r)) out.add(t);
    fnTests.set(fn, [...out]);
    return fnTests.get(fn);
  }
  function testsAt(node) {
    const sf = node.getSourceFile();
    const idx = testIndex(sf);
    for (let p = node.parent; p; p = p.parent) {
      const t = idx.calls.get(p);
      if (t) return t.suite ? idx.leaves.filter((l) => { for (let q = l.parent; q; q = q.parent) if (q === t) return true; return false; }).map((l) => l.full) : [t.full];
      if (isNamedFunction(p)) {
        let inTest = false;
        for (let q = p.parent; q; q = q.parent) if (idx.calls.has(q)) { inTest = true; break; }
        if (!inTest) return testsOfFunction(p);
      }
    }
    return idx.leaves.map((l) => l.full);
  }
  function enclosing(node) {
    for (let p = node.parent; p; p = p.parent) {
      if (ts.isFunctionDeclaration(p) && p.name) return p.name.text;
      if ((ts.isMethodDeclaration(p) || ts.isGetAccessor(p) || ts.isSetAccessor(p)) && p.name) {
        const cls = p.parent && (ts.isClassDeclaration(p.parent) || ts.isClassExpression(p.parent)) && p.parent.name ? `${p.parent.name.text}.` : '';
        return `${cls}${p.name.getText()}`;
      }
      if (ts.isConstructorDeclaration(p)) return `${p.parent?.name?.text ?? 'class'}.constructor`;
      if ((ts.isArrowFunction(p) || ts.isFunctionExpression(p)) && p.parent) {
        if (ts.isVariableDeclaration(p.parent) && ts.isIdentifier(p.parent.name)) return p.parent.name.text;
        if (ts.isPropertyAssignment(p.parent)) return p.parent.name.getText();
      }
    }
    return '(top level)';
  }
  /**
   * The test cases named for one place: the first TESTS_NAMED of those that hold it or call a helper that does, then one
   * entry counting the rest. A helper shared by hundreds of tests otherwise repeats every name at each of its places, and
   * one module's uses file passed GitHub's 100 MB limit (civicsmith case-authoring, 7 Dec 2026). The names are only shown;
   * a told job's related tests are chosen by whole test file.
   */
  function namedTests(node) {
    const all = testsAt(node);
    return all.length > TESTS_NAMED ? [...all.slice(0, TESTS_NAMED), `and ${all.length - TESTS_NAMED} more test cases`] : all;
  }
  /** The places of one node: one for code; one for each test case named (namedTests) that holds it or calls a helper that does. */
  function wheres(node) {
    const sf = node.getSourceFile();
    const file = rel(sf.fileName);
    const line = lineOf(node);
    if (!mod.tests.includes(sf.fileName)) return [{ file, side: 'code', line, in: enclosing(node) }];
    const tests = namedTests(node);
    return tests.length ? tests.map((test) => ({ file, side: 'test', line, test })) : [{ file, side: 'test', line, in: enclosing(node) }];
  }

  // ---- what is collected ----
  const uses = new Map();
  const orderFaults = new Map();
  const outside = new Map();
  const copies = new Map();
  const inventory = new Map(); // facility -> the package that gives it (the host: node)
  const routeKey = (r) => (r === 'direct' ? 'direct' : `${r.via}:${r.item}`);
  /**
   * @param mark for a use of a kind, a handle kind or a class (KIND_ITEMS): `{ value: 'member', member }` (it reads or
   *   writes that one member), `{ value: 'whole' }` or `{ value: 'handed back' }` (the value itself), `{ value: 'none' }`
   *   (it names the kind or holds the value under a name whose every use is listed apart); by default by its type
   */
  function addUse(e, node, type, route = 'direct', mark = undefined) {
    if (!e || e.module === mod.id) return;
    if (!e.listed && e.kind === 'not in the interface') {
      place('S5', node, { what: `refers to ${e.item}, which is not in ${e.module}'s interface files`, mayRefer: [e.module], waitsOn: `${e.module}: the item in its interface files` });
    }
    for (const w of wheres(node)) addUseAt(e, w, type, route, mark);
  }
  /** One use at one place; a use of a later module is an order fault (design part 2, section 1). */
  function addUseAt(e, w, type, route = 'direct', mark = undefined) {
    if (!e || e.module === mod.id) return;
    if (route !== 'direct' && (route.via === e.module || route.via === mod.id)) route = 'direct';
    if (indexOf(e.module) > mod.index) {
      const k = `${e.module}|${e.item}|${type}|${w.file}|${w.line}|${w.test ?? ''}`;
      if (!orderFaults.has(k)) orderFaults.set(k, { provider: e.module, item: e.item, itemKind: e.kind, type, ...w });
      return;
    }
    const m = KIND_ITEMS.has(e.kind) && e.listed ? mark ?? { value: NAMING.has(type) ? 'none' : 'whole' } : null;
    const k = `${e.module}|${e.item}|${type}|${routeKey(route)}|${m ? `${m.value}|${m.member ?? ''}` : ''}`;
    if (!uses.has(k)) uses.set(k, { provider: e.module, item: e.item, itemKind: e.kind, type, route, standard: e.listed, ...(m ? { value: m.value, ...(m.member !== undefined ? { member: m.member } : {}) } : {}), where: new Map() });
    uses.get(k).where.set(`${w.file}|${w.line}|${w.test ?? w.in}`, w);
  }
  /** A place outside the standard. mayRefer: the modules it may refer to ([] none, [ANY] every earlier module). */
  // `unknownHost`: a note that stands only because the tool's description or classification of Node or workerd lacks
  // a facility the code uses; never kept in the uses rows (mergeread.mjs usesOf leaves it out).
  // An R14 place refers to no product module (R14 is only about facilities of Node, workerd, the language or a
  // package): none, unless it says otherwise (a name the tool could not resolve, which may be the product's own).
  // `unresolvedImport`: the place's mechanism is an import/require the tool cannot resolve, whose target could be any
  // earlier module, so its `[ANY]` ('*') stands. Any other place for which the tool cannot name the module reaches only
  // the module's own (transitive) providers (Rule 1), so its `[ANY]` becomes `[PROVIDERS]` ('^'). Neither names a module:
  // such a place is not stored and tells no one (service/src/store/rows.mjs).
  // Where the tool knows the kinds a place involves (R2 casts and guards, R6, R15, R16, R17, S3), `kindOwners` names the
  // modules that declare them and gives `[ANY]` only where a kind cannot be resolved (the owner's decision, 7 Dec 2026).
  function place(rule, node, { what, mayRefer = rule === 'R14' ? [] : [ANY], waitsOn = 'this module', item, relabels, unknownHost = false, unresolvedImport = false } = {}) {
    const sf = node.getSourceFile();
    const file = rel(sf.fileName);
    const line = lineOf(node);
    const k = `${rule}|${file}|${line}|${what}`;
    const side = mod.tests.includes(sf.fileName) ? 'test' : 'code';
    const cannotName = unresolvedImport ? ANY : PROVIDERS;
    const mayR = [...new Set(mayRefer.map((m) => (m === ANY ? cannotName : m)))].filter((m) => m !== mod.id);
    const old = outside.get(k);
    if (old) {
      old.mayRefer = [...new Set([...old.mayRefer, ...mayR])];
      // a place the same as a note on the host, but standing on its own, is kept
      if (old.unknownHost && !unknownHost) delete old.unknownHost;
      return;
    }
    outside.set(k, { rule, file, side, line, what, ...(item ? { item } : {}), ...(relabels ? { relabels } : {}), mayRefer: mayR.includes(ANY) ? [ANY] : (mayR.includes(PROVIDERS) ? [PROVIDERS, ...mayR.filter((m) => m !== PROVIDERS)] : mayR), waitsOn, tests: side === 'test' ? namedTests(node) : [], ...(unknownHost ? { unknownHost } : {}) });
  }
  const modulesOf = (decls) => [...new Set(decls.map((d) => entryOf(d)?.module).filter(Boolean))];

  // ---- kinds ----
  const isObj = (t) => !!(t.flags & ts.TypeFlags.Object);
  /**
   * The object kinds whose members a value of type t has, each as it is alone: t itself, or each part of an intersection
   * of objects (`Object.assign(world(), own)`: A & B), so that a member from A is A's provider's and one from B is B's.
   * An intersection with anything but objects (a branded string, a type parameter) has none, as before.
   */
  const objectParts = (t) => (!t ? [] : isObj(t) ? [t] : t.flags & ts.TypeFlags.Intersection && t.types.every(isObj) ? t.types : []);
  /** The declarations of other product modules a kind is made of: its name, its parts, its items, its signatures. */
  function kindDecls(t, depth = 0, out = [], seen = new Set()) {
    if (!t || depth > 3 || seen.has(t)) return out;
    seen.add(t);
    for (const s of [t.aliasSymbol, t.symbol]) for (const d of s?.declarations ?? []) if (entryOf(d)) out.push(d);
    if (t.flags & ts.TypeFlags.UnionOrIntersection) for (const u of t.types) kindDecls(u, depth + 1, out, seen);
    if (isObj(t) && t.objectFlags & ts.ObjectFlags.Reference) for (const a of checker.getTypeArguments(t) ?? []) kindDecls(a, depth + 1, out, seen);
    for (const a of t.aliasTypeArguments ?? []) kindDecls(a, depth + 1, out, seen);
    if (isObj(t) && depth < 2) for (const sig of [...t.getCallSignatures(), ...t.getConstructSignatures()]) {
      kindDecls(checker.getReturnTypeOfSignature(sig), depth + 1, out, seen);
      for (const p of sig.getParameters()) kindDecls(checker.getTypeOfSymbol(p), depth + 1, out, seen);
    }
    return out;
  }
  const hasFlag = (flag) => function has(t, depth = 0) {
    if (!t || depth > 3) return false;
    if (t.flags & flag) return true;
    if (t.flags & ts.TypeFlags.UnionOrIntersection) return t.types.some((u) => has(u, depth + 1));
    if (isObj(t) && t.objectFlags & ts.ObjectFlags.Reference) return (checker.getTypeArguments(t) ?? []).some((a) => has(a, depth + 1));
    return false;
  };
  const hasAny = hasFlag(ts.TypeFlags.Any);
  const hasUnknown = hasFlag(ts.TypeFlags.Unknown);
  const typeAt = (n) => { try { return checker.getTypeAtLocation(n); } catch { return undefined; } };
  const hostGap = makeHostGap(checker);
  /**
   * The places of the checker's complaints that stand only on a gap in the tool's description of the host (hostGap),
   * and the imports of a host module it does not describe: what a value of kind any may come from there.
   */
  let gaps = null;
  function gapNodes() {
    if (gaps) return gaps;
    gaps = new Set();
    for (const [sf, list] of complaints) for (const d of list) {
      if (d.start === undefined) continue;
      const node = nodeAtPos(sf, d.start);
      if (!node) continue;
      const msg = ts.flattenDiagnosticMessageText(d.messageText, ' ');
      if (d.code === 2307 || d.code === 7016) {
        if (!isHostModule(/'([^']+)'/.exec(msg)?.[1] ?? '')) continue;
        let at = node;
        while (at && !ts.isImportDeclaration(at) && !ts.isImportEqualsDeclaration(at) && !ts.isCallExpression(at) && !ts.isSourceFile(at)) at = at.parent;
        if (at && !ts.isSourceFile(at)) gaps.add(at);
        continue;
      }
      if (hostGap(d, msg, node)) gaps.add(node);
    }
    return gaps;
  }
  const anyAt = (e) => { const t = typeAt(e); return !!t && !!(t.flags & ts.TypeFlags.Any); };
  /**
   * Whether an expression's value is of kind any only because of a gap in the tool's description of the host: the
   * member, name or call the description leaves out, or a value made from one (a member read, an element, a call of
   * it, a const or a name taken apart that holds it). Such a place is a note on the host, not kept (build text 2c).
   */
  function fromHostGap(e, depth = 0) {
    if (!e || depth > 8) return false;
    const g = gapNodes();
    if (!g.size) return false;
    while (ts.isParenthesizedExpression(e) || ts.isAwaitExpression(e) || ts.isNonNullExpression(e) || ts.isAsExpression?.(e) || ts.isSatisfiesExpression?.(e)) e = e.expression;
    if (g.has(e)) return true;
    if (ts.isPropertyAccessExpression(e)) return g.has(e.name) || (anyAt(e.expression) && fromHostGap(e.expression, depth + 1));
    if (ts.isElementAccessExpression(e)) return anyAt(e.expression) && fromHostGap(e.expression, depth + 1);
    if (ts.isCallExpression(e) || ts.isNewExpression(e)) return fromHostGap(e.expression, depth + 1);
    if (ts.isIdentifier(e)) {
      for (const d of checker.getSymbolAtLocation(e)?.declarations ?? []) {
        let imp = d;
        while (imp && (ts.isImportSpecifier(imp) || ts.isNamedImports(imp) || ts.isNamespaceImport(imp) || ts.isImportClause(imp))) imp = imp.parent;
        if (imp && (ts.isImportDeclaration(imp) || ts.isImportEqualsDeclaration(imp)) && g.has(imp)) return true;
        if (ts.isVariableDeclaration(d) && ts.isIdentifier(d.name) && d.initializer) return fromHostGap(d.initializer, depth + 1);
        if (ts.isBindingElement(d)) {
          if (g.has(d.name) || (d.propertyName && g.has(d.propertyName))) return true;
          let h = d.parent;
          while (h && !ts.isVariableDeclaration(h) && !ts.isParameter(h)) h = h.parent;
          if (h && ts.isVariableDeclaration(h) && h.initializer && anyAt(h.initializer)) return fromHostGap(h.initializer, depth + 1);
        }
      }
    }
    return false;
  }
  /** A loop's label (`outer:`, `break outer`): a name of no value. */
  const isLabel = (n) => !!n.parent && ((ts.isLabeledStatement(n.parent) && n.parent.label === n) || (ts.isBreakOrContinueStatement(n.parent) && n.parent.label === n));
  const isOwnKind = (t) => [t.aliasSymbol, t.symbol].some((s) => (s?.declarations ?? []).some((d) => tree.moduleOfFile(d.getSourceFile().fileName) === mod.id && !d.getSourceFile().isDeclarationFile));
  const hostDeclared = (t) => [t.aliasSymbol, t.symbol].some((s) => (s?.declarations ?? []).some((d) => isHostFile(d.getSourceFile())));
  const productKind = (t) => kindDecls(t).length > 0 || isOwnKind(t);
  /**
   * The modules a place may refer to, by the kinds it involves (the owner's decision of 7 Dec 2026, "the cheap part"):
   * the other product modules whose files declare one of those kinds or a part of it (a choice, a type argument, a base
   * class, a member, an index or a signature's parameter or result); none for the module's own kinds and the host's and
   * libraries' (whose members are not walked). `[ANY]` (the module's own providers, `^`) where a kind cannot be resolved
   * to a declaring module: any or unknown, an empty object kind ({}, object) that may hold anything, a free type parameter
   * with no constraint, a kind with no declaration the tool can place, a missing kind, or one too large or too deep to
   * walk; and with LOOSE among the kinds (originOf: a value a caller hands in under a structural kind written nowhere).
   */
  function kindOwners(...types) {
    const out = new Set();
    const seen = new Set();
    const bound = new Set(); // the type parameters of a signature walked: bound inside the kind, not free at the place
    let unresolved = false;
    let budget = 400;
    const F = ts.TypeFlags;
    const declared = (decls) => {
      let host = false, product = false;
      for (const d of decls) {
        const sf = d.getSourceFile();
        const m = tree.moduleOfFile(sf.fileName);
        if (m) { product = true; if (m !== mod.id) out.add(m); }
        else if (isHostFile(sf)) host = true;
        else unresolved = true; // a file of no module that the host does not declare either
      }
      return { host, product };
    };
    const walkSig = (sig, depth) => {
      for (const p of sig.typeParameters ?? []) bound.add(p);
      for (const p of sig.getParameters()) walk(checker.getTypeOfSymbol(p), depth + 1);
      walk(checker.getReturnTypeOfSignature(sig), depth + 1);
    };
    function walk(t, depth) {
      if (unresolved) return;
      if (!t || depth > 6 || --budget < 0) { unresolved = true; return; }
      if (t === LOOSE) { unresolved = true; return; }
      if (seen.has(t)) return;
      seen.add(t);
      if (t.flags & (F.Any | F.Unknown | F.NonPrimitive)) { unresolved = true; return; }
      if (t.flags & F.TypeParameter) {
        if (t.isThisType || bound.has(t)) return;
        const c = t.getConstraint?.();
        if (!c) { unresolved = true; return; }
        walk(c, depth + 1);
        return;
      }
      if (t.flags & F.UnionOrIntersection) { for (const u of t.types) walk(u, depth + 1); return; }
      if (t.flags & F.EnumLike) { declared(t.symbol?.declarations ?? []); return; }
      if (t.flags & F.Index) { walk(t.type, depth + 1); return; }
      if (t.flags & F.IndexedAccess) { walk(t.objectType, depth + 1); walk(t.indexType, depth + 1); return; }
      if (t.flags & F.TemplateLiteral) { for (const u of t.types ?? []) walk(u, depth + 1); return; }
      if (t.flags & F.StringMapping) { walk(t.type, depth + 1); return; }
      if (t.flags & (F.Conditional | F.Substitution)) { unresolved = true; return; }
      if (!(t.flags & F.Object)) return; // a primitive, a literal, null, undefined, void, never, object: no module's
      for (const a of t.aliasTypeArguments ?? []) walk(a, depth + 1);
      if (t.objectFlags & ts.ObjectFlags.Reference) for (const a of checker.getTypeArguments(t) ?? []) walk(a, depth + 1);
      if (checker.isTupleType(t)) return;
      // {} and its like: a kind that holds any object, as unknown does
      if (!checker.getPropertiesOfType(t).length && !t.getCallSignatures().length && !t.getConstructSignatures().length && !checker.getIndexInfosOfType(t).length) { unresolved = true; return; }
      const decls = [t.aliasSymbol, t.symbol].flatMap((s) => s?.declarations ?? []);
      const { host, product } = declared(decls);
      // a kind of the host or a library: its name says what it is; its type arguments are walked above
      if (host && !product) return;
      if (t.objectFlags & ts.ObjectFlags.ClassOrInterface || (t.objectFlags & ts.ObjectFlags.Reference && t.target?.objectFlags & ts.ObjectFlags.ClassOrInterface)) {
        for (const b of checker.getBaseTypes(t.objectFlags & ts.ObjectFlags.Reference ? t.target : t) ?? []) walk(b, depth + 1);
      }
      for (const p of checker.getPropertiesOfType(t)) {
        const pd = p.declarations ?? [];
        if (!pd.length) { if (!decls.length) { unresolved = true; return; } continue; }
        if (pd.every((d) => isHostFile(d.getSourceFile()))) continue;
        declared(pd);
        walk(checker.getTypeOfSymbol(p), depth + 1);
      }
      for (const sig of [...t.getCallSignatures(), ...t.getConstructSignatures()]) {
        const sd = sig.getDeclaration?.();
        if (sd && isHostFile(sd.getSourceFile())) continue;
        walkSig(sig, depth);
      }
      for (const i of checker.getIndexInfosOfType(t)) walk(i.type, depth + 1);
    }
    for (const t of types) walk(t, 0);
    return unresolved ? [ANY] : [...out];
  }
  const LOOSE = Symbol('a value of a structural kind from a caller');
  /**
   * `[LOOSE]` where the value converted is one a caller hands in (a parameter, or a member read off one) under a kind
   * written in place, which no module declares by name: the caller may hand a value of any module's kind that fits it,
   * members its kind hides included, so the place cannot be narrowed to the kinds in hand. Else none.
   */
  function originOf(e) {
    if (!e) return [];
    let x = e;
    while (ts.isParenthesizedExpression(x) || ts.isAwaitExpression(x) || ts.isNonNullExpression(x) || ts.isAsExpression?.(x) || ts.isSatisfiesExpression?.(x) || ts.isPropertyAccessExpression(x) || ts.isElementAccessExpression(x)) x = x.expression;
    if (!ts.isIdentifier(x)) return [];
    let d = checker.getSymbolAtLocation(x)?.valueDeclaration;
    while (d && ts.isBindingElement(d)) d = d.parent?.parent;
    if (!d || !ts.isParameter(d)) return [];
    const t = typeAt(e);
    const anonymous = (u) => !!u && isObj(u) && !u.aliasSymbol && !!(u.objectFlags & ts.ObjectFlags.Anonymous) && !(u.getCallSignatures().length || u.getConstructSignatures().length);
    return t && (anonymous(t) || (t.flags & ts.TypeFlags.UnionOrIntersection && t.types.some(anonymous))) ? [LOOSE] : [];
  }

  // ---- the host's facilities (R14): every use named by its qualified declaration ----
  function facilityName(sym) {
    if (!sym) return null;
    let s = sym;
    const d = s.declarations?.[0];
    // a member written `typeof f` stands for f itself
    if (d && ts.isPropertySignature(d) && d.type && ts.isTypeQueryNode(d.type)) { const q = resolve(checker.getSymbolAtLocation(d.type.exprName)); if (q) s = q; }
    return qualifiedName(checker, s);
  }
  /** A facility as the facility list names it: a module's name without its quotes (node:fs.readFileSync). */
  const listName = (name) => name.replace(/^"([^"]+)"/, '$1');
  /** Whether a facility stays in the process ('in') or reaches out ('out'): by the tool's classification of the host's
   * facilities (facilities.json beside this file), else by the product's facility list (its packages); null where neither
   * classifies it (build text 2c, "Facilities"). */
  const reachOf = (name) => hostFacilities().get(listName(name)) ?? facilityList?.reach?.get(listName(name)) ?? null;
  const boundaryModules = facilityList?.boundary ?? new Set();
  const isBoundaryModule = boundaryModules.has(mod.id);
  function facility(node, sym, { write = false } = {}) {
    // the product's own member (of a kind the product writes, or one a kind operator makes) is no facility
    const pkg = packageOf(sym);
    if (!pkg) return null;
    let name = facilityName(sym);
    if (!name) return null;
    // the clock: Date() called, or new Date() with no argument (ECMA-262 21.4.2.1)
    const par = node.parent;
    if (name === 'Date' && par && par.expression === node && (ts.isCallExpression(par) || (ts.isNewExpression(par) && !(par.arguments?.length)))) name = 'Date()';
    const shown = listName(name);
    inventory.set(shown, pkg);
    const never = neverRule(name);
    if (never) place(never, node, { what: `uses ${shown}, which no product may use`, waitsOn: 'this module' });
    else if (write) place('R14', node, { what: `writes ${shown}, a member ${pkg === HOST || pkg === WORKERD ? 'the host' : pkg} declares` });
    else if (reachOf(name) === 'tests') { if (!mod.tests.includes(node.getSourceFile().fileName)) place('R14', node, { what: `uses ${shown}, the test runner's, outside the module's tests`, waitsOn: 'this module' }); }
    // the host's facilities are the tool's to classify, a package's are ARCH's (build text 2c, "Facilities")
    else if (!reachOf(name) && (pkg === HOST || pkg === WORKERD)) place('R14', node, { what: `uses ${shown}, a facility of the host the tool's classification leaves out`, waitsOn: 'this module', unknownHost: isHostFacility(sym, pkg) });
    else if (!reachOf(name)) place('R14', node, { what: `uses ${shown}, a facility of ${pkg} the facility list does not name`, waitsOn: 'ARCH: the facility list' });
    else if (reachOf(name) === 'out' && !isBoundaryModule) place('R14', node, { what: `uses ${shown}, which reaches out, outside a boundary module`, waitsOn: 'ARCH: a boundary module for it' });
    return name;
  }
  const calleeFacility = (call) => {
    const e = ts.isCallExpression(call) || ts.isNewExpression(call) ? call.expression : null;
    if (!e) return null;
    let s = checker.getSymbolAtLocation(ts.isPropertyAccessExpression(e) ? e.name : e);
    s = resolve(s);
    const d = s?.declarations?.[0];
    return d && isHostFile(d.getSourceFile()) ? facilityName(s) : null;
  };

  // ---- evaluating a path, URL or name the tool can work out exactly (S5, S6; study-references §1.6) ----
  const fileUrl = (f) => pathToFileURL(f).href;
  function evaluate(e, file, depth = 0) {
    if (!e || depth > 8) return null;
    const cross = (parts) => {
      let acc = [''];
      for (const p of parts) { if (!p) return null; acc = acc.flatMap((a) => p.map((b) => a + b)); if (acc.length > 32) return null; }
      return acc;
    };
    if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) return [e.text];
    if (ts.isParenthesizedExpression(e) || ts.isAsExpression?.(e) || ts.isNonNullExpression(e)) return evaluate(e.expression, file, depth + 1);
    if (ts.isTemplateExpression(e)) return cross([[e.head.text], ...e.templateSpans.flatMap((s) => [evaluate(s.expression, file, depth + 1), [s.literal.text]])]);
    if (ts.isBinaryExpression(e) && e.operatorToken.kind === ts.SyntaxKind.PlusToken) return cross([evaluate(e.left, file, depth + 1), evaluate(e.right, file, depth + 1)]);
    if (ts.isConditionalExpression(e)) { const a = evaluate(e.whenTrue, file, depth + 1), b = evaluate(e.whenFalse, file, depth + 1); return a && b ? [...a, ...b] : null; }
    if (ts.isPropertyAccessExpression(e)) {
      if (ts.isMetaProperty(e.expression) && e.expression.keywordToken === ts.SyntaxKind.ImportKeyword) {
        if (e.name.text === 'url') return [fileUrl(file)];
        if (e.name.text === 'dirname') return [path.dirname(file)];
        if (e.name.text === 'filename') return [file];
        return null;
      }
      if (ts.isIdentifier(e.expression) && e.expression.text === 'process' && e.name.text === 'execPath') return ['<node>'];
      if (e.name.text === 'href') return evaluate(e.expression, file, depth + 1);
      if (e.name.text === 'pathname') { const v = evaluate(e.expression, file, depth + 1); return v && v.map((x) => (x.startsWith('file://') ? fileURLToPath(x.replace(/\u0000/g, '%00')).replace(/%00/g, WILD) : x)); }
      return null;
    }
    if (ts.isIdentifier(e)) {
      if (e.text === '__dirname') return [path.dirname(file)];
      if (e.text === '__filename') return [file];
      const s = resolve(checker.getSymbolAtLocation(e));
      const d = s?.valueDeclaration;
      if (d && ts.isVariableDeclaration(d) && d.initializer && d.parent && d.parent.flags & ts.NodeFlags.Const && !d.getSourceFile().isDeclarationFile) return evaluate(d.initializer, d.getSourceFile().fileName, depth + 1);
      return literalUnion(typeAt(e));
    }
    if (ts.isCallExpression(e)) {
      const f = calleeFacility(e);
      const args = e.arguments.map((a) => evaluate(a, file, depth + 1));
      const one = (fn) => (args[0] ? args[0].map(fn) : null);
      if (f === '"node:path".join' || f === '"node:path".resolve') return combinePaths(args, f.endsWith('resolve'));
      if (f === '"node:path".dirname') return one((x) => path.posix.dirname(x));
      if (f === '"node:path".basename') return args[0] ? one((x) => path.posix.basename(x)) : [WILD];
      if (f === '"node:path".normalize') return one((x) => path.posix.normalize(x));
      if (f === '"node:url".fileURLToPath') return args[0]?.every((x) => x.startsWith('file://')) ? one((x) => fileURLToPath(x.replace(/\u0000/g, '%00')).replace(/%00/g, WILD)) : null;
      if (f === '"node:url".pathToFileURL') return args[0]?.every((x) => x.startsWith('/')) ? one((x) => fileUrl(x)) : null;
      if (f === 'ImportMeta.resolve' && e.arguments[0] && ts.isStringLiteral(e.arguments[0])) {
        const target = resolver.resolve(e.arguments[0].text, file);
        return target ? [fileUrl(target)] : null;
      }
      if (f === 'StringConstructor' || (ts.isPropertyAccessExpression(e.expression) && e.expression.name.text === 'toString' && !e.arguments.length)) return evaluate(ts.isPropertyAccessExpression(e.expression) && !e.arguments.length ? e.expression.expression : e.arguments[0], file, depth + 1);
      // a function of the module's own with no arguments whose body hands back one expression
      const s = resolve(checker.getSymbolAtLocation(ts.isPropertyAccessExpression(e.expression) ? e.expression.name : e.expression));
      const d = s?.valueDeclaration;
      const fn = d && (ts.isFunctionDeclaration(d) ? d : ts.isVariableDeclaration(d) && d.initializer && (ts.isArrowFunction(d.initializer) || ts.isFunctionExpression(d.initializer)) ? d.initializer : null);
      if (fn && !e.arguments.length && tree.moduleOfFile(fn.getSourceFile().fileName) === mod.id) {
        const body = fn.body && ts.isBlock(fn.body) ? (fn.body.statements.length === 1 && ts.isReturnStatement(fn.body.statements[0]) ? fn.body.statements[0].expression : null) : fn.body;
        return body ? evaluate(body, fn.getSourceFile().fileName, depth + 1) : null;
      }
      return null;
    }
    if (ts.isNewExpression(e) && calleeFacility(e) === 'URL') {
      const [a, b] = (e.arguments ?? []).map((x) => evaluate(x, file, depth + 1));
      if (!a || (e.arguments.length > 1 && !b)) return null;
      const out = [];
      for (const x of a) for (const y of b ?? [null]) {
        try { out.push(new URL(x.replaceAll(WILD, '%00'), y ?? undefined).href.replaceAll('%00', WILD)); } catch { return null; }
      }
      return out;
    }
    return null;
  }
  function literalUnion(t) {
    if (!t) return null;
    const parts = t.flags & ts.TypeFlags.Union ? t.types : [t];
    return parts.every((p) => p.flags & ts.TypeFlags.StringLiteral) ? parts.map((p) => p.value) : null;
  }
  function combinePaths(args, isResolve) {
    let acc = [''];
    for (const a of args) {
      if (!a) return null;
      acc = acc.flatMap((x) => a.map((y) => (isResolve && y.startsWith('/') ? y : x ? path.posix.join(x, y) : y)));
      if (acc.length > 32) return null;
    }
    return acc.map((x) => path.posix.normalize(x));
  }
  /** The modules whose folders a path in the product names: its owner, or every module under a folder it names. */
  function ownersOfPath(abs) {
    const r = path.relative(tree.root, abs).split(path.sep).join('/');
    if (r.startsWith('..') || path.isAbsolute(r)) return null; // outside the product
    const cut = r.indexOf(WILD);
    const fixed = cut < 0 ? r : r.slice(0, cut).replace(/[^/]*$/, '');
    const owners = new Set();
    let best = null, len = -1;
    for (const m of tree.modules) for (const p of [...(m.entry.files ?? []), ...(m.entry.tests ?? [])]) {
      if ((underPath(fixed, p) || fixed === p.replace(/\/$/, '')) && p.length > len) { best = m.id; len = p.length; }
      if (fixed === '' || underPath(p, fixed.endsWith('/') ? fixed : `${fixed}/`)) owners.add(m.id);
    }
    if (best) owners.add(best);
    return owners;
  }
  /** What a path argument names: 'own', 'outside', or the other modules; 'cwd' for a relative one; null if not worked out. */
  function classifyPath(values) {
    if (!values) return { unknown: true };
    const others = new Set();
    let cwd = false;
    for (const v of values) {
      if (v === '<node>') continue;
      let p = v;
      if (v.startsWith('file://')) p = fileURLToPath(v.replaceAll(WILD, '%00')).replaceAll('%00', WILD);
      else if (/^[a-z][a-z+.-]*:/i.test(v)) continue; // another scheme: not a file
      if (!p.startsWith('/')) {
        cwd = true;
        const o = ownersOfPath(path.join(tree.root, p));
        for (const m of o ?? []) others.add(m);
        continue;
      }
      for (const m of ownersOfPath(p) ?? []) others.add(m);
    }
    others.delete(mod.id);
    return { cwd, others: [...others] };
  }
  /** A path, program or worker argument: a place unless it names only the module's own folders or outside the product. */
  function pathArgument(rule, arg, node, what) {
    if (!arg) return;
    if (isReaderResult(arg)) return;
    // a file in a temporary folder the module makes itself (mkdtemp) or under the system's (tmpdir): its own resource
    // (R22), outside the product, naming no module's folder
    if (madeTemp(arg)) return;
    const c = classifyPath(evaluate(arg, arg.getSourceFile().fileName));
    if (c.unknown) {
      const fromCaller = isBoundaryModule && fromExportParam(arg);
      place(fromCaller ? 'R15' : rule, node, { what: fromCaller ? `${what} taken from a caller of an export of this boundary module` : `${what} that the tool cannot work out`, waitsOn: 'this module: a path anchored to its own folder, or the owner\'s reader' });
    } else if (c.cwd) place(rule, node, { what: `${what} relative to the working directory`, mayRefer: c.others.length ? c.others : [ANY], waitsOn: 'this module: a path anchored to its own folder' });
    else if (c.others.length) place(rule, node, { what: `${what} into ${c.others.join(', ')}'s folder`, mayRefer: c.others, waitsOn: `${c.others.join(', ')}: an exported reader or accessor` });
  }
  /** The result of another module's exported function: an owner's reader (a reference, found by name). */
  function isReaderResult(e) {
    while (ts.isParenthesizedExpression(e) || ts.isAwaitExpression(e)) e = e.expression;
    if (!ts.isCallExpression(e)) return false;
    const s = resolve(checker.getSymbolAtLocation(ts.isPropertyAccessExpression(e.expression) ? e.expression.name : e.expression));
    return (s?.declarations ?? []).some((d) => entryOf(d)?.listed);
  }
  function fromExportParam(e) {
    const ids = [];
    forEachNode(e, (n) => { if (ts.isIdentifier(n)) ids.push(n); });
    return ids.some((id) => { const d = checker.getSymbolAtLocation(id)?.valueDeclaration; return d && ts.isParameter(d); });
  }

  // ---- origins: whether a value comes from the module's own channel (R2), and through which middle module (route) ----
  function ownChannel(e, depth = 0, stored = false) {
    if (!e || depth > 6) return false;
    // read from the channel where it stands, or text derived only from the module's own files and its own programs' output
    return ownDirect(e, depth, stored) || ownDerived(e);
  }
  function ownDirect(e, depth, stored) {
    while (ts.isParenthesizedExpression(e) || ts.isAwaitExpression(e) || ts.isNonNullExpression(e)) e = e.expression;
    if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e) || ts.isNumericLiteral(e) || ts.isObjectLiteralExpression(e) || ts.isArrayLiteralExpression(e)) return true;
    if (ts.isCallExpression(e)) {
      const f = calleeFacility(e);
      if (f === 'JSON.parse') return ownChannel(e.arguments[0], depth + 1, stored);
      if (f && FS.test(f)) {
        const c = classifyPath(evaluate(e.arguments[0], e.getSourceFile().fileName));
        // a file in the module's own folder, or in a temporary folder the module made itself (mkdtemp): what it wrote
        return (!c.unknown && !c.cwd && !c.others.length) || madeTemp(e.arguments[0]);
      }
      // what a program the module starts itself prints: its own script, run by node or as a program
      if (f && PROGRAMS.test(f)) return ownProgram(e, PROGRAMS.exec(f)[1]);
      // a value the module put into a map of its own (a variable or field it declares, never one its caller hands it)
      if (ts.isPropertyAccessExpression(e.expression) && e.expression.name.text === 'get' && ownMap(e.expression.expression)) return true;
      // rows read back from a database the module itself owns (node:sqlite): its own channel, as @storedrows rows are.
      // The store (a DatabaseSync the module declares) and the statement it prepares stand for what the module wrote.
      if (ts.isPropertyAccessExpression(e.expression) && SQL_READS.has(e.expression.name.text) && ownStatement(e.expression.expression)) return true;
      // rows read back from the Durable Object SQL storage the module itself owns (workerd ctx.storage.sql): its own
      // channel, as node:sqlite rows are. The cursor a .exec(sql) hands back stands for what the module wrote; one(),
      // toArray(), raw() and next() read those rows.
      if (ts.isPropertyAccessExpression(e.expression) && SQL_STORAGE_READS.has(e.expression.name.text) && ownSqlCursor(e.expression.expression)) return true;
      // rows of a shared table the module itself owns (@storedrows), named through the store's carrier
      const c = carrierOf(checker, e);
      if (c?.kind === 'table' && c.names?.length) return c.names.every((t) => ownTables().has(t));
      // a list's own methods hand back what the list holds
      if (ts.isPropertyAccessExpression(e.expression) && checker.isArrayType(typeAt(e.expression.expression) ?? { flags: 0 })) return ownChannel(e.expression.expression, depth + 1, stored);
      return false;
    }
    if (ts.isPropertyAccessExpression(e) || ts.isElementAccessExpression(e)) return ownChannel(e.expression, depth + 1, stored);
    if (ts.isIdentifier(e)) {
      const sym = checker.getSymbolAtLocation(e);
      // a name imported from another file of the module itself: its data file (JSON), or a const it declares there
      if (sym && sym.flags & ts.SymbolFlags.Alias) {
        const target = resolve(sym);
        const td = target?.valueDeclaration ?? target?.declarations?.[0];
        if (!td || td.getSourceFile().isDeclarationFile || tree.moduleOfFile(td.getSourceFile().fileName) !== mod.id) return false;
        if (ts.isSourceFile(td)) return true;
        return ts.isVariableDeclaration(td) && !!td.initializer && !!(td.parent.flags & ts.NodeFlags.Const) && ownChannel(td.initializer, depth + 1, stored);
      }
      const d = sym?.valueDeclaration;
      if (d && ts.isVariableDeclaration(d) && d.initializer && d.parent.flags & ts.NodeFlags.Const) return ownChannel(d.initializer, depth + 1, stored);
      if (d && ts.isParameter(d)) {
        const fn = d.parent;
        // the unknown parameter of the module's own exported validator (R2 only: `stored` asks what the module stored itself)
        if (!stored && isExported(fn) && tree.moduleOfFile(fn.getSourceFile().fileName) === mod.id) return true;
        // the parameter of the module's own guard (`v is T`, R3): its origin is judged at each call
        const sig = ts.isFunctionLike(fn) && tree.moduleOfFile(fn.getSourceFile().fileName) === mod.id ? checker.getSignatureFromDeclaration(fn) : undefined;
        if (!stored && sig && checker.getTypePredicateOfSignature(sig) && writtenGuard(fn)) return true;
        // an element handed to a callback of a list's own method (rows.map((r) => ...))
        const call = fn.parent;
        if (call && ts.isCallExpression(call) && call.arguments.includes(fn) && ts.isPropertyAccessExpression(call.expression) && checker.isArrayType(typeAt(call.expression.expression) ?? { flags: 0 })) return ownChannel(call.expression.expression, depth + 1, stored);
      }
    }
    return false;
  }
  // ---- own text: what is the module's own channel by construction, after it is cut up or collected (R2) ----
  // Text read from a file the module owns, or printed by a program it starts from a file it owns, stays its own while
  // only that text and written-out values go into it: cut or joined by the language's own text methods, held in a
  // const, or in a variable every write to which is such text, or gathered from the program's stream. A parameter, a
  // function's result, another module's file or program, or anything the tool does not follow, makes it not own.
  // Bounded: OWN_DEPTH nested steps and OWN_STEPS expressions looked at for one question; each question and each
  // variable is answered once (memo), and a file's names are gathered in one walk, once.
  const OWN_JOINS = new Set([ts.SyntaxKind.PlusToken, ts.SyntaxKind.MinusToken, ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.BarBarToken]);
  const ownMemo = new Map();
  const ownNames = new Map();
  const ownRefs = new Map();
  const ownOpen = new Set();
  let ownBudget = 0;
  function ownDerived(e) {
    let r = ownMemo.get(e);
    if (r === undefined) {
      ownBudget = OWN_STEPS;
      ownOpen.clear();
      r = ownText(e, 0) || ownResult(e, 0);
      ownMemo.set(e, r);
    }
    return r;
  }
  const ownSkip = (e) => { while (e && (ts.isParenthesizedExpression(e) || ts.isAwaitExpression(e) || ts.isNonNullExpression(e))) e = e.expression; return e; };
  const ownSpent = (e, depth) => !e || depth > OWN_DEPTH || --ownBudget < 0;
  const ownFile = (d) => { const sf = d.getSourceFile(); return !sf.isDeclarationFile && tree.moduleOfFile(sf.fileName) === mod.id; };
  /** The const a name stands for, declared in the module's own files: its declaration, or undefined. */
  function ownConst(e) {
    if (!e || !ts.isIdentifier(e)) return undefined;
    const d = resolve(checker.getSymbolAtLocation(e))?.valueDeclaration;
    return d && ts.isVariableDeclaration(d) && ts.isIdentifier(d.name) && d.initializer && d.parent.flags & ts.NodeFlags.Const && ts.isVariableStatement(d.parent.parent) && ownFile(d) ? d : undefined;
  }
  /** Every place a variable's file names it (its declaration left out); the file's names are gathered in one walk. */
  function ownUses(sym, d) {
    const sf = d.getSourceFile();
    let byName = ownRefs.get(sf);
    if (!byName) {
      byName = new Map();
      forEachNode(sf, (x) => { if (ts.isIdentifier(x)) { const l = byName.get(x.text); if (l) l.push(x); else byName.set(x.text, [x]); } });
      ownRefs.set(sf, byName);
    }
    return (byName.get(d.name.text) ?? []).filter((x) => {
      if (x === d.name) return false;
      const s = x.parent && ts.isShorthandPropertyAssignment(x.parent) ? checker.getShorthandAssignmentValueSymbol(x.parent) : checker.getSymbolAtLocation(x);
      return s === sym;
    });
  }
  /** Text (or a position in it) derived only from the module's own files, its own programs' output and written-out values. */
  function ownText(e, depth) {
    if (ownSpent(e, depth)) return false;
    e = ownSkip(e);
    if (!e) return false;
    if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e) || ts.isNumericLiteral(e) || ts.isRegularExpressionLiteral(e)) return true;
    if (ts.isPrefixUnaryExpression(e)) return (e.operator === ts.SyntaxKind.MinusToken || e.operator === ts.SyntaxKind.PlusToken) && ownText(e.operand, depth + 1);
    if (ts.isTemplateExpression(e)) return e.templateSpans.every((s) => ownText(s.expression, depth + 1));
    if (ts.isBinaryExpression(e)) return OWN_JOINS.has(e.operatorToken.kind) && ownText(e.left, depth + 1) && ownText(e.right, depth + 1);
    if (ts.isConditionalExpression(e)) return ownText(e.whenTrue, depth + 1) && ownText(e.whenFalse, depth + 1);
    if (ts.isElementAccessExpression(e)) return ownText(e.expression, depth + 1) && ownText(e.argumentExpression, depth + 1);
    if (ts.isPropertyAccessExpression(e)) {
      if (e.name.text === 'length') return ownText(e.expression, depth + 1);
      // what a program of its own printed, of its finished run (spawnSync, an awaited promisified execFile)
      return OWN_OUTPUTS.has(e.name.text) && ownResult(e.expression, depth + 1);
    }
    if (ts.isCallExpression(e)) {
      const f = calleeFacility(e);
      const read = f && FS.exec(f)?.[2];
      if (read) {
        if (read !== 'readFileSync' && read !== 'readFile') return false;
        // as the direct form decides it: a file in the module's own folder, or in a temporary folder it made itself
        const c = classifyPath(evaluate(e.arguments[0], e.getSourceFile().fileName));
        return (!c.unknown && !c.cwd && !c.others.length) || madeTemp(e.arguments[0]);
      }
      if (f && PROGRAMS.test(f)) return PROGRAMS.exec(f)[1] === 'execFileSync' && ownProgram(e, 'execFileSync');
      if (f === 'StringConstructor' || f === 'String') return e.arguments.length === 1 && ownText(e.arguments[0], depth + 1);
      if (!ts.isPropertyAccessExpression(e.expression)) return false;
      const recv = e.expression.expression, name = e.expression.name.text;
      // Buffer.concat(chunks): the pieces of its own program's stream, gathered
      if (name === 'concat' && ts.isIdentifier(recv) && recv.text === 'Buffer') return !!f && e.arguments.length >= 1 && e.arguments.every((a) => ownText(a, depth + 1));
      return OWN_TEXT_METHODS.has(name) && ownText(recv, depth + 1) && e.arguments.every((a) => ownText(a, depth + 1));
    }
    if (ts.isIdentifier(e)) return ownTextName(e, depth);
    return false;
  }
  /** A name that holds own text: a const, a variable only ever written with it, a list it is gathered in, a piece its own stream hands over. */
  function ownTextName(e, depth) {
    const sym = resolve(checker.getSymbolAtLocation(e));
    const d = sym?.valueDeclaration;
    if (!d || !ownFile(d)) return false;
    if (ts.isParameter(d)) return ownPiece(d, depth);
    if (ts.isBindingElement(d)) {
      // const { stdout } = await run(node, [OWN]): the output of its own program's finished run
      const decl = d.parent.parent;
      const key = d.propertyName ?? d.name;
      return ts.isObjectBindingPattern(d.parent) && ts.isVariableDeclaration(decl) && !!(decl.parent.flags & ts.NodeFlags.Const) && !d.dotDotDotToken && !d.initializer
        && ts.isIdentifier(d.name) && ts.isIdentifier(key) && OWN_OUTPUTS.has(key.text) && ownResult(decl.initializer, depth + 1);
    }
    if (!ts.isVariableDeclaration(d) || !ts.isIdentifier(d.name) || !ts.isVariableDeclarationList(d.parent)) return false;
    const holder = d.parent.parent;
    // for (const line of text.split('\n')), for await (const chunk of child.stdout)
    if (ts.isForOfStatement(holder)) return !!(d.parent.flags & ts.NodeFlags.Const) && (ownStream(holder.expression, depth + 1) || ownText(holder.expression, depth + 1));
    if (!ts.isVariableStatement(holder)) return false;
    if (ownOpen.has(sym)) return true; // the variable's own earlier text, joined on (out = out + chunk)
    const known = ownNames.get(sym);
    if (known !== undefined) return known;
    const settled = ownOpen.size === 0;
    ownOpen.add(sym);
    const r = ownHeld(sym, d, depth);
    ownOpen.delete(sym);
    // a "yes" that leaned on a variable still being judged is not kept: that variable may yet turn out not own
    if (settled || !r) ownNames.set(sym, r);
    return r;
  }
  /** Is every value a const or variable of the module's is given, and everything put into it where it stands, own text? */
  function ownHeld(sym, d, depth) {
    if (d.parent.flags & ts.NodeFlags.Const && !d.initializer) return false;
    // a list the text is gathered in (const chunks = []): every use of it is a read the tool knows, or adds own text
    const first = ownSkip(d.initializer);
    const gathers = !!first && ts.isArrayLiteralExpression(first);
    if (gathers && !first.elements.every((el) => !ts.isSpreadElement(el) && ownText(el, depth + 1))) return false;
    const written = first && !gathers ? [first] : [];
    for (const x of ownUses(sym, d)) {
      if (--ownBudget < 0) return false;
      const p = x.parent;
      if (ts.isBinaryExpression(p) && p.left === x && p.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && p.operatorToken.kind <= ts.SyntaxKind.LastAssignment) {
        if (p.operatorToken.kind !== ts.SyntaxKind.EqualsToken && p.operatorToken.kind !== ts.SyntaxKind.PlusEqualsToken) return false;
        written.push(p.right);
        continue;
      }
      if ((ts.isPrefixUnaryExpression(p) || ts.isPostfixUnaryExpression(p)) && (p.operator === ts.SyntaxKind.PlusPlusToken || p.operator === ts.SyntaxKind.MinusMinusToken)) return false;
      if ((ts.isForOfStatement(p) || ts.isForInStatement(p)) && p.initializer === x) return false;
      // written through a pattern ([a, out] = ..., ({ out } = ...)): not followed
      let top = x;
      while (top.parent && (ts.isArrayLiteralExpression(top.parent) || ts.isObjectLiteralExpression(top.parent) || ts.isPropertyAssignment(top.parent) || ts.isShorthandPropertyAssignment(top.parent) || ts.isSpreadElement(top.parent) || ts.isSpreadAssignment(top.parent) || ts.isParenthesizedExpression(top.parent))) top = top.parent;
      if (top !== x && top.parent && ts.isBinaryExpression(top.parent) && top.parent.left === top && top.parent.operatorToken.kind === ts.SyntaxKind.EqualsToken) return false;
      // what is put into the value where it stands: a member written, or a method that changes it
      if ((ts.isPropertyAccessExpression(p) || ts.isElementAccessExpression(p)) && p.expression === x) {
        const g = p.parent;
        if (isAssignTarget(p)) return false;
        const called = g && ts.isCallExpression(g) && g.expression === p && ts.isPropertyAccessExpression(p) ? p.name.text : null;
        if (called && OWN_ADDS.has(called)) { if (!g.arguments.every((a) => !ts.isSpreadElement(a) && ownText(a, depth + 1))) return false; continue; }
        if (called && OWN_CHANGES.has(called)) return false;
        if (gathers && !(called ? OWN_TEXT_METHODS.has(called) : ts.isElementAccessExpression(p) || p.name.text === 'length')) return false;
        continue;
      }
      if (gathers) {
        // Buffer.concat(chunks) and for (const c of chunks) read it; handed anywhere else, it may be added to there
        const concat = ts.isCallExpression(p) && p.arguments.includes(x) && ts.isPropertyAccessExpression(p.expression) && p.expression.name.text === 'concat' && ts.isIdentifier(p.expression.expression) && p.expression.expression.text === 'Buffer';
        if (!concat && !(ts.isForOfStatement(p) && p.expression === x)) return false;
      }
    }
    return written.length + (gathers ? 1 : 0) > 0 && written.every((w) => ownText(w, depth + 1));
  }
  /** A parameter handed a piece of own text: by its own program's stream ('data'), by execFile's callback, or by a list of own text. */
  function ownPiece(d, depth) {
    const fn = d.parent;
    if (ownSpent(fn, depth) || !(ts.isArrowFunction(fn) || ts.isFunctionExpression(fn)) || d.dotDotDotToken || d.initializer || !ts.isIdentifier(d.name)) return false;
    const call = fn.parent;
    if (!call || !ts.isCallExpression(call) || !call.arguments.includes(fn)) return false;
    const at = fn.parameters.indexOf(d);
    const f = calleeFacility(call);
    const how = f && PROGRAMS.exec(f)?.[1];
    // execFile(node, [OWN], (error, stdout, stderr) => ...)
    if (how) return how === 'execFile' && call.arguments[call.arguments.length - 1] === fn && (at === 1 || at === 2) && ownProgram(call, how);
    if (at !== 0 || !ts.isPropertyAccessExpression(call.expression)) return false;
    const recv = call.expression.expression, name = call.expression.name.text;
    // child.stdout.on('data', (chunk) => ...)
    if (OWN_LISTENS.has(name)) return call.arguments[1] === fn && ts.isStringLiteral(call.arguments[0]) && call.arguments[0].text === 'data' && ownStream(recv, depth + 1);
    // text.split('\n').forEach((line) => ...)
    return OWN_EACH.has(name) && call.arguments[0] === fn && ownText(recv, depth + 1);
  }
  /** The output stream (stdout, stderr) of a program the module started from a file of its own. */
  function ownStream(e, depth) {
    if (ownSpent(e, depth)) return false;
    e = ownSkip(e);
    if (ts.isPropertyAccessExpression(e)) return OWN_OUTPUTS.has(e.name.text) && ownChild(e.expression, depth + 1);
    if (ts.isCallExpression(e)) return ts.isPropertyAccessExpression(e.expression) && e.expression.name.text === 'setEncoding' && ownStream(e.expression.expression, depth + 1);
    const d = ownConst(e);
    return !!d && ownStream(d.initializer, depth + 1);
  }
  /** A running program the module started from a file of its own (spawn, execFile, fork), written there or held in a const. */
  function ownChild(e, depth) {
    if (ownSpent(e, depth)) return false;
    e = ownSkip(e);
    if (ts.isCallExpression(e)) {
      const f = calleeFacility(e);
      const how = f && PROGRAMS.exec(f)?.[1];
      return !!how && OWN_STARTS.has(how) && ownProgram(e, how);
    }
    const d = ownConst(e);
    return !!d && ownChild(d.initializer, depth + 1);
  }
  /** The finished run of a program of the module's own: spawnSync's result, or an awaited promisified execFile's. */
  function ownResult(e, depth) {
    if (ownSpent(e, depth)) return false;
    e = ownSkip(e);
    if (ts.isCallExpression(e)) {
      const f = calleeFacility(e);
      if (f && PROGRAMS.test(f)) return PROGRAMS.exec(f)[1] === 'spawnSync' && ownProgram(e, 'spawnSync');
      // const run = promisify(execFile); await run(node, [OWN])
      const made = ownConst(e.expression)?.initializer;
      if (!made || !ts.isCallExpression(made) || calleeFacility(made) !== '"node:util".promisify' || made.arguments.length !== 1) return false;
      const of = made.arguments[0];
      const s = resolve(checker.getSymbolAtLocation(ts.isPropertyAccessExpression(of) ? of.name : of));
      const sd = s?.declarations?.[0];
      return !!sd && isHostFile(sd.getSourceFile()) && facilityName(s) === '"node:child_process".execFile' && ownProgram(e, 'execFile');
    }
    const d = ownConst(e);
    return !!d && ownResult(d.initializer, depth + 1);
  }
  /**
   * Whether a function's guard (`v is T`) is written by hand: in its own return type, its @returns, or a @type on it or
   * on the variable or member that holds it. TypeScript 5.5 infers a guard from a body that only narrows (`(x) =>
   * typeof x === 'number'`): no one wrote it, so it is no hand-written guard (R3), and its body's narrowing is judged
   * where it stands.
   */
  function writtenGuard(fn) {
    if (!fn) return false;
    const hasPredicate = (node) => { let found = false; forEachNode(node, (x) => { if (ts.isTypePredicateNode(x)) found = true; }); return found; };
    let rt;
    try { rt = fn.type ?? ts.getJSDocReturnType(fn); } catch { rt = undefined; }
    if (rt) return ts.isTypePredicateNode(rt);
    const host = fn.parent && (ts.isVariableDeclaration(fn.parent) || ts.isPropertyAssignment(fn.parent) || ts.isPropertyDeclaration(fn.parent)) ? fn.parent : null;
    let jt;
    try { jt = ts.getJSDocType(fn) ?? (host ? ts.getJSDocType(host) ?? (host.parent?.parent && ts.isVariableStatement(host.parent.parent) ? ts.getJSDocType(host.parent.parent) : undefined) : undefined); } catch { jt = undefined; }
    return !!jt && hasPredicate(jt);
  }
  /** Is an object or list literal the left side of an assignment (`[a, b] = …`, `({ a } = …)`), directly or nested? */
  function destructured(lit) {
    let x = lit;
    while (x.parent && (ts.isArrayLiteralExpression(x.parent) || ts.isObjectLiteralExpression(x.parent) || ts.isPropertyAssignment(x.parent) || ts.isShorthandPropertyAssignment(x.parent) || ts.isSpreadElement(x.parent) || ts.isSpreadAssignment(x.parent) || ts.isParenthesizedExpression(x.parent))) x = x.parent;
    return !!x.parent && ts.isBinaryExpression(x.parent) && x.parent.left === x && x.parent.operatorToken.kind === ts.SyntaxKind.EqualsToken;
  }
  /**
   * Is a path made inside a temporary folder the module made itself (mkdtemp, mkdtempSync), or under the system's
   * temporary folder (tmpdir), joined onto or written so? Held directly, in a const, or in a variable of the module's
   * own every assignment of which is such a path (a test's `let dir`, set in a beforeEach).
   */
  function madeTemp(e, depth = 0) {
    if (!e || depth > 6) return false;
    while (ts.isParenthesizedExpression(e) || ts.isAwaitExpression(e) || ts.isNonNullExpression(e) || ts.isAsExpression?.(e)) e = e.expression;
    if (ts.isCallExpression(e)) {
      const f = calleeFacility(e);
      if (TEMP_FOLDERS.has(f)) return true;
      if (f === '"node:path".join' || f === '"node:path".resolve') return madeTemp(e.arguments[0], depth + 1);
      return false;
    }
    if (ts.isTemplateExpression(e)) return !e.head.text && madeTemp(e.templateSpans[0]?.expression, depth + 1);
    if (ts.isBinaryExpression(e) && e.operatorToken.kind === ts.SyntaxKind.PlusToken) return madeTemp(e.left, depth + 1);
    if (ts.isIdentifier(e)) {
      const sym = resolve(checker.getSymbolAtLocation(e));
      const d = sym?.valueDeclaration;
      if (!d || !ts.isVariableDeclaration(d) || !ts.isIdentifier(d.name)) return false;
      if (d.parent.flags & ts.NodeFlags.Const) return !!d.initializer && madeTemp(d.initializer, depth + 1);
      // a variable: every value written to it, in the file that declares it, is a temporary path (and it is written once at least)
      const sf = d.getSourceFile();
      if (sf.isDeclarationFile || tree.moduleOfFile(sf.fileName) !== mod.id) return false;
      const written = d.initializer ? [d.initializer] : [];
      let other = false;
      forEachNode(sf, (x) => {
        if (other || !ts.isIdentifier(x) || x === d.name || resolve(checker.getSymbolAtLocation(x)) !== sym) return;
        const p = x.parent;
        if (p && ts.isBinaryExpression(p) && p.left === x && p.operatorToken.kind === ts.SyntaxKind.EqualsToken) written.push(p.right);
        else if (p && (ts.isBinaryExpression(p) && p.left === x && p.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && p.operatorToken.kind <= ts.SyntaxKind.LastAssignment)) other = true;
        else if (p && (ts.isPrefixUnaryExpression(p) || ts.isPostfixUnaryExpression(p)) && [ts.SyntaxKind.PlusPlusToken, ts.SyntaxKind.MinusMinusToken].includes(p.operator)) other = true;
        else if (p && (ts.isForOfStatement(p) || ts.isForInStatement(p)) && p.initializer === x) other = true;
        else if (p && (ts.isShorthandPropertyAssignment(p) || ts.isArrayLiteralExpression(p)) && destructured(p)) other = true;
      });
      // a placeholder it starts with ('', null, undefined) holds no path
      const placeholder = (w) => ((ts.isStringLiteral(w) || ts.isNoSubstitutionTemplateLiteral(w)) && !w.text) || w.kind === ts.SyntaxKind.NullKeyword || (ts.isIdentifier(w) && w.text === 'undefined');
      const paths = written.filter((w) => !placeholder(w));
      return !other && paths.length > 0 && paths.every((w) => madeTemp(w, depth + 1));
    }
    return false;
  }
  /** Does every value a path evaluates to name a file of this module's own folders? */
  function insideModule(arg) {
    const v = arg && evaluate(arg, arg.getSourceFile().fileName);
    return !!v && v.length > 0 && v.every((x) => {
      if (x === '<node>' || x.includes(WILD)) return false;
      const p = x.startsWith('file://') ? fileURLToPath(x) : x;
      const o = p.startsWith('/') ? ownersOfPath(p) : null;
      return !!o && o.size === 1 && o.has(mod.id);
    });
  }
  /** A program the module starts itself (its result, its output): a script of its own, run by node, or itself the program. */
  function ownProgram(call, how) {
    const args = call.arguments ?? [];
    if (how === 'fork') return insideModule(args[0]);
    if (!['spawn', 'spawnSync', 'execFile', 'execFileSync'].includes(how)) return false;
    const prog = evaluate(args[0], call.getSourceFile().fileName);
    if (!prog || !prog.every((x) => x === '<node>')) return insideModule(args[0]);
    // node: the first of its arguments that is no flag is the script it runs
    const list = args[1];
    if (!list || !ts.isArrayLiteralExpression(list)) return false;
    for (const el of list.elements) {
      if (ts.isSpreadElement(el)) return false;
      const v = evaluate(el, call.getSourceFile().fileName);
      if (!v) return false;
      if (v.every((x) => x.startsWith('-'))) continue;
      return insideModule(el);
    }
    return false;
  }
  /** A map the module itself declares: a variable or a field of its own files (the language's Map), not a parameter. */
  function ownMap(e) {
    while (ts.isParenthesizedExpression(e) || ts.isNonNullExpression(e)) e = e.expression;
    const t = typeAt(e);
    const ms = t?.symbol;
    if (!ms || ms.name !== 'Map' || !(ms.declarations ?? []).some((d) => isLanguageFile(d.getSourceFile().fileName))) return false;
    const s = ts.isPropertyAccessExpression(e) ? checker.getSymbolAtLocation(e.name) : ts.isIdentifier(e) ? checker.getSymbolAtLocation(e) : undefined;
    const d = s?.valueDeclaration;
    return !!d && !d.getSourceFile().isDeclarationFile && tree.moduleOfFile(d.getSourceFile().fileName) === mod.id
      && (ts.isVariableDeclaration(d) || ts.isPropertyDeclaration(d) || ts.isPropertyAssignment(d) || ts.isPropertyAccessExpression(d) || ts.isBinaryExpression(d));
  }
  /** A database the module itself owns (a node:sqlite DatabaseSync): written in place here, or a variable or field of its
   * own files, never one its caller hands it (as ownMap is for a Map). Its stored rows are the module's own channel. */
  function ownDatabase(e) {
    while (ts.isParenthesizedExpression(e) || ts.isNonNullExpression(e)) e = e.expression;
    const t = typeAt(e);
    const ms = t?.symbol;
    if (!ms || ms.name !== 'DatabaseSync' || !(ms.declarations ?? []).some((d) => isHostFile(d.getSourceFile()))) return false;
    if (ts.isNewExpression(e)) return true; // new DatabaseSync(...) the module opens here
    const s = ts.isPropertyAccessExpression(e) ? checker.getSymbolAtLocation(e.name) : ts.isIdentifier(e) ? checker.getSymbolAtLocation(e) : undefined;
    const d = s?.valueDeclaration;
    return !!d && !d.getSourceFile().isDeclarationFile && tree.moduleOfFile(d.getSourceFile().fileName) === mod.id
      && (ts.isVariableDeclaration(d) || ts.isPropertyDeclaration(d) || ts.isPropertyAssignment(d) || ts.isPropertyAccessExpression(d) || ts.isBinaryExpression(d));
  }
  /** A prepared statement of the module's own database (db.prepare(sql)), written in place or held under a const name. */
  function ownStatement(e, depth = 0) {
    if (!e || depth > 6) return false;
    while (ts.isParenthesizedExpression(e) || ts.isNonNullExpression(e)) e = e.expression;
    if (ts.isCallExpression(e) && ts.isPropertyAccessExpression(e.expression) && e.expression.name.text === 'prepare') return ownDatabase(e.expression.expression);
    if (ts.isIdentifier(e)) {
      const d = resolve(checker.getSymbolAtLocation(e))?.valueDeclaration;
      if (d && ts.isVariableDeclaration(d) && d.initializer && (d.parent.flags & ts.NodeFlags.Const)) return ownStatement(d.initializer, depth + 1);
    }
    return false;
  }
  /** Whether an expression's kind is one the host declares, by its name (DurableObjectState and its kin): the same test
   *  ownDatabase makes for DatabaseSync, factored out for the Durable Object SQL chain. */
  const hostTypeNamed = (e, name) => { const t = typeAt(e); const s = t?.symbol; return !!s && s.name === name && (s.declarations ?? []).some((d) => isHostFile(d.getSourceFile())); };
  /** The SqlStorage of a Durable Object the module itself owns, reached as ctx.storage.sql from the module's own
   *  DurableObjectState. Unlike a node:sqlite database (ownDatabase), the state may be the ctx/state PARAMETER of the
   *  module's own constructor or fetch: workerd hands each Durable Object its own state, so a DurableObjectState in the
   *  module's own files is by definition the module's own storage — there is no caller-handed foreign DO storage to read
   *  (a stub to another Durable Object is a Fetcher, reached by fetch/RPC, not a DurableObjectStorage). */
  function ownDurableSql(e) {
    while (ts.isParenthesizedExpression(e) || ts.isNonNullExpression(e)) e = e.expression;
    if (!ts.isPropertyAccessExpression(e) || e.name.text !== 'sql' || !hostTypeNamed(e, 'SqlStorage')) return false;
    const storage = e.expression;
    if (!ts.isPropertyAccessExpression(storage) || storage.name.text !== 'storage' || !hostTypeNamed(storage, 'DurableObjectStorage')) return false;
    const state = storage.expression;
    if (!hostTypeNamed(state, 'DurableObjectState')) return false;
    const s = ts.isPropertyAccessExpression(state) ? checker.getSymbolAtLocation(state.name) : ts.isIdentifier(state) ? checker.getSymbolAtLocation(state) : undefined;
    const d = s?.valueDeclaration;
    return !!d && !d.getSourceFile().isDeclarationFile && tree.moduleOfFile(d.getSourceFile().fileName) === mod.id
      && (ts.isVariableDeclaration(d) || ts.isPropertyDeclaration(d) || ts.isPropertyAssignment(d) || ts.isPropertyAccessExpression(d) || ts.isBinaryExpression(d) || ts.isParameter(d));
  }
  /** A Durable Object SQL cursor of the module's own storage (ctx.storage.sql.exec(sql)), written in place or held
   *  under a const name — mirrors ownStatement for node:sqlite. Its rows are the module's own channel. */
  function ownSqlCursor(e, depth = 0) {
    if (!e || depth > 6) return false;
    while (ts.isParenthesizedExpression(e) || ts.isNonNullExpression(e)) e = e.expression;
    if (ts.isCallExpression(e) && ts.isPropertyAccessExpression(e.expression) && e.expression.name.text === 'exec') return ownDurableSql(e.expression.expression);
    if (ts.isIdentifier(e)) {
      const d = resolve(checker.getSymbolAtLocation(e))?.valueDeclaration;
      if (d && ts.isVariableDeclaration(d) && d.initializer && (d.parent.flags & ts.NodeFlags.Const)) return ownSqlCursor(d.initializer, depth + 1);
    }
    return false;
  }
  let ownTableNames = null;
  const ownTables = () => (ownTableNames ??= new Set(mod.public.some((f) => program.getSourceFile(f)) ? Object.keys(listingOf(mod.id).entries).filter((k) => k.startsWith('table:')).map((k) => k.slice(6)) : []));
  function isExported(fn) {
    let n = fn;
    if ((ts.isArrowFunction(n) || ts.isFunctionExpression(n)) && n.parent && ts.isVariableDeclaration(n.parent)) n = n.parent.parent?.parent;
    return !!n && !!(ts.getCombinedModifierFlags(n) & ts.ModifierFlags.Export);
  }
  function viaOf(e, provider, depth = 0) {
    if (!e || depth > 6) return 'direct';
    while (ts.isParenthesizedExpression(e) || ts.isAwaitExpression(e) || ts.isNonNullExpression(e)) e = e.expression;
    const from = (sym) => {
      for (const d of resolve(sym)?.declarations ?? []) { const x = entryOf(d); if (x && x.module !== provider) return { via: x.module, item: x.item }; }
      return null;
    };
    if (ts.isCallExpression(e) || ts.isNewExpression(e)) {
      const callee = ts.isPropertyAccessExpression(e.expression) ? e.expression.name : e.expression;
      return from(checker.getSymbolAtLocation(callee)) ?? (ts.isPropertyAccessExpression(e.expression) ? viaOf(e.expression.expression, provider, depth + 1) : 'direct');
    }
    if (ts.isPropertyAccessExpression(e)) return from(checker.getSymbolAtLocation(e.name)) ?? viaOf(e.expression, provider, depth + 1);
    if (ts.isElementAccessExpression(e)) return viaOf(e.expression, provider, depth + 1);
    if (ts.isIdentifier(e)) {
      const sym = checker.getSymbolAtLocation(e);
      if (sym && sym.flags & ts.SymbolFlags.Alias) {
        // a name imported through a middle module that hands it on (a re-export)
        const spec = sym.declarations?.[0];
        let imp = spec; while (imp && !ts.isImportDeclaration(imp)) imp = imp.parent;
        const file = imp && checker.getSymbolAtLocation(imp.moduleSpecifier)?.valueDeclaration?.getSourceFile?.().fileName;
        const q = file && tree.moduleOfFile(file);
        if (q && q !== provider && q !== mod.id) return { via: q, item: spec.propertyName?.text ?? spec.name?.text ?? '*' };
        return from(sym) ?? 'direct';
      }
      const d = sym?.valueDeclaration;
      if (d && ts.isVariableDeclaration(d) && d.initializer) return viaOf(d.initializer, provider, depth + 1);
      if (d && ts.isBindingElement(d)) { let h = d.parent; while (h && !ts.isVariableDeclaration(h)) h = h.parent; if (h?.initializer) return viaOf(h.initializer, provider, depth + 1); }
    }
    return 'direct';
  }

  // ---- conversions (R5, R6, R7, R11, R15, R16, R17): the tool relates both kinds itself, member by member ----
  /** A value written in place, which no other module holds; an object written with another module's value spread
   * into it is not (its hidden members come along, R17). */
  const isFresh = (e) => {
    while (e && ts.isParenthesizedExpression(e)) e = e.expression;
    if (e && ts.isObjectLiteralExpression(e)) return !e.properties.some((p) => ts.isSpreadAssignment(p) && !isFresh(p.expression) && productKind(typeAt(p.expression) ?? { flags: 0 }));
    return !!e && (ts.isArrayLiteralExpression(e) || ts.isArrowFunction(e) || ts.isFunctionExpression(e));
  };
  const assignable = (a, b) => { try { return checker.isTypeAssignableTo(a, b); } catch { return true; } };
  const readonlyProp = (p) => !!(p.checkFlags & 8) || (p.declarations ?? []).some((d) => (ts.getCombinedModifierFlags(d) & ts.ModifierFlags.Readonly) || ts.getJSDocReadonlyTag?.(d));
  const isMethod = (p) => (p.declarations ?? []).some((d) => ts.isMethodSignature(d) || ts.isMethodDeclaration(d));
  const isReadonlyArray = (t) => ['ReadonlyArray'].includes(t.symbol?.name) || !!(checker.isTupleType(t) && t.target?.readonly);
  /**
   * One conversion (the sites are in process/research/uses-metadata-25nov/conversion-sites.md): the source side is used
   * as `source` says (handed on, stored, or converted), the target side as a conversion; then, unless only checked
   * (satisfies), the tool's own relation member by member, over each member of a union.
   */
  function relate(S, T, e, node, how, { source = 'conversion', check = true } = {}) {
    if (!S || !T || S === T) return;
    const sd = kindDecls(S), td = kindDecls(T);
    // a union is involved by its members, whether the product names it (an alias) or spells it out
    const ownIn = (t) => isOwnKind(t) || !!(t.flags & ts.TypeFlags.Union && t.types.some(isOwnKind));
    const involved = sd.length || td.length || ownIn(S) || ownIn(T);
    if (!involved) return;
    // R11: both sides of the conversion
    const route = viaOf(e, null);
    const mark = fnMark(S, T, e);
    for (const d of sd) addUse(entryOf(d), node, source, route.via === entryOf(d).module ? 'direct' : route, mark(entryOf(d)));
    for (const d of td) addUse(entryOf(d), node, 'conversion', 'direct', mark(entryOf(d)));
    // a value handed to a slot of kind unknown, object, {} or any: every member it has is read
    if (T.flags & (ts.TypeFlags.Unknown | ts.TypeFlags.Any) || (isObj(T) && !checker.getPropertiesOfType(T).length && !T.getCallSignatures().length)) {
      for (const o of objectParts(S)) for (const p of checker.getPropertiesOfType(o)) for (const d of p.declarations ?? []) addUse(entryOf(d), node, 'read', route);
    }
    // S4: a value of another module's kind given a kind this module writes itself, a copy of it under another name
    // (never `@typedef {Amount} Price`, which is the provider's kind): the copy's readers read the provider's kind
    // through it, so the place names both (`relabels`), and they hear of its changes too (notice.mjs)
    const ownAlias = isObj(T) && T.aliasSymbol && (T.aliasSymbol.declarations ?? []).some((d) => tree.moduleOfFile(d.getSourceFile().fileName) === mod.id && !d.getSourceFile().isDeclarationFile) ? T.aliasSymbol : null;
    const original = ownAlias && isObj(S) ? [S.aliasSymbol, S.symbol].flatMap((x) => x?.declarations ?? []).map(entryOf).find((x) => x?.listed && KIND_ITEMS.has(x.kind)) : null;
    if (original) {
      place('S4', node, { what: `${how}: ${original.module}'s ${original.item} relabelled as this module's own kind ${ownAlias.name}`, mayRefer: [original.module],
        waitsOn: `this module: ${ownAlias.name} written as ${original.module}'s kind`, item: ownAlias.name, relabels: { provider: original.module, item: original.item } });
    }
    // a union is converted member by member: each of its kinds to the kind of the target it stands in for
    const ss = S.flags & ts.TypeFlags.Union ? S.types : [S];
    const tt = T.flags & ts.TypeFlags.Union ? T.types.filter(isObj) : [T];
    // R15: a value the host declares, given a kind the product declares. Judged by the kind of the target the value
    // stands in for, never by the target's name: a union written as a product's alias or spelled out, by any route (an
    // argument, a member, `| undefined` of an optional member), reads alike; a host kind inside it (a list) is no relabelling.
    for (const s of ss) {
      if (!isObj(s) || !hostDeclared(s) || kindDecls(s).length) continue;
      const fits = tt.filter((x) => assignable(s, x));
      const into = fits.length ? fits : tt.length === 1 ? tt : [];
      if (into.length && !into.some(hostDeclared) && into.some((x) => kindDecls(x).length || isOwnKind(x))) {
        place('R15', node, { what: `${how}: gives ${typeText(checker, s)}, which the host declares, a kind the product declares`, mayRefer: kindOwners(s, ...into, ...originOf(e)) });
        break;
      }
    }
    if (!check) return;
    for (const s of ss) {
      const t = tt.length === 1 ? tt[0] : tt.find((x) => assignable(s, x));
      if (t) structure(s, t, ss.length > 1 ? null : e, node, how, 0, [S, T, ...originOf(e)]);
    }
  }
  function structure(S, T, e, node, how, depth, roots = [S, T]) {
    if (depth > 2 || !isObj(S) || !isObj(T) || S === T) return;
    const fresh = depth === 0 && isFresh(e);
    // R7: a function with more parameters than the one expected
    const ss = S.getCallSignatures(), tsigs = T.getCallSignatures();
    // a generic signature is related by the checker's own instantiation (R20 keeps generic kinds to those it relates)
    if (ss.some((x) => x.typeParameters?.length) || tsigs.some((x) => x.typeParameters?.length)) return;
    if (ss.length && tsigs.length) {
      const sp = ss[0].getParameters().length, tp = Math.max(...tsigs.map((x) => x.getParameters().length));
      const restT = tsigs.some((x) => x.getParameters().some((p) => p.valueDeclaration && ts.isParameter(p.valueDeclaration) && p.valueDeclaration.dotDotDotToken));
      if (sp > tp && !restT) place('R7', node, { what: `${how}: a function of ${sp} parameters where ${tp} are expected`, mayRefer: [ANY] });
      // R5: parameters taken contravariantly
      const ps = ss[0].getParameters(), pt = tsigs[0].getParameters();
      for (let i = 0; i < Math.min(ps.length, pt.length); i++) {
        const a = checker.getTypeOfSymbol(pt[i]), b = checker.getTypeOfSymbol(ps[i]);
        if (!assignable(a, b) && (kindDecls(a).length || kindDecls(b).length)) place('R5', node, { what: `${how}: parameter ${i + 1} accepts ${typeText(checker, b)} where ${typeText(checker, a)} may be handed in`, mayRefer: [ANY] });
      }
      return;
    }
    // R6: writable list elements are invariant
    if (checker.isArrayType(S) && checker.isArrayType(T) && !isReadonlyArray(T)) {
      const a = checker.getTypeArguments(S)[0], b = checker.getTypeArguments(T)[0];
      if (a && b && a !== b && !(assignable(a, b) && assignable(b, a)) && !fresh) place('R6', node, { what: `${how}: a list of ${typeText(checker, a)} given the writable kind ${typeText(checker, T)}`, mayRefer: kindOwners(...roots, a, b) });
      return;
    }
    if (checker.isArrayType(S) || checker.isArrayType(T) || checker.isTupleType(S)) return;
    // R17: no conversion to a kind with an index signature from one without, and no protocol member dropped
    if (checker.getIndexInfosOfType(T).length && !checker.getIndexInfosOfType(S).length && !fresh && checker.getPropertiesOfType(S).length && productKind(S)) {
      place('R17', node, { what: `${how}: ${typeText(checker, S)} given a kind with an index signature`, mayRefer: kindOwners(...roots, S, T) });
    }
    for (const p of checker.getPropertiesOfType(S)) {
      const symbolKeyed = String(p.escapedName).startsWith('__@');
      const protocol = PROTOCOL.includes(p.name) || symbolKeyed;
      // a member keyed by a symbol (Symbol.asyncIterator) is looked up by its own internal name: the checker's lookup by
      // a written name escapes that name again and never finds it
      const kept = symbolKeyed ? checker.getPropertiesOfType(T).some((q) => q.escapedName === p.escapedName) : !!checker.getPropertyOfType(T, p.name);
      if (protocol && !kept && (p.declarations ?? []).some((d) => entryOf(d) || tree.moduleOfFile(d.getSourceFile().fileName) === mod.id)) {
        const shown = symbolKeyed ? String(p.escapedName).replace(/^__@([A-Za-z]+)@\d+$/, '[Symbol.$1]') : p.name;
        place('R17', node, { what: `${how}: drops ${shown}, which the language calls by itself`, mayRefer: kindOwners(...roots, S, T) });
      }
    }
    for (const tp of checker.getPropertiesOfType(T)) {
      const sp = checker.getPropertyOfType(S, tp.name);
      if (!sp) {
        // R6: no widening into an optional member the source may hold
        if (tp.flags & ts.SymbolFlags.Optional && !fresh) place('R6', node, { what: `${how}: optional member ${tp.name} that ${typeText(checker, S)} may hold under another kind`, mayRefer: kindOwners(...roots, S, T) });
        continue;
      }
      const a = checker.getTypeOfSymbol(sp), b = checker.getTypeOfSymbol(tp);
      if (isMethod(tp) || isMethod(sp)) { structure(a, b, null, node, `${how}, member ${tp.name}`, depth + 1, roots); continue; }
      if (!readonlyProp(tp)) {
        if (readonlyProp(sp) && !fresh) place('R6', node, { what: `${how}: member ${tp.name} is read-only in ${typeText(checker, S)} and writable in ${typeText(checker, T)}`, mayRefer: kindOwners(...roots, S, T) });
        else if (a !== b && !fresh && assignable(a, b) && !assignable(b, a) && (kindDecls(a).length || kindDecls(b).length)) place('R6', node, { what: `${how}: writable member ${tp.name} of ${typeText(checker, a)} given ${typeText(checker, b)}`, mayRefer: kindOwners(...roots, S, T) });
      }
      if (a.getCallSignatures().length && b.getCallSignatures().length) structure(a, b, null, node, `${how}, member ${tp.name}`, depth + 1, roots);
      else if (!fresh) structure(a, b, null, node, `${how}, member ${tp.name}`, depth + 1, roots);
    }
  }
  /** The conversion of an expression to the kind expected where it stands. */
  function conversionAt(e, how, source = 'conversion') {
    let T;
    try { T = checker.getContextualType(e); } catch { T = undefined; }
    if (!T) return;
    relate(typeAt(e), T, e, e, how, { source });
  }

  // ---- implicitly invoked members (R11) ----
  function implicit(t, names, node) {
    if (!t) return;
    for (const u of (t.flags & ts.TypeFlags.Union ? t.types : [t]).flatMap(objectParts)) {
      for (const p of checker.getPropertiesOfType(u)) {
        if (!names.some((n) => (n.startsWith('__@') ? p.escapedName.startsWith(n) : p.name === n))) continue;
        for (const d of p.declarations ?? []) addUse(entryOf(d), node, names.includes('__@iterator') ? 'iterate' : 'implicit member');
      }
    }
  }

  // ---- kinds held by a value: what of the value a place uses (a member, the whole value, or neither) ----
  const callableOnly = (t) => isObj(t) && (t.getCallSignatures().length > 0 || t.getConstructSignatures().length > 0) && !checker.getPropertiesOfType(t).some((p) => p.name !== 'prototype');
  /** The top of a kind's own declaration: a typedef, a type alias, a class, or the kind written in place as its whole body. */
  const isKindDecl = (d) => ts.isJSDocTypedefTag(d) || ts.isTypeAliasDeclaration(d) || ts.isClassDeclaration(d) || ts.isClassExpression(d) || ts.isInterfaceDeclaration(d)
    || (ts.isJSDocTypeLiteral(d) && !!d.parent && ts.isJSDocTypedefTag(d.parent))
    || (ts.isTypeLiteralNode(d) && !!d.parent && (ts.isTypeAliasDeclaration(d.parent) || (ts.isJSDocTypeExpression(d.parent) && !!d.parent.parent && ts.isJSDocTypedefTag(d.parent.parent))));
  /** The listed kind, handle kind or class of another module that a type is itself, or null. */
  function kindOfType(t) {
    if (!t || !(t.flags & (ts.TypeFlags.Object | ts.TypeFlags.Intersection)) || (isObj(t) && callableOnly(t))) return null;
    for (const s of [t.aliasSymbol, t.symbol]) for (const d of s?.declarations ?? []) {
      if (!isKindDecl(d)) continue;
      const e = entryOf(d);
      if (e && e.listed && KIND_ITEMS.has(e.kind)) return e;
    }
    return null;
  }
  /**
   * The listed kinds of other modules a value of type t holds: each as the value itself (`self`, with its types: a
   * union's or an intersection's part, or a read-only or other mapped form of it, whose members are the value's), or
   * inside it (`inner`: in a list, a map, a promise, or a member of an object of no listed kind). A listed kind's own
   * members are its own (a change to a kind inside it changes it).
   */
  function heldKinds(t, out = new Map(), self = true, depth = 0, seen = new Map()) {
    const bit = self ? 1 : 2;
    if (!t || depth > 6 || (seen.get(t) ?? 0) & bit) return out;
    seen.set(t, (seen.get(t) ?? 0) | bit);
    const k = kindOfType(t);
    if (k) {
      const key = `${k.module}|${k.item}`;
      if (!out.has(key)) out.set(key, { e: k, self: false, inner: false, types: [] });
      const o = out.get(key);
      if (self) { o.self = true; o.types.push(t); } else o.inner = true;
      // the kinds a generic kind is given (Box<Quote>) are inside it, not among its own members
      for (const a of [...(t.aliasTypeArguments ?? []), ...(isObj(t) && t.objectFlags & ts.ObjectFlags.Reference ? checker.getTypeArguments(t) ?? [] : [])]) heldKinds(a, out, false, depth + 1, seen);
      return out;
    }
    if (t.flags & ts.TypeFlags.UnionOrIntersection) { for (const u of t.types) heldKinds(u, out, self, depth + 1, seen); return out; }
    if (!isObj(t) || callableOnly(t)) return out;
    // Readonly<K>, Partial<K>, Pick<K, …>: K's own members; Record<…, K>: K inside
    const mapped = !!(t.objectFlags & ts.ObjectFlags.Mapped) && t.aliasSymbol?.name !== 'Record';
    for (const a of t.aliasTypeArguments ?? []) heldKinds(a, out, self && mapped, depth + 1, seen);
    if (t.objectFlags & ts.ObjectFlags.Reference) for (const a of checker.getTypeArguments(t) ?? []) heldKinds(a, out, false, depth + 1, seen);
    if (!hostDeclared(t) && !mapped) for (const p of checker.getPropertiesOfType(t)) heldKinds(checker.getTypeOfSymbol(p), out, false, depth + 1, seen);
    for (const i of checker.getIndexInfosOfType(t)) heldKinds(i.type, out, false, depth + 1, seen);
    return out;
  }
  /** Is `name` a member of the kind as held (one of its own types)? */
  const memberOf = (h, name) => h.types.some((t) => !!checker.getPropertyOfType(t, name));
  /**
   * The use of a kind's member named on a value (`v.name`, `{ name } = v`): for each listed kind the value is itself, a
   * read of that member where it is one of the kind's, the whole value where it is not (a member the kind may come to
   * have). A member of a kind written inside a kind's member (`v.lines[0].price`) is a use of the whole kind.
   */
  function memberMark(baseType, name, e) {
    for (const h of heldKinds(baseType).values()) if (h.self && h.e.module === e.module && h.e.item === e.item) return memberOf(h, name) ? { value: 'member', member: name } : { value: 'whole' };
    return { value: 'whole' };
  }

  /** A function of the module's own, written in place or named, whose parameters are all it reads of what it is handed. */
  function isOwnFunction(e) {
    while (e && ts.isParenthesizedExpression(e)) e = e.expression;
    if (!e) return false;
    let d = e;
    if (ts.isIdentifier(e) || ts.isPropertyAccessExpression(e)) {
      const s = resolve(checker.getSymbolAtLocation(ts.isPropertyAccessExpression(e) ? e.name : e));
      d = s?.valueDeclaration;
      if (d && ts.isVariableDeclaration(d)) d = d.initializer;
      while (d && ts.isParenthesizedExpression(d)) d = d.expression;
    }
    if (!d || !(ts.isArrowFunction(d) || ts.isFunctionExpression(d) || ts.isMethodDeclaration(d) || ts.isFunctionDeclaration(d)) || !mod.files.includes(d.getSourceFile().fileName)) return false;
    let args = false;
    forEachNode(d, (x) => { if (ts.isIdentifier(x) && x.text === 'arguments') args = true; });
    return !args;
  }
  /**
   * A function of the module's own given where a function is expected (a callback written in place, a method of an
   * object written in place, a function of its own named): what it is handed lands in its parameters, each use of them
   * judged where it stands, and what it hands back is judged at its returns; so a kind its parameters take as expected
   * is not used whole here (`none`). A parameter stated wider than what it is handed, or any other function handed on,
   * uses the kind whole (the default).
   */
  function fnMark(S, T, e) {
    if (!e || !isObj(S) || !isObj(T) || !callableOnly(S) || !callableOnly(T) || !isOwnFunction(e)) return () => undefined;
    const ss = S.getCallSignatures()[0], tsig = T.getCallSignatures()[0];
    if (!ss || !tsig) return () => undefined;
    const sp = ss.getParameters(), tp = tsig.getParameters();
    const rest = sp.length && sp[sp.length - 1].valueDeclaration && ts.isParameter(sp[sp.length - 1].valueDeclaration) && sp[sp.length - 1].valueDeclaration.dotDotDotToken;
    return (en) => {
      if (!en || !KIND_ITEMS.has(en.kind)) return undefined;
      const key = `${en.module}|${en.item}`;
      for (let i = 0; i < tp.length; i++) {
        if (!heldKinds(checker.getTypeOfSymbol(tp[i])).has(key)) continue;
        const own = i < sp.length ? sp[i] : rest ? sp[sp.length - 1] : null;
        if (own && !heldKinds(checker.getTypeOfSymbol(own)).has(key)) return { value: 'whole' };
      }
      return { value: 'none' };
    };
  }

  // ---- the walk ----
  const resolver = makeResolver(tree);
  const isJSDocNode = (n) => n.kind >= ts.SyntaxKind.FirstJSDocNode && n.kind <= ts.SyntaxKind.LastJSDocNode;
  const inType = (n) => { for (let p = n; p; p = p.parent) { if (isJSDocNode(p) || ts.isTypeNode(p) && !ts.isExpressionWithTypeArguments(p)) return true; if (ts.isStatement(p) || ts.isSourceFile(p)) return false; } return false; };
  const isAssignTarget = (e) => { const p = e.parent; return !!p && ((ts.isBinaryExpression(p) && p.left === e && p.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && p.operatorToken.kind <= ts.SyntaxKind.LastAssignment) || ((ts.isPrefixUnaryExpression(p) || ts.isPostfixUnaryExpression(p)) && [ts.SyntaxKind.PlusPlusToken, ts.SyntaxKind.MinusMinusToken].includes(p.operator)) || ts.isDeleteExpression(p)); };
  function refType(id) {
    for (let p = id.parent; p; p = p.parent) {
      if (ts.isJSDocAugmentsTag?.(p) || ts.isJSDocImplementsTag?.(p) || ts.isHeritageClause(p)) return 'extends';
      if (isJSDocNode(p) || ts.isTypeNode(p) && !ts.isExpressionWithTypeArguments(p)) return 'type named';
      if (ts.isExportDeclaration(p)) return 're-export';
      if (ts.isImportDeclaration(p) || ts.isImportEqualsDeclaration(p)) return 'import';
      if (ts.isStatement(p)) break;
    }
    let e = id;
    while (e.parent && ts.isPropertyAccessExpression(e.parent) && e.parent.name === e) e = e.parent;
    const p = e.parent;
    if (p && ts.isCallExpression(p) && p.expression === e) return 'call';
    if (p && ts.isTaggedTemplateExpression(p) && p.tag === e) return 'call';
    if (p && ts.isNewExpression(p) && p.expression === e) return 'construct';
    if (isAssignTarget(e)) return 'write';
    return 'read';
  }
  /** Is this identifier the name a declaration of the module itself declares? */
  const isDeclName = (id) => { const p = id.parent; return !!p && (ts.isDeclaration?.(p) ?? false) && p.name === id && !ts.isImportSpecifier(p) && !ts.isExportSpecifier(p) && !ts.isImportClause(p) && !ts.isNamespaceImport(p); };

  for (const sf of files) {
    const fileName = sf.fileName;
    const isTest = mod.tests.includes(fileName);
    if (isTest) testIndex(sf);
    // the first argument of each deliberate error assertion, and a function stored before and handed to one (check.mjs)
    const errorSpans = isTest ? errorAssertionSpans(sf) : [];
    const inErrorAssertion = (pos) => errorSpans.some(([s, e]) => pos >= s && pos < e);

    // R10: comments that silence the checker
    for (const m of sf.text.matchAll(/@ts-(ignore|expect-error|nocheck)\b/g)) {
      const node = nodeAtPos(sf, m.index);
      if (node) place('R10', node, { what: `@ts-${m[1]} silences the checker` });
    }
    // S11: a generated file names its generator and inputs
    const head = sf.text.split('\n').slice(0, 10).join('\n');
    const gen = /@generated\b(.*)/.exec(head);
    if (gen) {
      const named = [...gen[1].matchAll(/([\w./-]+\.\w+)/g)].map((x) => x[1]);
      if (!named.length) place('S11', sf.statements[0] ?? sf, { what: 'a generated file that does not name its generator and inputs' });
      for (const n of named) for (const m of ownersOfPath(path.join(tree.root, n)) ?? []) if (m !== mod.id) addUse({ module: m, item: n, kind: 'file', listed: false }, sf.statements[0] ?? sf, 'file');
    }
    // The checker's complaints: code that does not keep the standard's settings (S4), with the modules whose kinds they involve.
    for (const d of complaints.get(sf) ?? []) {
      if (d.start === undefined || inErrorAssertion(d.start)) continue;
      const node = nodeAtPos(sf, d.start) ?? sf;
      const msg = ts.flattenDiagnosticMessageText(d.messageText, ' ');
      if (d.code === 2307 || d.code === 7016) {
        const m = /'([^']+)'/.exec(msg)?.[1] ?? '';
        if (m.startsWith('.') || resolver.isOwn(m)) place('S1', node, { what: `an import the tool cannot resolve: ${m}`, mayRefer: modulesOfSpec(m, fileName), unresolvedImport: true });
        else { inventory.set(m, packageName(m)); place('R14', node, { what: `uses ${m}, which the tool has no description of`, waitsOn: UNRESOLVED_WAIT, unknownHost: isHostModule(m), mayRefer: isHostModule(m) ? [] : [ANY], unresolvedImport: true }); }
        continue;
      }
      let stmt = node; while (stmt.parent && !ts.isStatement(stmt) && !ts.isSourceFile(stmt.parent)) stmt = stmt.parent;
      const involved = new Set();
      let untyped = false;
      forEachNode(stmt, (n) => {
        if (!ts.isIdentifier(n)) return;
        const s = resolve(checker.getSymbolAtLocation(n));
        for (const x of s?.declarations ?? []) { const en = entryOf(x); if (en) involved.add(en.module); }
        const t = typeAt(n);
        if (t && (hasAny(t) || hasUnknown(t))) untyped = true;
        for (const x of kindDecls(t)) involved.add(entryOf(x).module);
      });
      for (const r of d.relatedInformation ?? []) { const m = r.file && tree.moduleOfFile(r.file.fileName); if (m && m !== mod.id) involved.add(m); }
      place('S4', node, { what: `the checker: ${msg}`.slice(0, 300), mayRefer: untyped ? [ANY] : [...involved], waitsOn: 'this module: code the checker accepts under the standard\'s settings', unknownHost: hostGap(d, msg, node) });
    }

    /** A name (S1 to S3, R11, R14): what an identifier in code or in a comment resolves to. */
    const nameUse = (n) => {
      if (isDeclName(n)) return;
      let sym = checker.getSymbolAtLocation(n);
      if (!sym && n.parent && ts.isShorthandPropertyAssignment(n.parent)) sym = checker.getShorthandAssignmentValueSymbol(n.parent);
      const target = resolve(sym);
      if (!target) return;
      const decls = (target.declarations ?? []).filter((d) => !hostExpando(d));
      const host = decls.length && decls.every((d) => isHostFile(d.getSourceFile()));
      const kind = refType(n);
      if (host) {
        if (kind !== 'type' && kind !== 'import') facility(n, target, { write: kind === 'write' && ts.isPropertyAccessExpression(n.parent) && n.parent.name === n });
        return;
      }
      for (const d of decls) {
        const e = entryOf(d);
        if (!e) continue;
        if (d.getSourceFile().isDeclarationFile) place('R10', n, { what: `refers to ${e.item}, declared in a declaration file the checker does not check`, mayRefer: [e.module] });
        const base = ts.isPropertyAccessExpression(n.parent) && n.parent.name === n ? n.parent.expression : null;
        // a member of a kind of plain data is the kind's item: named on a value of the kind, a read of that member
        const holder = base ?? (n.parent && ts.isBindingElement(n.parent) && n.parent.propertyName === n ? n.parent.parent : null);
        const mark = e.kind === 'type' && !isKindDecl(d) ? (holder ? memberMark(typeAt(holder), n.text, e) : { value: 'whole' }) : undefined;
        // a test that writes over a provider's member (not a field of a value of its kind of plain data) replaces it: a mock
        addUse(e, n, isTest && kind === 'write' && e.kind !== 'type' ? 'mock' : kind, base ? viaOf(base, e.module) : kind === 'import' || kind === 'type' ? 'direct' : viaOf(n, e.module), mark);
      }
    };

    forEachNode(sf, (n) => {
      if (ts.isIdentifier(n) && !isLabel(n)) nameUse(n);
      // an import that names nothing (import '…'), and export * from '…': the module object is used
      if ((ts.isImportDeclaration(n) && !n.importClause) || (ts.isExportDeclaration(n) && !n.exportClause)) {
        if (n.moduleSpecifier && ts.isStringLiteral(n.moduleSpecifier)) loadOf(n.moduleSpecifier.text, n, 'import');
      }
      // S3: a computed member of another module's module object, or of a value of a product kind
      if (ts.isElementAccessExpression(n)) {
        const s = resolve(checker.getSymbolAtLocation(n.expression));
        const ns = (s?.declarations ?? []).find((d) => ts.isSourceFile(d));
        const lit = ts.isStringLiteral(n.argumentExpression) || ts.isNumericLiteral(n.argumentExpression) ? [n.argumentExpression.text] : literalUnion(typeAt(n.argumentExpression));
        if (ns && !lit) { const m = tree.moduleOfFile(ns.fileName); if (m && m !== mod.id) place('S3', n, { what: `a computed member of ${m}'s module object`, mayRefer: [m] }); }
        else if (ns && lit) {
          // W[k] with k a written-out name or a choice of them: a use of each member it may name (S3)
          const exports = checker.getExportsOfModule(checker.getSymbolAtLocation(n.expression) ? resolve(checker.getSymbolAtLocation(n.expression)) : s);
          for (const name of lit) for (const x of exports.filter((y) => y.name === name)) for (const d of resolve(x)?.declarations ?? []) addUse(entryOf(d), n, 'namespace member', 'direct');
        }
        else if (!lit && productKind(typeAt(n.expression) ?? {})) {
          const t = typeAt(n.expression);
          if (t && !checker.getIndexInfosOfType(t).length && !checker.isArrayType(t) && !checker.isTupleType(t)) place('S3', n, { what: 'a member named by a value the tool cannot read', mayRefer: kindOwners(t, ...originOf(n.expression)) });
        }
      }
      // destructuring: each member taken apart is read
      if (ts.isObjectBindingPattern(n)) {
        const t = typeAt(n);
        let h = n.parent; while (h && !ts.isVariableDeclaration(h) && !ts.isParameter(h)) h = h.parent;
        for (const el of n.elements) {
          const nm = el.propertyName ?? el.name;
          if (!t || !ts.isIdentifier(nm)) continue;
          const p = checker.getPropertyOfType(t, nm.text);
          for (const d of p?.declarations ?? []) { const e = entryOf(d); if (e) addUse(e, nm, 'read', h && ts.isVariableDeclaration(h) ? viaOf(h.initializer, e.module) : 'direct', e.kind === 'type' ? memberMark(t, nm.text, e) : undefined); }
          if (t && ts.isIdentifier(nm) && p && (p.declarations ?? []).every((d) => isHostFile(d.getSourceFile()))) facility(nm, p);
        }
      }

      // ---- R1: no value of kind any ----
      if ((ts.isIdentifier(n) && !inType(n) && !isDeclNameOrImport(n) && !isLabel(n)) || ts.isPropertyAccessExpression(n) || ts.isElementAccessExpression(n) || ts.isCallExpression(n) || ts.isNewExpression(n)) {
        // a member's name (`x.name`) or a renamed key taken apart (`{ prefix: p }`) is no value; the value is the whole or the binding
        const keyName = ts.isIdentifier(n) && n.parent && ((ts.isPropertyAccessExpression(n.parent) && n.parent.name === n) || (ts.isBindingElement(n.parent) && n.parent.propertyName === n));
        if (!keyName && !inErrorAssertion(n.getStart(sf))) {
          const t = typeAt(n);
          // a value of kind any only because the tool's description of the host leaves out what made it: a note on the host
          if (t && hasAny(t)) place('R1', n, { what: `a value of kind ${typeText(checker, t).slice(0, 80)}`, unknownHost: fromHostGap(n) });
        }
      }
      // ---- R2: structure given to a value of kind unknown that is not from the module's own channel ----
      if (ts.isPropertyAccessExpression(n) && ts.isIdentifier(n.expression)) {
        // the kind at the read, as narrowed there: by instanceof (S4) to a class, or by another module's exported check, it is
        // that class's or that module's value; narrowed by hand (`in`, a guard of this module) the place is the narrowing (below)
        const t = typeAt(n.expression);
        // the value itself of kind unknown (or one of its choices): a method of a list or map that holds unknown values
        // (`cache.get`) gives nothing a shape; what it hands back is judged where it is read
        const isUnknown = t && (t.flags & ts.TypeFlags.Unknown || (t.flags & ts.TypeFlags.Union && t.types.some((u) => u.flags & ts.TypeFlags.Unknown)));
        if (isUnknown && !isAssignTarget(n) && !ownChannel(n.expression)) place('R2', n, { what: `reads ${n.name.text} of a value of kind unknown that is not from this module's own channel`, waitsOn: 'the owner of the data: its reader' });
      }
      if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.InKeyword) {
        const t = typeAt(n.right);
        if (t && ts.isIdentifier(n.right) && hasUnknown(checker.getTypeOfSymbol(checker.getSymbolAtLocation(n.right) ?? { flags: 0 }) ?? t) && !ownChannel(n.right)) place('R2', n, { what: 'narrows a value of kind unknown that is not from this module\'s own channel', waitsOn: 'the owner of the data: its reader' });
      }
      // a hand-written guard of this module (`v is T`, R3) gives its argument a shape: a place where that is not its own channel
      if (ts.isCallExpression(n)) {
        const sig = checker.getResolvedSignature(n);
        const pred = sig && checker.getTypePredicateOfSignature(sig);
        const arg = pred && typeof pred.parameterIndex === 'number' ? n.arguments[pred.parameterIndex] : undefined;
        const decl = sig?.getDeclaration();
        const own = decl && !decl.getSourceFile().isDeclarationFile && tree.moduleOfFile(decl.getSourceFile().fileName) === mod.id && writtenGuard(decl);
        const t = arg && typeAt(arg);
        if (own && t && hasUnknown(t) && !ownChannel(arg)) place('R2', n, { what: `a guard of this module gives a value of kind unknown that is not from this module's own channel the kind ${typeText(checker, pred.type).slice(0, 80)}`, waitsOn: 'the owner of the data: its reader', mayRefer: kindOwners(pred.type) });
      }

      // R19 (narrowing relied on only for a const or a never-assigned parameter) is lifted to guidance: narrowing is
      // intra-module, so it opens no untold cross-module dependency, and the owner's Group 1-6 fold removed it as a place
      // (build text 2c; process/decisions/conservative-fold.md).

      // ---- calls ----
      if (ts.isCallExpression(n) || ts.isNewExpression(n)) call(n, isTest);
      // the result of a call is a value of its kind (R11), received through the module it came from
      if ((ts.isCallExpression(n) || ts.isNewExpression(n)) && !inErrorAssertion(n.getStart(sf))) {
        const t = typeAt(n);
        for (const d of kindDecls(t)) { const e = entryOf(d); addUse(e, n, 'receive', viaOf(n, e.module)); }
      }
      // ---- conversions: every site where the checker relates one type to another (conversion-sites.md) ----
      if (!inErrorAssertion(n.getStart(sf))) conversions(n);
      // a cast (R16; R2 where the value is of kind unknown)
      if (ts.isParenthesizedExpression(n) && ts.getJSDocTypeTag(n)) cast(n);
      // a class built on another module's class: its overrides (R5); the kinds it says it implements
      if ((ts.isClassDeclaration(n) || ts.isClassExpression(n))) overrides(n);
      // a value of another module's kind thrown, and another module's error class caught
      if (ts.isThrowStatement(n) && n.expression) for (const d of kindDecls(typeAt(n.expression))) addUse(entryOf(d), n.expression, 'throw', viaOf(n.expression, entryOf(d).module));
      if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.InstanceOfKeyword && ts.isIdentifier(n.left)) {
        const d = checker.getSymbolAtLocation(n.left)?.valueDeclaration;
        if (d && ts.isVariableDeclaration(d) && d.parent && ts.isCatchClause(d.parent)) for (const x of resolve(checker.getSymbolAtLocation(ts.isPropertyAccessExpression(n.right) ? n.right.name : n.right))?.declarations ?? []) addUse(entryOf(x), n.right, 'catch');
      }
      // ---- implicitly invoked members ----
      if (ts.isTemplateSpan(n)) implicit(typeAt(n.expression), [...PRIMITIVE, '__@toPrimitive'], n.expression);
      if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken) for (const side of [n.left, n.right]) implicit(typeAt(side), [...PRIMITIVE, '__@toPrimitive'], side);
      if (ts.isAwaitExpression(n)) implicit(typeAt(n.expression), ['then'], n);
      if (ts.isForOfStatement(n)) implicit(typeAt(n.expression), ['__@iterator', '__@asyncIterator'], n.expression);
      if (ts.isSpreadElement(n)) implicit(typeAt(n.expression), ['__@iterator'], n.expression);
      if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.InstanceOfKeyword) implicit(typeAt(n.right), ['__@hasInstance'], n.right);
      // ---- comments: kinds outside K (R20), overloads (R10) ----
      if (isJSDocNode(n) && ts.isJSDoc(n)) for (const tag of n.tags ?? []) if (tag.tagName.text === 'overload') place('R10', tag, { what: 'an @overload signature, a claim the checker does not hold to the code', mayRefer: [] });
      if ((ts.isConditionalTypeNode(n) || ts.isMappedTypeNode(n) || ts.isIndexedAccessTypeNode(n) || ts.isTemplateLiteralTypeNode(n) || ts.isInferTypeNode(n))) {
        const ids = []; forEachNode(n, (x) => { if (ts.isIdentifier(x)) ids.push(x); });
        place('R20', n, { what: `a kind outside the kinds the standard allows (${ts.SyntaxKind[n.kind]})`, mayRefer: modulesOf(ids.flatMap((x) => resolve(checker.getSymbolAtLocation(x))?.declarations ?? [])) });
      }
      // ---- S8: shared mutable state ----
      if (isAssignTarget(n) && ts.isPropertyAccessExpression(n) && ts.isIdentifier(n.expression) && ['globalThis', 'global', 'window', 'self'].includes(n.expression.text)) place('S8', n, { what: `writes ${n.getText()}, shared by every module` });
      if (isAssignTarget(n) && (ts.isPropertyAccessExpression(n) || ts.isElementAccessExpression(n))) {
        const t = typeAt(n.expression);
        const owners = t ? modulesOf(kindDecls(t)) : [];
        if (owners.length && ts.isIdentifier(n.expression) && (checker.getSymbolAtLocation(n.expression)?.flags ?? 0) & ts.SymbolFlags.Alias) place('S8', n, { what: `writes a member of ${owners.join(', ')}'s exported object`, mayRefer: owners });
      }
      if (ts.isVariableStatement(n) && n.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) && !(n.declarationList.flags & ts.NodeFlags.Const) && mod.public.includes(fileName)) {
        place('S8', n, { what: `exports ${n.declarationList.declarations.map((d) => d.name.getText()).join(', ')} as a variable another module may see change`, mayRefer: [], item: n.declarationList.declarations[0]?.name.getText() });
      }
      // ---- R12: environment only through its owner ----
      if (ts.isPropertyAccessExpression(n) && n.name.text === 'env' && ts.isIdentifier(n.expression) && n.expression.text === 'process' && !isAssignTarget(n.parent)) {
        const p = n.parent;
        const name = p && ts.isPropertyAccessExpression(p) && p.expression === n ? p.name.text : p && ts.isElementAccessExpression(p) && ts.isStringLiteral(p.argumentExpression) ? p.argumentExpression.text : null;
        // The environment reaches out: only a boundary module owns a setting (R12, R14), so a setting read elsewhere may
        // be any earlier boundary module's.
        const owners = [...boundaryModules].filter((m) => m !== mod.id && indexOf(m) < mod.index);
        if (!isBoundaryModule) place('R12', n, { what: name ? `reads the setting ${name} from the environment` : 'reads the environment', mayRefer: owners.length ? owners : [ANY], waitsOn: owners.length === 1 ? `${owners[0]}: an accessor for ${name ?? 'the setting'}` : 'the owner of the setting: an accessor' });
      }
      // ---- R22: in tests, no real clock or timer, no fixed port ----
      if (isTest && (ts.isCallExpression(n) || ts.isNewExpression(n))) {
        const f = calleeFacility(n);
        if (f && (/^(DateConstructor\.now|performance\.now|NodeProcess\.hrtime)/.test(f) || (f === 'DateConstructor' && ts.isNewExpression(n) && !(n.arguments?.length)))) place('R22', n, { what: `reads the clock (${f}) in a test`, mayRefer: [] });
        if (f && TIMERS.has(f)) place('R22', n, { what: `a real timer (${f}) in a test; the runner's mock timers instead`, mayRefer: [] });
        if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === 'listen' && n.arguments[0] && ts.isNumericLiteral(n.arguments[0]) && n.arguments[0].text !== '0') place('R22', n, { what: `listens on the fixed port ${n.arguments[0].text}`, mayRefer: [] });
      }
      // ---- R21: a module's evaluation starts nothing ----
      if (!isTest && (ts.isCallExpression(n) || ts.isNewExpression(n)) && atTopLevel(n)) {
        const f = calleeFacility(n);
        if (f && (STARTS.test(f) || reachOf(f) === 'out')) place('R21', n, { what: `starts ${f} when the module is loaded`, mayRefer: [] });
      }
    }, { jsDoc: true });

    // ---- S4 (i), R3, R4: what this module's own interface files state ----
    if (mod.public.includes(fileName)) ownInterface(sf);
    // ---- what each value of another module's kind is used for ----
    forEachNode(sf, (n) => { if (isValueAt(n)) valueUse(n); if (ts.isObjectBindingPattern(n) || ts.isObjectLiteralExpression(n)) restUse(n); if (ts.isIdentifier(n) && n.text === 'arguments') argumentsUse(n); });
  }

  /**
   * Is this node a value whose use the walk below judges: a name read as a value, or an expression a value comes out of
   * (a member, an element, a call, a construction, an await, brackets, a choice, an assignment or logical expression)?
   */
  function isValueAt(n) {
    if (inType(n)) return false;
    if (ts.isIdentifier(n)) {
      const p = n.parent;
      if (!p) return false;
      if (ts.isShorthandPropertyAssignment(p) && p.name === n) return !isPatternTarget(p.parent);
      if (isDeclName(n) || isAssignTarget(n)) return false;
      if ((ts.isPropertyAccessExpression(p) || ts.isQualifiedName(p)) && p.name === n) return false;
      if ((ts.isPropertyAssignment(p) || ts.isMethodDeclaration(p) || ts.isPropertyDeclaration(p) || ts.isGetAccessor(p) || ts.isSetAccessor(p) || ts.isEnumMember(p)) && p.name === n) return false;
      if (ts.isBindingElement(p) && p.propertyName === n) return false;
      if (ts.isLabeledStatement(p) || ts.isBreakOrContinueStatement(p) || ts.isMetaProperty(p)) return false;
      if ((ts.isForOfStatement(p) || ts.isForInStatement(p)) && p.initializer === n) return false;
      for (let q = p; q; q = q.parent) { if (ts.isImportDeclaration(q) || ts.isImportEqualsDeclaration(q)) return false; if (ts.isStatement(q)) break; }
      return !isPatternTarget(p);
    }
    if (ts.isPropertyAccessExpression(n) || ts.isElementAccessExpression(n)) return !isAssignTarget(n) && !isPatternTarget(n.parent);
    return ts.isCallExpression(n) || ts.isNewExpression(n) || ts.isTaggedTemplateExpression(n) || ts.isAwaitExpression(n) || ts.isParenthesizedExpression(n)
      || ts.isNonNullExpression(n) || ts.isConditionalExpression(n) || ts.isBinaryExpression(n) || ts.isAsExpression?.(n) || ts.isSatisfiesExpression?.(n);
  }
  /** Is this node inside the left side of an assignment that takes a value apart ({ a, b } = v, [a, b] = v)? */
  function isPatternTarget(n) {
    for (let x = n; x; x = x.parent) {
      const p = x.parent;
      if (!p) return false;
      if (ts.isBinaryExpression(p) && p.left === x && (ts.isObjectLiteralExpression(x) || ts.isArrayLiteralExpression(x)) && p.operatorToken.kind === ts.SyntaxKind.EqualsToken) return true;
      if ((ts.isForOfStatement(p) || ts.isForInStatement(p)) && p.initializer === x && (ts.isObjectLiteralExpression(x) || ts.isArrayLiteralExpression(x))) return true;
      if (!(ts.isObjectLiteralExpression(p) || ts.isArrayLiteralExpression(p) || ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p) || ts.isSpreadAssignment(p) || ts.isSpreadElement(p) || (ts.isBinaryExpression(p) && p.left === x))) return false;
    }
    return false;
  }
  /** A name of the module's own that holds a value under a type holding every kind of `held`, and hands it nowhere else. */
  function ownName(id, held) {
    if (!ts.isIdentifier(id)) return false;
    const s = checker.getSymbolAtLocation(id);
    const d = s?.valueDeclaration;
    if (!d || d.getSourceFile() !== id.getSourceFile() || !(ts.isVariableDeclaration(d) || ts.isParameter(d) || ts.isBindingElement(d))) return false;
    let st = d; while (st && !ts.isVariableStatement(st) && !ts.isStatement(st)) st = st.parent;
    if (st && ts.isVariableStatement(st) && st.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) return false;
    const has = heldKinds(checker.getTypeOfSymbol(s));
    return [...held.keys()].every((k) => has.has(k));
  }
  function nullish(x) { while (ts.isParenthesizedExpression(x)) x = x.expression; return x.kind === ts.SyntaxKind.NullKeyword || (ts.isIdentifier(x) && x.text === 'undefined') || ts.isVoidExpression(x); }
  function inPlaceFn(x) { return ts.isArrowFunction(x) || ts.isFunctionExpression(x); }
  /** The function a return or a body hands its value back from, where it is an export of this module's interface code. */
  function exportedFn(fn) {
    if (!fn || !mod.public.includes(fn.getSourceFile().fileName) || mod.tests.includes(fn.getSourceFile().fileName)) return false;
    return (ts.isFunctionDeclaration(fn) || inPlaceFn(fn)) && isExported(fn);
  }
  function enclosingFn(n) { for (let p = n.parent; p; p = p.parent) if (ts.isFunctionLike(p)) return p; return null; }

  /**
   * What a place does with a value of another module's kind (B1): a read or write of one named member of the kind it
   * is (`member`); nothing that depends on its members, the value going on to where it is judged apart (`none`: a name of
   * the module's own, brackets, an await, a choice, a test of it, an element taken out of a list); or the value as a
   * whole: handed to a function, handed back, stored, spread, compared, iterated, written into text, thrown, and every
   * place the walk cannot prove is one of the others. The walk writes `member` and `whole` (`none` needs no entry: the
   * value's other places are its uses; a use that names the kind or takes its value is `none` by its type, NAMING); a
   * value handed back from an export of the module's interface code is `handed back`, which is whole.
   */
  function valueUse(n) {
    const t = typeAt(n);
    if (!t) return;
    const held = heldKinds(t);
    if (!held.size) return;
    const p = n.parent;
    if (!p) return;
    const whole = (type, value = 'whole') => { for (const h of held.values()) addUse(h.e, n, type, viaOf(n, h.e.module), { value }); };
    const passOn = (into) => {
      const holdsAll = (x) => { const ph = heldKinds(typeAt(x)); return [...held.keys()].every((k) => ph.has(k)); };
      return holdsAll(into) ? undefined : whole('read');
    };
    // brackets, an await, a choice, a fallback: the value goes on as the expression around it, judged there
    if ((ts.isParenthesizedExpression(p) && !ts.getJSDocTypeTag(p)) || ts.isNonNullExpression(p) || ts.isAwaitExpression(p) || ts.isSatisfiesExpression?.(p)) return passOn(p);
    if (ts.isConditionalExpression(p)) return p.condition === n ? undefined : passOn(p);
    if (ts.isBinaryExpression(p)) {
      const op = p.operatorToken.kind;
      if (op === ts.SyntaxKind.AmpersandAmpersandToken) return p.left === n ? undefined : passOn(p);
      if (op === ts.SyntaxKind.BarBarToken || op === ts.SyntaxKind.QuestionQuestionToken) return passOn(p);
      if (op === ts.SyntaxKind.CommaToken) return p.left === n ? undefined : passOn(p);
      if ([ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken].includes(op)) return nullish(p.left === n ? p.right : p.left) ? undefined : whole('read');
      if (p.right === n && [ts.SyntaxKind.EqualsToken, ts.SyntaxKind.QuestionQuestionEqualsToken, ts.SyntaxKind.BarBarEqualsToken, ts.SyntaxKind.AmpersandAmpersandEqualsToken].includes(op)) {
        if (ownName(p.left, held)) return undefined;
        // taken apart by plain names into names (takenApart reads each member); a rest, a computed or quoted name, or a
        // pattern inside the pattern is the whole value
        const plain = (x) => ts.isShorthandPropertyAssignment(x) || (ts.isPropertyAssignment(x) && ts.isIdentifier(x.name) && !ts.isObjectLiteralExpression(x.initializer) && !ts.isArrayLiteralExpression(x.initializer));
        if (ts.isObjectLiteralExpression(p.left) && p.left.properties.every(plain)) return [...held.values()].some((h) => !h.self) ? whole('read') : undefined;
        if (ts.isArrayLiteralExpression(p.left) && [...held.values()].every((h) => !h.self)) return undefined;
        return whole('store');
      }
      if (op === ts.SyntaxKind.InKeyword && p.right === n && ts.isStringLiteral(p.left)) {
        for (const h of held.values()) addUse(h.e, n, 'read', viaOf(n, h.e.module), h.self && !h.inner && memberOf(h, p.left.text) ? { value: 'member', member: p.left.text } : { value: 'whole' });
        return undefined;
      }
      return whole('read');
    }
    // a test of it
    if ((ts.isPrefixUnaryExpression(p) && p.operator === ts.SyntaxKind.ExclamationToken) || ts.isTypeOfExpression(p) || ts.isVoidExpression(p) || ts.isExpressionStatement(p)) return undefined;
    if ((ts.isIfStatement(p) || ts.isWhileStatement(p) || ts.isDoStatement(p)) && p.expression === n) return undefined;
    if (ts.isForStatement(p) && p.condition === n) return undefined;
    // a member of it
    if (ts.isPropertyAccessExpression(p) && p.expression === n) {
      const name = p.name.text;
      const type = isAssignTarget(p) ? 'write' : ts.isCallExpression(p.parent) && p.parent.expression === p ? 'call' : 'read';
      // inside the value: a member of an object of no listed kind, or a member of a list, a map or a promise that hands
      // its contents on, leaves them to where the result, or the parameter of a function written in place, is judged
      const prop = checker.getPropertyOfType(checker.getApparentType(t), name);
      const productMember = !!prop && (prop.declarations ?? []).length > 0 && (prop.declarations ?? []).every((d) => !isHostFile(d.getSourceFile()));
      const call = ts.isCallExpression(p.parent) && p.parent.expression === p ? p.parent : null;
      const fns = call ? call.arguments.filter((a) => { const at = typeAt(a); return !!at && isObj(at) && at.getCallSignatures().length > 0; }) : [];
      const handsOn = productMember || HOLDER_MEMBERS.has(name) || (CALLBACK_MEMBERS.has(name) && !!call && fns.length > 0 && fns.every(inPlaceFn));
      for (const h of held.values()) {
        const member = h.self && memberOf(h, name);
        if (member) addUse(h.e, n, type, viaOf(n, h.e.module), { value: 'member', member: name });
        if ((h.self && !member) || (h.inner && !handsOn)) addUse(h.e, n, 'read', viaOf(n, h.e.module), { value: 'whole' });
      }
      return undefined;
    }
    if (ts.isElementAccessExpression(p) && p.expression === n) {
      const key = ts.isStringLiteral(p.argumentExpression) || ts.isNoSubstitutionTemplateLiteral(p.argumentExpression) ? p.argumentExpression.text : null;
      for (const h of held.values()) {
        if (h.self && key !== null && memberOf(h, key) && !h.inner) addUse(h.e, n, isAssignTarget(p) ? 'write' : 'read', viaOf(n, h.e.module), { value: 'member', member: key });
        else if (h.self) addUse(h.e, n, 'read', viaOf(n, h.e.module), { value: 'whole' });
      }
      return undefined;
    }
    // held under a name of the module's own, or taken apart: each use of the name is judged where it stands
    if (ts.isVariableDeclaration(p) && p.initializer === n) {
      if (ts.isIdentifier(p.name)) return ownName(p.name, held) ? undefined : whole('store');
      if (ts.isObjectBindingPattern(p.name)) return undefined; // its members are read where taken apart; a rest is the whole (restUse)
      if (ts.isArrayBindingPattern(p.name) && [...held.values()].every((h) => !h.self)) return undefined;
      return whole('read');
    }
    if ((ts.isForOfStatement(p)) && p.expression === n) {
      if ([...held.values()].some((h) => h.self)) return whole('iterate');
      const init = p.initializer;
      if (ts.isVariableDeclarationList(init) && init.declarations.length === 1) {
        const nm = init.declarations[0].name;
        if (ts.isIdentifier(nm) || ts.isObjectBindingPattern(nm) || ts.isArrayBindingPattern(nm)) return undefined;
      }
      if (ts.isIdentifier(init) && ownName(init, held)) return undefined;
      return whole('iterate');
    }
    // handed back from a function: from an export of the module's interface code, to the later modules that call it
    if ((ts.isReturnStatement(p) && p.expression === n) || (ts.isArrowFunction(p) && p.body === n)) {
      return whole('pass on', exportedFn(ts.isArrowFunction(p) ? p : enclosingFn(p)) ? 'handed back' : 'whole');
    }
    if ((ts.isCallExpression(p) || ts.isNewExpression(p)) && (p.arguments ?? []).includes(n)) return whole('pass on');
    if (ts.isTaggedTemplateExpression(p) || ts.isTemplateSpan(p) || ts.isYieldExpression(p) || ts.isExportAssignment(p) || ts.isExportSpecifier(p)) return whole('pass on');
    if (ts.isThrowStatement(p)) return whole('throw');
    if (ts.isSpreadElement(p) || ts.isForInStatement(p)) return whole('iterate');
    if (ts.isSpreadAssignment(p) || ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p) || ts.isArrayLiteralExpression(p) || ts.isPropertyDeclaration(p) || ts.isParameter(p) || ts.isBindingElement(p)) return whole('store');
    return whole('read');
  }
  /** A rest taken apart from a value ({ a, ...rest } = v): every other member of it, those it may come to have too. */
  function restUse(n) {
    // a rest, or a member named by a computed or quoted name (the members read are those taken by plain names)
    const rest = ts.isObjectBindingPattern(n) ? n.elements.find((e) => e.dotDotDotToken || !ts.isIdentifier(e.propertyName ?? e.name)) : isPatternTarget(n) ? n.properties.find((x) => ts.isSpreadAssignment(x)) : null;
    if (!rest) return;
    let source;
    if (ts.isObjectBindingPattern(n)) source = typeAt(n);
    else { let x = n; while (x.parent && !(ts.isBinaryExpression(x.parent) && x.parent.left === x)) x = x.parent; source = x.parent ? typeAt(x.parent.right) : undefined; }
    for (const h of heldKinds(source).values()) addUse(h.e, rest, 'read', 'direct', { value: 'whole' });
  }
  /** `arguments` in a function: every value handed to it, as a whole. */
  function argumentsUse(n) {
    if (!inType(n) && !isDeclName(n) && !(n.parent && ts.isPropertyAccessExpression(n.parent) && n.parent.name === n)) {
      let fn = enclosingFn(n);
      while (fn && ts.isArrowFunction(fn)) fn = enclosingFn(fn);
      for (const prm of fn?.parameters ?? []) for (const h of heldKinds(typeAt(prm)).values()) addUse(h.e, n, 'read', 'direct', { value: 'whole' });
    }
  }

  /** The type of the parameter that takes argument i of a call (the element of a rest parameter). */
  function paramTypeAt(sig, i) {
    const ps = sig?.getParameters() ?? [];
    if (!ps.length) return undefined;
    const last = ps[ps.length - 1];
    const rest = last.valueDeclaration && ts.isParameter(last.valueDeclaration) && last.valueDeclaration.dotDotDotToken;
    if (i < ps.length - (rest ? 1 : 0)) return checker.getTypeOfSymbol(ps[i]);
    if (!rest) return undefined;
    const t = checker.getTypeOfSymbol(last);
    return checker.isArrayType(t) ? checker.getTypeArguments(t)[0] : undefined;
  }
  function elementOf(t) { return t && (checker.isArrayType(t) || checker.isTupleType(t)) ? checker.getTypeArguments(t)[0] : t ? checker.getIndexTypeOfType?.(t, ts.IndexKind.Number) : undefined; }
  function statedType(decl) { return ts.getJSDocType(decl) || decl.type || (ts.isVariableDeclaration(decl) && decl.parent?.parent && ts.getJSDocType(decl.parent.parent)); }
  function signatureOf(call) { try { return checker.getResolvedSignature(call); } catch { return undefined; } }
  /**
   * Every site where a value passes from one type to another (process/research/uses-metadata-25nov/conversion-sites.md):
   * arguments (spread, tagged templates, decorators and a stated this included), returns and arrow bodies, yield,
   * initializers, parameter and destructuring defaults and class fields with a stated type, assignments and
   * destructuring assignments, members and elements of literals written in place, spread into them, for-of variables
   * with a stated type, and satisfies; casts and class members are cast() and overrides().
   */
  function conversions(n) {
    if (ts.isCallExpression(n) || ts.isNewExpression(n)) {
      const sig = signatureOf(n);
      (n.arguments ?? []).forEach((a, i) => {
        if (ts.isSpreadElement(a)) { const t = paramTypeAt(sig, i); if (t) relate(elementOf(typeAt(a.expression)), t, null, a, 'a spread argument', { source: 'pass on' }); }
        else conversionAt(a, 'an argument', 'pass on');
      });
      // a receiver handed to a function that states its this
      const thisParam = sig?.thisParameter;
      if (thisParam && ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression)) relate(typeAt(n.expression.expression), checker.getTypeOfSymbol(thisParam), n.expression.expression, n, 'a receiver', { source: 'pass on' });
    }
    if (ts.isTaggedTemplateExpression(n) && ts.isTemplateExpression(n.template)) {
      const sig = signatureOf(n);
      n.template.templateSpans.forEach((sp, i) => { const t = paramTypeAt(sig, i + 1); if (t) relate(typeAt(sp.expression), t, sp.expression, sp.expression, 'a tagged template\'s value', { source: 'pass on' }); });
    }
    if (ts.isDecorator(n)) {
      const t = paramTypeAt(signatureOf(n), 0);
      const target = n.parent && (n.parent.name ?? n.parent);
      // the value decorated: a class itself (its constructor and static side), or a member
      const sym = target && checker.getSymbolAtLocation(target);
      if (t && target) relate(sym ? checker.getTypeOfSymbol(sym) : typeAt(target), t, null, n, 'a decorated declaration', { source: 'pass on' });
    }
    if (ts.isReturnStatement(n) && n.expression) conversionAt(n.expression, 'a value handed back', 'pass on');
    if (ts.isArrowFunction(n) && !ts.isBlock(n.body)) conversionAt(n.body, 'a value handed back', 'pass on');
    if (ts.isYieldExpression(n) && n.expression) conversionAt(n.expression, 'a value yielded', 'pass on');
    if (ts.isExportAssignment(n)) conversionAt(n.expression, 'the default export', 'pass on');
    // initializers with a stated type: variables (for-of ones from what is iterated), parameters' defaults, class fields
    if (ts.isVariableDeclaration(n) && statedType(n)) {
      if (n.initializer) relate(typeAt(n.initializer), typeAt(n.name), n.initializer, n, 'a value given a stated type');
      else if (n.parent?.parent && ts.isForOfStatement(n.parent.parent)) relate(elementOf(typeAt(n.parent.parent.expression)), typeAt(n.name), null, n, 'a for-of variable with a stated type', { source: 'store' });
    }
    if (ts.isParameter(n) && n.initializer && statedType(n)) relate(typeAt(n.initializer), checker.getTypeOfSymbol(checker.getSymbolAtLocation(n.name) ?? { flags: 0 }) ?? typeAt(n.name), n.initializer, n, 'a parameter\'s default');
    if (ts.isPropertyDeclaration(n) && n.initializer) { const sy = n.symbol ?? checker.getSymbolAtLocation(n.name); if (sy) relate(typeAt(n.initializer), checker.getTypeOfSymbol(sy), n.initializer, n, 'a class field', { source: 'store' }); }
    if (ts.isBindingElement(n) && n.initializer) relate(typeAt(n.initializer), typeAt(n.name), n.initializer, n, 'a default of a value taken apart', { source: 'store' });
    // assignments: =, the logical assignments, and assignments that take a value apart
    if (ts.isBinaryExpression(n) && [ts.SyntaxKind.EqualsToken, ts.SyntaxKind.QuestionQuestionEqualsToken, ts.SyntaxKind.BarBarEqualsToken, ts.SyntaxKind.AmpersandAmpersandEqualsToken].includes(n.operatorToken.kind)) {
      if (ts.isObjectLiteralExpression(n.left) || ts.isArrayLiteralExpression(n.left)) takenApart(n.left, typeAt(n.right), n);
      else {
        // a member's declared kind; a member an index signature gives (`fields.other`) has no symbol of its own (the
        // checker answers the signature, whose kind it gives as any): its kind is the signature's, read at the target
        const s0 = ts.isPropertyAccessExpression(n.left) ? checker.getSymbolAtLocation(n.left.name) : checker.getSymbolAtLocation(n.left);
        const s = s0 && !(s0.flags & ts.SymbolFlags.Signature) ? s0 : undefined;
        relate(typeAt(n.right), s ? checker.getTypeOfSymbol(s) : typeAt(n.left), n.right, n, 'an assignment', { source: 'store' });
      }
    }
    // members and elements of a literal written in place, and what is spread into it
    if (ts.isObjectLiteralExpression(n.parent ?? n) && n.parent !== n) {
      const ct = (() => { try { return checker.getContextualType(n.parent); } catch { return undefined; } })();
      if (ct && !(ts.isBinaryExpression(n.parent.parent) && n.parent.parent.left === n.parent)) {
        if (ts.isPropertyAssignment(n)) conversionAt(n.initializer, `field ${n.name.getText()}`, 'store');
        // a shorthand member and a method member take the kind expected of them from the checker, as `name: value` does
        // (conversionAt): the literal's own expected kind may be a union (every optional parameter is one, with
        // undefined), of which the checker gives no member by name
        if (ts.isShorthandPropertyAssignment(n)) { const T = memberTarget(n, n.name); const vs = checker.getShorthandAssignmentValueSymbol(n); if (T && vs) relate(checker.getTypeOfSymbol(vs), T, n.name, n, `field ${n.name.text}`, { source: 'store' }); }
        if (ts.isMethodDeclaration(n) && n.name) { const T = memberTarget(n, null); if (T) relate(typeAt(n), T, n, n, `method ${n.name.getText()}`); }
        // a getter or setter member defines a property, judged as `name: value` is: a getter's of its return kind, a setter's
        // of its parameter's kind (R6), each at its own place
        if ((ts.isGetAccessor(n) || ts.isSetAccessor(n)) && n.name) {
          const T = memberTarget(n, null);
          const S = (() => { try { return ts.isGetAccessor(n) ? checker.getReturnTypeOfSignature(checker.getSignatureFromDeclaration(n)) : n.parameters[0] && typeAt(n.parameters[0]); } catch { return undefined; } })();
          if (T && S) relate(S, T, n, n, `field ${n.name.getText()}`, { source: 'store' });
        }
        if (ts.isSpreadAssignment(n)) relate(typeAt(n.expression), ct, n.expression, n, 'a value spread into an object', { source: 'store' });
      }
    }
    if (ts.isArrayLiteralExpression(n.parent ?? n) && n.parent !== n && !(ts.isBinaryExpression(n.parent.parent) && n.parent.parent.left === n.parent)) {
      if (ts.isSpreadElement(n)) { let ct; try { ct = checker.getContextualType(n.parent); } catch { ct = undefined; } const et = elementOf(ct); if (et) relate(elementOf(typeAt(n.expression)), et, null, n, 'a list spread into a list', { source: 'store' }); }
      else if (!ts.isOmittedExpression(n)) conversionAt(n, 'an element of a list', 'store');
    }
    // satisfies: checked, the value keeps its own type
    if (ts.isParenthesizedExpression(n)) {
      const tag = ts.getJSDocSatisfiesTag?.(n);
      if (tag?.typeExpression) relate(typeAt(n.expression), checker.getTypeFromTypeNode(tag.typeExpression.type), n.expression, n, 'satisfies', { check: false });
    }
  }
  /**
   * The kind expected of a member of an object literal written in place: the checker's contextual type, of the member's
   * value where it has one to ask by (a shorthand's name), else of the member itself (a method).
   */
  function memberTarget(member, valueNode) {
    try { return valueNode ? checker.getContextualType(valueNode) : checker.getContextualTypeForObjectLiteralElement?.(member); } catch { return undefined; }
  }
  /** An assignment that takes a value apart ({ a, b: x } = v, [a, b] = v): each target receives a member of the value. */
  function takenApart(pattern, S, node) {
    if (!S) return;
    if (ts.isObjectLiteralExpression(pattern)) for (const p of pattern.properties) {
      const name = ts.isShorthandPropertyAssignment(p) || ts.isPropertyAssignment(p) ? p.name.getText() : null;
      if (!name) continue;
      const m = checker.getPropertyOfType(S, name);
      if (!m) continue;
      const target = ts.isShorthandPropertyAssignment(p) ? p.name : p.initializer;
      const ts_ = ts.isShorthandPropertyAssignment(p) ? checker.getShorthandAssignmentValueSymbol(p) : checker.getSymbolAtLocation(target);
      const T = ts_ ? checker.getTypeOfSymbol(ts_) : typeAt(target);
      for (const d of m.declarations ?? []) { const e = entryOf(d); addUse(e, p, 'read', 'direct', e?.kind === 'type' ? memberMark(S, name, e) : undefined); }
      relate(checker.getTypeOfSymbol(m), T, null, p, `member ${name} taken apart`, { source: 'store' });
    }
    else pattern.elements.forEach((el) => {
      if (ts.isOmittedExpression(el) || ts.isSpreadElement(el)) return;
      const s = checker.getSymbolAtLocation(el);
      relate(elementOf(S), s ? checker.getTypeOfSymbol(s) : typeAt(el), null, el, 'an element taken apart', { source: 'store' });
    });
  }
  function isDeclNameOrImport(n) {
    if (isDeclName(n)) return true;
    for (let p = n.parent; p; p = p.parent) { if (ts.isImportDeclaration(p) || ts.isExportDeclaration(p)) return true; if (ts.isStatement(p)) return false; }
    return false;
  }
  function atTopLevel(n) {
    for (let p = n.parent; p; p = p.parent) { if (ts.isFunctionLike(p) || ts.isClassLike(p)) return false; if (ts.isSourceFile(p)) return true; }
    return true;
  }
  function modulesOfSpec(spec, from) {
    const target = resolver.resolve(spec, from);
    const o = target ? ownersOfPath(target) : null;
    return o && o.size ? [...o] : [ANY];
  }
  function nodeAtPos(sf, pos) {
    let found = null;
    for (let n = sf; n;) {
      let next = null;
      ts.forEachChild(n, (c) => { if (c.getFullStart() <= pos && pos < c.end) { next = c; return true; } });
      if (next) found = next;
      n = next;
    }
    return found ?? sf.statements[0] ?? null;
  }

  function call(n, isTest) {
    const f = calleeFacility(n);
    const file = n.getSourceFile().fileName;
    const args = n.arguments ?? [];
    // S2: loading only of a written-out name
    if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const a0 = args[0];
      if (!a0 || !(ts.isStringLiteral(a0) || ts.isNoSubstitutionTemplateLiteral(a0))) place('S2', n, { what: 'an import of a name the tool cannot read' });
      else loadOf(a0.text, n, 'import');
      return;
    }
    const s = resolve(checker.getSymbolAtLocation(ts.isPropertyAccessExpression(n.expression) ? n.expression.name : n.expression));
    const requireLike = (ts.isIdentifier(n.expression) && n.expression.text === 'require') || (s?.valueDeclaration && ts.isVariableDeclaration(s.valueDeclaration) && s.valueDeclaration.initializer && ts.isCallExpression(s.valueDeclaration.initializer) && calleeFacility(s.valueDeclaration.initializer) === '"node:module".createRequire');
    if (ts.isCallExpression(n) && requireLike) {
      const a0 = args[0];
      if (!a0 || !(ts.isStringLiteral(a0) || ts.isNoSubstitutionTemplateLiteral(a0))) place('S2', n, { what: 'a require of a name the tool cannot read' });
      else loadOf(a0.text, n, 'import');
      return;
    }
    if (f === '"node:module".createRequire') {
      const v = evaluate(args[0], file);
      if (!v || !v.every((x) => x === fileUrl(file) || x === file)) place('S2', n, { what: 'createRequire from somewhere other than this file' });
    }
    if (f === 'ImportMeta.resolve' && !(args[0] && ts.isStringLiteral(args[0]))) place('S2', n, { what: 'import.meta.resolve of a name the tool cannot read' });
    // S9: code from text
    if (f && TIMERS.has(f) && args[0] && (ts.isStringLiteral(args[0]) || ts.isTemplateExpression(args[0]))) place('S9', n, { what: `${f} of a text` });
    // S5, S6: files, programs and workers by a path the tool works out
    const fsm = f && FS.exec(f);
    if (fsm && !BY_DESCRIPTOR.has(fsm[2])) {
      pathArgument('S5', args[0], n, `${fsm[2]} of a path`);
      if (TWO_PATHS.has(fsm[2])) pathArgument('S5', args[1], n, `${fsm[2]} to a path`);
    }
    const prog = f && PROGRAMS.exec(f);
    if (prog) {
      const v = evaluate(args[0], file);
      if (/^exec(Sync)?$/.test(prog[1])) {
        if (!v) place('S6', n, { what: `${prog[1]} of a command the tool cannot work out` });
        else for (const cmd of v) checkTokens(cmd.split(/\s+/), n, prog[1]);
      } else {
        if (v && !v.every((x) => x === '<node>' || !/[/]/.test(x))) pathArgument('S6', args[0], n, `${prog[1]} of a program`);
        else if (!v) place('S6', n, { what: `${prog[1]} of a program the tool cannot work out` });
        if (prog[1] === 'fork') pathArgument('S6', args[0], n, 'fork of a script');
        const list = args[1];
        if (list && ts.isArrayLiteralExpression(list)) {
          for (const el of list.elements) {
            if (ts.isSpreadElement(el)) { place('S6', el, { what: `${prog[1]}: arguments the tool cannot work out` }); continue; }
            const ev = evaluate(el, file);
            if (!ev) place('S6', el, { what: `${prog[1]}: an argument the tool cannot work out` });
            else checkTokens(ev, el, prog[1]);
          }
        } else if (list && !(ts.isObjectLiteralExpression(list))) place('S6', list, { what: `${prog[1]}: arguments the tool cannot work out` });
        const opt = args.find((a) => ts.isObjectLiteralExpression(a));
        const cwd = opt?.properties.find((p) => ts.isPropertyAssignment(p) && p.name.getText() === 'cwd');
        if (cwd) pathArgument('S6', cwd.initializer, n, `${prog[1]} in a folder`);
      }
    }
    if (f === '"node:worker_threads".Worker') pathArgument('S6', args[0], n, 'a worker of a script');
    // S8: named process-wide channels, unless the name is the owner's
    if (f && CHANNELS.has(f)) {
      const a0 = args[0];
      const named = a0 && ts.isIdentifier(a0) && (resolve(checker.getSymbolAtLocation(a0))?.declarations ?? []).some((d) => entryOf(d));
      const builtinEvent = f.startsWith('NodeProcess.') && a0 && ts.isStringLiteral(a0) && ['exit', 'beforeExit', 'uncaughtException', 'unhandledRejection', 'warning', 'SIGINT', 'SIGTERM', 'message'].includes(a0.text);
      if (!named && !builtinEvent) place('S8', n, { what: `a process-wide channel by a name of its own (${f})` });
    }
    // R8: no reflective writes onto another module's value; R11: a reflective read reads every member; R17 width
    if (f && (REFLECT_WRITES.has(f) || REFLECT_READS.has(f) || WIDENS.has(f))) {
      const target = args[0];
      if (REFLECT_WRITES.has(f) && target) {
        const owners = modulesOf(kindDecls(typeAt(target)));
        if (owners.length && !isFresh(target)) place('R8', n, { what: `${f} writes onto a value of ${owners.join(', ')}'s kind`, mayRefer: owners, waitsOn: `this module, or ${owners.join(', ')}: a setter` });
      }
      for (const a of f === 'ObjectConstructor.assign' ? args.slice(1) : args.slice(0, 1)) {
        const t = typeAt(a);
        for (const o of objectParts(t)) for (const u of checker.getPropertiesOfType(o)) for (const d of u.declarations ?? []) addUse(entryOf(d), a, 'read', viaOf(a, entryOf(d)?.module));
        if (WIDENS.has(f) && t && isObj(t) && productKind(t) && !checker.getIndexInfosOfType(t).length && !isFresh(a)) place('R17', a, { what: `${f} reads every member of ${typeText(checker, t)}, those its kind hides as well`, mayRefer: kindOwners(t, ...originOf(a)) });
      }
      if (f === 'JSON.stringify' && args[0]) implicit(typeAt(args[0]), ['toJSON'], args[0]);
    }
    // R18: a receiver handed to call, apply or bind is a conversion to the method's class
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && ['call', 'apply', 'bind'].includes(n.expression.name.text) && f && /^(Function|CallableFunction|NewableFunction)\./.test(f)) receiver(n.expression.expression, args[0], n);
    if (f === 'Reflect.apply' && args.length >= 2) receiver(args[0], args[1], n);
    // calls by name through a door (S7): the module that answers each name
    if (ts.isCallExpression(n)) {
      const c = carrierOf(checker, n);
      if (c?.names === null) place('S7', n, { what: `a call by a name the tool cannot read through ${c.member}`, waitsOn: 'this module: a written-out name through the declared table' });
      else if (c) for (const name of c.names) {
        const key = `${c.kind}:${name}`;
        if (mod.public.some((f2) => program.getSourceFile(f2)) && listingOf(mod.id).entries[key]) continue; // its own table
        const owner = [...tree.modules].filter((m) => m.id !== mod.id && m.public.some((f2) => program.getSourceFile(f2))).find((m) => listingOf(m.id).entries[key]);
        if (owner) addUse({ module: owner.id, item: key, kind: itemKind(listingOf(owner.id).entries[key].kind), listed: true }, n, c.kind === 'op' ? 'operation by name' : 'table');
        else place('S7', n, { what: `a call by the name ${name}, which no module's table answers`, waitsOn: 'ARCH: the module that answers it' });
      }
    }
    // S12: modules replaced in tests only by a written-out name; methods only on a module's own binding
    if (isTest && ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && ts.isPropertyAccessExpression(n.expression.expression) && n.expression.expression.name.text === 'mock' || (isTest && f && /^NodeMock\.(module|method)$/.test(f))) {
      const which = ts.isPropertyAccessExpression(n.expression) ? n.expression.name.text : '';
      if (which === 'module') {
        const a0 = args[0];
        if (!a0 || !ts.isStringLiteral(a0)) place('S12', n, { what: 'mock.module of a name the tool cannot read' });
        else loadOf(a0.text, n, 'mock');
      }
      if (which === 'method') {
        const a0 = args[0], a1 = args[1];
        const bound = a0 && ts.isIdentifier(a0) && (checker.getSymbolAtLocation(a0)?.flags ?? 0) & ts.SymbolFlags.Alias;
        if (!bound || !a1 || !ts.isStringLiteral(a1)) place('S12', n, { what: 'mock.method other than on an import, by a written-out name' });
        // the provider's member it replaces: a use of type mock (design part 2, section 7, point 3 of who is told)
        else { const t = typeAt(a0); const prop = t && checker.getPropertyOfType(t, a1.text); for (const d of prop?.declarations ?? []) { const en = entryOf(d); if (en) addUse(en, n, 'mock'); } }
      }
    }
  }
  function checkTokens(tokens, node, what) {
    for (const tok of tokens) {
      if (tok === '<node>' || !/[/]|\.(m?js|cjs|json)$/.test(tok) || /^-/.test(tok) && !tok.includes('=')) continue;
      const value = tok.includes('=') ? tok.slice(tok.indexOf('=') + 1) : tok;
      const c = classifyPath([value]);
      if (c.cwd) place('S6', node, { what: `${what}: ${value} relative to the working directory`, mayRefer: c.others.length ? c.others : [ANY], waitsOn: 'this module: a path anchored to its own folder' });
      else if (c.others.length) place('S6', node, { what: `${what}: a path into ${c.others.join(', ')}'s folder`, mayRefer: c.others, waitsOn: `${c.others.join(', ')}: an exported starter for its program` });
    }
  }
  /** A module named by a written-out specifier (import(), require(), mock.module): its module object is used. */
  function loadOf(spec, node, type) {
    const target = resolver.resolve(spec, node.getSourceFile().fileName);
    if (!target) return;
    const m = tree.moduleOfFile(target);
    if (!m || m === mod.id) return;
    const sf = program.getSourceFile(target);
    const listed = !!sf && tree.byId.get(m).public.includes(target);
    addUse({ module: m, item: listed ? '*' : rel(target), kind: listed ? 'module' : 'file', listed }, node, type);
  }
  function receiver(fnExpr, recv, node) {
    const s = resolve(checker.getSymbolAtLocation(ts.isPropertyAccessExpression(fnExpr) ? fnExpr.name : fnExpr));
    const d = s?.valueDeclaration;
    if (!d || isHostFile(d.getSourceFile())) return;
    const cls = d.parent && ts.isClassLike(d.parent) ? d.parent : null;
    if (cls) {
      const inst = checker.getTypeAtLocation(cls);
      if (recv && !assignable(typeAt(recv), inst)) place('R18', node, { what: `hands a receiver of kind ${typeText(checker, typeAt(recv))} to a method of ${cls.name?.text ?? 'a class'}`, mayRefer: [ANY] });
      return;
    }
    let usesThis = false;
    const body = d.body ?? (ts.isVariableDeclaration(d) ? d.initializer : null);
    if (body) forEachNode(body, (x) => { if (x.kind === ts.SyntaxKind.ThisKeyword) usesThis = true; if (x !== body && (ts.isFunctionDeclaration(x) || ts.isFunctionExpression(x))) return false; });
    if (usesThis && !tagsOf(d, 'this').length) place('R18', node, { what: 'hands a receiver to a function that reads this and states no kind for it', mayRefer: [ANY] });
  }
  function cast(n) {
    const S = typeAt(n.expression), T = typeAt(n);
    if (!S || !T) return;
    relate(S, T, n.expression, n, 'a cast');
    if (hasUnknown(S) || (S.flags & ts.TypeFlags.Any)) {
      if (!ownChannel(n.expression)) place('R2', n, { what: `gives a value of kind ${typeText(checker, S)} the kind ${typeText(checker, T)}: decoding a value not from this module's own channel`, waitsOn: 'the owner of the data: its reader', mayRefer: kindOwners(T), unknownHost: !!(S.flags & ts.TypeFlags.Any) && fromHostGap(n.expression) });
      return;
    }
    // R16 excepts a module decoding its own channel (build text 2c): typed rows it reads back from its own storage, cast to
    // its row kind, are no place (civicsmith's steps, 7 Dec 2026: 54 such casts were listed).
    if (!assignable(S, T) && !ownChannel(n.expression, 0, true)) place('R16', n, { what: `a cast from ${typeText(checker, S)} down to ${typeText(checker, T)}`, mayRefer: kindOwners(S, T, ...originOf(n.expression)) });
  }
  /**
   * A class's members against the class it extends, its own side and its static side (R5 for overrides), and the class
   * against each kind its comment says it implements (@implements), member by member.
   */
  function overrides(cls) {
    const isStatic = (m) => !!(ts.getCombinedModifierFlags(m) & ts.ModifierFlags.Static);
    for (const h of cls.heritageClauses ?? []) if (h.token === ts.SyntaxKind.ExtendsKeyword) for (const t of h.types) {
      const base = typeAt(t);
      const baseStatic = typeAt(t.expression);
      if (!base) continue;
      for (const m of cls.members) {
        if (!m.name || !(ts.isMethodDeclaration(m) || ts.isPropertyDeclaration(m) || ts.isGetAccessor(m) || ts.isSetAccessor(m))) continue;
        const bp = checker.getPropertyOfType(isStatic(m) ? baseStatic : base, m.name.getText());
        if (!bp) continue;
        for (const d of bp.declarations ?? []) addUse(entryOf(d), m.name, 'extends');
        const own = checker.getSymbolAtLocation(m.name);
        if (own) structure(checker.getTypeOfSymbol(own), checker.getTypeOfSymbol(bp), null, m, `the override ${m.name.getText()}`, 0);
      }
    }
    for (const tag of ts.getJSDocImplementsTags?.(cls) ?? []) {
      const T = tag.class ? typeAt(tag.class) : undefined;
      if (T) relate(checker.getTypeAtLocation(cls.name ?? cls), T, null, cls.name ?? cls, 'a class and a kind it implements');
    }
  }
  function ownInterface(sf) {
    const fileSym = checker.getSymbolAtLocation(sf);
    for (const exp of fileSym ? checker.getExportsOfModule(fileSym) : []) {
      const sym = resolve(exp);
      const d = sym?.declarations?.[0];
      if (!d || d.getSourceFile() !== sf) continue;
      const name = exp.name;
      const fn = ts.isFunctionDeclaration(d) ? d : ts.isVariableDeclaration(d) && d.initializer && (ts.isArrowFunction(d.initializer) || ts.isFunctionExpression(d.initializer)) ? d.initializer : null;
      const t = checker.getTypeOfSymbol(sym);
      // S4 (i): every export states the kinds of its parameters and of its result
      if (fn) {
        const host = ts.isVariableDeclaration(d) ? d : null;
        const whole = host && (ts.getJSDocType(host) || (host.parent?.parent && ts.getJSDocType(host.parent.parent)));
        const missing = whole ? [] : [...fn.parameters.filter((p) => !ts.getJSDocType(p) && !p.type && !p.initializer).map((p) => `parameter ${p.name.getText()}`), ...(ts.getJSDocReturnType(fn) || fn.type || ts.getJSDocType(fn) ? [] : ['its result'])];
        if (missing.length) place('S4', d, { what: `the export ${name} states no kind for ${missing.join(', ')}`, mayRefer: modulesOf(kindDecls(t)), waitsOn: 'this module: stated kinds', item: name });
      }
      // R4: nothing untyped handed out
      for (const sig of t.getCallSignatures()) {
        const r = checker.getReturnTypeOfSignature(sig);
        if (hasAny(r) || hasUnknown(r)) place('R4', d, { what: `the export ${name} hands out a value of kind ${typeText(checker, r)}`, mayRefer: [], waitsOn: 'this module: a stated kind for what it hands out', item: name });
        for (const p of sig.getParameters()) for (const cs of checker.getTypeOfSymbol(p).getCallSignatures()) for (const cp of cs.getParameters()) {
          const ct = checker.getTypeOfSymbol(cp);
          if (hasAny(ct) || hasUnknown(ct)) place('R4', d, { what: `the export ${name} hands a callback a value of kind ${typeText(checker, ct)}`, mayRefer: [], waitsOn: 'this module: a stated kind for what it hands out', item: name });
        }
      }
      if (!t.getCallSignatures().length && (sym.flags & ts.SymbolFlags.Variable) && (t.flags & ts.TypeFlags.Any || t.flags & ts.TypeFlags.Unknown)) place('R4', d, { what: `the export ${name} is of kind ${typeText(checker, t)}`, mayRefer: [], item: name });
      // R23: a data table's kind does not change with its entries (tables.mjs), unless marked a closed set; it names no other module
      const table = tagsOf(d, 'closed').length ? null : [...(fn ? t.getCallSignatures().map((s) => checker.getReturnTypeOfSignature(s)) : (sym.flags & ts.SymbolFlags.Variable) && !t.getCallSignatures().length ? [t] : [])].map((r) => closedTable(checker, r, hostDeclared)).find(Boolean);
      if (table) place('R23', d, { what: `the export ${name} ${fn ? 'hands out' : 'is'} a table whose kind lists its ${table.entries} entries (${table.form}); one more changes the kind`, mayRefer: [], waitsOn: 'this module: an open kind for its table', item: name });
    }
  }
  // R3: a guard written in any of the module's files narrows only to the module's own kind, from a value of no product kind
  for (const sf of files) forEachNode(sf, (n) => {
    if (!ts.isFunctionLike(n) || !n.parameters) return;
    let sig; try { sig = checker.getSignatureFromDeclaration(n); } catch { sig = undefined; }
    const pred = sig && checker.getTypePredicateOfSignature(sig);
    if (!pred?.type || !writtenGuard(n)) return;
    const param = sig.getParameters()[pred.parameterIndex ?? 0];
    const from = param ? checker.getTypeOfSymbol(param) : undefined;
    if (!isOwnKind(pred.type) || (from && productKind(from) && !hasUnknown(from))) place('R3', n, { what: `a guard to ${typeText(checker, pred.type)} from ${from ? typeText(checker, from) : 'a value'}`, mayRefer: modulesOf([...kindDecls(pred.type), ...(from ? kindDecls(from) : [])]), waitsOn: 'this module, or the provider: its class or guard' });
  });

  // ---- copies (S13): marked copies are references; a literal exactly equal to an earlier module's export is listed ----
  readCopies({ tree, mod, files, checker, wheres, addUse, addUseAt, place, copies, indexOf, read: opts.read ?? null });
  // S10: configuration in the module's folders names code only of its own
  for (const f of otherFiles(tree, mod)) {
    if (!/(^|\/)(package\.json|wrangler\.jsonc?)$/.test(f)) continue;
    let cfgText = text(path.join(tree.root, f));
    try {
      const data = JSON.parse(cfgText.replace(/^\s*\/\/.*$/gm, ''));
      walkJson(data, '', (v, ptr) => {
        if (typeof v !== 'string' || !/^\.{1,2}\//.test(v)) return;
        const o = ownersOfPath(path.resolve(path.join(tree.root, path.dirname(f)), v));
        const others = [...(o ?? [])].filter((m) => m !== mod.id);
        if (others.length) outside.set(`S10|${f}|${ptr}`, { rule: 'S10', file: f, side: sideOf(mod.entry, f) ?? 'code', line: lineIn(cfgText, JSON.stringify(v)), what: `${f}${ptr} names ${v}, in ${others.join(', ')}'s folder`, mayRefer: others, waitsOn: 'ARCH: the configuration to its owner', tests: [] });
      });
    } catch { /* not JSON */ }
  }

  // ---- the result ----
  const cmp = (x, y) => (x < y ? -1 : x > y ? 1 : 0);
  const order = (a, b) => indexOf(a.provider) - indexOf(b.provider) || cmp(a.item, b.item) || cmp(a.type, b.type) || cmp(a.value ?? '', b.value ?? '') || cmp(a.member ?? '', b.member ?? '');
  const byPlace = (a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0) || a.line - b.line || String(a.test ?? a.in ?? '').localeCompare(String(b.test ?? b.in ?? ''));
  const usesOut = [...uses.values()].map((u) => ({ ...u, where: [...u.where.values()].sort(byPlace) })).sort(order);
  const providers = [...new Set(usesOut.map((u) => u.provider))].sort((a, b) => indexOf(a) - indexOf(b));
  return {
    module: mod.id,
    providers,
    uses: usesOut,
    outside: [...outside.values()].sort((a, b) => byPlace(a, b) || a.rule.localeCompare(b.rule) || a.what.localeCompare(b.what)),
    orderFaults: [...orderFaults.values()].sort((a, b) => order(a, b) || byPlace(a, b)),
    // the uses file keeps the hand-written copies in JSON files (build text 2c); the marked copies are uses, and the
    // candidates (written-out values equal to an earlier module's) are for the conversion to judge
    copies: [...copies].filter(([k]) => k.startsWith('hand|')).map(([, v]) => v),
    marked: [...copies].filter(([k, v]) => !k.startsWith('hand|') && v.marked).map(([, v]) => v).sort((a, b) => byPlace(a, b) || String(a.provider).localeCompare(String(b.provider))),
    candidates: [...copies].filter(([k, v]) => !k.startsWith('hand|') && !v.marked).map(([, v]) => v).sort((a, b) => byPlace(a, b) || String(a.provider).localeCompare(String(b.provider))),
    facilities: [...inventory.keys()].sort(),
    packages: [...inventory].map(([facility, p]) => ({ package: p, facility })).sort((a, b) => a.package.localeCompare(b.package) || a.facility.localeCompare(b.facility)),
  };
}

// ---- copies (S13) ----

/** The literal values an earlier module's interface files export, read from their text: `export const X = <literal>`
 * and the members of an object written out there. */
function exportedLiterals(tree, m) {
  const out = [];
  const names = new Set();
  for (const f of m.public) {
    let text;
    try { text = fs.readFileSync(f, 'utf8'); } catch { continue; }
    // Read once per run for each file and text: every module's reading asks for every other module's (civicsmith ARCH #28).
    const had = LITERALS.get(f);
    const got = had?.id === m.id && had.text === text ? had : (() => { const r = { id: m.id, text, ...literalsIn(f, text, m.id) }; if (LITERALS.size >= 20000) LITERALS.clear(); LITERALS.set(f, r); return r; })();
    if (!got.ok) continue;
    for (const l of got.literals) out.push({ ...l });
    for (const n of got.names) names.add(n);
  }
  return { literals: out, names };
}
const LITERALS = new Map(); // file -> { id, text, ok, literals, names }
function literalsIn(f, text, id) {
  const out = [];
  const names = [];
  let sf;
  try { sf = ts.createSourceFile(f, text, ts.ScriptTarget.ES2022, true, ts.ScriptKind.JS); } catch { return { ok: false, literals: [], names: [] }; }
  for (const st of sf.statements) {
    const exported = st.modifiers?.some((x) => x.kind === ts.SyntaxKind.ExportKeyword);
    if (ts.isExportDeclaration(st) && st.exportClause && ts.isNamedExports(st.exportClause)) for (const e of st.exportClause.elements) names.push(e.name.text);
    for (const d of st.jsDoc ?? []) for (const t of d.tags ?? []) if ((ts.isJSDocTypedefTag(t) || ts.isJSDocCallbackTag(t)) && t.name) names.push(t.name.getText());
    if (!exported) continue;
    if ((ts.isFunctionDeclaration(st) || ts.isClassDeclaration(st)) && st.name) names.push(st.name.text);
    if (!ts.isVariableStatement(st)) continue;
    for (const d of st.declarationList.declarations) {
      if (!ts.isIdentifier(d.name)) continue;
      names.push(d.name.text);
      const walk = (e, item, depth) => {
        while (e && (ts.isParenthesizedExpression(e) || ts.isAsExpression?.(e))) e = e.expression;
        if (e && ts.isCallExpression(e) && /^Object\.freeze$/.test(e.expression.getText()) && e.arguments[0]) e = e.arguments[0];
        const v = folded(e);
        if (v !== undefined) { out.push({ provider: id, item, value: v }); return; }
        if (e && ts.isObjectLiteralExpression(e) && depth < 3) for (const p of e.properties) if (ts.isPropertyAssignment(p) && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name))) walk(p.initializer, `${item}.${p.name.text}`, depth + 1);
      };
      walk(d.initializer, d.name.text, 0);
    }
  }
  return { ok: true, literals: out, names };
}
/** A constant expression's value: a literal, or + of literals (constant folding); undefined otherwise. */
function folded(e) {
  if (!e) return undefined;
  while (ts.isParenthesizedExpression(e)) e = e.expression;
  if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) return e.text;
  if (ts.isNumericLiteral(e)) return Number(e.text);
  if (ts.isPrefixUnaryExpression(e) && e.operator === ts.SyntaxKind.MinusToken && ts.isNumericLiteral(e.operand)) return -Number(e.operand.text);
  if (ts.isBinaryExpression(e) && e.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    const a = folded(e.left), b = folded(e.right);
    return a === undefined || b === undefined ? undefined : a + b;
  }
  return undefined;
}
/** Worth comparing: a text of at least four characters with a letter, or a number of at least 100 (coincidences aside). */
const significant = (v) => (typeof v === 'string' ? v.length >= 4 && /[A-Za-z]/.test(v) : typeof v === 'number' && Math.abs(v) >= 100);
const keyOf = (v) => `${typeof v}:${v}`;

function walkJson(v, ptr, f) {
  f(v, ptr);
  if (Array.isArray(v)) v.forEach((x, i) => walkJson(x, `${ptr}/${i}`, f));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walkJson(x, `${ptr}/${k.replace(/~/g, '~0').replace(/\//g, '~1')}`, f);
}
const lineIn = (text, needle) => { const i = text.indexOf(needle); return i < 0 ? 1 : text.slice(0, i).split('\n').length; };

/** The module's files that are not code: data, configuration and text under its paths. */
function otherFiles(tree, mod) {
  const out = [];
  const code = new Set(mod.files.map((f) => path.relative(tree.root, f).split(path.sep).join('/')));
  const seen = new Set();
  const walk = (rel) => {
    const abs = path.join(tree.root, rel);
    // lstat, not stat: a directory symlink is not followed (it is neither a directory to descend nor the module's own
    // file), the same way model.mjs's walk leaves symlinks out — so a symlink looping back up the tree cannot recurse.
    let st; try { st = fs.lstatSync(abs); } catch { return; }
    if (st.isDirectory()) { for (const e of fs.readdirSync(abs)) if (e !== 'node_modules' && e !== '.git') walk(rel ? `${rel.replace(/\/$/, '')}/${e}` : e); return; }
    if (!st.isFile() || code.has(rel) || seen.has(rel) || st.size > 1 << 20) return;
    seen.add(rel);
    if (tree.moduleOfFile(abs) === mod.id || tree.moduleOfFile(abs) === null && sideOf(mod.entry, rel)) out.push(rel);
  };
  for (const p of [...(mod.entry.files ?? []), ...(mod.entry.tests ?? [])]) walk(p.replace(/\/$/, ''));
  return out.filter((r) => { const o = ownerPath(tree, r); return o === mod.id; });
}
function ownerPath(tree, rel) {
  let best = null, len = -1;
  for (const m of tree.modules) for (const p of [...(m.entry.files ?? []), ...(m.entry.tests ?? [])]) if (underPath(rel, p) && p.length > len) { best = m.id; len = p.length; }
  return best;
}

function readCopies({ tree, mod, files, checker, wheres, addUse, addUseAt, place, copies, indexOf, read }) {
  const lits = new Map();
  const exportsOf = new Map();
  for (const m of tree.modules) {
    if (m.id === mod.id) continue;
    const { literals, names } = exportedLiterals(tree, m);
    exportsOf.set(m.id, { literals, names });
    if (m.index > mod.index) continue;
    for (const l of literals) if (significant(l.value)) { const k = keyOf(l.value); if (!lits.has(k)) lits.set(k, []); lits.get(k).push(l); }
  }
  const valueOf = (provider, item) => exportsOf.get(provider)?.literals.find((l) => l.item === item)?.value;
  /** A marked copy: its module and item, from `@copyof m:item` or a name `copyOf_<m>_<item>`. */
  function parseMark(text) {
    const m = /^([a-z0-9-]+):(\S+)$/.exec(text.trim());
    return m ? { provider: m[1], item: m[2] } : null;
  }
  function parseName(id) {
    if (!id.startsWith('copyOf_')) return null;
    const rest = id.slice(7);
    const cand = tree.modules.filter((m) => m.id !== mod.id).map((m) => ({ m, key: `${m.id.replace(/-/g, '_')}_` })).filter((x) => rest.startsWith(x.key)).sort((a, b) => b.key.length - a.key.length)[0];
    if (!cand) return { provider: null, item: rest };
    const raw = rest.slice(cand.key.length);
    const ex = exportsOf.get(cand.m.id);
    let item = raw;
    if (!ex.names.has(raw)) {
      const parts = raw.split('_');
      for (let i = 1; i < parts.length; i++) { const top = parts.slice(0, i).join('_'); if (ex.names.has(top)) { item = `${top}.${parts.slice(i).join('_')}`; break; } }
      if (item === raw) { const hit = ex.literals.find((l) => l.item.endsWith(`.${raw}`)); if (hit) item = hit.item; }
    }
    return { provider: cand.m.id, item };
  }
  const topItem = (provider, item) => { const ex = exportsOf.get(provider); if (!ex) return null; if (ex.names.has(item)) return item; const top = item.split('.')[0]; return ex.names.has(top) ? top : null; };
  function marked(provider, item, node, mark, value) {
    if (!provider || !tree.byId.has(provider)) { place('S13', node, { what: `marks a copy of ${mark}, which names no module`, waitsOn: 'this module: the mark' }); return; }
    const top = topItem(provider, item);
    if (!top) { place('S13', node, { what: `marks a copy of ${provider}:${item}, which ${provider} does not export`, mayRefer: [provider], waitsOn: `${provider}: the item it marks` }); return; }
    addUse({ module: provider, item: top, kind: 'copy of', listed: true }, node, 'marked copy');
    if (indexOf(provider) > mod.index) return;
    const theirs = valueOf(provider, item);
    for (const w of wheres(node)) {
      const c = { provider, item, file: w.file, side: w.side, line: w.line, ...(w.test ? { test: w.test } : {}), marked: mark };
      if (value !== undefined) c.value = value;
      if (value !== undefined && theirs !== undefined && value !== theirs) c.differs = { here: value, provider: theirs };
      copies.set(`${c.file}|${c.line}|${c.test ?? ''}|${provider}|${item}`, c);
    }
  }
  const tagged = (n, name) => { for (let p = n; p && !ts.isSourceFile(p); p = p.parent) { const t = ts.getJSDocTags(p).filter((x) => x.tagName.text === name); if (t.length) return t; if (ts.isStatement(p)) break; } return []; };
  for (const sf of files) {
    forEachNode(sf, (n) => {
      if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text.startsWith('copyOf_')) {
        const pm = parseName(n.name.text);
        marked(pm?.provider, pm?.item, n, n.name.text, folded(n.initializer));
        return;
      }
      if ((ts.isVariableDeclaration(n) || ts.isParenthesizedExpression(n)) && ts.getJSDocTags(n.parent && ts.isVariableDeclarationList(n.parent) ? n.parent.parent : n).some((t) => t.tagName.text === 'copyof') || (ts.isParenthesizedExpression(n) && ts.getJSDocTags(n).some((t) => t.tagName.text === 'copyof'))) {
        const holder = ts.isVariableDeclaration(n) ? n.parent.parent : n;
        for (const t of ts.getJSDocTags(holder).filter((x) => x.tagName.text === 'copyof')) {
          const text = tagText(t);
          const pm = parseMark(text);
          marked(pm?.provider, pm?.item, n, `@copyof ${text}`, folded(ts.isVariableDeclaration(n) ? n.initializer : n.expression));
        }
        return;
      }
      // a literal exactly equal to an earlier module's exported value, unmarked: listed
      const lit = ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isNumericLiteral(n) || (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken && !(n.parent && ts.isBinaryExpression(n.parent) && n.parent.operatorToken.kind === ts.SyntaxKind.PlusToken));
      if (!lit) return;
      if (ts.isBinaryExpression(n.parent) && n.parent.operatorToken.kind === ts.SyntaxKind.PlusToken && folded(n.parent) !== undefined) return;
      const v = folded(n);
      if (v === undefined || !significant(v) || !lits.has(keyOf(v))) return;
      if (!isValuePosition(n) || copyMarked(n) || tagged(n, 'notcopy').length) return;
      // a literal at a place whose expected kind is the provider's own literal kind is a reference, found by its kind
      let ct; try { ct = checker.getContextualType(n); } catch { ct = undefined; }
      const kindOwners = new Set();
      for (const u of ct ? (ct.flags & ts.TypeFlags.Union ? ct.types : [ct]) : []) for (const s of [ct.aliasSymbol, u.aliasSymbol, u.symbol]) for (const d of s?.declarations ?? []) { const m = tree.moduleOfFile(d.getSourceFile().fileName); if (m) kindOwners.add(m); }
      for (const l of lits.get(keyOf(v))) {
        if (kindOwners.has(l.provider)) continue;
        for (const w of wheres(n)) {
          const c = { provider: l.provider, item: l.item, file: w.file, side: w.side, line: w.line, ...(w.test ? { test: w.test } : {}) };
          copies.set(`${c.file}|${c.line}|${c.test ?? ''}|${c.provider}|${c.item}`, c);
        }
      }
    }, { jsDoc: true });
  }
  // Data and text files: copies marked in a comment; JSON values exactly equal to an earlier module's; and the
  // hand-written entries for copies in data files, from their authored home, kept as they are and read as uses.
  const dataUse = (provider, item, file, line) => {
    const side = sideOf(mod.entry, file) ?? 'code';
    addUseAt({ module: provider, item: topItem(provider, item) ?? item, kind: 'copy of', listed: !!topItem(provider, item) }, { file, side, line }, 'marked copy');
  };
  const hand = authoredCopies(tree.root, mod.id, { cfg: tree.cfg, read }); // the module's copies file, else its uses' (PR 9)
  const handAt = new Set(hand.map((h) => `${h.file}|${h.pointer}`));
  for (const h of hand) {
    let line = 1;
    try { const body = fs.readFileSync(path.join(tree.root, h.file), 'utf8'); const last = h.pointer.split('/').pop(); if (last) line = lineIn(body, JSON.stringify(last.replace(/~1/g, '/').replace(/~0/g, '~'))); } catch { /* the file is gone: the entry is kept as written */ }
    if (tree.byId.has(h.provider)) dataUse(h.provider, h.item, h.file, line);
    copies.set(`hand|${h.file}|${h.pointer}|${h.provider}|${h.item}`, h);
  }
  for (const f of otherFiles(tree, mod)) {
    const abs = path.join(tree.root, f);
    let body; try { body = fs.readFileSync(abs, 'utf8'); } catch { continue; }
    if (body.slice(0, 1024).includes('\u0000')) continue;
    const side = sideOf(mod.entry, f) ?? 'code';
    for (const m of body.matchAll(/@copyof\s+([a-z0-9-]+):([^\s*>]+)/g)) {
      const line = body.slice(0, m.index).split('\n').length;
      if (!tree.byId.has(m[1])) continue;
      dataUse(m[1], m[2], f, line);
      copies.set(`${f}|${line}|${m[1]}|${m[2]}`, { provider: m[1], item: m[2], file: f, side, line, marked: `@copyof ${m[1]}:${m[2]}` });
    }
    if (!f.endsWith('.json')) continue;
    let data; try { data = JSON.parse(body); } catch { continue; }
    walkJson(data, '', (v, ptr) => {
      if (!significant(v) || !lits.has(keyOf(v)) || handAt.has(`${f}|${ptr}`)) return;
      for (const l of lits.get(keyOf(v))) copies.set(`${f}|${ptr}|${l.provider}|${l.item}`, { provider: l.provider, item: l.item, file: f, side, line: lineIn(body, JSON.stringify(v)), pointer: ptr });
    });
  }
}
function copyMarked(n) {
  for (let p = n.parent; p && !ts.isStatement(p); p = p.parent) {
    if (ts.isVariableDeclaration(p) && ts.isIdentifier(p.name) && p.name.text.startsWith('copyOf_')) return true;
    if (ts.isParenthesizedExpression(p) && ts.getJSDocTags(p).some((t) => t.tagName.text === 'copyof')) return true;
  }
  return false;
}
/** A literal used as a value: not a module's name, a member's name, a test's name or a key. */
function isValuePosition(n) {
  const p = n.parent;
  if (!p) return false;
  if (ts.isImportDeclaration(p) || ts.isExportDeclaration(p) || ts.isExternalModuleReference?.(p) || ts.isLiteralTypeNode(p)) return false;
  if ((ts.isPropertyAssignment(p) || ts.isPropertyDeclaration(p) || ts.isMethodDeclaration(p) || ts.isPropertySignature(p)) && p.name === n) return false;
  if (ts.isElementAccessExpression(p) && p.argumentExpression === n) return false;
  if (ts.isCallExpression(p) && (p.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(p.expression) && p.expression.text === 'require'))) return false;
  if (ts.isCallExpression(p) && isTestCall(p) && p.arguments[0] === n) return false;
  for (let q = p; q; q = q.parent) if (q.kind >= ts.SyntaxKind.FirstJSDocNode && q.kind <= ts.SyntaxKind.LastJSDocNode) return false;
  return true;
}
