# ARCH's hourly share against a quiet fleet (10 December 2026)

**What happened.** In the first hour of civicsmith's conversion round 3, ARCH's `next-job` waited 414 s and 709 s for room
in "the arch share of content writes, 350 an hour", while no walking session and no lane existed.

**What counts.** Every `gh` call that is not a GET is a content write (`isWrite`, `tool/lib/util.mjs`), counted on each
machine by `tool/lib/pace.mjs`. The hourly shares (`SHARES`): ARCH 350, the coordinator 19, ROOT 4, the watcher 2, a walking
session 9 (four), PROCESS 28, a lane 9 (four): 475, 95% of GitHub's 500. A job's own
hour is 10, inside ARCH's 350: ARCH is charged 10 for each job it opens (`JOB_CHARGE`), though opening itself makes about 2
real writes; the 10 stands for what the job then writes on its own machine.

**ARCH's own count of that hour.** 10 job openings (100 charged), 1 other pull request, 4 merges, 4 corrections, the bundler
notice's 11 comments, and another notice run still writing; creations refused between 17:00 and 17:27Z were counted too. The
fixed 350 was spent while 72 of the 475 (four walking sessions, four lanes) belonged to sessions that did not exist.

**GitHub's documentation.** It gives 80 content-generating requests a minute and 500 an hour, but defines neither
"content-generating" nor the scope of the secondary limits, so the tool keeps
counting every non-GET call. One refusal is on record: 26 November, three `notify` runs at once
(`github-limits-26nov.md`).

**Options put to the owner.** (1) The hour follows the live fleet, as the per-minute limits do since 4 December: a role's
share is its static share × 475 ÷ the present non-job roles' sum, floored, never below the static share; a job's 10 and the
charge of 10 stay; a wrong roster is caught by the refusal backstop (`notBefore`). Recommended. (2) One shared hourly count in
the state store: exact, but a store call for every write. (3) No change.

**Chosen.** "Decision: the hourly write limit follows the sessions actually running, as the per-minute limits do"
(10 December 2026, PROCESS #84's session). With no walking
session and no lane ARCH's hour is 412: live lanes are counted from the `lanes` record (`liveFleet`, `tool/p4.mjs`), at
their peak where it cannot be read (378); PROCESS is taken as present. Found, left unchanged: while stopped,
`STOPPED_SHARES`' hour totals 486 for the standing roles (ARCH 418), 550 with walkers and PROCESS, above 475.
