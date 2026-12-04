### Subject: The pacer flexes to actual load, and pushes take a lease from the state service

**The rule as it now stands.** The static shares of "GitHub's limits" (`design-decisions-2.md`) divide each limit across the
**peak** fleet (eight jobs, four walking sessions, four lanes and the standing roles), so a lone session is held to its slice
even when nothing else runs. Where a product's state service is configured, two things now flex to the load actually present;
the totals stay at the 95% margin of the owner's "Decision: A" (27 November 2026), and nothing is added (rule 2).
1. **The backstopped per-minute limits (option A).** REST points and content writes a minute are scaled to the live fleet the
   service's `/statuses` view shows: a role's share is its static share × the peak total ÷ the live fleet's sum, never below the
   static share (a role the roster omits is taken as present; a session counts itself). An undercounting roster can only
   over-allocate a limit GitHub answers with headers, and `primaryUntil`/`notBefore` then halt the machine, so it cannot persist.
   The hour is never flexed (a job's hour is charged to ARCH's). (`flexedShare`/`setLiveProbe`, `tool/lib/pace.mjs`.)
2. **Pushes (option B).** A `git push` answers with no rate-limit header, so no machine can see GitHub's six a minute to one
   repository coming, and pushes cannot flex against a lagging roster. Instead each push takes a lease from the product's one
   Durable Object, which runs each request alone and grants six in any 63.2 seconds per repository (5.7 a minute, the margin),
   race-free across every machine of the product; a refusal names when the oldest grant ages out, and the push waits that long.
   Grants are kept in their own table, apart from the event log, and survive a restart. (`POST /p/<product>/push-lease`,
   `service/src/worker.js`; `servicePushLease`, `tool/lib/stateservice.mjs`; `setPushLeaseProbe`, `tool/lib/pace.mjs`.)

With no state service (the process's repository, a product on the GitHub backend), or on any failure of the roster or the lease,
every share is the static one, exactly as before. A coordinator alone pushes at once instead of once in 6.15 minutes. Folded:
build text 1 §3. Grounds: `process/research/pacer-redesign-04dec.md`.

**Why.** On 4 December 2026 the coordinator's one-line records waited about six minutes for their push share while nothing else
ran, and civicsmith's jobs did not start cleanly. The owner asked PROCESS #57 to fix the design that divides each limit by the
peak concurrency, recalling that process3's pacer did not divide it by the session count (a worker confirmed process3 had no
pacer at all). PROCESS #57 put the options (rule 1): **A** flex the backstopped per-minute limits to the live fleet (safe, but it
leaves the push wait); **B** a central push lease in the state service (the only race-free way to flex pushes; a service change
and deploy); **C** no change. He chose the changes that fix the limit enforcement, which PROCESS #57 read to him as A and B
together, since A alone does not touch the push wait; he did not object. The lease's window was set to keep his 95% margin.

**The owner's words.** 4 December 2026, in PROCESS #57's session: "Decision: In light of the fact that the jobs weren't
starting correctly, make the changes that fix the github limit enforcement".
