// The write lease and ARCH's reserve (requirement 38; design section 2, "write leases" and settings' "reserve"): one GitHub
// content write of any machine of the product, granted where the product's grants in the last hour and the last minute are
// under 95 percent of GitHub's limits less PROCESS's own share (the caps of the earlier state service), the
// hour's cap less ARCH's reserve for any other role. A lease keeps the role that made it, for the pool's "used, by whom, what
// remains" (process/decisions/write-budget.md). A lease older than the hour is deleted by the next request for one.
import { getSetting, setSetting, refuse } from './schema.mjs';

export const WRITE_CAPS = { hour: { cap: 447, windowMs: 3600000 }, minute: { cap: 71, windowMs: 60000 } };
const KEEP = WRITE_CAPS.hour.windowMs;
const RESERVE_FOR = 'arch';
const RESERVE_MAX = Math.floor(WRITE_CAPS.hour.cap / 2);

/** A write lease: { role } (the role that asks: ARCH's reserve is left to it alone; kept on the lease). Granted { go: true }, or { go: false, retryAt, waitMs }. */
export function writeLease(q, b, now = Date.now()) {
  const who = b?.role;
  q('DELETE FROM write_leases WHERE slug IS NULL AND at <= ?', now - KEEP);
  const recent = q('SELECT at FROM write_leases WHERE slug IS NULL AND at > ? ORDER BY at', now - KEEP).map((r) => r.at);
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
  q('INSERT INTO write_leases (at, role) VALUES (?, ?)', now, typeof who === 'string' && who ? who : null);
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

/** The pool now: each window's cap, used and left; what of the hour is left to roles other than ARCH; the hour's writes by role. */
export function writePool(q, now = Date.now()) {
  const rows = q('SELECT at, role FROM write_leases WHERE slug IS NULL AND at > ?', now - KEEP);
  const reserve = getSetting(q, 'reserve', 0);
  const out = { at: now, reserve };
  for (const [name, { cap, windowMs }] of Object.entries(WRITE_CAPS)) {
    const used = rows.filter((r) => r.at > now - windowMs).length;
    out[name] = { cap, used, left: Math.max(0, cap - used), ...(name === 'hour' ? { left_to_others: Math.max(0, cap - reserve - used) } : {}) };
  }
  out.by_role = {};
  for (const r of rows) { const k = r.role ?? '(none)'; out.by_role[k] = (out.by_role[k] || 0) + 1; }
  return out;
}

// The push lease (the owner's decision of 4 Dec 2026, process/decisions/pacer.md; as the earlier state service's push lease):
// GitHub takes about six pushes a minute to one repository and a push answers with no rate-limit header, so each push asks
// the product's one object first: six grants in any 63.2 s per repository, race-free; a refusal names when the oldest grant
// ages out. Held in the write-leases table with the repository's slug.
export const PUSH_CAP = 6;
export const PUSH_WINDOW = 63200;
const SLUG = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;

/** A push lease: { slug, role } (the role is not stored). Granted { go: true, at, granted, cap, windowMs }, or { go: false, retryAt, waitMs, cap, windowMs }. */
export function pushLease(q, b, now = Date.now()) {
  const slug = b?.slug;
  if (typeof slug !== 'string' || !SLUG.test(slug)) refuse('name the repository as owner/name');
  q('DELETE FROM write_leases WHERE slug IS NOT NULL AND at <= ?', now - PUSH_WINDOW);
  const recent = q('SELECT at FROM write_leases WHERE slug = ? AND at > ? ORDER BY at', slug, now - PUSH_WINDOW).map((r) => r.at);
  if (recent.length >= PUSH_CAP) {
    const retryAt = recent[recent.length - PUSH_CAP] + PUSH_WINDOW;
    return { go: false, retryAt, waitMs: retryAt - now, cap: PUSH_CAP, windowMs: PUSH_WINDOW };
  }
  q('INSERT INTO write_leases (at, slug) VALUES (?, ?)', now, slug);
  return { go: true, at: now, granted: recent.length + 1, cap: PUSH_CAP, windowMs: PUSH_WINDOW };
}
