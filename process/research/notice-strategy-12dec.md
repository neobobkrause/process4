# Does the notice step earn its cost? (12 Dec 2026)

The owner's words, to civicsmith's coordinator #65 at about 23:15 UTC, unmarked: "The simple true seems to be that the
amount of time being spent on notifications, when taken in aggregate, are taking almost as much time as the entire round
took. This being into question whether the notification strategy that we've spent so much time building and debugging can
even justify it's existance."

## What the notice step is for

A merge can break a module that uses what changed. The notice step does not find a break itself: it chooses which modules
to test (who is told), and their tests (and `check`) find it. Its value is the tests it saves by choosing few modules, the
reason it hands the job, and telling an open job its pass is stale.

## Measured on civicsmith, 12 Dec

- Round 6 ended 18:20Z; notice work has run since with no job working, about 5 hours by 23:15Z, 75 notify runs left (ARCH:
  5 to 10 hours more). A notify run: 257 to 527 s on 0188057 (2 to 9 minutes), the type check a third to a half of it.
- Per merge 48 to 85 of 203 modules are told; with decision B of today (a converted module counts as cleared) an estimated
  10 to 35 (`why-told-12dec.md`).
- 75% of decided tellings found nothing; at most 9 of 695 tellings (4 modules) could be a break the change caused; 20 of
  the 24 failing modules were failing before the day's notices.
- The rolling pass tests each waiting module ONCE per pass whatever the number of notices: 44 to 58 modules handled per
  20 minutes (15 to 19 of them standing failures with no test run), so about 30 real runs per 20 minutes, about 40 s a
  module; all 203 modules once is roughly 2 to 2.5 hours on one machine (inferred from those passes, not run).

## The arithmetic

Over a round of about 100 merges the union of told modules is nearly every later module, so the selection saves almost no
test: the pass tests about the same modules whether or not who-is-told was worked out per merge. What the per-merge run
then adds is its own cost, 100 runs of 4 to 9 minutes (7 to 15 hours), to produce reasons of which three in four lead to
nothing. Testing every module once on the tranche tip at the round's end costs about 2 to 2.5 hours and tests more (whole
tests, not the related ones).

## What a simpler strategy would lose

- The reason: which change, which item, which places. A module failing at the round's end has only "its tests or check
  fail on the tip"; its job finds the cause. (Today 20 of 24 failing modules were standing failures no notice explained.)
- Early warning inside the round for a module with no open job. Nothing acts on it before its told job is handed out.
- An open job's stale pass: today a notice tells the job. Without notices a job could merge on a pass made before a
  provider's change merged. A cheap replacement exists: at `merge`, where a module the job uses directly merged after the
  job's pass, the tool re-runs the job's tests on its head merged with the tip (the ready-job answer of pull request 821
  already does this run). Not built; its cost is one test run for such a job.
- Breaks no test or check covers are caught by neither strategy.

## Options for the owner

- A. Keep the notice step, with today's decision B and the type-error fix: fewer told, the run still 2 to 9 minutes a merge.
- B. Keep precise notices for OPEN JOBS only (few), and replace everything else by one pass at each round's end that runs
  every module's check and whole tests once on the tip; failures become the next round's told jobs. The uses data, the
  type check and the reasons stay only as far as open jobs need them.
- C. Remove notices altogether: the round-end pass, plus the re-test at merge for a job whose direct provider merged after
  its pass. The uses sets, the who-is-told engine, the reasons store and the rolling pass are retired.

Unknown: the real time of a whole pass at civicsmith's size; how often a job's direct provider merges after its pass (the
re-test rate under C); what else reads the uses data (the merge hold reads direct providers from it; the coding standard's
check reads `providers` and `orderFaults`).
