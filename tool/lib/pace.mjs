// Pacing to GitHub's published limits (the owner's decisions G1, G2 of 27 Nov 2026 and K1-K5 of 27 Nov 2026), held on
// each machine in one small file in the temporary folder, under a lock, so that parallel p4 commands on one machine
// share it. Each limit is one GitHub publishes, or its one-second advice; nothing else is added:
// - REST points, 900 a minute (a GET 1 point, any other method 5): each machine's sliding 60 s, held to its role's
//   share of points (POINTS);
// - content creation, 80 a minute and 500 an hour (every gh call but a GET is counted as content): where the product's state
//   service hands out write leases, a lease from it for each write, the product's writes counted race-free across its
//   machines against 71 a minute and 447 an hour, 95% less PROCESS's own share (P1 of the pacer review, 11 Dec 2026), and no charge for a job opened (its
//   writes ask their own leases); else, or where the service fails, each machine's sliding 60 s and 60 minutes of content
//   writes held to its role's shares (MINUTE, HOUR), ARCH's hour also carrying a charge of JOB_CHARGE for each job it opens,
//   kept here only (nothing is written to GitHub for it);
// - at least one second between content writes (GitHub's best practice; G1);
// - 6 pushes a minute per repository: where the product's state service hands out push leases, a lease from it (the six
//   shared race-free across the product's machines); else, or where it fails, each role's share of a push a minute to one
//   repository (PUSHES);
// - the primary limit, 5,000 an hour: where an answer says x-ratelimit-remaining 0, every request of the machine waits
//   until x-ratelimit-reset (`primaryUntil`);
// - a secondary limit's refusal: every write of the machine waits until the time the refusal gives (K4, `notBefore`).
// A request beyond a share waits for room; nothing is refused, unless the wait is longer than LONGEST, when the command
// fails as G2 does, naming the time (UTC) after which to run it again.
import { closeSync, existsSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Fail } from './util.mjs';

/**
 * Each role's shares, the one place they are set: content writes a minute and an hour, REST points a minute, and pushes
 * a minute to one repository (below 1: one push every 1/share minutes). With eight jobs, one ARCH, coordinator, ROOT,
 * watcher and PROCESS, four walkers and four lanes, they come to about 95% of each of GitHub's limits (the owner's
 * decision A, 27 Nov 2026): content 76 of 80 a minute and 475 of 500 an hour, points 854 of 900 a minute, pushes 5.69
 * of 6 a minute (the minute, the points and the non-job hour flex to the live fleet, below). The hour: ARCH's 350 holds its own writes and a charge of one job's hour (10) for each job it opens,
 * so the jobs' writes are counted there, not again; with the others' 125 that is 475. A job's own 10 an hour leaves room
 * for a job with a failed run and notices (about 13 in its life). Content and points are whole numbers (a share holds
 * whole requests); their rounding is taken up by ARCH's minute and hour, and by the coordinator's minute. Where the product's
 * write lease is in use (setWriteLeaseProbe), the minute and hour shares and the charge are not used for a write: the
 * service's one count of the product's writes stands for them; they hold again wherever it is not.
 */
export const SHARES = {
  arch: { minute: 32, hour: 350, points: 325, pushes: 0.65 },
  job: { minute: 3, hour: 10, points: 32, pushes: 0.325 },
  coordinator: { minute: 4, hour: 19, points: 43, pushes: 0.1625 },
  root: { minute: 2, hour: 4, points: 22, pushes: 0.1625 },
  watcher: { minute: 1, hour: 2, points: 11, pushes: 0.1625 },
  walker: { minute: 1, hour: 9, points: 22, pushes: 0.1625 },
  process: { minute: 5, hour: 28, points: 65, pushes: 0.65 },
  lane: { minute: 1, hour: 9, points: 11, pushes: 0.1625 },
  // A check session (the store and notice design of 14 December 2026, section 3, "Told") writes nothing to GitHub and reads
  // nothing through its REST interface: it fetches the shared code with git and reads and writes the product's store only.
  // It has no share; the others' sums are unchanged.
  check: { minute: 0, hour: 0, points: 0, pushes: 0 },
};
/**
 * While a product's development is stopped no job runs, so the jobs' shares (eight jobs) sit idle. The standing roles of a
 * product (ARCH, the coordinator, ROOT, the watcher and the lanes) then borrow that pool, each in proportion to its own
 * share of each limit, so together they take no more than the jobs held and the total stays where the owner's 95% put it
 * (the owner's "Decision: A and B, fix $HOME, borrow while stopped, fold the texts", 4 Dec 2026). A walking session, a job
 * and PROCESS (another repository) borrow nothing. The hour lends nothing: the jobs' hour is not a pool beside the others'
 * 475 but inside ARCH's 350 (JOB_CHARGE for each job it opens), so while no job is opened it is already ARCH's; lending it
 * again would put the hour above 475 (486 for the standing roles at peak, 550 with the walking sessions and PROCESS).
 */
const JOBS = 8;
const STANDING = { arch: 1, coordinator: 1, root: 1, watcher: 1, lane: 4 };
const METRICS = ['minute', 'hour', 'points', 'pushes'];
/** The jobs' idle pool of each limit: none of the hour, which is inside ARCH's. */
const LENT = { minute: JOBS * SHARES.job.minute, hour: 0, points: JOBS * SHARES.job.points, pushes: JOBS * SHARES.job.pushes };
export const STOPPED_SHARES = Object.fromEntries(Object.keys(STANDING).map((role) => [role, Object.fromEntries(METRICS.map((m) => {
  const base = Object.entries(STANDING).reduce((n, [r, k]) => n + SHARES[r][m] * k, 0);
  const extra = (LENT[m] * SHARES[role][m]) / base;
  return [m, m === 'pushes' ? Math.floor((SHARES[role][m] + extra) * 1e4) / 1e4 : SHARES[role][m] + Math.floor(extra)];
}))]));
/** A role's shares: borrowed while its product's development is stopped, its own otherwise. */
export const sharesFor = (role, stopped = false) => (stopped && STOPPED_SHARES[role]) || SHARES[role] || SHARES.job;

/**
 * Flexing the backstopped per-minute limits to the live fleet, so a quiet fleet is not held to its share of the PEAK
 * concurrency (the design "flex to actual load", 4 Dec 2026). The static SHARES divide each limit across the PEAK fleet; when
 * fewer sessions are live, a role may safely use more of the per-minute REST-points and content-writes budgets, because any
 * brief overshoot from a stale roster is caught by the reactive backstop (primaryUntil/notBefore reach the whole machine, so
 * it cannot persist). Pushes (a git push gives no header, so pace.mjs has no backstop for them) are NEVER flexed this way.
 * PEAK is the fleet the static shares sum to; BUDGET[m] is that sum (points 854, minute 76 — about 95% of GitHub's 900 and 80).
 * A role's flexed share is static x BUDGET / W, where W sums each present role's static share over the live counts (clamped to
 * [0, peak]; the computing role's own count forced to at least one, so a brand-new session not yet in the roster still counts
 * itself; a role the roster omits taken at its peak, so an unknown role is assumed present, never absent). Present counts never
 * exceed peak, so W <= BUDGET and a flexed share is never below the static one; and when every machine divides by the same W,
 * the live sessions' shares sum to exactly BUDGET (<= the limit). An undercounting roster makes W too small on the machine that
 * undercounts, so it over-allocates a per-minute budget — caught by the backstop, so it cannot persistently exceed the limit.
 *
 * The hour flexes the same way (the owner's "Decision: the hourly write limit follows the sessions actually running, as the
 * per-minute limits do", 10 Dec 2026), with two differences. A job is left out: its own 10 an hour never flexes (it is what
 * ARCH's JOB_CHARGE for each opening stands for) and its count is not in W, since the jobs' hour is inside ARCH's; so
 * BUDGET.hour is the non-job roles' sum at peak, 475, and W sums the present non-job roles. And the share is a whole number
 * (floor), so the live sessions' hours sum to at most 475: with no walker and no lane ARCH's is floor(350 x 475 / 403) = 412,
 * at peak exactly 350. While development is stopped the hour is the LARGER of the borrowed share (STOPPED_SHARES) and the
 * flexed one, never their sum, so no share is below what either rule alone gives (limits(), `eff`). As the hour lends
 * nothing while stopped (STOPPED_SHARES), the borrowed hour is the static one, so the larger is the flexed hour and the total
 * is at most 475 in every case: stopped or not, any fleet, or no roster (the static 475).
 */
// A check session counts within the slots (eight at most); its shares are none, so it adds nothing to a budget.
const PEAK = { arch: 1, job: 8, coordinator: 1, root: 1, watcher: 1, walker: 4, process: 1, lane: 4, check: 8 };
const FLEX_METRICS = ['minute', 'points', 'hour'];
/** The roles a metric is flexed over: every role, but for the hour every role except a job. */
const flexRoles = (m) => Object.keys(PEAK).filter((r) => m !== 'hour' || r !== 'job');
export const BUDGET = Object.fromEntries(FLEX_METRICS.map((m) => [m, flexRoles(m).reduce((n, r) => n + SHARES[r][m] * PEAK[r], 0)]));
export function flexedShare(role, m, live) {
  if (!live || !FLEX_METRICS.includes(m) || !SHARES[role] || !flexRoles(m).includes(role)) return null;
  const count = (r) => Math.max(0, Math.min(Number.isFinite(live[r]) ? live[r] : (PEAK[r] ?? 0), PEAK[r] ?? 0));
  let w = 0;
  for (const r of flexRoles(m)) w += (r === role ? Math.max(count(r), 1) : count(r)) * SHARES[r][m];
  if (!(w > 0)) return null;
  return m === 'hour' ? Math.floor((SHARES[role][m] * BUDGET[m]) / w) : (SHARES[role][m] * BUDGET[m]) / w;
}

let stopProbe = null;
let stopSeen = null;
/** Whether the product's development is stopped, asked only when a request would otherwise wait (p4.mjs sets it). */
export const setStopProbe = (fn) => { stopProbe = fn; stopSeen = null; };
function stoppedNow() {
  if (stopSeen !== null || !stopProbe) return !!stopSeen;
  const probe = stopProbe;
  stopProbe = null; // the probe's own reads are paced; it is never asked again from inside itself
  try { stopSeen = !!probe(); } catch { stopSeen = false; }
  stopProbe = probe;
  return stopSeen;
}

let liveProbe = null;
let liveSeen;
/**
 * The live fleet (a map role -> live count) used to flex the backstopped limits (a minute and an hour), asked only when a request would
 * otherwise wait (p4.mjs sets it from the state service's /statuses view). Null where no roster is available — the PROCESS
 * single-session repository, and products on the GitHub backend — which keeps the static shares (today's safe division).
 */
export const setLiveProbe = (fn) => { liveProbe = fn; liveSeen = undefined; };
function liveNow() {
  if (liveSeen !== undefined || !liveProbe) return liveSeen ?? null;
  const probe = liveProbe;
  liveProbe = null; // the probe's own reads are paced; it is never asked again from inside itself
  try { const v = probe(); liveSeen = v && typeof v === 'object' ? v : null; } catch { liveSeen = null; }
  liveProbe = probe;
  return liveSeen;
}

/** The probe's answer as { go: true } or { waitMs }; null for anything else (a throw, a garbled answer). */
function leaseNow(probe, q, nowMs) {
  let a;
  try { a = probe(q); } catch { return null; }
  if (a?.go === true) return { go: true };
  if (a?.go !== false) return null;
  // the service's own wait, where it gives one, so a clock apart from the service's does not stretch or cut it
  const ms = Number.isFinite(a.waitMs) ? a.waitMs : Number.isFinite(a.retryAt) ? a.retryAt - nowMs() : NaN;
  return Number.isFinite(ms) ? { waitMs: Math.max(ms, LEASE_MIN_WAIT) } : null;
}
/** A refused lease is asked again no sooner than this, so a lease near its time does not spin the service. */
const LEASE_MIN_WAIT = 250;

let pushLeaseProbe = null;
let leaseBroken = false;
/**
 * Asks the product's state service for one push to a repository ({ slug, role } -> its answer; p4.mjs sets it on the
 * service backend only). A git push answers with no rate-limit header, so no machine can see GitHub's six a minute coming;
 * the service's one object can hand them out race-free across every machine, so a lone session pushes when it needs to
 * instead of once in its static slice of the peak fleet. Unset — the PROCESS repository, a product on the GitHub backend —
 * every push keeps its role's static share (pushWindow), as before.
 */
export const setPushLeaseProbe = (fn) => { pushLeaseProbe = fn; leaseBroken = false; };

let writeLeaseProbe = null;
let writeLeaseBroken = false;
/**
 * Asks the product's state service for one content write ({ role } -> its answer; p4.mjs sets it on the service backend
 * only). GitHub counts the account's content writes as one total, 80 a minute and 500 an hour, but each machine sees only its
 * own; the service's one object counts every machine's, race-free, so a busy role writes into the room the quiet ones leave
 * instead of its static slice of the peak fleet, and ARCH is charged nothing for the jobs it opens, whose real writes take
 * leases of their own (P1 of the pacer review, process/research/pacer-overcaution-11dec.md). Unset — the PROCESS repository,
 * a product without a store — or failed or garbled in this command, every write keeps its role's minute and hour shares and
 * ARCH's charge, exactly as before.
 */
export const setWriteLeaseProbe = (fn) => { writeLeaseProbe = fn; writeLeaseBroken = false; };
/** Whether this command's content writes are counted by the product's write lease (set, and not failed in this command). */
export const writeLeaseInUse = () => !!writeLeaseProbe && !writeLeaseBroken;

/** ARCH's hour carries, for each job it opens with `open --module`, one job's hourly share (K3), where no write lease is in use. */
export const JOB_CHARGE = SHARES.job.hour;
/** The longest wait one command bears; beyond it the command fails, naming when to run it again (as G2). */
export const LONGEST = 30 * 60000;
/** A wait longer than this prints one line naming the share. */
export const SAY_AFTER = 10000;
export const PACE_FILE = join(tmpdir(), 'p4-writes.json');
const MINUTE = 60000;
const HOUR = 3600000;
const GAP = 1000;
const POINTS_WRITE_RESERVE = 5;

const realSleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const utc = (ms) => new Date(ms).toISOString().replace(/\.\d+Z$/, 'Z');

/**
 * The role of this machine's p4 commands: P4_ROLE, which `p4 --as <role>` sets (each starting text's `p4` line). Where it is unset (or
 * names no role), `process` in a repository with no process.json at its root (the process repository), else `job`, the
 * smallest share a product's session has besides the standby ones.
 */
export function roleFor(root, env = process.env) {
  const r = String(env.P4_ROLE ?? '').trim().toLowerCase();
  if (Object.hasOwn(SHARES, r)) return r;
  if (!root) return 'job';
  return existsSync(join(root, 'process.json')) ? 'job' : 'process';
}

let machineRole = null;
/** The role p4.mjs found for this command; the gh calls of the command are paced by it. */
export const useRole = (role) => { machineRole = role; };
export const currentRole = () => machineRole ?? roleFor(null);

let bulk = false;
/** state import/reconcile set this while they run so their reads yield POINTS_WRITE_RESERVE points of headroom to the role's writes. */
export const setBulk = (on) => { bulk = !!on; };
export const isBulk = () => bulk;

function withLock(file, fn) {
  const lock = `${file}.lock`;
  let held = false;
  for (let i = 0; i < 4000 && !held; i++) {
    try { closeSync(openSync(lock, 'wx')); held = true; } catch {
      try { if (Date.now() - statSync(lock).mtimeMs > 10000) rmSync(lock, { force: true }); } catch { /* gone already */ }
      if (!held) realSleep(5);
    }
  }
  try { return fn(); } finally { if (held) rmSync(lock, { force: true }); }
}

const list = (v) => (Array.isArray(v) ? v.filter((e) => Array.isArray(e) && Number.isFinite(e[0])) : []);
function load(file) {
  let s = {};
  try { s = JSON.parse(readFileSync(file, 'utf8')) || {}; } catch { /* none yet, or an older form */ }
  const pushes = {};
  for (const [k, v] of Object.entries(s.pushes && typeof s.pushes === 'object' && !Array.isArray(s.pushes) ? s.pushes : {})) pushes[k] = (Array.isArray(v) ? v : []).filter(Number.isFinite);
  return {
    last: Number(s.last) || 0, notBefore: Number(s.notBefore) || 0, primaryUntil: Number(s.primaryUntil) || 0,
    writes: (Array.isArray(s.writes) ? s.writes : []).filter(Number.isFinite), charges: list(s.charges), points: list(s.points), pushes,
  };
}
function save(file, s, now) {
  s.writes = s.writes.filter((t) => t > now - HOUR);
  s.charges = s.charges.filter(([t]) => t > now - HOUR);
  s.points = s.points.filter(([t]) => t > now - MINUTE);
  for (const k of Object.keys(s.pushes)) { s.pushes[k] = s.pushes[k].filter((t) => t > now - HOUR); if (!s.pushes[k].length) delete s.pushes[k]; }
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(s));
  renameSync(tmp, file);
}

/**
 * The earliest time at which a sliding window of `windowMs` holds room for `need` more, its events ([time, weight], none
 * later than now) counted against `share`: 0 where there is room now.
 */
export function roomAt(events, windowMs, share, need) {
  const ev = events.slice().sort((a, b) => a[0] - b[0]);
  let total = ev.reduce((t, e) => t + e[1], 0);
  if (total + need <= share) return 0;
  if (need > share) return ev.length ? ev[ev.length - 1][0] + windowMs : 0;
  for (const [t, w] of ev) {
    total -= w;
    if (total + need <= share) return t + windowMs;
  }
  return 0;
}

const pushWindow = (share) => (share >= 1 ? { ms: MINUTE, count: Math.floor(share) } : { ms: Math.round(MINUTE / share), count: 1 });

/**
 * What a request must wait for, given the file's state: [time, the share's name] for each limit that applies to it.
 * kind: 'read' (a GET), 'write' (any other gh call), 'push' (a git push to the repository `slug`), 'charge' (ARCH's
 * charge for a job it opens: room in its hour for JOB_CHARGE) or 'room' (the same room, waited for, nothing taken).
 * `leased`: the write has, or is about to ask, the product's write lease, which stands for the role's minute and hour shares;
 * every other limit of the machine still holds it.
 */
function limits(s, { kind, role, slug, now, stopped = false, live = null, leased = false }) {
  const sh = sharesFor(role, stopped);
  const out = [];
  // The backstopped limits (REST points, content writes a minute and an hour) flex to the live fleet where a roster is
  // available; where it is not (live null), the flexed share is null and the static/borrowed share stands. Pushes are never
  // flexed, nor a job's hour. The hour takes the larger of the borrowed-or-static share and the flexed one, so it is never
  // below either; a write, ARCH's charge and next-job's room all read this one hour share. `flexed` marks a share whose
  // number moved, for the waiting line.
  const eff = (m) => {
    const f = flexedShare(role, m, live);
    if (f == null || (m === 'hour' && f <= sh[m])) return { val: sh[m], flexed: false };
    return { val: f, flexed: Math.round(f) !== Math.round(sh[m]) };
  };
  const named = (e, tail) => `${Math.round(e.val * 100) / 100}${e.flexed ? ' (flexed to the live fleet)' : ''} ${tail}`;
  const hour = eff('hour');
  const hourEvents = () => [...s.writes.filter((t) => t > now - HOUR).map((t) => [t, 1]), ...s.charges.filter(([t]) => t > now - HOUR)];
  if (kind === 'read' || kind === 'write') {
    out.push([s.primaryUntil, "GitHub's primary limit (x-ratelimit-remaining 0) until its reset"]);
    const pts = kind === 'write' ? 5 : 1;
    const points = eff('points');
    // while a bulk op runs (state import/reconcile), its reads keep clear of POINTS_WRITE_RESERVE points so a write always
    // fits; a write, or an ordinary read, uses the role's full nominal share. The message always names the full share.
    const effShare = bulk && kind === 'read' ? Math.max(1, points.val - POINTS_WRITE_RESERVE) : points.val;
    out.push([roomAt(s.points.filter(([t]) => t > now - MINUTE), MINUTE, effShare, pts), `the ${role} share of REST points, ${named(points, 'a minute on this machine')}`]);
  }
  if (kind === 'write') {
    const minute = eff('minute');
    out.push([s.notBefore, "GitHub's refusal (a secondary rate limit) on this machine"]);
    out.push([s.last ? s.last + GAP : 0, 'one second between writes']);
    if (!leased) {
      out.push([roomAt(s.writes.filter((t) => t > now - MINUTE).map((t) => [t, 1]), MINUTE, minute.val, 1), `the ${role} share of content writes, ${named(minute, 'a minute on this machine')}`]);
      out.push([roomAt(hourEvents(), HOUR, hour.val, 1), `the ${role} share of content writes, ${named(hour, 'an hour on this machine')}`]);
    }
  }
  if (kind === 'charge' || kind === 'room') {
    out.push([roomAt(hourEvents(), HOUR, hour.val, JOB_CHARGE), `the ${role} share of content writes, ${named(hour, `an hour (each job opened counts ${JOB_CHARGE})`)}`]);
  }
  if (kind === 'push') {
    const w = pushWindow(sh.pushes);
    const times = (s.pushes[slug || '?'] || []).filter((t) => t > now - w.ms).map((t) => [t, 1]);
    out.push([roomAt(times, w.ms, w.count, 1), `the ${role} share of pushes to ${slug || 'the repository'}, ${sh.pushes < 1 ? `one every ${(w.ms / MINUTE).toFixed(2)} minutes` : `${w.count} a minute`}${stopped ? ' (borrowed while development is stopped)' : ''}`]);
  }
  return out;
}

function record(s, { kind, slug, now }) {
  if (kind === 'read') s.points.push([now, 1]);
  if (kind === 'write') { s.points.push([now, 5]); s.writes.push(now); s.last = now; }
  if (kind === 'charge') s.charges.push([now, JOB_CHARGE]);
  if (kind === 'push') (s.pushes[slug || '?'] ||= []).push(now);
}

/**
 * A push under the service's lease: asks, waits for the time a refusal names (saying so past SAY_AFTER, failing past
 * LONGEST, as every wait here does), asks again, and on a grant records the push in the file as every push is, so the
 * static share still sees it should a later push fall back. False, having pushed nothing, where the probe fails or answers
 * garbled at any point: the caller then holds the push to the role's static share, exactly as with no service, and this
 * command asks the probe no more.
 */
function leasedPush({ role, slug, file, first, nowMs, wait, say }) {
  const why = `the product's push lease for ${slug} (GitHub's six pushes a minute to one repository, shared by its sessions)`;
  let said = false;
  for (let i = 0; ; i++) {
    const a = leaseNow(pushLeaseProbe, { slug, role }, nowMs);
    if (!a) { leaseBroken = true; return false; }
    if (a.go) {
      withLock(file, () => { const s = load(file); const now = nowMs(); record(s, { kind: 'push', slug, now }); save(file, s, now); });
      return true;
    }
    const until = nowMs() + a.waitMs;
    if (until - first > LONGEST || i > 10000) throw new Fail(`waiting for ${why} would take ${Math.ceil((until - first) / 60000)} minutes: run the command again after ${utc(until)}`);
    if (!said && a.waitMs > SAY_AFTER) { say(`p4: waiting ${Math.ceil(a.waitMs / 1000)} s for ${why}`); said = true; }
    wait(a.waitMs);
  }
}

/**
 * A content write under the service's write lease. This machine's own limits come first (the second between writes, its
 * points, GitHub's primary limit and a secondary refusal: `hold`, taking nothing), so no lease is held through them; then it
 * asks, waits for the time a refusal names (saying so past SAY_AFTER, failing past LONGEST, as every wait here does) and asks
 * again; on a grant it takes its place in the file as every write does (points, the second, the write itself, so the role's
 * shares still see it should a later write fall back). False, having taken nothing, where the probe fails or answers garbled
 * at any point: the caller then holds the write to the role's shares, exactly as with no service, and this command asks the
 * probe no more.
 */
function leasedWrite({ role, file, first, nowMs, wait, say }) {
  const why = "the product's write lease (GitHub's 500 an hour and 80 a minute, 95%, shared by its sessions)";
  const mine = { kind: 'write', role, file, first, nowMs, wait, say, leased: true };
  let said = false;
  for (let i = 0; ; i++) {
    hold({ ...mine, place: false });
    const a = leaseNow(writeLeaseProbe, { role }, nowMs);
    if (!a) { writeLeaseBroken = true; return false; }
    if (a.go) {
      // another command of this machine may have written since: the lease is kept, and the place waits for the second
      hold({ ...mine, place: true });
      return true;
    }
    const until = nowMs() + a.waitMs;
    if (until - first > LONGEST || i > 10000) throw new Fail(`waiting for ${why} would take ${Math.ceil((until - first) / 60000)} minutes: run the command again after ${utc(until)}`);
    if (!said && a.waitMs > SAY_AFTER) { say(`p4: waiting ${Math.ceil(a.waitMs / 1000)} s for ${why}`); said = true; }
    wait(a.waitMs);
  }
}

/**
 * Waits until the request has room under every limit that applies to it, then takes its place, under the file's lock
 * (so parallel p4 commands never take the same place); the wait itself is outside the lock. Prints one line (`say`) when
 * the wait is longer than ten seconds, naming the share; fails, naming the time after which to run the command again,
 * when it is longer than LONGEST.
 */
export function take({ kind, role = currentRole(), slug = null, file = PACE_FILE, nowMs = Date.now, wait = realSleep, say = (l) => console.error(l) } = {}) {
  const first = nowMs();
  // where the product's state service hands out push leases, a push takes one instead of its static share; on any failure
  // of the service it falls through to the static share below, unchanged
  if (kind === 'push' && slug && pushLeaseProbe && !leaseBroken && leasedPush({ role, slug, file, first, nowMs, wait, say })) return;
  // where it hands out write leases, a write takes one instead of the role's minute and hour shares, and ARCH's charge for a
  // job it opens (and next-job's room for one) takes and waits for nothing: the job's own writes take their own leases. On
  // any failure of the service the write falls through to the role's shares below, unchanged.
  if ((kind === 'charge' || kind === 'room') && writeLeaseInUse()) return;
  if (kind === 'write' && writeLeaseInUse() && leasedWrite({ role, file, first, nowMs, wait, say })) return;
  hold({ kind, role, slug, file, first, nowMs, wait, say, place: kind !== 'room' });
}

/**
 * The wait of `take`, against this machine's file: until the request has room under every limit that applies to it (with
 * `leased`, every limit but the role's minute and hour shares), then, with `place`, its place taken under the lock.
 */
function hold({ kind, role, slug, file, first, nowMs, wait, say, leased = false, place = true }) {
  let said = false;
  let stopped = false;
  let live = null;
  let probed = false;
  for (let i = 0; ; i++) {
    let until = 0;
    let why = '';
    withLock(file, () => {
      const s = load(file);
      const now = nowMs();
      const all = limits(s, { kind, role, slug, now, stopped, live, leased });
      for (const [t, name] of all) if (t > until) { until = t; why = name; }
      // the second between writes, after a write that itself waited, is named by what that write waited for
      const behind = all.find(([t, name]) => name !== 'one second between writes' && t > now && t >= until - GAP);
      if (behind) why = behind[1];
      if (until <= now) {
        if (place) { record(s, { kind, slug, now }); save(file, s, now); }
        until = 0;
      }
    });
    if (!until) return;
    // a request that would wait asks once (only then, to keep the no-wait path free of roster reads) whether development is
    // stopped (to borrow the idle jobs' shares, race-free) and what the live fleet is (to flex the backstopped
    // limits); it is then judged again on those shares. Both probes cache, so the asks happen at most once on this machine.
    if (!probed) {
      probed = true;
      let changed = false;
      if (!stopped && STOPPED_SHARES[role] && stoppedNow()) { stopped = true; changed = true; }
      const l = liveNow();
      if (l && l !== live) { live = l; changed = true; }
      if (changed) continue;
    }
    if (until - first > LONGEST || i > 10000) throw new Fail(`waiting for ${why} would take ${Math.ceil((until - first) / 60000)} minutes: run the command again after ${utc(until)}`);
    if (!said && until - nowMs() > SAY_AFTER) { say(`p4: waiting ${Math.ceil((until - nowMs()) / 1000)} s for ${why}`); said = true; }
    wait(until - nowMs());
  }
}

/** Notes, for every p4 command of this machine, what an answer said: `primaryUntil` or `notBefore` (ms), or extra `points`. */
export function note({ file = PACE_FILE, nowMs = Date.now, primaryUntil, notBefore, points } = {}) {
  withLock(file, () => {
    const s = load(file);
    const now = nowMs();
    if (primaryUntil) s.primaryUntil = Math.max(s.primaryUntil, primaryUntil);
    if (notBefore) s.notBefore = Math.max(s.notBefore, notBefore);
    if (points > 0) s.points.push([now, points]);
    save(file, s, now);
  });
}

/** What the file holds (for tests and for reading). */
export const paceState = (file = PACE_FILE) => load(file);
