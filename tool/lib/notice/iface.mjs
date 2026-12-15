// A module's interface record (design part 2, section 10, rule 6): each item's means as the merge compares them
// (compareItem, memberChanges), made from one side's moduleMeans and holding only the module's own facts: every kind declared
// in another module (a kind written by its name, a class's instances) is written `{ k: 'named', name, args }`, and a bound
// line written only on another module's kind as `the bound lines of <module>.<kind>`, so a provider's change never makes a
// user's record stale (rule 6's second sentence). The store keeps it as the module's interface rows (rows.mjs ifaceRows),
// read only by the preflight (design section 3, "Push"), which compares them as written. So a record holds only the parts
// that tell (requirement 24): the provider's errors and channels are not in it, nor an item's code (its implementation, a
// type error in it included) nor a constant's value within its type (the owner's words of 14 December 2026).
// The store's rows write each item's record each part once (rows.mjs packed).
import { formKey, originOf, settle } from './canon.mjs';

/** The parts of an item's means a record keeps: those that tell, as compareItem, memberChanges and onlyInside read them. */
const KEPT = ['kind', 'accepts', 'handsBack', 'side', 'optional', 'message', 'bounds', 'instances', 'program', 'needsThis'];

/** A form with each kind of another module than `own` written by its name (and the arguments it was written with). */
function byReference(c, own, memo) {
  if (!c || typeof c !== 'object') return c;
  if (memo.has(c)) return memo.get(c);
  const o = originOf(c);
  let out;
  if (o?.module && o.module !== own) {
    out = { k: 'named', name: `${o.module}.${o.name}`, ...(o.cls ? { cls: true } : {}), ...(o.args.length ? { args: o.args } : {}) };
  } else if (Array.isArray(c)) out = c.map((x) => byReference(x, own, memo));
  else {
    out = {};
    for (const [k, v] of Object.entries(c)) out[k] = byReference(v, own, memo);
    // a union's or joined kind's members in the order of their forms here, as canon.mjs orders them by their full forms: a
    // provider's kind, written by its name, then sorts by its name, so a change inside it moves no member
    if ((out.k === 'union' || out.k === 'and') && Array.isArray(out.of)) {
      const seen = new Map();
      for (const x of out.of) seen.set(formKey(x), x);
      out.of = [...seen.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map((e) => e[1]);
    }
  }
  // made of parts settled already and never changed after, it is settled (canon.mjs): the members above are ordered by
  // their formKey, which on a form not kept is worked out along every path to a shared part (civicsmith, 10 Dec 2026)
  memo.set(c, settle(out));
  return out;
}

/** An item's bound lines, each written only on another module's kind named by that kind (listing.mjs boundsFrom). */
function boundsByReference(lines, own, from) {
  const out = new Set();
  for (const l of lines ?? []) {
    const keys = [...(from?.get(l) ?? [])];
    if (keys.length && keys.every((k) => k.slice(0, k.indexOf('.')) !== own)) for (const k of keys) out.add(`the bound lines of ${k}`);
    else out.add(l);
  }
  return [...out].sort();
}

/**
 * The record of one module's items, from its means on one side (means.mjs meansSideOf: { items, boundsFrom }), worked out in
 * the process that worked the means out (the kinds' origins are kept there only): { item: its means by reference }.
 */
export function interfaceRecord(side, moduleId) {
  const memo = new Map();
  const items = {};
  for (const name of Object.keys(side.items).sort()) {
    const it = side.items[name];
    const r = {};
    for (const k of KEPT) {
      if (it[k] === undefined) continue;
      r[k] = k === 'accepts' || k === 'handsBack' ? byReference(it[k], moduleId, memo) : k === 'bounds' ? boundsByReference(it[k], moduleId, side.boundsFrom) : it[k];
    }
    items[name] = r;
  }
  return items;
}
