### Subject: How a notice reaches a user

**The rule as it now stands.** As the design of 14 December says (section 3, "Told"; design part 2, section 7):

1. **Merging goes on.** `merge` records the merge and the store's step finds who is told, in the same command; no separate
   run follows it. The answer names the open jobs told; ARCH messages each and goes on merging.
2. **A user whose job is open** gets a notice row the moment the merge is recorded. A working job takes it in at its one
   `p4 test`; a ready job runs `p4 test` now, on ARCH's message, and a pass leaves it ready (the design's departure 8). A job
   with nothing to change names the rows, which are deleted untested; not a whole-module notice or one whose check failed.
3. **A user with no open job** is in the plan at its place. With other work it gets a job that is handed the notice rows
   with the rest and tests once; with notices alone, a check session runs its related tests once on the newest shared code.
   A pass deletes the rows it covered and writes nothing on GitHub; only a module whose tests fail gets a job.
4. **No repeats.** A notice row is one per module and part, at the merge count; a later change to the same part replaces
   it. A merge already recorded is answered "already recorded".
5. **A refused write** to GitHub ends with GitHub's own words, its message and errors included.
6. **The notice is kept in the store, not in GitHub comments:** a row with one line saying what changed.

The decisions of 10 to 12 December, carried by the design: the reasons in the store (10 Dec; why: 45,216 reasons took
hundreds of comments against ARCH's 350 an hour; options: build it and bring it in when proven, recommended; hold round 3;
no change; `process/research/notice-reasons-store-10dec.md`); a notice answered in the store, a job only where tests fail
(11 Dec; why: one merge told about 140 modules, each a whole GitHub job; options: answer in the store, recommended; no
change; `pacer-overcaution-11dec.md`); a notice to a ready job tried first (12 Dec; why: on civicsmith, in one night, 76 notices reached
jobs already ready and 69 needed no change, and a ready job a notice hit took 28 minutes to merge against 6; options A no
change, B the tool tries it (recommended, chosen), C merge first and test afterwards (not recommended);
`ready-job-notices-12dec.md`), which the design replaces by the ready job's own `p4 test`, as he agreed on 14
December (his point 2); and one rolling pass over affected modules (12 Dec; why: three runs for one merge each spent the whole 20 minutes
answering 51 of 92, 45 of 75 and 43 of 66 told modules, and 76 merges were owed their run; options A no change, B a rolling
pass (recommended, chosen), C keep one run per merge and cut its testing time limit (not recommended);
`notify-run-cost-12dec.md`), which check sessions replace.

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
