### Subject: How a notice reaches a user

**The rule as it now stands** (the notification component, settled by the owner on 14 December 2026 on his page "The
notification component: design and plan"; design part 2, sections 3 and 7; part 2 §10; build text 1b, command 6). The
component exists for one thing: when a change to one module is merged, the modules that rely on the changed part are
re-tested, and no others. It keeps two tables in the store, uses rows and notice rows, and nothing else: no log, no old
versions, no copies, no stored text listing code places per notice.

1. **A push updates the module's uses rows.** The tool reads that one module's code and updates only the rows that
   changed; until the job merges they are kept as the job's own, beside the current ones; a close deletes them.
2. **The notice is written inside the merge.** The merge command itself, at once and before it returns: the job's uses
   rows become the module's current rows; the tool compares what the module offered before with what it offers now and
   gets the changed items; it looks up in the uses rows which modules use the changed part of each; and it writes one
   notice row for each such module, with one line saying what changed. Until the last row is written the store holds the
   notice unwritten: its users' ready jobs wait, `owed` names it, and the merge run again writes it. The merge runs no
   test. A conversion's merge skips this and tells no one.
3. **Each told module is re-tested** on just the tests that touch the change, found from its own uses rows. A module with
   an open job: that job is told (the store records the notice on it, its notice count rises, ARCH messages it, a pass
   recorded before no longer counts) and re-tests. A ready job whose test record stands and that is not a told job waits
   to be tried and does not merge meanwhile: ARCH's pass, `notify --sweep`, runs the tests on its head merged into the
   tranche's newest commit; a pass answers the notice and the job stays ready (12 December). A module with no open job:
   the same pass runs them on the newest code; a pass ends it; only a failure creates a job, its next (11 December).
4. **The notice row is deleted** the moment the module has dealt with it.
5. **No repeats.** A told module whose job pull request, open, merged or closed, already holds the notice is skipped.
6. **A refused write** to GitHub ends with GitHub's own words, its message and errors included.

**What this replaces.** The rule of 25 November ("merging goes on": ARCH ran `notify` as its own background command after
each merge and went on merging): the notice is inside the merge. The rules that wrote a notice's reasons in
`process4-notice` comments, then kept them whole in the store (10 December): only the notice row's one line is kept; the places
are the told module's own uses rows. The rolling pass of 12 December (a `notify` run that only recorded affected modules, and a
separate rolling pass, `notify --sweep`, that tested them): the merge writes the notice, and the pass re-tests (point 3). The decisions of 11 December (answer a notice in the store) and of 12 December on a ready job stand, as point 3 says. The notices are no
longer append-only: a row is deleted when dealt with.

Why: the notice as built kept 2.61 GB of reasons in a store with a 10 GB limit, ran apart from the merge, and needed a
queue and a sweep to keep up. Research: `process/research/notice-redesign-13dec/` and
`process/research/store-cleanup-13dec/20-the-plan-to-the-rule.md`.

Why of the earlier rules: ARCH held nine ready jobs while `notify` ran most of an hour (25 November; options A no change,
B merging goes on, C only make `notify` faster); 45,216 reasons took hundreds of comments against ARCH's 350 writes an hour
(10 December); one merge told about 140 modules, each a whole GitHub job (11 December); 76 notices reached ready jobs and
69 needed no change (12 December); three runs for one merge spent their 20 minutes and never reached 1,455 waiting notices
(12 December). Researched in `process/research/merges-held-for-notify-25nov.md`, `waiting-work-too-large-25nov.md`,
`notify-1356-anything-to-stated-25nov.md`, `notify-rerun-repeats-25nov.md`, `notice-reasons-store-10dec.md`,
`pacer-overcaution-11dec.md`, `ready-job-notices-12dec.md` and `notify-run-cost-12dec.md`.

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
On the notification component, 14 December 2026, his comments on the page "The notification component: design and plan":
"This entire row is far to broad. The Rule of this row should be "Which provider changes could cause users to be
notified". The changes that the notification system needs to know about are limited to interface changes (not
implementation changes), but not interface additions"; "The wildcards can't be justified."; "ARCH owns the civicsmith
store. It should do the steps, right?"; and, on the backup: "What does the build management design say? It says that the
store is not backed up, right?" The marked words that approve this change, folding it into the design, the build texts
and the starting texts: [OWNER'S MARKED WORDS, DATE — to be filled by PROCESS]
