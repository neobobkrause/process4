// Who a merge tells (the design of 14 December 2026, section 3, "The store's one step", part 2; requirement 23; design part
// 2, section 7, "Who is told"): the stored uses rows against the merge's list of changed parts, one row at a time. Pure, and
// shared by the store (inside the merge step) and its preflight: no code is read here, only rows.
//
// `changed`: [{ module: the provider, files: whether its files differ, items: [{ item, parts: [{ part, text }] }] }], as the
// tool works it out from the code before and after the merge (tool/lib/mergeread.mjs). A part is one of rows.mjs's parts of
// an item, or one of these, which only a change names:
//   '+m'      a required member m added to a kind, or a method to a handle kind: a value of the kind a user builds or
//             holds whole no longer stands in, so the whole value's uses hear of it, not a member's;
//   '~m'      member m changed only inside other kinds that changed member by member: the whole value's uses hear of it,
//             as notice.mjs `reaches` has them; a read of m is told by those kinds' own parts;
//   'inside'  the item's change is only inside kinds that changed member by member (notice.mjs `through`): a use that calls
//             or names it is not told (it uses those kinds' values, each use of them recorded where it stands); any other
//             use of it is.
// The lookup (service/src/store/uses.mjs lookup, over the store's rows):
//   naming(provider, item)  the stored rows whose provider is that module and whose item is that item or starts with
//                           `item.` or `item#`, each with its `module`, `line` and its entry's `data`;
//   content(provider)       the rows that read that module's files by path or start its program (part 'files');
//   module(provider)        the rows that name that module as a module (part 'module': a place outside the standard under
//                           any rule but S5 and S6, an order fault).
// Answers [{ module, line, provider, item, part, text }]: one for each told module (and line) and each changed part its use
// reaches; for a place or an order fault naming the provider, one for the provider (item '', part 'module'). A row of the
// provider itself tells no one.
import { CALLED } from './rows.mjs';

/** An entry's data, read from a row only where a part asks for it. */
function dataOf(row) {
  try { const v = JSON.parse(row.data); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
}

/**
 * Whether a use row of item `row.item` reaches part `cp` of the changed item `item` (rows.mjs, above).
 * - '' (the item as a whole): every use of the item and of every member that is an item of its own;
 * - 'inside': every such use but one that calls or names it;
 * - a member's part ('.m', '#m', '+m', '~m'): a use of the item's whole value; a use of that member ('.m', '#m'); a use of
 *   the member as an item of its own (`Rooms.find` for '.find'; a class's instance member only by '#').
 */
export function reaches(row, item, cp) {
  if (cp === '') return true;
  if (cp === 'inside') return !CALLED.has(dataOf(row).type);
  if (row.item === item) {
    if (row.part === '') return true;
    if (row.part === 'name' || row.part === 'files') return false;
    return row.part === cp;
  }
  const seg = /^[.#][^.#]*/.exec(row.item.slice(item.length))?.[0];
  return !!seg && seg === cp;
}

/** Who is told of `changed`, from the rows `lookup` gives (above). */
export function told(changed, lookup) {
  const out = [];
  const seen = new Set();
  const tell = (row, provider, item, part, text) => {
    const k = `${row.module}\u0000${row.line ?? ''}\u0000${provider}\u0000${item}\u0000${part}`;
    if (seen.has(k)) return;
    seen.add(k);
    out.push({ module: row.module, line: row.line ?? '', provider, item, part, text });
  };
  for (const c of changed ?? []) {
    const provider = c.module;
    // a place that reads the provider's files by path, or starts its program, hears of any change to those files
    if (c.files) for (const row of lookup.content(provider)) if (row.module !== provider) tell(row, provider, '', 'files', 'its files changed');
    const items = (c.items ?? []).map((it) => ({ item: it.item, parts: (it.parts ?? []).filter((p) => typeof p?.part === 'string') })).filter((it) => it.parts.length);
    // point 3: a place outside the standard that names the provider, and an order fault naming it, hear of a change to any
    // of its items (design part 2, section 7, line 99; process/decisions/who-is-told.md point 1)
    if (items.length) {
      const what = items.flatMap((it) => it.parts.map((p) => `${it.item}${p.part ? ` ${p.part}` : ''}: ${p.text}`)).join('; ');
      for (const row of lookup.module(provider)) if (row.module !== provider) tell(row, provider, '', 'module', what);
    }
    for (const it of items) {
      for (const row of lookup.naming(provider, it.item)) {
        if (row.module === provider || row.part === 'files') continue;
        for (const p of it.parts) if (reaches(row, it.item, p.part)) tell(row, provider, it.item, p.part, p.text);
        // point 2: a kind the row's module wrote as a copy of this item (an S4 place, rows.mjs): each module that reads the
        // copy, on the shared code, reads the changed kind through it and is told, by its own use of the copy
        if (row.kind !== 'outside' || row.item === '' || row.line) continue;
        const copy = dataOf(row).item;
        const through = it.parts.filter((p) => reaches(row, it.item, p.part));
        if (typeof copy !== 'string' || !copy || !through.length) continue;
        const what = `${copy} of ${row.module} is a copy of ${row.item} of ${provider}, which changed: ${through.map((p) => `${it.item}${p.part ? ` ${p.part}` : ''}: ${p.text}`).join('; ')}`;
        for (const user of lookup.naming(row.module, copy)) {
          if (user.module === row.module || user.module === provider || user.part === 'files') continue;
          tell(user, row.module, user.item, '', what);
        }
      }
    }
  }
  return out;
}
