# Adversarial review of the notice-step redesign (00-design.md)

Read-only. Nothing in `/home/user/process4` was edited, and no live service was contacted. Nothing was executed: every finding comes from reading code and the workers' reports. Marks: **read** (in the code or a report, file:line), **inferred**, **unknown**.

Abbreviations: N = `/home/user/process4/tool/lib/notice/notice.mjs`, NY = `/home/user/process4/tool/lib/notify.mjs`, 04 = `/tmp/claude-0/s/370817698961/scratchpad/redesign/04-interface-fingerprints.md`, 01 = `.../redesign/01-requirements-and-anatomy.md`, 02 = `.../redesign/02-measurements.md`.

**A gap in the evidence base.** The design cites "W5 section 3" and "W5 section 11" and says the reports are "01 to 05". There is no 05 file in `/tmp/claude-0/s/370817698961/scratchpad/redesign/`; only `db/` artefacts exist. The rule-by-rule mapping, the "five smaller rules described but not built" and the `edge_past` idea cannot be reviewed. I reviewed `db/told.sql` and `db/schema.sql` as they stand.

---

## A. Soundness

### A1. The record key the design chose is the one 04 calls unsound — BLOCKS stage 2

- **Design:** key = "the module's own digest, its providers' record digests, the reader and means versions" (00-design.md stage 2).
- **04's finding (read, 04:166-171):** a provider's record is not a sound surface. Its forms drop a stated `this` and a type predicate, cut at depth 14, and hold ambiguous checker text. Confirmed in `tool/lib/notice/canon.mjs:451-452` ("The forms hold neither a stated `this` nor a type predicate"). 04 recommends starting with key choice 1 or 2.
- **Scenario (inferred):**
  1. Provider P has `isFoo` and `isFoo2`, both `x is Foo`. M exports `pick(x) { return P.isFoo(x) ? x : null }`.
  2. M's job changes `pick` to call `isFoo2` and pushes. Head record: `pick` hands back `Foo|null`, the same as the tip. No change.
  3. P then merges a JSDoc-only change: `isFoo2` becomes `x is Bar`. P's record is identical, because the predicate is dropped and the code digest is unchanged.
  4. M merges without re-pushing. Its key at the merge commit equals the pushed key, so both sides hit and the diff is empty.
  5. Today's notify compares the first parent with the merge commit, both with new P, and finds `pick` hands back `Bar|null`. It tells `pick`'s users. The proposal tells no one, and the users can be broken.
- **Second hole, same class (inferred):** files the program reads that no module owns are in no key. Examples: a shared `.d.ts`, a JSON, a file that reaches the global scope. `moduleDigests` covers owned files only (`tool/lib/ifacestore.mjs:56-79`).
- **Smallest change:** key choice 1 from 04:159-163. Store with each record the list of (path, blob) the program read, plus the folder name lists. A record is valid at commit C when every listed blob equals C's, checked by `git ls-tree`. No provider record digests.

### A2. The hit rate under any sound key is probably low — BLOCKS the "split-second" claim until measured

- The program for M reads every file M imports, transitively (04:154-157). Under key 1 or 2, any file change in any transitive provider between M's last push and M's merge is a miss.
- `p4 merge` makes a job wait for its providers' open jobs (`tool/lib/commands.mjs:979-1001`). So providers merge between M's last push and M's merge by construction.
- The before side has the same condition, and nobody re-records M when a provider merges. Records are sent only for changed modules (NY:647-651) and by a preflight that found none (`tool/lib/preflight.mjs:163-170`).
- A miss costs today's path: 12 to 55 s plus about 30 s of checkouts.
- Even the unsound record-digest key misses on any provider body change, because the record holds each item's `code` digest (04:98, 04:423).
- **Unknown, and admitted in design section 6.** This is the cheapest kill test; see D.
- **Smallest change:** run 04's stage 0(a) replay from git alone before anything else, for keys 1, 2 and 3, both sides. Below about 70% hits, stage 2 is not worth building as a cache. Compute at merge instead; see C1.

### A3. Records are tied to a transitive chain that a version move breaks — must fix in design

- **Scenario (inferred):** after a tool or reader version move, every record misses (04:368-370). With "providers' record digests" in the key, M's key cannot even be computed until each direct provider has a record under the new version.
- A foundation module that never merges again never gets one. Its dependants then fall back for the whole tranche.
- **Related (read):** records over 200 KB are never stored (`tool/lib/ifacestore.mjs:15`, `:105`). 04 measured 117 KB for 73 items. Civicsmith merges change 142 and 164 items of one module (02:134-135). So the largest and slowest modules probably never hit. How many records pass 200 KB is unknown.
- **Related (read):** the store keeps 2 records a module (`service/src/iface.mjs:15`). Push-time publishing evicts the tip's record (04:391-393).
- **Smallest change:** key 1 removes the chain. Add a blob store by digest and pin the tip's record. Both are prerequisites of stage 2, not later work.

### A4. The before-side set of a module the merge replaced is dropped — must fix, or put to the owner

- **Today (read):** `notice()` reads each user's set before and after "as one" (N:1057, N:1094-1099). Store mode keeps both sides for the modules the merge replaced (`tool/lib/usesread.mjs:418-424`). `build/05c-the-means.md` says the same ("a merge's two sides are kept only for the modules it replaced").
- **Proposal (read):** `edge` holds "only each module's current set" (`db/schema.sql:20`). `told.sql` reads `edge` alone.
- **Scenario:** ARCH's merge changes A and B. B's old code used `A.x`; the same merge changes `A.x` and removes B's use. Today B is told unless the whole-tests exception spares it (NY:618-630). The proposal does not tell B.
- This is arguably safe, but it is a change in who is told, which 01:552-553 forbids without the owner.
- **Smallest change:** run statement A a second time over the replaced modules' before rows, loaded into a temp table for that merge only. Or name it as a rule change in design section 5.

### A5. told.sql against notice.mjs, rule by rule — must fix; none was run against `notice()`

| # | Divergence | Evidence | Effect |
|---|---|---|---|
| a | The no-uses-set branch has no statement: reach from code, "cannot tell which modules it reaches" telling every earlier module, and order faults read from imports. | N:1067-1092; `module.has_set` is never read in `told.sql` | Missed off a tranche branch. On a tranche the module is untold anyway (N:1202). |
| b | A mock tells without `filesChanged`, and for any `c.module`, not only the merge's provider. | N:1103-1105 against `told.sql:11,25` | Superset. |
| c | An order fault tells when the provider's files did not change (a named-only meaning change). | N:1191 requires `filesChanged`; `told.sql:82-83` tests `m.heard` only | Superset. |
| d | The relabel join does not exclude copy edges (kind 23). | N:1137 filters `uses` only; `told.sql:46-55` | Superset. |
| e | Handle hits are a separate class 2. The code judges them together with ordinary hits for the type check. Bit 8 is on class 1 only. | N:1133-1134, N:1227-1231 | A user with both can be wrongly held as type-only. |
| f | `c.through` is an array in JS, and an empty array is truthy. | N:903, N:1133 | `chg.through` must be 1 for an empty list, or calls tell that today do not. |
| g | The two class-8 branches write the same primary key under `INSERT OR REPLACE`. | `told.sql:33-43`, `schema.sql:63` | Counts lost; who is told is unaffected. |
| h | `INSERT OR REPLACE` on a re-run never deletes rows that the first run wrote and the second does not. | `told.sql:7,63` | Stale rows after a re-post. The fan-out must be write-once per pull request. |
| i | The `op:` branch of `resolvesAnew` looks uses up by item across all providers. `edge` has no index that leads with `name`. | N:929-934; `schema.sql:29-31` | A full scan, or the tool posts 203 candidate rows. |
| j | `passedOn` needs, for each later user's hits, the middle module of the route. `told` keeps one bit for "some hit direct". | N:813-814; `told.sql:11` | Not "about 20 lines over the result"; it needs a second query on `edge`. |
| k | `place_named` holds counts only. The related-tests pick reads a no-item reason's first six places. | 01:475, 01:487-489; `schema.sql:38-39` | A module told by a named place has no places and falls to whole tests. Add a cold table. |
| l | `chg` has no text columns. The job prints `why`, `changes`, before and after, and `typeError`. | 01:478; `schema.sql:48-53` | Reasons cannot be printed as now. Add a per-item text row, once per changed item. |
| m | The whole-tests exception and no-repeats appear nowhere in the design. | NY:618-632, NY:761-781 | Both need per-merge data from the tool. |

Design section 6 admits the equality was "argued rule by rule, not run". The benchmark data is synthetic (`db/gen.py:55,88`).

### A6. The matching rules get a second home, in the Worker — must fix in design

- `told.sql` re-implements `matches`, `reaches`, the called-types set, the unchecked-types set, the content rules and the cleared logic. One store serves many tool versions.
- Design part 2 section 10 rule 6 ties a comparison to one tool-and-reader version; this splits the rules across two deployables. Every future ruling of the owner must change both.
- The derived columns (`flags`, `val`, the counters) freeze today's semantics into stored rows. A rule change means re-deriving all 154,000 edges.
- **Smallest change:** the store answers candidate rows only, and the tool applies `notice()`. The narrow question already does this (`usesread.mjs`, the narrow path; 250 KB for 8 items, 01:441).

### A7. A record made by a job is a trusted input, and the design dropped the caveat — must fix (owner decision)

- 04:373-377 (read): today notify trusts only the code; a wrong pushed record "would hide a change"; "The owner should know".
- 00-design.md section 5 does not list it.
- **Smallest change:** make the after side at merge from the code and use stored records for the before side only. Or accept a pushed record only with the push's test record of the same head.

### A8. The four kind renames are a widening — note, owner decision

- The design calls the 4 extra changes "a safe superset".
- 01:556-557 (read): "Never widen who is told to cover a miss" is the owner's rule.
- **Smallest change:** 04's stage 3 (ask the checker at the push and send the answer) before the diff becomes the record.

### A9. Merged result against pushed head — what holds, what does not

- **Holds (inferred):** squash against merge commit, re-pushes, a failed record send, a plain `git push`, a second edit of the same module on the tranche, and module-list changes are all safe if the key is of content, since a miss falls back.
- **The design does not say** that a module-list change always falls back. 04:381-384 recommends it.
- **Late naming (inferred):** `named` and `declared` are read at notify time today (NY:549-557). At merge time, a declaration added after the merge is lost. Small.

---

## B. The wildcard claim (item 2)

**Verified by reading, for a tranche branch.**

- With `mayTell` given, `cleared = marked || may.has(user)` (N:1061-1062).
- A module in `may` has `providersPlace` and `anyEarlier` false (N:1175-1176), S5 and S6 places included, because the content exception at N:1171 comes before the cleared test and does not bypass it.
- A module not in `may` is dropped at N:1202.
- `placesOnly` (N:1178, N:1200) only feeds a printout. The one use in `settle` moves an unconverted module to untold (NY:537-542).

**Where it does not hold (read):**

- `mayTell` is null when the tranche branch is unset or `main` (NY:502, NY:519). There `^` and `*` places tell every unmarked module. The counters in `schema.sql:8-11` and classes 5 and 6 cover this.
- The no-uses-set branch (N:1067-1082) is a wildcard-like reach that needs no rows, and `told.sql` lacks it. See A5a.

**Note:** HEAD is the branch `work/same-against-nothing-13dec`, on top of the merge of 834. Pull request 835 is not merged here, so stage 0 leans on something not yet on main.

---

## C. Type check off the path; the diff inside `p4 merge`; operations

### C1. `p4 merge` already writes the whole product out twice — the headline ignores it (must fix)

- `sendMergedUses` writes out the merge commit and its first parent on every tranche merge in store mode (`tool/lib/usescmd.mjs:356-359`), called from `mergeFacts` (`commands.mjs:1091`). That happens before it knows whether any module needs reading.
- `merge` also sleeps up to 60 s for GitHub's merge rate (`commands.mjs:1004-1007`).
- So "no checkout" at merge is false today. A 4 ms statement sits inside a command that takes tens of seconds.
- **Simpler consequence:** the two trees are already there. Running `changedItems` on them inside `p4 merge` costs 12 to 55 s, is exact, needs no key and no trust, and removes the owed queue. Stage 2 then only needs the before record as a cache.

### C2. "Held until checked" is a queue, and it changes the job state machine — must fix

- **Who runs the check is not said.** The after side cannot be cached. It costs 3.3 s a module a side (01:444), with up to about 80 candidates a merge. That is slower than one merge a minute, so it backs up exactly as today.
- **Open job, not yet ready:** today the notice is carried or not, finally, at notify. Held: the merge gate (`answeredNow`, `commands.mjs:1040-1043`) and the store's merge queue must treat a held notice as blocking. Otherwise the job merges with the check unanswered. If it blocks, a merge waits on a check nobody is scheduled to run.
- **Ready job with a standing pass:** today `answerReady` runs its related tests at notify (NY:789-796, `noticeanswer.mjs`), minutes of work. The design is silent. Either the fan-out raises the notice count at once and every ready user re-tests, which reverses the decision of 12 Dec, or someone runs it later, which is a queue.
- **No open job:** such a module already waits "untried" for `notify --sweep` (NY:803-810). A held state adds a third pending state. `round-done` and `next-job` need new conditions.
- **Smallest change:** no new state. Run the check inside the existing sweep and ready-answer steps, as a filter before the tests, once per module on the tip for all its waiting notices (04:229-236). Or take design section 5's third option and drop the check. For an open job, carry at once.

### C3. "Checked against declarations, cached" is not sound as written — must fix

- **Divergence 1 is an under-tell (04:265-268, read).** A const-asserted exported object is emitted as a namespace and read-only is lost. A provider makes `TABLE` const; a user writes `TABLE.a = 1`. Against sources there is a new error; against declarations there is none. The design quotes "973 of 973" and omits this.
- **The cache key is weaker than 04's.** The design says "(the user's digest, the used items' fingerprints)". 04:430-432 says the surface digest of every module whose declarations the program read. A user's errors also depend on files that reach the global scope (N:419-437) and on unowned files.
- **Scenario (inferred):** a stale cached "before" holds an error that an unkeyed change had since removed. This merge re-introduces it. It is not counted as new, so the user is not told.
- **Unknown:** whether declaration emit keeps a global made by `globalThis.x = …` in a module (N:414-417). 04's adversarial product did not test it.
- **Rule text:** the design says the check runs on "the merged result" (`build/05c-the-means.md`, section 6). A deferred check on the tip is a different program. This is a rule change.
- **Smallest change:** 04's key plus the digests of the global-reach and unowned files. Check against sources where a provider exports a const-asserted object. Never compare a declarations result with a sources result (04:272-273).

### C4. Failure modes of the post from `p4 merge` — must fix

- **Merged, then the post fails or the session dies.** A re-run takes the merged-already path (`commands.mjs:960-965`), so the post must ride `mergeFacts` and be keyed by pull request. If nobody re-runs, the store's owed list (`notices_owed`, `tool/lib/interface.mjs:183-184`) is the only net. That list is a queue and must stay.
- **Merges not made by `p4 merge`.** The owner merges in GitHub's interface. These have no fan-out except through the owed list.
- **"The tip" is wrong on a re-run.** The before side must be the merge commit's first parent, by content, not the store's current record.
- **Order.** A conversion clears only notices of earlier merges, by merge time (NY:867-884). `told.sql` reads `module.converted` as it is now.
  - *Scenario:* U's conversion merges at t1. P merges at t2. P's post arrives first. U reads as unconverted and is left untold. Today U is told.
  - *Smallest change:* each post carries (merge commit, first parent, merged_at). The store evaluates `converted` as of the merge's time, or processes fan-outs in first-parent order.
- **Set promotion.** The fan-out must run after `uses.merged` and after the re-read of stale modules (`usescmd.mjs:345-375`). That re-read is a code read of seconds. So it is not "the same transaction" as the set becoming current.

### C5. Operational

- **Storage — BLOCKS until checked.** The live database is 9.25 GB (02:29). A Durable Object holds 10 GB (`process/research/admin-tool-27nov/f-cloudflare-docs.md:17`). Records are event bodies in the log (`service/src/iface.mjs:8`). The proposal adds:
  - a record at every push, 38 to 117 KB each on real code;
  - declarations, 37 to 132 KB a module;
  - the new tables beside the old ones during migration;
  - `chg` and `told` rows for every merge.
  Headroom is about 0.75 GB. **Smallest change:** a retention and compaction plan first, and records in a table keyed by digest with deletion.
- **Bound values.** 100 a statement (01:573-574). 205 changed items times 15 columns need at least 31 inserts, plus name interning. That is fine in one transaction, but the post must be designed for it. An event is capped at 256 KB.
- **Planner.** The joins are pinned with CROSS JOIN, which is right. The local benchmark database holds `sqlite_stat1` (`db/bench1.out`), so local times do not show the unpinned risk. The workerd run used a 15.8 MB database (`db/workerd1.out`), not one beside a 9 GB log. Times on Cloudflare are unknown.
- **Backfill.** `flags` bit 4 (a `*` import at an `export *`) and `near` need code read at the tip for every module. Sets written before those facts lack them. Jobs push meanwhile, so the backfill must be per module and compare the set id before and after, as `anyPlaces` does (`usesread.mjs:366-378`).
- **Rollback.** Not described. Once "the store's answer becomes the record" and the tool "stops reading uses rows", going back needs the old row tables still fed. Say how long both are written.

---

## D. A simpler design, stage order, and what to measure first

### D1. Stage 1 is the largest build and buys the least — over-engineered

- The design's own words: stage 1 "Removes the reads (up to 140 s a run before 831)". 831 is merged (commit 0188057). The narrow read is 250 KB for 8 items (01:441).
- What remains of the reads is the 80.9 MB of `^` and `*` rows. After 834 these can simply not be asked for on a tranche branch, with a count kept for the printout. That is a few lines.
- The reasons' bulk was 99.5% per-place outside reasons (01:39-40), which 834 also removes.
- The costs left in the 257 to 527 s run (01:433-456):
  - type check, 174 to 204 s;
  - changed items, 12 to 55 s;
  - write-outs and removal, about 28 s;
  - reasons sent, 45 s for 128 requests, one node process per POST.
  A new schema, a SQL port of every rule, a backfill and a permanent shadow address none of these.

### D2. The simpler design that reaches the same end

1. Ship 834. Stop asking for wildcard rows where `mayTell` is given. Send reasons in one request.
2. Settle the type check first: drop it (owner), or fold it into the sweep and ready-answer steps (C2). It is a third to a half of the time.
3. Run the notice inside `p4 merge` on the trees `sendMergedUses` already writes. Use the before record from the store under key 1. Keep the owed list as the net.
4. Only then, if the measured lookup still costs, add a provider-keyed index that returns rows to the tool.

### D3. Measure first, cheapest kill tests in order

1. Key hit rate on civicsmith's last 100 merges, from git alone, both sides, for keys 1, 2 and 3 (A2).
2. One timed notify on a tool with 831 and 834: how many seconds are the reads now?
3. How many records pass 200 KB, and the database's headroom against 10 GB.
4. After 834, the share of told modules that are type-only, and how many the check frees.
5. The time `sendMergedUses` already adds to `p4 merge`.

---

## The three things I would change first

1. **Replace the key** with "files the program read" (04's choice 1). Measure its hit rate before building stage 2. Add the trust caveat to the owner's decisions.
2. **Delete stage 1 as specified.** Keep the rules in the tool. Stop reading wildcard rows. Batch the reasons. Move the type-check decision to the front.
3. **Remove "held until checked" and "no queue".** Run the notice in `p4 merge` on the trees it already has. Keep the owed list. Fold any type check into the existing sweep and ready-answer steps.

## Verdict on the headline claims

- **Split-second at merge: not supported.** The 4 ms is the SQL alone. `p4 merge` already writes two products out and waits up to 60 s. A key miss costs 40 to 85 s, and the miss rate is unmeasured and likely high. Records over 200 KB never hit.
- **Who is told unchanged: false as specified.** It under-tells in A1 and in C3's const-assertion case. It differs in A4 and A5a. It over-tells in A5b-d and A8. It cannot produce today's reasons (A5k-l). Equality was never run.
- **No queue: false.** Held type checks, the ready-job answers, the existing sweep, and the owed fan-outs after a failed or foreign merge are all queues. The design removes the owed notify run from the normal path only.
