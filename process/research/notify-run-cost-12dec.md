# A notify run's cost (12 Dec 2026)

One run on civicsmith, measured by PROCESS: `p4 notify 2367`, provider `extraction`, 2,528 s in all.

## Measured (the run's times line and output)

- The reader: 338 s.
- The reasons sent to the store: 539 s, and 222 s more said as "the job blocks" (the second send was not marked). Together
  2,812 `notice.reasons` POSTs, 684 MB.
- The answers: 1,213 s, the 20-minute budget (`P4_ANSWER_BUDGET_MS`) used whole. 51 of 92 told modules answered; the
  sweep of the waiting notices answered 0 of 1,455.
- About 410 MB printed to the run's output.

## The cause

A reason that names no one item (`found: 'any change'`: a place outside the coding standard, an order fault, a module
with no uses set) carried the provider's whole changed-item list twice: in `items`, and in `why`, which began with every
item's name (tool/lib/notice/notice.mjs, `itemsOf` and `anyChange`). For `extraction` that was about 10.8 kB and 10 kB in
each reason. A told module holds one such reason for each of its places, so its reasons grew with (its places) x (the
provider's changed items): one told module (`plane`) had 325 MB of reasons. Each was sent to the store whole, and
`noticeTextLines` printed one line a reason with its `why`; a line is cut only above 20,000 characters, and the number of
lines had no bound.

## Changed (tool only; branch work/notice-reason-size-12dec)

- `why` begins with the count, "<n> item(s) of <module> changed". The list is carried once for each changed module in a told
  module's reasons, in `items` of its first such reason; the ones after carry none (tool/lib/notice/anychange.mjs).
- Readers. The related tests are picked from `item`, `places`, `whole`, `noUsesFile`, `mock`, `outside` and `orderFault`
  (related.mjs), never from `items` or `why`: the pick is the same, proved on a fixture against the earlier form. The
  store's views take a told module's items from `item` and `items` of all its reasons together (jobevents.mjs
  `noticeBody`): the same body, so the same event key. No other reader reads either field; `related --reasons` and
  `open` print a reason as it is held.
- The printout: under a told module no reason prints an item list (the changed items are printed once, above), and of its
  reasons that name no one item the first 20 are printed, the rest counted. A reason that names an item is always printed.
- The times line: the second send is counted with "the reasons sent to the store", and each event posted is a request.
  A related run whose check did not exit 0 says "its check exited N" and the check's last line (240 characters at most),
  not always "its check found a disagreement".
- A merge told before and told again: the store holds its sets in the earlier form, under another digest. `sendReasons`
  works out the earlier form's digest of this run's reasons; where it is the store's, the set is the same: nothing is
  sent, the pointers stand, no job's notice count rises. Sets held in the earlier form read as before.

## Measured after (a made-up product: 300 changed items, one told module with 50 places outside the standard)

| | before | after |
|---|---|---|
| the told module's reasons, as JSON | 284,433 characters | 13,783 |
| printed under the told module | 135,540 characters, 50 lines | 2,878, 21 lines |

With 10 changed items the 49 reasons after the first take the same space as with 300, give or take the count's digits.
Not measured on civicsmith: by the same arithmetic `plane`'s 325 MB would be near 4 MB (about 250 characters a reason).

## Not changed, and to decide

- build/05b-pull-request-comments.md, section 5, says a reason of `any change` holds "`items`, the provider's changed
  items, where any". After this change only the first such reason for each changed module in a told module's reasons
  holds them. Corrected on the owner's marked decision of 12 Dec (about 17:55 UTC): the first for a provider holds
  `items`, and `why` holds their count and words.
- The answering budget and the queue: 1,213 s answered 51 of 92 and the sweep 0 of 1,455: the 20 minutes do not cover
  one merge's told modules, so the waiting notices are never reached. Decided and built, below.

## Decided and built (12 Dec 2026)

The owner's decision, 12 Dec 17:03Z, a comment on his Process4 standing page on option B: "Decision: as recommnded"
(`process/decisions/notice-reaches.md`, point 9). Built in `tool/lib/notify.mjs`, `noticeanswer.mjs`, `round.mjs`,
`jobevents.mjs`, `commands.mjs` (`open`) and `p4.mjs`; store form that counts notices only; no service change, no deploy.

- **Step one, `notify <pr>`.** For a told module with no open job it runs no test. It sends the reasons set and writes the
  waiting-work entry with `untried: true`, and sends no `notice.arrived` for it (`notify.done` still closes the merge's
  owed run). An open job is told as before; a ready job is still tried in this run (point 8), with the budget. Its last line
  says how many modules wait and to run `p4 notify --sweep`. Off a tranche branch nothing changes.
- **How a notice is held untried.** By that mark alone. `workOf` leaves an untried notice out of `any`, so next-job hands
  out no job for it and names no told start for it; `finished`, `moduleStates` and `roundDone` count it, so `finished` and
  `round-done` say not done, with the count and the command, whatever the module's other work (frozen, superseded, not the
  charter's). `open` still copies it into a job that starts for other work, and then tells the store it arrived (before the
  opening, so the job's row holds no notice time). The store's machine does not move until a failure: its build plan and
  dashboard show such a module settled meanwhile.
- **Step two, `notify --sweep`.** Modules with waiting store-form notices, no open job and no `failed` mark: those with an
  untried one first, oldest merge first; then the entries from before this form (their modules have work already), each
  tried once the same way. One run of the related tests for all of a module's waiting notices, on the tranche tip, within
  `P4_ANSWER_BUDGET_MS` for the pass. A pass: `notice.answered` for each, entries taken out. A failure, or tests that
  cannot run (a throw, a set the store does not give, a run the pass's first that its whole time did not end):
  `notice.arrived` for each that was untried (and for one not marked so whose module the store does not hold as having
  work, so a mark lost to a hand rewrite strands no module), then the entries marked `failed: <tip>` and no longer untried, so the module
  has work and next-job hands out its told job. A run the time stopped (not the first) and the modules after it stay as they
  are. A tip that cannot be set out (origin not answering, the worktree) stops the pass and marks nothing.
- **The retry rule.** A failed entry is never tried again: its told job answers it. While one stands for a module, the
  module's later notices are marked failed with no test run. A run of `notify <pr>` again keeps an entry of the same set as
  it is; where the reasons differ (another digest) the notice is new, and untried. A plain close puts a job's notices back
  unmarked, and the pass tries those once.
- **The waiting-work record** is rewritten by a pass once, at its end, and before that at most once in five minutes
  (civicsmith, notify 2370: a sweep rewriting it for each module had ARCH's `state write waiting-work` refused every few
  seconds). The rewrite names its entries one by one and is made to the record as it stands; a write refused because the
  record moved is made again on the record read afresh (five tries), so a notify run's or ARCH's entry placed meanwhile
  stays. The store is told at once; a pass killed before its rewrite is repeated cheaply (an answered notice is taken out
  with nothing run; a failed module's tests run once more).
- **The lock.** A file beside the pacer's, one for each product, holding the pass's process and start. A second pass is
  refused, naming it. Stale, and taken over with a line: its process no longer runs, it is older than twice the budget and
  ten minutes, or it cannot be read. A stale lock is removed only by the holder of a takeover file beside it, and only
  where it is still the lock judged stale; the lock is made with the exclusive create, so of several takers one holds it
  (read, remove, create gave two holders in 5 of 30 rounds of four takers; so did moving the stale file aside, once in the
  first round of five).
- **A pass beside a notify run.** The answerer no longer reads or writes FETCH_HEAD (ls-remote, then a fetch only where
  the commit is lacking); each worktree is in a folder of its own, and `git worktree add` is made again where another
  command's removal fails it (seen once in 120, three at once); the node_modules links are each worktree's own; the pass
  writes nothing on GitHub, so the pacer's file is not touched by it.

Every `notify <pr>` run ends on the line naming the pass while the waiting work holds an untried notice of a module with no
open job, whether or not that run left one. `open` takes out the notices it carries by what they are (module, provider,
merged pull request, digest), so one the pass marked failed between its read and its write leaves no copy.

The first pass on civicsmith (7a60282, 12 Dec 18:41Z): 44 modules tried in the 20 minutes, 26 answered, 18 failed, 95 still
to try. 9 of the 18 failed with no test run: old notices whose reasons the store no longer holds, each made a told job.
Corrected: a waiting notice whose reasons the store does not give is tried as a job would try it, by the module's whole
tests (its check and every test file), one run for all the module's waiting notices; a pass answers them all.

Known limits:

- The store still holds a module settled while its notice waits untried. Design part 2 section 4 said "no unanswered
  notice"; on the owner's marked decision of 12 Dec (about 17:55 UTC) it now says "no tried notice unanswered", and that a
  round's jobs are not done while a notice waits untried. That last is held by the tool's `round-done` and `finished`, not
  by the store's count, plan or dashboard.
- `round open`, `plan advance` and `release prepare` consult neither. An entry that outlives `round open` keeps the next
  round's `round-done` not done.
- A module removed from the module list leaves its untried entry unseen by `round-done`.
- A hand removal of an untried entry is never tried (the store is told it was cleared, as for any waiting notice).
- A pass killed between `notice.arrived` and its rewrite leaves the entries untried; the next pass runs the tests again,
  and a failure collapses on the same event key. Should they pass that time, the store holds the module as having work
  that the tool no longer names.

Verified on a made product with the service's own reducer (`tool/test/notice-answer.test.mjs`). Unproven: a real product;
how long a pass takes at civicsmith's size (the hour is arithmetic); two test runs at once on one machine (shared caches
under node_modules, processor time: a slower run may fail a module that would pass alone, which costs a told job, never a
lost notice); a takeover file whose holder dies in the few lines it is held (removed after 30 seconds).
