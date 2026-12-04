# The pacer redesign: flex to actual load (4 Dec 2026)

The owner (4 Dec, PROCESS #57 session): "spawn a worker to fix the current design [the pacer that divides the quota by
peak concurrency]", with the hint that process3's pacer "did not divide the quota by [the session count]". Grounds: two
workers — one studied process3's pacer, one designed+drafted the fix. Worker design doc (ephemeral): the #57 scratchpad
`pacer-design.md`; draft on branch `work/pacer-flex-load` (commit 3a83bd2, pace.test.mjs 24/24, no new suite failures vs a
clean baseline). The owner's original complaint is the coordinator's **~6-minute PUSH wait** (static push share 0.1625/min =
one push every 60000/0.1625 ms; pace.mjs SHARES.coordinator.pushes).

## process3 had NO pacer (study)
No quota division, no shared budget, no header reading, no Retry-After handling. It got by on (i) low, serial,
fresh-process-per-command, human-cadence volume; (ii) reactive "push failed → surface error → operator reruns" (idempotent);
(iii) GitHub Actions `concurrency` groups (gate CI runs, not client requests). Confirms the owner's recollection: it never
divided the quota because it never modeled one. Lesson: a small fleet rarely needs a divisor; process4's 1-push/6-min floor is
self-inflicted by static peak-slicing.

## The decisive asymmetry (why the fix splits)
- **REST points and content writes are BACKSTOPPED.** Every `gh` call returns `x-ratelimit`/`Retry-After`; `util.mjs` reads
  them and `pace.mjs note()` records `primaryUntil`/`notBefore`, which halt the whole machine until reset. A transient
  over-allocation self-corrects. So these may be flexed against a lagging/undercounting roster safely.
- **PUSH (6/min/repo) is NOT backstopped.** A `git push` returns no header; pace.mjs reads nothing back. A transient
  overshoot cannot self-correct, so pushes cannot be flexed against a lagging roster at all. pace.mjs is per-machine with only
  a lagging cross-machine roster, so the only race-free way to flex pushes to sub-peak demand is a central lease.

## The options (to the owner; his marked word decides — this changes K1–K5)
- **A — flex the backstopped per-minute limits (BUILT, safe).** `flexedShare(role, m, live)` flexes only `minute`
  (content writes/min) and `points` (REST/min) to the live fleet read from the state service `/statuses`; `static × BUDGET / W`
  over present roles (clamped to peak; own count ≥1; unknown role taken at peak). At peak W=BUDGET so flexed==static (Σ =
  854 points, 76 writes/min ≈ 95%); undercount over-allocates a backstopped budget and is caught by the backstop; no
  roster ⇒ null ⇒ today's static division (PROCESS repo and GitHub-backend products unchanged). pace.mjs `flexedShare`/
  `setLiveProbe`/`liveNow`, p4.mjs `liveFleet`/`setLiveProbe` wiring. **Does NOT touch the push wait.**
- **B — a central push-lease in the state service Durable Object (the real fix for the 6-min PUSH wait; BUILT, not yet
  deployed).** The DO's append step is a single serialized block, so it can grant push leases up to 6/min/repo race-free,
  flexing pushes to actual demand. Removes the coordinator's 6-min wait when the fleet is quiet. Cost: a new service
  event/endpoint + service tests + a p4-state deploy; helps only products with a state service. Can be A+B, or B after A.
- **C — no change.** Keep static division.

## Judgement
At PEAK (a full 8-job round) all options converge to today's safe limits; the win from A and B is RESPONSIVENESS when the fleet
is sparse — exactly the lone-coordinator-bookkeeping case the owner saw. A is a safe, cheap, independent win for REST/content
but leaves the push wait. Only B fixes the push wait, and it is a real service change + deploy. Rejected: Option C-variant
"borrow idle job shares by slot-number" — slot-number is not a race-free gate (`next-job` can start a notice job with no free
slot), so those shares are not provably idle; only the stop record gates jobs race-free (why the existing stopped-borrow is
all-or-nothing). Nothing here adds a process gate/review/stop (rule 2); it only loosens pacing, and the aggregate stays ≤ the
GitHub limits. Awaiting the owner's marked decision (A only / A+B / no change).

## What B became (built after the owner's marked word, 4 Dec: "make the changes that fix the github limit enforcement", read as A+B)
- **Service:** `POST /p/<product>/push-lease` `{slug, role?, session?}` (writer or import key; a reader is refused as for every
  write). The object counts its grants for that repository in the last 60 s; under the cap (`PUSH_CAP` 6) it records a grant
  at its own now and answers `{go: true, at, granted, cap, windowMs}`, else `{go: false, retryAt, waitMs, cap, windowMs}`
  (retryAt: when enough of the oldest grants age out). Count and grant are one synchronous step, so concurrent asks cannot
  over-grant. Grants sit in their own SQLite table `push_leases` (not the event log: a lease is pacing, not a fact of
  development), pruned past the window, so a restart of the object keeps the window. Only an import key may give `now`.
- **Tool:** `stateservice.mjs servicePushLease` (2 s timeout, never spooled); `pace.mjs setPushLeaseProbe`, set by `p4.mjs
  context()` on the service backend only. A push asks for a lease, waits the service's `waitMs` (saying so past 10 s, failing
  past LONGEST), and goes on a grant; each leased push is still recorded in the machine's file. On ANY probe failure
  (unreachable, refusal, garbled) the push falls back to the role's static share, exactly as before, and the command asks no
  more. The PROCESS repository and GitHub-backend products are unchanged.
- **Deploy:** a plain `p4-state` deploy; the table is made by `CREATE TABLE IF NOT EXISTS` on the object's start, so no new
  wrangler migration and no reducer-version bump. Until deployed, the route answers 404 and every push falls back to static.
