// The interface records (design part 2, section 10, rule 6; the owner's choice A of 9 Dec 2026, "keep interface records and
// compare at push"): a module's items' means as the tool compares them, its providers' kinds and errors named by reference, made
// by one tool-and-reader version from the module's own files at one content (`digest`). The tool sends one as
// `iface.record {module, digest, means_version, reader, commit, bytes, record}`: notify for each module a merge changed (its
// after side, worked out already), and push where its preflight found none for the tranche tip and worked it out.
//
// A record is a cache the tool can always work out again, never a build fact: the fold keeps, per module, the newest
// IFACE_KEEP records (one per digest and version) as a small index, `s.iface[module]`, and the record itself is kept in its
// own table, `iface_records`, a row a record. A record the index no longer keeps has its row deleted, so the table holds the
// live records only. A record is read only where its digest, means version and reader are the ones asked for, so a record kept
// or deleted wrongly can only make the tool work a side out afresh.

/** The records of one module the store keeps: the tranche tip's, and one newer or racing it. */
export const IFACE_KEEP = 2;

const HEX = /^[0-9a-f]{40,64}$/;
const MODULE = /^[a-z0-9-]{1,100}$/;

/** Validation of an `iface.record` body (reducer.mjs validate); throws a plain message. */
export function ifaceValid(b) {
  const ok = MODULE.test(b.module ?? '') && typeof b.digest === 'string' && /^[0-9a-f]{64}$/.test(b.digest)
    && typeof b.means_version === 'string' && /^[0-9a-f]{16,64}$/.test(b.means_version)
    && typeof b.reader === 'string' && b.reader && b.reader.length <= 100
    && typeof b.commit === 'string' && HEX.test(b.commit) && Number.isInteger(b.bytes) && b.bytes >= 0
    && (b.record == null || (typeof b.record === 'object' && !Array.isArray(b.record)));
  if (!ok) throw new Error('iface.record: {module, digest, means_version, reader, commit, bytes, record}');
}

/** The fold of an `iface.record` (it reads no record: the object keeps it, ifaceTake). */
export function applyIface(s, ev) {
  const b = ev.body;
  const idx = (s.iface ||= {});
  const same = (e) => e.digest === b.digest && e.means_version === b.means_version && e.reader === b.reader;
  const list = (idx[b.module] || []).filter((e) => !same(e));
  list.push({ digest: b.digest, means_version: b.means_version, reader: b.reader, commit: b.commit, bytes: b.bytes, seq: ev.seq, at: ev.at });
  idx[b.module] = list.slice(-IFACE_KEEP);
}

/** The table the records are kept in. */
export const IFACE_RECORDS = 'CREATE TABLE IF NOT EXISTS iface_records (module TEXT NOT NULL, digest TEXT NOT NULL, means_version TEXT NOT NULL, reader TEXT NOT NULL, record TEXT NOT NULL, PRIMARY KEY (module, digest, means_version, reader))';

/**
 * After an `iface.record` is folded (or found held already), inside its transaction: its record kept in its row where the
 * index keeps it, and the rows of the module's records the index no longer keeps deleted.
 */
export function ifaceTake(q, s, b) {
  const list = s.iface?.[b.module] || [];
  if (b.record != null && list.some((e) => e.digest === b.digest && e.means_version === b.means_version && e.reader === b.reader)) {
    q('INSERT INTO iface_records (module, digest, means_version, reader, record) VALUES (?, ?, ?, ?, ?) ON CONFLICT(module, digest, means_version, reader) DO UPDATE SET record = excluded.record',
      b.module, b.digest, b.means_version, b.reader, JSON.stringify(b.record));
  }
  for (const r of q('SELECT digest, means_version, reader FROM iface_records WHERE module = ?', b.module)) {
    if (!list.some((e) => e.digest === r.digest && e.means_version === r.means_version && e.reader === r.reader)) q('DELETE FROM iface_records WHERE module = ? AND digest = ? AND means_version = ? AND reader = ?', b.module, r.digest, r.means_version, r.reader);
  }
}

/**
 * GET /iface?module=&digest=&means_version=&reader=: the record of that module made from that content by that version, as
 * { module, digest, commit, seq, record }; { none: true, held } where the store keeps none (held: how many it keeps of the
 * module, of any digest or version).
 */
export function ifaceQuery(q, s, { module, digest, means_version: version, reader } = {}) {
  if (!MODULE.test(module ?? '') || !digest || !version || !reader) { const e = new Error('name module, digest, means_version and reader'); e.status = 400; throw e; }
  const list = s.iface?.[module] || [];
  const e = list.find((x) => x.digest === digest && x.means_version === version && x.reader === reader);
  if (!e) return { none: true, held: list.length };
  const r = q('SELECT record FROM iface_records WHERE module = ? AND digest = ? AND means_version = ? AND reader = ?', module, digest, version, reader)[0];
  if (!r) return { none: true, held: list.length };
  return { module, digest, commit: e.commit, seq: e.seq, record: JSON.parse(r.record) };
}
