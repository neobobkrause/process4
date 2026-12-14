# Special-purpose rounds without notices, then one full round (14 Dec 2026)

PROCESS #92's record. **A proposal only; nothing is approved or built.** It also folds into
`design-iteration-2.md` beside this file what the owner said of that design the same evening.

## The owner's words (14 December 2026, typed in PROCESS #92's session, unmarked, exactly)

"The conversion purpose has been completed, as has the fixes purpose. The next special purpose is the refactoring
round. I want to suggest that all of these rounds be considered as being run without notices, and then when the first
general purpose round is run after the refactoring every module be marked to run. This full round would run all tests,
address all unmet requirements, but notify only those modules earlier in the order so that the next round would run
only told jobs. This would (finally!) bring us back to a point where normal rounds are running and real civicsmith
development is happening again after almost 4 months of process development."

On the design's fresh fill: "if the uses and interface rows in the old store are confirmed as being consistent with
the code, and the old store will still exist as the new store is being populated, wouldn't it be more efficient to
copy uses/interfaces data from the store than it would be to re-parse it from source files?" On the count of merges,
the newest job's number and "a pass stands": "I don't have a problem with the 3 unnamed things you're suggesting."

Folded into the design the same evening: the fill copies uses rows from the old store (interface rows are still read
from code: the old store does not hold them one row per part); the code is named as the source of truth for uses and
interface rows; a check session reads one short starting text and fixes nothing. From civicsmith's ARCH #94 (18:05Z):
seven job pull requests open with no session; 648 notice entries against 41 modules with no open job, none untried,
none owed; no module has hand-written copies.

## What the code on main (6e04fba, the version civicsmith runs) does today

A worker (Opus 5.5, medium) read it, read-only.

- Purposes have three kinds (charter.mjs:26; reducer.mjs:567): first-n, conversions-only, ordinary. Focus and
  condition are shown and gate nothing. There is no fixes or refactoring kind; extra properties on a purpose are stored
  and ignored (reducer.mjs:856, 786-788).
- "A conversion's merge tells no one" is keyed on the job's kind (notify.mjs:456-471, 737-742; transition.mjs:111,
  151), not on the purpose.
- If ARCH merely skipped `p4 notify`, nothing would refuse, but each merge would stay owed a notify for ever
  (views.mjs:530-533), ended job rows would never be deleted (reducer.mjs:1234), interface records would go stale
  (notify.mjs:657-662), and ARCH would break its starting text (arch.md:19).
- Nothing gives every module work. A module with no changed file runs no test: its pull request's scope is "nothing"
  (scope.mjs:52-56).
- Who is told ignores the round's order: a module not yet started still gets a notice and a tool test
  (notify.mjs:800-812), though the store's machine already treats that notice as nothing.

## The smallest change on today's version

1. A purpose may carry "no notices". `notify` then records the merge as dealt with and refreshes the interface
   records, and tells no one. About 25 lines (reducer.mjs `charterFromPurpose`; notify.mjs `notifyRun`).
2. A purpose may be "full": on entering it every converted module has work ("run the whole tests; address unmet
   requirements"); its job's scope is the whole module though no file changed; a merge in it tells only modules
   already merged this round and jobs already open, not modules yet to start. About 75 lines over reducer.mjs,
   round.mjs `workOf`, commands.mjs `open`, scope.mjs, notify.mjs.
3. Texts: design part 2 sections 3 and 7, build texts 1b, 5 and 5c, arch.md and job.md; a decision record.

## What it leaves unguarded

- A change of interface in a no-notice round reaches no user until the full round. Nothing today makes a full round
  follow; the design must make the first ordinary purpose after a no-notice one full by itself.
- Inside a no-notice round an open job that passed before its provider merged can merge on that pass, so the shared
  code can be broken until the full round.
- A full round costs one job for every module, 203 on civicsmith.

## What it removes

At civicsmith's move to the new store no notice is carried: the 648 waiting entries are covered by the full round.
Check sessions are first needed in the round after the full round.
