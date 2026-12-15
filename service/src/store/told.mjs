// Who a merge tells (the design of 14 December 2026, section 3, "The store's one step", part 2; requirement 23): the stored
// uses rows against the merge's list of changed parts, one row at a time. Pure, and shared by the store (inside the merge
// step) and the tool (preflight, the notice proof): no code is read here, only rows.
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
// `lookup.naming(provider, item)`: the stored use rows (each with its `module` and `line`) whose provider is that module and
// whose item is that item or starts with `item.` or `item#`. `lookup.content(provider)`: the stored rows that read that
// module's files by path or start its program (part 'files').
// Answers [{ module, line, provider, item, part, text }]: one for each told module (and line) and each changed part its use
// reaches. A row of the provider itself tells no one.
import { CALLED } from './rows.mjs';

/** The type of the use a row records, read from its data only where a part asks for it. */
function typeOf(row) {
  try { const v = JSON.parse(row.data); return v && typeof v === 'object' ? v.type : undefined; } catch { return undefined; }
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
  if (cp === 'inside') return !CALLED.has(typeOf(row));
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
    for (const it of c.items ?? []) {
      const parts = (it.parts ?? []).filter((p) => typeof p?.part === 'string');
      if (!parts.length) continue;
      for (const row of lookup.naming(provider, it.item)) {
        if (row.module === provider || row.part === 'files') continue;
        for (const p of parts) if (reaches(row, it.item, p.part)) tell(row, provider, it.item, p.part, p.text);
      }
    }
  }
  return out;
}

/**
 * A lookup over rows held in memory (a test's, the proof's): `rows` [{ module, line, key, n, part, provider, item, kind,
 * data }], as the store's `uses` table holds them, read as the store's index on (provider, item) reads them.
 */
export function memoryLookup(rows) {
  const byProvider = new Map();
  for (const r of rows) {
    if (!byProvider.has(r.provider)) byProvider.set(r.provider, []);
    byProvider.get(r.provider).push(r);
  }
  const under = (item) => (r) => r.item === item || r.item.startsWith(`${item}.`) || r.item.startsWith(`${item}#`);
  return {
    naming: (provider, item) => (byProvider.get(provider) ?? []).filter(under(item)),
    content: (provider) => (byProvider.get(provider) ?? []).filter((r) => r.part === 'files'),
  };
}
