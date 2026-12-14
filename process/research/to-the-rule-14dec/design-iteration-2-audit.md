# The audit of the second design iteration (14 Dec 2026)

PROCESS #92's record. An independent worker (Opus 5.5, medium) audited `design-iteration-2.md` and
`no-notice-rounds.md` against the owner's reference document (requirements 1-46) and his rules, read-only, at the
owner's question whether the design "fully supports (and has audited) unmet requirements notices being generated and
managed for modules". **The design is not ready to settle.** The findings are to be resolved together in a third
iteration, not one at a time.

## Findings, worst first

1. **Unmet-requirement work is not fully supported** (requirements 2, 11, 31). One number per module cannot be worked
   out from the store's own rows (the tool must read the files at the merge, which the design does not say); a
   rewording of an unmet requirement leaves the number unchanged, so nobody is told; a meaning ARCH names has no table;
   a requirement added on main after a job's last take-in can leave the number at 0 while the merged file holds one,
   so the module counts as settled; a job open when its work grows is not told; a scope change needs a recount that
   is not specified; a merge made outside the tool bypasses the step. The present system signals each new line text
   (`requirementSignals`, `waitingSignals`, `workOf` in tool/lib/round.mjs).
2. **The full round and the no-notice purposes are not in the design.** Purposes hold no properties; nothing records
   "told" in a full round; "check the whole module" does not fit a notice row keyed by provider, item and part; the two
   files contradict each other on civicsmith's notices at the move; 203 modules in check sessions is not weighed.
3. **The fresh fill loses work.** It fills no walk flaws, named meanings or waiting-work entries; "no job open" with
   seven job pull requests open means closing or merging them first, unsaid; copying uses rows out of the old set form
   is a conversion the design lists as gone; reading the fill back is a check against loss; the exported GitHub issue
   stays as a copy.
4. **The check session is a queue and a runner in a slot.** Nothing records which modules it holds; nothing recovers it
   if it dies; two hand-outs close together run the same tests twice; a failed run row is the "untried" mark again;
   its place in the order is unsaid.
5. **The tranche report has nothing to be made from** (46, 45): merge rows and conversion reports go at each round end.
6. **A merge that is not a job's has no key** (33): no job row, and the newest-job number counts jobs only.
7. **Current rows are not tied to the merged commit** (23-25): only the head is compared; if main changed the module
   after the job's push, the rows made current describe code that is not on main.
8. **"A pass stands" set false makes an unsettled module with no kind of work** (2, 11); at the fill most modules'
   last pass is at an old commit.
9. **Requirement 7 breaks when run rows are deleted**: a close after two fails restarts the count; a failure a
   provider caused has no column.
10. **Refusals added and not admitted:** round end refused while a job is open; the head refusal before a merge.
11. **Requirement 10 is departed from, not read:** hand-out when a check session ends is a hand-out when a session
    finishes.
12. **Caches never cleared:** the module list and the unmet number go "with the module's row", which is never.

**Case 1 is not closed.** GitHub merges M; the store step fails; a provider merges and tells M (its row is still
open); the re-run of M's merge is refused for the notice, so the step never runs while M's code is on main.
**Case 2 reappears** for a merge that is not a job's. **Case 3:** a dead check session, or a dead ready job, strands
its notices.

Also: the jobs row's "count of merges at its last notice" is kept twice; `write_reserve` is missing from settings;
sessions has one module for a check session of many; silent on requirements 5, 9, 15, 16, 20, 27, 28, 30, 40.

## What stands

Uses and interface rows by key, a push writing only rows that differ; one notices table; nothing kept from the push
but records and the head; calculated state; direct providers; no conversion in place; the count of merges; the three
unnamed cells (the owner, unmarked: "I don't have a problem with the 3 unnamed things you're suggesting").
