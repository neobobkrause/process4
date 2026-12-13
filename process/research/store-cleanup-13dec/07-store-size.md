## Verdict

1. **How near:** 9.342 GB at event 95,713 (01:13Z, measured). The limit is 10 GB per object (read, Cloudflare limits page). Headroom is 0.66 GB if the limit is decimal, 1.40 GB if binary; which one is enforced is unknown.
2. **What `db_bytes` means:** it already excludes free pages (workerd source: `page_count − freelist_count` × page size). The 9.34 GB is live data, not a file that failed to shrink.
3. **Growth now:** only the notify backlog. Each run adds about 11–15 MB of `notice.reasons` text, about 10 MB of it for `plane` and `journey-check` (measured).
4. **Backlog of ~50 runs:** about +0.5 GB over about 4 hours, ending near 9.8–9.9 GB before anything is freed. That is too thin against a decimal limit; one outlier merge (PR 2367 holds 613 MB) would cross it.
5. **A normal round does not fit:** the average since 9 Dec is 88 MB an hour, so the limit is 7–16 hours of work away.
6. **How sure:** high on the size, the meaning of `db_bytes` and the growth driver. Medium on the split of the 9.3 GB (random sample of 88 events). Low on the exact reclaim figure (13 slices classified).
7. **Tonight:** no deploy is needed. Do not start a round. Either hold the notify backlog, or let it run with a hard stop at `db_bytes` 9.7 GB.
8. **First reclaim, no code change:** `POST /p/civicsmith/uses/retire`, one module per call, `screens-*` first. It stubs whole uses sets the log still holds but no index entry names. Estimated 1.6 GB (range 0.6–2.6).
9. **Second reclaim, product side:** end the open jobs whose sessions are archived. Their carried reasons sets total 1.63 GB (job 2204 `plane` 0.91 GB, job 2213 `journey-check` 0.41 GB) and retire automatically at merge or nothing-to-change close.
10. **Do not let it fill:** at the limit only DELETE succeeds, and every reclaim path in the service is an UPDATE to a stub. A full store cannot free itself without new code.

I sent only GETs, about 19.4 MB in total; nothing in the repository was changed.

## 1. What occupies the space

**Platform facts**
- 10 GB per SQLite-backed object on Workers Paid. At the limit, INSERT, UPDATE, `put()` and `sql.exec()` writes fail with `database or disk is full: SQLITE_FULL`; reads and DELETE still work. (read: developers.cloudflare.com/durable-objects/platform/limits; also `process/research/admin-tool-27nov/f-cloudflare-docs.md:17,61`)
- Cloudflare measures storage in decimal GB for billing (read, changelog via search). Whether the 10 GB is enforced on live pages or file size, decimal or binary: unknown.
- `databaseSize` excludes free pages (read: workerd `src/workerd/api/sql.c++:98-104`, fetched raw). The API docs say only "current SQLite database size in bytes".
- Freed pages are reused by later writes (inferred, standard SQLite). VACUUM and the page-count pragmas are not on workerd's allow-list (read via a summary of `util/sqlite.c++`, not seen verbatim).

**Split of the 9.34 GB**

| Part | Size | Status |
|---|---|---|
| `notice.reasons` text held | 2.38 GB | measured: all 2,138 index entries from `/notice/reasons?all=on`, 2,137 complete, 1 retired |
| `uses.slice` bodies not stubbed | ~4.1 GB (±1) | estimated: 41 of 88 random events, average 93 KB |
| `record.put` for `round` | ~0.5 GB | very rough: 2 samples, 212–256 KB each |
| Everything else in the log | < 0.1 GB | estimated from the sample |
| Uses tables (`uses_rows`, `uses_names`, five indexes) | ~2.6 GB | inferred as the remainder |
| State rows | 11.5 MB | measured |
| Records table | 0.6 MB | measured |

The sample method checks out: it estimated reasons at 2.0 GB against the measured 2.38 GB.

**Notice reasons, by carrier (measured)**
- 366 sets carried by an open job: 1.63 GB.
- 1,767 sets with no carrier and not answered (waiting work): 0.75 GB.
- By told module: `plane` 908 MB, `journey-check` 407 MB, `public-read` 335 MB, `file-safety` 222 MB, `connections` 136 MB.
- Sets replaced or ended are stubbed in the log already; about 11% of sampled events were reasons stubs.

**Uses tables**
- `/uses` shows 344 live sets: 203 current (509,181 rows), 15 on branches, and the before/after sets of 111 merges whose notify is not done.
- At least 974,430 rows; 62 sets have no row count in the index.
- Sampled rows average about 1.5 KB (5 modules, first page only; rough).

**Uses slices kept in the log**
- By design the log keeps every live set plus every set a live one was formed from (`reducer.mjs:1287-1293`): 344 live and 494 chain-only sets.
- Of 13 non-stub slices I classified, 5 belong to sets that no entry in `/uses` names. All 5 are whole branch sets of `screens-intake`, `screens-daily`, `screens-inquiry` and `screens-investigate`, 243–428 slices each (about 24–42 MB a set).
- That puts orphaned sets at roughly 38% of 4.1 GB, about 1.6 GB (inferred from a small sample).
- One kept chain root (`monitoring`) was 629 of 632 `takes-in` rows, a kind the tables no longer keep (`usestable.mjs:742-745`).

**Smaller items**
- `record.put` events are written whole on every change and never retired. `waiting-work` is now 419 KB a write and `round` 150 KB (measured from `/records`). No `waiting-work` put fell in the 88 samples, so its total is unknown but probably under 1 GB.
- Interface records: none in the sample; `IFACE_KEEP = 2` per module (`iface.mjs:15`).
- The `snapshot` table is emptied on every load (`worker.js:208`). Leases are pruned by DELETE (`worker.js:407,430`).

## 2. Growth

- **Driver (measured):** events 95,601–95,639 were 37 `notice.reasons` pieces (8.48 MB) and 2 `notice.carried`. The earlier 80.7 MB over 473 events and the 10.9 MB over the last 66 events both match one notify run each.
- **Per run (measured, last 30 merges):** 20 runs hold 11–17 MB, 10 hold about 0.2 MB. The typical run sends `plane` 7.0–7.5 MB and `journey-check` 3.0–3.2 MB, then `public-read` 2.3 MB or `following` 0.4 MB. The `plane` set is about the same size at every merge (14,779 reasons for PR 2457).
- **Why it accumulates:** those sets are carried by open jobs 2204 and 2213, whose sessions are archived (`/anomalies`, measured), so one more 10 MB lands per merge until those jobs end.
- **(a) Backlog only:** about 50 runs × ~10 MB ≈ +0.5 GB at about 5 minutes a run (8 runs in 40 minutes, measured). Each `notify.done` deletes that merge's past sets from the tables (`reducer.mjs:1265-1271`, `usestable.mjs:105-108`). The 46 recent un-notified merges pin about 330,000 rows, perhaps 0.4–0.7 GB, so the net could be flat. But those rows go only once no other entry names the set, so the peak comes first (inferred).
- **(b) Normal round:** 1.987 GB on 9 Dec 13:35Z (read, `process/research/store-check-09dec.md:10`) to 9.331 GB on 13 Dec 01:05Z is 88 MB an hour on average. Headroom lasts 7.5 hours (decimal) or 16 hours (binary) of average work.

## 3. What already reclaims space

All of these overwrite an event body with a small stub, keeping seq, key and hash. None deletes an event row.

| Path | Where | Runs automatically? |
|---|---|---|
| `usesRetire`: sets no longer kept | `usestable.mjs:350-372`, called from `usesFollow` at `worker.js:255` | Yes, on each uses event |
| `usesKeepLive`: DELETE of non-live rows in the tables | `usestable.mjs:105-114` | Yes |
| `reasonsFollow` / `reasonsRetire` | `noticereasons.mjs:258-293`, `worker.js:246` | Yes: on a newer whole set, the carrier job's merge or nothing-to-change close, `notice.cleared`, `notice.answered` |
| `ifaceRetire` | `iface.mjs:48-61`, `worker.js:245` | Yes |
| `usesDropStep`: takes-in rows from the tables | `usestable.mjs:760-780`, alarm at `worker.js:314-319` | Yes, tables only; the log is left |
| `POST /uses/retire` → `usesRetireAll` | `worker.js:488-500`, `usestable.mjs:375-382` | No. Only `tool/lib/migrate.mjs:608` calls it |

There is no log truncation, no compaction, and the only alarm work is the table rebuild, deferred set forming and the takes-in drop.

**Logically retired but still stored**
- **Orphaned whole uses sets** (about 1.6 GB, inferred). The cause is not established. A candidate is `worker.js:254`: while a module has a large ready change set, the `continue` skips `usesFollow`, and `followDeferred` (`worker.js:265-274`) later computes `before` after the fold, so sets that event dropped are never retired.
- **Superseded `record.put` bodies** other than `round` and `stop`. The fold reads only their key (`reducer.mjs:1016-1017`); views read the `records` table (`worker.js:547,625-628`).
- **`takes-in` rows inside kept log sets.**
- **Past entries of 65 older merges** (PRs 2095–2227, before event 60,000). They pin 49 sets and 35 chain sets; whether their notify will ever be marked done is unknown.

## 4. Smallest safe actions, in order

**0. Do nothing destructive tonight.** No writes run unless notify is running. Hold the backlog, or run it with a stop at 9.7 GB. Doing nothing at all is not an option beyond the backlog: the limit is real and `db_bytes` is live data.

**1. `POST /uses/retire {modules:[m]}`: existing route, no deploy.**
- **Deletes:** the row and header bodies of every set of `m` that `keptUsesSets` no longer names. Live sets and their chains are excluded by construction (`usestable.mjs:380-381`).
- **Estimate:** 1.6 GB (0.6–2.6).
- **Readers of those bodies:** only a table rebuild (`usestable.mjs:409-432`) and `GET /events` export. In a rebuild a stub adds nothing because its set is no longer live (`usestable.mjs:84-85`), and the fold never reads rows (`worker.js:97-101`), so the state and tables come out the same. It is the mechanism the object already runs automatically.
- **How to run it:** needs a writer key (`worker.js:112`), and is idempotent. Send one module per call: a call reads every orphan body of its modules in one transaction, which could run long with 500 names. It can run while the product works, but it holds the object for seconds, so run it while notify is paused.
- **Open point:** it is a write to the product's store, so who may send it is the owner's call.

**2. End jobs 2204 (`plane`), 2213 (`journey-check`) and the other five open jobs with archived sessions.** Frees up to 1.63 GB through the automatic path at merge or nothing-to-change close (`noticereasons.mjs:237-240,262`). No code change; a product decision. Until then every merge adds another 10 MB for those two.

**3. Answer the waiting notices: 0.75 GB in 1,767 sets with no carrier.** A future job reads them, so they are not free to drop. A `notice.answered` or `notice.cleared` retires each (`noticereasons.mjs:242-244,263`); `tool/lib/notify.mjs:661` names `notify --sweep` as the command that tries untried entries. Product side, no deploy.

**4. Code change and deploy, for after tonight:**
- Stop sending a near-identical multi-megabyte reasons set to the same told module at every merge. This is the growth fix.
- Fix the orphan leak in the deferred path.
- Retire superseded `record.put` bodies other than `round` and `stop`.
- Drop `takes-in` rows from kept log sets.
- Longer term, stop holding uses rows in both the log and the tables; the 9 Dec note proposed R2. That is a design decision.

**5. `notify.done` for the 65 older merges.** Small gain; first check why they are still open.

## 5. If the store refuses a write

- **Service:** the append transaction rolls back and answers 500 `not recorded: …` (`worker.js:384-387`). GET views keep answering.
- **Leases:** push and write leases also INSERT (`worker.js:414,442`), so they fail too. The tool then falls back to each role's static share (`tool/lib/stateservice.mjs:216-230`).
- **Tool:** nothing is spooled; a refused write throws for the caller to report as not recorded (`tool/lib/stateservice.mjs:100-102`). So it fails closed.
- **Which commands stop (inferred, not traced per command):** every one that records a fact: job open, merge and close, a push's uses sets, notify (reasons, carried, arrived, done), record writes (round, waiting-work, handovers, stop) and session events.
- **Recovery:** the retire paths are UPDATEs, which also fail when full, so recovery would need new code that DELETEs.

Scratch files are in `/tmp/claude-0/s/370817698961/scratchpad`; `nr_all.json` (the full reasons index) and `uses.json` (the uses index) are the ones worth opening.
