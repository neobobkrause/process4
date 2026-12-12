# Ready jobs pulled back by notices (12 Dec 2026)

The owner's words, through civicsmith's coordinator #58, 05:21Z 12 Dec, unmarked: "Makre certain that the probelm causing
finished jobs to not be reality merged is saved and taken up again under the new account." Taken up by PROCESS #88.

## Measured (civicsmith's store, 11 Dec 23:46Z to the stop, 12 Dec 05:14Z; events 61140-77031, read only)

- 76 jobs marked ready, 67 merged, 10 ready and unmerged at the stop. Ready to merged, 66 jobs: median 13.1 min.
- Hit by a notice after it was ready (34 jobs): median 28.2 min to merge. Not hit (32 jobs): median 6.2 min.
- 76 notices reached a job that was already ready, across 38 jobs. 69 ended "notice needs no change" (median 3.0 min to
  answer); 5 were followed by a new head and a fresh run; 2 were unanswered when the job merged.
- Of 88 passes recorded after ready, 74 were "needs no change".
- 25 notify runs, each for a merge made 100 to 303 minutes earlier, the lag growing; 64 merges' notices still owed.
- Not the whole delay: three ready jobs no notice had touched (review, conformance, consequences) waited 10 to 24 minutes
  unmerged. The store records no merge attempt or refusal, so why is not recorded (merge order behind ratification, or
  ARCH's turn taken by notify, are the candidates; not measured).

## The code (main 1de7c37)

- notify tells every open job of a told module alike: `toOpenJobsInStore` (tool/lib/notify.mjs:286-327) sends
  `notice.carried` with the job's count plus one, and `notice.arrived` sets `notice_at` (service/src/reducer.mjs:939-943).
  A ready job with a standing pass is not told apart from one still working.
- One predicate refuses: `noticeAfterTests` (tool/lib/testrecord.mjs:50), used by merge (commands.mjs:956, 1000-1002,
  1017-1020), ready and results; the store holds the merge until a pass later than `notice_at`.
- `push --notice-nothing` already answers every notice up to the count at that moment. The repeats are each later notify
  adding one after the answer. So "answer all waiting notices at once" is built and does not help.
- A module with no open job is answered by notify itself: its related tests on the tranche tip, a pass recorded as
  `notice.answered`, no count moved (tool/lib/noticeanswer.mjs).

## The change that fits

For a told module whose open job is ready with a standing pass, notify runs the notice's related tests itself, on the job's
head merged into the tranche tip (as `scopeForPR` builds it, testrun.mjs:72-91). A pass is recorded as `notice.answered`
and the job is not carried: its count and `notice_at` do not move, so merge and the store hold never trip. A failure, or
tests that cannot run, falls through to today's path unchanged. Tool only: notify.mjs and noticeanswer.mjs; no store change.
To settle in the build: the commit recorded must be a pushed one (the tip or the job's head); a told job (related-tests
scope) either keeps today's path or carries the pointer without raising the count.

Texts that would change, on the owner's marked word: design part 2 section 7 ("A module with an open job gets the notice
at once, in the store's record of the job, and ARCH tells the job."), build text 1b command 12's "A told user with an open
job".

Not taken: running the tests at merge (re-runs for each arrival, and the design note of 12 Dec says not to re-run answered
tests at merge); letting a ready job merge first and testing the module afterwards on the tip (the job's code would merge
unchecked against the provider's change).

Not verified: nothing was run; whether `relatedList` behaves on a local merged commit in store mode.

## Built (12 Dec 2026)

The owner's decision, 12 Dec 14:20Z, a comment on his Process4 standing page on option B: "Decision: as recommended"
(`process/decisions/notice-reaches.md`, point 8). Built in `tool/lib/noticeanswer.mjs` (`readyJob`, `answerReady`, the
answerer's `answerOn`) and `tool/lib/notify.mjs`; store form only (`caps.notice_answered` 2); no service change.

- Ready: the store's build state for the module is `ready-to-merge` (the build states notify has read already, so a job still
  at work costs no read), then GitHub agrees: the pull request is open and not a draft, and its test record stands for its
  head and every notice the block and the store count (`recordStands`, as `ready` and `merge` judge it). Two GitHub reads and
  one store read for each ready job told, and one more GitHub read after a pass.
- Told jobs keep today's path: the block's kind is read with the record, and a `told` job is carried as before.
- The tests: `relatedList` on the merged commit (merge-tree and commit-tree, as `scopeForPR`), base the tranche tip, the
  uses read as the job's branch holds them at its head: the notice's places, and the tests that reach the job's own changed
  lines, as a told job's `p4 test` picks them. They run in a worktree of the merged commit, removed after, within the run's
  one answering budget.
- The commit recorded: the job's head, which GitHub holds (the merged commit is local). The store's `notice.answered` takes
  it as it is; the body does not say that a job's head answered rather than the tip.
- Not carried on a pass: no set, no `notice.carried`, no `notice.arrived`, so the count and the store's `notice_at` stay and
  the module stays `ready-to-merge`. A run again finds the notice answered and skips it.
- A new head after such an answer: a record for another head does not stand, so the job runs `p4 test`, which brings the
  tip in and, for an ordinary or conversion job that changed running code, runs its whole module (scope.mjs `decideScope`); a
  head differing only in the uses file changes no test's outcome. A head that moved, or a job that ended or went back to draft,
  while the tests ran is seen before the answer is sent, and the job is told.

Verified by tests on a made product with the service's own reducer (`tool/test/notice-answer.test.mjs`, four tests): a pass,
a failure, a conflict, a draft, a record for another head, a told job, a head moved meanwhile, the budget spent, a run again.
Not verified: a real product, store mode's uses for the merged commit, and how long the related tests of a large module take.
