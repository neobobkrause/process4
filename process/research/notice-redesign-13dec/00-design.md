# The notice step redesigned: publish at push, look up at merge (13 Dec 2026)

PROCESS #89's synthesis of five workers' research, on the owner's request of 13 Dec (unmarked): "propose a
world-class split-second-efficient notification system that's fast and accurate". A proposal: nothing here is built or
decided. Each figure is **measured** (by whom: W1 requirements, W2 live-store measurements, W3 prior art, W4 interface
records, W5 store index), **inferred** or **unknown**. The workers' reports are beside this file (01 to 05).

## 1. What is wrong with the shape today

One `p4 notify <pr>` per merge, run later by ARCH, 257 to 527 s (measured, 12 Dec), re-derives from nothing:

1. writes the whole product out twice and recomputes the merged module's interface on both sides with the compiler
   (12 to 55 s + about 30 s of checkouts), although the push already computed the head's interface record and never
   sends it (W1, W4: usescmd.mjs:67, :203; notify.mjs:647);
2. pulls uses rows out of the store to decide on the client. The store answers rows, not who is told: megabytes cross
   the network so a client can count them (W5: 88 MB for a heavy change set, 220 MB on the fallback);
3. reads 191,819 rows for places that name no module (43% of all rows, 68 MB; W2). They are one row per code line. Stored
   once per holding module they are 195 rows. Since decision B (pull request 834) they can tell no module that may be
   told on a tranche branch (W1, inferred from notice.mjs:1061-1062, :1202; W5 agrees);
4. type-checks told users on both sides (up to 200 s) on the merge's path.

The decision itself is small: for the last 30 merges an exact (provider, item) lookup returns a median of 7 user modules
(p90 21, max 40; W2). 64% of the 693 tellings came through the no-module rows alone (W2).

## 2. What the best systems do (W3)

Zinc's name hashing, Oracle's fine-grained dependency invalidation, Swift's dependency graph and rustc's red-green all
share one shape: the producer publishes a per-item fingerprint of its interface when it is built; the consumer records
the keys it uses; a change is a set lookup; only the told set is re-checked; what cannot be resolved is one coarse edge
per consumer, never a row per place; the old side is the stored one, never recomputed.

## 3. The design

**Publish at push.** A job's push already computes its module's interface record (per item, per member) and its uses set.
Both go to the store then. The store derives from the uses set a compact index, `edge`, clustered on
(provider, item, user), integer-keyed, holding only each module's current set and what the matching rules need (use
kind, value, member, route). Places are kept apart and read only when someone opens a reason. Places naming no module
become four counters on the module's row plus its direct imports (4,106 edges; W2).

**Look up at merge.** `p4 merge` (the session that merges, at the moment of the merge) diffs the stored record of the
tip against the stored record of the merged head: the change set, 1.3 to 22 ms, no checkout, no compiler (W4: a record
diff missed no changed item in 150 recorded changes; 146 identical, 4 extras are kind renames, a safe superset). It posts
the change set as one event. The store, in the same transaction, runs two indexed statements and records the fan-out:
who is told, with each reason's class, item and counts. Measured in the store's own engine (workerd): 4 ms and 7,895 rows
read for an ordinary change set; 177 ms for the worst case built (205 changed items of a module that 164 modules use);
at ten times civicsmith's size 27 ms and 1.25 s in local SQLite (W5).

**Verify only the told.** The told set is handed out at once. The type-only precision check (the owner's ruling of 7 Dec:
a change to stated types alone tells a user only where its own code no longer type-checks) leaves the merge's path: a
module whose every reason is of that kind is held until its check is posted, checked against its own files plus the
providers' declarations, cached by (the user's digest, the used items' fingerprints). W4: declaration emit gave the same
errors in 973 of 973 pairs on fixtures.

**No queue.** There is no owed notify run, no late run against a moved tip, no backlog after a round: the fan-out exists
when the merge does.

### What each rule becomes (W5 section 3, W1 section 1)

Every matching rule of `notice()` maps to a predicate over `edge` and five small tables: exact and member-level reach,
told-through-kinds, handle kinds, marked copies, mocks, relabels, names that resolve anew, places naming the module,
order faults, cleared and converted modules. Three things stay in the tool: the changed items (now a record diff), the
type check (now off the path), and two facts written at push (direct imports; a `*` import at an `export *`).
`passedOn` is about 20 lines over the result. No rule of the owner's changes in stages 1 and 2.

### Sizes (W2 measured, W5 measured on a synthetic copy)

| | today | proposed |
|---|---|---|
| rows a merge's decision reads from | 448,585, about 590 MB | about 154,000 edges, 17 MB hot |
| whole store for uses | 444 MB (synthetic copy; the live database is 9.25 GB with history) | 86 MB |
| a merge's reasons | about 30,000 reasons, 14.7 MB | class rows with counts, tens of KB |

## 4. Stages, each proved against today's answer before it replaces it

0. **Now, no decision needed:** pull request 834 (decision B) and 835 reach civicsmith by a version move; that alone
   removes the 64% of tellings that came through no-module rows (inferred from W2's figures).
1. **The index and the fan-out in the store.** New tables beside the present ones, filled a module at a time without
   stopping the product. Shadow: notify runs as today and also asks the store; every difference is recorded. A replay
   over real merges (`uses verify --index`). Then the store's answer becomes the record, and the tool stops reading uses
   rows. Removes the reads (up to 140 s a run before 831) and the reasons' bulk.
2. **Records at push; the decision at merge.** The push sends the head's record with a key over (the module's own
   digest, its providers' record digests, the reader and means versions). At merge both sides are read by key; a miss
   falls back to today's computation for that one module. Shadowed against `changedItems` until trusted. Removes the
   checkouts and the compiler from the merge (12 to 55 s + about 30 s) and the owed queue.
3. **The type check off the path:** held, checked against declarations, cached. Removes up to 200 s.
4. **Later, optional:** staleness as state. Each test pass records the fingerprints it ran against; a module is stale
   where a used item's fingerprint differs. Ordering stops mattering. Not proposed now: W4 measured that a plain hash
   differs where the comparison says "no change" in 62 of 150 changes, so it needs fingerprints of the telling parts only.

## 5. For the owner to decide (none needed to start stage 1 research-to-build, all needed before a merge to design/)

- **The redesign itself:** stages 1 to 3 rewrite design part 2 section 10 (how the tool finds the notice), build 5c
  section 6, build 1b command 11 and the uses set's form in build 2c. Who is told is meant to be unchanged.
- **A likely miss in today's type check** (W4, verified on a fixture): a named kind gains a member; a user hands the whole
  value to `JSON.stringify`; the user is not told, because the check compares the kind's printed name. The design says a
  member added reaches whole-value uses. Mending it tells more modules.
- **Whether the type check earns its place at all.** On civicsmith's last 30 merges it left 68 of 248 index users untold
  (27%; W2). Dropping it would tell those, each one more test in the rolling pass, and retire the costliest step. That
  changes his ruling of 7 Dec.

## 6. Not proven

- Equality of the store's statements with `notice()`: argued rule by rule, not run. Stage 1's shadow and replay prove it.
- How often a record's key misses between push and merge on civicsmith (the base moves): unmeasured; stage 2 opens by
  measuring it from git alone. 48 of 1,500 (module, change) pairs on the proof product changed an untouched module's
  record through a provider (W4), so the key must name provider inputs.
- Item-level fan-in for 172 of 203 providers (W2 sampled 31); ten-times scale in the real engine; five smaller rules
  described but not built (W5 section 11).
- Times on Cloudflare itself: all engine times are from workerd in a 4-processor container.
- The Durable Object keeps no planner statistics: an unpinned join scanned 9.9 million rows in 1.6 s (W5). Every join must
  be pinned and a test must bound rows read.
