# Whole-process sweep: every Process4 requirement against the corrected store plan (reports 12, 13 as corrected by 14)

Nothing was edited, committed, deployed or sent to any service. Marks: **[R file:line]** read, **[I]** inferred, **[U]** unknown. "The plan" means reports 12 and 13 as corrected by 14.

## 0. Headline and coverage

**The corrected plan does not yet meet every requirement.** I found 17 places where it breaks or omits a requirement, and 13 requirement-against-requirement conflicts only the owner can settle. The five most serious, none of which is in reports 12, 13 or 14:

1. **The watcher is never moved to a new tool version**, by design [R design/04c:13; root.md:33]. At cut-over it still runs the old tool and still writes its handover; an un-refreshed ROOT writes the wakes record hourly. Report 14's always-served set is read routes only [R 14:213], so those writes are refused. Report 13's precondition "every session of the product is on the new tool" [R 13:206] cannot hold for the watcher.
2. **Re-running notify on a finished merge is a required act**: "ARCH re-sends its notice" [R design/04:42]; "`notify` its merge again" [R arch.md:19]. The plan has notify refuse a merge whose done mark is set [R 14:180] and deletes the "before" rows at that mark [R 14:133].
3. **There is no `main` line** [R 13:86], yet a dropped tranche puts back "that module's uses set" from main [R design/03b:24; build/01b:55], and an urgent fix is a tranche built from main [R design/03b:40-41].
4. **Only the owner sets and lifts the stop** [R PDF p6 req 26; design/06d:21]. The plan writes "Stop" and "lift" as its own steps [R 13:187; 14:308, 315, 321]. Report 14's first 24 hours stopped also collides with "none of it may materially slow civicsmith's development" [R build-plan-redesign.md:96].
5. **Nothing in 12, 13 or 14 covers the rules for making the change**: the register, the governing texts and starting texts that name the affected commands, who may act on civicsmith's store, the number of version moves, account switches, the trial on process3-probes.

**What I read, honestly stated:**

| Source | Read how | Examined | Do not touch the store |
|---|---|---|---|
| (a) Register | in full | 31 requirements + 4 checklist steps | 5: R5.4, R5.5, R7.2, R8.1, R11.1 |
| (b) Design | all 23 files in full | 73 sections | 32: 00 §1-5; 01b §1-2; 02 §1-2; 03b §6, §8; 04b §2; 05 §2, §6; 05b §5; 05c §3-4; 06 §1, §4, §6; 06b §2; 07 §2; 07b §3-5; 08 §2-3; 09 §2-3; 10 §1, §2, §6 |
| (c) Decisions | 68 subject files (index lines 7-74 [R decisions-index.md:7-74]; the brief said 74). 20 in full; notice-reaches, who-is-told, restart-fixes, accounts, record-overflow in part; **the other 43 only by the first ~520 characters of the rule plus every line matching store keywords** | 68 | 20: marked-words, terms, codex, reading-values, role-reads, smaller-readings, release, job-branch, walks, cleanup, process-reads, process-archive, refused-act, classifier, gh-first, fold-experiment, checks-inventory, standard-reading, worker-platform, conservative-fold |
| (d) Build texts | README, 02d, 05, 06 in full; **01, 01b, 02, 02b, 02c, 03, 03b, 03c, 04, 05b, 05c, 07 only by store-keyword lines** | 15 texts | 02, 02b, 03, 03b, 03c, 04, 07 (by keyword search only) |
| (e) Starting texts | all 9 in full | 73 rules + every acts list | lane.md and walking-session.md beyond `state read/write` and `brief` |
| (f) Owner's Doc | all 18 pages | 46 requirements, 5 model points, the table, the steps, telling, measuring | 13, 16, 17, 30 |

The 43 decision files and 12 build texts read by keyword are a real limit on this sweep. A rule there that depends on the store without using any store word would be missed.

---

## 1. Requirements table

Verdicts: **MET**; **MET-CHG** (met with a visible change); **NOT MET**; **NOT ADDR** (not addressed); **CONFLICT** (see section 2).

### 1A. The owner's Doc (9 Dec), all 46 [R PDF p4-8]

| # | Requirement, briefly | Needs from the store | What the plan does | Verdict |
|---|---|---|---|---|
| 1 | "its check refuses a use of a later one" | module order; order-fault rows; `check` reads the whole set [R 12:424] | order kept; order-fault rows kept as a kind [R 13:80]; wildcard rows left neutral [R 14:154] | MET [I]; `check` on the new tables is unverified [R 12:479] |
| 2 | plan "never stores"; settled when six hold, incl. "a passing test run is recorded at the module's current code" | module state, last pass, open notices, flaws, open job; under 200 ms | state rows stay; ended jobs stay (pull request 12 dropped [R 14:182]) | MET now. NOT ADDR for when jobs must leave: the state does not fit at about 3 times today's jobs [R 13:227] |
| 3 | frozen until the next round | frontier, round | unchanged | MET |
| 4 | ordered purposes; tool moves on | plan, charter | a re-sent `plan.set` resets the purpose to 0 today [R 12:294]; fixed by row-level idempotency [R 14:179] | MET with that fix |
| 5 | convert-only purpose still hands out a blocked conversion's provider fix | blocks on open jobs | same | MET |
| 6 | ARCH opens tranches and rounds | round record, `round open` stamp | round record stays whole at 122 KB [R 13:120] | MET; see D-04§4 below |
| 7 | third failed run, or handed back twice | fail count; block count | reconcile re-sends `job.blocked` and would count a second block [R 12:291]; fix listed [R 14:179] | MET with that fix |
| 8-10 | slots; order; refill after merge | open jobs, sessions, slot note | unchanged | MET |
| 11 | "Nothing is stranded" | true owed-notice list | 104 notices owed since 2-4 Dec [R 12:12]; plan says only "decide the 104 owed" [R 14:115] | NOT ADDR: no rule for which are run and which cleared |
| 12 | related tests for a told job | reasons and places | reasons moved to a table as they are [R 14:244] | MET. MET-CHG later if text is dropped: places as now, not as at the merge [R 12:437] |
| 13 | branch takes in newest code | none | — | no store |
| 14 | required check reads pass or fail | stored run + GitHub mark | unchanged | MET |
| 15 | "A pass still stands when only the process version changed" | test records and branch lines survive each move and the cut-over | branch lines backfilled and digested [R 13:185; 14:223] | NOT ADDR: no check that every ready job's pass still stands after each version move and the cut-over |
| 16 | "No other tests, gates or reviews" | — | see 3.1 | applies to the change |
| 17 | only ARCH merges | none | — | no store |
| 18 | merge waits; "the tool says what it waits for" | providers at the tip and at the job's head [R design/02:116]; `/merge-queue` `uses_known` [R 12:136] | the `uses_index` map leaves the state [R 13:124]; views "no SQL on the state" [R 13:162] | NOT ADDR: where the view gets providers afterwards is not said |
| 19 | merge only on a pass after every notice | notice count per job; run records | notices lost on restore fixed [R 14:189-191] | MET with that fix |
| 20 | order that keeps re-testing to a minimum | — | unchanged (register R8.4 is a partial gap) | unchanged; see conflict 2 |
| 21 | merging goes on while a notice is worked out | replaced rows until notify | `-pr` rows [R 14:133] | MET with that fix |
| 22 | drop "runs no tests and sends no notice" | main's uses sets | "No `main` line"; refill from code [R 13:86] | NOT MET as designed, or MET-CHG at 15-20 s a changed module [R 13:213] |
| 23 | told only when the used part changed; "a missed use is fixed in the uses records" | exact rows by provider and item | candidates by `root`, rules stay in the tool [R 13:85]; told sets of about 30 merges compared [R 14:222] | MET if that proof passes. Unproven |
| 24 | a conversion's merge tells no one | merge kind | conversion's replaced set released at merge [R 12:431] | MET |
| 25 | "nothing is told twice" | notify-done mark; keys | mark kept for good; keys through the tranche [R 14:180-181] | MET for accidental re-runs. NOT MET for the required re-send (finding 2) |
| 26 | "Only you set and lift it" | stop record | plan's own "Stop" and "lift" steps | NOT MET as worded |
| 27 | scheduled stop at a round's or purpose's end | standing notes | unchanged | MET; and the least disruptive way to time the cut-over |
| 28 | a version move never changes running or stopped | stop record untouched by any move or mode switch | not stated | NOT ADDR: say so, and test it |
| 29 | version move "only on your one instruction and loses no work" | — | "products move by version move" [R 13:186]; number of moves not counted | NOT ADDR |
| 30 | only his typing counts | none | — | no store |
| 31 | "every read and write of the data store goes through the tool" | — | census, `/admin/switch`, `/uses/retire`, `/stats` by hand [R 12:151; 13:246] | NOT ADDR: each admin act needs a tool command and a named role |
| 32 | a refusal "says why" | — | mode-2 refusal gives the reason [R 13:203; 14:213] | MET, except finding 1 |
| 33 | "One act gives exactly one fact … ordered by counts" | sequence | uses facts folded into the merge fact [R 13:34]; counter [R 14:175] | MET with that fix |
| 34 | replay from the last saved state; cut only there | saved state + facts after it | R2 saved state, then cut [R 13:41-43]; items carried in the fact [R 14:191] | MET-CHG, unproven. Report 13 saves at `round.advanced` [R 13:44], a kind no tool sends [R 12:81] |
| 35 | "Nothing routinely compares … nothing repairs one from the other" | — | reconcile limited to open pull requests, with a permanent marker [R 12:419; 14:286] | CONFLICT 3 |
| 36 | uses "generated once and read a piece at a time" | — | paged reads; refill only after loss | MET |
| 37 | filled before read; code-derived data rebuilt; facts "restored from the data store's own backup" | a backup | R2 at round end and daily, plus the platform's recovery point; no five-minute tails [R 14:202] | MET-CHG, unproven; three gaps in section 4 (G7, G8, G9) |
| 38 | GitHub limits; one allowance, paced to load | leases, pool, live fleet | unchanged; leases and `/statuses` always served [R 14:213] | MET. `/write-pool` is not in the always-served set [I] |
| 39 | "the store work must not materially slow civicsmith" | — | stops of 24 hours and of 30-60 minutes | CONFLICT 8 |
| 40 | prototypes "claim only what they cover" | — | see 3.4 | applies to the change |
| 41 | one way back; dead job replaced from its branch | roles, handovers, round, open jobs | records table unchanged; branch lines by pushing again [R 14:194] | MET |
| 42-44 | dashboard; each open job's progress | views | unchanged | MET |
| 45 | "what runs next, what depends on what, what happened, why a module came back" | history | `why` kept; `happened` limited to open jobs and this round [R 12:407]; `told` loses its place strings [R 14:160]; `--asof` gone | MET-CHG: he must be told `happened` shrinks |
| 46 | account after each round; report at tranche end | round figures | previous round window kept [R 14:286] | Round: MET. Report: see conflict 12 |
| Model | "no single record grows without bound" [R PDF p9] | — | waiting-work split deferred [R 14:161]; round stays whole | NOT ADDR |
| Model | "The tool never reads it back" (pass or fail on GitHub) [R PDF p11] | — | import and reconcile read test records back [R build/01b:68] | CONFLICT 3 |
| p17 | "Measuring itself" | past notices, responses, interface changes | none kept; 14 says store none [R 14:285] | CONFLICT 2 |

### 1B. The register [R process/requirements-register.md]

| Id | Requirement | Store dependence | Verdict |
|---|---|---|---|
| R1.1 | "a `REDUCER_VERSION` bump refolds the whole log" (line 15) | the whole log | CONFLICT 1: the plan forbids the refold [R 14:36] |
| R1.2 | "Replays are idempotent" (16) | keys, hashes | MET with 14's 4.3; reword |
| R1.3 | "A refold can reconstruct all state" (17) | the log | CONFLICT 1: becomes "restored from the backup" |
| R2.1, R2.2 | import documented; "re-runnable/idempotent; a changed fact 409s with 'run reconcile'" (21-27) | every key; every job row | NOT ADDR: no test that a second import after keys are pruned changes nothing |
| R2.3 | time order; writer key (28) | privileged `at`; sequence | NOT ADDR: no report mentions the two keys |
| R2.4 | anomalies after import (30) | sessions | unchanged |
| R3.1 | "no split-brain" cut-over (34-37) | every session on one form | NOT MET for the watcher (finding 1) |
| R4.1-R4.5 | dashboard under a stop; slot; feeds; round counts (40-55) | stop, standing notes, ended jobs since `round.since` | MET (jobs stay) |
| R5.1-R5.3 | halt, resume, purposes, slots (58-92) | records; plan | MET |
| R6.1, R6.2 | plan gating; commands reachable (110-115) | plan, charter | MET |
| R6.3 | "a `/admin/rebuild` refold preserves them (they are in the event log)" (116-118) | the log | CONFLICT 1: `/admin/rebuild` is refused [R 14:35]; reword |
| R7.1 | converted state after a drop (121-126) | `tranche.dropped`, converted time | MET [I] |
| R8.2, R8.3 | related tests; passes reused (134-135) | reasons; run records | MET |
| R8.4 | "The owner wants this measured at the refactor round" (136-138) | run and notice history through that round | CONFLICT 2 |
| R9.1 | `sessions --from` (141) | session rows | MET; the idempotency fix must keep "retires a session by its id alone" [R restart-fixes.md:18] |
| R10.1 | "REDUCER_VERSION 5→6 (refold…)" (146-152) | — | wording stale after the plan |
| Checklist 4 | "Read the live dashboard and confirm running/stop, slots, plan, focus and roles are correct before lifting any stop" (177-178) | — | NOT ADDR: 13's "smoke test" is unspecified; 14's 6.3 checks uses only |

### 1C. Design rules that add something beyond the Doc

| Id | Rule | Verdict |
|---|---|---|
| D-06c§5 | "refuses no work for size, and holds none of the checks that could stop work" [R design/06c:10] | NOT ADDR: fact bodies capped at 8 KB [R 13:26]; interface records over 200 KB "not stored" [R 13:97]. The plan must show no legitimate fact or push is refused |
| D-06c§5 | "listing its places outside the coding standard" [R design/06c:9]; "the place stays listed until then" [R design/02:107] | CONFLICT 6 if wildcard rows go |
| D-06c§5 | "It stays under half its size limit" [R design/06c:12] | NOT ADDR how it is held afterwards; conflict 11 |
| D-04§4 | "Each record is kept under the single-text maximum, as a rule" [R design/04:31] | NOT MET today (round 122 KB, waiting-work 191 KB [R 12:110-111]) and deferred. ARCH reads waiting work at every start [R arch.md:9] |
| D-04§4 | "The owner's decisions are not kept here" [R design/04:27] | conflict 13 (`p4 words`, 14 entries) |
| D-04§4 | running records "never build up as files or commits in a repository" [R design/04:10] | MET: 14 rejects writing tallies to GitHub [R 14:286] |
| D-04§10 | "ARCH re-sends its notice" [R design/04:42] | NOT MET (finding 2) |
| D-02§10 r6 | interface record "one side only where that version made it; else both are worked out afresh" [R design/02e:31] | MET (`means_version`, `reader` columns [R 13:93]). After each tool version, both sides are read afresh; cost not stated |
| D-02b§9 | mechanical edit: one merge "covering every affected module" [R design/02b:16] | NOT ADDR: a many-module swap in one transaction was never measured |
| D-02§7 | module-list change: split, rename, moved item [R design/02:109] | NOT ADDR: module ids and names in the new tables under a rename or split |
| D-03§3 | walk areas "from the modules changed and notices since the last clean walk" [R design/03:16] | NOT ADDR: `walk areas` reads the round record, waiting-work notice entries and every module's providers [R tool/lib/walk.mjs:141-149]. Report 12's inventory omits it. If notices leave waiting work, the areas shrink silently |
| D-03b§5 | drop "clears the round and waiting-work records" [R design/03b:24] | NOT ADDR: notices, reasons, `-pr` rows and branch lines at a drop |
| D-03b§7 | urgent fix "built as its own tranche from the main branch" [R design/03b:41] | NOT MET without a `main` line |
| D-04c§6 | ROOT and the watcher "are not refreshed for a version move" [R design/04c:13] | NOT MET (finding 1) |
| D-06e§8 | import "runs on the fresh ROOT's start where the store is configured and empty" [R design/06e:14] | NOT ADDR: after a loss, ROOT would import from GitHub into a store awaiting a restore |
| D-06§3 | pool "run by the tool in the store"; fixed shares "Where the store does not answer" [R design/06:17] | MET; migration steps must stay under the 2-second lease wait [R 12:128] |

### 1D. Decisions and texts that add something

| Id | Rule | Verdict |
|---|---|---|
| build-plan 5 | "A surgical, bounded versioning window is a first-class part of the interface" [R build-plan-redesign.md:85-87] | conflict 5 |
| build-plan 6 | "a reducer deployed only after civicsmith's log refolds to the same state" [R :96-97] | CONFLICT 1 |
| build-plan 6 | "A trimmed copy of civicsmith's log … is kept in Process4's tests" [R :94-95] | MET (compat-civicsmith kept [R 13:230]) |
| build-plan 6 | "a simulator in the tool's own tests … driving the real tool and reducer" [R :92-93] | NOT ADDR: not extended to cut, restore and mode switch |
| build-plan 7 | "a two-way check before anything is deleted; a write-back way back"; "only a check of every module allows the deletion" [R :107-110] | Check: MET by 14's 6.3. Way back: "There is no rollback after the lift" [R 14:215-218] departs; the only way back is the refill from code |
| build-plan 7 | "run on specific modules rather than all modules" (9 Dec) [R :160-163] | MET (`--modules` [R 13:212]) |
| admin-tool | "an R2 bucket for transient, cleanable state … aged out by lifecycle rules" [R admin-tool.md:11-12] | NOT ADDR: no lifecycle rule for old saved states |
| admin-tool | "the owed-notice ledger"; "what did not happen" report [R :7, :21] | MET (`owed`, `anomalies` kept [R 12:412]); `ledger` is proposed for removal [R 12:412] and is a decided function. Left to the other worker |
| store-go-ahead A1 | "minimal footprint, the object hibernating when idle" [R store-go-ahead.md:8-9] | NOT ADDR: alarm chains keep the object awake; cost given only in part [R 13:53, 196] |
| store-go-ahead A2 | "proven locally with workerd and then once against real Cloudflare, the real check trialled on **process3-probes**" [R :11-12] | NOT ADDR: 14 says "a scratch production object" [R 14:339], not this |
| uses-records | "stop storing takes-in records" (9 Dec) [R uses-records.md:24] | MET [I]: 13's row has no takes-in; say so and test it |
| notice-reaches 6 | "keep a notice's reasons in the store … the comments stay as the way back" [R notice-reaches.md:25-28, 83] | MET while the table is as-is; conflict 9 for the later step |
| build/05b | job block entries point at a set by digest [R build/05b:17, 26] | NOT ADDR: open jobs' pointers must still resolve after the reasons move |
| pacer | "Grants survive a restart" [R pacer.md:15] | MET. After a restore, grants of the last hour are lost [I]; say so |
| root.md | "`p4 reconcile` where the store and GitHub diverge" [R root.md:25] | CONFLICT 3 |
| arch.md | acts `uses` (`migrate`, `verify`), `reconcile`, `state export` [R arch.md:12] | NOT ADDR: text changes; see 3.9 |
| watcher.md | "`p4 state write` for your handover record" [R watcher.md:13] | NOT MET (finding 1) |
| coordinator.md | "take each live-state fact from a fresh tool reading (`p4 statuses`/`dashboard`/`ask`)" [R coordinator.md:12] | MET |
| job.md | `uses`, `check`, `related`, `listing` [R job.md:13] | MET if 14's 6.3 passes; `check` and `uses` are whole-set readers [R 12:424] |

---

## 2. Conflicts between two of the owner's own requirements

Each must be shown to him. Under his own rule, "His latest statement replaces any earlier one, without a question to him" [R design/01b:47]. The 13 Dec record names what it replaces: the log in `admin-tool.md` and items 5 "kept" and 6 "the log rebuilds" [R store-use.md:24-25]. Everything else below is not named there.

**1. The store rule against "the log refolds".**
- 13 Dec: "Its log holds only facts of acts and is cut at each saved state" [R store-use.md:4-5].
- 7 Dec: "Decision: B; pause in an outage; keep the trimmed copy All of this, but only if this won't materially slow down civicsmith development" [R build-plan-redesign.md:138-140]; PROCESS wrote his condition as "a reducer deployed only after civicsmith's log refolds to the same state" [R :96-97]. Register R1.1, R1.3, R6.3 promise the refold.
- Why both cannot hold: after the strip a whole-log refold is an outage or a silent wipe [R 14:34-36], and a refold does not reproduce today's state anyway [R 14:40-41].
- Options: (a) replace the refold condition with "each change to stored data is a numbered migration, proven on a copy of civicsmith's tables before deploy"; (b) keep the log.
- If he does nothing: the plan breaks a written condition of his.
- Recommend (a), with the register reworded in the same change.

**2. "Measuring itself" against "kept only while a function reads it".**
- Doc, 9 Dec: "Through every build it gathers reasonable measures of four things … These accumulate as real-world evidence" [R PDF p17]. Register: "The owner wants this measured at the refactor round" [R register:137-138].
- Doc, same page 9: "A store record is kept only while a tool function reads it"; a notice is kept "until the told module passes after it" [R PDF p9, p13].
- Why: no code reads measures today [R 12:194], so the rule deletes the facts the measures need.
- Options: (a) no measures (14's choice [R 14:285]); (b) small counts made at the act, kept for the tranche, read by one new report; (c) keep handled notices to the tranche's end.
- What follows: (a) drops a section of his Doc and R8.4; (b) is a second figure, which the Doc's "calculated when read" wording does not quite allow [R 12:398]; (c) keeps megabytes, not gigabytes [I].
- If he does nothing: the refactor round cannot be measured from the store.
- Recommend (b). Report 14 marks this as his call but recommends (a); it must not be settled silently.

**3. "Nothing repairs one from the other" against reconcile and import.**
- Doc: "Nothing routinely compares the data store with GitHub, and nothing repairs one from the other" (req 35); "The tool never reads it back" [R PDF p7, p11].
- 2 Dec: ROOT fills the store with `p4 state import` "(re-runnable; `p4 reconcile` where the store and GitHub diverge)" [R state-bring-up.md:5-7]; 7 Dec: "`reconcile` a read-only check plus explicit corrections" [R build-plan-redesign.md:93-94]; ROOT's text names it [R root.md:25].
- Why: reconcile repairs from GitHub and reads every job ever; report 13's restore leans on it [R 13:50].
- Options: (a) import at bring-up only, reconcile removed, restore from the backup alone; (b) reconcile kept as disaster recovery, with a permanent row per ended pull request; (c) reconcile for open pull requests only.
- What follows: (a) needs a proven backup first, and facts since the last saved state are lost; (b) keeps about 40 KB for good [R 14:178].
- If he does nothing: (b) stands and requirement 35 is met only by reading "routinely" narrowly.
- Recommend (c) with (b)'s rows now, (a) once a restore has been shown.

**4. The backup against "nothing is kept twice".**
- Doc req 37: facts "are restored from the data store's own backup". 30 Nov: "The admin tool's use of R2 will include transient state that can, after a point, be cleaned out" [R admin-tool.md:70-71].
- 13 Dec: "Nothing is kept twice" [R store-use.md:4].
- Why: a backup is a second copy.
- Options: (a) one saved state in R2 at each round end and daily, older ones aged out, plus the platform's recovery point; (b) the platform's recovery point alone (production behaviour unknown [R 13:55]); (c) none.
- If he does nothing: there is no backup today [R 12:251] and requirement 37 is unmet.
- Recommend (a). He must also say what loss is acceptable: up to a day of facts under (a) [I].

**5. The versioning window against "history that matters lives in GitHub".**
- 6 Dec, "(3) agreed": "A surgical, bounded versioning window … answers exactly the change-questions the build process needs (why a module re-entered the plan, what moved since the last round, what a merge told whom)" [R build-plan-redesign.md:85-87, 133].
- 13 Dec: "History that matters lives in GitHub" [R store-use.md:6]. Also 6 Dec: "transient data does not belong in GitHub" [R :62], and running records "never build up as files or commits" [R design/04:10].
- Why: the window is history in the store; the two GitHub texts leave it no other home.
- Options: (a) keep the window, bounded, because `ask why/moved/told` read it; (b) drop it.
- What follows: (a) keeps about 0.6 MB once the place strings go [I from 12:87-93]; (b) removes three answers of requirement 45.
- Recommend (a), and that he confirm "a tool function reads it" covers the `ask` answers.

**6. "Every reference means every reference" against deleting wildcard rows.**
- 25 Nov: "Every reference means every reference, not every reference except a bounch of others" [R who-is-told.md:121]. Design: the uses set lists "its places outside the coding standard" [R design/06c:9].
- 13 Dec, unmarked: "Wildcard rows are deleted, not kept, right?" [R 09-side-chat-summary.md:7].
- Why: a wildcard row is a recorded place; deleting it removes it from the set the design says lists it. `check`, the conversion report, `uses` and `uses verify` rebuild the file from all rows [R 12:424].
- Options: (a) keep them (schema neutral, as 14 says); (b) delete only a converted module's and print places from the code; (c) delete all.
- If he does nothing: (a). About 68 MB stays [R 09:66].
- Recommend (a) now; (b) needs his marked decision and a design edit.

**7. "No new test, gate, review or stop" against what the plan adds.**
- "A change must not add a new test, gate, review or stop" [R design/06d:15].
- The plan adds: a refusal of every old-tool request in mode 2 [R 14:213]; notify refusing a done merge [R 14:180]; a stop where a module has no head row [R 14:151]; a refused swap on a stale branch [R 14:128].
- Precedent in his words, 9 Dec: "Yes, the system should not run on an un-migrated system." [R build-plan-redesign.md:150].
- Options: (a) he confirms each as a correction, not a gate; (b) no refusal, old tools served from old tables. Under (b) an old-tool notify tells a wrong set [R 14:212].
- Recommend (a), named one by one on his page. The stale-branch re-read and the missing-head stop exist today [R 14:127, 151].

**8. "Must not materially slow civicsmith" against the stops.**
- 7 Dec: "only if this won't materially slow down civicsmith development" [R build-plan-redesign.md:139-140]; Doc req 39.
- The store is at 9.21 GB of 10 [R 12:8]; 14's first 24 hours begin "Stop development" [R 14:109]; the cut-over is 30-60 minutes stopped [R 13:187].
- Options: (a) the first steps run while development runs, holding only notify; (b) his stop for a stated number of hours; (c) the cut-over at a round's end by his scheduled stop.
- If he does nothing: the store fills; near the limit only DELETE works [R 14:57].
- Recommend (a) plus (c), with the stopped time stated before he decides. Every stop is his own instruction to civicsmith's coordinator.

**9. Notice reasons: three texts.**
- Doc: a notice is what "The tool works … out" [R PDF p4], yet the table keeps in the store "where in its code" [R PDF p12].
- 10 Dec: "Decision: keep a notice's reasons in the store, not in GitHub comments" [R notice-reaches.md:83].
- 13 Dec: "what the tool works out from the code is rebuilt from the code … no spare copy" [R store-use.md:5-6]. The text is 2.55 GB [R 12:9].
- Options: (a) a table as it is, with real deletes; (b) items only, places worked out when opened; (c) a size cap.
- Recommend (a) now. (b) only on his decision, after the related tests are shown equal [R 12:480].

**10. Re-sending a notice against deleting the "before" rows once sent.**
- Design: "ARCH re-sends its notice" [R design/04:42]; ARCH's rule 2 [R arch.md:19].
- Doc: "Replaced uses/interface deleted once that merge's notices are sent" [R PDF p10].
- Options: (a) a re-send works both sides out from git at the merge commit and its parent; (b) keep the before rows until every told module has passed; (c) drop the re-send.
- What follows: (a) costs reader time per module, on a rare path; (c) needs his decision and a design edit.
- Recommend (a). How a re-send works today after `notify.done` is [U].

**11. "Stays under half its size limit" against "refuses no work for size".**
- [R design/06c:12] against [R design/06c:10].
- Why: nothing may refuse a write for size, so nothing can enforce the half.
- Options: (a) a size figure on the dashboard and in `/stats`, and a process fault to PROCESS when it passes a mark; (b) a refusal.
- Recommend (a). He should know nothing enforces the figure.

**12. The tranche report "only from what git and GitHub already hold" against answering notices in the store.**
- [R design/03b:26] against 11 Dec: "Decision: answer a notice in the store, with a GitHub job only where the module's tests fail" [R notice-reaches.md:84-85], "nothing is written on GitHub" [R :34].
- Why: work answered in the store leaves no trace in GitHub, and the store deletes it when handled.
- Options: (a) the report says so and counts only jobs; (b) one count per tranche kept in the store; (c) the report may read the store.
- Recommend (c) with (b). It is the same question as conflict 2.

**13. Hand-written records and the owner's words in the store.**
- Doc: "GitHub holds what is written by hand" [R PDF p4]. Design: handover, roles, lanes, wakes and standing notes are records of the shared state [R design/04:15-24]; "The owner's decisions are not kept here" [R design/04:27]; yet `p4 words` "records the owner's exact words" [R build/01b:68].
- Options: records stay (40 KB [R 12:446]); `words` kept, capped or dropped.
- Recommend: the records stay; `words` unchanged until he says.

**Keep out of this plan unless he marks it:** his unmarked 13 Dec position "going forward the standard is to be enforced on new code" [R 09:22] conflicts with "never refused" [R design/02:93] and with the no-new-gate rule. It is not a store matter.

---

## 3. Requirements about the change itself

| # | Rule | The plan must contain | In 12, 13, 14? |
|---|---|---|---|
| 3.1 | No new test, gate, review or stop [R design/06d:15] | each added refusal listed and put to him (conflict 7) | No |
| 3.2 | "No change" always among the options; changes considered "together as a group" [R design/06d:11, 16; process.md:24] | what happens if nothing is done; one grouped entry with the notice redesign and the wildcard question | Partly: 14 lists what waits on a decision [R 14:249-255] |
| 3.3 | Verification discipline: verify "on the real paths", a test per requirement, register kept "in the same step" [R verification.md:3-8; register:6-8] | register rows R1.1, R1.2, R1.3, R2.2, R6.3, R10.1 rewritten; a test for each fix | No report mentions the register. Tests are listed [R 13:230-240; 14:335-342] |
| 3.4 | Prototypes "as real world as possible, or at least the differences … accounted for" [R velocity.md:42-44] | each measured figure with its gap | Partly: 13 states its synthetic data [R 13:18]; 14 adds long item names and the weak 4 GB estimate [R 14:147, 80-82] |
| 3.5 | He rejected a bulk replay on 9 Dec: "We wasted 2 hours, it kept failing" [R uses-records.md:22] | the time and bound of `refill --all --dry-run` (51-68 minutes with one reader [R 13:213]) and of the 30-merge comparison | No |
| 3.6 | Version move: his one instruction to the coordinator; two pull requests where shims differ [R version-move.md:5-13] | the number of moves asked of him, and when each lands (at once with no open job, else at a round boundary [R design/03b:11]) | Partly [R 14:233-234]; no count |
| 3.7 | An update never sets or lifts his stop [R update-keeps-stop.md:3-8] | every stop and lift named as his act; the cut-over never writes the stop record | No (finding 4) |
| 3.8 | "must not materially slow civicsmith" | stopped hours, lease effect, the both-forms tool's cost, each as a figure | Partly [R 13:187; 12:352-358] |
| 3.9 | Approvals [R CLAUDE.md]: PROCESS may "deploy the Process4 state store (the `p4-state` Cloudflare Worker)"; a product's services are acted on "only from a session started in that product's repository"; design, build and starting texts change only by his marked decision; PROCESS "never" builds or decides "anything of a product" [R process.md:33] | (i) every act on civicsmith's store data (retire, the 66 `notify.done`, the 104 owed, switch, refill, restore) given to a civicsmith role by a tool command its starting text names; (ii) the R2 bucket and any recovery-point restore checked against the approvals, which name only the Worker; (iii) one marked decision covering each governing text changed | No. 14 says "tool act" and "product act" without a role [R 14:115-117]. Whether civicsmith's own approvals cover these acts is [U] |
| 3.10 | A starting text "must name every act its session may take" [R design/04:65]; an ARCH stopped over an unnamed command on 9 Dec [R uses-records.md:26-28]; a change "never lengthens" a start-read text [R design/05:11] | net-zero edits to arch.md and root.md for `uses refill`, `state restore` and the conversion-merge act; build texts 01b, 02c §73, 05b, 05c §14 folded; `p4 doc update` | No |
| 3.11 | Store-aware version rule: "nothing changes for a product until then" [R design/06c:12]; a tranche "runs on that one version" [R design/06c:17] | each store deploy shown to work with civicsmith's pinned tool; "never deploy below C0 again" written down | Partly [R 13:199-206; 14:44-47] |
| 3.12 | Trial status: the store is "built and not yet run in a process in force" [R design/06c:11]; "A trial can break a claim. It cannot prove one" [R design/10:66]; trial on process3-probes [R store-go-ahead.md:11-12] | "Unproven" marks for backup, restore, refill at scale and the cut-over; the scratch trial named as process3-probes, whose ROOT he starts | No |
| 3.13 | Account switch: the store's key "does not carry over" [R build/06:57-63]; PROCESS moves with the product [R accounts.md:5-9] | a switch in mid-migration stated safe: the cursor and mode live in the object; the new account needs the key before any step resumes | No report mentions an account switch |
| 3.14 | Bring-up: import "before any role reads the store" [R state-bring-up.md:5-6] | what "empty" means after the cut, so ROOT's automatic import cannot run into a store awaiting a restore; a re-import after key pruning | No |
| 3.15 | Research recorded "in your folder before you propose" [R process.md:26] | report 14 is in the scratchpad, not in `process/research/store-cleanup-13dec/` [R README there: "added when written"] | Not yet |
| 3.16 | Putting it to him: plain words, options, "what happens if he does nothing" [R process.md:24; design/01b:53-57] | his page entry in that form | Not yet |

---

## 4. Gaps: requirements no report mentions

- **G1. The watcher and an un-refreshed ROOT on the old tool** (finding 1). Add: mode 2 accepts old-tool record writes for the fixed record set, or the cut-over replaces the watcher by a named step. Which routes the old tool uses is [I] from watcher.md:13 and root.md:24, 31; confirm in code.
- **G2. The required re-send of a notice** (conflict 10).
- **G3. A `main` line** for the drop and the urgent fix (requirement 22; design 03b §5, §7).
- **G4. Stops are the owner's**; and the register's checklist step 4 before any lift.
- **G5. `walk areas`** reads waiting-work notice entries and every module's providers [R tool/lib/walk.mjs:141-149]; it is missing from report 12's reader inventory.
- **G6. The mechanical edit and a module-list change** (rename, split, moved item) on the new tables.
- **G7. ROOT's automatic import** after a loss (3.14).
- **G8. The stop record after a restore**: a restore from a day-old state could bring back a lifted or a missing stop [I]. The restore must end with the stop read back to him, never changed by the tool.
- **G9. The saved-state trigger**: `round.advanced` is not sent by any tool [R 12:81]; use `round open`.
- **G10. "Refuses no work for size"** against the new caps (D-06c§5).
- **G11. Records over the single-text maximum** (round, waiting-work), which ARCH and each walking session read [R arch.md:9; walking-session.md:3].
- **G12. How "under half" is held** after the cleanup (conflict 11).
- **G13. Growth of the job list**: dropping pull request 12 leaves the state too large at about 3 times today's jobs [R 13:227]; civicsmith has 1,004 jobs after about two weeks [R 12:88]. A date or trigger and the standing-pass field are needed.
- **G14. The register**, the governing texts, the starting texts, the map and the budgets (3.3, 3.10).
- **G15. Who acts on civicsmith's store**, and the R2 bucket under the approvals (3.9).
- **G16. process3-probes**: the same Worker serves it; each deploy changes its store too, and it is the named trial ground.
- **G17. Account switch** in mid-migration (3.13).
- **G18. The two keys** (ordinary and privileged) and past times at import (R2.3).
- **G19. Requirement 15**: passes standing across each move and the cut-over.
- **G20. Requirement 18**: where the merge-queue view reads providers once `uses_index` leaves the state.
- **G21. The simulator** of the eight guarantees extended to cut, restore and mode switch.
- **G22. Job-block pointers** to reasons sets on open jobs [R build/05b:17].
- **G23. Dead kinds kept**: report 13 keeps `stop.set`, `slots.set`, `round.advanced` and `hook.post_tool_use` as facts [R 13:32] though no tool sends them [R 12:81]; the rule says nothing is kept that no function reads.
- **G24. Old tables kept "as evidence only"** for 2-3 days after the lift [R 14:218; 13:188] hold the store above the half and are read by no function; say for how long and why.
- **G25. Cost and hibernation** (store-go-ahead A1) and an R2 lifecycle rule (admin-tool).
- **G26. Version-move count** and timing (requirement 29).

---

## 5. One-page verdict

**The plan as corrected does not meet all requirements. It needs these additions and corrections:**

1. Mode 2 must serve the old tool's record writes, or the cut-over must replace the watcher and refresh ROOT by named steps (G1).
2. A forced re-send of a notice that works both sides out from git; the done mark blocks only the unforced re-run (G2).
3. Keep a `main` line, or define the drop and the urgent fix without one and state the cost (G3).
4. Every stop and lift is the owner's instruction to civicsmith's coordinator; time the cut-over by his scheduled stop at a round's end; the cut-over never writes the stop record; run the register's checklist before a lift (G4).
5. Run the first steps with development running, holding only notify; state every stopped hour before he decides (conflict 8).
6. Assign each act on civicsmith's store to a civicsmith role through a tool command its starting text names; PROCESS only deploys. Check the R2 bucket and the recovery point against the approvals (G15).
7. One marked decision covering the register rows, design 06c, build texts 01b, 02c, 05b, 05c and the starting texts, each folded no longer than before (G14).
8. Replace the "log refolds to the same state" condition with a migration proven on a copy of civicsmith's tables (conflict 1).
9. Add to the proof before the cut-over: every ready job's pass still stands; merge holders equal under both forms; `walk areas`, `check`, `uses` and `related` equal under both; a mechanical edit and a module rename on a test product (G5, G6, G19, G20).
10. Restore procedure: what "empty" means to ROOT's import; the stop read back, never set; the loss window stated; a re-import after key pruning tested (G7, G8, G18).
11. Saved state at `round open`, not `round.advanced`; drop the unsent kinds (G9, G23).
12. Show no legitimate fact, record or push is refused by a new size cap (G10).
13. A size figure on the dashboard and a process fault at a mark, since nothing may refuse for size (G12).
14. A trigger and design for ended jobs leaving the state (G13); a date for the round and waiting-work records (G11).
15. Trial the migration steps on process3-probes first; mark backup, restore, refill and the cut-over "Unproven" in the design (G16, 3.12).
16. State that an account switch in mid-migration is safe, and why (G17).
17. Record report 14 in the research folder; count the version moves; give cost and the R2 lifecycle rule (3.15, G25, G26).

**Conflicts only the owner can settle** (section 2; the plan cannot meet both sides):

1. The refold condition of 7 Dec and register R1.1, R1.3, R6.3 against the 13 Dec rule.
2. "Measuring itself" and the refactor-round measure against "kept only while a function reads it".
3. Requirement 35 and "never reads it back" against reconcile and ROOT's text.
4. What the backup is, and what loss is acceptable, against "nothing is kept twice".
5. The 6 Dec versioning window against "history that matters lives in GitHub".
6. "Every reference means every reference" and the design's listed places against deleting wildcard rows.
7. Each new refusal against "no new test, gate, review or stop".
8. "Must not materially slow civicsmith" against the stops the migration needs.
9. Notice reasons: kept (10 Dec), worked out (the Doc), no spare copy (13 Dec).
10. Re-sending a notice against deleting the "before" rows once sent.
11. "Stays under half" against "refuses no work for size".
12. The tranche report from GitHub alone against notices answered only in the store.
13. Hand-written records and `p4 words` in the store.

Report 14 treats 1, 5, 7, 8, 10, 11 and 12 as engineering or does not raise them. By his instruction they are to be shown to him.

**Files:** `/home/user/process4/process/research/store-cleanup-13dec/12-store-inventory.md`, `/home/user/process4/process/research/store-cleanup-13dec/13-store-target-and-migration.md`, `/tmp/claude-0/s/370817698961/scratchpad/reports/14-review-of-store-plan.md`, `/home/user/process4/process/requirements-register.md`, `/home/user/process4/process/decisions/store-use.md`, `/home/user/process4/process/decisions/build-plan-redesign.md`, `/home/user/process4/process/decisions/admin-tool.md`, `/home/user/process4/process/decisions/store-go-ahead.md`, `/home/user/process4/process/decisions/state-bring-up.md`, `/home/user/process4/process/decisions/notice-reaches.md`, `/home/user/process4/process/decisions/who-is-told.md`, `/home/user/process4/process/decisions/uses-records.md`, `/home/user/process4/process/research/store-cleanup-13dec/09-side-chat-summary.md`, `/home/user/process4/design/` (all 23 files), `/home/user/process4/starting_texts/` (all 9), `/home/user/process4/build/05-the-records-and-following.md`, `/home/user/process4/build/06-the-account-switch.md`, `/home/user/process4/build/01b-the-commands.md`, `/home/user/process4/tool/lib/walk.mjs`, `/home/user/process4/CLAUDE.md`, and the owner's Doc at `/root/.claude/uploads/d447b38c-c8aa-57b7-b620-b785eca5d25b/33d1ce27-Process4_build_management_design_against_requirements_1.pdf`.
