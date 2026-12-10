// The interface records (design part 2, section 10, rule 6; the owner's choice A of 9 Dec 2026, "keep interface records and
// compare at push"): a module's items' means as the tool compares them, its providers' kinds and errors named by reference, made
// by one tool-and-reader version from the module's own files at one content (`digest`). The tool sends one as
// `iface.record {module, digest, means_version, reader, commit, bytes, record}`: notify for each module a merge changed (its
// after side, worked out already), and push where its preflight found none for the tranche tip and worked it out.
//
// A record is a cache the tool can always work out again, never a build fact: the fold keeps, per module, the newest
// IFACE_KEEP records (one per digest and version) as a small index, `s.iface[module]`, and the record itself stays in its
// event's body. A record the index no longer keeps has its body retired to a stub (its fields but the record), so the log
// holds the live records only and grows with the code. A record is read only where its digest, means version and reader are
// the ones asked for, so a record kept or retired wrongly can only make the tool work a side out afresh. The index is made
// only when the first such event comes, so a log without one folds to the very state it folded to before.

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

/** The fold of an `iface.record` (a retired stub folds as its record did: it reads no record). */
export function applyIface(s, ev) {
  const b = ev.body;
  const idx = (s.iface ||= {});
  const same = (e) => e.digest === b.digest && e.means_version === b.means_version && e.reader === b.reader;
  const list = (idx[b.module] || []).filter((e) => !same(e));
  list.push({ digest: b.digest, means_version: b.means_version, reader: b.reader, commit: b.commit, bytes: b.bytes, seq: ev.seq, at: ev.at });
  idx[b.module] = list.slice(-IFACE_KEEP);
}

/** The events of a module's records the index keeps (their seqs). */
export const ifaceSeqs = (s, module) => (s.iface?.[module] || []).map((e) => e.seq);

/**
 * After an `iface.record` is folded: the bodies of the module's records the index no longer keeps (`before`, its seqs before
 * the fold) are retired to stubs, their fields but the record kept, so a refold gives the same index. Answers the bytes freed.
 */
export function ifaceRetire(q, s, module, before) {
  const now = new Set(ifaceSeqs(s, module));
  let freed = 0;
  for (const seq of before.filter((x) => !now.has(x))) {
    const r = q("SELECT body FROM events WHERE seq = ? AND kind = 'iface.record'", seq)[0];
    if (!r) continue;
    const { record, ...rest } = JSON.parse(r.body);
    if (record === undefined) continue;
    const stub = JSON.stringify({ ...rest, retired: true });
    q('UPDATE events SET body = ? WHERE seq = ?', stub, seq);
    freed += r.body.length - stub.length;
  }
  return freed;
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
  const r = q('SELECT body FROM events WHERE seq = ?', e.seq)[0];
  const body = r ? JSON.parse(r.body) : null;
  if (!body?.record) return { none: true, held: list.length };
  return { module, digest, commit: e.commit, seq: e.seq, record: body.record };
}
