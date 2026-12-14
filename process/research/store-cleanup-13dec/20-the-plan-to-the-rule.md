# The store plan, written to the owner's rule (PROCESS #90, 14 Dec 2026)

**Status: the plan; settled by the owner on 14 Dec as its last sections say. Nothing is built.** This replaces report 18, which the owner refused on 14 Dec: it kept a log he had said
is not needed, kept rows his rule clears, added a simulator extension, measures and proofs with no benefit shown, and put
eighteen invented choices to him. Report 18 stays in the folder as the record of what was refused.

## The rule this follows, with nothing added

The store is a database. Its tables are the record. A change replaces the row. A row is deleted when nothing refers to it
any more. There is no log. Nothing is kept twice. What the tool works out from the code is worked out again from the code
if it is ever lost. History lives in GitHub.

His words, 13 Dec: "keeping the log just so that you can build the tables is unnecesssary, as is keeping it as a log."
And of this work, 14 Dec: over-caution is the fault; a safeguard is added only where a failure has been measured.

## What the store holds when done

| Rows | Deleted when |
|---|---|
| A module: its order, state, and its last passing test run | the module leaves the module list |
| An open job: head, test runs, block, session | the job merges or closes and nothing is owed on it (its session archived, its notices sent) |
| A notice not yet dealt with, with its reasons | it is dealt with: the told job passes, records no change needed, or the tool's test pass answers it |
| A module's uses and interface rows: the current ones, and an open job's own | replaced in place when the module changes; a job's own at its merge or close; the replaced ones once that merge's notices are sent |
| The fixed shared records (handovers, roles, stop, round, waiting work, and the like) | never; each is rewritten in place |
| The build plan, the charter, the counts the control panel shows | replaced in place |
| A live session | it is archived and nothing is owed on it |
| The short recent history the tool's "why / what moved / who was told" answers read | by its fixed bound |

Nothing else. No log, no past versions of any record, no copies of sets, no rows for finished jobs.

## The work, in order

1. **The store stops reading its log.** Its tables become the record. The code that rebuilds tables from the log, and the
   request for "the state as of a past time", are removed.
2. **Each message is made safe to receive twice, by looking at the row it changes.** Today that safety comes from the log
   remembering every message ever sent; a second "job opened" for a finished pull request would otherwise reopen it
   [R service/src/reducer.mjs:738-757]. This is the one thing that must be done before the log goes.
3. **The log is emptied in small steps and its table dropped.** About 4 GB of it is copies of uses already in the tables,
   2.55 GB is notice reasons (moved into a table first, with their notice), the rest is past versions of records.
4. **Rows are deleted when their need ends**, as the table above says. This closes the two leaks found: conversion merges
   that never release their replaced uses (165,503 rows), and orphaned sets.
5. **A push rewrites only the uses rows that changed**, by key, in place of sending sets that chain on older sets. This is
   the larger piece and comes last; the store is already small and correct without it.

Steps 1 to 4 change nothing a session's tool calls and need no stop of civicsmith. Step 5 needs every session on the new
tool at one moment, so it is done at a round's end.

## Testing

The store's and the tool's existing tests, kept passing, with a test added only for behaviour that is new (a repeated
message; a row deleted at its end). Each step is run once on a compartment of the store that belongs to no product before
it runs on civicsmith. No simulator work, no measuring tools, no added checks or gates.

Three hazards the code review of report 18 found are handled in how the steps are written, not by new checks: bulk is
dropped from a log entry only after the tables have taken it in; the first step is deployed only while the store is not
in the middle of rebuilding a table; a finished job's replaced rows are released in bounded steps.

## What changes that he would notice

- The tool no longer answers "what did the store look like at a past time".
- The job ledger shows open jobs; a finished job's history is its pull request on GitHub.
- The command that repairs the store from GitHub (`reconcile`) goes; filling an empty store at a product's set-up stays.

## What he settled, 14 Dec, on the page "The notification component: design and plan"

1. **No log.** "Decision: remove the log from part 6" (pull request 843; `process/decisions/store-use.md`).
2. **No backup.** The store is not backed up; a lost store is refilled from GitHub and from the code.
3. **ARCH does the steps.** ARCH owns civicsmith's store and starts each step on its data with a tool command; PROCESS only
   deploys the store's code.

## The notification design this plan is now part of

His page gives the whole component: two tables (uses; notices not yet dealt with) and four moments (a push updates the
module's uses rows, only those changed; the merge command works out the notice and writes the notice rows; a told module
is re-tested by the tool, a job only where tests fail; the notice row is deleted when dealt with). Four pieces of work:
1 the store becomes a database (steps 1 to 4 above); 2 rows for code lines that name no module ("wildcard rows") go;
3 the notice moves into the merge and its text is no longer stored (the test picker already re-reads places from the
told module's uses rows, `tool/lib/notice/related.mjs:105-111, 210-219`); 4 uses updated by key (step 5 above). No stop of
civicsmith for any piece: a version move lands between rounds. The type check on each told module is removed (174 to 204
seconds a merge to spare about 2 modules a 25-second re-test). Which provider changes notify: only a change to the
interface of something already offered, not an implementation change, not an addition (his comment, 14 Dec). The map of
the notice code: `process/research/notice-redesign-13dec/01-requirements-and-anatomy.md`.
