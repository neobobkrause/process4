# How a store is used: a database, not a log of everything

**The rule as it stands.** The operational store is a database (design part 6, section 5). Its tables are the record: a
change replaces rows in place, and a row is deleted when nothing refers to it. Nothing is kept twice. It keeps no log and
is not backed up: a lost store is refilled from GitHub and from the code (14 December 2026). Data the tool works out from
the code (the uses rows) is worked out again from the code if it is lost; the store keeps no spare copy of it, nor any
interface record of an earlier version. History that matters lives in GitHub. ARCH owns its product's store and starts
each step that changes its stored data with a tool command, ROOT's first import at set-up aside; PROCESS only deploys the
store's code (14 December 2026; design part 6, section 8). The store
stays under half of its size limit (10 GB for one product's store on Cloudflare). PROCESS changes how a store keeps data only
on his marked decision (its starting text, rule 10, points here; the rule itself has this one home in the design).

**Why.** The store was built by PROCESS as an append-only log of every event, bulk data included, with tables worked out
from it (a worker's prototype of 27 Nov, `process/research/admin-tool-27nov/i-prototype.md`, which noted its departure from
the design's records "each rewritten in place"; then PROCESS's own "never pruned" and "the log rebuilds"). No design text and
no decision of his asked for it, and "tables as the record" was never put to him as a choice. On 13 Dec civicsmith's store
was 9.27 GB of 10 GB: 820 uses sets held for 203 modules (513 read by nothing), 2.61 GB of notice reasons in log bodies
only, every version of every record. His reference Doc "Process4 build management: design against requirements" (9 Dec)
already says "A store record is kept only while a tool function reads it", "never stored as a second fact" and gives the
store a log of facts of acts only, "cut only at a saved state". Research: `process/research/notice-redesign-13dec/README.md`.

**Options put to him** (13 Dec): the rule alone in the design; or the rule in the design plus a pointer in PROCESS's
starting text that states no rule (recommended); and, on his standing page, A tables only with a thin log of facts
(recommended), B no log at all, C no change. The rule he was shown, in the wording after his three questions, is the rule
above; "under half" was PROCESS's suggestion, the Doc giving no figure.

**What this replaces.** In `admin-tool.md`, "the live event log and folded views". In `build-plan-redesign.md`, derived state
"kept" (item 5) and "the log rebuilds" (item 6), each now read as this rule says. The store as built does not yet meet the
rule; the plan to bring it there is a separate change.

**The owner's words**, exactly as typed in PROCESS #89's session on 13 December 2026: "Decision: Rule plus a pointer".
Before it, the same day, unmarked: "As you've discovered, PROCESS went off on its own without my permission and started
treating the store as it would github. We need to add (fold) a rule into the process that requires how a store is used (and
not used)."
On the log, 14 December 2026, typed in PROCESS #90's session, after PROCESS #90 found no reader that justifies one (the
only reader, the check for a message sent twice, is replaced by making each message safe to repeat at the row it changes):
"Decision: remove the log from part 6". Before it, 13 December, unmarked: "keeping the log just so that you can build the
tables is unnecesssary, as is keeping it as a log." The sentence removed, "its log holds only facts of acts and is cut at
each saved state", was PROCESS #89's wording.
On the backup and on who does the store's steps, 14 December 2026, his comments on the page "The notification component:
design and plan": "What does the build management design say? It says that the store is not backed up, right?" and
"ARCH owns the civicsmith store. It should do the steps, right?" The command that repaired the store from GitHub
(`reconcile`) goes with the log; filling an empty store at a product's set-up stays
(`process/research/store-cleanup-13dec/20-the-plan-to-the-rule.md`). The marked words that approve folding this into the
design are recorded once, under "How a notice reaches a user" (`notice-reaches.md`).
