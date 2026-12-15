// The write lease and ARCH's reserve (requirement 38; design section 2, "write leases" and settings' "reserve"): one GitHub
// content write of any machine of the product, granted where the product's grants in the last hour and the last minute are
// under 95 percent of GitHub's limits less PROCESS's own share (the caps of today's service, service/src/worker.js), the
// hour's cap less ARCH's reserve for any other role. A lease older than the hour is deleted by the next request for one.
import { getSetting, setSetting, refuse } from './schema.mjs';

export const WRITE_CAPS = { hour: { cap: 447, windowMs: 3600000 }, minute: { cap: 71, windowMs: 60000 } };
const KEEP = WRITE_CAPS.hour.windowMs;
const RESERVE_FOR = 'arch';
const RESERVE_MAX = Math.floor(WRITE_CAPS.hour.cap / 2);
const roleOf = (x) => (typeof x === 'string' && x.length <= 40 ? x : null);

/** A write lease: { role }. Granted { go: true }, or { go: false, retryAt, waitMs }. */
export function writeLease(q, b, now = Date.now()) {
  const who = roleOf(b?.role);
  q('DELETE FROM write_leases WHERE at <= ?', now - KEEP);
  const recent = q('SELECT at FROM write_leases WHERE at > ? ORDER BY at', now - KEEP).map((r) => r.at);
  const reserve = who === RESERVE_FOR ? 0 : getSetting(q, 'reserve', 0);
  let retryAt = 0;
  const said = {};
  for (const [name, { cap, windowMs }] of Object.entries(WRITE_CAPS)) {
    const mine = name === 'hour' ? cap - reserve : cap;
    const inWindow = recent.filter((t) => t > now - windowMs);
    if (inWindow.length >= mine) retryAt = Math.max(retryAt, inWindow[inWindow.length - mine] + windowMs);
    said[name] = { granted: inWindow.length, cap: mine };
  }
  if (retryAt > 0) return { go: false, retryAt, waitMs: retryAt - now, ...said };
  q('INSERT INTO write_leases (at, role) VALUES (?, ?)', now, who);
  for (const k of Object.keys(said)) said[k].granted += 1;
  return { go: true, at: now, ...said };
}

/** ARCH's reserve of the hour: { role: 'arch', count }, 0 to half the hour's cap. Repeat: equal value. */
export function setReserve(q, b) {
  if (b?.role !== RESERVE_FOR) refuse(`only ${RESERVE_FOR} sets its reserve`, 403);
  if (!Number.isInteger(b.count) || b.count < 0 || b.count > RESERVE_MAX) refuse(`the reserve is a whole number from 0 to ${RESERVE_MAX}`);
  if (getSetting(q, 'reserve', 0) === b.count) return { already: 'set', reserve: b.count };
  setSetting(q, 'reserve', b.count);
  return { reserve: b.count };
}

/** The pool now: each window's cap, used and left; what of the hour is left to roles other than ARCH; the hour's grants by role. */
export function writePool(q, now = Date.now()) {
  const rows = q('SELECT at, role FROM write_leases WHERE at > ?', now - KEEP);
  const reserve = getSetting(q, 'reserve', 0);
  const out = { at: now, reserve };
  for (const [name, { cap, windowMs }] of Object.entries(WRITE_CAPS)) {
    const used = rows.filter((r) => r.at > now - windowMs).length;
    out[name] = { cap, used, left: Math.max(0, cap - used), ...(name === 'hour' ? { left_to_others: Math.max(0, cap - reserve - used) } : {}) };
  }
  out.by_role = {};
  for (const r of rows) out.by_role[r.role ?? '(none)'] = (out.by_role[r.role ?? '(none)'] || 0) + 1;
  return out;
}
