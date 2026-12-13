# Coverage audit: does the store cleanup plan account for the admin tool's functions and Process4's use of the tool?

Marks: **[R file:line]** read; **[I]** inferred; **[U]** unknown. Nothing was edited, sent or deployed. The checkout was on `work/store-cleanup-research-13dec`, not main.

## 0. Verdict

**No, not as written.**

- **Report 13** (tables, C0–C5, 12 pull requests) keeps nearly every function working, because it leaves the folded state and every view as built. Its gaps are things it is silent on.
- **Report 12's recommendations** (conflicts 4, 5, 6, 13 and its "dropped outright" list) would remove or shrink functions the owner decided. Its ground, "no role's starting text names it", is not a decision of his.
- **The two reports contradict each other** on six points (section 5e).
- **Two things break under either report**: the sweep's untried/failed state has no home in 13's `notices` table, and `compare`/`reconcile`/`state import` re-open ended jobs once pull request 12 lands.
- **One fault exists today and neither report saw it**: the walk commands bypass the store.

The exact additions that would make the plan complete are in section 6.

## 1. What I treated as "the plan"

- **Plan 13** = `13-store-target-and-migration.md`: sections A1–A6, D, and pull requests 1–12.
- **Plan 12** = the target table (a) and the 17 recommendations of `12-store-inventory.md`.
- Where they differ I give both verdicts.

## 2. Required items against the plan

Verdicts: COVERED / CHANGE (covered, the owner would notice something) / NOT COVERED / SILENT (not addressed).

### 2a. The decided function set

The function set is fixed by "Decision: Use Cloudflare as the admin tool store using the in-between capable design" (30 Nov) [R process/decisions/admin-tool.md:57-58]. The rule names its parts [R admin-tool.md:3-9]. The design that decision chose lists them by letter: brief C1, anomalies B4, merge queue B5, charter A1, plan A2, words A4, job ledger B1, owed B6, statuses C4, bookkeeping F1–F6, dashboard D1 [R process/research/admin-tool-design-30nov.md:29-40].

| Item | Required by | Needs from the store | What the plan does | Verdict |
|---|---|---|---|---|
| `brief` per role | admin-tool.md:4; read at every role's start [R starting_texts/00-index.md:34-39; design/04c via watcher.md:9] | charter, stop, merge queue, anomalies, next, owed; for the coordinator every recorded word [R service/src/views.mjs:874-891] | 13: unchanged. 12 conflict 13: drops the words | 13 COVERED; 12 CHANGE (coordinator's brief loses his words) |
| "What did not happen" (`anomalies`) | admin-tool.md:5, "the backstop for a missed call" :20-21; "Decision: as recommended" 4 Dec (real lapses only) [R panel-age.md:30-31] | owed archives with session facts; open jobs; scope log since the charter [R views.mjs:416-456] | 13: unchanged. 12: tombstone until archive done; conflict 5 keeps it | COVERED |
| Merge queue with "Y" | admin-tool.md:6 | open jobs; ended provider jobs since the ready job's pass, for "free since" [R views.mjs:358-367] | 13: unchanged until PR 12. 12: tombstone until round end | CHANGE (small): "free since" is lost for a hold that ended in an earlier round [I] |
| Owed-notice ledger (`owed`, `ask ahead`) | admin-tool.md:7 | merge record: merged by, session, notify done | Both keep it until notify is done | COVERED. 12 notes 104 owed notices since 2–4 Dec must be cleared once |
| Tranche charter holding his exact words (`charter`, `charter set`) | admin-tool.md:5-6 | one row | Both keep it. 12 drops `charter_log`, which nothing reads [R grep: reducer.mjs:657, 709 write only] | COVERED |
| The owner's words captured exactly (A4, `words`) | admin-tool-design-30nov.md:36; build text 1b command 54 "read back in the brief and dashboard" [R build/01b-the-commands.md:68]; the panel's "Set by you" line and "Latest words" card [R tool/lib/panel.mjs:359, 398; views.mjs:868-869] | `words` list | 13: `owner.words` stays a fact. 12 conflict 13 recommends A, drop | 13 COVERED; **12 NOT COVERED** |
| Purposes (`plan`, `plan set`, `plan advance`) | "Decision: the build plan of purposes, option B" 1 Dec [R tranche-opens.md:57]; "Decision: ARCH's judgment is sufficient" 3 Dec [R :62] | plan row; idempotent `plan set` | Both keep it; 12 §5 flags that a re-sent `plan set` resets `current` | COVERED once that fix is in the plan's order (13 does not list it) |
| Job ledger (B1, `ledger`) | admin-tool-design-30nov.md:36; build text 1b command 46 | every job's stage times; medians across jobs [R views.mjs:552-592] | 13: kept until PR 12 removes ended tranches' jobs. 12 conflict 5 B: remove `ledger` | 13 CHANGE (medians cover the current tranche only); **12 NOT COVERED** |
| Statuses from the tool (C4, `statuses`); roles, names, generations (F1) | admin-tool.md:7; pacer's live fleet, "Decision: … make the changes that fix the github limit enforcement" 4 Dec [R pacer.md:30-31] | live sessions; highest generation seen, archived included [R views.mjs:627] | 13: unchanged. 12: session rows deleted once archived | 12 CHANGE (small): generation comes from live sessions only. The design keeps a role's generation in its handover record [R design/04-roles-and-sessions.md:55], so nothing is lost [I] |
| Session-replacement counts (F2) | admin-tool.md:8 | fail count on the module row; GitHub test record `fails_total` | Untouched | COVERED |
| Round and tranche phase; `round open` | admin-tool.md:8; "Decision: B now, then a true one-click switch…" 2 Dec [R round-stop.md:28] | round record: `since`, round, scope, modules, walks | 13: round record stays whole. 12 conflict 11: rows | COVERED. 12's "delete when round ends" must keep scope, walks and carried module states [R build/01b:37] |
| Mechanical edit; dropped tranche (`drop`) | admin-tool.md:8; "Decision: C, as recommended" 24 Nov [R tranche-ends.md:39] | main's uses sets: "in store mode, main's sets" [R build/01b:55] | 13 A2: no `main` line; refill the changed modules from code | CHANGE: a drop takes 15–20 s a module longer; build text 1b command 26 must be reworded on his marked decision |
| Version moves, account switches (F6) | admin-tool.md:8-9; build/06 §4 step 2: ROOT retires old-account sessions with `sessions --from` [R build/06-the-account-switch.md:107-109] | session rows retired by id | Untouched. The "no work lost" reading is the roles, lanes, round and waiting-work records [R build/06:126-127] | COVERED, if waiting work still reads as one record (see 2c) |
| Dashboard and control panel | admin-tool.md:9; "Decision: 1, A" 3 Dec (plan progress) [R panel-plan.md:20]; "Decision: as recommended" ×3, 4 Dec (age, real lapses, roles from the record) [R panel-age.md:30-31]; round-stop decisions [R round-stop.md:28-45] | dashboard view; stop, standing-notes, roles and round records; modules; ended jobs since `round.since`; **all jobs** for the "Overall / to date" fallback [R views.mjs:829-830]; latest three words | 13: unchanged until PR 12. 12: ended jobs go at round end, words dropped | 13 CHANGE after PR 12 ("to date" counts become wrong; register R4.4 relies on them [R process/requirements-register.md:47-53]); 12 NOT COVERED for the words, SILENT on the fallback |
| Stop gate A5; scheduled stop; "a store that cannot be read counts as stopped" | "Decision: A5, yes; C3, yes" 30 Nov [R admin-tool.md:64]; "Decision: add stop-at-end-of-purpose" 3 Dec [R round-stop.md:38] | stop and standing-notes records | Untouched | COVERED |
| Write pool (`pool`, `pool reserve`); write leases | "Decision: I agree to your modification of the github pool management design." 11 Dec [R write-budget.md:34-35] | lease rows of the last hour; ARCH's reserve | Both: unchanged | COVERED. 12 conflict 5 files `pool` under "no role text" but keeps it; ARCH's text does not name it [R starting_texts/arch.md:12], a text gap |
| Push leases; live-fleet flex | "Decision: the hourly write limit follows the sessions actually running, as the per-minute limits do" 10 Dec [R pacer.md:32] | lease rows; `/statuses` | Unchanged | COVERED |
| Hooks as a hint layer | admin-tool.md:18-23 | `hook.post_tool_use` | 13 keeps the kind | COVERED |
| R2 for transient state "aged out by lifecycle rules" | admin-tool.md:10-12; his words "transient state that can, after a point, be cleaned out" [R :70-71] | — | 13 A1 writes saved states and tails to R2; no rule for deleting old ones; whether the bucket exists is [U] | SILENT on R2 retention |

### 2b. The build-plan redesign and load-bearing decisions

| Item | Required by | Needs from the store | What the plan does | Verdict |
|---|---|---|---|---|
| The interface questions: "what runs next, what depends on what, what has happened, what happens next" | item 5 [R build-plan-redesign.md:72-75]; "(3) agreed" 6 Dec [R :133] | next, depends, **happened** (every job plus the effects log), ahead | 13: unchanged. 12 conflict 4 B: `happened` limited to open jobs and this round; effects log dropped; "held since" moved to the module row | 13 COVERED; 12 CHANGE that needs his decision (12 says so) |
| The versioning window: `ask why`, `moved`, `told` | "A surgical, bounded versioning window is a first-class part of the interface" [R build-plan-redesign.md:85-87]; "(3) agreed". `store-use.md` does **not** list it among what the rule replaces [R process/decisions/store-use.md:24-26] | `history.why`, `history.rounds`, `history.merges` | 13 D: "The bounded window still answers why, moved and told". But 13 A1 trims `notice.arrived` to `{module, provider, pr, n}`, and the fold fills told's items and places from that body [R service/src/history.mjs:122-140]. 12 drops `history.merges` outright and gives moves no table | 13 CHANGE/unclear for `told`; **12 NOT COVERED** for `told` and `moved` |
| Settled: clause 3, "a recorded standing pass at the current tip" | "Decision (1) agreed on your definition" 6 Dec [R build-plan-redesign.md:131] | the module's newest merged job's last pass [R service/src/reducer.mjs:339-353] | 12 conflict 1 B: copy the pass to the module row. 13 PR 12 removes ended jobs and names no standing-pass field | 12 COVERED; **13 NOT COVERED** at PR 12 unless 12's field is added |
| Re-entry reasons B and C: evolved test, split, moved test, provider reference change | the exhaustive list [R build-plan-redesign.md:27-35] | kinds `test.evolved`, `module.split`, `test.moved`, `providerref.changed`, `iface.changed-by-job`, which the machine handles [R service/src/transition.mjs:58-63, 184-206] | 13: "the change signals" stay facts. 12: "the ten unsent kinds" dropped | 13 COVERED; **12 NOT COVERED**: it removes the receiving half of decided reasons. That no tool sends them is an existing gap, not a ground |
| Guarantee 3, "each fact once" | "Decision: B; pause in an outage; keep the trimmed copy All of this, but only if this won't materially slow down civicsmith development going on at the same time." 7 Dec [R build-plan-redesign.md:138-140]; the eight guarantees [R process/research/load-bearing-07dec.md:9-22] | keys, or row-level idempotency | 13: keys kept 90 days, then a fold guard "[I]; this needs a test"; with PR 12 the guard has no row to consult. 12 conflict 16 B: tombstones, five dangerous re-sends fixed first | CHANGE: covered only if 12's tombstones and five fixes join 13's order; 13 lists none |
| Guarantee 8, the log rebuilds | same decision; now "the log of facts rebuilds from its last saved state" [R build-plan-redesign.md:91; store-use.md:24-26] | saved state plus tail | 13 A1, PR 10: R2 saved state, `p4 state restore`, a restore test | COVERED (new) |
| "Pause in an outage" | same decision; [R build-plan-redesign.md:65-66] | a command fails if its fact is not recorded | Kept; C4's mode 2 refuses old writes with the reason | COVERED |
| "Keep the trimmed copy" | same decision; fixture `tool/test/fixtures/civicsmith-trimmed.json.gz`, folded by `tool/test/civicsmith-log.test.mjs` [R :1-20] | the reducer still folds job, module, charter, plan and stop facts | 13 keeps the fold; its test list names service tests only | SILENT. It survives if the reducer keeps folding those kinds [I]; the plan should say so |
| The simulator proving the guarantees | [R build-plan-redesign.md:91-93] | `tool/test/sim.test.mjs` drives the real reducer | 13's new tests are all on workerd; the simulator is not named | SILENT |
| His conditions on civicsmith: few GitHub writes; "a reducer deployed only after civicsmith's log refolds to the same state"; moved "only on his approval" | [R build-plan-redesign.md:95-97] | — | 13: C1 works live, C4 runs under his stop, C3 is a version move. After the cut no whole log exists to refold; 13 replaces refolds with in-place migrations and names no replacement check | SILENT. The plan must name the new pre-deploy check and that C3 and C4 need his instruction and his stop [R update-keeps-stop.md:5-7] |
| Store import as ROOT's named bring-up step; `reconcile` where they diverge | "Decision: as recommended" 2 Dec; "Decision: C" 3 Dec [R state-bring-up.md:32, 38]; root.md:25, 29; design part 6 §8 [R design/06e:14] | import of GitHub facts; privileged key for past times | 13: uses `reconcile` in its restore (A1), silent on import. 12 conflict 6: C now, B (remove both) once a backup exists | **12-B NOT COVERED**; 13 SILENT. An import carries every past pull request [R state-bring-up.md:11-13], which the new rule and PR 12 contradict: it needs a decided new shape |
| `reconcile` "a read-only check plus explicit corrections"; `compare` read by PROCESS on demand | [R build-plan-redesign.md:93-94, 112-113]; `compare` "stays" on 9 Dec [R process/research/build-design-decisions-09dec.md:29-32] | every job row ever [12 §2] | 13: silent; PR 12 removes ended jobs, so `compare` reports each as a difference and `reconcile` re-opens them | **NOT COVERED** in 13; 12-C (open pull requests plus a marker) would cover it |
| Uses as a targeted index, "without limits on per-module of space (not needed because it's read a piece at a time)" | "Decision: C, …" 6 Dec [R build-plan-redesign.md:134-135] | rows by provider and item | 13 A2: `uses` rows plus one places blob a file, parts for large files | COVERED; places stop being one row each |
| Takes-in not stored | "Decision: stop storing takes-in records" 9 Dec [R uses-records.md:24] | — | 13's schema does not mention it | SILENT (one line needed) |
| Interface records kept and compared at a push | "So, Decided: A" 9 Dec [R build-plan-redesign.md:144]; design rule 6 [R design/02e-notice-internals.md:31] | current, line and "before" record | 13 A3: `iface` rows; records over 200 KB not stored, which the rule allows ("else both are worked out afresh") | COVERED |
| Uses migration commands: `uses migrate`, `uses verify` on chosen modules, write-back, refusal on an unmigrated product | "Yes, the system should not run on an un-migrated system." [R build-plan-redesign.md:150]; "Decision: The migration tool and check process need to be flexible enough that they can run on specific modules…" 9 Dec [R :160-163]; "Decision: name the migration commands in ARCH's starting text" 10 Dec [R uses-records.md:28-29] | uses files against the store; whole sets, byte for byte | 13 D: `uses migrate` cannot work in store mode; proposes `uses refill`. Silent on `uses verify`, `state export --uses`, `--unmark`, the `uses-verify` record, the migrated mark, and ARCH's text | SILENT. With wildcard rows unstored the byte-for-byte write-back is impossible [I]. Retiring them rests on "his later word that the migration went well" [R build-design-decisions-09dec.md:38]; whether he gave it is [U] |
| Who is told: a place outside the standard in a module not yet cleared | design rule 2 [R design/02e:27] | wildcard rows, or a per-module mark | 13 A2: rows unstored, four counts in the head plus `module.cleared`. 12 conflict 7 B: delete only a converted module's rows | 13 CHANGE: places gone, telling kept through the counts [I]. In his side chat (unmarked) he asked "Why is this tally per module kept?" [R 09-side-chat-summary.md, item 2]; the answer to give him is rule 2 for plane and journey-check |
| Conversion report on `ready`, "for the owner's review" | build text 5b [R build/05b-pull-request-comments.md:41]; reads the head's `outside` entries from the store [R tool/lib/commands.mjs:830-856] | every outside entry: rule, file, line, waits-on | 13: wildcard entries unstored. 12 conflict 7 names it as a whole-set reader | **NOT COVERED** in 13 unless the head side is read from code, as the base already is. The deciding record was not traced [U] |

### 2c. Notices and the shared-state records

| Item | Required by | Needs from the store | What the plan does | Verdict |
|---|---|---|---|---|
| Reasons kept in the store, whole; pointer and count; comments as the way back | "Decision: keep a notice's reasons in the store, not in GitHub comments; bring it in when proven" 10 Dec [R notice-reaches.md:83] | reasons text sets with digests | Both: no reasons text; worked out when read from current uses rows. 12 conflict 9 says it "changes what a told job sees" | CHANGE **needing his decision**: it replaces the 10 Dec rule. Before-and-after shrinks to 500 characters of `part`; places are as now, not as at the merge. `open`'s first 40 reasons and `related --reasons` "whole" [R build/01b:15, 53] change with it |
| `notice migrate`, `verify`, `export <pr>`, `orphans` | build text 1b command 61; `tool/p4.mjs:123-126` | reasons heads and text | Neither report mentions them | SILENT: they have nothing to read once the text goes |
| Notice answered in the store; cleaned up | "Decision: answer a notice in the store, with a GitHub job only where the module's tests fail" 11 Dec [R notice-reaches.md:84-85] | answer fact; delete when handled | 13 A4 deletes the row at the handling fact | COVERED |
| A ready job tried first | "Decision: as recommended" 12 Dec 14:20 UTC [R notice-reaches.md:89] | an answer recorded at the job's head; notice count unmoved | 13: `notice.answered` stays a fact, trimmed to a count | COVERED [I] |
| The rolling sweep: untried, then failed with the commit | "Decision: as recommnded" 12 Dec 17:03 UTC [R notice-reaches.md:90]; `round-done` waits on untried ones [R :53] | per-notice state `untried` / `failed` and its digest, held today in waiting-work entries [R tool/lib/round.mjs:184; tool/lib/noticeanswer.mjs:403] | 13 A4 moves the entries to `notices`, whose columns are told, provider, item, pr, why, part, job, seq: **no state column**. 12's table has "state (untried/failed/carried by job n)" | **NOT COVERED** in 13's schema |
| No repeats | "Decision: B, as recommended" 25 Nov [R notice-reaches.md:81-82] | notify-done mark; answered and carried | 13 keeps keys 90 days. 12 conflict 10: keep the mark to round end and refuse a done merge; 12 also drops `notice_answered` | CHANGE: after the round ends and the keys age, a re-run of `notify <pr>` tells again unless a marker stays [I] |
| The fixed records, one writer each, rewritten in place | design part 4 §4 [R design/04-roles-and-sessions.md:13-24]; build text 5 §2 [R build/05-the-records-and-following.md:22] | `records` table with seq, at, by; the base check | Both keep it; 12 conflict 12 asks him to confirm they stay in the store | COVERED |
| Waiting work as a record ARCH reads and writes | build text 5 §2 shows notice entries in `work` [R build/05:75-83]; read as `waiting-work.data.work` by next-job, open, the sweep, `walk areas`, `state write` [R tool/lib/round.mjs:168, 218, 589; commands.mjs:648, 1168-1191; walk.mjs:145; noticeanswer.mjs:329]; read at an account switch [R build/06:126-127]; `state export --to-issue` | one document with its notice entries | 13 A5: rows in `work`, notices moved out. No compatibility document named; no build-text change named | SILENT: either the store still serves the record whole, or build text 5 §2 changes on his marked decision |
| ROOT's and the watcher's reads | design part 4 §6 [R design/04c-root-and-the-watcher.md:11-15]; root.md:15; watcher.md:9 | handover, roles, wakes, stop, lanes records; `brief` | Untouched | COVERED. Design 04c names no other store read; 12's statement on it is confirmed |
| The one way back | "ROOT rebuilds everything from the shared state and the repository" [R design/04b-roles-and-refresh.md:71] | the records; after a store loss, a backup of hand-written records | 13: R2 saved state plus tails every 5 minutes; lost minutes "re-sent by `reconcile`", which carries no hand-written record | COVERED, with up to 5 minutes of handover and standing-note writes lost on a store loss [I] |
| Walks: `walk open/close/write/read/text/areas` | admin-tool.md:8; build text 1b commands 19–23 | round record (`walks`, sessions, areas); waiting work | Untouched by both | See finding W below |

**Finding W (existing fault, outside both reports).** `tool/lib/walk.mjs` reads and writes the round record through `state.mjs`'s GitHub functions, not `recordStore` [R tool/lib/walk.mjs:8, 28, 48, 140-145]. `state.mjs` holds no service path [R grep]. On a store product `walk open`, `walk text` and `walk areas` therefore use the old GitHub issue, not the store [I; not run]. Report 12 lists walks as reading the round record from the store; that is wrong.

## 3. Every command's use of the store

Source: build text 1b [R build/01b-the-commands.md:13-68] and the command table [R tool/p4.mjs:67-145].

| Commands | Store use | Under the plan |
|---|---|---|
| 1 `branch`; 7–8 `release`; 10 `listing`; 14 `results`; 15 `failed-runs`; 25 `latest-version`; 29–32, 57 `doc …`; 35 `sizes`; `run verdict` | none beyond leases and GitHub | unaffected |
| 2 `push` | sends branch uses, head, block and unblock, module refresh, interface record; reads `/iface`, `/uses/module` | works on new paths (13 PR 4, 7) |
| 3 `open` | job facts; `notice.carried`; reads records and reasons | CHANGE: reasons worked out at open |
| 4 `ready` | build-states; job-notices; ready mark; conversion report from the head's set | NOT COVERED for the report (2b) |
| 5 `close`, 6 `merge` | merge-queue gate; standing-notes and stop; merged/closed and uses facts; drop fact; requirement signals; waiting-work | works (13 PR 6); folding the uses facts into the merge fact changes keys, so the import and reconcile keys must follow [I] |
| 9 `next-job`, 12 `finished`, 13 `round-done` / `round open` | records; `/build-states`; `/build-plan`; `/next` charter [R tool/lib/round.mjs:191-217, 317-386] | works; needs `plan.set` idempotency and waiting work readable |
| 11 `notify`, `notify --sweep` | build-states; uses rows; before and after sets; `/iface`; reasons; job-notices; waiting-work [R tool/lib/notify.mjs:503, 691-713] | CHANGE (reasons); NOT COVERED (sweep state) |
| 16–17 `state read` / `state write` | `/records`; signals; `notice.cleared` | works if waiting-work stays one document |
| 18 `check`, 24 `related`, 27 `test`, 28 `uses` | uses sets; reasons; `job.tests` | CHANGE: `check`'s order test and `uses` need whole-set readers moved to code (12 conflict 7); 13 does not list it |
| 19–23 `walk …` | GitHub issue directly | finding W |
| 26 `drop` | main's sets | CHANGE (refill) |
| 36–37 `self-test` | pull-request comment, no store | unaffected |
| 38 `state export` | whole log, records; `--to-issue`; `--uses` | CHANGE: reads tables; `--uses` SILENT |
| 39 `state import`, 40 `reconcile`, 60 `compare` | `/state` all jobs | NOT COVERED at PR 12; 12-B removes them |
| 59 `uses migrate` / `uses verify`; 61 `notice migrate/verify/export`; `notice orphans` | uses files, reasons | SILENT |
| 41 `brief`, 42 `next-work`, 43 `owed`, 44 `anomalies`, 45 `merge-queue`, 47 `statuses`, 48 `dashboard` | views | work; `--asof` flag removed |
| 46 `ledger` | all jobs | 12 removes it; 13 shrinks it at PR 12 |
| 58 `ask next/depends/happened/ahead/why/moved/told` | views, history | see 2b |
| 49–53 `charter`, `plan` | `/state` whole, to print one field | works; a smaller read is wanted |
| 54 `words`, 55 `scope widen`, 56 `sessions` | facts | 12 drops words |
| `pool`, `pool reserve` (in the table, not numbered in build text 1b) | lease tables | unaffected |

**Store reads report 12 missed or misdescribed:**
- finding W (walks);
- the conversion report's read of the head's set (12 names it under conflict 7 but gives no fix);
- the panel's read of his latest marked word [R tool/lib/panel.mjs:359];
- the dashboard's call of the ledger for its "to date" counts [R views.mjs:815, 829-830];
- the coordinator's brief listing every word [R views.mjs:891];
- `walk areas` reading waiting-work notices [R walk.mjs:145];
- the sweep's digest check of reasons [R noticeanswer.mjs:403].

**Files 12 had skipped, now read:** `transition.mjs` is pure and reads no store; `round.mjs` reads only build-states, frontier and holders; `notify.mjs` and `panel.mjs` add no new route; design 04c and build text 5 are as described above.

## 4. The process's own repository

- The store facet applies to "A product whose process config names it… nothing changes for a product until then" [R design/06c-the-tool.md:12].
- The process repository has no `process.json` [R ls], so `recordStore` takes the GitHub path [R tool/lib/recordstore.mjs:38-47].
- Its three records (`handover-process`, `lanes`, `changes`) stay on its issue [R build/05:108-116]. Self-test records are pull-request comments [R records-check.md:3-11; tool/lib/selftest.mjs:20].
- **The store rule does not touch them.** The plan is silent. It should state:
  - the GitHub backend of `state.mjs` and `recordstore.mjs` and its tests stay;
  - the waiting-work-as-rows change is service-side only;
  - the "record in parts" rule ("Decision: 1-A, 2-B1, 6B", 26 Nov [R record-overflow.md:16]) stays for the GitHub backend.
- `recordStore` also switches to the service where `P4_STATE_URL` is set [R recordstore.mjs:40]; it is not set in this session [R env]. Whether a "Process4" store object or a process3-probes store exists is [U]; if either does, it needs the same migration.

## 5. The separate lists

### (a) Removed or shrunk by the plan, though an owner decision calls for it

1. **`ledger`** (12 conflict 5 B; 13 PR 12 shrinks it). In the design chosen by "Decision: Use Cloudflare as the admin tool store using the in-between capable design", 30 Nov.
2. **`words` / A4** (12 conflict 13 A). Same decision; it also feeds the panel he approved.
3. **`ask happened`** (12 conflict 4 B). "(3) agreed", 6 Dec.
4. **`ask told` and `ask moved`** (12 drops `history.merges`; no table for moves). The versioning window, "(3) agreed", 6 Dec.
5. **`reconcile`, `state import`, `compare`** (12 conflict 6 B; 13 PR 12 breaks them). "Decision: as recommended" 2 Dec and "Decision: C" 3 Dec; "Decision: B; pause in an outage; keep the trimmed copy…" 7 Dec; "3. Decided, as recommended" 9 Dec.
6. **Reasons held whole in the store, with the comments as the way back** (both reports). "Decision: keep a notice's reasons in the store, not in GitHub comments; bring it in when proven", 10 Dec.
7. **The unsent change-signal kinds** (12 "dropped outright"). The exhaustive re-entry list, "Decision (1) agreed on your definition", 6 Dec.
8. **The uses migration, its check and write-back** (13 D by implication). "Decision: The migration tool and check process need to be flexible enough…", 9 Dec.
9. **`--asof`** (both). In the design he said "Start building." to [R admin-tool-design-30nov.md:106; store-go-ahead.md:28], but never his own marked item. `store-use.md` replaces "the live event log and folded views". Arguably superseded; say so to him.

### (b) Requirements the plan is silent on

- import's new shape;
- `uses verify`, `--unmark`, `state export --uses`;
- the four `notice …` commands;
- waiting work as a readable record;
- the sweep's state;
- the conversion report;
- takes-in;
- R2 retention, and whether the bucket exists;
- the simulator and the trimmed copy;
- the pre-deploy check that replaces "refolds to the same state";
- his approval and his stop for C3 and C4;
- the "to date" dashboard counts;
- the governing-text and decision-record folds: build text 1b commands 11, 26, 33, 38–40, 59–61; build text 5 §2; 5b; `notice-reaches.md` point 6; `uses-records.md`; `build-plan-redesign.md` items 5–7; `admin-tool.md`'s R2 line. Each needs his marked decision under CLAUDE.md;
- the requirements register: R1.1–R1.3, R2.1–R2.2, R4.4, R6.3 [R process/requirements-register.md:15-18, 21-27, 47-53, 116-118];
- which other products hold a store;
- finding W.

### (c) In the tool, called for by no decision or text I found (his call)

- `POST /admin/rebuild` and `GET /stats`: no tool caller [12 §2].
- `next-work` beyond its `/next` route: build text 1b command 42 only.
- `--now` on the views.
- The `snapshot` table, `uses_projected`, `charter_log`, the `received` column.
- The `stop.set`, `stop.lift` and `slots.set` kinds: the stop and slot number come from records [R views.mjs:801-803].
- `state export --to-issue`: from the 30 Nov design only.
- `notice orphans`: a one-off for the move of 12 Dec.
- `uses-verify` record: a one-off migration result.

### (d) Decisions the 13 Dec rule itself supersedes, and what survives

- **"the live event log and folded views"** (`admin-tool.md`). Survives: one object per product, R2 for transient state, good citizen, hooks as hints, fail-safe binding.
- **Derived state "kept"** (item 5). Survives: generated once, kept only while a function reads it; the targeted index; no per-module limit.
- **"the log rebuilds"** (item 6, guarantee 8). Survives: the facts log rebuilds from its last saved state.
- **The three corrections of 6 Dec** (set retirement, form versions, change sets against a current set). Their purpose survives as put-by-key; the mechanism goes.
- **"copy each uses file into records, every set whole" and the write-back** (9 Dec). Survives: data from code is "worked out again from the code if it is lost" [R store-use.md:5-6].
- **"a reducer deployed only after civicsmith's log refolds to the same state."** No whole log remains; a replacement check must be named.
- **The versioning window is not superseded** [R store-use.md:24-26]; it survives bounded.
- **`reconcile` and import as disaster recovery.** Partly superseded by "its own backup" (requirement 37 of his Doc), but not withdrawn by any decision.

### (e) Contradictions between report 12 and report 13

- 12 drops `owner.words`, `history.merges`, the effects log and `notice_answered`; 13 keeps the folded state "as built".
- 12 says the fact log holds "never … whole records"; 13 keeps `record.put` bodies up to 256 KB as facts.
- 12 recommends tombstones and keys only since the last saved state; 13 keeps keys 90 days.
- 12-B removes `reconcile`; 13's restore depends on it.
- 12's `notices` table has a state column; 13's has none.
- 12 names a standing-pass field on the module row; 13 does not.

## 6. What would make the plan complete

1. **State the function list as kept**: brief, anomalies, merge-queue with Y, owed, ledger, statuses, dashboard, charter, plan, words, scope widen, sessions, pool, and the seven `ask` questions. Each change to one goes to him as a choice. Withdraw "no role's starting text names it" as a ground.
2. **Settle the six contradictions of 5e** in one text.
3. **Add to the `notices` table**: the sweep's state (untried / failed at commit) and whatever `ask told` needs after `notice.arrived` is trimmed.
4. **Add to 13's order**: the standing-pass field and ended-job tombstones before PR 12, and the five re-send fixes of 12 §5 (`job.opened`, `notice.arrived`, `plan.set`, `session.created`, late `job.*`) before any key is pruned.
5. **Decide the shape of `state import`, `reconcile` and `compare` under the rule**: open pull requests, module states, standing passes and markers, not every past job. Keep ROOT's bring-up step.
6. **Keep waiting work readable and writable as one record** (a served document), or put the build text 5 §2 change to him.
7. **Put to him as marked choices**:
   - reasons worked out when read (replaces 10 Dec);
   - `ask happened` shrunk;
   - `--asof` removed;
   - the wildcard counts kept for uncleared modules, with the reason;
   - retiring the uses and notice migration commands;
   - the drop refilling from code;
   - the "to date" counts.
8. **Conversion report**: read the head's outside places from code.
9. **Name the tests**: keep and extend `sim.test.mjs` and `civicsmith-log.test.mjs` for the cut, restore and tombstones; update `reports`, `migrate` and `compare` tests.
10. **Name the pre-deploy check** that replaces the refold of civicsmith's log; state that C3 needs his version-move instruction and C4 his stop.
11. **R2**: confirm the bucket; give saved states and tails a deletion rule.
12. **List the folds** (design, build texts, decision records, register, ARCH's starting text) with the pull requests, each on his marked decision.
13. **State that the process repository's issue records and self-test records are untouched**; check whether process3-probes or a "Process4" object holds a store.
14. **Fix finding W** (walks through `recordStore`) before walks run on a store product; separate from the cleanup.

## 7. Limits of this audit

- **Not read in full**: `tool/lib/commands.mjs`, `jobevents.mjs`, `migrate.mjs`, `compare.mjs`, `noticestore.mjs`, `usesread.mjs`, `service/src/reducer.mjs` and `worker.js` beyond the cited lines; reports 07 and 10; the owner's PDF. I relied on report 11's quotations for the PDF.
- `notify.mjs`, `panel.mjs`, `round.mjs`, `noticeanswer.mjs`, `interface.mjs`, `charter.mjs` and `reports.mjs` were read for their store calls, not line by line.
- Inferences marked [I] were not run.
- **Unknown**: whether he has said the uses migration "went well"; the deciding record for the conversion report; his words of 4 Dec on retiring old-account sessions (cited, not quoted, at build/06:109).

Files: `/home/user/process4/process/research/store-cleanup-13dec/12-store-inventory.md`, `/home/user/process4/process/research/store-cleanup-13dec/13-store-target-and-migration.md`, `/home/user/process4/process/decisions/`, `/home/user/process4/process/research/admin-tool-design-30nov.md`, `/home/user/process4/process/research/load-bearing-07dec.md`, `/home/user/process4/process/research/build-design-decisions-09dec.md`, `/home/user/process4/build/01b-the-commands.md`, `/home/user/process4/tool/lib/walk.mjs`, `/home/user/process4/service/src/views.mjs`.
