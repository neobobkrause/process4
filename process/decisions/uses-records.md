# What the store keeps of the uses data

**The rule as it stands.** In store mode a module's uses set is sent and stored whole but for its `written` stamp and its
`takesIn` (tool/lib/usesstore.mjs `storeForm`). No reader reads takes-in from the store: the notice, the interface records
and the preflight work a provider's errors and channels out from the code, and `uses <module>` prints a fresh reading. The
tool still works takes-in out in the same pass over the code (it costs nothing apart). A set held with takes-in loses it at
its module's next push. Measured on civicsmith, 9 Dec: takes-in was 61,377 of filings' 83,266 rows; store-wide about
1.28 M rows become an estimated 0.26–0.33 M. Who is told is unchanged.

**Why.** Every push rebuilds a module's whole set in the store; today's store failures grew with that size. The 9 Dec
migration's shape ("copy each uses file into records, every set whole", build-design-decisions-09dec.md, item 2) had put
takes-in into the store, though the 7 Dec trim had found no reader for it.

**Options put to him** (his page, 9 Dec, from `process/research/store-stalls-09dec.md` and the re-reading of PROCESS #75
and #76 of 8 Dec): stop storing takes-in, then prove a folding of places by replaying civicsmith's 414 merges full against
folded (recommended); takes-in only; no change. He chose takes-in only, rejecting the replay: the 8 Dec bulk measurement
had failed repeatedly and could not give real-world figures.

## The owner's words

9 December 2026, in PROCESS #81's session:
"No! You had me start this measurement yesterday. We wasted 2 hours, it kept failing, and we gave up after you admitted that it wouldn't provide real world information any way.

Decision: stop storing takes-in records"

**ARCH's starting text names the migration's commands (10 December 2026; PR 752).** `uses migrate`, `uses verify`, `reconcile`
and `state export` were not among the acts `arch.md` lists; an ARCH stopped over it on 9 Dec. They are named there now, the
text no longer than before. The owner's words, in PROCESS #83's session, 10 December 2026: "Decision: name the migration
commands in ARCH's starting text".
