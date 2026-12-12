### Subject: How a notice reaches a user

**The rule as it now stands.**

1. **Merging goes on.** After a merge, ARCH refills the slot in the same turn and starts `notify` for that merge as its own
   background command of up to two hours, and goes on merging other ready jobs meanwhile (design part 2, section 3; ARCH's
   starting text, rule 2).
2. **A user whose job is open when `notify` ends** gets the notice at once: it goes into the job's block (its work and uses;
   the block's notice count rises), ARCH messages the job, and a pass recorded before it no longer counts; the job deals
   with the notice, runs `p4 test` again, and is ready again (design part 2, section 7). The notice keeps the block under
   60,000 characters: its reasons lose their before and after where needed, and where that is not enough they become one
   reason that runs the whole module's tests. Where the job's pull request merged or closed while its block was written, the
   block is put back and the user is treated as having no open job.
3. **A user with no open job**, one that merged before the notice was worked out among them, gets a told job, its next job.
   The reasons are written once on the merged provider's pull request, in `<!-- process4-notice -->` comments each under
   60,000 characters, as many as needed; the waiting-work entry names only the module, the provider and the merged pull
   request; `open --module` copies the reasons into the job block and writes the block's `notices` (build text 5, sections
   2 and 5; build text 1b, commands 3 and 11). A reason keeps its first six places and a count, so a notice is never lost for
   its size; the places come from the told module's uses file.
4. **No repeats.** A told user whose job pull request, open, merged or closed, already names the notice in its block, in its
   `notices` or its work line, is skipped.
5. **A refused write** to GitHub ends with GitHub's own words, its message and errors included (`tool/lib/notify.mjs`,
   `noticecomments.mjs`, `util.mjs`).

6. **The reasons are kept in the store, not in GitHub comments** (decided 10 December 2026; being built, and brought in
   when proven; until then points 2 and 3 stand as written). `notify` sends each told module's reasons to the store, whole;
   a job's block and a waiting-work entry keep a pointer and a count; what waits on GitHub is migrated, checked both ways,
   and the comments stay as the way back. Why: 45,216 reasons took hundreds of comments against ARCH's 350 an hour, an
   hour of writing; and passing data does not belong in git. Options put to him: build it and bring it in when proven
   (recommended); build it and hold round 3; no change. Research: `process/research/notice-reasons-store-10dec.md`.

7. **A notice is answered in the store** (decided 11 December 2026; to be designed once the product runs on the write pool,
   and brought to civicsmith after its current round). A told module's related tests are run on the current code; where they
   pass, the notice is answered and cleared in the store and its reasons retired, and nothing is written on GitHub; only a
   module whose tests fail gets a job. Notice records no longer needed are cleaned up. Why: on 11 December one merge told about
   140 modules, and each became a whole GitHub job (a branch, a pull request, its comments, a test record, GitHub's runs, a merge
   or close) even where its tests passed and nothing changed; about 30 were started in one hour. Options put to him: answer in
   the store (recommended); no change. Research: `process/research/pacer-overcaution-11dec.md`.

8. **A notice to a ready job is first tried by the tool** (decided 12 December 2026; built that day, for a store that counts
   notices). Where a told module's open job is ready, its test record standing for its head and for every notice it has, and
   is not a told job, `notify` runs the notice's related tests on the job's head merged into the tranche's newest commit. A
   pass answers the notice in the store, at that head: the job is not told, its notice count does not move, and it stays ready
   and merges. A failure, a head that does not merge cleanly, tests that cannot run, the answering time spent, or a head that
   moved meanwhile leaves the job told as in point 2, as is every job not ready, and every told job. The same tests run;
   only the stop is saved. Why: on civicsmith, in one night, 76 notices reached jobs already ready and 69 needed no change; a
   ready job a notice hit took 28 minutes to merge against 6. Options put to him: A no change; B this (recommended); C let a
   ready job merge first and test afterwards (not recommended). Research: `process/research/ready-job-notices-12dec.md`.

9. **Affected modules are checked in one rolling pass** (decided 12 December 2026; built that day, for a store that counts
   notices). The answering of point 7 is in two steps. `notify <pr>`, after each merge, only records which modules are
   affected: a told module with no open job has its reasons sent and its notice written in waiting work as untried; no test
   runs, the module is given no job for it, and `round-done` is not done while it waits. `notify --sweep`, one pass at a
   time, then tests each waiting module once, on the tranche's newest commit, for all its waiting notices, oldest first,
   within 20 minutes a pass. A pass answers them in the store, as in point 7; a failure, or tests that cannot run, makes them
   the module's next job, and they are not tested again. A notice to an open job (point 2) and to a ready job (point 8) is
   handled in the merge's own run, as before. The cost: a module's check trails its merge by up to about an hour at
   civicsmith's size. Why: three runs for one merge each spent the whole 20 minutes answering 51 of 92, 45 of 75 and 43 of 66
   told modules, never reached the 1,455 notices already waiting, tried the same nine failing modules first each time, and
   76 merges were owed their run, one at a time, with a merge about every 4 minutes. Options put to him: A no change; B
   this (recommended); C keep one run per merge and cut its testing time limit (not recommended). Research:
   `process/research/notify-run-cost-12dec.md`.

The cost: a user merged meanwhile may need a small told job afterwards; until then its merged code has not been judged
against the provider's change, as for any user whose job was not open.

Why: ARCH held nine ready jobs while `notify` ran most of an hour, because the design promised an open job its notice
before it merged (option B of three: A no change; B merging goes on; C only make `notify` faster); a waiting-work write was
refused for its size, losing notices; a notice reached a job merged the same moment; and re-runs repeated notices and opened
duplicate told jobs. The waiting-work record and a starting job's block outgrowing one comment is choice 6, which waits
(the subject "Cleaning up Process4 before further improvements"). Researched in
`process/research/merges-held-for-notify-25nov.md`, `process/research/waiting-work-too-large-25nov.md`,
`process/research/notify-1356-anything-to-stated-25nov.md` and `process/research/notify-rerun-repeats-25nov.md`.

**The owner's words.** On merging while a notice is worked out: "You say that that holding is ARCH's own choice, but process4 must have instructed it to do so.
This is just wasted time. We need to figure out what the process is telling ARCH that's making it wait and fix that." —
25 November 2026 (conversation, in PROCESS #12's session). "Decision: B, as recommended" — 25 November 2026 (in PROCESS
#12's session, right after the options for this item were put to him; PROCESS read it as this item, and asked him
whether it also answers the other item on his page, the stale-branch test, which also recommends B; he said yes, the entry
"A job's tests run on its branch brought up to the tranche").
On an unknown kind becoming known, nothing lost to size or a race, and no repeats: "Decision: B, as recommended" — 25 November 2026 (in PROCESS #12's session, on the three fixes put
to him together).
On keeping a notice's reasons in the store: "Decision: keep a notice's reasons in the store, not in GitHub comments; bring it in when proven" — 10 December 2026 (in PROCESS #84's session).
On answering a notice in the store, 11 December 2026, about 22:59 UTC, typed in PROCESS #86's session: "Decision: answer a
notice in the store, with a GitHub job only where the module's tests fail". Before it, in conversation, on the order: "First
implement the github pool change. This is less disruptive to the currently running civicsmith development. Once civicsmith is
updated to the pooled implementation, then begin design work to move notifications to the store. But we may wait until after
the current round ends before migrating notices to the store."
On a notice reaching a ready job: "Decision: as recommended" — 12 December 2026, 14:20 UTC (his comment on his Process4 standing page, on option B of three: A no change; B the tool runs the affected tests on the ready job's code merged with the newest code, the job told only if they fail; C merge first and test afterwards). Research: `process/research/ready-job-notices-12dec.md`.
On checking affected modules in one rolling pass: "Decision: as recommnded" — 12 December 2026, 17:03 UTC (his comment on his Process4 standing page, on option B of three: A no change; B a notice run only records which modules are affected and a separate rolling pass tests each once on the newest code, a job only where those tests fail; C keep one run per merge and cut its testing time limit). Research: `process/research/notify-run-cost-12dec.md`.
On correcting the two sentences the fixes of 12 December left behind (what each `any change` reason holds; `settled` and a notice waiting to be tried): "Decision: as recommended" — 12 December 2026, about 17:55 UTC (typed in PROCESS #88's session, on the option to correct both, of three: both; one; neither).
