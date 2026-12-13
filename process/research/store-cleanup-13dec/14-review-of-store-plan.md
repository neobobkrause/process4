# Adversarial review of the store cleanup plan (reports 12 and 13)

## Verdict

As written, the plan would not leave an operational system. The first step (strip the log) is sound in principle, but the plan around it has gaps that cause silent wrong notices or an outage:

- A whole-log refold or uses rebuild after the strip is an outage or a silent wipe, and the plan disables only one of the triggers.
- The target schema drops two things today's merge and notify depend on: the stale-branch check and the replaced "before" rows.
- The log cut, as designed, re-opens ended jobs 90 days later and restarts sequence numbers at 1.
- Getting under 5 GB is tied to two undecided changes (notice redesign, wildcard rows). Without a re-order the store sits near 5 GB with 2.6 GB of reasons text and a log that cannot be cut.

With the corrections below it is workable. Nothing here was run against the live store; I only read code, reports and the experiment files.

Marks: **[R]** read in code, **[I]** inferred, **[U]** unknown.

---

## 1. Step C1 (strip rows from applied log bodies)

**1.1 No normal-operation reader needs the stripped fields. (note) [R]**
- Slice rows go into `uses_rows` / `uses_gone` when the slice arrives, not when the set is formed (`usestable.mjs:84-95`).
- Forming a change set reads its base from the tables only (`usesPlan`, `usestable.mjs:180-207`; `usesSettle` :233-243).
- Pending, ready-but-unformed and deferred sets are therefore safe.
- `usesRetire` reads only small fields by `json_extract` (:353-357).
- The duplicate check uses the stored `hash` column; only `job.opened` reads a body (`worker.js:355-357`).
- A refold of `record.put` needs only the key, except for `round` and `stop` (`reducer.mjs:1016-1041`).

**1.2 The strip is safe only while the tables stand at the log's top. (must fix)**
- Scenario: a strip step runs while `rebuilding` is true, or beyond the tables' cursor. Rows that were never applied (`worker.js:247`) are destroyed for good.
- Change: each step, in its own transaction, strips only `seq <= min(uses_meta.seq, state_meta.seq)` and only when `uses_meta.rebuilding = 0`. [R]

**1.3 C0 disables too little. (blocks)**
Four paths read the whole log or wipe the tables; the plan names two.
- **Automatic uses rebuild** at every load (`worker.js:209-214`). Load also runs after any failed write (:386) and a failed alarm (:316). After the strip it empties five tables and replays empty bodies. `/uses/rows` then returns nothing, so notify tells no one, silently. Replace it with a catch-up that applies events from `uses_meta.seq` to top (those bodies are still whole under 1.2), not just a refusal.
- **`/admin/rebuild`** (:643-653). Refuse all of it, not only the uses half.
- **Whole-log refold** on a `REDUCER_VERSION` or `STATE_FORM` change (:201-206). It runs inside the constructor and reads every body through `json_remove`, including 2.6 GB of reasons text. That is likely past 30 s of CPU, so the object could not start [I]. The code already avoided a bump at 900 MB (`reducer.mjs:149-150`).
- **`?asof`** (:321-325, 529) does the same per request. Refuse it in C0.

**1.4 A refold does not reproduce today's state anyway. (must fix)**
- The reducer has changed several times with "no version bump: an object keeps the state it folded" (`reducer.mjs:143-163`).
- So report 13's "the tables always equal the fold of every fact" is false today.
- Change: from C0, `state_rows` is the record. Fold changes ship as numbered in-place migrations. That mechanism must exist before pull requests 6 to 9, which all change the fold; the plan puts it in pull requests 10 and 11.

**1.5 Rolling the worker back below C0 after the strip re-arms the wipe. (must fix) [I]**
- "Way back: redeploy" is wrong once C1 has started.
- Do not record the strip by changing `uses_meta.form`: old code treats a form mismatch as "rebuild".
- Write down "never deploy a version below C0 again".

**1.6 The experiment's stub is not the plan's stub. (must fix) [R]**
- `store-plan/wk/worker.js:97` builds `{module, set, slice, of, retired, dropped}`.
- That drops `base`, `branch`, `commit` and `reader_version`, which the fold reads (`reducer.mjs:1137-1139`).
- Change: use exactly `json_remove(body, '$.rows', '$.gone')` as `FOLD_BODY` does (`worker.js:97`), and test fold equality on the real service code. That test has not been run.

**1.7 Space at 92% full. (note)**
- A shrinking UPDATE frees overflow pages before it writes; it allocates none. [I, standard SQLite]
- The plan creates a new `meta` table for the cursor, which does allocate a page. Keep the cursor in an existing table.
- Whether Cloudflare meters the write-ahead log, or refuses UPDATEs before the true limit, is [U]. Report 07 says only DELETE works at the limit.
- So C1 must run before the limit, and C0 should ship one DELETE-only emergency lever.

**1.8 The alarm chain. (must fix) [R]**
- One alarm per object; `append` overwrites it (`worker.js:382`); `pace()` re-arms only for rebuild or drop (:304).
- A strip driven by alarms stops silently after a failed alarm.
- Change: the alarm handler re-arms while the strip cursor is below top, and any request re-arms it.

**1.9 The census as sketched will stall the object. (must fix) [I]**
- `LENGTH(body)` on text reads every overflow page; that cost 7 to 9 s at 0.9 GB (`worker.js:632`). The experiment's step uses it too.
- Change: use `octet_length(body)` in seq-ranged steps, after confirming workerd has it.

**1.10 Restart mid-strip. (note) [R]**
One transaction per step with its cursor is atomic, so a restart is safe given 1.2 and 1.3.

**1.11 Lost by the strip. (note) [R]**
`state export` loses rows (`migrate.mjs:67`). `compare.mjs:76` reads one event only. Nothing consumes an export automatically.

---

## 2. Is C1 enough, and what goes first

**2.1 The 4 GB estimate is weak. (must fix)**
- It rests on 41 of 88 sampled events (report 07), stated as ±1 GB.
- C1 does not touch the `round` record versions (about 0.5 GB from 2 samples) or the reasons text (2.6 GB, measured).
- After C1 the store is about 4.5 to 5.5 GB, still over the rule.

**2.2 C1 is a treadmill unless new bodies stop being logged whole. (must fix) [R]**
- New slices and record versions keep arriving until cut-over, weeks later.
- Change: pull request 1 also stubs at insert time (`worker.js:376`) for `uses.slice` and for `record.put` other than `round` and `stop`.

**2.3 "End jobs 2204 and 2213 for 1.63 GB" is not the quick win report 07 claims. (blocks that step)**
- A plain close keeps the sets: "a job closed otherwise keeps its sets" (`noticereasons.mjs:250-252`). A replacement job carries them again. Only a merge, a nothing-to-change close, `notice.cleared` or `notice.answered` frees them.
- The retirement runs inside the one `job.merged`/`job.closed` transaction. It pulls every piece through `JSON.parse` in the isolate (:280-288, called from `worker.js:246`). For job 2204 that is about 1.1 GB.
- If it exceeds 30 s of CPU the transaction rolls back and the job can never be ended [I].
- Change: C0 rewrites it as an SQL `json_remove` in bounded alarm steps. Measure locally with 4,700 bodies of 240 KB first.

**2.4 `POST /uses/retire` needs no deploy. (note) [R]**
- It only stubs sets no index names (`usestable.mjs:375-382`). Estimate 1.6 GB, range 0.6 to 2.6, from 5 of 13 samples.
- Each call also scans all 99,000 events for `uses.projected` (:737-739), and it bypasses the write meter. Run one module per call, a small one first, with notify paused.
- C1 supersedes it; its only value is headroom today.

**2.5 The 66 conversion merges and 104 stale owed notices. (must fix before cut-over)**
- A `notify.done` for each conversion merge releases its past sets by real DELETEs (`reducer.mjs:1265-1271`; `usestable.mjs:105-108`).
- That is about 165,000 rows, 0.2 to 0.4 GB with names and indexes [I], and it un-pins 255 chain sets.
- It is safe: a conversion merge tells no one. But notify sends nothing for one (`jobevents.mjs:421`), so it needs an explicit act through the tool.
- The target schema has no past sets, so cut-over requires zero owed notices.

### First 24 hours, safest order

| # | Step | Deploy? | Frees | Evidence |
|---|---|---|---|---|
| 0 | Stop development, or at least hold notify and start no round. Read `/stats`: `rebuilding` false, `uses.at` equals `events`. | no | growth to 0 | measured |
| 1 | `/uses/retire`, one module a call, `screens-*` first | no | 0.6–2.6 GB | low |
| 2 | Deploy C0: guards of 1.3, catch-up, stepped SQL reasons retire, `octet_length` census, insert-time stubs, emergency DELETE | yes | 0 | — |
| 3 | Read the census. Take a recovery bookmark, only once tested on a scratch object. | — | 0 | turns estimates into measurements |
| 4 | C1 strip of uses rows | (in C0) | about 4 GB less step 1, ±1 | medium-low until census |
| 5 | Strip superseded record versions other than `round` and `stop` | (in C0) | under 1 GB | unknown |
| 6 | `notify.done` for the 66 conversion merges; decide the 104 owed | tool act | 0.2–0.4 GB of tables | inferred |
| 7 | Drain the notify backlog | no | +0.5 GB reasons, −0.4 to −0.7 GB past sets | measured per run |
| 8 | Answer or clear the notices on 2204 and 2213 | product act | up to 1.63 GB | measured size; needs step 2 |

Expected at 24 hours: 4 to 5.5 GB.

---

## 3. Target schema

**3.1 The stale-branch check is gone. (blocks)**
- Scenario: two jobs are open on one module (the fold allows it, `reducer.mjs:966`), or current is re-read under an open branch. The later merge's swap overwrites current with a reading that lacks the earlier merge's rows.
- Today `root !== cur.set` flags the module stale and the tool re-reads at the merge commit (`reducer.mjs:1231-1235`; `usescmd.mjs:343-378`). `mergeSwapDiff` (`ops.mjs:109-135`) checks nothing.
- Change: `uses_head` carries the current head's seq the line was copied from. The merge refuses the swap when it differs and the tool re-reads.

**3.2 The "before" rows are gone, and the two reports disagree. (blocks)**
- Report 12 conflict 8 keeps the replaced set until the notices are sent. Report 13 keeps "no before and after sets" and returns removed uids "for the length of the call".
- That forces the notice to be worked out inside the merge, which is the undecided redesign. Today notify runs hours later (PR 2367: merged 00:40Z, notices recorded 15:39Z).
- Change: at the swap, write only the removed and changed rows to line `-pr` and delete them at `notify.done`. This is small and needs no decision.

**3.3 `uid` is a weak hash with no collision handling. (must fix) [R]**
- `hash53` is two 32-bit FNV passes (`gen.mjs:9`).
- On a collision `INSERT OR REPLACE` silently drops a use, or the count check refuses every push of that module for ever (`ops.mjs:51, 61`).
- Change: 53 bits of SHA-256, and the tool detects a duplicate uid before sending. Or keep today's text row id; the cost is megabytes.

**3.4 The places blob has no format version, and a use does not name its files. (must fix) [R]**
- A decode slip silently changes which tests run.
- Every read of places by use must fetch all of the module's blobs: about 165 KB on average, a few MB for `plane` [I]. That is acceptable, but say so.
- Splitting a file "over 256 KB into parts" breaks the unique index on (module, line, file).
- The binary codec is optional. JSON per file with a names table costs roughly twice the bytes and can be inspected in SQL.

**3.5 Long item names were not measured. (must measure)**
- civicsmith items carry types of thousands of characters (`worker.js:24-26`). The synthetic names are about 12 characters (`gen.mjs`).
- `item` sits in the `uses_item` index and in the `notices` primary key, so long names overflow index pages and the "covering" lookup times do not transfer. [I]

**3.6 "Missing" and "none" look the same. (must fix)**
During a refill or after a restore, a module with no `uses_head` row must stop the tool, as `rebuilding` does today, not read as "uses nothing".

**3.7 Wildcard rows. (note)**
Keep the schema neutral: the tool decides whether to send them. Do not build "four counts in the head" before the owner decides. Products with no tranche branch still tell through them (report 08, point 9).

**3.8 Smaller points. (note)**
- The partial index is used correctly: `line = 0` is literal, and the primary key columns make it covering. [R]
- Copying current rows to a branch line costs about 5 MB for 13 jobs; fine.
- The interface "before" at `-pr` works. Notify must take the next merge's `-pr` row as its "after" when the module merged again before notify ran; the plan does not say so.
- `state_rows`: `history.merges` holds 7.7 MB of place strings read only by `ask told`, which the tool cuts to 8,000 bytes. Dropping the places there brings cold start under 3 MB with no decision.
- The waiting-work split needs a per-row version check and a compatibility path for hand writes (`commands.mjs:1183`). Defer it; insert-time stubs already stop its log growth.

---

## 4. Log cut and duplicates

**4.1 "Keys for 90 days plus a fold guard" is unsound. (blocks)**
- `reconcile` re-sends `job.opened` for every job pull request ever, whenever the store's job row does not show it (`migrate.mjs:284-330`).
- With the row deleted (pull request 12) and the key pruned, the fold makes a fresh open job (`reducer.mjs:738-757`).
- The guard cannot work, because the row it would consult is gone. The fault fires 90 days later.

**4.2 Sequence numbers restart after a full cut. (must fix) [R]**
- `facts.seq` is a plain `INTEGER PRIMARY KEY` and `appendFact` lets SQLite assign it (`ops.mjs:6, 161`).
- Once every fact is deleted the next seq is 1. That breaks record version checks (`worker.js:363-366`), `state.seq` and ordering by counts.
- Change: assign from the `meta` counter.

**4.3 Minimal safe retention. (must fix)**
- A permanent row per ended pull request: pr, module, kind, state, merged-at, notify-done. About 40 KB for civicsmith. The opening guard, late notices (`reducer.mjs:955-973`), `lastHold` and reconcile read it.
- Row-level idempotency for `plan.set`, `session.created`, `job.blocked`, `owner.words`, `charter.set` and `scope.widen`.
- Notify refuses a merge whose notify-done mark is set. Keep the mark for good, not "until the round ends": a re-run happened on 11 Dec.
- Keep all keys until the tranche ends, about 8 to 15 MB. The duplicate check reads them, so the rule allows it.
- Drop pull request 12 from this work. The jobs part is 526 KB, and deleting it needs a standing-pass field first.

---

## 5. Backup

**5.1 "Saved state plus facts after it equals the tables" is false for notices. (must fix) [R]**
- The trimmed `notice.arrived` carries `{module, provider, pr, n}`; the items live only in `notices` rows written without a fact.
- After a restore, notices of merges since the saved state are gone, and a job can merge on a pass that predates them.
- Change: either the fact carries the items, or the restore procedure re-runs notify for each merge after the saved state, with the before side recomputed from git.

**5.2 The restore procedure is incomplete. (must fix)**
It must list what is rebuilt and how: current uses and interface (refill, 13 to 68 minutes), each open job's branch line (push again), "before" rows of merges whose notify is not done. It must also say reads are refused meanwhile (3.6).

**5.3 The restore leans on `reconcile`. (must fix)**
Report 13 has `reconcile` re-send the last minutes' facts, while report 12 conflict 6 proposes removing it. Pick one. If it stays as disaster recovery, 4.3's permanent rows are mandatory.

**5.4 Blocking, tails and R2. (note)**
- Reading the tables synchronously is already atomic, so `blockConcurrencyWhile` is unnecessary at civicsmith's size.
- At ten times the size, 185 MB cannot be held in a 128 MB isolate; the design then needs streaming plus an idempotent tail.
- The five-minute tails are over-engineered. Use the platform's recovery point for a bad migration or corruption, and one R2 snapshot at round end and daily against loss of the object.
- The platform's production behaviour is [U]; test it on a scratch object before C1.
- R2: the binding is live in `wrangler.toml:25-27`, so the deployed worker implies the bucket exists [I]. Verify.

---

## 6. Cut-over

**6.1 The store cannot tell an old tool from a new one. (blocks) [R]**
- The tool sends no version header (`stateservice.mjs`).
- In mode 2 the plan refuses only an old tool's uses and reasons writes. An old tool's `notify` would still read the stale old tables through `/uses/rows` and send `notice.arrived`, a fact kind that is still accepted. The told set would be wrong.
- Change: the new tool sends a protocol header. In mode 2 every request without it is refused with the reason, except a small always-served set: `/records`, `/brief`, `/statuses`, the leases. Otherwise an old-tool ROOT or watcher cannot even learn to refresh. The stop probe and the per-command pacing probe use those routes.

**6.2 There is no rollback after the lift. (must fix)**
- "Mode 1" is impossible once new-tool writes have gone only to the new tables.
- A bookmark restore discards every fact since.
- Say so plainly. Keep the old tables as evidence only, and make the pre-lift proof strong.

**6.3 Verification is too thin. (must fix)**
Replace "told set of the last merge" and "a refill dry run on 5 modules" with:
- the told (module, item) sets of about 30 recent merges, the largest included (2367, 2222), compared under both;
- row and place digests for all 203 modules and every open branch line;
- `refill --all --dry-run` against the backfill before the stop. Nothing today checks current sets against the code (report 10, section 5);
- `related` on each open told job under both.

**6.4 Preconditions the plan omits. (must fix)**
No pending or unformed sets, no owed notifies, no rebuild in progress.

**6.5 Merge is two acts. (must fix)**
The GitHub merge and the store's `POST /merge` are not atomic. Re-running `p4 merge <n>` on an already merged pull request must complete the store side, and the job's line must survive until it does.

**6.6 Version move under the stop. (note) [R]**
It is allowed and leaves the stop untouched (`update-keeps-stop.md`). It takes two pull requests with required runs (`version-move.md`), so move the product to the both-forms tool before the stop.

---

## 7. Dependencies and order

**Can proceed with no other decision:**
- C0 guards, census, C1, insert-time stubs.
- The stepped reasons retire.
- Interface records as rows; a `by` column on `records`.
- Reasons text moved as it is into its own table with real DELETEs.
- The new uses tables with lines, the stale check and the `-pr` diff rows.
- Permanent ended-job rows and idempotent folds.
- Trimming `history.merges`.
- Dropping `?asof` (the rule already says no kept history).

**Must wait for a decision:**
- A `notices` table without reasons text.
- Deleting wildcard rows.
- Removing `reconcile` or `state import` (ROOT's starting text names reconcile).
- Measures and tallies.
- What the backup guarantees.

**The 12-pull-request order is wrong in three places:**
1. The in-place migration mechanism must come first, not tenth (1.4).
2. The log cut is chained behind the undecided notices table. Reasons must first move to a table as they are, so the events table can be dropped whatever is decided.
3. Pull request 1 lacks insert-time stubs and the guards of 1.3.

**Drop or defer:** the R2 tails, the binary codec, FNV uids, pull request 12, the waiting-work split, the `fact_keys` seq index.

---

## 8. Requirements at risk, and the 17 conflicts

**Requirements the plan as written can break:**
- **2** (settled): job rows deleted without a standing-pass field.
- **19, 25**: notices lost on restore (5.1); told twice after keys are pruned; an old-tool notify in mode 2 (6.1).
- **21**: if the notice moves inside the merge.
- **32, 41**: an old-tool ROOT or watcher shut out (6.1).
- **33**: seq restart (4.2).
- **34**: 5.1.
- **35**: the restore depends on reconcile (5.3).
- **37**: reads during a refill (3.6).
- **39**: a refold outage (1.3).
- Design 04 §4: per-row waiting-work writes without a version check.

**The 17 conflicts in report 12 (b):**

| # | Recommended option right? | Whose call |
|---|---|---|
| 1 | B is right, with the permanent ended-job row | engineering |
| 2 | No: take A. Nothing reads measures today, so the rule says store none | owner |
| 3 | Prefer A: the previous round is 148 KB, has a reader, costs no GitHub write | engineering |
| 4 | B is right | engineering; tell him |
| 5 | B is right | engineering |
| 6 | C plus the marker is right now; B later | owner (B only) |
| 7 | B is premature; keep the schema neutral | owner (pending) |
| 8 | Right; implement as `-pr` diff rows | engineering |
| 9 | B needs his decision and unknown 9 measured; a table meanwhile | owner |
| 10 | Right, but keep the mark for good | engineering |
| 11 | Right direction; defer | engineering |
| 12 | Right: they stay in the store | owner confirms (his two texts disagree) |
| 13 | Either | owner |
| 14 | Right | engineering |
| 15 | Right | engineering |
| 16 | Neither B nor report 13's 90 days: keep keys through the tranche, plus B's fixes | engineering |
| 17 | Recovery point plus periodic R2, no tails | owner (what loss is acceptable) |

Truly his: 2, 6-B, 7, 9, 12, 13, 17.

---

## The order I would run

1. Stop. Check the counters.
2. `/uses/retire` per module.
3. Local measurements (list below).
4. Deploy C0.
5. Census. Bookmark, if proven.
6. C1 uses strip, then record versions.
7. `notify.done` for the conversion merges; resolve the 104 owed; drain notify.
8. Lift the stop on the old paths.
9. Interface records and reasons text into tables as they are, with stepped retire.
10. New uses tables with the 3.1 to 3.6 fixes, behind the mode.
11. Backfill and all-module digests.
12. Tool that speaks both forms, with the protocol header; `refill`; `refill --all --dry-run`.
13. Version move.
14. Stop; cut over with 6.3 and 6.4; lift.
15. After clean days, drop the old uses tables.
16. Ended-job rows and idempotent folds.
17. Facts and keys tables with the seq counter; cut; drop `events`.
18. When decided: notices without text, wildcard rows.

## The three things I would change first

1. C0 scope: disable the whole-log refold and `?asof`, replace the rebuild with a catch-up, treat `state_rows` as the record, and put the in-place migration mechanism first.
2. Restore the two dropped safeguards in the target: the stale-branch check at merge, and the `-pr` before rows.
3. Decouple the log cut from the notice decision (reasons into a table as they are), and replace "90 days plus a fold guard" with permanent ended-job rows and a seq counter.

## Measure before touching the live store

- Fold equality before and after the real strip SQL, on the service's own tests and the civicsmith fixture.
- A strip on a local object filled to its size limit, with concurrent writes.
- Whether `octet_length` exists in workerd.
- A reasons retire of 1.1 GB in one transaction, as it runs today.
- Bookmark and restore on a scratch production object, and that the R2 bucket exists.
- The census: bytes by kind and by table.
- The length distribution of civicsmith item names, and `usersOf` timing with them.
- `/uses/retire` timing on one small module.

Files: `/tmp/claude-0/s/370817698961/scratchpad/reports/12-store-inventory.md`, `/tmp/claude-0/s/370817698961/scratchpad/reports/13-store-target-and-migration.md`, `/tmp/claude-0/s/370817698961/scratchpad/store-plan/ops.mjs`, `/tmp/claude-0/s/370817698961/scratchpad/store-plan/gen.mjs`, `/tmp/claude-0/s/370817698961/scratchpad/store-plan/wk/worker.js`, `/home/user/process4/service/src/worker.js`, `/home/user/process4/service/src/usestable.mjs`, `/home/user/process4/service/src/reducer.mjs`, `/home/user/process4/service/src/noticereasons.mjs`, `/home/user/process4/tool/lib/migrate.mjs`.
