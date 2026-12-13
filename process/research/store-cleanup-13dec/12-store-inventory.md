# Store inventory for the cleanup plan (civicsmith, code at main 0252050, live reads 13 Dec ~23:00Z)

Tags: **[R file:line]** read in the code, **[M]** measured live by GET, **[I]** inferred, **[U]** unknown.
Nothing was written anywhere. Live reads totalled about 14.4 MB, GET only.

## Headline findings

- **The store is 9.21 GB** (`db_bytes` 9,210,208,256; 99,145 events) [M].
- **Notice reasons text is 2.55 GB of it**, held only in `notice.reasons` event bodies: 1,171 whole sets for 163 merges [M]. One set (2367:extraction:plane) is 310 MB in 1,322 pieces.
- **The folded state is 12.5 MB, not the 731 KB of 9 Dec** [M]. 10.1 MB of it is `history.merges` (200 merges, 6,554 told users, 7.7 MB of "places" strings). This is rewritten in part on every notice and read whole at every cold start.
- **A leak: 66 conversion merges hold their replaced uses sets for ever** (88 past entries, 165,503 "before" rows) [M]. Past sets go only at `notify.done` [R reducer.mjs:983, 1265-1271], and notify sends nothing for a conversion merge [R jobevents.mjs:421].
- **A second leak: 104 notices owed since 2–4 Dec** (imported "ordinary" merges never notified) [M]. They pin their `history.merges` entries past the tranche prune [R history.mjs:76].
- **Idempotency today rests on remembered event keys.** With keys forgotten, a re-sent `job.opened`, `session.created`, `plan.set` or `notice.arrived` does real damage (section 5). The cut must not happen before each is made idempotent by its row.
- **`reconcile`, `state import` and `compare` read every job row ever** [R migrate.mjs:284-313; compare.mjs:73-224]. Deleting ended jobs without a tombstone lets a reconcile re-open them.
- The research note the decision record cites, `process/research/notice-redesign-13dec/README.md`, is not in the repository [R: no such directory].

---

## 1. Every kind of data in the store

### 1a. Tables and indexes

| Table | What it is | Class | Size on civicsmith | Old versions kept? |
|---|---|---|---|---|
| `events` (seq, key UNIQUE, at, received, kind, actor, body, hash) [R worker.js:141] | The append-only log | Mixed: facts, worked-out data, whole records | 99,145 rows [M]; bytes [U] (totalling them reads every body, 7–9 s on 9 Dec [R worker.js:632]) | Yes, all. Never deleted; some bodies overwritten with stubs |
| `snapshot` | Old one-row state | Dead: emptied at every load [R worker.js:208] | 0 | — |
| `records` (key, data, seq, at) [R :145] | Shared-state records, rewritten whole | Record | 14 rows, 362 KB [M] | No (but every version is also a `record.put` body) |
| `state_rows` (part, key, ord, v) + index, `state_meta` [R staterows.mjs:50-52] | The folded state as small rows | Calculated from the log | 9,493 rows, 12,325,359 B [M] | No |
| `uses_rows` + 2 indexes [R usestable.mjs:44-47] | One row per uses entry of each live set | Worked out from code | 509,390 current rows; 7 job branches and 1 work branch hold 111,469; past sets about 165,503 more [M from index]; bytes [U], about 600 B a row on 9 Dec [I from store-stalls-09dec] | Past and branch sets, yes |
| `uses_names` + 3 indexes [R :48-52] | Names each row refers to (provider, item, `*`, `^`) | Calculated from `uses_rows` | [U]; about 2.5 M rows on 9 Dec [R store-stalls-09dec] | follows rows |
| `uses_heads`, `uses_current`, `uses_gone`, `uses_meta` [R :53-58] | Set headers; current set per module; removed ids of arriving change sets; form and cursor | Calculated | small [I] | — |
| `push_leases`, `write_leases`, `write_reserve` [R worker.js:148-154] | Pacing grants of the last 63 s / 1 h; ARCH's reserve | Pacing, not a fact | tiny; pruned on each call [R :407, :430] | No |

No route reports table sizes or free pages, so the split of the 9.2 GB is unknown beyond the two measured items (2.55 GB reasons text; 12.3 MB state rows).

### 1b. Event kinds accepted (41) [R reducer.mjs:177-218; validate :576-645]

Limits: 256 KB a body, 600 KB for `record.put` [R worker.js:18-23].

**Facts of acts, small (under 1 KB unless said)**

| Kind | Body | Sent by | Folds into |
|---|---|---|---|
| `job.opened` | {pr, module} (older: kind, session, started_by) | open; import/reconcile | `jobs[pr]`, module state |
| `job.kind` / `job.starter` / `job.mergedby` | {pr, kind} / {pr, started_by} / {pr, by} | open, merge; import | job row |
| `job.session` | {pr, session} | `sessions --from` | job row, archive owed |
| `job.head` | {pr, head} | open, push, test, ready | job row |
| `job.ready` | {pr} | ready | job row |
| `job.tests` | {pr, passed, count, cause, provider?, why?, ran_at?, run?}; commit is in the key | test; import/reconcile | `jobs[pr].tests[]` |
| `job.blocked` / `job.unblocked` | {pr, by, why} / {pr, from_record?} | push --blocked / --unblocked | job row |
| `job.merged` | {pr} | merge | job row, frontier, owed lists, history |
| `job.closed` | {pr, nothing_to_change?} | close | job row |
| `tranche.dropped` | {tranche} | merge of a drop | every module |
| `notice.arrived` | {module, provider, pr, items[≤50], places[≤50]}, strings cut to 500 [R worker.js:27-29]; up to about 50 KB | notify | job `notice_at`, module state, `history.merges` |
| `notify.done` | {pr} | notify | clears owed and past sets |
| `notice.carried` | {job, module, notices[≤2000], seq?} | open, notify | `notice_carried`, job row |
| `notice.cleared` | {module, notices[]} | state write waiting-work, notify, notice export/orphans | prunes reasons index |
| `notice.answered` | {pr, provider, module, commit, files[≤5000], passed, count} | notify --sweep | `notice_answered`, history |
| `requirement.changed`, `walk.flaw` | {module, req?/flaw?, …} | state write, round open, merge [R jobevents.mjs:134-176] | module state, `history.why` |
| `charter.set`, `plan.set`, `plan.advance`, `scope.widen`, `owner.words` | words, purposes, etc. | ARCH's charter/plan commands; `words` | core state |
| `session.created` / `.archived` / `.liveness` | {session, role?, title?} / {session} / {session, live} | `sessions --from` | `sessions` |
| `uses.merged`, `uses.closed`, `uses.none`, `uses.copy`, `uses.migrated`, `uses.unmigrated`, `uses.current` | branch, pr, commit, modules | merge, close, drop, uses migrate; `uses.current` only by the object [R worker.js:344] | uses maps |

**Worked out from code, bulky**

| Kind | Body | Typical size | Kept how |
|---|---|---|---|
| `uses.slice` | rows[] (or added rows + `gone` ids against a base) | up to 96 KB [R usesrows.mjs:19] | Body kept whole while the set is live or in a live set's chain; else a stub of about 250 B [R usestable.mjs:350-372]. 439 distinct chain sets are kept whole for the current sets [M] |
| `uses.set` | header {keys, values, lists}, counts, digest | a few KB | same |
| `iface.record` | {module, digest, means_version, reader, commit, bytes, record} | 292 kept, 22.4 MB, about 77 KB each [M] | 2 per module; older bodies stubbed [R iface.mjs:15, 47-60] |
| `notice.reasons` | {pr, provider, module, digest, part, of, count, bytes, text} | pieces up to 240 KB [R noticestore.mjs:24] | Text only in the body; stubbed when retired |
| `module.declared` | {modules:[{name, order?, uses?, converted?}]} | whole list tens of KB [I]; a push's refresh small | body never read again |
| `uses.projected` | legacy whole uses file | 64 events, stubs [R store-check-09dec] | no reader [R reducer.mjs:89] |

**A record rewritten whole**

| Kind | Body | Size | Note |
|---|---|---|---|
| `record.put` | {key, data:{data, words}} | `round` 122 KB and `waiting-work` 191 KB today [M] | Every version stays in the log. On 9 Dec: 967 puts, 22 MB [R store-check-09dec]. Count now [U] |

**Kinds no tool sends** [R grep of tool/]: `stop.set`, `stop.lift`, `slots.set`, `round.advanced` (explicit), `test.evolved`, `module.split`, `test.moved`, `iface.changed-by-job`, `providerref.changed`, `uses.projected`. `hook.post_tool_use` is sent only by `service/hook/post-tool-use.mjs`; civicsmith has seen none (`hooks.seen` 0 [M]).

### 1c. The folded state's parts [R staterows.mjs:31-35; sizes M from GET /state]

| Part | What | Bytes | Entries | Reader needing it |
|---|---|---:|---:|---|
| `history.merges` | Per merge: who was told, items, places, answered | 10,113,606 | 200 merges, 6,554 told | `ask told` only |
| `jobs` | One row per pull request ever | 526,540 | 1,004 (698 merged, 299 closed, 7 open) | see section 3 |
| `notice_answered` | key → {commit, at, seq} | 393,206 | 3,045 | reasons heads; never pruned |
| `history.why` | Latest re-entry per module | 372,760 | 196 | `ask why` |
| `notice_reasons` | Index of sets | 358,111 | 1,172 | reasons reads |
| `effects_log` | Last 1,000 transitions with effects | 184,245 | 1,000 (2–13 Dec) | `ask happened`; `depends` (design-question time) |
| `history.rounds` | Moves of current and previous round | 147,962 | 2 windows (70 + 975 moves) | `ask moved` |
| `modules` | Order, providers, converted, build state | 102,054 | 203 | every view |
| `sessions` | Session facts | 91,941 | 528 (518 archived) | statuses, owed, anomalies |
| `uses_index` | Current set per module (with chain) | 81,949 | 203 | all uses reads |
| `iface` | Index of interface records | 80,670 | 158 modules | GET /iface |
| `notice_carried` | Set → carrying job | 26,104 | 461 (457 open jobs', 4 merged) | reasons retirement |
| `uses_past` | Replaced sets per merge | 18,602 | 88 | notify's before/after read |
| `uses_branch` | Sets per branch | 15,753 | 9 branches (`main`: 138, all `none`) | push/test/merge |
| `uses_projected` | Legacy | 13,415 | 64 | none |
| `notices_owed` | Merges owing notify | 7,817 | 104 | owed, ask ahead |
| core | words (14), plan, charter(+log), scope_log, round, frontier, marks, stop, slots, hooks, uses_migrated, records map | about 9 KB | — | views |
| `slot_holders`, `archive_owed`, `meta_queue`, `pre_opened`, `uses_pending`, `uses_stale` | — | empty now | — | — |

### 1d. The stored records [M GET /records?versions=on]

| Key | Bytes | Last written | Content |
|---|---:|---|---|
| `waiting-work` | 190,694 | 13 Dec 06:01 | 791 entries: 647 notices, 138 job flaws, 6 meanings |
| `round` | 122,167 | 13 Dec 05:41 | tranche, round, scope (4 KB), modules (120 KB), walks, since |
| `uses-verify` | 8,713 | 9 Dec | migration check result |
| `handover-coordinator`, `-arch`, `-root`, `-watcher`, `-lane-ux`, `-lane-plane-scope` | 2.4–7.7 KB each | — | handovers |
| `roles` | 7,425 | 13 Dec | role → session |
| `standing-notes`, `lanes`, `wakes`, `stop` | 512 / 461 / 58 / 37 | — | — |

The fold reads only `stop` and `round` of a record's content [R reducer.mjs:1016-1041]. The dashboard and statuses read `round`, `stop`, `standing-notes`, `roles` from the table [R worker.js:607-622].

---

## 2. Every route, its callers, and what they need back

Roles are from `starting_texts/*.md`. "No role text" means my grep of the starting texts found no mention.

| Route | Tool caller (file:line) | Command → role | Fields the caller uses |
|---|---|---|---|
| POST /events | stateservice.mjs:195; every send in jobevents, charter, noticestore, ifacestore, migrate | every acting command → all roles | {seq, at, duplicate}; 409 `conflict` for records |
| POST /push-lease, /write-lease | p4.mjs:266, 270 | every push / GitHub write → all | go, retryAt, waitMs. 2 s timeout, falls back to static share [R stateservice.mjs:220-234] |
| GET /write-pool, POST /write-pool/reserve | reports.mjs:123, 144 | `pool`, `pool reserve` → ARCH (no role text) | hour, minute, reserve, by_role, by_session |
| POST /uses/retire | migrate.mjs:608 | `uses migrate` → ROOT/ARCH, one-off | retired, bytes |
| GET /events | stateservice.mjs:269 | `state export` → ARCH | every event. **Whole log** |
| GET /brief | reports.mjs:43 | `brief` → ROOT, watcher, ARCH at start | text |
| GET /next | commands.mjs:1436, 1474, 1524; reports.mjs:52; interface.mjs askNext | next-job, round-done, dashboard, ask next, next-work → ARCH, coordinator | only `.charter` in next-job / round-done / nextPick |
| GET /owed | reports.mjs:60 | `owed` (no role text) | owed[] |
| GET /anomalies | reports.mjs:67, 110 | `anomalies`; `dashboard --html` → coordinator | the lists |
| GET /merge-queue | commands.mjs:983; reports.mjs:75, 113; ask next | **merge** (the gate) → ARCH; dashboard → coordinator | ready[].{pr, verdict, holders, uses_known}, not_ready[].why |
| GET /build-states | commands.mjs:783, 1372; notify.mjs:503, 694, 713 | ready (told job), next-job, finished, round open, notify → ARCH, job | build_state, open_job |
| GET /build-plan | commands.mjs:1374; ask next, ask ahead | next-job; ask → ARCH, coordinator | frontier, slots.holders, plan, held, owed lists |
| GET /ledger | reports.mjs:83 | `ledger` (no role text) | all |
| GET /depends, /happened, /why, /moved, /told | interface.mjs | `ask …` → coordinator | printed, cut to 8,000 bytes |
| GET /uses | jobevents.mjs:285; usesread.mjs:46, 369, 411; usesstore.mjs:388, 448; noticestore.mjs:91, 110; migrate.mjs (5 places) | push, test, merge, close, notify, check, related, uses, uses migrate/verify → job, ARCH | modules[m].{set, commit, blob, rows}, pending, branch, past, stale, migrated, caps |
| GET /uses/rows | usesstore.mjs:279 | notify → ARCH | rows naming changed providers; also names `*`,`^` with kinds=outside [R usesread.mjs:476, 654; usesstore.mjs:337] |
| GET /uses/module | usesread.mjs:146, 704; usesstore.mjs:181, 298 | push, test, check, related, notify, uses verify, state export --uses → job, ARCH | a module's whole set (paged), its ids, a branch's set, or a merge's before/after set |
| GET /iface | ifacestore.mjs:90 | push preflight, notify → job, ARCH | record |
| GET /notice/reasons | noticestore.mjs:153, 242, 404; noticemigrate.mjs:152, 172 | notify, open, related, test, notify --sweep, notice migrate/verify/export/orphans → ARCH, job | heads; text pages |
| GET /job-notices | noticestore.mjs:122 | notify, ready/test via jobView → ARCH, job | notice_seq, notices[] |
| GET /statuses | p4.mjs:259 (pacing probe, any role); reports.mjs:92 | `statuses` → coordinator | roles, counts |
| GET /dashboard | reports.mjs:103 | `dashboard` → coordinator | all |
| GET /records | stateservice.mjs:137 | state read, every command through recordStore; the stop probe → all | each record's data, seq, at, by |
| GET /state | charter.mjs:45, 69; migrate.mjs:313; compare.mjs:73 | `charter`, `plan` (only `.charter` / `.plan`); **reconcile** (all `jobs`); **compare** (all `jobs`, `modules`) → ARCH, ROOT, PROCESS | 12.5 MB answer to print one field |
| GET /stats | none in tool/lib | PROCESS by hand | — |
| POST /admin/rebuild | **none** | — | — |

**Routes nothing in the tool calls:** POST /admin/rebuild; GET /stats. /stats also serialises the whole 12.5 MB state on every call just to report its length [R worker.js:639].

**Data nothing reads:**
- `snapshot` table; `uses_projected` map and its 64 events.
- `record.put` bodies after the write (the fold reads only `stop` and `round` content at fold time).
- `module.declared` bodies; every stub body.
- `uses.slice` / `uses.set` bodies of live sets: a duplicate of `uses_rows`, read only by a table rebuild and by `state export`.
- `uses_past` entries of conversion merges.
- `notice_answered` entries after their merge leaves the tranche.
- `charter_log`, and `scope_log` entries older than the charter.
- `received` column; `hash` except for the duplicate check.

**Readers that need history or a past state, and how far back**

| Reader | Reads back to | Code |
|---|---|---|
| `?asof=` on every view (flags on brief, next-work, owed, anomalies, merge-queue, ledger, statuses, ask) | **The first event**: refolds the whole log on each call | worker.js:321-325, 529. No role text names `--asof` |
| Refold on a reducer version change | The first event | worker.js:194-207 |
| Uses tables rebuild (form change, /admin/rebuild) | Every uses event | usestable.mjs:398-432 |
| `state export` | The whole log | migrate.mjs:67 |
| `reconcile`, `state import`, `compare` | Every job row ever | migrate.mjs:284-313; compare.mjs |
| `ledger` (and the dashboard's fallback counts) | Every job ever (medians over all) | views.mjs:552-592 |
| `ask happened` | Every job row, plus the last 1,000 effects | views.mjs:274-310 |
| Settled, clause 3 (`doneOf`) | The module's **newest job that is not a nothing-to-change close**, its last run and `notice_at`. Unbounded age | reducer.mjs:339-353 |
| `signal_at` vs newest job's opening | The module's newest job's opening time | reducer.mjs:346 |
| Late `notice.arrived` | The merged job of the notice's `pr`: its `kind`, `merged_at`, state | reducer.mjs:955-973, 297-303; history.mjs:127 |
| A late block (`mergedAfter`) | Merged jobs of the blocking modules after the block's time | reducer.mjs:852 |
| `lastHold` (free-since time) | Jobs of used modules ended after the ready job's pass | views.mjs:358-367 |
| Dashboard "this round" counts; ledger.round | Jobs ended since `round.since` | views.mjs:827-830, 576-590 |
| Owed archive / notify | Ended job's `started_by`, `merged_by`, `session`, until done | views.mjs:526-533 |
| Reasons heads' carrier | Ended job rows' `carried` | noticereasons.mjs:301-313 |
| Brief for a job | All jobs of that session | views.mjs:893-900 |
| Statuses "generations" | Every session ever, archived included | views.mjs:627 |
| `ask why` | Latest re-entry per module, 8 causes | history.mjs |
| `ask moved` | Current and previous round, 1,000 moves each | history.mjs:19-20 |
| `ask told` | 200 merges of the current tranche, plus any still owed | history.mjs:22, 76 |
| Notify's before/after uses read | The merge's replaced sets, until `notify.done` | usesread.mjs:405-416 |
| Record version's "by" | The event of the record's last write (a join on `events`) | worker.js:336, 627 |
| Duplicate check | Every key ever | worker.js:355 |
| Test record's "notices the run came after" | Not in the store today. `job.tests` carries no notice count; `notice_seq` is in the GitHub test record and job block | testrecord.mjs:7, 50 |
| "Measuring itself" (PDF p17) | No code reads such measures today | [I] |
| The round's account (design 3b §4) | Coordinator's reading of dashboard and round record; no dedicated route | [I] |

---

## 3. When each record's need ends

| Data | Need ends when (reader) | PDF p13 rule | Today |
|---|---|---|---|
| Open job's facts (head, ready, runs, block, notices) | Merge or close | "branch records and failed runs until it merges or closes" | Row kept for ever |
| **Merged job: last pass, `merged_at`, `kind`, `module`** | The module's next job merges (`doneOf`); or `notify.done` and the last late notice for `merged_at`/`kind` | "a round's records when the round ends" — **conflict**: settled needs the pass after the round ends | Kept for ever |
| Closed job | At close, save `nothing_to_change` and an owed archive. `reconcile` still reads it | at close | Kept for ever |
| A notice (who was told of which merge) | The told job passes after it, records no change, or the sweep answers it | "until the told module passes after it" — agrees | `history.merges` to 200; `notice_answered` for ever; waiting-work entries until cleared |
| Notice reasons text | Same as the notice | Not a stored kind at all in the PDF: "the tool works it out from the interface records and the uses records" | 2.55 GB; 711 sets (0.60 GB) carried by no job, the waiting notices; 457 (1.95 GB) on open jobs |
| Replaced uses set | That merge's `notify.done` | agrees | Kept; **never released for conversion merges** |
| Branch uses set | Branch merges or closes | agrees | Works |
| Replaced interface record | That merge's notices sent | agrees | Keeps the newest 2 per module regardless of notify |
| Round window (moves) | Round ends, and its account is given (req 46) | "when the round ends" — **conflict**: the account is given after | Current and previous kept |
| Effects log | No hard reader; `depends` wants "held since" | — | 1,000 cap |
| Sessions | Archived and nothing owed | — | Kept for ever |
| Record versions | Next write | not kept | Every version in the log |
| Leases | Window passes | — | Pruned |
| Event keys | Until no re-send can occur (section 5) | "log cut at a saved state" | For ever |

Where the PDF and a real reader disagree:
1. **Settled needs the last passing run after the round ends** (above).
2. **PDF p17 measures need past notices, responses and interface changes** after the notice is deleted.
3. **Req 46's round account** needs the ended round's figures.
4. **Late notices need the merged job's `merged_at` and `kind`** after the merge.

---

## 4. Requirements matrix (those that touch the store)

"Thin" = tables are the record, a log of small facts cut at a saved state.

| Req | The store must give | Today | Under "thin" | Risk |
|---|---|---|---|---|
| 1 order | module order, providers | `modules` | same | none |
| 2 build plan, settled | per module: converted, state, open job, notice open, standing pass at current code, frozen; in under 200 ms | `modules`, `jobs`, /build-states, /build-plan | needs a **standing-pass field on the module row** | **breaks if ended jobs are deleted without it** |
| 3 frozen until next round | frontier, round | core | same | none |
| 4, 6 purposes, rounds | plan, charter, round | core, `round` record | same | `plan.set` re-send (section 5) |
| 5, 7 blocked conversions, third fail, twice-blocked | own fail count, block history of the open job | module row, job row | same while open | none |
| 8–11 slots, order, refill | open jobs' states, session liveness, slot number | `slot_holders`, `sessions`, standing-notes | same | none |
| 12–15 tests, pass stands | test runs of the open job: commit, pass, notices before | `jobs[pr].tests`; notice count only on GitHub | add the notice count to the run | none |
| 17–20 merge gate | /merge-queue within the 3 s call | views | same | none |
| 19, 25 notices | unhandled notices per module and job; nothing told twice | `notice_at`, `notice_carried`, reasons, waiting-work | a notices table | **"nothing told twice" breaks if the notify-done mark or keys go** |
| 21 merging goes on during a notice | writes not blocked by notify's reads | bounded pages | same | keep page bounds |
| 22 drop | `tranche.dropped`, `uses.copy` | works | same | none |
| 23–24 who is told | current uses rows by provider+item; before/after interface | /uses/rows, /iface, past sets | same, replaced rows until notices sent | **wildcard deletion** (conflict 7) |
| 26–28 stop | stop record | `records` | same | none |
| 31 one source; every fact as it happens | — | yes | yes | none |
| 32 fail alike | 4xx/5xx to the tool | yes | same | none |
| 33 one act one fact, ordered by counts | seq | yes | keep a counter | none |
| **34** replay from saved state; cut only there | saved state + log tail | no cut ever | section 5 | design needed |
| **35** nothing compares or repairs | — | `reconcile`, `import`, `compare` exist; ROOT's text names reconcile [R root.md:25] | — | **conflict 6** |
| 36 uses read a piece at a time | paged reads | yes | yes | none |
| **37** fill before read; rebuild from code; facts from own backup | a backup of facts | none taken | section 5 | **missing today** |
| 39 not slow civicsmith | budgets (section 6) | 9.2 GB, 12.5 MB state | improves | — |
| 41 one way back | roles, handovers, round, open jobs | `records` | same | none |
| 42–44 dashboard | /dashboard, /anomalies, /merge-queue | views | same; "merged this round" needs ended jobs of the current round | keep till round end |
| 45 short answers | next, depends, **happened**, **why came back** | /happened, /why | `why` survives; `happened` shrinks to open jobs and this round | owner to accept |
| 46 round account, tranche report | round figures | dashboard; tranche report is "only from what git and GitHub hold" [R design/03b §5] | tally at round end | conflict 3 |

Design rules beside the PDF:
- **design/04 §4**: "a small fixed set of records, each rewritten in place", one writer each. The `records` table already is that; only the log copies violate it.
- **design/06c §5**: the owner's rule itself.
- **design/02 §4**: settled needs "a standing own-test pass" — the same reader as req 2.
- **design/04c, root.md, watcher.md**: ROOT and the watcher read handover, roles, wakes, stop, lanes and the brief. All small records; no history.
- **design/04 §11**: a role's generation "is kept in that role's handover record", so statuses need not scan all sessions.

---

## 5. Saved state, log cut and backup (req 34, 37)

**What exists today**
- `state_rows` + `state_meta.seq`: the state is saved in the same transaction as each event [R worker.js:375-381]. So a saved state exists at every event; nothing uses that to cut.
- `snapshot`: dead. R2 binding `P4STATE_R2`: reserved, unused [R wrangler.toml:26-31].
- `p4 state export`: records plus the whole log to one JSON file [R migrate.mjs:53-75]. At 9.2 GB it holds every event in one array in the tool's memory; whether it completes is [U] (it could not on 9 Dec before the paging fix [R store-check-09dec]).
- `state import` rebuilds only what GitHub holds. Store-only facts would be lost: charter, plan, sessions, notice carried/answered, uses, reasons.
- No point-in-time recovery is used or mentioned in the service code [R grep]. Cloudflare's SQLite Durable Objects offer one for 30 days as I recall from public documentation; not verified in this session [U].

**What still reads the log, so must move before a cut**
1. Refold on reducer change → becomes a table migration.
2. `?asof` → dropped.
3. Uses rebuild → from code (the rule says so).
4. Interface record body read by seq [R iface.mjs:72] and reasons text read by seq [R noticereasons.mjs:432] → own tables.
5. Record "by" join [R worker.js:336] → a column on `records`.
6. `usesRetire` finds events by key [R usestable.mjs:356] → gone with the bodies.
7. The duplicate check.

**What the duplicate check protects, and for how long a key must be remembered**

| Fact | If the key is forgotten and it is sent again | Who re-sends | Remedy |
|---|---|---|---|
| `job.opened` | On an ended pull request the fold **makes a fresh open job** [R reducer.mjs:738-757]. `sameOpening` only covers the older wider body [R worker.js:126-131] | open on restart; import/reconcile, any time | Tombstone per ended pull request; fold ignores an opening for one |
| `job.merged/closed/tests/head/ready` | Ignored for an ended job; a run would be appended to an ended job | reconcile; `merge <n>` on a merged pull request | Same tombstone |
| `job.blocked` | Counts a second block → "blocked twice" → held-flaw | reconcile always sends it [R migrate.mjs:284-295] | Block's own time on the row |
| `notice.arrived` | **Sets `notice_at` on open jobs (their pass falls) and re-enters settled modules** | a re-run of `notify <pr>` (happened 11 Dec [R worker.js:350]) | Keep "notify done for merge n" as long as the merge can be re-notified |
| `notify.done`, `uses.merged`, `tranche.dropped` | harmless, or re-applies a merge of sets | re-runs | merge row |
| `plan.set` (content-hash key) | **Resets `current` to 0** [R reducer.mjs:717] | a re-run of the same `plan set` | Compare with the stored plan |
| `session.created` | **Overwrites the row with `archived: null`** [R reducer.mjs:1003] | `sessions --from` | Do not overwrite an existing row |
| `owner.words`, `charter.set`, `scope.widen` | Appends a duplicate | re-runs | Compare with last |
| `record.put` | Updates carry a random id and the base check, so only seconds | — | none needed |
| `uses.slice` / `uses.set` | A retired whole set re-sent can complete and become current | re-run at an old commit | Upsert by (module, line, row id) |

A full key list is cheap: 99,145 keys at about 150 B is about 15 MB [I]. So either (i) keep a bare key table (key, hash, seq; no body) for as long as wanted, or (ii) make each fact idempotent by its row and keep keys only since the last saved state. The rule's "cut at each saved state" points to (ii) with tombstones.

**What "restore facts from the store's own backup" needs**
- A defined saved state: a consistent copy of the fact tables written somewhere other than the object (R2, or the platform's recovery point), at a fixed moment (each round end; or daily).
- A log of fact events since then, bodies kept, deleted when the next saved state is confirmed.
- A restore command: load the saved state, replay the tail, then rebuild uses and interface from code.
- A statement of which tables are facts (backed up) and which are worked out (not).

---

## 6. Operational constraints

**Documented limits** [R process/research/admin-tool-27nov/f-cloudflare-docs.md:17, 28-45]
- 10 GB per object; 8 MB per string or row (the code assumes 2 MB [R worker.js:18]); 100 KB per statement; CPU 30 s per request (configurable to 5 min); 128 MB memory.
- Billing: rows read $0.001/M after 25 B a month; rows written $1/M after 50 M a month (deletes count); storage $0.20/GB-month after 5 GB.
- One request at a time; everything else queues.

**Incidents**
- 9 Dec: 152 out-of-memory resets from whole-set answers (to 45 MB) and 1,000-event pages; each reset fails every request in flight [R store-stalls-09dec].
- 9 Dec: pushes of 30–39 s killed for CPU (a per-row scan of `uses_names`, 330 M rows read each); every queued request failed. Lesson recorded: key deletes on rowid or a whole index.
- 9 Dec: `/stats` totalling bytes held the object 9 s.
- 10 Dec: reads unmetered; 1.6 billion rows read in 25 minutes by one notify [R store-page-reads-10dec].
- 10 Dec: the waiting-work record passed 256 KB and every notify was refused [R worker.js:19-21].
- 10 Dec: 54 notice entries lost to a whole-record overwrite; led to the base check [R worker.js:358-362].
- 23 Nov: `notify` out of memory on the tool's side (not the store) [R notify-out-of-memory-23nov].

**Guards in the code**
- Write meter: stop at 40 M rows read, log at 2 M [R worker.js:91-93].
- Change sets of 20,000 rows or more formed in the alarm [R :91, :254].
- Page caps: events 8 MB, uses 8 MB, reasons 4 MB; request 1.86 MB.
- Alarms drive rebuild, deferred forming and the takes-in drop [R :314-319].

**Measured latency, 13 Dec** [M, one client, includes network]

| Route | Time | Answer |
|---|---|---|
| /stats, first call (object just loaded: `written.flushes` 1) | 1.01 s | 344 B |
| /stats, warm | 0.17–0.23 s | — |
| small views (next, build-states, build-plan, merge-queue, dashboard, anomalies, owed, brief, why, job-notices) | 0.09–0.15 s | under 30 KB |
| /records | 0.16 s | 363 KB |
| /uses | 0.38 s | 117 KB |
| /ledger | 0.48 s | 347 KB |
| /uses/rows?names=plane&limit=5 | 0.61 s | 13 KB |
| /told?pr=2222 | 0.20 s | **466 KB** for an answer the tool cuts to 8,000 bytes |
| /state | 0.66 s | 12.5 MB |

Cold start today is a read of the saved state (about 1 s), not a refold [M `loaded.how: snapshot`]. A refold of the whole log (a reducer version bump, or any `?asof`) reads the full log; its time at 9.2 GB is [U], and the code avoided a version bump at 900 MB for that reason [R reducer.mjs:149-150].

**Suggested budgets, from what callers wait for**

| Class | Caller's wait | Budget |
|---|---|---|
| Leases | 2 s, then falls back | under 50 ms; never behind a request over 1 s |
| Gate and pick reads (merge-queue, build-states, build-plan, next, job-notices, records) | 3 s default, retried at 2/5/10/20 s [R stateservice.mjs:37, 52] | under 200 ms, answer under 100 KB |
| Small fact writes | 3 s | under 300 ms, under 1,000 rows written |
| Bulk pages (uses, reasons, events) | 60 s | under 2 s and 8 MB a page |
| Any request | — | never over 5 s; heavy work in the alarm in bounded steps |
| Cold start | — | under 500 ms: saved state under 2 MB (drop `history.merges`) |
| Size | — | under 5 GB (the rule); expected under 1 GB after cleanup [I] |

---

## (a) Target store: kind of data | keep as | key | delete when | readers

| Data | Keep as | Key | Delete when | Readers |
|---|---|---|---|---|
| Module | row: order, providers, converted(+at), build state, fail count, re-entry pending, notice open, signal time, **standing pass {commit, at, pr}**, **held since**, latest re-entry cause | module | module removed from the list | every view; settled |
| Open job | row + child rows (runs, block, notices carried) | pr | merge or close → becomes a tombstone | merge gate, next-job, dashboard, owed |
| Ended job tombstone | row: pr, module, kind, state, ended at, nothing-to-change, session, started/merged by | pr | round ends **and** archive done **and** notify done; a bare (pr, state) marker stays while reconcile exists | late notice, lastHold, round counts, owed, reconcile |
| Merge record | row: pr, module, commit, kind, at, what it changed, notify done at | pr | notify done and round ended | notify re-run guard, owed |
| Notice | row: merge pr, provider, told module, changed items, state (untried/failed/carried by job n), sent at | (pr, provider, module) | job passes after it, records no change, or the sweep passes | merge gate, ready, next-job, round-done, related |
| Notice reasons text | **not stored** (worked out from the notice's changed items joined with current uses rows) — or, if kept, child rows of the notice | (notice, part) | with the notice | related, test, notify --sweep |
| Uses rows | rows, per module and line (current, or a job's branch) | (module, line, row id) | replaced at merge → after that merge's notify done; branch → at merge or close | notify, check, related, push, test |
| Uses names index | rows | (name, item, row) | with its row | notify |
| Interface record | row | (module, digest, means version, reader) | replaced → after that merge's notify done | push preflight, notify |
| Shared-state records | rows, rewritten in place, with seq, at, by | key | never (fixed set) | all roles |
| Round | row + per-module rows instead of one 122 KB value | (tranche, round, module) | round ends, after its account | next-job, round-done, dashboard |
| Plan, charter, stop, slots, frontier, marks, migrated mark | one row each | name | replaced in place | views |
| Sessions | row | session | archived and nothing owed | statuses, owed, anomalies |
| Owed archive / owed notify | rows | pr | done | owed, ask ahead |
| Round tallies (if kept) | row | (tranche, round, name) | written to GitHub at round end | round account, measures |
| Leases, reserve | rows | id | window passes | pacing |
| Fact log | rows: seq, key, kind, at, actor, body (small facts only; never uses, interface, reasons or whole records) | seq | at each confirmed saved state | restore only |
| Counter | one row: next seq | — | never | ordering (req 33) |

Dropped outright: `snapshot`; `uses_projected`; `uses.projected` events; stubs; `record.put` bodies; `module.declared` bodies; `uses.slice`/`uses.set` bodies; `history.merges`; `notice_answered`; `effects_log`; `charter_log`; the ten unsent kinds; `?asof`; `/admin/rebuild`; the state serialisation in `/stats`.

## (b) Conflicts, each as a question with options and a recommendation

1. **Settled needs a passing run at the module's current code after the round ends; the PDF deletes a round's records at round end.**
   - A: keep ended jobs for ever (today).
   - B: copy the standing pass onto the module row at merge; delete the job at round end.
   - Recommend B.

2. **PDF p17 measures need past notices and responses; the owner's notices table deletes a notice when handled.**
   - A: no measures.
   - B: small tallies per round, counted at the act, written to GitHub at round end.
   - C: keep handled notices to the tranche's end.
   - Recommend B. The catch: a tally is a second figure beside the facts, which the PDF's "calculated when read" wording does not quite allow; the owner should say so.

3. **Req 46's round account is given after the round ends; the PDF deletes then.**
   - A: keep the previous round until the next ends (today's window).
   - B: the tool writes the account's figures to GitHub at `round open`, then deletes.
   - Recommend B ("history that matters lives in GitHub").

4. **Req 45 names "what happened" and "why a module came back"; both read history.**
   - A: keep `effects_log` and all jobs.
   - B: `why` from one cause field on the module row; `happened` limited to open jobs and the current round.
   - Recommend B.

5. **`--asof`, `ledger`, `anomalies`, `owed`, `merge-queue`, `next-work`, `pool`, `words` are in no role's starting text.** `--asof` alone forces the whole log to stay.
   - A: keep.
   - B: remove `--asof` and `ledger`; keep the rest as plain reads of current tables.
   - Recommend B.

6. **Req 35 says nothing compares or repairs; `reconcile`, `state import` and `compare` do, read every job ever, and can resurrect ended jobs once rows and keys go.**
   - A: keep them and keep a (pr, state) marker for every pull request for ever (about 100 KB).
   - B: remove reconcile and import after bring-up; restore comes from the backup.
   - C: limit them to open pull requests.
   - Recommend C now, with the marker of A as the guard; B once a backup exists.

7. **Deleting wildcard uses rows (`*`, `^`).** Three readers are at stake:
   - notify asks for them [R usesread.mjs:476, 654; usesstore.mjs:337];
   - a module **not yet converted** is still told through them (`anyEarlier = !cleared && …` [R notice/notice.mjs:1176]);
   - whole-set readers (check's order test [R notice/check.mjs:672], the conversion report on `ready`, `uses <module>`, `uses verify`, `state export --uses`) put the uses file together again from **all** rows and fail if any is missing [R usesrows.mjs:66-90].
   - A: delete them for every module.
   - B: delete only a converted module's, and change the whole-set readers to work from the code in the checkout.
   - C: keep the rows but leave them out of the names index.
   - Recommend B; verify each whole-set reader first. On civicsmith every module is converted, so no notice is lost there [I from the build states].

8. **"Uses table = current references plus jobs' branch rows" leaves out the replaced set notify reads until a merge's notices are sent** (PDF p13 keeps it).
   - Recommend keeping the PDF's rule, and releasing a conversion merge's replaced set at the merge (it tells no one).

9. **Notice reasons: 2.55 GB of text.** The PDF calls a notice "worked out"; only "that it was sent, and to whom" is a fact.
   - A: store the text in a table (still gigabytes while 457 sets sit on open jobs).
   - B: store the notice's changed items only; work out the places when read from the told module's current uses rows.
   - C: cap a set's size.
   - Recommend B. It changes what a told job sees (places as they are now, not as at the merge); needs PROCESS's check against `related`.

10. **Is the notify-done mark a "fact kept once no function reads it"?** Without it a re-run of `notify <pr>` tells everyone twice (req 25).
    - Recommend keeping it on the merge record until the round ends, and having notify refuse a merge already done unless forced.

11. **`round` (122 KB) and `waiting-work` (191 KB) are single records that grow without bound** (PDF "no single record grows without bound"; 10 Dec incident).
    - Recommend rows: notices to the notices table, flaws and round modules one row each.

12. **Handover, roles, lanes, wakes, standing notes are written by hand; the PDF puts hand-written text in GitHub, design 04 §4 puts them in the shared state.**
    - Recommend they stay in the store as records (40 KB in all; design 04 §4 forbids running records as commits). The owner should confirm.

13. **The owner's words (14 kept in the store) versus design 04 §4 "the owner's decisions are not kept here".**
    - A: drop.
    - B: keep the last three for the brief.
    - Recommend A, or B with a cap.

14. **Test record: the PDF has the notices a run came after in the store and only pass/fail on GitHub; today the full record is on GitHub and the store's run has no notice count; import reads GitHub back.**
    - Recommend adding the count to the stored run; treat the GitHub copy as a later change.

15. **Requirements in GitHub only.** The store holds no requirement file, but `requirement.changed` carries a requirement's words (cut to 200) and the round record carries the scope. The scope is ARCH's act, so a fact.
    - Recommend: the signal names the module and the merge only; no requirement words.

16. **"Cut at each saved state" versus a duplicate check that needs keys.**
    - A: bare key table kept (about 15 MB).
    - B: row-level idempotency plus tombstones, keys only since the last saved state.
    - Recommend B, with the five dangerous re-sends of section 5 fixed first.

17. **What is the backup (req 37)?**
    - A: the platform's recovery point (unverified).
    - B: a saved state of the fact tables to the reserved R2 bucket at each round end, plus the log tail.
    - C: `state export` by hand.
    - Recommend B; test a restore before the first cut.

## (c) Unknowns, one measurement each

1. **Bytes per table and per event kind** in the 9.2 GB. Needs one bounded admin read (e.g. counts and summed lengths by kind in the alarm, or the platform's analytics); no present GET gives it.
2. **Whether deleting rows lowers the size the 10 GB limit counts**, or only frees pages for reuse. Delete a known amount on a test object and read `databaseSize`.
3. **Whether the platform's point-in-time recovery works for this object** and how long a restore takes. One restore of a test object.
4. **Refold time of today's log** (affects any step that bumps the reducer version before the cut). Time one on a copy, never on the live object.
5. **Number and bytes of `record.put` events** ("every version of every record").
6. **Whether `state export` completes at 9.2 GB.** Do not try on the live store while work runs.
7. **Row count and bytes of `uses_names`**, and the share that are `*` / `^`.
8. **Which whole-set readers still need non-reference rows** once uses data lives only in the store: run `check`, `ready` (conversion report), `uses`, `related` against a set with the wildcard rows removed, on a test product.
9. **Whether reasons worked out from current uses rows give the same related tests** as the stored text: compare over the last few merges, as `uses verify --reads` does for notify.
10. **Who runs `p4 words`** (14 entries exist; no role text names it) and whether any session uses `ledger`, `owed`, `anomalies` or `--asof` in practice: a search of the Worker's request logs by path.
11. **The 104 notices owed since 2–4 Dec**: whether notify was ever run for them, or they are import leftovers to clear once.

Files this rests on: `/home/user/process4/service/src/{worker.js, reducer.mjs, staterows.mjs, usestable.mjs, usesrows.mjs, iface.mjs, noticereasons.mjs, history.mjs, views.mjs}`, `/home/user/process4/service/wrangler.toml`, `/home/user/process4/tool/p4.mjs`, `/home/user/process4/tool/lib/{stateservice, jobevents, reports, interface, commands, migrate, compare, charter, noticestore, usesstore, usesread, ifacestore, testrecord}.mjs`, `/home/user/process4/starting_texts/*.md`, `/home/user/process4/design/{02-modules-jobs-tests-and-the-notice, 03-tranche-rounds-walks-and-release, 03b-the-tranche-and-release, 04-roles-and-sessions, 06c-the-tool}.md`, `/home/user/process4/process/decisions/store-use.md`, `/home/user/process4/process/research/{store-stalls-09dec, store-check-09dec, store-page-reads-10dec, notify-out-of-memory-23nov}.md`, `/home/user/process4/process/research/admin-tool-27nov/f-cloudflare-docs.md`, and the owner's PDF (all 18 pages read).

Not read in full: `service/src/transition.mjs`, `tool/lib/round.mjs`, `notify.mjs`, `panel.mjs`, `build/05-the-records-and-following.md`, `design/04c-root-and-the-watcher.md`, `design/02e-notice-internals.md`. Statements about them are from greps and are marked [I] where they matter.
