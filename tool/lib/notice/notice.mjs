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
// no one. Describing an item (a part read as any
// value, with no stated type or a stated `unknown`, now stated narrower) is no change where the item's code is unchanged
// or the merge is the module's conversion. Added to these: the items whose meaning ARCH names in the work it placed, and
// the pull request declares (`named`): a name or a declaration may add a changed item, never remove one; and taken off:
// an item the tool found changed that the pull request records as keeping its domain and range (`sameAs`). No told
// module is type-checked to spare it: a module that uses the changed part is told, and its tests decide.
//
// Who is told is found by the store, at the merge, from the uses rows (service/src/store/told.mjs), against the changed
// parts the tool works out from this file's changedItems (tool/lib/mergeread.mjs).
import path from 'node:path';
import { makeStandardProgram } from './ts.mjs';
import { moduleMeans, meansSideOf, MEANS_SIDE } from './means.mjs';
import { anyPart, FORM_TEXT_MAX, formKey, formSize, render, same, settle, standsIn, textsIn } from './canon.mjs';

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
  // A change that only asks less of what it took (a member dropped), with what it hands back otherwise only added to: the
  // addition is no change (requirement 24), so its word is left out and the change keeps the one word of asking less
  // (design part 2, section 7, point 3; mergeread.mjs changedParts marks such an item asksLess).
  const hb = parts.indexOf('hands back differently');
  if (hb >= 0 && parts.every((w, i) => i === hb || w === 'no longer takes a member') && parts.length > 1
    && (b.message ?? null) === (a.message ?? null) && addsOnly(bh, a.handsBack, MEMBERED.has(a.kind))) {
    parts.splice(hb, 1);
    whys.splice(hb, 1);
  }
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
    out.push({ module: moduleId, item, found: 'means', changes: c.parts, tells: true, why: null, words: c.why });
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
 * A line for people longer than this is cut, its length said: a product's expanded forms can pass the language's longest
 * string when joined (civicsmith's `actions`, 9 Dec 2026, in a listing; 10 Dec, a notice's `means` of many large kinds), and
 * no reader reads a line that long. What is cut is only the text; the data it was written from is unchanged.
 */
export const LINE_MAX = 20000;
export const cutLine = (s) => (s.length <= LINE_MAX ? s : `${s.slice(0, LINE_MAX)} … (cut: ${s.length} characters in all)`);
