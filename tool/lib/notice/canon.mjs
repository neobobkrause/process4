// The canonical form of a kind: a plain tree that two readings can compare field by field.
//
// Decided here (not settled by the method):
// - A kind of plain data is written out in full wherever it appears, so a change to it shows in every entry that
//   accepts or hands it back.
// - A kind whose members include operations (a "handle", such as the object a factory hands out) is written by
//   its name only; each of its members is an entry of its own. So a change to one method tells the users of that
//   method, not every user of the factory.
// - A kind that still mentions a type parameter (generic code, such as the door) is written as TypeScript prints it.
// - A kind written by its name in the product keeps its name beside its shape (the means, design part 2, section 7: "its
//   stated types, expanded through every type they name", names kept, since a user may write the name); a cycle is cut
//   at a name. A user that writes a name uses the kind's own entry, so where two forms differ only in a name, the
//   comparison asks the checker, which finds them the same (notice.mjs, makeSame). A kind joined with & to a plain
//   value (a named kind for a meaningful value, `number & {...}`) keeps every part. A field stated read-only says so.
import { createHash } from 'node:crypto';
import { ts, typeText } from './ts.mjs';

const P = (n) => ({ k: 'prim', n });

// A form written out in full can be far larger than the parts it is made of: a kind whose members name other kinds, each
// with members naming further kinds, repeats the same parts on every path down (civicsmith, 7-8 Dec 2026: three
// providers' kinds made text past the largest the machine can hold, and `ready`, `listing` and the former `notify` stopped with
// "Invalid string length"). The parts are kept once (keep, below); what follows compares, orders and writes forms
// through those parts, never through the whole text. A part kept is never changed, so what is worked out for it is kept.
const KEPT = new WeakSet(); // the parts keep has kept
const isObj = (v) => !!v && typeof v === 'object';
/**
 * Marks a form made outside makeCanon as kept: one read back from a record (iface.mjs), or made from kept parts (notice.mjs
 * known, byName). Such a form, never changed after, otherwise has its size and fingerprint worked out again along every path
 * that reaches a shared part, which grows as the number of paths (civicsmith, 10 Dec 2026: three kinds a level to fourteen
 * levels). Each part is looked at once; a part kept already, and so its own parts, is not walked again.
 */
export function settle(c, seen = new Set()) {
  if (!isObj(c) || KEPT.has(c) || seen.has(c)) return c;
  seen.add(c);
  for (const v of Object.values(c)) settle(v, seen);
  KEPT.add(c);
  return c;
}
const fpOf = new WeakMap();
const sizeOf = new WeakMap();
/** A form's fingerprint: equal exactly where the two forms' full JSON texts are equal, worked out part by part. */
export function fingerprint(c) {
  if (!isObj(c)) return JSON.stringify(c) ?? 'undefined';
  if (fpOf.has(c)) return fpOf.get(c);
  const own = JSON.stringify(c, (k, v) => (v !== c && isObj(v) ? `\u0000${fingerprint(v)}` : v));
  const f = createHash('sha1').update(own).digest('hex');
  if (KEPT.has(c)) fpOf.set(c, f);
  return f;
}
/** About how long a form's full JSON text is, worked out part by part (exact enough to choose how to write it). */
export function formSize(c) {
  if (!isObj(c)) return (JSON.stringify(c) ?? '').length;
  if (sizeOf.has(c)) return sizeOf.get(c);
  let parts = 0;
  const own = JSON.stringify(c, (k, v) => { if (v !== c && isObj(v)) { parts += formSize(v); return 0; } return v; }).length;
  const n = own + parts;
  if (KEPT.has(c)) sizeOf.set(c, n);
  return n;
}
/** Above this many characters a form is ordered by its fingerprint and written by its name: below it, as it always was. */
export const FORM_TEXT_MAX = 1 << 16;
/**
 * What a form is ordered and kept once by: its JSON text, as always, where that is short; else its fingerprint, placed
 * after every text (two equal forms are the same size, so they always get the same kind of key).
 */
export const formKey = (c) => (formSize(c) <= FORM_TEXT_MAX ? JSON.stringify(c) : `\uffff${fingerprint(c)}`);
/** Whether any part of a form, or its parts' parts, passes `test` (each part looked at once). */
export function anyPart(c, test, seen = new Set()) {
  if (!isObj(c) || seen.has(c)) return false;
  seen.add(c);
  if (test(c)) return true;
  return Object.values(c).some((v) => anyPart(v, test, seen));
}
/** Every text in a form, as a key or a value, each part looked at once. */
export function textsIn(c, out = new Set(), seen = new Set()) {
  if (typeof c === 'string') { out.add(c); return out; }
  if (!isObj(c) || seen.has(c)) return out;
  seen.add(c);
  for (const [k, v] of Object.entries(c)) { if (!Array.isArray(c)) out.add(k); textsIn(v, out, seen); }
  return out;
}

/**
 * A member's stable name, for the canonical form and the listing (the owner's decision A, 2 Dec 2026). A member reached
 * by a special key — a well-known symbol (`[Symbol.iterator]`) or a unique symbol — is named by the checker as
 * `__@<name>@<id>`, where `<id>` is a declaration number that shifts when an unrelated member is added or removed. Naming
 * it by that number makes the tool report the member as changed when it did not change (a phantom notice). Here it is
 * named `[Symbol.<name>]` instead, stable across such additions; every other member keeps its own name.
 */
export const memberKey = (p) => { const e = String(p.escapedName ?? p.name ?? ''); const m = /^__@([^@]+)@\d+$/.exec(e); return m ? `[Symbol.${m[1]}]` : (p.name ?? e); };

// Where each part of a form was declared, where it is a kind of the product written by its name or a class's instances: noted
// beside the part (never in it, so no form, fingerprint or notice changes), for an interface record to name another module's
// kind by reference rather than hold its facts (design part 2 §10, rule 6; iface.mjs). A part kept once that two declarations
// (or one generic kind with two sets of arguments) made alike is noted as mixed, and a record writes it out in full.
const ORIGIN = new WeakMap(); // part -> { module, name, cls?, args } | MIXED
const MIXED = Symbol('p4.canon.mixed');
const originKey = (o) => JSON.stringify([o.module, o.name, !!o.cls, o.args]);
function noteOrigin(part, o) {
  if (!o || !isObj(part)) return;
  const had = ORIGIN.get(part);
  if (had === undefined) ORIGIN.set(part, o);
  else if (had !== MIXED && originKey(had) !== originKey(o)) ORIGIN.set(part, MIXED);
}
/** Where a part was declared ({ module, name, cls?, args: [type texts] }), or null where it is not known or not one. */
export const originOf = (part) => { const o = isObj(part) ? ORIGIN.get(part) : undefined; return o && o !== MIXED ? o : null; };

export function makeCanon(checker, tree) {
  const isProductDecl = (d) => d && !d.getSourceFile().isDeclarationFile && tree.moduleOfFile(d.getSourceFile().fileName);

  /** The named kind a type was written as, if it was declared in the product. */
  function productAlias(t) {
    for (const sym of [t.aliasSymbol, t.symbol]) {
      if (!sym || sym.name.startsWith('__')) continue;
      const d = sym.declarations?.[0];
      if (d && isProductDecl(d) && (ts.isJSDocTypedefTag(d) || ts.isTypeAliasDeclaration(d) || ts.isJSDocCallbackTag(d))) {
        return { sym, decl: d, module: tree.moduleOfFile(d.getSourceFile().fileName), name: sym.name };
      }
    }
    return null;
  }

  function isHandle(t) {
    if (!(t.flags & ts.TypeFlags.Object) || checker.isArrayType(t) || checker.isTupleType(t)) return false;
    if (t.getCallSignatures().length) return false;
    return checker.getPropertiesOfType(t).some((p) => {
      const pt = checker.getNonNullableType(checker.getTypeOfSymbol(p));
      return pt.getCallSignatures().length > 0;
    });
  }

  function isGeneric(t) {
    return !!(t.flags & (ts.TypeFlags.TypeParameter | ts.TypeFlags.IndexedAccess | ts.TypeFlags.Conditional |
      ts.TypeFlags.Substitution | ts.TypeFlags.Index));
  }

  // Equal parts are kept once. A kind written out in full wherever it appears repeats the same parts over and over: kinds
  // that name each other (a grammar's nodes) are written out to the cut of each cycle, millions of parts of a few hundred
  // distinct ones (civicsmith, 26 Nov 2026: a conversion's means did not fit the machine's memory). Each part made is
  // looked up by what it holds, its parts already kept once, and the one kept is used. The forms are the same values,
  // written the same; only the memory they take changes. Nothing changes a form once made.
  const kept = new Map(); // what a part holds, its own parts by number -> the part
  const numberOf = new WeakMap(); // a part kept -> its number
  function keep(c) {
    if (!c || typeof c !== 'object' || numberOf.has(c)) return c;
    const key = JSON.stringify(c, (k, v) => (v !== c && v && typeof v === 'object' && numberOf.has(v) ? `\u0000${numberOf.get(v)}` : v));
    const had = kept.get(key);
    if (had) return had;
    kept.set(key, c);
    numberOf.set(c, kept.size);
    KEPT.add(c);
    return c;
  }

  /**
   * @param t the type
   * @param ctx { kinds: Map of data kinds written out (module.name -> declaration), stack: types being written }
   * @param top true when writing the named kind itself (so a handle is opened, not named)
   */
  function canon(t, ctx, top = false) {
    const part = keep(canonOf(t, ctx, top));
    noteOrigin(part, declaredAt(t, part));
    return part;
  }

  /** The product kind a part was written for (noteOrigin): a kind written by its name, or a class's instances. */
  function declaredAt(t, part) {
    if (!isObj(part) || Array.isArray(part) || part.k === 'handle') return null;
    const text = (x) => typeText(checker, x, undefined, ts.TypeFormatFlags.NoTruncation);
    const alias = (t.flags & (ts.TypeFlags.Object | ts.TypeFlags.Union | ts.TypeFlags.Intersection)) ? productAlias(t) : null;
    if (alias) return part.name === `${alias.module}.${alias.name}` ? { module: alias.module, name: alias.name, args: (t.aliasTypeArguments ?? []).map(text) } : null;
    if (!(t.flags & ts.TypeFlags.Object) || part.k !== 'obj' || part.name) return null;
    const target = t.objectFlags & ts.ObjectFlags.Reference ? t.target : t;
    if (!(target?.objectFlags & ts.ObjectFlags.Class)) return null;
    const sym = target.symbol;
    const d = sym?.declarations?.[0];
    if (!d || sym.name.startsWith('__') || !isProductDecl(d)) return null;
    const n = target.typeParameters?.length ?? 0;
    const args = t === target ? [] : checker.getTypeArguments(t).slice(0, n).map(text);
    return { module: tree.moduleOfFile(d.getSourceFile().fileName), name: sym.name, cls: true, args };
  }

  function canonOf(t, ctx, top) {
    const f = t.flags;
    if (f & ts.TypeFlags.Any) return { k: 'any' };
    if (f & ts.TypeFlags.Unknown) return P('unknown');
    if (f & ts.TypeFlags.String) return P('string');
    if (f & ts.TypeFlags.Number) return P('number');
    if (f & ts.TypeFlags.Boolean && !(f & ts.TypeFlags.Union)) return P('boolean');
    if (f & ts.TypeFlags.BigInt) return P('bigint');
    if (f & ts.TypeFlags.ESSymbolLike) return P('symbol');
    if (f & ts.TypeFlags.Undefined) return P('undefined');
    if (f & ts.TypeFlags.Null) return P('null');
    if (f & ts.TypeFlags.Void) return P('void');
    if (f & ts.TypeFlags.Never) return P('never');
    if (f & ts.TypeFlags.StringLiteral) return { k: 'lit', v: t.value };
    if (f & ts.TypeFlags.NumberLiteral) return { k: 'lit', v: t.value };
    if (f & ts.TypeFlags.BooleanLiteral) return { k: 'lit', v: typeText(checker, t) === 'true' };
    if (f & ts.TypeFlags.TemplateLiteral) return { k: 'text', t: typeText(checker, t) };
    if (isGeneric(t)) return { k: 'generic', t: typeText(checker, t, undefined, ts.TypeFormatFlags.NoTruncation) };
    if (f & ts.TypeFlags.Union) {
      let of = t.types.map((m) => canon(m, ctx));
      const hasT = of.some((x) => x.k === 'lit' && x.v === true);
      const hasF = of.some((x) => x.k === 'lit' && x.v === false);
      if (hasT && hasF) of = [...of.filter((x) => !(x.k === 'lit' && typeof x.v === 'boolean')), P('boolean')];
      const seen = new Map();
      for (const x of of) seen.set(formKey(x), x);
      of = [...seen.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map((e) => e[1]);
      if (of.length === 1) return of[0];
      const alias = productAlias(t);
      return alias ? { k: 'union', of, name: `${alias.module}.${alias.name}` } : { k: 'union', of };
    }
    if (f & ts.TypeFlags.Intersection && t.types.some((m) => !(m.flags & ts.TypeFlags.Object))) {
      const of = t.types.map((m) => canon(m, ctx)).map((x) => [formKey(x), x]).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map((e) => e[1]);
      const alias = productAlias(t);
      return alias ? { k: 'and', of, name: `${alias.module}.${alias.name}` } : { k: 'and', of };
    }
    if (f & (ts.TypeFlags.Object | ts.TypeFlags.Intersection)) return canonObject(t, ctx, top);
    return { k: 'other', t: typeText(checker, t) };
  }

  // A kind reached by many paths is written out once for each depth it is reached at, not once for each path (the
  // owner's decision A, 8 Dec 2026: kinds whose members name kinds whose members name further kinds were walked on every
  // path, which took minutes and then text past the machine's limit). What a kind is written as depends on the kinds being
  // written above it only where a cycle is cut at one of them or the depth runs out, so a kind is written afresh where a
  // kind it reaches is among those above it, or where a cycle under it was cut at a kind above it; else the form written
  // before at that depth is the same form, and the data kinds it noted are noted again, in the order first noted.
  const constraining = new Set(); // the constraints being written (constraintForm)
  const written = new Map(); // type -> `${top}|${depth}` -> { form, kinds: Map, reach: Set of types }
  function noteKind(ctx, key, decl) {
    ctx.kinds.set(key, decl);
    for (const f of ctx.frames ?? []) if (!f.kinds.has(key)) f.kinds.set(key, decl);
  }

  function canonObject(t, ctx, top) {
    const frames = (ctx.frames ??= []);
    const at = ctx.stack.indexOf(t);
    if (at >= 0) {
      for (let j = at + 1; j < frames.length; j++) frames[j].above = true; // their forms depend on t being above them
      return { k: 'cycle', t: typeText(checker, t) };
    }
    if (ctx.stack.length > 14) return { k: 'deep', t: typeText(checker, t) };
    const parent = frames[frames.length - 1];
    // a form written inside a constraint being written may name that constraint (constraintForm), so it is kept apart
    const key = `${top ? 1 : 0}|${ctx.stack.length}${constraining.size ? `|${[...constraining].map((c) => c.id).sort((a, b) => a - b).join(',')}` : ''}`;
    const had = written.get(t)?.get(key);
    if (had && !ctx.stack.some((s) => had.reach.has(s))) {
      for (const [k, d] of had.kinds) noteKind(ctx, k, d);
      if (parent) for (const r of had.reach) parent.reach.add(r);
      return had.form;
    }
    const alias = productAlias(t);
    if (alias && !top && isHandle(t)) return { k: 'handle', name: `${alias.module}.${alias.name}` };
    const frame = { kinds: new Map(), reach: new Set([t]), above: false };
    frames.push(frame);
    if (alias && !isHandle(t)) noteKind(ctx, `${alias.module}.${alias.name}`, alias.decl);
    ctx.stack.push(t);
    const named = (r) => (alias && !isHandle(t) && r && typeof r === 'object' && !r.name ? { ...r, name: `${alias.module}.${alias.name}` } : r);
    let form;
    try {
      form = keep(named(objectShape(t, ctx)));
    } finally {
      ctx.stack.pop();
      frames.pop();
    }
    if (parent) for (const r of frame.reach) parent.reach.add(r);
    if (!frame.above) {
      if (!written.has(t)) written.set(t, new Map());
      written.get(t).set(key, { form, kinds: frame.kinds, reach: frame.reach });
    }
    return form;
  }

  /** Whether a member is stated read-only: `readonly`, a mapped Readonly, or @readonly in its comment. */
  function readOnly(p) {
    if ((ts.getCheckFlags?.(p) ?? 0) & ts.CheckFlags.Readonly) return true;
    if (ts.getDeclarationModifierFlagsFromSymbol(p) & ts.ModifierFlags.Readonly) return true;
    return (p.declarations ?? []).some((d) => ts.getJSDocTags(d).some((tg) => tg.tagName.text === 'readonly'));
  }

  function objectShape(t, ctx) {
    // Iteration 2: a kind written as parts joined with & keeps the bound lines of its parts.
    if (t.flags & ts.TypeFlags.Intersection) for (const part of t.types) { const a = productAlias(part); if (a && !isHandle(part)) noteKind(ctx, `${a.module}.${a.name}`, a.decl); }
    if (checker.isArrayType(t)) {
      const ro = t.symbol?.name === 'ReadonlyArray';
      return { k: 'arr', ro, of: canon(checker.getTypeArguments(t)[0], ctx) };
    }
    if (checker.isTupleType(t)) {
      const flags = t.target.elementFlags;
      return {
        k: 'tuple',
        ro: !!t.target.readonly,
        items: checker.getTypeArguments(t).map((a, i) => ({ opt: !!(flags[i] & ts.ElementFlags.Optional), rest: !!(flags[i] & ts.ElementFlags.Variable), t: canon(a, ctx) })),
      };
    }
    const sym = t.symbol;
    const d = sym?.declarations?.[0];
    if (sym && d && d.getSourceFile().isDeclarationFile && !sym.name.startsWith('__')) {
      // A kind from the language's own library (Promise, Date, Map...): its name and its arguments.
      const args = (t.typeArguments ?? checker.getTypeArguments?.(t) ?? []).map((a) => canon(a, ctx));
      return { k: 'ref', name: sym.name, args };
    }
    const calls = t.getCallSignatures();
    const props = checker.getPropertiesOfType(t);
    if (calls.length && !props.length) return calls.length === 1 ? canonSig(calls[0], ctx) : { k: 'overloads', of: calls.map((s) => canonSig(s, ctx)) };
    const out = { k: 'obj', props: {} };
    for (const p of [...props].sort((a, b) => (memberKey(a) < memberKey(b) ? -1 : 1))) {
      notePrimitiveKind(p.declarations?.[0], ctx);
      const opt = !!(p.flags & ts.SymbolFlags.Optional);
      let pt = checker.getTypeOfSymbol(p);
      if (opt) pt = removeOptionalMark(pt, p);
      out.props[memberKey(p)] = readOnly(p) ? { opt, ro: true, t: canon(pt, ctx) } : { opt, t: canon(pt, ctx) };
    }
    const idx = checker.getIndexInfosOfType(t);
    if (idx.length) out.index = idx.map((i) => ({ key: canon(i.keyType, ctx), t: canon(i.type, ctx) }));
    if (calls.length) out.calls = calls.map((s) => canonSig(s, ctx));
    return out;
  }

  /**
   * Iteration 3 (rule 16): a field or parameter written with a product kind that is just a number or text (the
   * reader keeps no name for it) carries that kind's bound lines.
   */
  function notePrimitiveKind(decl, ctx) {
    if (!decl) return;
    let typeNode = decl.typeExpression?.type ?? decl.type;
    if (!typeNode && ts.isParameter(decl)) typeNode = ts.getJSDocParameterTags(decl)[0]?.typeExpression?.type;
    noteKindsIn(typeNode, ctx);
  }
  function noteKindsIn(typeNode, ctx) {
    if (!typeNode) return;
    const refs = [];
    const collect = (n) => { if (ts.isTypeReferenceNode(n)) refs.push(n.typeName); ts.forEachChild(n, collect); };
    collect(typeNode);
    for (const ref of refs) {
      let sym = checker.getSymbolAtLocation(ts.isQualifiedName(ref) ? ref.right : ref);
      if (sym && sym.flags & ts.SymbolFlags.Alias) { try { sym = checker.getAliasedSymbol(sym); } catch { continue; } }
      const d = sym?.declarations?.[0];
      if (d && isProductDecl(d) && (ts.isJSDocTypedefTag(d) || ts.isTypeAliasDeclaration(d))) {
        const declared = checker.getDeclaredTypeOfSymbol(sym);
        if (!(declared.flags & ts.TypeFlags.Object)) noteKind(ctx, `${tree.moduleOfFile(d.getSourceFile().fileName)}.${sym.name}`, d);
      }
    }
  }

  function removeUndefined(t) {
    if (!(t.flags & ts.TypeFlags.Union)) return t;
    const rest = t.types.filter((m) => !(m.flags & ts.TypeFlags.Undefined));
    if (rest.length === t.types.length) return t;
    if (rest.length === 1) return rest[0];
    return { ...t, types: rest, __synthetic: true, flags: t.flags };
  }

  /**
   * An optional member's kind without the mark of its being optional. Under the standard's exactOptionalPropertyTypes,
   * `a?: number` and `a?: number | undefined` are different kinds (the second accepts a stated undefined): the checker
   * marks the first with its own "missing" undefined, which is removed; a stated undefined is kept. Where the setting is
   * off, an optional member's undefined is that mark, and is removed, unless its declaration states undefined (then kept:
   * a change may be reported where none is, never missed).
   */
  function removeOptionalMark(t, p) {
    if (!(t.flags & ts.TypeFlags.Union)) return t;
    const missing = t.types.filter((m) => m.debugIntrinsicName === 'missing');
    if (missing.length) {
      const rest = t.types.filter((m) => !missing.includes(m));
      return rest.length === 1 ? rest[0] : { ...t, types: rest, __synthetic: true, flags: t.flags };
    }
    const d = p.declarations?.[0];
    const node = d && (d.typeExpression?.type ?? d.type);
    let stated = null;
    try { stated = node ? checker.getTypeFromTypeNode(node) : null; } catch { stated = null; }
    const hasUndefined = (x) => !!x && (x.flags & ts.TypeFlags.Undefined || (x.flags & ts.TypeFlags.Union && x.types.some((m) => m.flags & ts.TypeFlags.Undefined)));
    return hasUndefined(stated) ? t : removeUndefined(t);
  }

  function paramOptional(p) {
    const d = p.valueDeclaration;
    if (!d) return false;
    if (ts.isParameter(d)) {
      if (d.questionToken || d.initializer || d.dotDotDotToken) return true;
      for (const tag of ts.getJSDocParameterTags(d)) if (tag.isBracketed || (tag.typeExpression && ts.isJSDocOptionalType(tag.typeExpression.type))) return true;
      return checker.isOptionalParameter(d);
    }
    return false;
  }

  // A type parameter's constraint is written from an empty stack, so it is the same form wherever its signature is reached.
  // A constraint whose own members reach a signature with that constraint again (a class whose method takes
  // `T extends` that class: civicsmith's plane, 10 Dec 2026, "Maximum call stack size exceeded") would be written inside
  // itself for ever, the empty stack cutting no cycle: one being written is written by its name there.
  function constraintForm(c) {
    if (!c) return 'unknown';
    // (or, eight constraints deep, one that is made anew at each level and so never met again)
    if (constraining.has(c) || constraining.size >= 8) return typeText(checker, c, undefined, ts.TypeFormatFlags.NoTruncation);
    constraining.add(c);
    try { return formKey(canon(c, { kinds: new Map(), stack: [] })); } finally { constraining.delete(c); }
  }

  function canonSig(sig, ctx, retCtx = ctx) {
    const params = sig.getParameters().map((p) => {
      notePrimitiveKind(p.valueDeclaration, ctx);
      const opt = paramOptional(p);
      const rest = !!(p.valueDeclaration && ts.isParameter(p.valueDeclaration) && p.valueDeclaration.dotDotDotToken);
      let pt = checker.getTypeOfSymbol(p);
      if (opt && !rest) pt = removeUndefined(pt);
      // Iteration 4: a rest parameter accepts its elements one by one: it is written as its element's kind.
      if (rest && checker.isArrayType(pt)) pt = checker.getTypeArguments(pt)[0];
      return { opt, rest, t: canon(pt, ctx) };
    });
    // Iteration 4 (rule 25): a number or text kind written as what is handed back carries its bound lines.
    const rd = sig.declaration;
    if (rd) noteKindsIn(rd.type ?? ts.getJSDocReturnType(rd), retCtx);
    const out = { k: 'fn', params, ret: canon(sig.getReturnType(), retCtx) };
    // a type parameter's constraint in the tool's own (ordered) form, so the same constraint printed in another order
    // is the same (iteration 4)
    if (sig.typeParameters?.length) out.tparams = sig.typeParameters.map((tp) => typeText(checker, tp) + ' extends ' + constraintForm(tp.getConstraint()));
    return out;
  }

  return { canon, canonSig, isHandle, productAlias, removeUndefined };
}

// ---- comparing two canonical forms ----

// A form against no form (a part one side has and the other lacks) is never the same, and the form is not written out:
// one whose parts are shared along many paths has no text of a length a string can hold (civicsmith, the former notify's run 2442, 13 Dec
// 2026: the reader ended in JSON.stringify).
export const same = (a, b) => a === b || (isObj(a) && isObj(b) ? fingerprint(a) === fingerprint(b) : !isObj(a) && !isObj(b) && JSON.stringify(a) === JSON.stringify(b));

/**
 * The language's own kinds whose arguments may widen where the kind is accepted: the type checker takes `Promise<'a'>`
 * where `Promise<'a' | 'b'>` is asked for, and the same of each kind here, argument by argument. Map and Set, which can be
 * written to, are among them because the checker reads them so (their members are methods, which it compares either way);
 * `standsIn` follows what the checker accepts, as it does for a list. Each names the kinds it is also taken as.
 */
const WIDENS = { Promise: ['PromiseLike'], PromiseLike: [], Map: ['ReadonlyMap'], ReadonlyMap: [], Set: ['ReadonlySet'], ReadonlySet: [] };

/** Whether the text `v` is one the template text kind `t` (as the checker writes it) takes; false where that cannot be told. */
function textTakes(t, v) {
  if (typeof t !== 'string' || !/^`[^`\\]*`$/.test(t)) return false;
  const parts = t.slice(1, -1).split('${string}');
  if (parts.some((x) => x.includes('${'))) return false; // a number, or another kind, in the text: not told here
  return new RegExp(`^${parts.map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[\\s\\S]*')}$`).test(v);
}

/**
 * Can a function of the form `old`, handed in, stand in where one of the form `nu` is asked for? As the type checker reads
 * functions under its strict setting: what `nu` is called with must be taken by `old` (each parameter the other way round:
 * `old`'s may be wider, never newly required), and what `old` hands back must stand in for what `nu` hands back (any value
 * where nothing is asked for). Type parameters and rest parameters are not judged: only the same function stands in. The
 * forms hold neither a stated `this` nor a type predicate (`x is T`), so neither is seen here, as `same` sees neither.
 */
function fnStandsIn(old, nu) {
  if (old.tparams || nu.tparams) return false;
  const op = old.params, np = nu.params;
  if ([...op, ...np].some((x) => x.rest)) return false;
  for (let i = 0; i < op.length; i++) {
    if (!np[i]) { if (!op[i].opt) return false; continue; } // it would need an argument it is not given
    if (np[i].opt && !op[i].opt) return false; // it may be called without one, and needs it
    if (!standsIn(np[i].t, op[i].t)) return false;
  }
  return (nu.ret?.k === 'prim' && nu.ret.n === 'void') || standsIn(old.ret, nu.ret);
}

/**
 * Can `nu` stand in for `old` in what it accepts? True when everything the old one accepted is still accepted
 * the same way: nothing newly required, nothing newly refused (a member of an object no longer asked for is neither: a
 * value that holds more than is asked is taken; a member renamed is one newly asked for). It answers as the type
 * checker does of a value of the old kind given where the new is asked for, or more strictly: never true where the
 * checker refuses (test/stands-in.test.mjs asks the checker of each pair of a table of kinds, both ways).
 */
export function standsIn(old, nu) {
  if (old == null) return true; // nothing was accepted before: anything accepted now is more (iteration 2)
  if (nu == null) return false; // nothing is accepted now: something was removed
  if (same(old, nu)) return true;
  if (nu.k === 'any' || (nu.k === 'prim' && nu.n === 'unknown')) return true;
  if (old.k === 'union') return old.of.every((m) => standsIn(m, nu));
  if (nu.k === 'union') return nu.of.some((m) => standsIn(old, m));
  if (old.k === 'lit' && nu.k === 'prim') return typeof old.v === nu.n;
  if (old.k === 'lit' && nu.k === 'text') return typeof old.v === 'string' && textTakes(nu.t, old.v);
  if (old.k === 'text' && nu.k === 'prim') return nu.n === 'string'; // a text of a stated shape is a text
  // a fixed list given where a list is asked for: each of its places holds what the list holds
  if (old.k === 'tuple' && nu.k === 'arr') return !(old.ro && !nu.ro) && old.items.every((x) => !x.opt && standsIn(x.t, nu.of));
  if (old.k !== nu.k) return false;
  switch (old.k) {
    case 'obj': {
      // Members now taken under any name (`Record<string, string>`), where none were before. Taken as anything, the checker
      // takes any object there. Else it takes an object written out member by member, each member fitting, and never a
      // class's instances: where the form is known to be one (its origin, noted beside it; a record read back holds none,
      // and is judged as written out), it does not stand in.
      const named = !!nu.index && !old.index;
      const anyMember = named && nu.index.every((i) => i.t?.k === 'any') && nu.index.some((i) => i.key?.k === 'prim' && i.key.n === 'string');
      if (named && !anyMember && (ORIGIN.get(old) === MIXED || ORIGIN.get(old)?.cls)) return false;
      const fits = (t) => anyMember || (named && nu.index.every((i) => standsIn(t, i.t)));
      for (const [name, op] of Object.entries(old.props)) {
        const np = nu.props[name];
        if (named && !fits(op.t)) return false; // a member the new names do not take
        // A member no longer asked for: the checker takes a value that holds more than is asked (a caller's object written
        // in place with that member is refused by its excess-member rule, at the caller's own listed use).
        if (!np) continue;
        if (op.opt && !np.opt) return false; // newly required
        if (op.ro && !np.ro) return false; // a read-only field made writable: the provider may now change it
        if (!standsIn(op.t, np.t)) return false;
      }
      for (const [name, np] of Object.entries(nu.props)) if (!old.props[name] && !np.opt) return false; // newly required
      // every member now asked for may be missing, and the old kind has none of them: the checker refuses a value that
      // shares no member with such a kind
      const asked = Object.keys(nu.props);
      if (asked.length && !nu.index && !nu.calls && Object.keys(old.props).length && !asked.some((x) => old.props[x])) return false;
      if (old.index && !nu.index) return false;
      if (old.index && nu.index && !standsIn({ k: 'union', of: old.index.map((i) => i.t) }, { k: 'union', of: nu.index.map((i) => i.t) })) return false;
      if (old.calls || nu.calls) return same(old.calls, nu.calls);
      return true;
    }
    case 'arr':
      if (old.ro && !nu.ro) return false; // a read-only list made writable: the provider may now change it (iteration 4)
      return standsIn(old.of, nu.of);
    case 'tuple':
    case 'params': {
      const oi = old.items, ni = nu.items;
      if (old.ro && !nu.ro) return false; // a read-only fixed list made writable, as a list's
      if (JSON.stringify(old.tparams ?? null) !== JSON.stringify(nu.tparams ?? null)) return false; // iteration 4
      for (let i = 0; i < oi.length; i++) {
        if (!ni[i]) return false; // removed
        if (!!oi[i].rest !== !!ni[i].rest) return false; // a list turned into a rest parameter, or back (iteration 4)
        if (oi[i].opt && !ni[i].opt) return false;
        if (!standsIn(oi[i].t, ni[i].t)) return false;
      }
      for (let i = oi.length; i < ni.length; i++) if (!ni[i].opt && !ni[i].rest) return false; // newly required
      return true;
    }
    case 'promise':
      return standsIn(old.of, nu.of);
    case 'ref':
      // one of the language's own kinds whose arguments may widen (WIDENS), each argument standing in for its own
      if (!WIDENS[old.name] || !(old.name === nu.name || WIDENS[old.name].includes(nu.name)) || old.args.length !== nu.args.length) return false;
      return old.args.every((x, i) => standsIn(x, nu.args[i]));
    case 'fn':
      return fnStandsIn(old, nu);
    default:
      // overloads, handles, the language's other kinds, generics: only the same thing stands in
      return same(old, nu);
  }
}

// ---- writing a canonical form for people ----

export function render(c, open = true) {
  if (c == null) return '-';
  // a named kind too large to write out in full is written by its name, which a reader looks up as an entry of its own;
  // an unnamed part is written out, its own too-large named parts by their names
  if (c.name && isObj(c) && formSize(c) > FORM_TEXT_MAX) return c.name;
  // an unnamed one is written one level deep, each of its parts as large written short (its size and fingerprint): written
  // out in full along every path that reaches its shared parts, such a kind passed the language's string limit (civicsmith
  // monitoring and link-sweep, 9 Dec)
  const big = isObj(c) && formSize(c) > FORM_TEXT_MAX;
  if (big && !open) return `(a kind of about ${formSize(c)} characters, ${fingerprint(c).slice(0, 12)})`;
  const part = (x) => render(x, !big);
  const wrap = (x) => (x?.k === 'union' || x?.k === 'and' || x?.k === 'fn' ? `(${part(x)})` : part(x));
  // Opened, its parts are written until what is written passes FORM_TEXT_MAX characters, the rest counted: a kind of many
  // parts, each short enough to write out, made text of many megabytes, and a notice of a few such items passed the
  // language's string limit (civicsmith, 10 Dec 2026). The count names the whole kind's fingerprint, so two kinds that differ
  // only in the parts left out are still told apart. A kind not too large is written whole, as before.
  let used = 0;
  const list = (xs, write, sep, formOf = (x) => x) => {
    const out = [];
    for (let i = 0; i < xs.length; i++) {
      if (big && used > FORM_TEXT_MAX) {
        const rest = xs.slice(i);
        const size = rest.reduce((n, x) => n + formSize(formOf(x)), 0);
        out.push(`… and ${rest.length} more part${rest.length === 1 ? '' : 's'} (about ${size} characters, ${fingerprint(c).slice(0, 12)})`);
        break;
      }
      const s = write(xs[i], i);
      used += s.length;
      out.push(s);
    }
    return out.join(sep);
  };
  switch (c.k) {
    case 'any': return 'anything';
    case 'prim': return c.n;
    case 'lit': return JSON.stringify(c.v);
    case 'text': return c.t;
    case 'generic': return c.t;
    case 'other': return c.t;
    case 'cycle': return `(${c.t} again)`;
    case 'deep': return `(${c.t})`;
    case 'union': return list(c.of, part, ' | ');
    case 'and': return list(c.of, wrap, ' & ');
    case 'arr': return `${c.ro ? 'readonly ' : ''}${wrap(c.of)}[]`;
    case 'tuple': return `${c.ro ? 'readonly ' : ''}[${list(c.items, (i) => `${i.rest ? '...' : ''}${part(i.t)}${i.opt ? '?' : ''}`, ', ')}]`;
    case 'params': return `(${list(c.items, (i, n) => `${i.rest ? '...' : ''}${i.name ?? 'arg' + n}${i.opt ? '?' : ''}: ${part(i.t)}`, ', ')})`;
    case 'handle': return `handle ${c.name}`;
    case 'ref': return c.args?.length ? `${c.name}<${list(c.args, part, ', ')}>` : c.name;
    case 'fn': return `${c.tparams ? `<${c.tparams.join(', ')}>` : ''}(${list(c.params, (p, i) => `${p.rest ? '...' : ''}arg${i}${p.opt ? '?' : ''}: ${part(p.t)}`, ', ')}) => ${part(c.ret)}`;
    case 'overloads': return list(c.of, part, ' & ');
    case 'names': return `names: ${c.names.join(', ')}`;
    // another module's kind as an interface record names it (iface.mjs)
    case 'named': return `${c.cls ? 'instance of ' : ''}${c.name}${c.args?.length ? `<${c.args.join(', ')}>` : ''}`;
    case 'obj': {
      // each part as [its form, how it is written]
      const parts = Object.entries(c.props).map(([n, p]) => [p, () => `${p.ro ? 'readonly ' : ''}${n}${p.opt ? '?' : ''}: ${part(p.t)}`]);
      if (c.index) parts.push(...c.index.map((i) => [i, () => `[key: ${part(i.key)}]: ${part(i.t)}`]));
      if (c.calls) parts.push(...c.calls.map((s) => [s, () => part(s)]));
      return `{ ${list(parts, (x) => x[1](), '; ', (x) => x[0])} }`;
    }
    default: return JSON.stringify(c);
  }
}

