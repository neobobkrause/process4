// The uses in the state service as plain rows, updated by key (piece 4; the owner's design of 13 Dec 2026, service/src/
// useskeys.mjs): one row for each entry of a module's uses, keyed by what the entry is apart from its places
// (service/src/usesrows.mjs entryRows), on the module's current line or an open job's branch. A push sends, for the branch,
// only the rows that differ from what the store holds for it (sendRows); the merge makes the branch's rows current
// (sendMerge), a close drops them (sendClose). Readers read a module's rows as a line sees them (storeRows) and the rows naming
// a provider (storeRowsNaming). Only in store mode (usesread.mjs storeMode): elsewhere the uses files are the data and nothing
// here runs.
import { base, notRecorded, serviceView, syncCall, USES_SEND_TIMEOUT, SEND_WAITS } from './stateservice.mjs';
import { sleep } from './util.mjs';
import { digest, entryRows, rowNames } from '../../service/src/usesrows.mjs';

const ASK = 40; // names or modules to a question (the service's bound)

/**
 * The rows naming any of `names`, across the store's modules (their current rows): [{ module, key, row: { k, v } }]. With
 * `each`, none is kept: each is handed to `each(x)` as its page arrives, and the answer is []. `items`, only the rows by
 * those items of a name; `under`, also by each item under one of those (the item, its members and fields); `kinds`, only
 * those kinds; `hands`, only the rows that hand a name on; `cap`, the bytes of a page; `timeoutMs`, how long a page may take.
 */
export function storeRowsNaming(cfg, call, names, { kinds = null, each = null, items = null, under = null, hands = false, cap = null, timeoutMs = null } = {}) {
  const out = [];
  const opts = timeoutMs ? { ...call, timeoutMs } : call;
  for (let i = 0; i < names.length; i += ASK) {
    let after = '';
    for (;;) {
      const r = serviceView(cfg, 'uses/users', {
        names: names.slice(i, i + ASK).join(','), ...(kinds ? { kinds: kinds.join(',') } : {}), ...(items?.length ? { items: items.join(',') } : {}),
        ...(under?.length ? { under: JSON.stringify(under) } : {}), ...(hands ? { hands: 'on' } : {}), ...(cap ? { cap } : {}), after,
      }, opts) || {};
      for (const x of r.rows || []) { const y = { module: x.module, key: x.key, row: { k: x.k, v: x.v } }; if (each) each(y); else out.push(y); }
      if (r.next == null) break;
      after = r.next;
    }
  }
  return out;
}

/**
 * Named modules' rows as `line` sees them (a branch: its rows over the current ones; '' or none: the current rows), a page at a
 * time (GET /uses/of): { rows: module -> [{ key, k, v }], none: [the modules with no uses there] }. With `keys`, each row's key
 * and a digest of it alone: { keys: module -> Map(key -> digest) }.
 */
export function storeRows(cfg, call, modules, { line = '', keys = false, cap = null } = {}) {
  const rows = {}; const got = {}; const none = [];
  for (let i = 0; i < modules.length; i += ASK) {
    let after = '';
    for (let first = true; ; first = false) {
      const r = serviceView(cfg, 'uses/of', { modules: modules.slice(i, i + ASK).join(','), line, ...(keys ? { keys: 'on' } : {}), ...(cap ? { cap } : {}), after }, call) || {};
      if (first) none.push(...(r.none || []));
      if (keys) for (const [m, ks] of Object.entries(r.keys || {})) { const map = (got[m] ||= new Map()); for (const [k, h] of ks) map.set(k, h); }
      else for (const x of r.rows || []) (rows[x.module] ||= []).push({ key: x.key, k: x.k, v: x.v });
      if (r.next == null) break;
      after = r.next;
    }
  }
  return keys ? { keys: got, none } : { rows, none };
}

// A write to the store's uses, sent again where it timed out (each is by key, so one the store took is taken the same again):
// each try given USES_SEND_TIMEOUT, the waits between (`ctx.wait`, injectable) as stateservice.mjs sendPatiently's.
function post(ctx, cfg, path, body) {
  const call = ctx.serviceCall || syncCall;
  const { product } = base(cfg);
  for (let i = 0; ; i += 1) {
    try { return call(cfg, `/p/${product}/uses/${path}`, { method: 'POST', body, timeoutMs: USES_SEND_TIMEOUT }); } catch (e) {
      if (!e?.unreachable || i >= SEND_WAITS.length) throw e;
      (ctx.wait || sleep)(SEND_WAITS[i]);
    }
  }
}

// A push's rows of one module go in requests of about this many bytes (the store reads a request of at most ~1.8 MB); an
// entry longer than that goes alone, its text in pieces of PIECE characters (at most 3 bytes each), one to a request.
const PUT_BYTES = 512 * 1024;
const PIECE = 400 * 1024;

/**
 * What differs between a module's uses `data` (read from its code) and the rows the store holds for it on a line (`held`, a
 * Map of key -> digest, or null where it has none there): { put: [{ key, k, v }], del: [key] }.
 */
export function rowsDiffer(data, held) {
  const rows = entryRows(data);
  const keys = new Set(rows.map((r) => r.key));
  return {
    put: rows.filter((r) => held?.get(r.key) !== digest([JSON.stringify(r.v)])),
    del: [...(held?.keys() ?? [])].filter((k) => !keys.has(k)),
  };
}

/**
 * Each module's uses (`sets`: module -> its data, read from the code) sent to the store's `line` (a job's branch, or '' for the
 * current rows: a merge's modules read at its commit): only the rows that differ from what the store holds there, nothing for
 * a module whose rows are all held already. A write not recorded fails the command (decision 6); a re-run sends what still
 * differs. Returns { sent: [modules], unchanged: [modules], rows (written) }.
 */
export function sendRows(ctx, cfg, { line, sets }, { did = null } = {}) {
  const call = { call: ctx.serviceCall };
  const modules = [...sets.keys()].sort();
  const out = { sent: [], unchanged: [], rows: 0 };
  let held;
  try { held = storeRows(cfg, call, modules, { line, keys: true }); } catch (e) { throw notRecorded(`the uses of ${modules.slice(0, 3).join(', ')}${modules.length > 3 ? ' and more' : ''} (the store's rows could not be read)`, e, did); }
  for (const m of modules) {
    const { put, del } = rowsDiffer(sets.get(m), held.none.includes(m) ? null : held.keys[m] ?? new Map());
    if (!put.length && !del.length && !held.none.includes(m)) { out.unchanged.push(m); continue; }
    try {
      let part = []; let bytes = 0;
      const flush = (d = []) => { out.rows += post(ctx, cfg, 'put', { module: m, line, put: part, del: d })?.written ?? 0; part = []; bytes = 0; };
      for (const r of put) {
        const text = JSON.stringify(r.v);
        if (text.length > PIECE) {
          if (part.length) flush();
          const of = Math.ceil(text.length / PIECE);
          for (let i = 0; i < of; i += 1) { part = [{ key: r.key, k: r.k, piece: i, of, text: text.slice(i * PIECE, (i + 1) * PIECE) }]; flush(); }
          continue;
        }
        const n = text.length + r.key.length + 20;
        if (part.length && bytes + n > PUT_BYTES) flush();
        part.push(r); bytes += n;
      }
      flush(del);
    } catch (e) {
      throw notRecorded(`the uses of ${m}${line ? ` on ${line}` : ''}`, e, did);
    }
    out.sent.push(m);
  }
  return out;
}

/** A merge of `line` (its branch): its rows become the current ones (POST /uses/merge). Not recorded, the command fails. */
export function sendMerge(ctx, cfg, line, { did = null } = {}) {
  try { return post(ctx, cfg, 'merge', { line }); } catch (e) { throw notRecorded(`the merge of ${line}'s uses rows`, e, did); }
}

/** A close of `line` unmerged: its rows go (POST /uses/close). Not recorded, the command fails. */
export function sendClose(ctx, cfg, line, { did = null } = {}) {
  try { return post(ctx, cfg, 'close', { line }); } catch (e) { throw notRecorded(`the close of ${line}'s uses rows`, e, did); }
}

/**
 * Who notify must read the uses of, from the rows alone (pure): the modules with a row naming one of `seeds` (the changed
 * providers) — a use or mock of it, a use through it, a copy of it, an order fault or a place outside the standard that names
 * it, a kind relabelled from it — followed hop by hop: a module that hands a named module on (a re-export, or `export *` of
 * its module object) or relabels its kind is itself named next, as the notice follows such routes (notice.mjs resolvesAnew,
 * `through`; usesfile.mjs reExportsReached). Every other module's rows name none of them, so its uses tell nothing of this
 * change. `extra` names more modules to follow (those with no uses, whose re-exports are read from their code).
 * @param rowsNaming (names) -> [{ module, row }]
 */
export function selectUses({ seeds, extra = [], rowsNaming }) {
  const named = new Set([...seeds, ...extra]);
  const asked = new Set();
  const selected = new Set();
  for (;;) {
    const names = [...named].filter((n) => !asked.has(n));
    if (!names.length) break;
    for (const n of names) asked.add(n);
    for (const { module, row } of rowsNaming(names)) {
      if (!rowNames(row).some((x) => x.name !== module && named.has(x.name))) continue;
      selected.add(module);
      const v = row.v && typeof row.v === 'object' ? row.v : {};
      const handsOn = (row.k === 'use' || row.k === 'mock') && named.has(v.provider) && (v.type === 're-export' || (v.item === '*' && v.type === 'import'));
      const relabels = row.k === 'outside' && v.rule === 'S4' && v.relabels && named.has(v.relabels.provider);
      if (handsOn || relabels) named.add(module);
    }
  }
  return { selected, named };
}
