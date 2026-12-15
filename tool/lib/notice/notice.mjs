// The notice (design part 2, section 7; build text 1b, command 11; build text 5, sections 5 and 6): given the product
// before and after a change to one module, which of its items changed, and who is told and why.
//
// What changed: each item's means (means.mjs), worked out on both sides with the same tool and settings, and compared;
// every item whose means differs, or that is removed, is a changed item. Only a change to the interface of an item the
// provider already offers tells (requirement 24 of the owner's reference document; his words of 14 December 2026): what
// it accepts and hands back, expanded, with the parts that are type facts (its sort, a member that may be missing, plain
// data or an instance, its object as `this`, a message's channel; for a program it starts, the program's start arguments
// and the streams it writes out), and its bound lines: a part removed, narrowed, or with a required member added. Its
// implementation tells no one: a type error in its code included, and errors that can leave it, other channels, settings
// and files it reads or writes, arguments it writes into, and a constant's value within its type. An addition tells no one
// (isAddition): what it accepts now takes more (an optional parameter or member added, a kind widened), or it hands back
// more members, or a kind gains a member that is optional. The same thing written differently tells no one: where the
// written forms differ the type checker is asked whether the two declarations are the same (makeSame). A new item tells
// no one, unless it changes what a name already used resolves to (resolvesAnew). Describing an item (a part read as any
// value, with no stated type or a stated `unknown`, now stated narrower) is no change where the item's code is unchanged
// or the merge is the module's conversion. Added to these: the items whose meaning ARCH names in the work it placed, and
// the pull request declares (`named`): a name or a declaration may add a changed item, never remove one; and taken off:
// an item the tool found changed that the pull request records as keeping its domain and range (`sameAs`). No told
// module is type-checked to spare it: a module that uses the changed part is told, and its tests decide.
//
// Who is told, here (notice, read by today's notify until the store's merge step replaces it; the store's matcher is
// service/src/store/told.mjs): a lookup in the later modules' uses files. Each module whose uses name a changed item or a
// member of a changed type (by its provider and name, whatever the route), or holds a marked copy of one, or reads a kind
// an earlier module relabelled as its own from a changed kind (an S4 place that lists what it `relabels`); where a kind,
// handle kind or class changed member by member, only the uses that change reaches, and an item whose means differ only
// inside such kinds is told through them; a change of meaning alone is not told to a module that only hands the value
// back to a later module that is told; and, where an item of the provider changed, each module with a place outside the
// standard whose `mayRefer` names the provider, a test that replaces or mocks a changed member (a use of type `mock`) and
// each module with an order fault naming it. A place reading the provider's files by path or starting its program hears
// of any change to its files. A place that names no module (`^`, `*`, or none) tells no one, and a module with no uses
// file is told of nothing (requirement 23: a missed use is fixed in the uses records, never by telling more modules). A
// package's or the host's version bump tells no one.
import fs from 'node:fs';
import path from 'node:path';
import { loadTree } from './model.mjs';
import { loadReader, makeStandardProgram, readerVersion } from './ts.mjs';
import { moduleMeans, meansSideOf, MEANS_SIDE } from './means.mjs';
import { anyPart, FORM_TEXT_MAX, formKey, formSize, render, same, settle, standsIn, textsIn } from './canon.mjs';
import { fitReason } from '../noticecomments.mjs';
import { itemsChanged, whyShown } from './anychange.mjs';
import { placeMayRefer, readUses, starExportAt, usesPath } from '../usesfile.mjs';
import { timed } from '../times.mjs';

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
  for (const k of ['throws', 'instances', 'writesArguments', 'channels', 'program']) if (it[k]?.length) d[k] = it[k];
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
 * Compares the means of one item before and after: the parts that differ and tell, each with its word, and the one-line
 * why. Only its stated types and bounds tell (the owner's decision of 26 November); a type error in its code is its
 * implementation and tells no one, and an addition to its interface tells no one (isAddition; the owner's design of 14
 * December 2026). The words `accepts more` and `cannot stand in` only say which, as the written forms show it. Returns null
 * where nothing that tells differs.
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
  if (pb && pa && (ba?.k === 'overloads' || a.accepts?.k === 'overloads') && pb.length < pa.length && pb.every((x, i) => pa[i] === x)) differ('accepts more', render(ba), render(a.accepts));
  else {
    if (!same(ba ?? null, a.accepts ?? null) && !isSame?.('accepts')) differ(!standsIn(ba ?? null, a.accepts ?? null) ? 'cannot stand in' : dropsMember(ba, a.accepts) ? 'no longer takes a member' : 'accepts more', ba, a.accepts, (u) => (u ? render(u) : 'nothing'));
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
  if (!parts.length || isAddition(b, a, parts, bh, conversion)) return null;
  return { parts, why: whys.join('; ') };
}

/**
 * Whether a change is an addition to the item's interface alone, which tells no one (the owner's design of 14 December
 * 2026): every word is `accepts more` or `hands back differently`, the message channel the same, and what it hands back,
 * where it differs, is what it was with members added: for a kind or class, only members that are optional (one required
 * makes a value a user builds invalid); for any other item, members added to the plain objects it hands back (addsOnly). `bh` is what it handed back before, as compareItem reads it.
 */
function isAddition(b, a, parts, bh, conversion) {
  if (!parts.every((w) => w === 'accepts more' || w === 'hands back differently') || (b.message ?? null) !== (a.message ?? null)) return false;
  if (!parts.includes('hands back differently')) return true;
  if (MEMBERED.has(a.kind)) { const m = memberLevel(b, a, conversion); return !!m && m.free.length > 0 && !m.added.length && !m.removed.length && !m.changed.length && !m.optional.length; }
  return addsOnly(bh, a.handsBack);
}

/**
 * Whether written form `a` is `b` with members added to its plain objects, at any depth of a union, list or promise, and
 * nothing else; with `optional`, only members that are optional (a value of the kind a user builds stays valid).
 */
function addsOnly(b, a, optional = false) {
  if (sameOr(b, a)) return true;
  if (!b || !a || b.k !== a.k) return false;
  if (b.k === 'obj') {
    return !!b.props && !!a.props && b.name === a.name && sameOr(b.index, a.index) && sameOr(b.calls, a.calls)
      && Object.entries(b.props).every(([x, p]) => { const q = a.props[x]; return !!q && !!p.opt === !!q.opt && !!p.ro === !!q.ro && addsOnly(p.t, q.t, optional); })
      && (!optional || Object.entries(a.props).every(([x, q]) => !!b.props[x] || !!q.opt));
  }
  if (b.k === 'union') return Array.isArray(b.of) && Array.isArray(a.of) && b.of.length === a.of.length && b.of.every((x, i) => addsOnly(x, a.of[i], optional));
  if (b.k === 'arr' || b.k === 'promise') return !!b.ro === !!a.ro && addsOnly(b.of, a.of, optional);
  return false;
}

/**
 * Whether what is accepted, `nu`, no longer has a member an object of `old` had, at any depth of its parameters, lists,
 * unions and objects: a caller's object written in place with that member is then refused. Accepting more otherwise (a
 * member made optional, a union widened, an optional parameter or member added) drops none.
 */
function dropsMember(old, nu) {
  if (!old || !nu || typeof old !== 'object' || typeof nu !== 'object' || old.k !== nu.k || same(old, nu)) return false;
  if (old.k === 'obj') return !!old.props && !!nu.props && Object.entries(old.props).some(([x, p]) => (nu.props[x] ? dropsMember(p.t, nu.props[x].t) : !nu.index));
  if (old.k === 'params' || old.k === 'tuple') return Array.isArray(old.items) && Array.isArray(nu.items) && old.items.some((x, i) => nu.items[i] && dropsMember(x.t, nu.items[i].t));
  if (old.k === 'union' || old.k === 'overloads') return Array.isArray(old.of) && Array.isArray(nu.of) && old.of.length === nu.of.length && old.of.some((x, i) => dropsMember(x, nu.of[i]));
  if (old.k === 'arr' || old.k === 'promise') return dropsMember(old.of, nu.of);
  if (old.k === 'fn') return dropsMember({ k: 'params', items: old.params }, { k: 'params', items: nu.params });
  return false;
}

/** A class's method that now accepts more and hands back what it did, or more: an addition, as its own item is (isAddition). */
const takesMore = (b, a) => b?.k === 'fn' && a?.k === 'fn' && sameOr(b.tparams, a.tparams) && standsIn({ k: 'params', items: b.params }, { k: 'params', items: a.params }) && !dropsMember(b, a) && addsOnly(b.ret, a.ret);

/**
 * The parts of the means (describe's fields) that each word of a change names (compareItem; build text 2b, section 6).
 * Errors, channels, arguments written into and a constant's value within its type are listed but tell no one, so no
 * word names them (the owner's decision of 26 November).
 */
const PARTS_OF = {
  'kind changed': ['kind'], 'accepts more': ['accepts'], 'cannot stand in': ['accepts'], 'hands back differently': ['handsBack', 'message', 'value'],
  'may now be missing': ['optional'], 'bound changed': ['bounds'],
  'no longer takes a member': ['accepts'],
  'plain data or instance changed': ['instances'], 'the program it starts changed': ['program'], 'now needs its object as this': ['needsThis'], 'no longer needs its object as this': ['needsThis'],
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

/**
 * Whether a changed item only accepts more: never, under requirement 24, as an addition is no change (isAddition). Kept only
 * so that tool/lib/preflight.mjs, which imports it and which the store's build replaces, still loads; nothing else reads it.
 */
export const onlyAcceptsMore = () => false;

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
 * means changed, or where only members were added that no existing use can find wrong (an addition, isAddition). A
 * handle kind's members are items of their own: here only their names count (a method added is one a user's own value of
 * the kind lacks, so it tells). A class's
 * members here are its instances' (its static members are items of their own). `added` holds only members added as
 * required.
 */
export function memberChanges(b, a, conversion = false) {
  const m = memberLevel(b, a, conversion);
  if (!m || !(m.added.length || m.removed.length || m.changed.length || m.optional.length)) return null;
  const { free, ...out } = m;
  return out;
}
/** memberChanges' lists, with `free` the members added that are no change (optional); null where the change is not member by member. */
function memberLevel(b, a, conversion) {
  if (!b || !a || b.kind !== a.kind || !MEMBERED.has(a.kind) || (b.message ?? null) !== (a.message ?? null)) return null;
  for (const k of ['bounds', 'instances', 'program']) if (!same(b[k] ?? [], a[k] ?? [])) return null;
  if (!!b.needsThis !== !!a.needsThis || !!b.optional !== !!a.optional) return null;
  const out = { added: [], removed: [], changed: [], optional: [], free: [] };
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
    if (!pb) (pa.opt ? out.free : out.added).push(name);
    else if (!pa) out.removed.push(name);
    else if (!same(pb, pa)) (pa.opt && !pb.opt ? out.optional : !!pa.opt === !!pb.opt && !!pa.ro === !!pb.ro && (addsOnly(pb.t, pa.t, true) || (a.kind === 'class' && takesMore(pb.t, pa.t))) ? out.free : out.changed).push(name);
  }
  // a difference no member shows is the kind's as a whole
  return out.added.length || out.removed.length || out.changed.length || out.optional.length || out.free.length ? out : null;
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
  if (!!b.needsThis !== !!a.needsThis || !!b.optional !== !!a.optional) return false;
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
    // bound, and every other change to its interface tell as always.
    if (!a) { out.push({ module: moduleId, item, found: 'means', changes: ['removed'], tells: true, why: null, before: describe(b), after: null }); continue; }
    if (!b) { fresh.push(item); continue; }
    const c = compareItem(b, a, { conversion });
    if (!c) continue;
    out.push({ module: moduleId, item, found: 'means', changes: c.parts, tells: true, why: null, words: c.why, ...partsThatDiffer(b, a, c.parts) });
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
 *   would be told is named in the report's `untold` instead.
 * @param o.usesOnly where given, the only modules whose uses files are read (usesOf): the rest name none of the changed
 *   modules. A new name answered by gathered tables (`op:`, resolvesAnew) is looked up by item, not by provider, so a provider
 *   with one reads every uses file.
 * @param o.usesHeld where given (store mode), the modules with a set on each side ({ before, after }), as the folders hold
 *   only the files of `usesOnly`. Where the notice reads every uses file all the same (a new name the gathered tables
 *   answer), the report says so (`usesWhole`), for notify to fill every module's set in and read the notice again.
 * @param o.changed where given, the provider's changed items as this process worked them out already for these two products
 *   and the same `named`, `conversion` and `sameAs` (changedItems' own answer, the very object: notices.mjs, which works them
 *   out first for notify's read of the uses); they are not worked out again
 */
export function notice(before, after, provider, { named = [], filesChanged = true, conversion = false, sameAs = [], mayTell = null, usesOnly = null, usesHeld = null, changed = null } = {}) {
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
  // The changed items a place outside the standard and an order fault hear of (point 3): every one but an item whose only
  // change asks less of what it took (a member dropped). Where there is none, only a place that reads the module's files by
  // path or starts its program hears (CONTENT_RULES).
  const heardOf = (m) => byModule.get(m).filter((c) => !c.changes.every((w) => w === 'no longer takes a member')).map((c) => c.item);
  const hitsOf = new Map();
  // A conversion's merge tells no place outside the standard of any change to the provider's files (point 3) while no item of the provider changed: its statement that it changes no behaviour stands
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
  for (const user of order) {
    const before = [...byModule.keys()].filter((m) => indexOf(m) < indexOf(user));
    // An order fault is a use of a later module: the module that holds it may come before the changed one.
    const faultable = [...byModule.keys()].filter((m) => m !== user);
    if (!before.length && !faultable.length) continue;
    const files = [usesAt(B, user), usesAt(A, user)].filter(Boolean);
    // A module with no uses file is told of nothing (requirement 23: a missed use is fixed in the uses records, never by
    // telling more modules); its uses are read from its code as every module's are.
    if (!files.length) continue;
    const reasons = [];
    const listed = new Set();
    const listOf = (m) => { if (itemsOf(m).length && listed.has(m)) return {}; listed.add(m); return { items: itemsOf(m) }; };
    {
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
        // A place outside the standard hears of a change to the files of a module it names. One that names none (`^`, `*`,
        // or none) tells no one (requirement 23; the owner's ruling of 14 Dec 2026): a break through it is caught by tests.
        if (m === provider ? hearsAny : true) {
          for (const o of outside) {
            // Only where an item of the provider changed (the owner's "Decision: point 3 only on an interface change", 7 Dec
            // 2026), save a place that reads the provider's files by path (S5) or starts its program (S6): those depend on
            // the files' content, so they still hear of any change to them.
            if (!heardOf(m).length && !CONTENT_RULES.has(o.rule)) continue;
            const may = placeMayRefer(o);
            if (!may.includes(m)) continue;
            reasons.push({ module: m, ...listOf(m), found: 'any change', changes: [], outside: `${o.rule ?? 'outside'} ${o.file}:${o.line ?? ''}`,
              why: `${anyChange(m)}; a place outside the coding standard that may refer to ${may.join(', ')}`,
              places: firstPlaces([{ file: o.file, line: o.line, ...(o.tests?.length ? { test: o.tests.join('; ') } : {}) }]) });
          }
        }
      }
      // An order fault is a place outside the standard: the module that holds it hears of any change to the files of the
      // module it names, whether or not an item changed, until it is converted (design part 2, section 7).
      for (const m of faultable) {
        // an interface change only (the owner's decision, 7 Dec 2026), and not one that only asks less (heardOf)
        if (!(m === provider ? filesChanged : byModule.get(m).length) || !heardOf(m).length) continue;
        for (const f of faults) {
          const names = typeof f === 'string' ? [f] : [f.provider, f.module, ...(Array.isArray(f.mayRefer) ? f.mayRefer : [])].filter(Boolean);
          if (!names.includes(m)) continue;
          reasons.push({ module: m, ...listOf(m), found: 'any change', changes: [], orderFault: `${f.rule ?? 'order'} ${f.file ?? ''}:${f.line ?? ''}`,
            why: `${anyChange(m)}; an order fault names ${m}`, places: f.file ? firstPlaces([{ file: f.file, line: f.line }]) : [] });
        }
      }
    }
    if (!reasons.length) continue;
    // A module whose conversion has not merged is told of nothing; its conversion works on the newest code.
    if (may && !may.has(user)) { report.untold.push(user); continue; }
    report.told.push({ user, reasons });
  }
  passedOn(report, telling, hitsOf, indexOf);
  report.summary = noticeSummary(report);
  return report;
}

/** A notice's summary line, from its changed items, its told modules and those left untold as not yet converted. */
export function noticeSummary(report) {
  const telling = report.changed.filter((c) => c.tells);
  const untold = report.untold?.length ? ` ${report.untold.length} module(s) not yet converted left untold.` : '';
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
    }
    if (unnamed > REASONS_SHOWN) L.push(`      and ${unnamed - REASONS_SHOWN} more reason(s) that name no one item, held with the notice and not printed`);
  }
  return L.map(cutLine);
}

/** A notice for people as one text (noticeTextLines). */
export const noticeText = (r) => noticeTextLines(r).join('\n');
