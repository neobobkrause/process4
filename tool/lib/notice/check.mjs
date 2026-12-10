// The check, run inside one module's own tests and on that module only (design part 2, section 6; build text 1b,
// command 18). Ported from the notice's proof (proof: tool/lib/check.mjs), keeping only three parts:
//   declared uses against the order: a use of a module that is not before this one disagrees (the uses file, which
//     the tool writes from the module's code and tests; without one, the module's imports);
//   (a) a structured comment that disagrees with the module's own code;
//   (b) the module's code that disagrees with a provider's stated interface.
// The proof's 23 refusals of rules of form (rules 2, 3, 4, 5, 11, 14, 19, 20, 22, 28, 29, 30, 31, 34, 35, 36, 38, 40,
// 44, 45, 46, 47, 49) are not taken. Where the reader cannot tell, the check says so and never refuses.
// Also: the comments-only verification of a module's first step.
import fs from 'node:fs';
import path from 'node:path';
import { ts, loadReader, makeProgram, tagText, forEachNode, NODE_DESCRIPTION } from './ts.mjs';
import { carrierOf } from './carriers.mjs';
import { declaredUses, placeMayRefer } from '../usesfile.mjs';
import { makeHostGap, SIGNATURE } from './refs.mjs';

/**
 * Complaints that mean "I cannot tell", never a disagreement. Decided here:
 * - a module from outside the product that the reader has no description of (Node's own modules: no type
 *   descriptions are installed, by design, since TypeScript is the only development dependency);
 * - Node's own global names (process, Buffer) for the same reason.
 */
const CANNOT_TELL = new Map([
  [2307, 'a module from outside the product that the reader has no description of'],
  [7016, 'a module from outside the product that the reader has no description of'],
  [2580, "Node's own global names, which the reader has no description of"],
  [2591, "Node's own global names, which the reader has no description of"],
  [2867, "Node's own global names, which the reader has no description of"],
  [2868, "Node's own global names, which the reader has no description of"],
]);

/** The reader's complaints that a kind is not stated (its codes 7000 to 7099): "I cannot tell". */
const isUnstatedKind = (code) => code >= 7000 && code < 7100;

function where(d, root) {
  if (!d.file) return '(no file)';
  const { line } = d.file.getLineAndCharacterOfPosition(d.start ?? 0);
  return `${path.relative(root, d.file.fileName)}:${line + 1}`;
}

/** The deepest node at a position. A loop, not recursion: a long expression nests deeper than the stack allows. */
function nodeAt(sf, pos) {
  let found = sf;
  for (let n = sf; n;) {
    let next = null;
    ts.forEachChild(n, (c) => { if (c.getStart(sf) <= pos && pos < c.end) { next = c; return true; } });
    if (next) found = next;
    n = next;
  }
  return found;
}

function isInsideComment(sf, pos) {
  for (const r of [...(ts.getLeadingCommentRanges(sf.text, 0) ?? [])]) if (pos >= r.pos && pos < r.end) return true;
  // a position inside /** ... */ anywhere
  const before = sf.text.lastIndexOf('/*', pos), close = sf.text.lastIndexOf('*/', pos);
  return before >= 0 && before > close;
}

const POSSIBLY_UNDEFINED = new Set([2531, 2532, 2533, 18047, 18048, 18049]);
const MEMBERSHIP = new Set(['includes', 'indexOf', 'lastIndexOf', 'has']);
/** The assertions whose first argument deliberately exercises an error condition (design part 2, section 6). */
const ERROR_ASSERTIONS = new Set(['throws', 'rejects', 'doesNotThrow', 'doesNotReject']);

/** Every node under n, n first (forEachNode: kept on a list, not by recursion). */
function walk(n, f) { forEachNode(n, (m) => { f(m); }); }

/**
 * The character spans of the first argument of each deliberate error assertion (assert.throws, assert.rejects and
 * their kin) in a test file. A test may pass a wrong-typed value on purpose there to show that the error condition is
 * properly identified and communicated (design part 2, section 6). That is not one of the two approved refusals, so a
 * reader's complaint inside such a span is "cannot tell", never a disagreement (build text 1b, command 18). Decided here: the signal is the enclosing assertion, the one place the test marks the value as deliberate.
 */
export function errorAssertionSpans(sf) {
  const spans = [];
  /** A function the assertion is handed by name, stored before in a closure: what it was stored as is as deliberate. */
  const stored = (e, depth = 0) => {
    while (e && (ts.isParenthesizedExpression(e) || ts.isNonNullExpression(e))) e = e.expression;
    if (!e || depth > 3) return;
    if (ts.isArrowFunction(e) || ts.isFunctionExpression(e) || ts.isFunctionDeclaration(e)) { spans.push([e.getStart(sf), e.end]); return; }
    if (ts.isArrayLiteralExpression(e)) { for (const x of e.elements) stored(x, depth + 1); return; }
    if (ts.isElementAccessExpression(e)) { stored(e.expression, depth + 1); return; }
    if (!ts.isIdentifier(e)) return;
    // the name's declaration in this file: a variable written once with a function or a list of them, a function
    // declared, or the variable of a for-of over such a list
    const decl = declarationIn(sf, e);
    if (!decl) return;
    if (ts.isFunctionDeclaration(decl)) stored(decl, depth + 1);
    else if (ts.isVariableDeclaration(decl) && decl.initializer) stored(decl.initializer, depth + 1);
    else if (ts.isVariableDeclaration(decl) && decl.parent?.parent && ts.isForOfStatement(decl.parent.parent)) stored(decl.parent.parent.expression, depth + 1);
  };
  walk(sf, (n) => {
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && ERROR_ASSERTIONS.has(n.expression.name.text)) {
      const a0 = n.arguments[0];
      if (!a0) return;
      spans.push([a0.getStart(sf), a0.end]);
      stored(a0);
    }
  });
  return spans;
}
/**
 * The declaration a name refers to, by scope alone (no checker: a test file's own names): the nearest enclosing block,
 * function or file that declares it by `const`/`let`/`var`, a function declaration, or a for-of's variable.
 */
function declarationIn(sf, id) {
  const name = id.text;
  for (let scope = id.parent; scope; scope = scope.parent) {
    let found = null;
    const look = (n) => {
      if (found) return;
      if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text === name && n.name !== id) found = n;
      else if (ts.isFunctionDeclaration(n) && n.name?.text === name) found = n;
    };
    if (ts.isBlock(scope) || ts.isSourceFile(scope) || ts.isModuleBlock(scope)) {
      for (const st of scope.statements) {
        if (ts.isVariableStatement(st)) st.declarationList.declarations.forEach(look);
        else look(st);
      }
    } else if (ts.isForOfStatement(scope) && ts.isVariableDeclarationList(scope.initializer)) scope.initializer.declarations.forEach(look);
    else if (ts.isFunctionLike(scope) && scope.parameters?.some((p) => ts.isIdentifier(p.name) && p.name.text === name)) return null;
    if (found) return found;
  }
  return null;
}
/** The reader ran out of stack (a RangeError of the JavaScript engine). */
const outOfStack = (e) => e instanceof RangeError && /call stack/i.test(e.message);
function within(node, outer) { return node.pos >= outer.pos && node.end <= outer.end; }

/**
 * Who states what a complaint of the reader contradicts (design part 2, section 6; build text 1b, command 18). The reader complains
 * about plain code too: a kind it worked out itself from the code (a field added later, null where it inferred a
 * number). Neither of the two approved refusals is about that, so a complaint is refused only where a structured
 * comment states the thing contradicted.
 *
 * Decided here, from TypeScript's checker: a complaint is about one place (the expression it points at), and the
 * claims it rests on are the declarations its kinds come from. Those are looked up on every side the complaint has:
 * the place itself and where its value comes from (a variable's declaration and what set it, a called function's
 * stated answer, a field's declaration); what is expected there (the variable, field or parameter it is put into, the
 * stated answer of the function it is returned from, the kind the reader expects there); the thing a missing field is
 * asked of; the function a call names; and the places the complaint itself names as related ("the expected kind comes
 * from ..."). A declaration states a claim when it is written inside a structured comment (a @typedef, @callback, a
 * {...} kind in a @type or @param) or carries a structured comment's mark for it (build text 2b, section 5: @type,
 * @param, @returns, @template, ...); for a called function's answer, only @returns or a @type on the function count.
 * Kinds from the language's own library and the tool's description of Node are no comment of the product's, and a
 * file the config leaves out (language_reader.exclude) belongs to no module. A complaint inside a structured comment
 * is about that comment. One more, decided here: an import of a name that a file of another module does not export
 * (or a name asked of such a file's module object) is answered by that file's exports, not by kinds the reader works
 * out, so the reader can tell for certain: it is (b), whether or not the file is one of the module's interface files.
 * For a value that cannot be assigned where it goes (design part 2, section 6), only the receiving side
 * counts: what is expected where the value goes, and, for a function handed over, its own parameter that the other
 * side hands a value into. The value's own comment is not what such a complaint contradicts.
 *
 * The answer: `providers`, the other modules whose interface files (`public`) state a claim the complaint rests on
 * (refusal b); `own`, whether this module's own comments state one (refusal a). Neither: the reader cannot tell.
 */
const STATING_TAGS = new Set(['type', 'param', 'arg', 'argument', 'returns', 'return', 'typedef', 'callback', 'property', 'prop',
  'template', 'satisfies', 'enum', 'this', 'overload', 'import', 'implements', 'extends', 'augments']);
/** The reader's complaints that a file does not export a name: answered by that file's exports, not by kinds. */
const NO_SUCH_EXPORT = new Set([2305, 2724, 2614, 2694, 2459, 2460]);
/** The reader's complaints about the number of arguments a call gives. */
const ARITY = new Set([2554, 2555, 2556, 2557, 2575]);
/** The reader's complaints that a value cannot be assigned where it goes ("Type 'X' is not assignable to type 'Y'",
 * "Argument of type 'X' is not assignable to parameter of type 'Y'"). */
const ASSIGNS = new Set([2322, 2345]);
/** The places a complaint names as where the expected kind comes from (a field, an index, a signature's answer). */
const EXPECTED_FROM = new Set([6500, 6501, 6502]);
const isJSDocNode = (n) => n.kind >= ts.SyntaxKind.FirstJSDocNode && n.kind <= ts.SyntaxKind.LastJSDocNode;

function makeClaims(checker, tree, mod) {
  const inComment = (n) => { for (let p = n; p; p = p.parent) if (isJSDocNode(p)) return true; return false; };
  const hasMark = (n) => !!n && ts.getJSDocTags(n).some((t) => STATING_TAGS.has(t.tagName.text));
  const isPublic = (m, file) => !!tree.byId.get(m)?.public.includes(file);

  /** Notes a declaration that states a claim: whose module, and whether in its interface files. */
  function note(said, decl) {
    const sf = decl.getSourceFile?.();
    if (!sf || sf.isDeclarationFile) return;
    const m = tree.moduleOfFile(sf.fileName);
    if (!m) return;
    if (m === mod.id) said.own = true;
    else if (isPublic(m, sf.fileName)) said.providers.add(m);
  }
  /** Does the declaration itself state its kind by a structured comment? */
  function states(decl) {
    if (!decl) return false;
    if (inComment(decl) || hasMark(decl)) return true;
    // a field set by assignment (this.x = ..., o.x = ...): the comment stands on the assignment's statement
    const p = decl.parent;
    if (p && ts.isBinaryExpression(p) && p.left === decl) return hasMark(p) || (ts.isExpressionStatement(p.parent) && hasMark(p.parent));
    return false;
  }
  /** Does a function's comment state its answer (@returns, a @type on it, or a signature written in a comment)? */
  function statesAnswer(fn) {
    if (!fn) return false;
    if (inComment(fn)) return true;
    try { if (ts.getJSDocReturnType(fn) || ts.getJSDocType(fn)) return true; } catch { /* not a function */ }
    const host = fn.parent && ts.isVariableDeclaration(fn.parent) ? fn.parent : fn.parent && ts.isPropertyAssignment(fn.parent) ? fn.parent : null;
    return !!host && !!ts.getJSDocType(host);
  }
  function declsOf(sym) {
    if (sym && sym.flags & ts.SymbolFlags.Alias) { try { sym = checker.getAliasedSymbol(sym); } catch { return []; } }
    return sym?.declarations ?? [];
  }
  /** The declarations a kind comes from: its name and its own, and those of the kinds it is made of (a union, the
   * items of a list, what a promise hands back), a few deep. */
  function fromKind(said, t, depth = 0) {
    if (!t || depth > 2) return;
    for (const s of [t.aliasSymbol, t.symbol]) for (const d of declsOf(s)) if (states(d)) note(said, d);
    if (t.flags & ts.TypeFlags.UnionOrIntersection) for (const u of t.types) fromKind(said, u, depth + 1);
    if (t.flags & ts.TypeFlags.Object && t.objectFlags & ts.ObjectFlags.Reference) for (const a of checker.getTypeArguments(t) ?? []) fromKind(said, a, depth + 1);
  }
  function signatureOf(call) { try { return checker.getResolvedSignature(call); } catch { return undefined; } }
  /** Where a value comes from: its declaration, what set it, the stated answer of the call that made it. */
  function fromValue(said, e, depth = 0) {
    if (!e || depth > 4) return;
    if (ts.isParenthesizedExpression(e) && ts.getJSDocType(e)) { note(said, e); return; } // /** @type {K} */ (value)
    while (ts.isParenthesizedExpression(e) || ts.isAwaitExpression(e) || ts.isNonNullExpression(e) || ts.isAsExpression?.(e) || ts.isSatisfiesExpression?.(e)) e = e.expression;
    let sym = null;
    if (ts.isIdentifier(e)) sym = ts.isShorthandPropertyAssignment(e.parent) && e.parent.name === e ? checker.getShorthandAssignmentValueSymbol(e.parent) : checker.getSymbolAtLocation(e);
    else if (ts.isPropertyAccessExpression(e)) sym = checker.getSymbolAtLocation(e.name);
    for (const d of declsOf(sym)) {
      if (states(d)) note(said, d);
      else if (ts.isVariableDeclaration(d) && d.initializer) fromValue(said, d.initializer, depth + 1);
    }
    if (ts.isCallExpression(e) || ts.isNewExpression(e)) {
      const decl = signatureOf(e)?.declaration;
      if (decl && statesAnswer(decl)) note(said, decl);
    }
    try { fromKind(said, checker.getTypeAtLocation(e)); } catch { /* no kind */ }
  }
  /** What is expected at a place: the variable, field or parameter it goes into, or the answer it is returned as. */
  function fromExpected(said, e) {
    const p = e.parent;
    if (!p) return;
    // the name of a declaration: what it declares
    if ((ts.isVariableDeclaration(p) || ts.isParameter(p) || ts.isPropertyDeclaration(p) || ts.isBindingElement(p)) && p.name === e && states(p)) note(said, p);
    // a field written in an object: the field of the kind expected for the object
    if ((ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p) || ts.isMethodDeclaration(p)) && p.name === e && ts.isObjectLiteralExpression(p.parent)) {
      const ct = checker.getContextualType(p.parent);
      if (ct) {
        fromKind(said, ct);
        const ps = ct.getProperty?.(e.getText()) ?? checker.getPropertyOfType(ct, e.getText());
        for (const d of declsOf(ps)) if (states(d)) note(said, d);
      }
    }
    // the left of an assignment: the variable or field assigned to
    if (ts.isBinaryExpression(p) && p.left === e && p.operatorToken.kind === ts.SyntaxKind.EqualsToken) fromValue(said, e);
    // an argument: the parameter of the function called
    if ((ts.isCallExpression(p) || ts.isNewExpression(p)) && p.arguments?.includes(e)) {
      const sig = signatureOf(p);
      const i = p.arguments.indexOf(e);
      const params = sig?.declaration?.parameters ?? [];
      const param = params[Math.min(i, params.length - 1)];
      if (param && states(param)) note(said, param);
      if (sig?.declaration && inComment(sig.declaration)) note(said, sig.declaration);
    }
    // a value handed back: the stated answer of its function
    if (ts.isReturnStatement(p) || (ts.isArrowFunction(p) && p.body === e)) {
      let fn = p;
      while (fn && !ts.isFunctionLike(fn)) fn = fn.parent;
      if (fn && statesAnswer(fn)) note(said, fn);
    }
    if (ts.isExpression(e)) { try { fromKind(said, checker.getContextualType(e)); } catch { /* no expected kind */ } }
  }
  /** The deepest node at a position, comment blocks included. */
  function deepAt(sf, pos) {
    let n = sf;
    for (;;) {
      let next = null;
      for (const c of n.jsDoc ?? []) if (c.pos <= pos && pos < c.end) next = c;
      // by the full range, leading comments included: a comment block stands before the node it belongs to
      if (!next) ts.forEachChild(n, (c) => { if (c.pos <= pos && pos < c.end) { next = c; return true; } });
      if (!next) return n;
      n = next;
    }
  }
  /** The declaration at a position the complaint names as related ("declared here"), comments included. */
  function fromPlace(said, sf, pos) {
    const n = deepAt(sf, pos);
    if (inComment(n)) { note(said, n); return; }
    // the declaration whose name stands there (the first node above it that declares something)
    for (let p = n; p && !ts.isSourceFile(p); p = p.parent) if (p.symbol) { if (states(p)) note(said, p); return; }
  }

  /** The value a field is asked of: of o.f, o; of o[k], o and k; of const { f } = o, o; of a parameter { f }, it. */
  function askedOf(node, e) {
    const p = node.parent;
    if (p && ts.isPropertyAccessExpression(p) && p.name === node) return [p.expression];
    if (ts.isElementAccessExpression(e)) return [e.expression, e.argumentExpression];
    if (e.parent && ts.isElementAccessExpression(e.parent) && e.parent.argumentExpression === e) return [e.parent.expression];
    if (p && ts.isBindingElement(p) && ts.isObjectBindingPattern(p.parent)) {
      const holder = p.parent.parent;
      if (ts.isVariableDeclaration(holder)) return holder.initializer ? [holder.initializer] : [];
      if (ts.isParameter(holder)) return [holder];
    }
    return [];
  }
  /** A place that holds a value: an object or list written in place, or one side of a ?:, is held where it stands. */
  function holderOf(e) {
    let x = e;
    for (;;) {
      const p = x.parent;
      if (!p) return x;
      if (ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p) || ts.isSpreadAssignment(p) || ts.isObjectLiteralExpression(p) ||
        ts.isArrayLiteralExpression(p) || ts.isSpreadElement(p) || ts.isParenthesizedExpression(p) ||
        (ts.isConditionalExpression(p) && p.condition !== x)) x = p;
      else return x;
    }
  }

  /**
   * The parameters of the value handed over that receive a value from the other side: the complaint's chain of reasons
   * goes straight from the value to "Types of parameters 'a' and 'b' are incompatible" (its code 2328), once, through
   * restatements only, so a is the value's own parameter and what the other side hands it is what cannot be assigned.
   */
  function receivingParams(d) {
    const out = [];
    let c = typeof d.messageText === 'string' ? null : d.messageText;
    for (c = c?.next?.[0]; c; c = c.next?.[0]) {
      if (c.code === 2328) {
        const m = /^Types of parameters '([^']+)' and '([^']+)'/.exec(typeof c.messageText === 'string' ? c.messageText : '');
        // a second flip (a parameter of a parameter) hands the value back the other way: not followed
        let rest = c.next?.[0], again = false;
        for (; rest; rest = rest.next?.[0]) if (rest.code === 2328) again = true;
        if (m && !again) out.push(m[1]);
        break;
      }
      if (![2322, 2345, 2328].includes(c.code)) break; // a property, a return or another step: not the value's parameter
    }
    return out;
  }
  /** The value's parameter of that name, where a structured comment states it (or the whole signature is a comment's). */
  function fromParam(said, e, name) {
    let t;
    try { t = checker.getTypeAtLocation(e); } catch { return; }
    for (const sig of t?.getCallSignatures?.() ?? []) {
      const decl = sig.declaration;
      if (!decl) continue;
      const param = decl.parameters?.find((p) => ts.isIdentifier(p.name) && p.name.text === name);
      // its kind given whole by a comment: `/** @type {(a: K) => R} */ const f = (a) => ...`
      const host = decl.parent && (ts.isVariableDeclaration(decl.parent) || ts.isPropertyAssignment(decl.parent)) ? decl.parent : null;
      if (param && states(param)) note(said, param);
      else if (inComment(decl) || (host && ts.getJSDocType(host))) note(said, decl);
    }
  }

  /** Is e the place a value is put into: the name of a declaration, or the left of an assignment? */
  function isTarget(e) {
    const p = e.parent;
    if (!p) return false;
    if ((ts.isVariableDeclaration(p) || ts.isParameter(p) || ts.isPropertyDeclaration(p) || ts.isBindingElement(p)) && p.name === e) return true;
    return ts.isBinaryExpression(p) && p.left === e && p.operatorToken.kind === ts.SyntaxKind.EqualsToken;
  }

  /** d: the complaint; sf: its file; node: the deepest node at its start. */
  return function saidBy(d, sf, node) {
    const said = { own: false, providers: new Set() };
    // the whole expression the complaint points at (a complaint at `return` is about the value handed back)
    let e = node;
    const end = (d.start ?? 0) + (d.length ?? 0);
    while (e.parent && !ts.isSourceFile(e.parent) && e.parent.getStart(sf) === e.getStart(sf) && e.parent.end <= end) e = e.parent;
    if (ts.isReturnStatement(e) && e.expression) e = e.expression;
    // A value that cannot be assigned where it goes (design part 2, section 6): only the receiving side
    // counts, the parameter, field, variable or answer the value goes into. What the value handed over states is not
    // what the complaint contradicts. Where the complaint points at the receiving place itself (a declaration's name,
    // the left of an assignment), that place is read as before.
    const receivingOnly = ASSIGNS.has(d.code) && !isTarget(e);
    // A complaint inside a structured comment is about that comment.
    const at = deepAt(sf, d.start ?? 0);
    if (inComment(at)) note(said, at);
    const asked = receivingOnly ? [] : askedOf(node, e);
    // A name a file of another module does not export: that module's exports say so, for certain.
    if (NO_SUCH_EXPORT.has(d.code) || ((d.code === 2339 || d.code === 2551) && asked.some((x) => ts.isExpression(x) && isModuleNamespace(x)))) {
      for (const m of exportingModules([node, at], asked)) if (m !== mod.id) said.providers.add(m);
    }
    if (!receivingOnly) fromValue(said, e);
    // A function handed over whose parameter receives what the other side will hand it ("Types of parameters 'a' and
    // 'b' are incompatible": b's value goes into a): there the function's own parameter is the receiving side.
    if (receivingOnly) for (const name of receivingParams(d)) fromParam(said, e, name);
    fromExpected(said, e);
    // where a value written in place is held (an argument, a variable, a returned value)
    const holder = holderOf(e);
    if (holder !== e) fromExpected(said, holder);
    // a field asked of a value: the value's kind
    for (const x of asked) {
      if (ts.isParameter(x)) { if (states(x)) note(said, x); try { fromKind(said, checker.getTypeAtLocation(x)); } catch { /* no kind */ } }
      else fromValue(said, x);
    }
    // a call: the function it names
    let call = e;
    while (call && !ts.isCallExpression(call) && !ts.isNewExpression(call) && !ts.isStatement(call)) call = call.parent;
    // (for a complaint at an argument, only one about the number of arguments: the parameter answers the others)
    if (!receivingOnly && call && (ts.isCallExpression(call) || ts.isNewExpression(call)) && (call === e || call.expression === e || within(e, call.expression) || (ARITY.has(d.code) && call.arguments?.includes(e)))) {
      const decl = signatureOf(call)?.declaration;
      if (decl && (inComment(decl) || hasMark(decl) || decl.parameters?.some(states) || statesAnswer(decl))) note(said, decl);
      fromValue(said, call.expression);
    }
    // the places the complaint names as related; for a value that cannot be assigned, only those of the expected kind
    for (const r of d.relatedInformation ?? []) if (r.file && r.start !== undefined && (!receivingOnly || EXPECTED_FROM.has(r.code))) fromPlace(said, r.file, r.start);
    return said;
  };

  function isModuleNamespace(e) {
    const t = checker.getTypeAtLocation(e);
    return declsOf(t.symbol).some((x) => ts.isSourceFile(x));
  }
  /** The modules of the product files a complaint about a missing export names: the file an import (or an
   * @import, or import('...') in a comment) names, or the module namespace a name is asked of. */
  function exportingModules(places, asked) {
    const out = new Set();
    const add = (sym) => { for (const x of declsOf(sym)) if (ts.isSourceFile(x)) { const m = tree.moduleOfFile(x.fileName); if (m) out.add(m); } };
    for (let n of places) {
      while (n && !ts.isImportDeclaration(n) && !ts.isExportDeclaration(n) && !ts.isImportTypeNode(n) && !ts.isJSDocImportTag?.(n) && !ts.isStatement(n) && !ts.isJSDoc(n)) n = n.parent;
      const spec = n && (n.moduleSpecifier ?? (ts.isImportTypeNode(n) && ts.isLiteralTypeNode(n.argument) ? n.argument.literal : null));
      if (spec && ts.isStringLiteral(spec)) add(checker.getSymbolAtLocation(spec));
    }
    for (const a of asked) if (ts.isExpression(a)) add(checker.getTypeAtLocation(a).symbol);
    return out;
  }
}

/**
 * @param tree the product
 * @param moduleId the module whose own tests run this check
 * @param opts { files: paths relative to the product (only these files' disagreements), analysis: a reading of the
 *   whole product already made ({ program }), to reuse, read: a module's uses data (usesread.mjs usesReader; by
 *   default its uses file in the tree's folder) }
 */
export function check(tree, moduleId, opts = {}) {
  loadReader();
  const mod = tree.byId.get(moduleId);
  if (!mod) throw new Error(`no such module: ${moduleId}`);
  const read = opts.read ?? null;
  // The module's files and the interface files of the providers it declares (its uses file, or its imports).
  const ownProgram = () => makeProgram([...mod.files, ...declaredUses(tree, mod, { read }).providers.flatMap((u) => tree.byId.get(u)?.public ?? [])]);
  let program = opts.analysis?.program ?? ownProgram();
  let checker = program.getTypeChecker();
  let saidBy = makeClaims(checker, tree, mod);
  let hostGap = makeHostGap(checker);
  const refusals = [];
  const cannotTell = [];
  const moduleOfDecl = (decl) => tree.moduleOfFile(decl.getSourceFile().fileName);
  const rel = (f) => path.relative(tree.root, f).split(path.sep).join('/');
  const only = opts.files ? new Set(opts.files.map((f) => f.replace(/^\.\//, ''))) : null;
  const guardedGet = (node) => {
    let top = node;
    while (top.parent && !ts.isStatement(top)) top = top.parent;
    const gets = [];
    walk(top, (m) => { if (ts.isCallExpression(m) && ts.isPropertyAccessExpression(m.expression) && m.expression.name.text === 'get' && m.arguments.length === 1) gets.push(`${m.expression.expression.getText()}.has(${m.arguments[0].getText()})`); });
    // a variable set from X.get(K) and used here
    walk(top, (m) => {
      if (!ts.isIdentifier(m)) return;
      const d = checker.getSymbolAtLocation(m)?.declarations?.[0];
      if (d && ts.isVariableDeclaration(d) && d.initializer && ts.isCallExpression(d.initializer) && ts.isPropertyAccessExpression(d.initializer.expression) && d.initializer.expression.name.text === 'get' && d.initializer.arguments.length === 1) gets.push(`${d.initializer.expression.expression.getText()}.has(${d.initializer.arguments[0].getText()})`);
    });
    if (!gets.length) return false;
    // set when missing, just before: if (!X.has(K)) X.set(K, ...);
    const block = top.parent;
    if (block && (ts.isBlock(block) || ts.isSourceFile(block))) {
      for (const st of block.statements) {
        if (st === top) break;
        if (ts.isIfStatement(st) && /^!/.test(st.expression.getText().trim())) {
          const cond = st.expression.getText().replace(/\s+/g, '');
          for (const g of gets) {
            const [x, k] = g.replace(/\s+/g, '').split('.has(');
            if (cond.includes(`!${x}.has(${k}`) && st.thenStatement.getText().replace(/\s+/g, '').includes(`${x}.set(${k.replace(/\)$/, '')}`)) return true;
          }
        }
      }
    }
    for (let a = node.parent; a; a = a.parent) {
      const cond = ts.isIfStatement(a) || ts.isWhileStatement(a) ? a.expression : ts.isConditionalExpression(a) ? a.condition : ts.isBinaryExpression(a) && a.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken ? a.left : null;
      if (cond && gets.some((g) => cond.getText().replace(/\s+/g, '').includes(g.replace(/\s+/g, '')))) return true;
      if (ts.isFunctionLike(a)) break;
    }
    return false;
  };

  const checkFile = (f) => {
    const sf = program.getSourceFile(f);
    if (!sf) return;
    const isTest = mod.tests.includes(f);
    // In a test file, the first argument of a deliberate error assertion may carry a wrong-typed value on purpose.
    const errorSpans = isTest ? errorAssertionSpans(sf) : null;

    // Calls by a name the reader cannot read: "cannot tell" for the call and for the uses of its answer.
    const unreadCalls = [];
    walk(sf, (n) => { if (ts.isCallExpression(n)) { const c = carrierOf(checker, n); if (c?.kind === 'op' && c.names === null) unreadCalls.push(n); } });
    const fromUnread = (node, depth = 0, unreadCalls_ = unreadCalls) => {
      const unreadCalls = unreadCalls_;
      if (!unreadCalls.length || depth > 4) return false;
      if (unreadCalls.some((c) => within(node, c))) return true;
      let e = node;
      // a complaint about a field (status.state) names the field: start from the whole expression
      while (e.parent && (ts.isPropertyAccessExpression(e.parent) || ts.isElementAccessExpression(e.parent)) && e.parent.expression !== e) e = e.parent;
      while (e && (ts.isPropertyAccessExpression(e) || ts.isElementAccessExpression(e) || ts.isCallExpression(e) || ts.isAwaitExpression(e) || ts.isParenthesizedExpression(e))) e = e.expression;
      if (!e || !ts.isIdentifier(e)) return false;
      const s = checker.getSymbolAtLocation(e);
      const d = s?.declarations?.[0];
      if (!d) return false;
      const vd = ts.isBindingElement(d) ? d.parent?.parent : d;
      if (vd && ts.isVariableDeclaration(vd) && vd.initializer) return unreadCalls.some((c) => within(c, vd.initializer)) || fromUnread(vd.initializer, depth + 1, unreadCalls);
      return false;
    };

    const diagnostics = [...program.getSyntacticDiagnostics(sf), ...program.getSemanticDiagnostics(sf)];
    // Calls of the host that its description, written too small, does not take (`statSync(path, { bigint: true })`):
    // the reader then gives the call's answer the kind of a signature that does not fit, so a complaint about the use of
    // that answer rests on the same gap in the description, and is "cannot tell" with it (the owner's decision H).
    const gapCalls = [];
    for (const d of diagnostics) {
      if (!SIGNATURE.has(d.code)) continue;
      const node = nodeAt(sf, d.start ?? 0);
      if (!hostGap(d, ts.flattenDiagnosticMessageText(d.messageText, ' '), node)) continue;
      let c = node;
      while (c && !ts.isCallExpression(c) && !ts.isNewExpression(c) && !ts.isStatement(c)) c = c.parent;
      if (c && !ts.isStatement(c)) gapCalls.push(c);
    }
    for (const d of diagnostics) {
      const text = ts.flattenDiagnosticMessageText(d.messageText, ' ');
      const at = where(d, tree.root);
      const node = nodeAt(sf, d.start ?? 0);
      // A deliberate wrong-typed value inside a test's error assertion: not one of the two approved refusals (fault D).
      if (errorSpans && errorSpans.some(([s, e]) => (d.start ?? 0) >= s && (d.start ?? 0) < e)) {
        cannotTell.push({ at, code: d.code, why: 'a value deliberately exercised in an error assertion (assert.throws/rejects)', text });
        continue;
      }
      // A missing name of a closed set of names is a real disagreement, though the reader files it with the unstated kinds.
      // Iteration 4: a complaint of the comment parser inside a comment; Node names the reader is not told of;
      // filter(Boolean), which removes the missing values the reader still sees.
      if (d.code === 1003 && ts.getTokenAtPosition && isInsideComment(sf, d.start ?? 0)) { cannotTell.push({ at, code: d.code, why: 'the comment parser stumbled inside a comment', text }); continue; }
      if ((d.code === 2304 || d.code === 2552) && /'(crypto|fetch|performance|Buffer|AbortController|AbortSignal|Blob|Response|Request|Headers|FormData|WebSocket|global|globalThis|require|module|exports|__dirname|__filename|setImmediate|clearImmediate)'/.test(text)) { cannotTell.push({ at, code: d.code, why: "a Node name the reader is not told of", text }); continue; }
      if ([2322, 2345, 2532, 18048].includes(d.code)) { let st = node; while (st.parent && !ts.isStatement(st)) st = st.parent; if (/\.filter\(\s*Boolean\s*\)/.test(st.getText())) { cannotTell.push({ at, code: d.code, why: 'filter(Boolean), which the reader does not understand', text }); continue; } }
      if (isUnstatedKind(d.code) && !(d.code === 7053 && /Property '[^']+' does not exist on type/.test(text))) {
        cannotTell.push({ at, code: d.code, why: 'a kind that no comment states', text });
        continue;
      }
      if (CANNOT_TELL.has(d.code) && !(d.code === 2307 && /['"]\.\.?\//.test(text))) {
        cannotTell.push({ at, code: d.code, why: CANNOT_TELL.get(d.code), text });
        continue;
      }
      let expr = node;
      while (expr.parent && !ts.isStatement(expr.parent) && !ts.isCallExpression(expr)) expr = expr.parent;
      if (fromUnread(node) || (ts.isCallExpression(expr) && unreadCalls.includes(expr))) {
        cannotTell.push({ at, code: d.code, why: 'a call by a name the reader cannot read, or the use of its answer', text });
        continue;
      }
      // Iteration 3: Map.has(k) guarding Map.get(k) is "cannot tell", whatever module the value's kind comes from.
      if (guardedGet(node)) {
        cannotTell.push({ at, code: d.code, why: 'a get guarded by has, which the reader cannot see', text });
        continue;
      }
      // Iteration 7 (tool change 34): a property missing from something the tool's own description of Node describes
      if ([2339, 2551].includes(d.code) && ts.isPropertyAccessExpression(node.parent) && node.parent.name === node) {
        const rt = checker.getTypeAtLocation(node.parent.expression);
        if ([rt.symbol, rt.aliasSymbol].some((s) => (s?.declarations ?? []).some((x) => x.getSourceFile().fileName === NODE_DESCRIPTION))) { cannotTell.push({ at, code: d.code, why: "a part of Node the tool's description of Node leaves out", text }); continue; }
      }
      // A complaint that rests only on the tool's description of the host, which leaves out or writes too small what the
      // code uses (`new TextDecoder(label, options)`): the host is neither a comment of the module nor a provider's stated
      // interface, so never a refusal (the owner's decision H, 27 Nov 2026; the same judgement as the reading's, refs.mjs).
      if (hostGap(d, text, node)) { cannotTell.push({ at, code: d.code, why: "a part of the host the tool's description of it leaves out or writes too small", text }); continue; }
      if (fromUnread(node, 0, gapCalls)) { cannotTell.push({ at, code: d.code, why: "the use of the answer of a call of the host that the tool's description of it writes too small", text }); continue; }
      // Iteration 6: a property added to an error object (err.code = '...'), Node's own way.
      if (d.code === 2339 && ts.isPropertyAccessExpression(node.parent) && node.parent.name === node) {
        const rt = checker.getTypeAtLocation(node.parent.expression);
        if ((rt.symbol?.declarations ?? []).some((x) => x.getSourceFile().isDeclarationFile) && /Error$/.test(rt.symbol?.name ?? '')) { cannotTell.push({ at, code: d.code, why: 'a property added to an error object', text }); continue; }
      }
      // Asking a list or set whether it holds a value wider than its own kind: the reader types it too narrowly.
      const call = node.parent?.parent && ts.isCallExpression(node.parent.parent) ? node.parent.parent : node.parent && ts.isCallExpression(node.parent) ? node.parent : null;
      if (d.code === 2345 && call && ts.isPropertyAccessExpression(call.expression) && MEMBERSHIP.has(call.expression.name.text)) {
        cannotTell.push({ at, code: d.code, why: 'a membership question the reader types too narrowly', text });
        continue;
      }
      // Which kind of disagreement: does the statement name, or hold a value of, anything declared in another module?
      let stmt = node;
      while (stmt.parent && !ts.isStatement(stmt) && !ts.isSourceFile(stmt.parent) && !ts.isJSDoc(stmt)) stmt = stmt.parent;
      const others = new Set();
      const noteDecls = (decls) => { for (const decl of decls ?? []) { const m = moduleOfDecl(decl); if (m && m !== moduleId) others.add(m); } };
      walk(stmt, (n) => {
        if (!ts.isIdentifier(n)) return;
        let s = checker.getSymbolAtLocation(n);
        if (s && s.flags & ts.SymbolFlags.Alias) { try { s = checker.getAliasedSymbol(s); } catch { s = undefined; } }
        noteDecls(s?.declarations);
        const t = checker.getTypeAtLocation(n);
        noteDecls(t.aliasSymbol?.declarations); noteDecls(t.symbol?.declarations);
        for (const u of t.flags & ts.TypeFlags.Union ? t.types : []) { noteDecls(u.aliasSymbol?.declarations); noteDecls(u.symbol?.declarations); }
      });
      for (const r of d.relatedInformation ?? []) { const m = r.file && tree.moduleOfFile(r.file.fileName); if (m && m !== moduleId) others.add(m); }
      // Iteration 5: "possibly missing" about a value the language's own library hands back (pop, shift, find, at,
      // Map.get), or one taken from such a call, is "cannot tell".
      if (POSSIBLY_UNDEFINED.has(d.code)) {
        const fromLib = (x, depth = 0) => {
          while (ts.isParenthesizedExpression(x) || ts.isNonNullExpression(x)) x = x.expression;
          if (ts.isCallExpression(x)) { let sg; try { sg = checker.getResolvedSignature(x); } catch {} return !!sg?.declaration?.getSourceFile().isDeclarationFile; }
          if (ts.isPropertyAccessExpression(x) && depth < 4) return fromLib(x.expression, depth + 1);
          if (ts.isIdentifier(x) && depth < 4) { const dcl = checker.getSymbolAtLocation(x)?.declarations?.[0]; if (dcl && ts.isVariableDeclaration(dcl) && dcl.initializer) return fromLib(dcl.initializer, depth + 1); }
          return false;
        };
        const target = ts.isPropertyAccessExpression(node.parent) && node.parent.name === node ? node.parent.expression : node;
        if (fromLib(target)) { cannotTell.push({ at, code: d.code, why: "a value the language's own library may hand back missing", text }); continue; }
      }
      // "Possibly undefined" about a value that comes only from the module's own code: the reader cannot tell.
      if (POSSIBLY_UNDEFINED.has(d.code) && !others.size) {
        cannotTell.push({ at, code: d.code, why: "a value of the module's own that may be missing, guarded where the reader cannot see", text });
        continue;
      }
      // Refused only where a structured comment states what the complaint contradicts (makeClaims): a provider's
      // stated interface (b), or this module's own comments (a). On plain code, the reader cannot tell.
      const said = saidBy(d, sf, node);
      if (!said.providers.size && !said.own) {
        cannotTell.push({ at, code: d.code, why: 'plain code: no structured comment states what this contradicts', text });
        continue;
      }
      refusals.push({
        at, code: d.code, text,
        kind: said.providers.size ? `(b) code disagrees with the stated interface of ${[...said.providers].join(', ')}` : `(a) a comment disagrees with ${isTest ? "this module's tests" : "this module's code"}`,
      });
    }
  };

  for (const f of mod.files) {
    if (only && !only.has(rel(f))) continue;
    try { checkFile(f); } catch (e) {
      if (!outOfStack(e)) throw e;
      // The reader itself (TypeScript) follows some expressions by recursion: one nested deeply enough (thousands of
      // terms in one function) runs it out of stack. Not read: "cannot tell", never a refusal. Its state after that is
      // not to be trusted, so the files after it are read afresh.
      cannotTell.push({ at: rel(f), code: 'stack', why: 'the reader ran out of stack on this file (an expression nested too deeply to follow): not read', text: e.message });
      program = ownProgram(); checker = program.getTypeChecker(); saidBy = makeClaims(checker, tree, mod); hostGap = makeHostGap(checker);
    }
  }

  declaredUsesCheck(tree, mod, refusals, cannotTell, only, read);
  return { module: moduleId, refused: refusals.length > 0, refusals, cannotTell };
}

/**
 * Declared uses against the order (design part 2, section 6). A module's declared uses are the providers its uses file
 * names, which the tool writes from its code and tests (usesfile.mjs), so they match its imports by construction; a
 * module with no uses file yet declares the modules its code and tests import (build text 1b, command 18). A use of a
 * module that is not before this one in the order disagrees: the providers and the order faults its uses file names,
 * read against the order as it stands now. A place outside the coding standard that may refer to such a module is
 * "cannot tell", never refused, with what it waits on (the uses file does not keep what the place is); so is an import
 * the tool cannot read or follow.
 */
function declaredUsesCheck(tree, mod, refusals, cannotTell, only, read) {
  const d = declaredUses(tree, mod, { read });
  const notBefore = (id) => { const o = tree.byId.get(id); return o && o.index >= mod.index ? o : null; };
  const why = (o) => `${o.index === mod.index ? 'this module itself' : 'later in the order'} (line ${o.index + 1} of the order file; ${mod.id} is line ${mod.index + 1}): a module may use only modules before it; if the use is needed, it is ARCH's to settle`;
  const kind = 'a use of a module that is not before this one';
  if (d.from === 'imports') {
    for (const c of d.cannot) cannotTell.push({ at: c.at, code: 'import', why: c.why, text: c.text });
    for (const [other, places] of d.imported) {
      const o = notBefore(other);
      if (!o) continue;
      for (const p of places) if (!only || only.has(p.file)) refusals.push({ at: p.at, code: 'uses', text: `imports ${other}, which is ${why(o)}`, kind });
    }
    return;
  }
  const faults = d.data.orderFaults ?? [];
  for (const p of d.data.providers ?? []) {
    const o = notBefore(p);
    if (o && !faults.some((f) => f.provider === p)) refusals.push({ at: d.file, code: 'uses', text: `its uses file names ${p}, which is ${why(o)}`, kind });
  }
  for (const f of faults) {
    const o = notBefore(f.provider);
    if (!o || (only && !only.has(f.file))) continue;
    refusals.push({ at: `${f.file}:${f.line}`, code: 'uses', text: `uses ${f.provider} ${f.item} (${f.type}), and ${f.provider} is ${why(o)}`, kind });
  }
  for (const x of d.data.outside ?? []) {
    const later = placeMayRefer(x).filter((m) => m !== '*' && notBefore(m));
    if (!later.length || (only && !only.has(x.file))) continue;
    cannotTell.push({ at: `${x.file}:${x.line}`, code: x.rule, why: `a place outside the coding standard (${x.rule}) that may refer to ${later.join(', ')}, later in the order`, text: `waits on ${x.waitsOn ?? 'nothing named'}` });
  }
}

// ---- comments-only verification ----

/** A file's running code as a tree with comments and grouping parentheses left out. */
const isBoundTestStatement = (st) => ts.isExpressionStatement(st) && isTestCall(st.expression) && /^bound\s/.test(testName(st.expression) ?? '');

/** A file's running code; with withoutBoundTests, its top-level tests named for a bound are left out. */
function shape(file, withoutBoundTests = false) {
  const text = fs.readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.ES2022, true, ts.ScriptKind.JS);
  if (!withoutBoundTests) return shapeOfNode(sf);
  return sf.statements.filter((st) => !isBoundTestStatement(st)).map((st) => shapeOfNode(st)).join('');
}

/** The names (without 'bound ') of top-level tests named for a bound that are in the after file and not the before. */
function addedBoundTests(before, after) {
  const names = (file) => ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.ES2022, true, ts.ScriptKind.JS).statements
    .filter(isBoundTestStatement).map((st) => st.expression.arguments[0].text.replace(/^bound\s+/, '').replace(/\s+/g, ' ').trim());
  const b = new Set(names(before));
  return names(after).filter((n) => !b.has(n));
}

/** Names of calls that name a test or a group of tests. */
const TEST_CALLS = new Set(['test', 'it', 'describe', 'suite']);
/**
 * Is this a call that names a test or a group of tests (test, it, describe, or t.test)? A member call counts only on
 * the test runner itself or a test's context: `x.test(...)` on a name imported from node:test, or on a parameter of a
 * function handed to a test call. Any other `.test(...)` (a RegExp's) is no test.
 */
export const isTestCall = (n) => ts.isCallExpression(n) && (ts.isIdentifier(n.expression) ? TEST_CALLS.has(n.expression.text)
  : ts.isPropertyAccessExpression(n.expression) && TEST_CALLS.has(n.expression.name.text) && ts.isIdentifier(n.expression.expression) && isRunnerOrContext(n.expression.expression));
const TEST_MODULES = new Set(['node:test', 'test']);
const runnerNames = new WeakMap();
function isRunnerOrContext(id) {
  const sf = id.getSourceFile();
  if (!runnerNames.has(sf)) {
    const names = new Set();
    for (const st of sf.statements) {
      const c = ts.isImportDeclaration(st) && ts.isStringLiteral(st.moduleSpecifier) && TEST_MODULES.has(st.moduleSpecifier.text) ? st.importClause : null;
      if (!c) continue;
      if (c.name) names.add(c.name.text);
      const b = c.namedBindings;
      if (b && ts.isNamespaceImport(b)) names.add(b.name.text);
      else if (b) for (const e of b.elements) names.add(e.name.text);
    }
    runnerNames.set(sf, names);
  }
  // the nearest function that declares the name: a test's context where that function is handed to a test call
  for (let p = id.parent; p; p = p.parent) {
    if (!ts.isFunctionLike(p) || !p.parameters?.some((q) => ts.isIdentifier(q.name) && q.name.text === id.text)) continue;
    return !!p.parent && ts.isCallExpression(p.parent) && p.parent.arguments.includes(p) && isTestCall(p.parent);
  }
  return runnerNames.get(sf).has(id.text);
}
const testName = (n) => { const a0 = n.arguments[0]; return a0 && (ts.isStringLiteral(a0) || ts.isNoSubstitutionTemplateLiteral(a0)) ? a0.text : null; };


function shapeOfNode(root) {
  const out = [];
  // A grouping parenthesis writes nothing of its own: only what it holds (its one child).
  const enter = (n) => {
    if (ts.isParenthesizedExpression(n)) return true;
    if (n.kind >= ts.SyntaxKind.FirstJSDocNode && n.kind <= ts.SyntaxKind.LastJSDocNode) return false;
    let leaf = '';
    if (ts.isIdentifier(n) || ts.isPrivateIdentifier(n)) leaf = n.text;
    else if (ts.isStringLiteral(n) || ts.isNumericLiteral(n) || ts.isBigIntLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isRegularExpressionLiteral(n)) leaf = n.text;
    else if (n.kind === ts.SyntaxKind.TemplateHead || n.kind === ts.SyntaxKind.TemplateMiddle || n.kind === ts.SyntaxKind.TemplateTail) leaf = n.text;
    const chain = n.flags & ts.NodeFlags.OptionalChain ? '?' : '';
    out.push(`(${n.kind}${chain}${leaf ? ':' + JSON.stringify(leaf) : ''}`);
    return true;
  };
  const leave = (n) => {
    if (ts.isParenthesizedExpression(n)) return;
    // Tokens such as operators are not children in the tree: keep them.
    if (ts.isBinaryExpression(n)) out.push(`op${n.operatorToken.kind}`);
    if (ts.isPrefixUnaryExpression(n) || ts.isPostfixUnaryExpression(n)) out.push(`op${n.operator}`);
    if (ts.isVariableDeclarationList(n)) out.push(`decl${n.flags & ts.NodeFlags.BlockScoped}`);
    out.push(')');
  };
  forEachNode(root, enter, { leave });
  return out.join('');
}

/**
 * Did a change to one module touch comments only? Compares each file's running code with comments and grouping
 * parentheses left out (a parenthesis added around a value to attach a kind to it changes nothing that runs).
 */
export function commentsOnly(beforeTree, afterTree, moduleId) {
  const mb = beforeTree.byId.get(moduleId), ma = afterTree.byId.get(moduleId);
  const boundLinesAfter = new Set();
  for (const f of ma.src) {
    const sf = ts.createSourceFile(f, fs.readFileSync(f, 'utf8'), ts.ScriptTarget.ES2022, true, ts.ScriptKind.JS);
    walk(sf, (n) => { for (const doc of n.jsDoc ?? []) for (const tag of doc.tags ?? []) if (tag.tagName.text === 'bound') boundLinesAfter.add(tagText(tag)); });
  }
  const rel = (m, t) => m.files.map((f) => path.relative(t.root, f)).sort();
  const fb = rel(mb, beforeTree), fa = rel(ma, afterTree);
  const files = [];
  let ok = JSON.stringify(fb) === JSON.stringify(fa);
  for (const f of new Set([...fb, ...fa])) {
    const pb = path.join(beforeTree.root, f), pa = path.join(afterTree.root, f);
    if (!fs.existsSync(pb) || !fs.existsSync(pa)) { files.push({ file: f, same: false, why: 'file added or removed' }); ok = false; continue; }
    const isTest = ma.tests.includes(pa);
    // Iteration 3: in a test file, tests named for a bound that this step adds are allowed (rule 4 needs them);
    // everything else that runs must be unchanged.
    const added = isTest ? addedBoundTests(pb, pa) : [];
    const same = isTest ? shape(pb, true) === shape(pa, true) && added.every((t) => boundLinesAfter.has(t)) : shape(pb) === shape(pa);
    const textSame = fs.readFileSync(pb, 'utf8') === fs.readFileSync(pa, 'utf8');
    files.push({ file: f, same, textChanged: !textSame, ...(added.length ? { addedBoundTests: added } : {}) });
    if (!same) ok = false;
  }
  return { module: moduleId, same: ok, files };
}
