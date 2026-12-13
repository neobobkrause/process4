# Report 17: closing the reading gap of report 16 (decisions, build texts, four research notes read in full)

Nothing was edited, committed, deployed or sent to any service. Marks: **[R file:line]** read; **[I]** inferred; **[U]** unknown. "The plan" is reports 12 and 13 as corrected by 14, with the additions of 15 and 16. I read 14, 15 and 16 in full. Of 12 and 13 I read only 13:50-128 and 13:204-216 and searched both for terms, so every plan verdict below rests on 14, 15 and 16's account of the plan.

Verdicts: **MET**; **MET-CHG** (met with a visible change); **NOT MET**; **NOT ADDR** (not addressed); **CONFLICT-13DEC** (conflicts with the 13 Dec store rule).

## 0. Headline

The full reading found 46 items that report 16 does not list, 3 new conflicts between the owner's own statements, and 10 corrections to report 16 (one of them is to report 15). The ones that change the plan most:

1. **ROOT is on the new tool after a version move; only the watcher stays on the old one.** ROOT's rule: "At a version move, fetch the new copy and refresh those two from it, not yourself or the watcher" [R starting_texts/root.md:33]. Report 16's finding 1 names both. Its alternative fix (replace the watcher at the cut-over) breaks two marked decisions.
2. **Report 13 deletes a notice at "the carrying job's merge"** [R 13:110]. The build text says "once merged, a notice the tests did not answer goes back to waiting work, as `close` does" [R build/01b:22]. His 11 Dec decision added the same for a plain close [R job-commands.md:39-41]. As written, 13 loses those notices.
3. **A refill from the code rewrites every set with today's tool.** His 26 Nov decision: a set "is rewritten only when its module's own code or tests change… never because the Process4 version or the facility list changed; every version of the tool reads uses files written by earlier versions as their version meant them" [R who-is-told.md:156-160]. New conflict B.
4. **Walk areas need the modules "a notice was sent to, whether or not they then changed"** [R build/03b:17]. The store rule deletes a notice once handled. New conflict A.
5. **"Refuses no work for size" is said of the tool, and the decided texts already hold two size refusals.** Report 16's conflict 11 is framed too strongly (correction 2).
6. **A restore from an older saved state rolls back more than the stop record:** roles, lanes, handover generations, wakes, charter and plan (items 14, 15).
7. **"A store that cannot be read counts as stopped"** [R load-bearing-07dec.md:15-16]. Every interval in which the object does not answer is a stop of civicsmith by design. No report bounds it per step.

---

## 1. Items report 16 does not list

### 1A. Rules that depend on store data or on a store-reading command

| # | Source | Text, exact | What it requires | Verdict |
|---|---|---|---|---|
| 1 | arch-reading.md:10-12, 29 [R] | "of the shared state its own records in one `state read` (its handover, roles, stop, standing notes, lanes, waiting work) and the `brief` where a state service is configured, reading the round record when it writes it". His words, 4 Dec: "Decision: O1, O2, O3 and O4" | Six records served in one read; O2 was the cut of ARCH's unbounded reads | NOT ADDR. Waiting work is 191 KB and its split is deferred [R 14:161]. Report 16's G11 has the size, not this marked decision |
| 2 | job-commands.md:39-41 [R]; build/01b:17, 22 [R] | "a plain `close` first puts the notices its job block names back in waiting work, in the form `notify` writes them, and `notify`'s no-repeats rule counts a job closed unmerged only where its record says nothing to change". His words, 11 Dec ~16:44Z: "Decision: update the build texts for tonight's five fixes". Also: "once merged, a notice the tests did not answer goes back to waiting work, as `close` does" | A notice row whose job ends by plain close, or merges unanswered, returns to waiting. It is not deleted | **NOT MET** for the merge case: 13 deletes at "the carrying job's merge" [R 13:110]. NOT ADDR for the plain close. Report 14 notes only that a plain close keeps the reasons sets [R 14:89] |
| 3 | job-commands.md:36-37 [R] | "the store refuses a write made from an out-of-date copy" | The record version check survives the cut | MET with 14's sequence counter [R 14:172-175] |
| 4 | job-commit.md:12-14, 25 [R] | "In store mode (the uses data in the store alone) `p4 push` pushes the commits first and sends the uses after, so a store that fails leaves the work on the branch; a re-run sends the uses". His words, 9 Dec: "Decision: push the commits before sending the uses (pull request 765)" | The order is kept on the new paths. A push with nothing new still sends the branch's line; 14's restore ("push again" [R 14:194]) depends on it | MET [I]; NOT ADDR in any test list |
| 5 | job-tests.md:28-30, 58-60 [R] | "ARCH re-sends the provider's notice and, where the module was not told, sends the uses gap to PROCESS as a process fault (the owner's decision of 7 December 2026, item 4 of four)". His words, 7 Dec: "Decision: A" | The re-send is his marked decision. It can concern a module that was never told, so it cannot come from stored rows of the first run | NOT MET (as report 16's finding 2). See correction 4 |
| 6 | job-tests.md:62-65 [R]; version-warning.md:5-7 [R] | "Decision: A, and trial B" (7 Dec); B is "trial refreshing an open job in place of replacing it". And: "ARCH brings every open session onto that version by restarting it" | Each version move restarts every open job's session unless trial B has been run | NOT ADDR. Report 16's G26 counts moves, not restarted jobs. Whether trial B was run is [U] |
| 7 | conservative-fold.md:16-17, 34-35 [R]; job-tests.md:22-23 [R]; round.md:15-16 [R]; notify-reads.md:12 [R]; build/01:73 [R]; build/05c:18 [R] | "the no-uses-file whole-module branch… is kept only as a defensive fallback for a missing or unreadable uses file"; "keep the no-uses-file direct-import fallback"; "a module with no uses file yet waits on the earlier modules it imports"; "those with no uses file yet that import it" | Where uses data is missing, the decided behaviour is to over-test, over-wait and over-tell | NOT ADDR. Report 14 makes a missing head row stop the tool [R 14:151]. The plan must say which holds in store mode during a refill or after a restore. Bears on report 16's conflict 7 |
| 8 | lane-entry.md:3-6 [R] | "The tool accepts that one fill-in and still refuses a second live session for a lane the record shows live" | Lanes record and its refusal unchanged | MET [I] (records table unchanged) |
| 9 | notify-reads.md:3, 10-12, 14-15 [R] | "`notify` reads only what a merge can affect, and no user's code"; "a lookup with no code read"; "tells nobody, and names the notice owed, instead of crashing". His words, 25 Nov: "What we need to figure out is how to meet the tool's requirements much faster than how it does it now." | Who is told stays a store lookup. No option may make `notify` read users' code. `notify`'s time on the new tables is shown on real data | MET in design (13's counts and candidates by root). NOT ADDR for time: 14's proof compares told sets, not duration, and long item names are unmeasured [R 14:146-148, 222] |
| 10 | check-refuses.md:16-17 [R]; build/01b:43 [R] | "A place outside the standard that may refer to a later module is \"cannot tell\"" | `check` prints these from the set | MET while wildcard rows stay. One more reader for report 16's conflict 6 |
| 11 | standard-reading.md:63-67 [R]; who-is-told.md:21-22 [R]; build/02c:93 [R] | R23: "the tool lists one that does not as a place of its own module, naming no other module, so it tells no one and refuses nothing". R14: "refers to no product module and tells no one, in any file" | A third class of outside row: neither named nor `^`/`*` | NOT ADDR. 13's `uses.provider` is `NOT NULL` [R 13:66]; 13 names only named-outside, package, mock, copy and order-fault kinds [R 13:74]. Where these rows live, and whether `uses`, `check` and the conversion report still print them, is not said |
| 12 | who-is-told.md:197-200 [R] | "a module counts as cleared once its conversion has merged, whenever that was". His words, 12 Dec ~23:16 UTC: "Decision: B" | The cleared mark can be worked out from the conversion's merge | MET (13 keeps `module.cleared` [R 13:61]). A refill must set it from the module's state, not the code |
| 13 | build/02c:92 [R] | "The hand-written `copies` (file, JSON Pointer, item) live in `<module>.copies.json`; the job adds them, the tool copies them in." | The hand-written part of a set is in git | MET [I]: a refill must read that file; say so |
| 14 | session-names.md:6-7 [R]; depth-limit.md:6-8 [R]; refresh.md:9-11 [R] | "it is kept in that role's handover record (its `generation` field…), so it continues across a full stop and never resets"; "The new ROOT… writes itself into the roles record as ROOT and makes its own wake" | After a restore, the roles, lanes, wakes and handover records are a day old: they name archived sessions and repeat generations | NOT ADDR. Report 16's G8 covers the stop record only. ROOT's restart rule archives "every session named in the roles and lanes records" [R root.md:29], which would be the wrong ones |
| 15 | build-design-decisions-09dec.md:117-120 [R] | "a store rebuilt from GitHub has lost a charter that was set, so the default stands until ARCH sets the plan again" | After an import into an empty store, or a restore, the default purpose hands out ordinary work on a conversions-only product | NOT ADDR. The restore must end with charter and plan read back before any `next-job`. Sharpens report 16's G7 |
| 16 | round.md:28-31 [R]; build-design-decisions-09dec.md:33-35 [R]; service/src/transition.mjs:87 [R] | "A flaw handed back twice becomes a design question"; "A module blocked twice by one provider becomes a design question for ARCH (X4)… PROCESS's ruling, not his" | Counts that span more than one job of a module | MET while ended jobs stay. NOT ADDR for the day they leave: 14's permanent row [R 14:178] carries no hand-back or blocked-by field |
| 17 | build/01b:13 [R] | "n counting from 1: one more than the number of that module's earlier job pull requests, which `next-job` works out and prints" | A per-module job count that never restarts | Where the count is read in store mode is [U]. NOT ADDR for report 16's G13 |
| 18 | build/01b:17 [R] | "or the uses set differs from its base's, it marks the pull request ready with no test run and prints that ARCH merges it" | A read-only comparison of a branch line with its base | NOT ADDR by name; MET [I] if the (uid, sum) comparison is offered as a read |
| 19 | tranche-opens.md:24-25, 31-33 [R]; tranche-ends.md:8-9 [R] | "The current purpose… persists across successive tranches"; "the work a purpose surfaces but does not take on (notices to merged modules, flaws) is recorded against those modules and carried to a later round whose focus takes it on, never chased and never stalled on"; "its flaws becoming work in the next tranche" | Plan, waiting notices and flaws outlive a round and a tranche | NOT ADDR. 14 keeps keys "until the tranche ends" [R 14:181]; no report says what else is deleted at a tranche's end |
| 20 | tranche-opens.md:65-70 [R] | His words, 3 Dec: "Decision: Reuse the proven picker over the store records". The rule: "`next-job` over the stored round, waiting-work and module records". Also: "The store's own, never-fed work-selection event parallel is removed (R10.1): the never-produced kinds" | The picker reads record-shaped data. Never-sent kinds were removed once before, on his decision | Supports report 15's "served document" for waiting work. Supports report 16's G23 against report 15's list 5a item 7 |
| 21 | who-is-told.md:215 [R] | "Notices already written for a merge are not withdrawn by the tool (the store's notices are append-only); ARCH clears them by hand." | ARCH is the role that clears a notice | MET-CHG: answers part of "who acts" for the 104 owed and jobs 2204 and 2213. The words "append-only" must be folded |
| 22 | standard-reading.md:12-14 [R] | "a reason carries only the parts that changed; the reading's result comes back in parts and equal type parts are kept once". His words, 26 Nov: "Decision: A" | Form of the reasons text | MET (the table moves as it is [R 14:244]) |
| 23 | build/05b:26 [R] | "A set answered, or whose job merged, is not sent again; an open job whose set changed counts one more notice." | "Changed" is judged on the set | MET while the text stays. NOT ADDR for the later no-text step |
| 24 | build/01:65 [R]; build/05b:53 [R] | The required run "reads with GitHub's REST interface the job block… and the job's record…, and the test record"; "the run's verdict reads the block's" | GitHub's machines never call the store [I] | MET: the cut-over and the protocol header cannot break the required check |
| 25 | build/05c:14 [R] | "In store mode a user is read at its current set: a merge's two sides are kept only for the modules it replaced, until its notify ends." | The before rows | MET by 14's `-pr` rows [R 14:133] |

### 1B. History, records, what is written where, kept twice, size

| # | Source | Text, exact | What it requires | Verdict |
|---|---|---|---|---|
| 26 | build/01b:37 [R] | "It writes only the round record, the status mirror the other commands read" | The round record repeats module states the store's build state holds | CONFLICT-13DEC ("nothing is kept twice"). 13 keeps the round record whole [R 13:120]. NOT ADDR |
| 27 | build/05b:55 [R]; report 15's row F2 [R 15:42] | "`fails_total` counts the fails across every run on the pull request, with no reset" | The failed-run count is on GitHub and on the store's module row | CONFLICT-13DEC (kept twice). NOT ADDR |
| 28 | doc-writer.md:9-11 [R]; build/02:25, 99-108 [R] | "the Cloudflare operational store (the other facet) holds no governing document"; the owner's decisions on a product are `process/decisions/owner.md`, "written only by the coordinator", "his exact words, never edited" | His words on a product have their record in GitHub; `p4 words` is a second copy | The first is MET. The second is CONFLICT-13DEC. Add it to report 16's conflict 13; report 15 counts dropping `words` as not covered |
| 29 | build/05b:27 [R] | "the comments are never emptied" | Earlier-form notice comments stay on GitHub for good | MET. For migrated notices the store text is a second copy until handled [I] |
| 30 | admin-tool-design-30nov.md:70-71 [R] | "the store keeps what GitHub cannot… and a *mirror* of GitHub facts, reconciled by `p4 reconcile` (GitHub wins on PR facts)" | The design he chose on 30 Nov holds a mirror | CONFLICT-13DEC. Add to report 16's conflict 3: the mirror itself, not only reconcile, is the older text |
| 31 | admin-tool-design-30nov.md:73-78 [R] | "R2 holds transient and bulk state that can be aged out — events past a retention window once folded into a durable snapshot, exports, large one-off blobs… Cleanup is safe because the authoritative current state is the DO's folded snapshot; R2 holds only history and overflow that nothing live needs." | The 30 Nov design already made the folded state the authority and let old events leave | Consistent with 13 Dec. A backup of live state in R2 is not what this text describes. Bears on report 16's conflict 4 |
| 32 | admin-tool-design-30nov.md:34-35 [R] | "the job **ledger** (B1, mostly derived from GitHub)" | The ledger for ended jobs can come from GitHub | MET-CHG option for report 15's "ledger not covered" |
| 33 | build-design-decisions-09dec.md:68-69 [R] | "The store holds its growing data (modules, jobs, sessions, the uses index, history) as many small indexed rows, not one snapshot, with metrics built in for analysis on request." | Metrics built into the store. "History" as rows is superseded by 13 Dec | NOT ADDR for the metrics. Corrects report 15 (correction 10) |
| 34 | build-design-decisions-09dec.md:40-41 [R] | His words, 9 Dec 01:39Z: "Decided: the where everything goes table looks correct" | Each fact's one home, as he saw it. Not marked "Decision:" | NOT ADDR. The plan should list each row of that table it changes (reasons text, ended jobs, measures, `words`) |
| 35 | store-check-09dec.md:3-4, 79-80 [R] | His words, 9 Dec: "Perform a thorough check of civicsmith's store to determine what it contains, what can be deleted because it will no longer be referenced, and determine whether old data ages out as the design says." PROCESS answered "nothing measured is near a limit" | That ageing-out can be checked again | NOT ADDR: no standing command repeats the check. The 9 Dec answer was 2.0 GB; four days later the store was 9.21 GB [R 16:216] |
| 36 | cleanup.md:12-15 [R] | His words, 25 Nov (conversation): "I think that the reason that the length of notices are overflowing is because the process for determining which modules need to be told when an earlier module changes is broken." | His view: the waiting-work size follows from over-telling | Informs the deferral of the waiting-work split. Not a decision |
| 37 | admin-tool-design-30nov.md:104-110, 222 [R] | "`state export`/`--to-issue` writes the log and the eight records back out, so the GitHub backend can resume"; "Each stage is useful on its own and reversible (the GitHub backend remains)" | A way back to the GitHub backend | NOT ADDR. With uses in the store alone and wildcard rows unstored it cannot be byte-for-byte [R 15:72]. The plan must say whether it is still required |
| 38 | admin-tool-design-30nov.md:61-65, 93-94 [R] | "its own R2 bucket, uniquely named, touching none of the existing… resources, minimal footprint"; "The DO sets no alarm, so it hibernates (~$0)" | The store is a good citizen in a shared account | NOT ADDR. Adds to report 16's G25: alarm-driven steps and daily saved states depart from "sets no alarm" |

### 1C. Rules on how the change may be made

| # | Source | Text, exact | What it requires | Verdict |
|---|---|---|---|---|
| 39 | decisions/README.md:11-13, 22-23 [R]; marked-words.md:17-20 [R] | "A decision on an existing subject rewrites that subject's file in place"; "A rewritten entry is shown to the owner once, for transparency"; "The change merges on his marked decision once the required check passes, without a further approval" | Each rewritten entry (store-use, admin-tool, build-plan-redesign, notice-reaches, uses-records, state-bring-up) is shown to him once. No second approval is needed | NOT ADDR |
| 40 | no-history.md:3-6 [R] | "states the design as it now stands and carries no history at all… (…the owner's decision C & D of 27 November 2026, which reaches the build texts and starting texts too)" | The folds carry no dates, step names or account of the migration. Those go in the decision record and research | NOT ADDR |
| 41 | discipline-gate.md:6-10, 12-15 [R]; build/07:80-88 [R]; reading-values.md:14 [R]; cleanup.md:7-8 [R] | The required run refuses, "on the **base's** tool", a home made longer and "text repeating an eight-word run of another governed home"; "The decision record is exempt from 1 and 3"; the research index is governed, items go in an area index, "An area index over 12,000 bytes is split"; a starting text is "8,192 bytes, and at most ten rules" | Every design, build and starting-text edit passes these. Reports 12 to 17 are entered in the research index under them | Report 16's rule 3.10 says "never lengthens". The eight-word rule, the base's tool, the ten rules and the index rules are NOT ADDR |
| 42 | records-check.md:3-8 [R]; build/01:87 [R]; tool-tests-run.md:3-6 [R] | "Each suite a change needs… runs once, in PROCESS's session, by `p4 self-test`"; "the state service's suite (on workerd through Miniflare, after `npm ci`) where `service/` or the workflow changed"; "A new commit needs a new record." | Each pull request of the plan that touches `service/` carries a self-test record at its head. One-off measurements are outside that gate | MET by the process as it stands. NOT ADDR: which new tests join the gated suite and which stay measurements |
| 43 | owner-no-edits.md:3-5 [R]; onboarding.md:16-21 [R] | "No act asks him to edit a file or type a command"; "no session is given the means to change those settings"; a token is "made once… with every permission that will be needed" | Every act asked of him is clicks or typed words with full addresses. Whether the injected token can create the R2 bucket and its lifecycle rule is [U] | NOT ADDR. If it cannot, he is asked for a second token, which the 22 Nov decision was meant to prevent (that decision speaks of a product's token) |
| 44 | process-start.md:17 [R]; refused-act.md:18 [R]; store-check-09dec.md:5-6 [R]; build-design-decisions-09dec.md:31-32 [R] | "No session writes or reads another repository's state; only cross-repository messages pass." Against that: on 9 Dec, at his request, "only GET was sent to `p4-state…/p/civicsmith/…`" by PROCESS's worker; and "The read-only `compare` command PROCESS runs on demand (his \"Decision: B\", 7 Dec)… stays" | For each read of civicsmith's store in the plan (census, `/stats`, digests, the 30-merge comparison), who runs it | NOT ADDR. Reads by PROCESS have precedent on his request; writes have none. Extends report 16's rule 3.9 from acts to reads |
| 45 | load-bearing-07dec.md:15-16, 17 [R]; admin-tool-design-30nov.md:178-180 [R] | Guarantee 5: "a store that cannot be read counts as stopped". Guarantee 6: "The panel, `ask`, `next-job` and `merge` read one derivation." | A bound on unanswered time for each step. One source for the merge-queue view and the merge command during the both-forms period | NOT ADDR. Report 14 notes a 7 to 9 s census stall [R 14:66]. Report 16's G20 and G21 touch the second, without the guarantee |
| 46 | load-bearing-07dec.md:59-62 [R]; accounts.md:24-27 [R]; build/04:11-15 [R]; admin-tool-design-30nov.md:186-192 [R]; notice-reaches.md:85-88 [R]; build-design-decisions-09dec.md:23-28, 69-70 [R]; github-limits.md:6-7 [R] | See the seven points below | — | Each NOT ADDR |

Item 46, the seven points:

- **A definition of done.** Option B, which he chose on 7 Dec, is done "when the simulator holds every guarantee over about ten thousand generated steps under every mix of faults; civicsmith's log refolds cleanly; and two round boundaries on civicsmith pass with no unexplained difference between the store and GitHub, across at least twenty merges and a block, with no manual correction." The cleanup needs a test of equal strength, and `compare` must work across the cut. Whether B's "done" was ever reached is [U].
- **What "stopped" means.** His 7 Dec decision ("Decision: B, as recommended") for an account switch: "ARCH archives each job's session once its push is confirmed, and the stop is done only when all are", because "an interrupted job was woken by a waiting message after \"all stopped\"". The cut-over's stop has the same hazard.
- **Trial order.** "the most doubtful thing that everything else rests on is tried first. A broken claim goes back to the design before the next stage is built"; "Everything is tried in the trial repository, on made-up modules. No product is touched." Report 14 has a "scratch production object" [R 14:339]; step C1 runs first on civicsmith's live store.
- **Measurement.** "No timing or synthetic-load figures are taken (they are not real-world)"; results that do not reflect real conditions are "not just wasted but *dangerous*". Report 13's refill figure, "15 to 20 s each", is marked [I] there [R 13:213]. It equals the figure from before the speed fix of 26 Nov [R standard-reading.md:34-36]. Whether it was re-measured is [U].
- **His ordering preference.** 11 Dec, in conversation: "First implement the github pool change. This is less disruptive to the currently running civicsmith development… But we may wait until after the current round ends before migrating notices to the store." This supports timing the cut-over at a round's end.
- **Precedent for a stop under a check.** His 9 Dec choice of the uses migration: "stop civicsmith; move every session onto the new version from its branch… copy each uses file into records, every set whole, for the tranche tip and main"; "civicsmith stays stopped until its two-way check passes, and its move stays off until he lifts it."
- **GitHub writes of a restore.** "Each open job pushes again" and each re-run of `notify` draw on the one pool and the push limit. No report counts them.

---

## 2. New conflicts between two of the owner's own statements

**A. Walk areas need handled notices; the store rule deletes them.**
- Design: "the areas ARCH names from the modules changed and notices since the last clean walk" [R design/03-tranches-walks-and-releases.md:16]. Build text 3 ("Decided here", his to overrule): "those whose pull request merged in the round, and those a notice was sent to, whether or not they then changed" [R build/03b:17].
- Doc, 9 Dec: a notice is kept "until the told module passes after it" [R 16:167, quoting PDF p9, p13]. 11 Dec decision: "Notice records no longer needed are cleaned up" [R notice-reaches.md:35].
- Why both cannot hold: a module told and then answered by the sweep leaves no trace, yet the walk must cover it. Today `walk areas` already reads only notices still waiting [R tool/lib/walk.mjs:145], so the areas are already short.
- Options: (a) keep, in the round record, the names of modules told since the last clean walk; (b) `walk areas` reads the bounded history of merges, if report 16's conflict 5 keeps it; (c) change the rule to "modules changed, and notices still waiting".
- What follows: (a) is a few KB and has a reader; (b) is bounded at 200 merges and can fall short over a long tranche; (c) needs his marked decision and a design edit.
- If he does nothing: areas stay silently short, and shorter after the cleanup.
- Recommend (a).

**B. "Rebuilt from the code" against "as their version meant them".**
- 26 Nov: "Decision: a uses file names the tool version that wrote it, as information only; it is rewritten only when its module's own code or tests change, or when the module list moves items into or out of it, never because the Process4 version or the facility list changed; every version of the tool reads uses files written by earlier versions as their version meant them" [R who-is-told.md:156-160]. The cause: a move "spent about an hour rewriting all 203 uses files".
- 13 Dec: "what the tool works out from the code is worked out again if lost, no spare copy kept" [R design/06c-the-tool.md:12].
- Why both cannot hold: after a loss, and at every dropped tranche (13 has no `main` line), the refill writes every affected set as today's tool reads it. Who is told then changes with no code change. The proof `refill --all --dry-run` against the backfill [R 14:224] will also differ wherever a stored set was written by an older tool; those differences are not faults.
- Options: (a) accept that after a loss or a drop the sets are as the current tool reads them, and compare told sets in the proof, not rows; (b) keep a copy of the uses rows in the saved state; (c) keep a `main` line, so a drop rewrites nothing.
- What follows: (a) costs 13 to 68 minutes at a loss [R 14:194] and a one-time shift in who is told; (b) is a spare copy, against 13 Dec; (c) removes the drop case only and also answers report 16's finding 3.
- If he does nothing: (a) happens unannounced.
- Recommend (a) with (c), put to him in those words.

**C. A deploy that changes civicsmith's stored data, against "only from a session started in that product's repository".** [I: this rests on reading the store as a product's service.]
- Approvals, 20 Nov: PROCESS may "deploy the Process4 state store (the `p4-state` Cloudflare Worker) with the environment's injected token" [R CLAUDE.md].
- Approvals, same text: "A session's acts on a product's repository, accounts and services are governed only by that product's approvals, and are made only from a session started in that product's repository". And: "No session writes or reads another repository's state" [R process-start.md:17].
- Why both cannot hold: the strip, the stepped retire and each numbered in-place migration run inside the Worker once PROCESS deploys it. The deploy is therefore itself the act on civicsmith's data. Report 16's remedy, "PROCESS only deploys", does not separate the two.
- Options: (a) he confirms that a deploy carrying a named migration is within PROCESS's approval, each migration listed on his page beforehand; (b) each migration waits, after deploy, for a start command from a civicsmith role; (c) a line added to the approvals.
- What follows: (b) adds one tool command and one line in ARCH's or ROOT's starting text; (c) is a CLAUDE.md pull request only he merges.
- If he does nothing: the first deploy of C0 and C1 is an act whose authority is unsettled.
- Recommend (b), with (a) for the emergency delete-only lever.

---

## 3. Corrections to report 16

1. **Finding 1, G1, the R3.1 row.** Report 16 says "an un-refreshed ROOT writes the wakes record hourly" on the old tool [R 16:9]. ROOT's rule is "At a version move, fetch the new copy and refresh those two from it, not yourself or the watcher" [R starting_texts/root.md:33], and the fetch re-links `/root/process4/current` [R build/01:25]. So ROOT is un-refreshed but on the new tool; only the watcher remains on the old one [I, if ROOT follows its rule]. Report 16's alternative, "the cut-over must replace the watcher", breaks "Neither ROOT nor the watcher is refreshed for a version move" and costs depth: "only a watcher's refresh costs a level of depth" [R depth-limit.md:10-11, 19-20; "Decision: D, as recommended" 27 Nov; "Decision: F" 4 Dec]. The fix that keeps both decisions is that mode 2 serves the old tool's read and write of the watcher's records. The watcher's handover write sends no other fact [I from build/01b:41].
2. **Conflict 11, G10, the D-06c§5 row.** "It refuses no work for size" is a bullet about the tool [R design/06c-the-tool.md:10], repeated as "No command refuses work for size" [R build/01b:11] and "The tool refuses nothing for size" [R reading-values.md:31]. The decided texts already hold two size refusals: "a handover over 8,000 bytes is refused by `state write`" [R discipline-gate.md:11-12; build/01b:41; tool/lib/commands.mjs:1143], and, in the store design he chose, "**Sizes are refusals, never silent cuts** (413/413-batch), reported as a process fault" [R admin-tool-design-30nov.md:100-102; built at service/src/worker.js:117, 348]. So "nothing may refuse a write for size, so nothing can enforce the half" [R 16:237] is too strong. The texts disagree among themselves. He should be shown that, and asked whether a store refusal reported as a process fault is the accepted form.
3. **Coverage row (c).** Report 16 lists 20 decision files as not touching the store [R 16:21]. Read in full, six of them do: conservative-fold (item 7), standard-reading (items 11, 22, 46), marked-words (item 39), cleanup (item 36), reading-values and refused-act (items 41, 44).
4. **Conflict 10, option (c).** Report 16 says dropping the re-send "needs his decision and a design edit" [R 16:232]. It would overturn his marked "Decision: A" of 7 Dec [R job-tests.md:28-30, 58-60]. That decision also has the re-send reach a module that "was not told".
5. **Conflict 7.** Add the decision on the other side: a version mismatch is "a print, not a gate: the command still runs and nothing is refused (rule 2)"; his words, 3 Dec: "Decision: As recommended" [R version-warning.md:8, 27]. Add the two precedents on the plan's side: the built refusal, "a store product not yet moved is refused all but these, the reads and work/ branches' pull requests" [R build/01b:68]; and the trial list of the 30 Nov design, "version pinning (a wrong `process_commit` refused until a version move)" [R admin-tool-design-30nov.md:205-206], which was never built [R search of service/src: no such check].
6. **G22.** Not unaddressed in the texts: "a set the store does not give whole (a retired one too), or not the one named, reads as one `whole` reason, and the tool says so" [R build/05b:26]. An open job whose pointer no longer resolves runs its whole module's tests. Verdict MET-CHG, not a break.
7. **Finding 3, the requirement 22 row.** Add that the migration shape he chose on 9 Dec copied the sets "for the tranche tip and main" [R build-design-decisions-09dec.md:25]. "No `main` line" removes something that choice kept. Also add the owner's "Decision" of 20 Nov behind the urgent fix [R urgent-fix.md:7].
8. **The five files report 16 read in part** (notice-reaches, who-is-told, restart-fixes, accounts, record-overflow). I read them in full. New from them: items 12, 21 and conflict B (who-is-told), and two of the points under item 46 (accounts, notice-reaches). restart-fixes and record-overflow add nothing beyond reports 15 and 16.
9. **Rule 3.2.** The rule's own words are not quoted there: "caution is a cost, paid only against a measured failure or your word" [R design/06d-changing-the-process.md:16; conservative-fold.md:62]. It bears on every safeguard the plan adds, not only on gates.
10. **Report 15, list 5c.** It says `GET /stats` is "called for by no decision or text I found" [R 15:179]. The 9 Dec build order has "metrics built in for analysis on request" [R build-design-decisions-09dec.md:68-69].

---

## 4. Files read in full

Every file below was read whole. None could not be read.

**Decisions** (49 from the brief's list, plus the five report 16 read in part). All are in `process/decisions/`.

| File | Lines | Touches the store | New items |
|---|---|---|---|
| README.md | 39 | no (change rules) | 1 |
| arch-reading.md | 29 | yes | 1 |
| check-refuses.md | 41 | yes | 1 |
| checks-inventory.md | 29 | no | 0 |
| classifier.md | 86 | no | 0 |
| cleanup.md | 17 | yes | 2 |
| codex.md | 10 | no | 0 |
| conservative-fold.md | 72 | yes | 2 |
| conversion-purpose.md | 41 | yes (blocks; covered by Doc requirement 5) | 0 |
| depth-limit.md | 48 | yes | 2 |
| discipline-gate.md | 31 | yes (handover cap) | 2 |
| doc-writer.md | 38 | yes | 1 |
| fold-experiment.md | 24 | no | 0 |
| gh-first.md | 17 | no | 0 |
| github-limits.md | 44 | yes (pool) | 1 |
| job-branch.md | 14 | no | 0 |
| job-commands.md | 45 | yes | 2 |
| job-commit.md | 25 | yes | 1 |
| job-tests.md | 71 | yes | 2 |
| lane-entry.md | 14 | yes | 1 |
| marked-words.md | 31 | yes (stop note; change rule) | 1 |
| no-history.md | 16 | no (change rule) | 1 |
| notify-reads.md | 39 | yes | 1 |
| onboarding.md | 56 | no (change rule) | 1 |
| owner-clarity.md | 31 | no (covered by report 16's rule 3.16) | 0 |
| owner-no-edits.md | 41 | no (change rule) | 1 |
| process-archive.md | 16 | no | 0 |
| process-reads.md | 12 | no | 0 |
| process-start.md | 32 | yes | 1 |
| reading-model.md | 56 | no | 0 |
| reading-values.md | 47 | yes ("refuses nothing for size") | 1 |
| records-check.md | 31 | no (change rule) | 1 |
| refresh.md | 24 | yes (handover, wakes) | 1 |
| refused-act.md | 32 | yes | 1 |
| release.md | 40 | no | 0 |
| role-reads.md | 32 | no | 0 |
| round.md | 52 | yes | 2 |
| session-names.md | 25 | yes | 1 |
| smaller-readings.md | 14 | no | 0 |
| standard-reading.md | 67 | yes | 3 |
| terms.md | 7 | no | 0 |
| tool-tests-run.md | 16 | no (change rule) | 1 |
| tranche-ends.md | 39 | yes | 1 |
| tranche-opens.md | 73 | yes | 2 |
| urgent-fix.md | 7 | yes | 1 |
| version-warning.md | 27 | yes (version refusal) | 2 |
| walks.md | 28 | no | 0 |
| worker-platform.md | 38 | no | 0 |
| workers.md | 25 | no | 0 |
| record-overflow.md | 16 | yes | 0 |
| restart-fixes.md | 33 | yes | 0 |
| accounts.md | 42 | yes | 1 |
| notice-reaches.md | 91 | yes | 2 |
| who-is-told.md | 216 | yes | 3 |

**Build texts** (all in `build/`).

| File | Lines | Touches the store | New items |
|---|---|---|---|
| 01-the-tool-and-the-required-run.md | 112 | yes | 3 |
| 01b-the-commands.md | 70 | yes | 7 |
| 02-the-forms.md | 127 | yes (where his decisions are kept) | 1 |
| 02b-the-comment-and-the-listing.md | 129 | no | 0 |
| 02c-the-coding-standard.md | 93 | yes | 3 |
| 03-the-walks.md | 74 | yes (round and waiting-work records; covered by report 15) | 0 |
| 03b-areas-and-the-walks.md | 74 | yes | 1 |
| 03c-to-try-first.md | 20 | no | 0 |
| 04-the-trial.md | 141 | no (change rule; it has no stage for the store) | 1 |
| 05b-pull-request-comments.md | 61 | yes | 4 |
| 05c-the-means.md | 18 | yes | 1 |
| 07-the-governing-documents.md | 121 | yes (handover cap; change rules) | 1 |

**Research** (all in `process/research/`).

| File | Lines | Touches the store | New items |
|---|---|---|---|
| load-bearing-07dec.md | 66 | yes | 3 |
| build-design-decisions-09dec.md | 125 | yes | 5 |
| store-check-09dec.md | 80 | yes | 1 |
| admin-tool-design-30nov.md | 244 | yes | 8 |

Also read in full: reports 14 (344 lines), 15 (239) and 16 (350). Counts are of the citations in sections 1 to 3; an item citing several files is counted in each.

---

## 5. What "totality" now covers, and what it does not

**Read in full by at least one worker:**
- the register, all 23 design files, all 9 starting texts and the owner's Doc (report 16);
- all 68 decision subject files and the folder's README (20 by report 16, the rest by this report);
- all 16 build texts (4 by report 16, 12 by this report);
- CLAUDE.md, as loaded into this session;
- the four research notes named in the brief.

**Not read in full by any worker, as far as reports 12 to 17 say:**
1. **His earlier design decisions, not yet migrated.** They "are kept as his typed words in the process3 repository, under `process4/owner_words/`" [R decisions/README.md:35-37]. One file there holds his 14 November notice session [R who-is-told.md:130-131]. `process/research/uses-metadata-25nov/design.md` section 6 holds "all his words of that day" [R who-is-told.md:118-119]. This is the largest remaining gap in his own words.
2. **The research folder.** It has about 190 entries; only the four above and parts of `store-cleanup-13dec/` were read in full. Unread notes the decisions lean on for store matters include `notice-reasons-store-10dec.md`, `pacer-overcaution-11dec.md`, `store-stalls-09dec.md`, `import-scale-02dec.md`, `build-plan-implementation-plan-06dec.md`, `build-management-audit-07dec.md`, `uses-and-notices-07dec.md`, `notify-run-cost-12dec.md`, `ready-job-notices-12dec.md`, `why-told-12dec.md`, `control-panel-01dec.md`, `cloudflare-account-check-30nov.md` and the `notice-redesign-13dec/` folder. Research is background, not governing text, but it holds his unmarked words.
3. **Reports 07, 09, 10 and 11** of the cleanup folder: report 15 says it did not read 07 or 10 in full; I read none of them. Reports 12 and 13 I read only in the parts named at the top.
4. **Tool and service code.** Not read line by line by anyone: `tool/lib/commands.mjs`, `jobevents.mjs`, `migrate.mjs`, `compare.mjs`, `noticestore.mjs`, `usesread.mjs`, `service/src/reducer.mjs` and `worker.js` [R 15:234]. I read only a few lines of `walk.mjs`, `commands.mjs`, `spool.mjs` and `transition.mjs`. Not known to be read: `shims/`, the workflow files, `service/wrangler.toml`.
5. **Other files of the process.** `process/decisions-index.md` beyond lines 7-74, `process/budgets.json`, `process/reading-sets.json`, `process/governing-map.json`, `process/areas/`, `process/lanes/`, and the `measurement/` folder.
6. **civicsmith's side.** Its own approvals, its coordinator's record of his decisions on the product, its process config and its role texts are in its repository and cannot be read from here. Whether its approvals cover the acts the plan gives its roles is [U], as report 16 says.
7. **His pages and Docs on claude.ai** other than the one Doc report 16 read, and his unrecorded words in session transcripts.
8. **Whether three things happened** is [U]: his word that the uses migration "went well" [R build-design-decisions-09dec.md:38]; whether option B's "done" was reached; whether trial B of 7 Dec was run.

**Files:** `/tmp/claude-0/s/370817698961/scratchpad/reports/14-review-of-store-plan.md`, `/tmp/claude-0/s/370817698961/scratchpad/reports/15-admin-tool-coverage-audit.md`, `/tmp/claude-0/s/370817698961/scratchpad/reports/16-whole-process-sweep.md`, `/home/user/process4/process/decisions/` (all files), `/home/user/process4/build/` (the 12 named), `/home/user/process4/process/research/load-bearing-07dec.md`, `/home/user/process4/process/research/build-design-decisions-09dec.md`, `/home/user/process4/process/research/admin-tool-design-30nov.md`, `/home/user/process4/process/research/store-check-09dec.md`, `/home/user/process4/process/research/store-cleanup-13dec/13-store-target-and-migration.md` (lines 50-128, 204-216), `/home/user/process4/starting_texts/root.md`, `/home/user/process4/design/06c-the-tool.md`, `/home/user/process4/design/04c-root-and-the-watcher.md`, `/home/user/process4/design/03-tranches-walks-and-releases.md`.
