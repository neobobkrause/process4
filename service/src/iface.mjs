// The interface records (the owner's design: worked out from the code, "a branch's set at each push, the module's current set
// at its merge"; "what preflight reads"): one table, `iface`, a row for each module's current record (line '') and one for each
// open job's branch; a branch's row also holds what its merge changes (`changed`: the changed items of each module its merged
// result changes, worked out by the push from the code, which the merge tells from: notify.mjs). Written by the push (POST /iface/put, the branch's row replaced; the current one where the store held
// none); the branch's row becomes the current one at its merge (POST /merge, in the merge's transaction: the record it
// replaces deleted), and goes at its close (POST /uses/close). Made at its first write.

const MODULE = /^[a-z0-9-]{1,100}$/;
const TABLE = 'CREATE TABLE IF NOT EXISTS iface (module TEXT NOT NULL, line TEXT NOT NULL, record TEXT NOT NULL, changed TEXT, PRIMARY KEY (module, line)) WITHOUT ROWID';
/** The most characters of a record. */
export const IFACE_MAX = 600 * 1024;

const bad = (msg) => { const e = new Error(msg); e.status = 400; throw e; };
const has = (q) => q("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = 'iface'").length > 0;

/** POST /iface/put { module, line, record, changed? }: the record of `module` on `line` ('' its current one), replaced. */
export function ifacePut(q, { module, line = '', record, changed = null } = {}) {
  if (!MODULE.test(module ?? '') || typeof line !== 'string' || line.length > 200 || !record || typeof record !== 'object') bad('iface/put: { module, line, record, changed? }');
  const text = JSON.stringify(record);
  const ch = changed == null || !line ? null : JSON.stringify(changed);
  if (text.length > IFACE_MAX || (ch && ch.length > IFACE_MAX)) bad(`a record or its changes are over ${IFACE_MAX} characters`);
  q(TABLE);
  q('INSERT INTO iface (module, line, record, changed) VALUES (?, ?, ?, ?) ON CONFLICT (module, line) DO UPDATE SET record = excluded.record, changed = excluded.changed', module, line, text, ch);
  return { written: 1 };
}

/** GET /iface?module=&line=: { module, line, record, changed } or { none: true }. */
export function ifaceQuery(q, { module, line = '' } = {}) {
  if (!MODULE.test(module ?? '')) bad('name the module');
  const r = has(q) ? q('SELECT record, changed FROM iface WHERE module = ? AND line = ?', module, line)[0] : null;
  return r ? { module, line, record: JSON.parse(r.record), changed: r.changed == null ? null : JSON.parse(r.changed) } : { none: true };
}

/** At a merge of `line`: its record becomes `module`'s current one, the one it replaces deleted. */
export function ifaceMerge(q, module, line) {
  if (!has(q) || !line || !q('SELECT 1 AS x FROM iface WHERE module = ? AND line = ?', module, line).length) return;
  q("DELETE FROM iface WHERE module = ? AND line = ''", module);
  q("UPDATE iface SET line = '', changed = NULL WHERE module = ? AND line = ?", module, line);
}

/** A module that left the module list (POST /merge): its records go. */
export function ifaceGone(q, module) {
  if (has(q)) q('DELETE FROM iface WHERE module = ?', module);
}

/** At a close of `line` unmerged: its rows go. */
export function ifaceClose(q, line) {
  if (has(q) && line) q('DELETE FROM iface WHERE line = ?', line);
}
