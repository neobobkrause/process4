# The store plan, written to the owner's rule (PROCESS #90, 14 Dec 2026)

**Status: proposed. Nothing is built.** This replaces report 18, which the owner refused on 14 Dec: it kept a log he had said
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

## What is his, because the rule does not say

1. **The design sentence.** Part 6 §5 still says "its log holds only facts of acts and is cut at each saved state"
   (PROCESS #89's wording). To be corrected to say there is no log, on his marked word.
2. **A backup, or none.** There is none today. Without one, a lost store is refilled from GitHub and from the code, and
   what only the store knew (the stop, the plan, handover notes, open notices) is re-entered by the sessions.
3. **Who starts a step that changes civicsmith's stored data.** His approvals let PROCESS deploy the store, and reserve acts
   on a product's services to that product's sessions. The steps of 3 and 4 run inside the store on civicsmith's data.
