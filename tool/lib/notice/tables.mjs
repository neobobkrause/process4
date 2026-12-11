// R23 (build text 2c): a data table's kind does not change with its entries. A kind that lists a table's entries changes
// when one is added, so every module that uses the item is told; an open kind (a list, a map, an index signature) does not.
// What counts as a table is read from the kind alone, never from intent: a tuple, a list of literals, or an object, whose
// every entry holds the same shape of data, of any size from two entries (one value is no list). A deliberately closed
// set, whose users should hear of a new value, is marked `@closed` on its export (the owner's decision, 11 Dec 2026).
import { ts, typeText } from './ts.mjs';

/** The fewest entries a kind lists for it to be read as a table: one value is no list. */
export const TABLE_MIN = 2;

// the reader is loaded when a product is read (ts.mjs), so its flags are read then
const literal = (t) => !!(t.flags & (ts.TypeFlags.StringLiteral | ts.TypeFlags.NumberLiteral | ts.TypeFlags.BigIntLiteral | ts.TypeFlags.BooleanLiteral | ts.TypeFlags.EnumLiteral));
const isObj = (t) => !!(t.flags & ts.TypeFlags.Object);
const callable = (t) => isObj(t) && (t.getCallSignatures().length > 0 || t.getConstructSignatures().length > 0);

/**
 * A plain object kind whose members are listed by name: not a class, an array, a generic reference (Map, Set, Promise),
 * a function, or a kind with an index signature.
 */
function listedObject(checker, t) {
  if (!isObj(t) || callable(t) || checker.isArrayType(t) || checker.isTupleType(t)) return false;
  if (t.objectFlags & (ts.ObjectFlags.Class | ts.ObjectFlags.Reference)) return false;
  return checker.getIndexInfosOfType(t).length === 0;
}

/** The shape of an entry's data, its literals widened, so `{ text: 'a' }` and `{ text: 'b' }` are one shape. */
function shapeOf(checker, t, depth = 0) {
  if (literal(t)) return typeText(checker, checker.getBaseTypeOfLiteralType(t));
  if (depth < 2 && listedObject(checker, t)) {
    return `{${checker.getPropertiesOfType(t).map((p) => `${p.name}:${shapeOf(checker, checker.getTypeOfSymbol(p), depth + 1)}`).sort().join(';')}}`;
  }
  if (depth < 2 && (checker.isArrayType(t) || checker.isTupleType(t))) return `[${[...new Set((checker.getTypeArguments(t) ?? []).map((a) => shapeOf(checker, a, depth + 1)))].join('|')}]`;
  return typeText(checker, t);
}

/**
 * Whether a kind lists a data table's entries, so that one more entry changes it: `{ form, entries }`, or null for an open
 * kind or one that is not a table. `isHost(t)` says the kind is the host's (Node's, the language's), never a table here.
 */
export function closedTable(checker, t, isHost = () => false) {
  if (!t) return null;
  const a = checker.getAwaitedType(t) ?? t;
  if (isHost(a) && !checker.isTupleType(a) && !checker.isArrayType(a)) return null;
  let found = null;
  if (checker.isTupleType(a)) {
    // a list of values of one shape, not a pair of different things (`[number, string]`)
    const els = checker.getTypeArguments(a) ?? [];
    if (new Set(els.map((e) => shapeOf(checker, e))).size === 1) found = { form: 'a tuple', entries: els.length };
  } else if (checker.isArrayType(a)) {
    const e = (checker.getTypeArguments(a) ?? [])[0];
    // the literals written out as the element kind; not `boolean[]`, nor a list of a named kind (`RoomKind[]`), whose set is that kind's own
    const lits = e && e.flags & ts.TypeFlags.Union && !(e.flags & ts.TypeFlags.Boolean) && !e.aliasSymbol ? e.types.filter(literal) : [];
    if (lits.length && lits.length === e.types.length) found = { form: 'a list of its literal entries', entries: lits.length };
  } else if (listedObject(checker, a)) {
    const members = checker.getPropertiesOfType(a);
    const shapes = new Set(members.map((p) => checker.getTypeOfSymbol(p)).map((m) => (callable(m) ? null : shapeOf(checker, m))));
    if (members.length && shapes.size === 1 && !shapes.has(null)) found = { form: 'an object listing its keys', entries: members.length };
  }
  return found && found.entries >= TABLE_MIN ? found : null;
}
