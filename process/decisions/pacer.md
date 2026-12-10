### Subject: The pacer flexes to actual load, and pushes take a lease from the state service

**The rule as it now stands.** The static shares of "GitHub's limits" (`design-decisions-2.md`) divide each limit across the
**peak** fleet (eight jobs, four walking sessions, four lanes and the standing roles), so a lone session is held to its slice. Where a product's state service is configured, two things flex to the load actually present;
the totals stay at the 95% margin of the owner's "Decision: A" (27 November 2026), and nothing is added (rule 2).
1. **The backstopped limits (option A; the hour since 10 December).** Points and content writes, a minute and an hour,
   are scaled to the live fleet the service's `/statuses` view shows: a role's share is its static share × the peak total ÷
   the live fleet's sum, never below the static share (a role the roster omits is taken as present; a session counts itself).
   The hour's total is the non-job roles' 475, floored: with no walking session or lane ARCH's 350 becomes 412. A
   job's own hour (10) and ARCH's charge of 10 an opening are not flexed. An undercounting roster can only over-allocate a
   limit GitHub answers, and `primaryUntil`/`notBefore` then halt the machine. (`flexedShare`, `tool/lib/pace.mjs`.)
2. **Pushes (option B).** A `git push` answers with no rate-limit header, so pushes cannot flex against a lagging roster.
   Each push takes a lease from the product's one Durable Object, which grants six in any 63.2 seconds per repository (5.7 a
   minute), race-free across the product's machines; a refusal names when the oldest grant ages out, and the
   push waits that long. Grants survive a restart. (`POST /p/<product>/push-lease`, `service/src/worker.js`;
   `servicePushLease`, `tool/lib/stateservice.mjs`; `setPushLeaseProbe`, `tool/lib/pace.mjs`.)

With no state service (the process's repository, a product on the GitHub backend), or on any failure of the roster or the lease,
every share is the static one. While development is stopped the hour is the larger of the borrowed and the flexed share.
Folded: build text 1 §3. Grounds: `process/research/pacer-redesign-04dec.md`. Research: `process/research/arch-hour-share-10dec.md`.

**Why.** On 4 December 2026 the coordinator's one-line records waited about six minutes for their push share while nothing else
ran, and civicsmith's jobs did not start cleanly. The owner asked PROCESS #57 to fix the design that divides each limit by the
peak concurrency. Options: **A** flex the backstopped per-minute limits to the live fleet; **B** a central push lease
in the state service; **C** no change. He chose the changes that fix the limit enforcement, read to him as A and B together;
he did not object. On 10 December civicsmith's ARCH waited 414 s and 709 s to hand out jobs in round 3's first hour on its
fixed 350 an hour while no walking session or lane existed; options put to him: the hour follows the live fleet
(recommended), one shared hourly count in the store, no change.

**The owner's words.** 4 December 2026, in PROCESS #57's session: "Decision: In light of the fact that the jobs weren't
starting correctly, make the changes that fix the github limit enforcement".
10 December 2026, in PROCESS #84's session: "Decision: the hourly write limit follows the sessions actually running, as the per-minute limits do".
