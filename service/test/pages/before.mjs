// The paged uses reads as they were before they were read through the cursor's own order (usestable.mjs at ec85194, the
// statements and the page cuts word for word): what usespages.test.mjs holds today's answers against, page by page, on the
// same tables. Not used by the service.
const USES_ASK_MAX = 40;
const USES_ROWS_MAX = 5000;
const USES_ANSWER_BYTES = 400 * 1024;
const USES_PAGE_BYTES = 8 * 1024 * 1024;
const USES_READ_BATCH = 256;
const USES_IDS_MAX = 8000;
const USES_IDS_READ = 4 * 1024 * 1024;

const list = (x) => (Array.isArray(x) ? x : typeof x === 'string' && x ? x.split(',') : []).map((y) => String(y).trim()).filter(Boolean);
function bounded(what, xs) {
  const u = [...new Set(xs)];
  if (u.length > USES_ASK_MAX) { const e = new Error(`at most ${USES_ASK_MAX} ${what} to a question; ask again for the rest`); e.status = 400; throw e; }
  return u;
}

function page(found, limit, cap) {
  const rows = [];
  let bytes = 0;
  for (const r of found) {
    if (rows.length && (rows.length >= limit || bytes >= cap)) return { rows, next: rows[rows.length - 1].id };
    rows.push(r); bytes += r.data.length;
  }
  return { rows, next: found.length > limit ? rows[rows.length - 1].id : null };
}

function pageRead(read, from, limit, cap) {
  const rows = [];
  let bytes = 0; let at = from;
  for (;;) {
    const batch = read(at, USES_READ_BATCH);
    for (const r of batch) {
      if (rows.length && (rows.length >= limit || bytes >= cap)) return { rows, next: rows[rows.length - 1].id };
      rows.push(r); bytes += r.data.length;
    }
    if (batch.length < USES_READ_BATCH) return { rows, next: null };
    at = batch[batch.length - 1].id;
  }
}

export const ROWS_SQL_BEFORE = (ns, is, ks) => {
  const m = (xs) => xs.map(() => '?').join(', ');
  return `SELECT DISTINCT r.id AS id, r.module AS module, r.sid AS sid, r.data AS data FROM uses_names n
    JOIN uses_current c ON c.module = n.module AND c.sid = n.sid JOIN uses_rows r ON r.id = n.row
    WHERE n.name IN (${m(ns)}) AND r.id > ?${is.length ? ` AND (n.item IS NULL OR n.item IN (${m(is)}))` : ''}${ks.length ? ` AND r.kind IN (${m(ks)})` : ''}
    ORDER BY r.id LIMIT ?`;
};
export const MODULE_SQL_BEFORE = (mods) => `SELECT r.id AS id, r.module AS module, r.sid AS sid, r.data AS data FROM uses_rows r
    WHERE r.id > ? AND (${mods.map(() => '(r.module = ? AND r.sid = ?)').join(' OR ')}) ORDER BY r.id LIMIT ?`;

/** GET /uses/rows, as it was. */
export function usesRowsQueryBefore(q, s, { names, items, kinds, after = 0, limit = USES_ROWS_MAX, cap = USES_ANSWER_BYTES } = {}) {
  const ns = bounded('names', list(names));
  const is = bounded('items', list(items));
  const ks = bounded('kinds', list(kinds));
  if (!ns.length) { const e = new Error('name a module (names=a,b)'); e.status = 400; throw e; }
  const n = Math.max(1, Math.min(Number(limit) || USES_ROWS_MAX, USES_ROWS_MAX));
  const found = q(ROWS_SQL_BEFORE(ns, is, ks), ...ns, Number(after) || 0, ...is, ...ks, n + 1);
  const p = page(found, n, Number(cap) || USES_ANSWER_BYTES);
  return { seq: s.seq, rows: p.rows.map((r) => ({ module: r.module, set: r.sid, row: JSON.parse(r.data) })), next: p.next };
}

/**
 * The rows of a GET /uses/module page (rows or, with `ids`, the rows its identities are of), as they were read: `sets` is
 * module -> its set id, for the modules the store holds a set of. Answers { rows: [{ id, module, sid, data }], next }.
 */
export function usesModulePageBefore(q, sets, { after = 0, limit = USES_ROWS_MAX, cap = USES_ANSWER_BYTES, ids = false } = {}) {
  const rowsOf = (mods, from, n) => q(MODULE_SQL_BEFORE(mods), from, ...mods.flatMap((x) => [x, sets[x]]), n);
  const have = Object.keys(sets);
  const read = (from, k) => rowsOf(have, from, k);
  if (!have.length) return { rows: [], next: null };
  if (ids) return pageRead(read, Number(after) || 0, Math.max(1, Math.min(Number(limit) || USES_IDS_MAX, USES_IDS_MAX)), USES_IDS_READ);
  return pageRead(read, Number(after) || 0, Math.max(1, Math.min(Number(limit) || USES_ROWS_MAX, USES_ROWS_MAX)), Math.min(Number(cap) || USES_ANSWER_BYTES, USES_PAGE_BYTES));
}
