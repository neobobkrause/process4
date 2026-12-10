// The uses data in the state service as a targeted reference index (the owner's Decision C, 6 Dec 2026, replacing PR 9's one
// block per module; process/research/uses-store-targeted-06dec.md). A module's uses file at a commit where its code merged is
// sent once, at that merge (jobevents.mjs sendUsesProjections) or by `uses migrate`, as small rows (service/src/usesrows.mjs:
// one per reference, place outside the standard, order fault, copy, package and taken-in part) in bounded slices and one header,
// each under a natural key naming the set, so a re-send collapses and no module is too large to hold. The store indexes the
// rows by the modules they name (service/src/usestable.mjs). Readers ask targeted questions: `notify` asks which rows name the
// changed providers (following re-exports and relabelled kinds hop by hop) and reads the uses of only the modules that answer
// (selectUses, targetUses), the rest being known to name none of them; `related` reads the told module's own rows. A module's
// rows stand for its uses file at a commit only where the set is complete, of the very object that commit holds (its `blob`;
// the file put together from the rows is checked against that object id) and of this tool's reader; any other module is read
// from its uses file, as before. On the GitHub backend nothing here runs, and notify reads every uses file. The uses files
// stay in git and `push` still writes them. Where the store holds a complete current set for the module, of a uses file this
// checkout can read again, the set is sent as a change against it (rows added, identities of rows removed: the owner's
// correction (3), 6 Dec 2026), which the store forms and checks before making it current; else whole.
// Where the store takes a branch's sets (PROCESS #74, the uses data out of GitHub, part 3), `p4 test` also sends the set each
// module's uses file holds at the head it tests as the branch's set (branchSet), in the form sent (sentForm: only what a
// command reads), with no blob: its rows do not put the file together again, so no reader takes such a set for a file (the
// blob check below fails, and the file is read); the sets read at a commit of the main line (usesSet) stay whole files.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, readAt } from './config.mjs';
import { base, serviceView } from './stateservice.mjs';
import { readUses, transitiveReach, usesPath, usesText } from './usesfile.mjs';
import { git } from './util.mjs';
import { mark, note } from './times.mjs';
import { applyDelta, deltaSlices, reassemble, rowId, rowNames, setDigest, usesDelta, usesRows, usesSlices } from '../../service/src/usesrows.mjs';

let pin = null;
/** The language reader the tool pins (its one dependency, at one exact version): a uses set's `reader_version`. */
export function readerPin() {
  if (pin) return pin;
  const pkg = JSON.parse(readFileSync(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8'));
  pin = `typescript ${pkg.dependencies?.typescript ?? 'unknown'}`;
  return pin;
}

const sha = (text) => createHash('sha256').update(text).digest('hex');

/** The git object id of a text, as `git hash-object` writes it (sha-1, or sha-256 where `like` is a 64-digit id). */
export function blobId(text, like = '') {
  const buf = Buffer.from(text, 'utf8');
  return createHash(like.length === 64 ? 'sha256' : 'sha1').update(Buffer.concat([Buffer.from(`blob ${buf.length}\0`), buf])).digest('hex');
}

/** A change set's chain (the sets it was formed from) is kept at most this long; past it the module's set is sent whole. */
export const USES_DELTA_DEPTH = 8;

/**
 * A module's uses set at a commit: its uses file there split into rows, the rows in slices, as the events that carry them —
 * each slice, then the header — each with its natural key. Null where the commit holds no uses file for it, or none that
 * reads as an object (its readers then read the file, as they would). With `held` (the store's index entry for the module)
 * and `pending` (its sets still arriving), the set is sent as a change against the held set (`changeAgainst`) where it can
 * be; `delta` then names its base and the bytes the whole would have taken. With `branch` (main's line, sent by `uses
 * migrate`: the uses data in the store only, U3), the set is that branch's, whole and with its blob, its id naming the branch
 * (so main's set at the tip's very commit is a set of its own, not the current one), `held` the store's set of it there.
 */
export function usesSet(root, cfg, commit, module, { held = null, pending = [], branch = null, resend = null } = {}) {
  const rel = usesPath(cfg, module);
  const r = git(['rev-parse', '-q', '--verify', `${commit}:${rel}`], { cwd: root, allowFail: true });
  if (r.code !== 0) return null;
  const text = readAt(root, rel, commit);
  let data = null;
  try { data = text === null ? null : JSON.parse(text); } catch { data = null; }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const blob = r.stdout.trim();
  const reader = readerPin();
  const { head, rows } = usesRows(data);
  const slices = usesSlices(rows);
  // `resend`: the id of a set the store holds damaged, sent again whole under a new id (its own keys would collapse as duplicates)
  const named = [module, ...(branch != null ? ['branch', branch] : []), commit, reader, blob, head, slices.map((s) => sha(JSON.stringify(s))), ...(resend ? ['resend', resend] : [])];
  const set = sha(JSON.stringify(named)).slice(0, 24);
  const common = { module, commit, reader_version: reader, ...(branch != null ? { branch } : {}) };
  const events = slices.map((s, i) => ({ key: `uses.slice:${module}:${set}:${i}`, kind: 'uses.slice', body: { ...common, set, slice: i, of: slices.length, rows: s } }));
  events.push({ key: `uses.set:${module}:${set}`, kind: 'uses.set', body: { ...common, blob, set, slices: slices.length, rows: rows.length, head } });
  const whole = { module, commit, blob, set, rows: rows.length, events, delta: null, bytes: sent(events) };
  // the store holds this very file at this commit already (a re-send): nothing new to send
  if (!resend && held?.complete && held.commit === commit && held.blob === blob && held.reader_version === reader) return { ...whole, held: true };
  if (resend) return whole;
  // a branch's set goes whole: the change path forms current sets alone
  return (branch == null && changeAgainst(root, whole, { head, rows, held, pending, reader })) || whole;
}

const sent = (events) => events.reduce((t, e) => t + JSON.stringify(e.body).length, 0);

/**
 * The set `whole` as a change against the store's held set, or null where it cannot be one — no complete held set of this
 * reader, a chain of USES_DELTA_DEPTH already, a change set of the module the store could not form (ready yet pending), the
 * held set's uses file not readable here (its blob), a change that does not give the rows again exactly, or one no smaller
 * than the whole. The change: slices of { rows added, identities removed } and a header naming the base, the new row count
 * and the rows' digest, each under the natural keys (`uses.slice:<module>:<set>:<i>`, `uses.set:<module>:<set>`), the set's
 * id a content hash of the change.
 */
function changeAgainst(root, whole, { head, rows, held, pending, reader }) {
  if (!held?.complete || held.reader_version !== reader || !/^[0-9a-f]{40,64}$/.test(held.blob || '') || !/^[0-9a-f]{8,64}$/.test(held.set || '')) return null;
  if ((held.chain?.length ?? 0) >= USES_DELTA_DEPTH || (pending || []).some((p) => p.ready)) return null;
  const b = git(['cat-file', 'blob', held.blob], { cwd: root, allowFail: true });
  if (b.code !== 0 || blobId(b.stdout, held.blob) !== held.blob) return null;
  let base;
  try { base = usesRows(JSON.parse(b.stdout)).rows; } catch { return null; }
  const change = usesDelta(base, rows);
  const digest = setDigest(rows);
  try {
    const formed = applyDelta(head, base, change.gone, change.added).rows;
    if (formed.length !== rows.length || setDigest(formed) !== digest) return null;
  } catch { return null; }
  const parts = deltaSlices(change);
  const { module, commit, blob } = whole;
  const set = sha(JSON.stringify([module, commit, reader, blob, head, 'change', held.set, digest, parts.map((s) => sha(JSON.stringify(s)))])).slice(0, 24);
  const common = { module, commit, reader_version: reader };
  const events = parts.map((s, i) => ({ key: `uses.slice:${module}:${set}:${i}`, kind: 'uses.slice', body: { ...common, set, slice: i, of: parts.length, base: held.set, rows: s.rows, gone: s.gone } }));
  events.push({ key: `uses.set:${module}:${set}`, kind: 'uses.set', body: { ...common, blob, set, slices: parts.length, rows: rows.length, head, base: held.set, digest } });
  const bytes = sent(events);
  if (bytes >= whole.bytes) return null;
  return { module, commit, blob, set, rows: rows.length, events, delta: { base: held.set, whole: whole.bytes }, bytes };
}

// ---- a branch's set (part 3): sent at `p4 test`, as a change against the store's set for the branch where it can be ----

/**
 * A uses file in the form a branch's set is sent in (surgical: only what a command reads of the store's rows): its header
 * without `written`; its uses without `itemKind`, `standard` and each place's `side`; its places outside the standard
 * without `tests` and `side`; its order faults without `itemKind`; and no `packages` or `takesIn` (no command reads them
 * from the store). The file itself is left as it is.
 */
export function sentForm(data) {
  const out = {};
  for (const [k, v] of Object.entries(data)) {
    if (k === 'written' || k === 'packages' || k === 'takesIn') continue;
    const list = Array.isArray(v) ? v : null;
    if (k === 'uses' && list) out[k] = list.map((u) => (u && typeof u === 'object' ? (({ itemKind, standard, ...rest }) => ({ ...rest, ...(Array.isArray(u.where) ? { where: u.where.map((w) => (w && typeof w === 'object' ? (({ side, ...x }) => x)(w) : w)) } : {}) }))(u) : u));
    else if (k === 'outside' && list) out[k] = list.map((o) => (o && typeof o === 'object' ? (({ tests, side, ...rest }) => rest)(o) : o));
    else if (k === 'orderFaults' && list) out[k] = list.map((o) => (o && typeof o === 'object' ? (({ itemKind, ...rest }) => rest)(o) : o));
    else out[k] = v;
  }
  return out;
}

/**
 * A uses file in the form a set is sent in store mode (the uses data in the store only, U2; G3): whole, so every reader reads
 * from the store what it read from the file (a place's tests, the packages), but its `written` stamp, so a set the same as the
 * one held is not sent again for being written anew, and its `takesIn`, which no reader reads from the store (the notice and
 * the interface records work a provider's errors and channels out from the code; `uses <module>` prints a fresh reading):
 * on civicsmith three quarters of a module's rows (filings, 9 Dec: 61,377 of 83,266). A set held with them loses them at its
 * module's next push, as a change.
 */
export function storeForm(data) {
  const { written, takesIn, ...rest } = data;
  return rest;
}

const idsKey = (ids) => ids.map(([k, i, p, id]) => `${k}|${i}|${p ?? ''}|${id}`).sort().join('\n');
/** Whether the rows and header `head` are the store's set `held` ({ head, ids }, its places and identities) exactly. */
const sameAs = (head, rows, held) => JSON.stringify(head) === JSON.stringify(held.head) && idsKey(rows.map((r) => [r.k, r.i, r.p ?? null, rowId(r)])) === idsKey(held.ids);

/**
 * Whether a module's uses file `data` is what the store's set `held` holds (a set read by storeSet), in the form a branch's
 * set is sent in or whole (a set read at a commit): no set, or none, is not.
 */
export function heldIs(data, held, { store = false } = {}) {
  if (!held?.set || !data || typeof data !== 'object' || Array.isArray(data)) return false;
  try {
    // in store mode (`store`) only the store's form counts: a set cut down (sentForm) is not what the store is to hold
    if (store) { const w = usesRows(storeForm(data)); return sameAs(w.head, w.rows, held); }
    const cut = usesRows(sentForm(data));
    if (sameAs(cut.head, cut.rows, held)) return true;
    const whole = usesRows(data);
    return sameAs(whole.head, whole.rows, held);
  } catch { return false; }
}

/**
 * The store's set of a module (by `branch`: the branch's, or its current set where the branch has none; else its current
 * set), with its rows' places and identities (GET /uses/module ... &ids=on, a page at a time): { set, entry, head, ids:
 * [[k, i, p, id]] }; { none: true } where it has none on that branch; null where the store holds none.
 */
export function storeSet(cfg, call, module, { branch = null } = {}) {
  let out = null; let after = 0;
  for (;;) {
    const r = serviceView(cfg, 'uses/module', { modules: module, ids: 'on', ...(branch != null ? { branch } : {}), after }, call) || {};
    if ((r.none || []).includes(module)) return { none: true };
    const e = r.sets?.[module];
    if (!e) return null;
    if (!out) { const { head, ...entry } = e; out = { set: e.set, entry, head, ids: [] }; }
    if (e.set !== out.set) throw new Error(`the store's set of ${module} changed while it was read`);
    out.ids.push(...(r.ids?.[module] || []));
    if (r.next == null || r.next <= after) break;
    after = r.next;
  }
  return out;
}

/**
 * A module's set on `branch` at its head `commit`, from its uses file there (`data`), in the form sent (sentForm) and with no
 * blob: as the events that carry it, each under its natural key (`uses.slice:<module>:<set>:<i>`, `uses.set:<module>:<set>`,
 * the set's id a hash naming the branch and commit). `held` is the store's set for the branch (storeSet): where the file is
 * what it holds, { unchanged: true } and nothing to send; else the set is sent as a change against it where it can be
 * (changeFromIds), whole otherwise, a whole set carrying its rows' digest. `pending`: the module's sets still arriving.
 * In store mode (`store`) the set is the uses data in the store's form (storeForm: whole, but its `written`), and with
 * `branch` null it is a current set (read at a merge commit: the module's set as merged), with no blob either way.
 */
export function branchSet(module, { branch, commit, data, held = null, pending = [], store = false }) {
  if (heldIs(data, held, { store })) return { module, commit, unchanged: true, events: [], bytes: 0 };
  const reader = readerPin();
  const { head, rows } = usesRows(store ? storeForm(data) : sentForm(data));
  const digest = setDigest(rows);
  const slices = usesSlices(rows);
  const set = sha(JSON.stringify([module, branch, commit, reader, head, slices.map((s) => sha(JSON.stringify(s)))])).slice(0, 24);
  const common = { module, commit, reader_version: reader, ...(branch != null || !store ? { branch } : {}) };
  const events = slices.map((s, i) => ({ key: `uses.slice:${module}:${set}:${i}`, kind: 'uses.slice', body: { ...common, set, slice: i, of: slices.length, rows: s } }));
  events.push({ key: `uses.set:${module}:${set}`, kind: 'uses.set', body: { ...common, set, slices: slices.length, rows: rows.length, head, digest } });
  const whole = { module, commit, set, rows: rows.length, events, delta: null, bytes: sent(events) };
  return changeFromIds(whole, { head, rows, digest, held, pending, reader, branch }) || whole;
}

/**
 * The branch set `whole` as a change against the store's set `held`, worked out from its rows' places and identities alone
 * (no git read: the store's answer is the base), or null where it cannot be one — no complete held set of this reader, a
 * chain of USES_DELTA_DEPTH already, a change set of the module on this branch or the main line the store could not form
 * (ready yet pending), a change that does not give the rows again (by place and identity), or one no smaller than the whole.
 */
function changeFromIds(whole, { head, rows, digest, held, pending, reader, branch }) {
  const e = held?.entry;
  if (!held?.set || !e?.complete || e.reader_version !== reader || !/^[0-9a-f]{8,64}$/.test(held.set)) return null;
  if ((e.chain?.length ?? 0) >= USES_DELTA_DEPTH || (pending || []).some((p) => p.ready && (p.branch == null || p.branch === branch))) return null;
  const base = held.ids.map(([k, i, p, id]) => ({ k, i, ...(p != null ? { p } : {}), id }));
  const idOf = (r) => r.id;
  const change = usesDelta(base, rows, idOf);
  try {
    const formed = applyDelta(head, base, change.gone, change.added, idOf).rows;
    const key = (rs) => idsKey(rs.map((r) => [r.k, r.i, r.p ?? null, 'id' in r ? r.id : rowId(r)]));
    if (formed.length !== rows.length || key(formed) !== key(rows)) return null;
  } catch { return null; }
  const parts = deltaSlices(change);
  const { module, commit } = whole;
  const set = sha(JSON.stringify([module, branch, commit, reader, head, 'change', held.set, digest, parts.map((s) => sha(JSON.stringify(s)))])).slice(0, 24);
  const common = { module, commit, reader_version: reader, ...(branch != null ? { branch } : {}) };
  const events = parts.map((s, i) => ({ key: `uses.slice:${module}:${set}:${i}`, kind: 'uses.slice', body: { ...common, set, slice: i, of: parts.length, base: held.set, rows: s.rows, gone: s.gone } }));
  events.push({ key: `uses.set:${module}:${set}`, kind: 'uses.set', body: { ...common, set, slices: parts.length, rows: rows.length, head, base: held.set, digest } });
  const bytes = sent(events);
  if (bytes >= whole.bytes) return null;
  return { module, commit, set, rows: rows.length, events, delta: { base: held.set, whole: whole.bytes }, bytes };
}

/** Each module's uses-file object id at a commit (git ls-tree of the modules folder): module -> blob. */
export function blobsAt(root, cfg, commit) {
  const dir = `${dirname(usesPath(cfg, 'x'))}/`;
  const r = git(['ls-tree', '-r', commit, '--', dir], { cwd: root, allowFail: true });
  const out = new Map();
  if (r.code !== 0) return out;
  for (const line of r.stdout.split('\n')) {
    const m = /^\d+ blob ([0-9a-f]+)\t(.+)$/.exec(line);
    if (!m || !m[2].endsWith('.uses.json')) continue;
    const module = m[2].slice(m[2].lastIndexOf('/') + 1, -'.uses.json'.length);
    if (usesPath(cfg, module) === m[2]) out.set(module, m[1]);
  }
  return out;
}

// ---- the store's answers, read a bounded page at a time ----

const ASK = 40; // names or modules to a question (the service's bound)

/**
 * The rows naming any of `names`, across the store's modules (each its current set): [{ module, set, row }]. With `each`,
 * none is kept: each row is handed to `each(row)` as its page arrives (the rows naming a much-used module can be most of
 * the store's uses data), and the answer is []. Asked narrowly only of a store that says `caps.narrow_rows` (a store from
 * before reads none of these): `items`, only the rows by those items of a name; `under`, also by each item under one of
 * those (the item, its members and fields); `hands`, only the rows that hand a name on; `cap`, the bytes of a page;
 * `timeoutMs`, how long a page may take.
 */
export function storeRowsNaming(cfg, call, names, { kinds = null, each = null, items = null, under = null, hands = false, cap = null, timeoutMs = null } = {}) {
  const out = [];
  const opts = timeoutMs ? { ...call, timeoutMs } : call;
  for (let i = 0; i < names.length; i += ASK) {
    let after = 0;
    for (;;) {
      const r = serviceView(cfg, 'uses/rows', {
        names: names.slice(i, i + ASK).join(','), ...(kinds ? { kinds: kinds.join(',') } : {}), ...(items?.length ? { items: items.join(',') } : {}),
        ...(under?.length ? { under: JSON.stringify(under) } : {}), ...(hands ? { hands: 'on' } : {}), ...(cap ? { cap } : {}), after,
      }, opts) || {};
      if (each) for (const x of r.rows || []) each(x);
      else out.push(...(r.rows || []));
      if (r.next == null || r.next <= after) break;
      after = r.next;
    }
  }
  return out;
}

/** Named modules' own rows from the store: { sets: module -> its set (index entry and header), rows: module -> [row] }. */
export function storeModuleRows(cfg, call, modules) {
  const sets = {}; const rows = {};
  for (let i = 0; i < modules.length; i += ASK) {
    let after = 0;
    for (;;) {
      const r = serviceView(cfg, 'uses/module', { modules: modules.slice(i, i + ASK).join(','), after }, call) || {};
      Object.assign(sets, r.sets || {});
      for (const x of r.rows || []) if (sets[x.module]?.set === x.set) (rows[x.module] ||= []).push(x.row);
      if (r.next == null || r.next <= after) break;
      after = r.next;
    }
  }
  return { sets, rows };
}

/**
 * Who notify must read the uses of, from the rows alone (pure): the modules with a row naming one of `seeds` (the changed
 * providers) — a use or mock of it, a use through it, a copy of it, an order fault or a place outside the standard that names
 * it, a kind relabelled from it — followed hop by hop: a module that hands a named module on (a re-export, or `export *` of
 * its module object) or relabels its kind is itself named next, as the notice follows such routes (notice.mjs resolvesAnew,
 * `through`; usesfile.mjs reExportsReached). Then each place outside the standard that may refer to any earlier module (`*`,
 * or no mayRefer) where a named module is earlier, or to the module's own providers (`^`) where a named module is earlier and
 * in its reach. Every other module's rows name none of them, so its uses tell nothing of this change. `extra` names more
 * modules to follow (those with no uses file, whose re-exports are read from their code).
 * @param rowsNaming (names) -> [{ module, row }]
 */
export function selectUses({ seeds, extra = [], rowsNaming, indexOf, reachOf }) {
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
  const earlier = (u) => [...named].filter((m) => m !== u && indexOf(m) >= 0 && indexOf(m) < indexOf(u));
  for (const { module, row } of rowsNaming(['*', '^'])) {
    if (row.k !== 'outside' || selected.has(module)) continue;
    const ns = rowNames(row).map((x) => x.name);
    const before = earlier(module);
    if (!before.length) continue;
    if (ns.includes('*') || (ns.includes('^') && (() => { const r = reachOf(module); return before.some((m) => r.has(m)); })())) selected.add(module);
  }
  return { selected, named };
}

/**
 * Puts the store's rows of `modules` into each side's written-out product, as their uses files, where the file put together
 * from them is byte for byte the one the side's commit holds (its object id is the blob); returns the modules so written.
 */
function materialise(cfg, call, sides, modules, blobs) {
  const got = new Set();
  if (!modules.length) return got;
  const { sets, rows } = storeModuleRows(cfg, call, modules);
  for (const m of modules) {
    const s = sets[m];
    if (!s?.head || (rows[m] || []).length !== s.rows) continue;
    let text;
    try { text = usesText(reassemble(s.head, rows[m])); } catch { continue; }
    const at = sides.filter((side, i) => blobs[i].has(m));
    if (!at.length || !at.every((side) => { const i = sides.indexOf(side); return blobs[i].get(m) === s.blob && blobId(text, s.blob) === s.blob; })) continue;
    for (const side of at) writeFileSync(join(side.dir, usesPath(side.tree.cfg, m)), text);
    got.add(m);
  }
  return got;
}

const noteOf = (ctx, e) => ctx.log(`note: the store's uses could not be read (${e.message}); the uses files are read`);

/**
 * notify on the service backend: which modules' uses the notice must read for a change to `seeds`, asked of the store's index
 * (`sides`: each { dir, commit, tree }, the product written out before and after). Modules whose current set in the store is
 * the uses file each side holds are looked up by the rows naming the providers, and only those that answer are read, put
 * together from the store's rows; every other module with a uses file is read from its file (and its rows taken from it for
 * the lookup). Returns { only, store, files, total }: `only` the modules the notice reads the uses of (null: every one, as
 * where the store holds none), `store` those read from its rows, `files` those read from their files, `total` the modules
 * with a uses file. Null on the GitHub backend. Fail-safe: a store that cannot be read (or an older one) leaves every uses
 * file to be read, with a note.
 */
export function targetUses(ctx, sides, seeds) {
  const cfg = loadConfig(ctx.root) || {};
  if (!base(cfg).url) return null;
  const call = ctx.serviceCall ? { call: ctx.serviceCall } : {};
  const blobs = sides.map((side) => blobsAt(ctx.root, side.tree.cfg, side.commit));
  const withFile = new Set(blobs.flatMap((b) => [...b.keys()]));
  const all = { only: null, store: [], files: [...withFile].sort(), total: withFile.size };
  try {
    const idx = serviceView(cfg, 'uses', {}, call)?.modules || {};
    const held = new Set([...withFile].filter((m) => {
      const e = idx[m];
      return e && e.complete && e.reader_version === readerPin() && blobs.every((b) => !b.has(m) || b.get(m) === e.blob);
    }));
    if (!held.size) return all;
    // the rest are read from their files, here for their rows, and by the notice
    const local = []; const unread = new Set();
    for (const m of withFile) {
      if (held.has(m)) continue;
      for (const side of sides.filter((s, i) => blobs[i].has(m))) {
        const data = readUses(side.dir, m, { cfg: side.tree.cfg });
        if (!data || typeof data !== 'object' || Array.isArray(data)) { unread.add(m); continue; }
        for (const row of usesRows(data).rows) local.push({ module: m, row });
      }
    }
    // the kinds of row a notice reads (it reads no package or taken-in part)
    const kinds = ['use', 'mock', 'outside', 'order-fault', 'copy'];
    const rowsNaming = (names) => {
      const want = new Set(names);
      return [
        ...storeRowsNaming(cfg, call, names, { kinds }).filter((x) => held.has(x.module) && idx[x.module].set === x.set),
        ...local.filter((x) => kinds.includes(x.row.k) && rowNames(x.row).some((n) => want.has(n.name))),
      ];
    };
    const trees = sides.map((s) => s.tree);
    const indexOf = (id) => trees.map((t) => t.byId.get(id)?.index).find((i) => i !== undefined) ?? -1;
    const caches = new Map(trees.map((t) => [t, new Map()]));
    const reachOf = (u) => new Set(trees.filter((t) => t.byId.has(u)).flatMap((t) => [...transitiveReach(t, t.byId.get(u), caches.get(t)).reach]));
    // a module with no uses file on a side is read from its code there, re-exports included: where one has none on either
    // side (the notice reads its imports), every module lacking one is followed, as a module may hand a provider on through it
    const lacking = [...new Set(trees.flatMap((t) => t.modules.map((m) => m.id)))].filter((m) => sides.some((s, i) => s.tree.byId.has(m) && !blobs[i].has(m)));
    const extra = lacking.some((m) => !withFile.has(m)) ? lacking : [];
    const { selected } = selectUses({ seeds, extra, rowsNaming, indexOf, reachOf });
    mark('the rows naming the changed modules');
    note(`reading the uses of ${[...selected].filter((m) => held.has(m)).length} module(s) …`);
    const fromStore = materialise(cfg, call, sides, [...selected].filter((m) => held.has(m)).sort(), blobs);
    const only = new Set([...selected, ...unread]);
    return { only: [...only].sort(), store: [...fromStore].sort(), files: [...withFile].filter((m) => !held.has(m) || (only.has(m) && !fromStore.has(m))).sort(), total: withFile.size };
  } catch (e) {
    noteOf(ctx, e);
    return all;
  }
}

/**
 * On the service backend, puts each named module's uses into the product written out at a commit (`sides`: each { dir,
 * commit }) from the store's rows, where its current set there is complete, of the very uses file that commit holds and of
 * this tool's reader; any other is left as its file was written out. Returns { store, files } (the modules read each way), or
 * null on the GitHub backend. Fail-safe: a store that cannot be read leaves the files, with a note. (related: the told module.)
 */
export function readStoreUses(ctx, sides, { modules }) {
  const cfg = loadConfig(ctx.root) || {};
  if (!base(cfg).url) return null;
  const call = ctx.serviceCall ? { call: ctx.serviceCall } : {};
  const full = sides.map((s) => ({ ...s, tree: { cfg: loadConfig(s.dir) || {} } }));
  const blobs = full.map((side) => blobsAt(ctx.root, side.tree.cfg, side.commit));
  const have = modules.filter((m) => blobs.some((b) => b.has(m)));
  let got = new Set();
  try {
    const idx = serviceView(cfg, 'uses', {}, call)?.modules || {};
    const held = have.filter((m) => idx[m]?.complete && idx[m].reader_version === readerPin() && blobs.every((b) => !b.has(m) || b.get(m) === idx[m].blob));
    got = materialise(cfg, call, full, held, blobs);
  } catch (e) {
    noteOf(ctx, e);
  }
  return { store: [...got].sort(), files: have.filter((m) => !got.has(m)).sort() };
}
