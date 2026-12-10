// A module's interface record (design part 2, section 10, rule 6; the owner's choice A of 9 Dec 2026: interface records kept
// in the store and compared at a push). It is each item's means as notify compares them (compareItem, memberChanges), made
// from one side's moduleMeans and holding only the module's own facts: every kind declared in another module (a kind written
// by its name, a class's instances) is written `{ k: 'named', name, args }`, and a bound line written only on another
// module's kind as `the bound lines of <module>.<kind>`, so a provider's change never makes a user's record stale (rule 6's
// second sentence). The provider's errors and channels are not in it at all: they tell no one, and the means already name the
// providers' parts they take in by reference (`takesIn`, which the uses data keeps). One part the module's own code holds can
// still change with a provider: its type errors (the owner's ruling (2), 9 Dec: compared all the same, and a difference in them
// at a push is said to be one a provider's change may have made).
//
// "One tool-and-reader version" (rule 6, first sentence; PROCESS's ruling (1), 9 Dec 2026) is `means_version`, a digest of
// the code that makes the means and this record (MEANS_FILES), with the reader's version beside it: a record is compared only
// with a side made by the same two, else both sides are worked out afresh from the code. A change to any other part of the
// tool makes no record stale; a change to these files makes every record stale.
//
// A record's forms are written each part once (`{ form, parts, texts, top }`, every object or list a numbered part, a part's
// own object values written `{ '#': n }`, and each text of more than 8 characters once, written `{ $: n }`), as canon.mjs keeps
// them in memory: a form written out in full repeats the same parts on every path down to it.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { formKey, originOf, settle } from './canon.mjs';
import { readerVersion } from './ts.mjs';

/**
 * The files whose code makes an item's means and its record: means.mjs and what it imports in this folder, the
 * descriptions of the host the reading reads, and this file. A test holds the list to that import closure.
 */
export const MEANS_FILES = ['means.mjs', 'listing.mjs', 'canon.mjs', 'carriers.mjs', 'ts.mjs', 'model.mjs', 'iface.mjs', 'node.d.ts', 'host.d.ts', 'standard.d.ts'];

/** The record's own form: raise it when what a record holds or how it is written changes. */
export const RECORD_FORM = 1;

let version = null;
/** The digest of MEANS_FILES as this copy of the tool holds them (rule 6's tool version for a record). */
export function meansVersion() {
  if (version) return version;
  const h = createHash('sha256').update(`record form ${RECORD_FORM}\0`);
  for (const f of MEANS_FILES) h.update(f).update('\0').update(readFileSync(new URL(`./${f}`, import.meta.url))).update('\0');
  version = h.digest('hex').slice(0, 32);
  return version;
}

/** The reader's version a record names. */
export const recordReader = () => `typescript ${readerVersion()}`;

/**
 * A type error as a record keeps it: a digest of its text. A comparison asks only whether the head's code has an error the
 * tip's had not (notice.mjs newTypeError), so the digest answers it as the text does, at a tenth of the size: code not yet
 * kept to the standard has hundreds, each item listing those of the code it reaches (measured on the tool's own lib/ read as
 * one module: their texts made nearly all of a 627 KB record).
 */
const errorToken = (text) => createHash('sha256').update(String(text)).digest('hex').slice(0, 12);

/** The parts of an item's means a record keeps: what compareItem, memberChanges and onlyInside read, and a constant's value. */
const KEPT = ['kind', 'accepts', 'handsBack', 'side', 'optional', 'value', 'message', 'bounds', 'instances', 'program', 'needsThis', 'typeErrors', 'code'];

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
      r[k] = k === 'accepts' || k === 'handsBack' ? byReference(it[k], moduleId, memo) : k === 'bounds' ? boundsByReference(it[k], moduleId, side.boundsFrom)
        : k === 'typeErrors' ? [...new Set(it[k].map(errorToken))].sort() : it[k];
    }
    items[name] = r;
  }
  return items;
}

/** A record's items written each part once, and each longer text once: { form, parts, texts, top }. */
export function encodeRecord(items) {
  const parts = [];
  const texts = [];
  const ids = new Map();
  const byText = new Map();
  const textIds = new Map();
  const enc = (v) => {
    if (typeof v === 'string' && v.length > 8) {
      if (!textIds.has(v)) { textIds.set(v, texts.length); texts.push(v); }
      return { $: textIds.get(v) };
    }
    if (!v || typeof v !== 'object') return v;
    if (ids.has(v)) return { '#': ids.get(v) };
    const own = Array.isArray(v) ? v.map(enc) : Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, enc(x)]));
    const text = JSON.stringify(own);
    let id = byText.get(text);
    if (id === undefined) { id = parts.length; parts.push(own); byText.set(text, id); }
    ids.set(v, id);
    return { '#': id };
  };
  const top = enc(items)['#'];
  return { form: RECORD_FORM, parts, texts, top };
}

/** A record's items again, from encodeRecord's form (each part made once); null where the form is not this one. */
export function decodeRecord(r) {
  if (!r || r.form !== RECORD_FORM || !Array.isArray(r.parts) || !Array.isArray(r.texts) || !Number.isInteger(r.top)) return null;
  const made = new Map();
  const dec = (id) => {
    if (made.has(id)) return made.get(id);
    const p = r.parts[id];
    const out = Array.isArray(p) ? [] : {};
    made.set(id, out);
    for (const [k, v] of Object.entries(p)) out[Array.isArray(p) ? Number(k) : k] = v && typeof v === 'object' ? ('$' in v ? r.texts[v.$] : dec(v['#'])) : v;
    return out;
  };
  // each part made once and never changed after: settled (canon.mjs), so comparing two records walks each part once
  return settle(dec(r.top));
}
