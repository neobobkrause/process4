// The rows the store keeps of what a module uses and offers (the design of 14 December 2026, section 2, tables `uses` and
// `interface`; process/research/store-build-layout-15dec.md, section 2). Pure: shared by the tool, which makes the rows from
// the code (tool/lib/mergeread.mjs), and the store, which keeps them and reads them against a merge's changed parts
// (told.mjs). No Node or Worker facility is used here, and nothing of tool/ is imported.
//
// WHAT A PART IS. The code can tell apart, today, no more than this:
// - an item: a name a module offers (`Rooms`, `quote`, `Rooms.find`, `Quote#total`, `op:book`, `table:rooms`,
//   `<file>:<name>`); a member that is an item of its own (a handle kind's method, a class's static or instance member) is
//   named by its owner, a `.` or `#`, and its own name;
// - inside a kind of plain data, a handle kind or a class, its members: `.<name>` for a kind's member or a handle kind's
//   method, `#<name>` for a class's instance member (notice.mjs memberChanges). Nothing deeper: no parameter, field path or
//   element inside what an item accepts or hands back is a part of its own.
// So an item's parts are: '' (the item as a whole: what it accepts and hands back, its kind, bounds and the rest of its
// means) and, for a kind, handle kind or class, each member as above.
// A use reaches one of these, as the reader records it (refs.mjs addUse, `value` and `member`):
//   ''        the whole value (a call, a read of the value, the value handed back): any change to the item reaches it;
//   'name'    only the item's name, or its value held under a name whose every use is listed apart (`value: 'none'`):
//             only a change to the item as a whole reaches it, never a member's;
//   '.m' '#m' one member read or written (`value: 'member'`): the whole item's change, or that member's;
//   'files'   the provider's files read by path (an S5 place, an import of a file outside its interface) or its program
//             started (an S6 place): any change to the provider's files reaches it (requirement 23);
//   'module'  (item '') the provider named as a module, by a place outside the standard under any rule but S5 and S6, or by
//             an order fault: a change to any item of that module reaches it (design part 2, section 7, point 3;
//             process/decisions/who-is-told.md point 1), never a change to its files alone.
// A use of a member that is an item of its own (`Rooms.find`) is a row of that item; a change of the member `.find` of
// `Rooms` reaches it too (told.mjs).
//
// A uses row is { key, n, part, provider, item, kind, data }: `key` what the entry is apart from its places, `n` its place
// among the (provider, item) names the entry gives (0 its own provider; 1 the middle module a use came through, which the
// direct providers of requirement 18 read), `kind` use | mock | outside | order-fault | copy, `data` the entry's JSON text,
// on its first row (n 0) alone, null on the others: an entry is stored once.
// An S4 place (a kind of the module written as a copy of an earlier module's kind) gives the row "this item of mine, `item`
// in its data, is a copy of <provider>.<item>": a row of kind outside naming an item. Who is told reads, from it, the users
// of the copy (told.mjs).
// Left out: a line that names no module (a place whose `mayRefer` is empty, `^` or `*`; a package), and a module's
// `takesIn` and `written` (the owner's "Decision: stop storing takes-in records", 9 December 2026; requirement 23).
// An interface row is { item, part, data }: one for each item (part '', data the item's record) and one for each member
// of a kind, handle kind or class (data the member's form; null for a handle kind's method, an item of its own).

/** The rules of a place outside the standard that depends on the provider's files, not its interface. */
const CONTENT_RULES = new Set(['S5', 'S6']);
/** The kinds of the uses lists, as notice.mjs and refs.mjs write them. */
const ITEM_KINDS_CLASS = 'class';
/** Uses of an item that call it, take what a call hands back, or only name it (the uses rows' types, as tool/lib/notice/refs.mjs
 * write them): an item whose change is only inside kinds that changed member by member is not told to them (told.mjs, part 'inside'). */
export const CALLED = new Set(['call', 'operation by name', 'receive', 'import', 'type named', 're-export']);

const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const str = (x) => typeof x === 'string' && x.length > 0;

/**
 * A 64-bit digest (16 hex digits) of strings in order, (cyrb53's mixing): the same in
 * the tool and the Worker. Not cryptographic.
 */
export function digest(strings) {
  let h1 = 0xdeadbeef; let h2 = 0x41c6ce57;
  for (const s of strings) {
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
    h1 = Math.imul(h1 ^ 10, 2654435761); h2 = Math.imul(h2 ^ 10, 1597334677);
  }
  const a = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  const b = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (b >>> 0).toString(16).padStart(8, '0') + (a >>> 0).toString(16).padStart(8, '0');
}

/** An entry's key: a digest of its kind and of the entry without its places (`where`), as ref's useskeys.mjs keys it. */
export const entryKey = (kind, v) => digest([JSON.stringify([kind, isObj(v) ? { ...v, where: undefined } : v])]);

/** The part of an item a use reaches (above). */
export function usePart(v) {
  if (v.itemKind === 'file') return 'files';
  if (v.value === 'none') return 'name';
  if (v.value === 'member' && str(v.member)) return `${v.itemKind === ITEM_KINDS_CLASS ? '#' : '.'}${v.member}`;
  return '';
}

/** The (provider, item, part) names one entry gives, in order; none for a line that names no module. */
function namesOf(kind, v, module) {
  const out = [];
  const add = (provider, item, part) => {
    if (!str(provider) || provider === module || provider === '*' || provider === '^') return;
    if (!out.some((x) => x.provider === provider && x.item === item && x.part === part)) out.push({ provider, item, part });
  };
  switch (kind) {
    case 'use': case 'mock': {
      if (!str(v.item)) return out;
      const part = kind === 'mock' ? '' : usePart(v);
      add(v.provider, v.item, part);
      if (isObj(v.route) && str(v.route.item)) add(v.route.via, v.route.item, part);
      break;
    }
    case 'copy': if (str(v.item)) add(v.provider, v.item, ''); break;
    // an order fault names a module, whether written as its name or as one of its items: any item's change reaches it
    case 'order-fault': add(typeof v === 'string' ? v : v.provider, '', 'module'); break;
    case 'outside': {
      const content = CONTENT_RULES.has(v.rule);
      for (const m of Array.isArray(v.mayRefer) ? v.mayRefer : []) add(String(m), '', content ? 'files' : 'module');
      // a kind written as a copy of an earlier module's kind (S4): a use of that kind
      if (isObj(v.relabels) && str(v.relabels.item)) add(v.relabels.provider, v.relabels.item, '');
      break;
    }
    default:
  }
  return out;
}

/** The lists of a uses set that become rows, each with its kind; `takesIn` and `packages` do not. */
const LISTS = [['uses', 'use'], ['outside', 'outside'], ['orderFaults', 'order-fault'], ['copies', 'copy']];

/**
 * A module's uses as rows: [{ key, n, part, provider, item, kind, data }], from its uses set as the tool reads it from the
 * code (tool/lib/mergeread.mjs usesOf; a uses file's lists). Two entries alike but for their places keep apart by a
 * count after the key.
 */
export function useRows(module, usesData) {
  const rows = [];
  const seen = new Map();
  for (const [list, k0] of LISTS) {
    for (const v of Array.isArray(usesData?.[list]) ? usesData[list] : []) {
      if (!isObj(v) && !(k0 === 'order-fault' && typeof v === 'string')) continue;
      const kind = k0 === 'use' && v.type === 'mock' ? 'mock' : k0;
      const names = namesOf(kind, v, module);
      if (!names.length) continue;
      let key = entryKey(kind, v);
      const c = seen.get(key) ?? 0; seen.set(key, c + 1);
      if (c) key = `${key}.${c}`;
      const data = JSON.stringify(v);
      names.forEach((x, n) => rows.push({ key, n, part: x.part, provider: x.provider, item: x.item, kind, data: n === 0 ? data : null }));
    }
  }
  return rows;
}

/**
 * A form written each part once, and each longer text once: { form: 1, parts, texts, top } (every object or list a numbered
 * part, a part's own object values written `{ '#': n }`, each text of more than 8 characters written `{ $: n }`): written
 * out in full, a product's forms repeat the same parts on every path down to them.
 */
export function packed(value) {
  const parts = []; const texts = []; const ids = new Map(); const byText = new Map(); const textIds = new Map();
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
  const top = enc(value);
  if (!top || typeof top !== 'object' || !('#' in top)) return { form: 1, parts: [{ v: value }], texts: [], top: 0 };
  return { form: 1, parts, texts, top: top['#'] };
}

/** An object written by `packed`, read back whole (a value that is not of that form is answered as it is). */
export function unpacked(value) {
  if (!isObj(value) || value.form !== 1 || !Array.isArray(value.parts) || !Array.isArray(value.texts)) return value;
  const { parts, texts } = value;
  const memo = new Map();
  const dec = (v) => {
    if (Array.isArray(v)) return v.map(dec);
    if (!isObj(v)) return v;
    const keys = Object.keys(v);
    if (keys.length === 1 && keys[0] === '$' && Number.isInteger(v.$)) return texts[v.$];
    if (keys.length === 1 && keys[0] === '#' && Number.isInteger(v['#'])) {
      if (!memo.has(v['#'])) memo.set(v['#'], dec(parts[v['#']]));
      return memo.get(v['#']);
    }
    return Object.fromEntries(keys.map((k) => [k, dec(v[k])]));
  };
  return dec({ '#': value.top });
}

/** An item's members as parts: `.m` of a kind (its form) or a handle kind (its methods), `#m` of a class's instances. */
function membersOf(it) {
  if (it.kind === 'handle kind') return it.handsBack?.k === 'names' && Array.isArray(it.handsBack.names) ? it.handsBack.names.map((n) => [`.${n}`, null]) : [];
  const form = it.kind === 'kind' ? (it.handsBack ?? it.accepts) : it.kind === 'class' ? it.handsBack : null;
  if (!isObj(form) || form.k !== 'obj' || !isObj(form.props)) return [];
  const sep = it.kind === 'class' ? '#' : '.';
  return Object.keys(form.props).sort().map((n) => [`${sep}${n}`, form.props[n]]);
}

/**
 * A module's interface as rows: [{ item, part, data }], from its interface record (tool/lib/notice/iface.mjs
 * interfaceRecord: item -> its means by reference): one row for the item as a whole (part '', data its record, packed) and one
 * for each member (data the member's form, packed; null for a handle kind's method).
 */
export function ifaceRows(module, record) {
  const rows = [];
  for (const item of Object.keys(record ?? {}).sort()) {
    const it = record[item];
    if (!isObj(it)) continue;
    rows.push({ item, part: '', data: JSON.stringify(packed(it)) });
    for (const [part, form] of membersOf(it)) rows.push({ item, part, data: form == null ? null : JSON.stringify(packed(form)) });
  }
  return rows;
}
