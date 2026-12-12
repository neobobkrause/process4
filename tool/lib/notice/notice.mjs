// The notice (design part 2, section 7; build text 1b, command 11; build text 5, sections 5 and 6): given the product
// before and after a change to one module, which of its items changed, and who is told and why.
//
// What changed: each item's means (means.mjs), worked out on both sides with the same tool and settings, and compared;
// every item whose means differs, or that is removed, is a changed item. Only a change of an item's stated types or
// bounds tells (the owner's decision of 26 November): what it accepts and hands back, expanded, with the parts that are
// type facts (its sort, a member that may be missing, plain data or an instance, its object as `this`, a message's
// channel; for a program it starts, the program's start arguments and the streams it writes out), its bound lines, and
// a new type error in its code. Errors that can leave it, other channels, settings and files it reads or writes,
// arguments it writes into, and a constant's value within its type are worked out and listed, and tell no one. Any
// difference in what it accepts is a change, accepting more included; the words `accepts more` and `cannot stand in`
// only say which. A change to its stated types alone tells a user only where the user's uses no longer type-check
// against them (the owner's decision 1 of 7 December 2026, "Who a change tells", item 3; typeChecks). A new item tells
// no one, unless it changes what a name already used resolves to (resolvesAnew). Describing an item (a part read as any
// value, with no stated type or a stated `unknown`, now stated narrower) is no change where the item's code is
// unchanged or the merge is the module's conversion (a merged job whose block's kind is `conversion`); at a conversion
// every other change tells as always. Added to these: the items whose meaning ARCH names in the work it placed, and the
// pull request declares (`named`): a name or a declaration may add a changed item, never remove one; and taken off: an
// item the tool found changed that the pull request records as keeping its domain and range (`sameAs`, push --same). A
// provider's error or channel that passes through a later module's item (its uses file's `takesIn`) does not make that
// item changed; a provider's type does, being written out in the item's own stated types.
//
// Who is told (design part 2, section 7, "Who is told"): a lookup in the later modules' uses files, then, for a change
// to stated types alone, the type checker over the user's files after the change (typeChecks). Each module whose uses
// file names a changed item or a member of a changed type (by its provider and name, whatever the route), or holds a
// marked copy of one, or reads a kind an earlier module relabelled as its own from a changed kind (an S4 place that
// lists what it `relabels`); where a kind, handle kind or class changed member by member, only the uses that change
// reaches (a member added: the whole value's; one removed, changed or made optional: its readers' too), and an item
// whose means differ only inside such kinds is told through them; a change of meaning alone is not told to a module
// that only hands the value back to a later module that is told; and, on any change to the provider's files whether or
// not an item changed, each module with a place outside the standard whose `mayRefer` names the provider, or a test
// that replaces or mocks one of its members (a use of type `mock`), each module with an order fault naming it (an
// earlier module: from its uses file or, with none, from its imports), and each later module with no uses file yet that
// imports it, directly or through a module that re-exports it, names a path into it, or whose files the tool cannot
// follow (read as text: usesfile.mjs, reachedModules and reExportsReached). A module with no uses file yet is the other
// case where a told module's own files are read: as text, for what they import, never by the reader. At the provider's
// conversion, neither a place outside the standard nor a module with no uses file is told for any change (hearsAny).
// A place outside the standard (save one reading the provider's files by path or starting its program) and an order fault
// in a uses file hear only where an item changed otherwise than by accepting more only (onlyAcceptsMore; the owner's
// decisions of 7 and 10 December 2026).
// Each is told once, with the reasons of build text 5, section 5. A package's or the host's version bump tells no one
// (the owner's Group 1-6 fold, G2).
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { loadTree } from './model.mjs';
import { forEachNode, loadReader, makeStandardProgram, readerVersion, ts, typeText, withoutFolder } from './ts.mjs';
import { moduleMeans, meansSideOf, MEANS_SIDE } from './means.mjs';
import { anyPart, FORM_TEXT_MAX, formKey, formSize, render, same, settle, standsIn, textsIn } from './canon.mjs';
import { fitReason } from '../noticecomments.mjs';
import { itemsChanged, whyShown } from './anychange.mjs';
import { importedModules, placeMayRefer, PROVIDERS, reachedModules, reExportsReached, readUses, starExportAt, transitiveReach, usesPath } from '../usesfile.mjs';
import { note, timed } from '../times.mjs';

/** The modules whose uses files this process has read (notify reports how many: a targeted read reads fewer). */
export const USES_READ = new Set();

/**
 * A module's uses file on one side, its lists made lists (build text 2c), or null where it has none (or none that reads).
 * With `only` (notify's targeted read on the service backend, usesstore.mjs targetUses): a module not in it is known to name
 * none of the changed modules, so its file, where it has one, reads as one with empty lists, and is not read. With `held`
 * (store mode: the modules with a set on this side), whether it has one is read from there, not from the folder.
 */
// The places outside the standard that depend on a provider's file content, not its interface: reading its files by
// path (S5) and starting its program by path (S6). They hear of any change to its files (point 3).
const CONTENT_RULES = new Set(['S5', 'S6']);

function usesOf(tree, module, only = null, held = null) {
  if (only && !only.has(module)) {
    // in store mode the folder holds only the files read: whether the module has a set on this side is said apart
    const has = held ? held.has(module) : fs.existsSync(path.join(tree.root, usesPath(tree.cfg, module)));
    return tree.byId.has(module) && has ? { uses: [], outside: [], orderFaults: [], copies: [], packages: [] } : null;
  }
  return timed('uses sets parsed', () => usesRead(tree, module), { reads: 1 }); // only timed (times.mjs)
}
function usesRead(tree, module) {
  const d = tree.byId.has(module) ? readUses(tree.root, module, { cfg: tree.cfg }) : null;
  if (d) USES_READ.add(module);
  if (!d || typeof d !== 'object') return null;
  const list = (x) => (Array.isArray(x) ? x.filter((y) => y && typeof y === 'object') : []);
  return {
    uses: list(d.uses).filter((u) => typeof u.provider === 'string' && typeof u.item === 'string').map((u) => ({ ...u, where: list(u.where) })),
    outside: list(d.outside), orderFaults: list(d.orderFaults), copies: list(d.copies),
    packages: list(d.packages).filter((x) => typeof x.package === 'string'),
    ...(d.cleared === true ? { cleared: true } : {}),
  };
}

/** A reason keeps the first six places it names, and says how many more there are, so a notice keeps a size. */
export const PLACES_SHOWN = 6;

/** How each changed item was found (design part 2, section 7), in words. */
export const FOUND = { means: 'its means', named: "ARCH's placed work", declared: "the pull request's declaration" };

/** A part the type checker reads as any value: no stated type (`any`), or one stated that admits every value (`unknown`). */
const admitsAll = (c) => !!c && typeof c === 'object' && !Array.isArray(c) && (c.k === 'any' || (c.k === 'prim' && c.n === 'unknown'));

/**
 * Describing an item is not a change (design part 2, section 7, "Not a change"): where the reader read any value before
 * (no stated type, or a stated `unknown`) and a narrower kind is stated after, and the item's code is unchanged or the
 * change is its module's conversion, only what the reader knows changed (describedBy). `known(before, after)` is the
 * canonical form before with each such part replaced by the kind stated at the same place after, so that only the other
 * differences are judged. Places are matched by field name, and lists item by item; the members of a union, only where
 * both have as many, each with the member after that it is, else one it describes, else by place, and then ordered as
 * canon.mjs orders a union's members (a member described can sort elsewhere: `any[] | "x"[]` stated `string[] | "x"[]`
 * is written `"x"[] | string[]`). A part with nothing read as any value is itself. Worked out once for each pair of parts:
 * a part kept once (canon.mjs) gives one part.
 */
const KNOWN = new WeakMap(); // part before -> part after -> known
export function known(b, a) {
  if (!b || !a || typeof b !== 'object' || typeof a !== 'object') return knownOf(b, a);
  if (b === a || !readsAny(b)) return b; // nothing read as any value: nothing described
  if (!KNOWN.has(b)) KNOWN.set(b, new WeakMap());
  const byA = KNOWN.get(b);
  // made of kept parts and never changed after, it is settled (canon.mjs), so its size and fingerprint are kept as theirs
  if (!byA.has(a)) byA.set(a, settle(knownOf(b, a)));
  return byA.get(a);
}
/** Whether any part of a form is read as any value (admitsAll), each part looked at once. */
const READS_ANY = new WeakMap();
function readsAny(c) {
  if (!c || typeof c !== 'object') return false;
  if (READS_ANY.has(c)) return READS_ANY.get(c);
  READS_ANY.set(c, false);
  const r = admitsAll(c) || Object.values(c).some(readsAny);
  READS_ANY.set(c, r);
  return r;
}
function knownOf(b, a) {
  if (admitsAll(b) && a && typeof a === 'object' && !Array.isArray(a) && a.k !== undefined && !admitsAll(a)) return a;
  if (Array.isArray(b) && Array.isArray(a)) return b.map((x, i) => (i < a.length ? known(x, a[i]) : x));
  if (!b || !a || typeof b !== 'object' || typeof a !== 'object' || Array.isArray(a)) return b;
  if (b.k === 'union' && a.k === 'union' && b.of?.length !== a.of?.length) return b;
  const out = {};
  for (const [k, v] of Object.entries(b)) out[k] = k in a ? (k === 'of' && b.k === 'union' && a.k === 'union' ? knownMembers(v, a.of) : known(v, a[k])) : v;
  return out;
}
/** A union's members before, each read against the member after it is, else one it describes, else by place (known). */
function knownMembers(bs, as) {
  const left = [...as];
  const pairs = new Array(bs.length);
  const take = (fits) => bs.forEach((x, i) => {
    if (pairs[i] !== undefined) return;
    const j = left.findIndex((y) => y !== undefined && fits(x, y));
    if (j >= 0) { pairs[i] = known(x, left[j]); left[j] = undefined; }
  });
  take((x, y) => same(x, y));
  take((x, y) => same(known(x, y), y));
  const rest = left.filter((y) => y !== undefined);
  bs.forEach((x, i) => { if (pairs[i] === undefined) pairs[i] = known(x, rest.shift()); });
  const byKey = new Map();
  for (const x of pairs) byKey.set(formKey(x), x);
  return [...byKey.entries()].sort((p, q) => (p[0] < q[0] ? -1 : 1)).map((e) => e[1]);
}

/**
 * How an item's parts before are read against its parts after: through `known` where the change describes it (its code,
 * comments left out, unchanged, as `code` of means.mjs says; an item with no code of its own, a kind, has none to
 * change; or the change is the module's conversion), else as they are, so that a part stated after where the code also
 * changed is a change.
 */
export const describedBy = (b, a, conversion = false) => (conversion || b.code === a.code ? known : (x) => x);

/**
 * What counts as a change (design part 2, section 7): whether an item's two declarations, before and after, or the same
 * part of each (what it accepts, what it hands back), are identical by the type checker's own identity relation
 * (TypeScript's "subsequent variable declarations must have the same type"), each assignable to the other. A kind's name
 * given or dropped, a type parameter renamed, a handle kind renamed with the same members, are the same; anything the
 * checker can tell apart is not. One program reads the module's interface files on both sides and, written only in
 * memory, a file that names each item's declaration on each side. Asked once per pair of sides and module, for every
 * item whose written forms differ.
 */
const SAMES = new WeakMap();
let sameFiles = 0;
/**
 * The checker is not asked about a part whose written form, on either side, is larger than this (16 times FORM_TEXT_MAX,
 * about a megabyte): such a part is taken to differ, the conservative answer, as its written forms already differ. An unnamed
 * kind reached along many paths (an inferred return type whose members hold the same kinds, civicsmith, 10 Dec 2026) made
 * the checker's identity and assignability questions run past the machine's memory: ten levels of three took 38 s and 3 GB,
 * thirteen ran out at 8 GB. A part this large that only a name tells apart still tells, where it may not have had to.
 */
export const SAME_ASK_MAX = FORM_TEXT_MAX * 16;
export function makeSame(treeB, treeA, moduleId) {
  if (!SAMES.has(treeB)) SAMES.set(treeB, new WeakMap());
  const byA = SAMES.get(treeB);
  if (!byA.has(treeA)) byA.set(treeA, new Map());
  const byM = byA.get(treeA);
  if (!byM.has(moduleId)) byM.set(moduleId, buildSame(treeB, treeA, moduleId));
  return byM.get(moduleId);
}

function buildSame(treeB, treeA, moduleId) {
  const answers = new Map();
  const sides = () => [meansSideOf(treeB, moduleId) ?? (treeB.byId.has(moduleId) ? (moduleMeans(treeB, moduleId), meansSideOf(treeB, moduleId)) : null),
    meansSideOf(treeA, moduleId) ?? (treeA.byId.has(moduleId) ? (moduleMeans(treeA, moduleId), meansSideOf(treeA, moduleId)) : null)];
  const q = (s) => JSON.stringify(s);
  const generic = (c) => anyPart(c, (x) => x.k === 'generic' || 'tparams' in x);
  /** The type of an item's declaration on one side (S, the side's module), and of its parts, as the checker writes them. */
  function exprsOf(name, meta, simple, S) {
    let whole = null;
    const m = /^([^.#:]+)([.#])(.+)$/.exec(name);
    if (name.startsWith('op:')) whole = meta.table ? `${S}.${meta.table}[${q(name.slice(3))}]` : null;
    else if (name.startsWith('table:')) whole = meta.rowKind ? `${S}.${meta.rowKind}` : null;
    else if (name.includes(':')) whole = null; // a name two interface files export for two things
    else if (m) {
      const [, owner, sep, member] = m;
      if (member.startsWith('#') || member.startsWith('__')) whole = null;
      else if (meta.kind === 'class member') whole = sep === '.' ? `(typeof ${S}.${owner})[${q(member)}]` : `${S}.${owner}[${q(member)}]`;
      else whole = `${S}.${owner}[${q(member)}]`;
    } else whole = ['function', 'value', 'class'].includes(meta.kind) ? `typeof ${S}.${name}` : `${S}.${name}`;
    if (!whole) return null;
    if (meta.kind === 'operation') return { accepts: `${whole}['req']`, handsBack: `${whole}['res']`, way: 'parts' };
    if (meta.kind === 'class' && simple) return { accepts: `ConstructorParameters<${whole}>`, handsBack: `InstanceType<${whole}>`, way: 'parts' };
    if (['function', 'method', 'class member'].includes(meta.kind) && simple) {
      return { accepts: `Parameters<NonNullable<${whole}>>`, handsBack: `ReturnType<NonNullable<${whole}>>`, way: 'parts' };
    }
    const isKind = ['kind', 'handle kind', 'operation table', 'stored rows'].includes(meta.kind);
    return { accepts: whole, handsBack: whole, way: isKind ? 'in' : 'out' };
  }
  /** Asks the checker about the given items, in one program. */
  function ask(names) {
    const [sb, sa] = sides();
    const n = `${process.pid}-${sameFiles++}`;
    let text = `import type * as B from './.p4-same-${n}-b.mjs';\nimport type * as A from './.p4-same-${n}-a.mjs';\n`;
    const questions = [];
    const add = (item, what, body) => { questions.push({ item, what, start: text.length, end: text.length + body.length }); text += `${body}\n`; };
    let k = 0;
    for (const name of names) {
      const ib = sb?.items[name], ia = sa?.items[name];
      // asked part by part only where both sides have one signature and no type parameter
      const simple = [ib, ia].every((it) => it?.accepts?.k === 'params' && !generic(it.accepts) && !generic(it.handsBack) && it.handsBack?.k !== 'overloads');
      const eb = ib && exprsOf(name, sb.meta[name] ?? {}, simple, 'B'), ea = ia && exprsOf(name, sa.meta[name] ?? {}, simple, 'A');
      answers.set(name, { accepts: false, handsBack: false });
      if (!eb || !ea || eb.way !== ea.way) continue;
      // a part too large to ask about differs (SAME_ASK_MAX); asked part by part, the other part is still asked, else neither
      const large = (part) => [ib, ia].some((it) => formSize(it[part] ?? null) > SAME_ASK_MAX);
      const asked = ['accepts', 'handsBack'].filter((part) => !large(part));
      if (!asked.length || (asked.length < 2 && eb.way !== 'parts')) continue;
      k++;
      // the same: identical, and each assignable to the other (the identity relation takes a stated undefined and the
      // mark of an optional member for one; assignability under exactOptionalPropertyTypes does not)
      for (const part of asked) {
        add(name, part, `declare var q${k}_${part}: ${eb[part]};\ndeclare var q${k}_${part}: ${ea[part]};\n`
          + `declare const q${k}_${part}_b: ${eb[part]};\nconst q${k}_${part}_ba: ${ea[part]} = q${k}_${part}_b;\n`
          + `declare const q${k}_${part}_a: ${ea[part]};\nconst q${k}_${part}_ab: ${eb[part]} = q${k}_${part}_a;`);
      }
    }
    if (!questions.length) return;
    text += 'export {};\n';
    const dir = treeA.root;
    const barrel = (tree) => (tree.byId.get(moduleId)?.public ?? []).map((f) => `export * from ${q(f)};`).join('\n') || 'export {};';
    const file = path.join(dir, `.p4-same-${n}.mts`);
    const virtual = new Map([[path.join(dir, `.p4-same-${n}-b.mts`), barrel(treeB)], [path.join(dir, `.p4-same-${n}-a.mts`), barrel(treeA)], [file, text]]);
    const program = makeStandardProgram([...(treeB.byId.get(moduleId)?.public ?? []), ...(treeA.byId.get(moduleId)?.public ?? [])], undefined, virtual);
    const sf = program.getSourceFile(file);
    const diags = [...program.getSyntacticDiagnostics(sf), ...program.getSemanticDiagnostics(sf)];
    const failed = (x) => diags.some((d) => d.start !== undefined && d.start >= x.start && d.start < x.end);
    for (const x of questions) answers.get(x.item)[x.what] = !failed(x);
  }
  return (item, part) => {
    if (!answers.has(item)) {
      const [sb, sa] = sides();
      // every item on both sides whose written forms differ, asked at once
      const differ = sb && sa ? Object.keys(sa.items).filter((n) => sb.items[n] && !answers.has(n)
        && (!same(sb.items[n].accepts ?? null, sa.items[n].accepts ?? null) || !same(sb.items[n].handsBack ?? null, sa.items[n].handsBack ?? null))) : [];
      ask([...new Set([item, ...differ])]);
    }
    return answers.get(item)?.[part] ?? false;
  };
}

/** The means of an item for people: each part, its kinds written out. */
export function describe(it) {
  if (!it) return null;
  const d = { kind: it.kind };
  if (it.accepts !== undefined) d.accepts = render(it.accepts);
  if (it.handsBack !== undefined) d.handsBack = render(it.handsBack);
  if (it.optional) d.optional = true;
  if (it.bounds?.length) d.bounds = it.bounds;
  for (const k of ['throws', 'instances', 'writesArguments', 'channels', 'program', 'typeErrors']) if (it[k]?.length) d[k] = it[k];
  if (it.needsThis) d.needsThis = true;
  if (it.value !== undefined) d.value = it.value;
  if (it.message) d.message = it.message;
  return d;
}

const show = (x) => (Array.isArray(x) ? (x.length ? x.join(', ') : 'none') : x === undefined || x === null ? 'nothing' : typeof x === 'boolean' ? (x ? 'yes' : 'no') : String(x));

/** The checker's question about one item, where both sides' means say where they were read from (moduleMeans). */
function askerOf(b, a) {
  const sb = b?.[MEANS_SIDE], sa = a?.[MEANS_SIDE];
  if (!sb || !sa || sb.name !== sa.name || sb.side.moduleId !== sa.side.moduleId || sb.side.tree === sa.side.tree) return null;
  const isSame = makeSame(sb.side.tree, sa.side.tree, sb.side.moduleId);
  return (part) => isSame(sb.name, part);
}

/**
 * A change to an item's stated types alone (the owner's decision 1 of 7 December 2026, "Who a change tells", item 3):
 * accepting more or less, handing back differently, a member that may now be missing. Such a change tells a user only
 * where the user's own uses no longer type-check against the new types (typeChecks); a bound, a removal, a named or
 * declared change, a new type error in its code, its kind, a message's channel and every other word tell every user.
 */
const TYPE_WORDS = new Set(['accepts more', 'cannot stand in', 'hands back differently', 'may now be missing']);
/** Whether a written form holds one of the forms `ks`, at any depth. */
function holds(c, ks, seen = new Set()) {
  if (!c || typeof c !== 'object' || seen.has(c)) return false;
  seen.add(c);
  if (!Array.isArray(c) && ks.includes(c.k)) return true;
  return Object.values(c).some((x) => holds(x, ks, seen));
}
/** Whether a written form holds a function or an object written out, at any depth. */
const holdsFnOrObj = (c) => holds(c, ['fn', 'obj', 'overloads', 'params']);
/** Whether a written form holds a function (one accepted, or a member that is one), at any depth. */
const holdsFn = (c) => holds(c, ['fn', 'overloads', 'params']);

/**
 * Whether what is accepted widened in place: `nu` takes everything `old` took (standsIn said so) and no existing call or
 * hand-over of the item can behave otherwise for it (the owner's decision of 10 Dec 2026, narrowed so that it is sound:
 * an added optional parameter reads `accepts more`, yet a function handed on to `map` is then given a second argument;
 * process/research/precision-26nov/misses.md, section 5). True only where the two forms have the same build and only the
 * kinds of existing places widened:
 * - a parameter list (or a fixed list): the same number of parameters, each as required, optional or rest as before, each
 *   one's kind widened in place; the same type parameters. A required parameter made optional is not in place: every
 *   existing call passes it, but the function's own `length` may be one less (a default given), which a user that hands
 *   the function to code reading its arity (a currying helper, a test runner's `done`) would see;
 * - an object written out: no member it did not have (a member added, even optional, may meet a member an existing value
 *   already carries under that name, of another kind); each member it keeps widened in place, and required only where it
 *   was (one made optional asks less: every existing value holds it), read-only where it was (one made read-only asks
 *   less too); a member it had may be dropped (an existing value still holds it, and nothing asks for it); the same index
 *   members and call forms;
 * - any value (`unknown`, or any), where no function is among what was accepted there: every existing value is one;
 * - a list or a promise: what it holds widened in place;
 * - a union that keeps every member it had and gains members that hold no function and no object written out; and a
 *   member-less kind widened to another (`'a'` to `string`), or to any value, where no function is among what was accepted;
 * - a function accepted (a callback), overloads, handles, generics and every other form: only the same form.
 * Anything else, a form missing on either side included, is not shown to be in place, and tells as before.
 */
export function widensInPlace(old, nu) {
  if (old == null || nu == null) return false;
  if (same(old, nu)) return true;
  const list = (oi, ni) => Array.isArray(oi) && Array.isArray(ni) && oi.length === ni.length
    && oi.every((x, i) => !!x.opt === !!ni[i].opt && !!x.rest === !!ni[i].rest && widensInPlace(x.t, ni[i].t));
  if (nu.k === 'any' || (nu.k === 'prim' && nu.n === 'unknown')) return !holdsFn(old);
  if (old.k === 'union' || nu.k === 'union') {
    const om = old.k === 'union' ? old.of : [old], nm = nu.k === 'union' ? nu.of : [nu];
    if (!Array.isArray(om) || !Array.isArray(nm)) return false;
    const kept = om.every((m) => nm.some((x) => same(m, x)));
    return kept && nm.filter((x) => !om.some((m) => same(m, x))).every((x) => !holdsFnOrObj(x));
  }
  if (!holdsFnOrObj(old) && !holdsFnOrObj(nu)) return standsIn(old, nu);
  if (old.k !== nu.k) return false;
  switch (old.k) {
    case 'params':
    case 'tuple':
      return !!old.ro === !!nu.ro && JSON.stringify(old.tparams ?? null) === JSON.stringify(nu.tparams ?? null) && list(old.items, nu.items);
    case 'obj': {
      if (!old.props || !nu.props || !same(old.index ?? null, nu.index ?? null) || !same(old.calls ?? null, nu.calls ?? null)) return false;
      return Object.entries(nu.props).every(([x, np]) => {
        const op = old.props[x];
        return !!op && !(op.opt && !np.opt) && !(op.ro && !np.ro) && widensInPlace(op.t, np.t);
      });
    }
    case 'arr':
      return !!old.ro === !!nu.ro && widensInPlace(old.of, nu.of);
    case 'promise':
      return widensInPlace(old.of, nu.of);
    default:
      return false;
  }
}

/**
 * Whether a changed item only accepts more, in place (the owner's "Decision: a change that only accepts more tells no one
 * through places outside the standard", 10 December 2026): its words are `accepts more` alone, and the comparison showed
 * the widening to be in place (`inPlace`, compareItem by widensInPlace), so no existing use of it, readable or not, can
 * break or behave otherwise. Any other word beside it (`hands back differently`, `cannot stand in`, `bound changed`,
 * `meaning changed` of a named or declared item, `removed`, a name that resolves anew, and the rest) is another change; and
 * an item that accepts more otherwise (a parameter added, even optional or rest; a required one made optional; an overload
 * added; a member added to an accepted object) is not exempt: each tells as before. `c` is a changed item of notify
 * (`changes`) or of the pre-flight (`words`); one that carries no `inPlace` is not exempt.
 */
export const onlyAcceptsMore = (c) => {
  const words = c?.changes ?? c?.words;
  return c?.inPlace === true && Array.isArray(words) && words.length > 0 && words.every((w) => w === 'accepts more');
};
/** The changed items, of changedItems, whose change is to their stated types alone. */
const TYPE_ONLY = new WeakSet();
/**
 * The uses the type checker does not judge against the item's stated types: a mock, a call by an operation's written-out
 * name or through a table, a file read by path, a marked copy, an error thrown or caught. A reason with any of them tells.
 */
const UNCHECKED = new Set(['mock', 'operation by name', 'table', 'file', 'marked copy', 'throw', 'catch']);

/**
 * The type checker's errors in one module's files (code and tests) on one side, each { file, line, text, key }, its files'
 * errors asked file by file and kept with the side. The program (checkedOf) is the standard reading of the module's own
 * files, what they import (the reader follows every import, require, import() kind and reference itself), and every file
 * of the side that may change what any file sees without being imported (globalReach), made for one module at a time.
 * Until 11 Dec 2026 it was one program over every file of the side, kept for the whole run: on civicsmith, 100 s and 10 GB
 * for the two sides (notify 2256). The narrower program reads the module's files as the whole one did: a file's errors and
 * kinds depend only on what it imports and on the global scope, and every file that can put a name in the global scope or
 * add to another module (a script, `declare global`, `declare module`, a reference, globalThis) is read beside it
 * (proof: test/notify-typecheck-proof.mjs: on every change of both proof products, the same modules not told and the same
 * told; measure: test/notify-typecheck-measure.mjs).
 */
const CHECKED = new WeakMap(); // tree -> { module, program, checker, byFile, slots, global }
let PROGRAM_HOW = 'narrow';
/** The program the type check reads: 'narrow' (checkedOf), or 'full', every file of the side (the tool before 11 Dec 2026), for the proof and the measure. */
export function typeCheckProgram(how) { PROGRAM_HOW = how; }

/** Extensions the reader always reads as a module (NodeNext), a declaration file aside. */
const MODULE_BY_NAME = /\.(mjs|cjs|mts|cts)$/;
/**
 * Text that may reach past a module's own scope: a global or module augmentation, an ambient or UMD global declaration, a
 * reference directive (a library or file for the whole program), and any mention of globalThis (the reader makes a global
 * of `globalThis.x = …`, `globalThis['x'] = …` and `Object.defineProperty(globalThis, 'x', …)` in a module; not of the
 * same through `global`, `window`, `self` or a copy of globalThis, 11 Dec 2026, reader 5.6.3).
 */
const REACHES = /\bdeclare\s+(global|module|namespace)\b|\bexport\s+as\s+namespace\b|\/\/\/\s*<(reference|amd)|\bglobalThis\b/;
/**
 * The files of a side that may change what another file sees without being imported by it: every file not certainly a
 * module (a script's declarations are global), and every module whose text REACHES. Conservative: a file read here
 * needlessly costs time only.
 */
function globalReach(tree) {
  loadReader();
  const out = [];
  for (const f of tree.allFiles) {
    let text;
    try { text = fs.readFileSync(f, 'utf8'); } catch { out.push(f); continue; }
    if (REACHES.test(text)) { out.push(f); continue; }
    if (MODULE_BY_NAME.test(f) && !/\.d\.[mc]ts$/.test(f)) continue;
    // another kind of file is a module where it imports or exports; a CommonJS one, or one a package makes a module, is read as a script here
    if (!ts.isExternalModule(ts.createSourceFile(f, text, ts.ScriptTarget.ES2022, false))) out.push(f);
  }
  return out;
}
/** Where more than this share of a side's files reach its global scope, each module's program is near the whole one: the whole one is read, once. */
const REACH_MOST = 0.25;
function keptOf(tree) {
  if (!CHECKED.has(tree)) CHECKED.set(tree, { module: null, program: null, checker: null, byFile: new Map() });
  return CHECKED.get(tree);
}
function checkedOf(tree, moduleId) {
  const k = keptOf(tree);
  if (PROGRAM_HOW === 'full' || (k.global ??= globalReach(tree)).length > REACH_MOST * tree.allFiles.length) {
    if (k.module !== '*') Object.assign(k, { module: '*', program: makeStandardProgram(tree.allFiles), checker: null });
    return k;
  }
  if (k.module !== moduleId) {
    const own = new Set(tree.byId.get(moduleId)?.files ?? []);
    k.program = null; k.checker = null; // the last module's program goes before the next is made
    Object.assign(k, { module: moduleId, program: makeStandardProgram([...own, ...k.global.filter((f) => !own.has(f))]) });
  }
  return k;
}
function errorsIn(tree, moduleId) {
  const m = tree.byId.get(moduleId);
  if (!m) throw new Error(`${moduleId} is not on this side`);
  const k = keptOf(tree);
  const out = [];
  for (const f of m.files) {
    if (!k.byFile.has(f)) {
      checkedOf(tree, moduleId);
      const sf = k.program.getSourceFile(f);
      if (!sf) throw new Error(`the checker did not read ${f}`);
      const file = path.relative(tree.root, f).split(path.sep).join('/');
      const lines = sf.text.split('\n');
      const ds = [...k.program.getSyntacticDiagnostics(sf), ...k.program.getSemanticDiagnostics(sf)].filter((d) => d.category === ts.DiagnosticCategory.Error);
      k.byFile.set(f, ds.map((d) => {
        const line = d.start === undefined ? 0 : sf.getLineAndCharacterOfPosition(d.start).line + 1;
        // the side's folder left out, as of a slot's type (slotsIn; ts.mjs withoutFolder): left in, an error that stood before
        // never matched the same error after, the two sides lying in two folders
        const text = withoutFolder(tree.root)(`TS${d.code}: ${ts.flattenDiagnosticMessageText(d.messageText, ' ')}`);
        return { file, line, text, key: `${file}|${text}|${(lines[line - 1] ?? '').trim()}` };
      }));
    }
    out.push(...k.byFile.get(f));
  }
  return out;
}

/**
 * Whether an expression stands where the checker takes any value, so that it judges nothing of the value's type: a
 * span of an untagged template, an operand of a `+` that makes text, or an argument to a parameter of kind any,
 * unknown, `object` or `{}` (`String`, `JSON.stringify`, `console.log`, a helper with no stated type).
 */
function takesAny(checker, n) {
  const p = n.parent;
  if (!p || !ts.isExpression(n)) return false;
  if (ts.isTemplateSpan(p)) return p.expression === n && !ts.isTaggedTemplateExpression(p.parent.parent);
  if (ts.isBinaryExpression(p) && (p.operatorToken.kind === ts.SyntaxKind.PlusToken || p.operatorToken.kind === ts.SyntaxKind.PlusEqualsToken)) {
    return !!(checker.getTypeAtLocation(p).flags & ts.TypeFlags.StringLike);
  }
  if (!(ts.isCallExpression(p) || ts.isNewExpression(p)) || !(p.arguments ?? []).includes(n)) return false;
  const sig = checker.getResolvedSignature(p);
  const params = sig?.getParameters() ?? [];
  const i = p.arguments.indexOf(n);
  const last = params[params.length - 1];
  const rest = !!(last?.valueDeclaration && ts.isParameter(last.valueDeclaration) && last.valueDeclaration.dotDotDotToken);
  const prm = i < params.length - (rest ? 1 : 0) ? params[i] : rest ? last : null;
  if (!prm) return false;
  let t = checker.getTypeOfSymbolAtLocation(prm, p);
  if (rest && prm === last) t = checker.getIndexTypeOfType(t, ts.IndexKind.Number) ?? t;
  if (t.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown | ts.TypeFlags.NonPrimitive)) return true;
  return !!(t.flags & ts.TypeFlags.Object) && !checker.getPropertiesOfType(t).length && !t.getCallSignatures().length && !t.getConstructSignatures().length
    && !checker.getIndexInfosOfType(t).length;
}

/**
 * A slot's type as it is kept: the start of the text the checker writes (as much as a reason shows of it, typeChecks), and
 * a digest of the whole, by which two are compared. The whole text, kept for every slot of every file on both sides, ran to
 * more than a megabyte a slot for an unnamed kind reached along many paths (civicsmith, 10 Dec 2026).
 */
export const SLOT_TYPE_SHOWN = 240;
const slotType = (full) => ({ type: full.slice(0, SLOT_TYPE_SHOWN), digest: createHash('sha1').update(full).digest('hex') });

/**
 * The expressions of one module's files on one side that stand where the checker takes any value (takesAny), each file
 * as { text, slots: Map(position -> { line, type, digest }) }, the type as the checker writes it, the side's folder left
 * out, kept as slotType says.
 */
function slotsIn(tree, moduleId) {
  const m = tree.byId.get(moduleId);
  if (!m) throw new Error(`${moduleId} is not on this side`);
  const k = keptOf(tree);
  k.slots ??= new Map();
  const out = new Map();
  for (const f of m.files) {
    if (!k.slots.has(f)) {
      checkedOf(tree, moduleId);
      const checker = (k.checker ??= k.program.getTypeChecker());
      const sf = k.program.getSourceFile(f);
      if (!sf) throw new Error(`the checker did not read ${f}`);
      const slots = new Map();
      forEachNode(sf, (n) => {
        if (!takesAny(checker, n)) return;
        const full = withoutFolder(tree.root)(typeText(checker, checker.getTypeAtLocation(n), undefined, ts.TypeFormatFlags.NoTruncation));
        slots.set(`${n.getStart(sf)}:${n.end}`, { line: sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1, ...slotType(full) });
      });
      k.slots.set(f, { text: sf.text, slots });
    }
    out.set(path.relative(tree.root, f).split(path.sep).join('/'), k.slots.get(f));
  }
  return out;
}

/**
 * What the checker finds in a user's files after the change that it did not find before: each type error after, less
 * one of the same file, message and line text before (lines may move); and each value that stands where the checker
 * takes any value (takesAny), whose type differs from before at the same place, or in a file that changed, any such
 * value: the checker judges nothing of it, so it is not known to still fit (be conservative: tell). Before is read only
 * where there is something after.
 */
// Only timed (times.mjs): a side's check of one module's files, the module and its files counted the first time on that side.
const SIDE_SEEN = new WeakMap();
function sideTimed(name, tree, user, fn) {
  return timed(name, fn, () => {
    if (!SIDE_SEEN.has(tree)) SIDE_SEEN.set(tree, new Set());
    const seen = SIDE_SEEN.get(tree);
    if (seen.has(user)) return null;
    seen.add(user);
    return { modules: 1, files: tree.byId.get(user)?.files.length ?? 0 };
  });
}

export function newTypeErrors(B, A, user) {
  const fresh = [];
  const after = sideTimed('type check, after side', A, user, () => errorsIn(A, user));
  if (after.length) {
    const had = new Map();
    for (const e of B.byId.has(user) ? sideTimed('type check, before side', B, user, () => errorsIn(B, user)) : []) had.set(e.key, (had.get(e.key) ?? 0) + 1);
    fresh.push(...after.filter((e) => {
      const n = had.get(e.key) ?? 0;
      if (n) had.set(e.key, n - 1);
      return !n;
    }));
  }
  const slots = sideTimed('type check, after side', A, user, () => slotsIn(A, user));
  if (![...slots.values()].some((x) => x.slots.size)) return fresh;
  const before = B.byId.has(user) ? sideTimed('type check, before side', B, user, () => slotsIn(B, user)) : new Map();
  for (const [file, a] of slots) {
    const b = before.get(file);
    for (const [at, x] of a.slots) {
      const was = b && b.text === a.text ? b.slots.get(at) : undefined;
      if (was && was.digest === x.digest) continue;
      fresh.push({ file, line: x.line, text: `a value of kind ${x.type}${was ? ` (was ${was.type})` : ''} stands where any value is taken, which the checker does not judge` });
    }
  }
  return fresh;
}

/** Whether an item's code has a type error after that it did not have before (compareItem). */
const newTypeError = (b, a) => { const had = new Set(b.typeErrors ?? []); return !!a.typeErrors?.some((e) => !had.has(e)); };

/**
 * Compares the means of one item before and after: the parts that differ and tell, each with its word, and the one-line
 * why. Only its stated types and bounds tell (the owner's decision of 26 November); any difference in them tells,
 * accepting more included (the owner's decision, "Who a change tells", item 3); the words `accepts more` and `cannot
 * stand in` only say which, as the written forms show it. Returns null where nothing differs.
 * @param conversion whether the change is the module's conversion (describedBy)
 */
export function compareItem(b, a, { conversion = false } = {}) {
  const parts = [];
  const whys = [];
  const differ = (word, x, y, text = (u) => show(u)) => { parts.push(word); whys.push(`${word}: ${text(x)} -> ${text(y)}`); };
  if (b.kind !== a.kind) differ('kind changed', b.kind, a.kind);
  // What it accepts and hands back before, with each "anything" that is a stated kind after read as that kind, where
  // that only describes it.
  const k = describedBy(b, a, conversion);
  const ba = k(b.accepts, a.accepts), bh = k(b.handsBack, a.handsBack);
  // Iteration 5 (rule 33): an added overload that keeps every old signature accepts more.
  const sigPairs = (accepts, handsBack) => (accepts?.k === 'overloads' ? accepts.of.map((p, i) => JSON.stringify([formKey(p), formKey(handsBack?.of?.[i] ?? null)])) : accepts?.k === 'params' ? [JSON.stringify([formKey(accepts), formKey(handsBack ?? null)])] : null);
  const pb = sigPairs(ba, bh), pa = sigPairs(a.accepts, a.handsBack);
  // Where the written forms differ, the type checker is asked about the declarations themselves (makeSame): a part it
  // finds the same is unchanged (a kind's name given or dropped, a type parameter renamed).
  const isSame = askerOf(b, a);
  // whether what it accepts, where it differs, only widened in place (widensInPlace); an added overload did not
  let inPlace = false;
  if (pb && pa && (ba?.k === 'overloads' || a.accepts?.k === 'overloads') && pb.length < pa.length && pb.every((x, i) => pa[i] === x)) differ('accepts more', render(ba), render(a.accepts));
  else {
    if (!same(ba ?? null, a.accepts ?? null) && !isSame?.('accepts')) {
      const more = standsIn(ba ?? null, a.accepts ?? null);
      inPlace = more && widensInPlace(ba ?? null, a.accepts ?? null);
      differ(more ? 'accepts more' : 'cannot stand in', ba, a.accepts, (u) => (u ? render(u) : 'nothing'));
    }
    if (!same(bh ?? null, a.handsBack ?? null) && !isSame?.('handsBack')) differ('hands back differently', bh, a.handsBack, (u) => (u ? render(u) : 'nothing'));
  }
  // A message's channel (`@message stdin`) is part of what it hands back (build text 2b).
  if ((b.message ?? null) !== (a.message ?? null)) {
    if (parts.includes('hands back differently')) whys.push(`message channel: ${show(b.message)} -> ${show(a.message)}`);
    else differ('hands back differently', b.message, a.message, (u) => (u ? `a message on ${u}` : 'no message'));
  }
  if (!!a.optional && !b.optional) differ('may now be missing', false, true);
  if (!same(b.bounds ?? [], a.bounds ?? [])) differ('bound changed', b.bounds ?? [], a.bounds ?? []);
  if (!same(b.instances ?? [], a.instances ?? [])) differ('plain data or instance changed', b.instances ?? [], a.instances ?? []);
  // A program it starts: the start arguments it reads and the streams it writes out are what the item accepts and hands
  // back (design part 2, section 7); its settings, files and other channels tell no one.
  if (!same(b.program ?? [], a.program ?? [])) differ('the program it starts changed', b.program ?? [], a.program ?? []);
  if (!!b.needsThis !== !!a.needsThis) differ(a.needsThis ? 'now needs its object as this' : 'no longer needs its object as this', !!b.needsThis, !!a.needsThis);
  // Its code no longer matching its stated types is a change: a type error it did not have before (build text 2b,
  // section 6). A change to its code while the same errors stand changes no stated type (the owner's decision of 26
  // November); an error gone is none: stating a type where the checker read any value takes away its "implicitly has an
  // 'any' type" (civicsmith, 26 Nov 2026: such a conversion told every module importing it).
  if (newTypeError(b, a)) differ('type error in its code', b.typeErrors ?? [], a.typeErrors);
  return parts.length ? { parts, why: whys.join('; '), ...(inPlace ? { inPlace: true } : {}) } : null;
}

/**
 * The parts of the means (describe's fields) that each word of a change names (compareItem; build text 2b, section 6).
 * Errors, channels, arguments written into and a constant's value within its type are listed but tell no one, so no
 * word names them (the owner's decision of 26 November).
 */
const PARTS_OF = {
  'kind changed': ['kind'], 'accepts more': ['accepts'], 'cannot stand in': ['accepts'], 'hands back differently': ['handsBack', 'message', 'value'],
  'may now be missing': ['optional'], 'bound changed': ['bounds'],
  'plain data or instance changed': ['instances'], 'the program it starts changed': ['program'], 'now needs its object as this': ['needsThis'], 'no longer needs its object as this': ['needsThis'],
  'type error in its code': ['typeErrors'],
};

/**
 * The parts of the means that differ, for the reason a told job reads (before and after), each as it was and is: the
 * parts its words (`changes`) name, as build text 5, section 5 has both. A part that differs in no way that is a change
 * is not among them: one only described (what was read as any value now stated; design part 2, section 7, "Not a
 * change"), a type error gone, or a part that tells no one. Where the two alone pass what one comment holds (NOTICE_LIMIT),
 * they are left out here, as cutReason leaves them out of a reason, before anything writes them: { cut }.
 * @param words the words of the change (compareItem's `parts`)
 */
export function partsThatDiffer(b, a, words) {
  const db = describe(b) ?? {}, da = describe(a) ?? {};
  const named = new Set(words.flatMap((w) => PARTS_OF[w] ?? []));
  const before = {}, after = {};
  for (const k of new Set([...Object.keys(db), ...Object.keys(da)])) {
    if (!named.has(k) || JSON.stringify(db[k]) === JSON.stringify(da[k])) continue;
    before[k] = db[k] ?? null;
    after[k] = da[k] ?? null;
  }
  return fitReason({ before, after });
}

/** Whether a used item is reached by a changed one: the same item, or a member or field of it (Amount.cents, Rooms.find of Rooms). */
export const matches = (changed, used) => used === changed || used.startsWith(`${changed}.`) || used.startsWith(`${changed}#`);

/** Uses of an item that call it (by its name, or by an operation's written-out name), take what a call hands back, or only name it. */
const CALLED = new Set(['call', 'operation by name', 'receive', 'import', 'type named', 're-export']);

/** The items whose change can be member by member: a kind of plain data, a handle kind, a class (its instances). */
const MEMBERED = new Set(['kind', 'handle kind', 'class']);
const sameOr = (x, y) => same(x ?? null, y ?? null);

/**
 * For a changed kind of plain data, handle kind or class, which of its members were added, removed, changed, or made
 * optional, where the change is member by member; null where it is not: its kind, what it is used for (accepts, hands
 * back or both), a class's constructor, an index signature, a call signature, its bound lines, or any other part of its
 * means changed. A handle kind's members are items of their own: here only their names count. A class's members here
 * are its instances' (its static members are items of their own).
 */
export function memberChanges(b, a, conversion = false) {
  if (!b || !a || b.kind !== a.kind || !MEMBERED.has(a.kind) || (b.message ?? null) !== (a.message ?? null)) return null;
  for (const k of ['bounds', 'instances', 'program']) if (!same(b[k] ?? [], a[k] ?? [])) return null;
  if (!!b.needsThis !== !!a.needsThis || !!b.optional !== !!a.optional || newTypeError(b, a)) return null;
  const out = { added: [], removed: [], changed: [], optional: [] };
  if (a.kind === 'handle kind') {
    const nb = b.handsBack?.names ?? [], na = a.handsBack?.names ?? [];
    if (b.handsBack?.k !== 'names' || a.handsBack?.k !== 'names') return null;
    out.added = na.filter((x) => !nb.includes(x));
    out.removed = nb.filter((x) => !na.includes(x));
    return out.added.length || out.removed.length ? out : null;
  }
  let sb, sa;
  const known = describedBy(b, a, conversion);
  if (a.kind === 'kind') {
    if ((b.accepts == null) !== (a.accepts == null) || (b.handsBack == null) !== (a.handsBack == null)) return null;
    sb = b.handsBack != null ? known(b.handsBack, a.handsBack) : known(b.accepts, a.accepts);
    sa = a.handsBack ?? a.accepts;
  } else {
    if (!sameOr(known(b.accepts, a.accepts), a.accepts)) return null;
    sb = known(b.handsBack, a.handsBack);
    sa = a.handsBack;
  }
  if (sb?.k !== 'obj' || sa?.k !== 'obj' || sb.name !== sa.name || !sameOr(sb.index, sa.index) || !sameOr(sb.calls, sa.calls)) return null;
  for (const name of [...new Set([...Object.keys(sb.props), ...Object.keys(sa.props)])].sort()) {
    const pb = sb.props[name], pa = sa.props[name];
    if (!pb) out.added.push(name);
    else if (!pa) out.removed.push(name);
    else if (!same(pb, pa)) (pa.opt && !pb.opt ? out.optional : out.changed).push(name);
  }
  // a difference no member shows is the kind's as a whole
  return out.added.length || out.removed.length || out.changed.length || out.optional.length ? out : null;
}

/**
 * A canonical form with each kind named in `names` written by its name only, so that what differs inside it is left out.
 * Worked out once for each part (a part kept once, canon.mjs, gives one part).
 */
const BY_NAME = new WeakMap(); // names -> part -> the part by name
function byName(c, names) {
  if (!c || typeof c !== 'object') return c;
  if (!BY_NAME.has(names)) BY_NAME.set(names, new WeakMap());
  const done = BY_NAME.get(names);
  if (!done.has(c)) done.set(c, settle(byNameOf(c, names))); // settled, as known's are
  return done.get(c);
}
function byNameOf(c, names) {
  if (Array.isArray(c)) return c.map((x) => byName(x, names));
  if (typeof c.name === 'string' && names.has(c.name) && ['obj', 'union', 'and'].includes(c.k)) return { k: 'named', name: c.name };
  return Object.fromEntries(Object.entries(c).map(([k, v]) => [k, byName(v, names)]));
}

/**
 * Whether an item's means differ only inside kinds of its module that changed member by member (`names`, each
 * `<module>.<item>`): what it accepts and hands back are the same once each such kind is written by its name, and every
 * other part is the same. Its users then use those kinds' values, each use judged by the kind's own change.
 */
function onlyInside(b, a, names, conversion = false) {
  if (!names.size || b.kind !== a.kind || (b.message ?? null) !== (a.message ?? null)) return false;
  for (const k of ['bounds', 'instances', 'program']) if (!same(b[k] ?? [], a[k] ?? [])) return false;
  if (!!b.needsThis !== !!a.needsThis || !!b.optional !== !!a.optional || newTypeError(b, a)) return false;
  const known = describedBy(b, a, conversion);
  return same(byName(known(b.accepts, a.accepts) ?? null, names), byName(a.accepts ?? null, names))
    && same(byName(known(b.handsBack, a.handsBack) ?? null, names), byName(a.handsBack ?? null, names));
}

/**
 * Which of a member-level changed item's members a use reaches (build text 5, section 6): a use of the item itself by
 * its whole value (or a use written before the uses file said, which reads as whole) is reached by any change of a
 * member; a read of one member, and a use of a member that is an item of its own (`Rooms.find`, a class's `Quote#total`),
 * only by a change of that member (removed, changed or made optional); a use that only names the item, or holds its
 * value under a name, by none. A class's static members (`Quote.make`) are items of their own, not its instances'.
 */
export function reaches(c, u) {
  const m = c.members;
  const hit = (name) => m.removed.includes(name) || m.changed.includes(name) || m.optional.includes(name);
  if (u.item === c.item) {
    const v = u.value ?? 'whole';
    if (v === 'none') return false;
    if (v === 'member') return typeof u.member === 'string' ? hit(u.member) : true;
    return true;
  }
  const sep = u.item[c.item.length], name = u.item.slice(c.item.length + 1).split(/[.#]/)[0];
  if (c.kind === 'class' && sep !== '#') return false;
  return hit(name);
}

/** A member-level change in a reason's form: each list that is not empty. */
const membersText = (m) => Object.fromEntries(['added', 'removed', 'changed', 'optional', 'through'].filter((k) => m[k]?.length).map((k) => [k, m[k]]));

/**
 * A change of meaning alone (named by ARCH or declared, its means the same) is not told to a module that only hands the
 * value on (build text 5, section 6): one whose every use of the item is a name or a value held under a name (`none`)
 * or the value handed back from an export of its interface code (`handed back`), at least one handed back, with no
 * marked copy of it; and only where a later module that gets the value through it is itself told of the item. Its own
 * code and tests then neither read, compare, format, store nor assert the value: each of those is a use of the value.
 * Decided from the last module to the first: a module whose later receivers are all left untold stays told.
 */
function passedOn(report, telling, hitsOf, indexOf) {
  const meaningOnly = telling.filter((c) => c.found !== 'means' && c.changes.length === 1 && c.changes[0] === 'meaning changed');
  if (!meaningOnly.length) return;
  const toldFor = new Map(); // `${module}|${item}` -> Map(user -> reason)
  for (const t of report.told) for (const r of t.reasons) if (r.item && hitsOf.has(r)) {
    const k = `${r.module}|${r.item}`;
    if (!toldFor.has(k)) toldFor.set(k, new Map());
    toldFor.get(k).set(t.user, r);
  }
  const dropped = new Set();
  for (const c of meaningOnly) {
    const users = toldFor.get(`${c.module}|${c.item}`);
    if (!users) continue;
    for (const user of [...users.keys()].sort((x, y) => indexOf(y) - indexOf(x))) {
      const h = hitsOf.get(users.get(user));
      const handsOn = !h.marked && h.hits.length > 0 && h.hits.every((u) => u.value === 'none' || u.value === 'handed back') && h.hits.some((u) => u.value === 'handed back');
      if (!handsOn) continue;
      const toldLater = [...users.entries()].some(([v, r]) => v !== user && indexOf(v) > indexOf(user) && !dropped.has(r)
        && hitsOf.get(r).hits.some((u) => u.route && u.route !== 'direct' && u.route.via === user));
      if (toldLater) dropped.add(users.get(user));
    }
  }
  if (!dropped.size) return;
  for (const t of report.told) t.reasons = t.reasons.filter((r) => !dropped.has(r));
  report.told = report.told.filter((t) => t.reasons.length);
}

/** A place of a uses file in a reason's form: `<file>:<line>`, then its function or, in a test, its test case's name. */
export const placeText = (w) => `${w.file}${w.line ? `:${w.line}` : ''}${w.test ? ` ${w.test}` : w.in ? ` ${w.in}` : ''}${w.pointer ? ` ${w.pointer}` : ''}`;

/** A reason's places: the first six, then `and N more`, so a notice is never lost for its size (build text 5, section 5). */
function firstPlaces(where) {
  const seen = new Map();
  for (const w of where) seen.set(`${w.file}|${w.line ?? ''}|${w.test ?? ''}|${w.pointer ?? ''}`, w);
  const all = [...seen.values()].sort((x, y) => (x.file < y.file ? -1 : x.file > y.file ? 1 : (x.line ?? 0) - (y.line ?? 0)));
  return [...all.slice(0, PLACES_SHOWN).map(placeText), ...(all.length > PLACES_SHOWN ? [`and ${all.length - PLACES_SHOWN} more`] : [])];
}

/**
 * The changed items of one module between two sides.
 * @param named [{ module?, item, line, found: 'named' | 'declared' }]: the items whose meaning ARCH named or the pull
 *   request declared; one with no module (a pull request that is not a job's) belongs to this module where it has the item
 * @param conversion true where the merged pull request is the module's conversion: describing tells no one even where
 *   the item's code changed; every other change tells
 * @param sameAs [{ module?, item, why }]: the items the pull request records as keeping their domain and range (push
 *   --same); each, where the tool found it changed by its means alone, tells no one
 */
export function changedItems(treeB, treeA, moduleId, { named = [], conversion = false, sameAs = [] } = {}) {
  const mb = treeB.byId.has(moduleId) ? moduleMeans(treeB, moduleId) : { items: {} };
  const ma = treeA.byId.has(moduleId) ? moduleMeans(treeA, moduleId) : { items: {} };
  const out = [];
  const fresh = [];
  for (const item of [...new Set([...Object.keys(mb.items), ...Object.keys(ma.items)])].sort()) {
    const b = mb.items[item], a = ma.items[item];
    // At the module's conversion only describing is no change (compareItem reads it through `known`); an item removed, a
    // bound, a type error, and every other difference of its stated types tell as always.
    if (!a) { out.push({ module: moduleId, item, found: 'means', changes: ['removed'], tells: true, why: null, before: describe(b), after: null }); continue; }
    if (!b) { fresh.push(item); continue; }
    const c = compareItem(b, a, { conversion });
    if (!c) continue;
    const x = { module: moduleId, item, found: 'means', changes: c.parts, tells: true, why: null, words: c.why, ...(c.inPlace ? { inPlace: true } : {}), ...partsThatDiffer(b, a, c.parts) };
    if (c.parts.every((w) => TYPE_WORDS.has(w)) && (b.message ?? null) === (a.message ?? null)) TYPE_ONLY.add(x);
    out.push(x);
  }
  const mine = named.filter((n) => (n.module ? n.module === moduleId : !!(ma.items[n.item] ?? mb.items[n.item])));
  for (const n of mine) {
    const had = out.find((x) => x.item === n.item);
    if (had) {
      if (!had.changes.includes('meaning changed')) had.changes.push('meaning changed');
      had.why = had.why ? `${had.why}; ${n.line}` : n.line;
      had.namedBy = [...new Set([...(had.namedBy ?? []), n.found])];
      had.tells = true;
    } else out.push({ module: moduleId, item: n.item, found: n.found, changes: ['meaning changed'], tells: true, why: n.line, before: { meaning: n.line.split(';')[0].trim() }, after: { meaning: n.line.split(';').slice(1).join(';').trim() } });
  }
  // The insides only (design part 2, section 7): an item the tool found changed whose domain and range the job records
  // as the same tells no one; one ARCH named or the pull request declared still tells.
  for (const x of sameAs.filter((y) => !y.module || y.module === moduleId)) {
    const c = out.find((y) => y.item === x.item && y.found === 'means' && !y.namedBy);
    if (c) { c.tells = false; c.same = x.why; }
  }
  // Member by member (build text 5, section 6): a kind, handle kind or class whose change is its members' says which;
  // a member, or an item of another kind, whose means differ only inside such kinds is told through them.
  const byMeans = (c) => c.found === 'means' && !c.namedBy && c.tells && !c.changes.includes('removed') && mb.items[c.item] && ma.items[c.item];
  const level = out.filter((c) => byMeans(c) && memberChanges(mb.items[c.item], ma.items[c.item], conversion));
  const names = new Set(level.map((c) => `${moduleId}.${c.item}`));
  for (const c of level) {
    const b = mb.items[c.item], a = ma.items[c.item];
    const m = memberChanges(b, a, conversion);
    const others = new Set([...names].filter((x) => x !== `${moduleId}.${c.item}`));
    const shape = (it) => (it.kind === 'handle kind' ? null : it.kind === 'kind' ? (it.handsBack ?? it.accepts) : it.handsBack);
    const sb = shape(b) && describedBy(b, a, conversion)(shape(b), shape(a)), sa = shape(a);
    m.through = m.changed.filter((x) => others.size && same(byName(sb.props[x], others), byName(sa.props[x], others)));
    m.changed = m.changed.filter((x) => !m.through.includes(x));
    c.kind = a.kind;
    c.members = m;
  }
  // A handle kind is written by its name only: a change to one of its methods, an item of its own, is a change of that
  // member of the handle, which its whole value's users hear of too.
  for (const c of out) {
    const h = /^([^.#]+)\.(.+)$/.exec(c.item);
    if (h && c.tells && c.found === 'means' && (ma.items[h[1]] ?? mb.items[h[1]])?.kind === 'handle kind') c.handle = { item: h[1], member: h[2] };
  }
  for (const c of out) {
    if (!byMeans(c) || c.members) continue;
    const b = mb.items[c.item], a = ma.items[c.item];
    if (onlyInside(b, a, names, conversion)) {
      const texts = textsIn([b.accepts, b.handsBack, a.accepts, a.handsBack]);
      c.through = [...names].filter((x) => texts.has(x)).map((x) => x.slice(moduleId.length + 1));
    }
  }
  return { module: moduleId, changed: out, fresh, conversion };
}

/**
 * A new item that changes what a name already used resolves to (design part 2, section 7, "Not a change"): two items of
 * one name now reach a module through its re-exports, or one name is now answered by two modules. Worked out by lookup
 * in the uses files and the providers' own export lists, with no user's code read:
 * - a call by name through the gathered tables of operations (`op:<name>`, a use of type `operation by name` or `table`):
 *   where the provider now answers a name a use resolves to another module, that module's item is a changed item
 *   (`<provider> now answers the same name`), told to the users of that name;
 * - a name a module hands on by `export * from` the provider (its uses file's use of the provider's module object,
 *   `*`, at a line of its export list that is `export *`; and so on through each module that hands that module on so):
 *   where the provider now has an item of a name some uses file reaches through that module, the name may now be
 *   answered twice, or by the provider in place of another, so that name, in that module, is a changed item
 *   (`<provider> <name> now reaches it through a re-export`), told to each use of it through that module.
 * @returns changed items, each { module, item, found: 'means', changes, tells: true, words, resolves? }
 */
export function resolvesAnew(B, A, provider, fresh, order, only = null, held = null) {
  if (!fresh.length) return [];
  const files = new Map(order.map((id) => [id, [usesOf(B, id, only, held?.before), usesOf(A, id, only, held?.after)].filter(Boolean)]));
  const allUses = [...files.entries()].flatMap(([user, fs2]) => fs2.flatMap((f) => f.uses.map((u) => ({ ...u, user }))));
  const out = new Map();
  const add = (c) => { const k = `${c.module}|${c.item}`; if (!out.has(k)) out.set(k, c); };
  for (const n of fresh.filter((x) => /^[a-z]+:/.test(x))) {
    for (const u of allUses) {
      if (u.item !== n || u.provider === provider || !['operation by name', 'table'].includes(u.type)) continue;
      add({ module: u.provider, item: n, found: 'means', changes: [`${provider} now answers the same name`], tells: true, why: null,
        words: `${provider} now answers the ${n.startsWith('op:') ? `operation ${n.slice(3)}` : `name ${n}`} too` });
    }
  }
  // The modules that hand the provider's names on by `export *`, and those that hand those on so, in turn.
  const trees = [A, B];
  const handsOn = new Map(); // module -> the module it hands on, nearest the provider
  const todo = [provider];
  while (todo.length) {
    const p = todo.shift();
    for (const [m, fs2] of files) {
      if (m === provider || handsOn.has(m)) continue;
      const star = fs2.flatMap((f) => f.uses).some((u) => u.provider === p && u.item === '*' && u.type === 'import' && u.where.some((w) => starExportAt(trees, w)));
      if (star) { handsOn.set(m, p); todo.push(m); }
    }
  }
  const plain = fresh.filter((x) => !/[.#:]/.test(x));
  for (const [m] of handsOn) {
    for (const n of plain) {
      const through = allUses.filter((u) => u.user !== m && u.user !== provider && matches(n, u.item) && (u.provider === m || (u.route && u.route !== 'direct' && u.route.via === m)));
      if (!through.length) continue;
      add({ module: m, item: n, found: 'means', changes: [`${provider} ${n} now reaches it through a re-export`], tells: true, why: null, resolves: { via: m },
        words: `${m} hands on every name of ${provider} by export *, and ${provider} now has an item ${n}: what ${n} through ${m} resolves to may change` });
    }
  }
  return [...out.values()];
}

/**
 * The notice for one change.
 * @param before the product before the change (a folder, or loadTree's product)
 * @param after the product after it
 * @param provider the module that changed
 * @param o.named the items whose meaning ARCH named or the pull request declared
 * @param o.filesChanged whether the merge changed the provider's files (a change that only names an item's meaning does not)
 * @param o.conversion whether the merged pull request is the provider's conversion
 * @param o.sameAs the items the pull request records as keeping their domain and range (changedItems)
 * @param o.mayTell where given, the only modules that may be told: those whose conversion may have merged (the owner's
 *   decision A, 27 Nov 2026: a module is not told of any change until its conversion merges). Every other module that
 *   would be told is named in the report's `untold` instead. Each of them counts as cleared (decision B, 12 Dec 2026): one
 *   that only its places naming no module would have told is named in the report's `placesOnly`.
 * @param o.usesOnly where given, the only modules whose uses files are read (usesOf): the rest name none of the changed
 *   modules. A new name answered by gathered tables (`op:`, resolvesAnew) is looked up by item, not by provider, so a provider
 *   with one reads every uses file.
 * @param o.usesHeld where given (store mode), the modules with a set on each side ({ before, after }), as the folders hold
 *   only the files of `usesOnly`. Where the notice reads every uses file all the same (a new name the gathered tables
 *   answer), the report says so (`usesWhole`), for notify to fill every module's set in and read the notice again.
 * @param o.typeCheck false to tell each user of a changed stated type without asking the type checker (typeChecks)
 * @param o.changed where given, the provider's changed items as this process worked them out already for these two products
 *   and the same `named`, `conversion` and `sameAs` (changedItems' own answer, the very object: notices.mjs, which works them
 *   out first for notify's read of the uses); they are not worked out again
 */
export function notice(before, after, provider, { named = [], filesChanged = true, conversion = false, sameAs = [], mayTell = null, usesOnly = null, usesHeld = null, typeCheck = true, changed = null } = {}) {
  loadReader();
  const treeOf = (x) => (typeof x === 'string' ? loadTree(x) : x);
  const B = treeOf(before), A = treeOf(after);
  if (!A.byId.has(provider)) throw new Error(`no such module: ${provider}`);
  const report = { provider, reader: `TypeScript ${readerVersion()}`, conversion, changed: [], fresh: [], told: [], summary: '' };
  const may = mayTell ? new Set(mayTell) : null;
  if (may) report.untold = [];
  const mine = changed ?? timed('changed items worked out', () => changedItems(B, A, provider, { named, conversion, sameAs }));
  const only = usesOnly && !mine.fresh.some((x) => /^[a-z]+:/.test(x)) ? new Set(usesOnly) : null;
  const held = usesHeld && only ? { before: new Set(usesHeld.before || []), after: new Set(usesHeld.after || []) } : null;
  if (usesHeld && usesOnly && !only) report.usesWhole = true;
  const usesAt = (t, id) => usesOf(t, id, only, held ? (t === B ? held.before : held.after) : null);
  report.fresh = mine.fresh;
  report.changed.push(...mine.changed);
  const order = [...new Set([...A.modules.map((m) => m.id), ...B.modules.map((m) => m.id)])];
  const indexOf = (id) => A.byId.get(id)?.index ?? B.byId.get(id)?.index ?? -1;
  // A new item that changes what a name already used resolves to: a lookup in the uses files and the providers' own
  // export lists, with no user's code read.
  report.changed.push(...resolvesAnew(B, A, provider, mine.fresh, order, only, held));
  const telling = report.changed.filter((c) => c.tells);
  // The modules whose changed items are told; and the provider, whose files changed, for those that hear of any change.
  const byModule = new Map();
  for (const c of telling) { if (!byModule.has(c.module)) byModule.set(c.module, []); byModule.get(c.module).push(c); }
  if (filesChanged && !byModule.has(provider)) byModule.set(provider, []);
  const itemsOf = (m) => byModule.get(m).map((c) => c.item);
  // A reason of any change says how many items changed, and carries their list once for each changed module in a told
  // module's reasons, on the first such reason (anychange.mjs): a list in every reason, and its names in every `why`, grew
  // a told module's reasons by (its places) x (the changed items) (civicsmith, notify 2367, 12 Dec 2026: 684 MB).
  const anyChange = (m) => (itemsOf(m).length ? itemsChanged(itemsOf(m).length, m) : `its files changed, though no item's means did`);
  // The changed items a place outside the standard and an order fault hear of (point 3): every one but an item that only
  // accepts more, in place (onlyAcceptsMore). Where a module's every changed item only accepts more, they are told as where no item
  // changed: only a place that reads its files by path or starts its program hears (CONTENT_RULES).
  const heardOf = (m) => byModule.get(m).filter((c) => !onlyAcceptsMore(c)).map((c) => c.item);
  const hitsOf = new Map();
  // A conversion's merge tells no place outside the standard and no module with no uses file of any change to the
  // provider's files (point 3) while no item of the provider changed: its statement that it changes no behaviour stands
  // there as a `same` record stands for an item. A conversion that changes an item tells as any merge. Points 1 and 2
  // still tell; so do mocks and order faults.
  const hearsAny = filesChanged && !(conversion && !itemsOf(provider).length);
  // A kind a module wrote as a copy of an earlier module's kind (S4, a place listing what it `relabels`): a module that
  // reads the copy reads the original through it, and hears of the original's changes (build text 5, section 6, "by
  // any route"), until the copy is written as the original's kind.
  const relabelled = new Map(); // `${module}|${its kind}` -> [{ provider, item }]
  for (const id of order) {
    for (const f of [usesAt(B, id), usesAt(A, id)].filter(Boolean)) {
      for (const o of f.outside) {
        if (o.rule !== 'S4' || typeof o.item !== 'string' || typeof o.relabels?.provider !== 'string' || typeof o.relabels?.item !== 'string') continue;
        const k = `${id}|${o.item}`;
        if (!relabelled.has(k)) relabelled.set(k, []);
        if (!relabelled.get(k).some((r) => r.provider === o.relabels.provider && r.item === o.relabels.item)) relabelled.get(k).push(o.relabels);
      }
    }
  }
  // The transitive import reach of each module, memoized per tree, for resolving a `^` (PROVIDERS) place to the user's
  // own transitive providers (Rule 1). A reach the tool could not fully read no longer widens a `^` place to every
  // earlier module (the owner's Group 1 fold); only an unresolved computed import (a `*` place) does.
  const reachCaches = new Map();
  const reachOfUser = (u) => {
    const reach = new Set();
    for (const t of [A, B].filter((x) => x.byId.has(u))) {
      if (!reachCaches.has(t)) reachCaches.set(t, new Map());
      for (const m of transitiveReach(t, t.byId.get(u), reachCaches.get(t)).reach) reach.add(m);
    }
    return { reach };
  };
  // each told module's reasons first, then, a module at a time in the same order, those the type checker judges (typeChecks)
  const toCheck = [];
  for (const user of order) {
    const before = [...byModule.keys()].filter((m) => indexOf(m) < indexOf(user));
    // An order fault is a use of a later module: the module that holds it may come before the changed one.
    const faultable = [...byModule.keys()].filter((m) => m !== user);
    if (!before.length && !faultable.length) continue;
    const files = [usesAt(B, user), usesAt(A, user)].filter(Boolean);
    // Cleared: its set carries the conversion's mark, or its conversion has merged, whenever that was (the owner's decision
    // B, 12 Dec 2026: a module converted before the mark existed could never get it). `mayTell` names the modules whose
    // conversion may have merged; one of them not converted after all is left untold by notify, as before (`placesOnly`).
    const marked = !!files[0]?.cleared;
    const cleared = marked || !!may?.has(user);
    let unnamed = false; // a place naming no module would have told it, but for its merged conversion
    const reasons = [];
    const listed = new Set();
    const listOf = (m) => { if (itemsOf(m).length && listed.has(m)) return {}; listed.add(m); return { items: itemsOf(m) }; };
    if (!files.length) {
      // No uses file yet (before the module's conversion): told of any change to the files of an earlier module it
      // imports, directly or through a module that re-exports it, reads by path or whose program it starts, whether or
      // not an item changed; and, where the tool cannot tell which modules its files reach, of any change to every
      // earlier module (design part 2, section 7, point 3). Its files are read as text, for what they import.
      const trees = [A, B].filter((t) => t.byId.has(user));
      const reached = trees.map((t) => reachedModules(t, t.byId.get(user)));
      const viaReExport = trees.map((t) => reExportsReached(t, t.byId.get(user), (id) => usesAt(t, id)));
      const how = (m) => [...new Set([...reached.flatMap((r) => r.reached.get(m) ?? []),
        ...viaReExport.flatMap((r) => (r.get(m) ?? []).map((x) => `imports through ${x}, which re-exports`))])];
      const cannot = reached.flatMap((r) => r.cannot);
      const noUsesFile = `${user} has no uses file yet: its whole tests run`;
      for (const m of before.filter((x) => (x === provider ? hearsAny : true) && (how(x).length || cannot.length))) {
        const why = how(m).length ? `${user} has no uses file yet and ${how(m).join(' and ')} ${m}` : `${user} has no uses file yet, and the tool cannot tell which modules it reaches (${cannot[0].why} at ${cannot[0].at})`;
        reasons.push({ module: m, ...listOf(m), found: 'any change', changes: [], why: `${anyChange(m)}; ${why}`, noUsesFile });
      }
      // An order fault read from its imports: a later module it imports, directly or through a module that re-exports
      // it, whose files changed (design part 2, section 7, point 3: each earlier module with an order fault naming it).
      for (const m of faultable.filter((x) => indexOf(x) > indexOf(user) && (x === provider ? filesChanged : byModule.get(x).length))) {
        if (!how(m).length) continue;
        const at = trees.flatMap((t) => importedModules(t, t.byId.get(user)).imported.get(m) ?? []);
        const places = [...new Set(at.map((x) => x.at))];
        reasons.push({ module: m, ...listOf(m), found: 'any change', changes: [], orderFault: `imports ${places[0] ?? m}`,
          why: `${anyChange(m)}; ${user} has no uses file yet and ${how(m).join(' and ')} ${m}, a later module: an order fault names ${m}`,
          places: firstPlaces(at.map((x) => { const [file, line] = x.at.split(':'); return { file, line: Number(line) }; })), noUsesFile });
      }
    } else {
      // The file before and after the change, read as one: each entry once.
      const once = (list) => [...new Map(list.map((x) => [JSON.stringify(x), x])).values()];
      const uses = files.flatMap((f) => f.uses);
      const copies = once(files.flatMap((f) => f.copies));
      const outside = once(files.flatMap((f) => f.outside));
      const faults = once(files.flatMap((f) => f.orderFaults));
      // A test that replaces or mocks a member of the provider is told only when that member's interface actually
      // changed (the owner's Group 1-6 fold, G2), not on any change to the provider's files. A mock of a member whose
      // means did not change is left untold; its drift is caught at the provider's own interface tests and the walks.
      if (filesChanged && before.includes(provider)) {
        const mocks = uses.filter((u) => u.provider === provider && u.type === 'mock'
          && byModule.get(provider).some((c) => matches(c.item, u.item)));
        if (mocks.length) {
          reasons.push({ module: provider, ...listOf(provider), found: 'any change', changes: [], mock: [...new Set(mocks.map((u) => u.item))].join(', '),
            why: `a member a test of ${user} mocks changed: ${[...new Set(mocks.map((u) => u.item))].join(', ')} of ${provider}`,
            places: firstPlaces(mocks.flatMap((u) => u.where)) });
        }
      }
      // A file written with what each use does with a value (build text 2c, `value`); an older one reads as whole.
      const marks = uses.some((u) => typeof u.value === 'string');
      // A `^` (PROVIDERS) place reaches only the user's own transitive providers (Rule 1); where its reach could not be
      // fully read, it is told of any earlier module, as `*`.
      const { reach: userReach } = reachOfUser(user);
      for (const m of before) {
        for (const c of byModule.get(m)) {
          // An item whose means differ only inside kinds that changed member by member is told through those kinds where
          // the user only calls it or names it: the values a call hands back or takes are of a stated kind, each use of
          // them listed where it stands. Any other use of it (its value read, handed on, converted, called through a
          // table) still tells, and so does a file older than those marks.
          // A name that may now resolve otherwise through a module's `export *` (resolvesAnew): each use of it through
          // that module, whichever module it resolved to before.
          if (c.resolves) {
            const via = uses.filter((u) => matches(c.item, u.item) && (u.provider === m || (u.route && u.route !== 'direct' && u.route.via === m)));
            if (!via.length) continue;
            const reason = { module: m, item: c.item, found: c.found, changes: [...c.changes], why: null, route: 'direct', places: firstPlaces(via.flatMap((h) => h.where)) };
            hitsOf.set(reason, { hits: via, marked: 0, user });
            reasons.push(reason);
            continue;
          }
          const hits = uses.filter((u) => u.provider === m && ((matches(c.item, u.item) && (!c.members || reaches(c, u)) && !(c.through && marks && CALLED.has(u.type)))
            || (c.handle && u.item === c.handle.item && (u.value === 'member' ? u.member === c.handle.member : u.value !== 'none'))));
          const marked = copies.filter((x) => x.provider === m && typeof x.item === 'string' && matches(c.item, x.item));
          // the copy's readers: any use of it, whatever member, is a use of the original changed
          const through = hits.length || marked.length ? [] : uses.filter((u) => u.provider !== m && indexOf(u.provider) < indexOf(user)
            && (relabelled.get(`${u.provider}|${u.item.split(/[.#]/)[0]}`) ?? []).some((r) => r.provider === m && (matches(c.item, r.item) || matches(r.item, c.item))));
          if (through.length) {
            const reason = { module: m, item: c.item, found: c.found, ...(c.namedBy ? { namedBy: c.namedBy } : {}), changes: [...c.changes], why: c.why ?? null,
              route: { via: through[0].provider, item: through[0].item.split(/[.#]/)[0] }, copy: `${through[0].provider} ${through[0].item.split(/[.#]/)[0]}`,
              places: firstPlaces(through.flatMap((h) => h.where)), ...(c.before !== undefined ? { before: c.before, after: c.after } : c.cut ? { cut: c.cut } : {}) };
            hitsOf.set(reason, { hits: through, marked: 0, user });
            reasons.push(reason);
            continue;
          }
          if (!hits.length && !marked.length) continue;
          const route = hits.some((h) => h.route === 'direct' || !h.route) || !hits.length ? 'direct' : hits[0].route;
          const reason = { module: m, item: c.item, found: c.found, ...(c.namedBy ? { namedBy: c.namedBy } : {}), changes: [...c.changes], why: c.why ?? null, route,
            ...(c.members ? { members: membersText(c.members) } : {}),
            places: firstPlaces([...hits.flatMap((h) => h.where), ...marked.map((x) => ({ file: x.file, line: x.line, pointer: x.pointer }))]),
            ...(c.before !== undefined ? { before: c.before, after: c.after } : c.cut ? { cut: c.cut } : {}) };
          hitsOf.set(reason, { hits, marked: marked.length, user, c });
          reasons.push(reason);
        }
        // A place outside the standard hears of any change to the files of a module it may refer to, until a job
        // converts it. Where it cannot name the module: `^` (PROVIDERS) reaches only the user's transitive providers
        // (Rule 1), never every earlier module — the owner's Group 1 fold: "an outside-standard place reaches only its
        // module's transitive providers, not every earlier module; `mayRefer: '*'` only for an unresolved computed
        // import". So only `*` (an unresolved computed import), or no `mayRefer`, reaches every earlier module (design
        // part 2, section 7, rule 2 for the tool); a `^` place that cannot read its full reach (e.g. a test spawns the
        // module's own program or imports a built output/data file/itself) still reaches only the providers it could
        // read, not every earlier module (civicsmith court-citations, 2 Dec 2026). One whose `mayRefer` is empty refers
        // to no other module, nor does an R14 place (placeMayRefer), in a file of any tool's writing.
        if (m === provider ? hearsAny : true) {
          for (const o of outside) {
            // Only where an item of the provider changed (the owner's "Decision: point 3 only on an interface change", 7 Dec
            // 2026), save a place that reads the provider's files by path (S5) or starts its program (S6): those depend on
            // the files' content, so they still hear of any change to them.
            // An item that only accepts more is no such change (the owner's decision of 10 Dec 2026; heardOf).
            if (!heardOf(m).length && !CONTENT_RULES.has(o.rule)) continue;
            const may = placeMayRefer(o);
            // Once its conversion has cleared the module's places (`cleared`, above), a place naming no module tells no one
            // (the owner's decision 2-C phased per module, 7 Dec 2026); before, `^` and `*` reach as below.
            const providersPlace = !cleared && may.includes(PROVIDERS);
            const anyEarlier = !cleared && may.includes('*');
            if (!anyEarlier && !may.includes(m) && !(providersPlace && userReach.has(m))) {
              if (cleared && !marked && (may.includes('*') || (may.includes(PROVIDERS) && userReach.has(m)))) unnamed = true;
              continue;
            }
            reasons.push({ module: m, ...listOf(m), found: 'any change', changes: [], outside: `${o.rule ?? 'outside'} ${o.file}:${o.line ?? ''}`,
              why: `${anyChange(m)}; a place outside the coding standard that may refer to ${anyEarlier ? 'any earlier module' : providersPlace ? `${m}, a module it imports` : may.join(', ')}`,
              places: firstPlaces([{ file: o.file, line: o.line, ...(o.tests?.length ? { test: o.tests.join('; ') } : {}) }]) });
          }
        }
      }
      // An order fault is a place outside the standard: the module that holds it hears of any change to the files of the
      // module it names, whether or not an item changed, until it is converted (design part 2, section 7).
      for (const m of faultable) {
        // an interface change only (the owner's decision, 7 Dec 2026), and not one that only accepts more (10 Dec 2026)
        if (!(m === provider ? filesChanged : byModule.get(m).length) || !heardOf(m).length) continue;
        for (const f of faults) {
          const names = typeof f === 'string' ? [f] : [f.provider, f.module, ...(Array.isArray(f.mayRefer) ? f.mayRefer : [])].filter(Boolean);
          if (!names.includes(m)) continue;
          reasons.push({ module: m, ...listOf(m), found: 'any change', changes: [], orderFault: `${f.rule ?? 'order'} ${f.file ?? ''}:${f.line ?? ''}`,
            why: `${anyChange(m)}; an order fault names ${m}`, places: f.file ? firstPlaces([{ file: f.file, line: f.line }]) : [] });
        }
      }
    }
    if (!reasons.length) { if (unnamed) (report.placesOnly ??= []).push(user); continue; }
    // A module whose conversion has not merged is told of nothing; its conversion works on the newest code.
    if (may && !may.has(user)) { report.untold.push(user); continue; }
    toCheck.push({ user, reasons });
  }
  // a line for a watcher of a timed run (times.mjs), before the type check, which says nothing while it runs
  const checked = typeCheck ? toCheck.filter((x) => typedOf(x.reasons, hitsOf).length).length : 0;
  if (checked) note(`checking ${checked} module(s)' uses against the changed types of ${provider} …`);
  for (const { user, reasons } of toCheck) {
    if (typeCheck) typeChecks(report, B, A, user, reasons, hitsOf);
    if (reasons.length) report.told.push({ user, reasons });
  }
  passedOn(report, telling, hitsOf, indexOf);
  report.summary = noticeSummary(report);
  return report;
}

/**
 * A changed stated type tells a user only where the user's own uses no longer type-check against it (the owner's
 * decision 1 of 7 December 2026; design part 2, section 7, "What changes"). For each of a user's reasons whose item
 * changed in its stated types alone (TYPE_ONLY), found by its means and neither named nor declared, through uses the
 * checker judges (not UNCHECKED, nor a copy), the user's files, code and tests, are checked on the side after the change
 * (the merged result): the reason stays where a type error the user's files did not have before stands at one of its
 * places, or anywhere in a file that holds one, or in a file of the user that holds no place of any such reason (a
 * value may carry the new type there); otherwise it is dropped, and the report's `stillTypeChecks` says so. Where the
 * checker cannot be run, every reason stays. Edits `reasons` in place.
 */
const typedOf = (reasons, hitsOf) => reasons.filter((r) => {
  const h = hitsOf.get(r);
  return h?.c && TYPE_ONLY.has(h.c) && h.c.found === 'means' && !h.c.namedBy && !r.copy && !h.marked && h.hits.length
    && h.hits.every((u) => !UNCHECKED.has(u.type) && u.where.length && u.where.every((w) => typeof w.file === 'string' && w.file));
});
function typeChecks(report, B, A, user, reasons, hitsOf) {
  const typed = typedOf(reasons, hitsOf);
  if (!typed.length) return;
  let fresh;
  try { fresh = newTypeErrors(B, A, user); } catch { return; }
  const where = (r) => hitsOf.get(r).hits.flatMap((u) => u.where);
  const held = new Set(typed.flatMap((r) => where(r).map((w) => w.file)));
  const loose = fresh.filter((e) => !held.has(e.file));
  const dropped = new Set();
  for (const r of typed) {
    const ws = where(r);
    const at = new Set(ws.map((w) => `${w.file}:${w.line}`)), files = new Set(ws.map((w) => w.file));
    const e = fresh.find((x) => at.has(`${x.file}:${x.line}`)) ?? fresh.find((x) => files.has(x.file)) ?? loose[0];
    if (e) r.typeError = `${e.file}:${e.line} ${e.text}`.slice(0, SLOT_TYPE_SHOWN);
    else dropped.add(r);
  }
  if (!dropped.size) return;
  report.stillTypeChecks ??= [];
  for (const r of dropped) report.stillTypeChecks.push({ user, module: r.module, item: r.item, changes: [...r.changes], places: r.places });
  const kept = reasons.filter((r) => !dropped.has(r));
  reasons.splice(0, reasons.length, ...kept);
}

/** A notice's summary line, from its changed items, its told modules and those left untold as not yet converted. */
export function noticeSummary(report) {
  const telling = report.changed.filter((c) => c.tells);
  const untold = (report.untold?.length ? ` ${report.untold.length} module(s) not yet converted left untold.` : '')
    + (report.placesOnly?.length ? ` ${report.placesOnly.length} converted module(s) not told: only place(s) naming no module reach it.` : '')
    + (report.stillTypeChecks?.length ? ` ${new Set(report.stillTypeChecks.map((x) => x.user)).size} module(s) not told of ${report.stillTypeChecks.length} changed type(s) their uses still type-check against.` : '');
  return (telling.length ? `${telling.length} item${telling.length === 1 ? '' : 's'} changed in a way that tells; ${report.told.length} module(s) told.`
    : `${report.changed.length ? 'No changed item tells anyone (each one the pull request records as keeping its domain and range)' : report.conversion ? `${report.provider}'s conversion: no item's means changed, describing aside` : 'No item\'s means changed'}; ${report.told.length ? `${report.told.length} module(s) that hear of any change told.` : 'nobody is told.'}`) + untold;
}

/**
 * A line for people longer than this is cut, its length said: a product's expanded forms can pass the language's longest
 * string when joined (civicsmith's `actions`, 9 Dec 2026, in a listing; 10 Dec, a notice's `means` of many large kinds), and
 * no reader reads a line that long. What is cut is only the text; the data it was written from is unchanged.
 */
export const LINE_MAX = 20000;
export const cutLine = (s) => (s.length <= LINE_MAX ? s : `${s.slice(0, LINE_MAX)} … (cut: ${s.length} characters in all)`);
/**
 * The most reasons that name no one item (a place outside the standard, an order fault) printed under one told module; the
 * rest are counted. A reason that names an item is always printed. Every reason is held whole where the notice is recorded
 * (the store, or the comments), and `related <pr> --reasons` prints a job's every reason: a printout of one told module's
 * thousands of places is read by no one (civicsmith, notify 2367, 12 Dec 2026: 410 MB printed).
 */
export const REASONS_SHOWN = 20;

/**
 * Writes a notice for people (build text 2b, section 6), as lines, each cut at LINE_MAX characters (notify logs them one by
 * one). The changed items are printed once, in the lines of what changed; under a told module no reason prints their list
 * (whyShown), and of its reasons that name no one item the first REASONS_SHOWN are printed and the rest counted.
 */
export function noticeTextLines(r) {
  const L = [`Notice for a change to ${r.provider} (${r.reader})`, r.summary];
  for (const c of r.changed) {
    L.push(`  ${c.module} ${c.item}: ${c.changes.join(', ')} [found by ${[c.found, ...(c.namedBy ?? [])].map((f) => FOUND[f] ?? f).join(', ')}] -> tells ${!c.tells ? 'no one' : c.through ? `its users through ${c.through.join(', ')}` : c.members ? 'the users its members reach' : 'its users'}`);
    if (c.words) L.push(`      means: ${c.words}`);
    if (c.members) L.push(`      members: ${Object.entries(membersText(c.members)).map(([k, v]) => `${k} ${v.join(', ')}`).join('; ')}`);
    if (c.why) L.push(`      meaning: ${c.why}`);
    if (c.same) L.push(`      the same domain and range, as the pull request records: ${c.same}`);
  }
  for (const t of r.told) {
    L.push(`  TOLD ${t.user}`);
    let unnamed = 0;
    for (const x of t.reasons) {
      if (!x.item && (unnamed += 1) > REASONS_SHOWN) continue;
      const at = (x.places ?? []).join(', ');
      if (x.item) L.push(`      uses ${x.module} ${x.item}${x.copy ? ` through ${x.copy}, a copy of it` : ''} (${x.changes.join(', ')}; found by ${[x.found, ...(x.namedBy ?? [])].map((f) => FOUND[f] ?? f).join(', ')}) at ${at || 'no place named'}`);
      else L.push(`      ${x.outside ? `outside the standard, ${x.outside}` : x.orderFault ? `order fault, ${x.orderFault}` : x.mock ? `a mock of ${x.mock}` : x.package ? `package ${x.package}` : 'no uses file'}: ${whyShown(x)}`);
      if (x.typeError) L.push(`        the type checker now finds: ${x.typeError}`);
    }
    if (unnamed > REASONS_SHOWN) L.push(`      and ${unnamed - REASONS_SHOWN} more reason(s) that name no one item, held with the notice and not printed`);
  }
  for (const s of r.stillTypeChecks ?? []) L.push(`  NOT TOLD ${s.user} of ${s.module} ${s.item} (${s.changes.join(', ')}): its uses still type-check, at ${(s.places ?? []).join(', ') || 'no place named'}`);
  return L.map(cutLine);
}

/** A notice for people as one text (noticeTextLines). */
export const noticeText = (r) => noticeTextLines(r).join('\n');
