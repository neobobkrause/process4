# The store cleanup: research (13 Dec 2026)

Research by PROCESS #89 and its workers for bringing the operational store to the owner's rule of 13 Dec
(`process/decisions/store-use.md`; design part 6, section 5). A plan in the making; nothing here is built.

- `07-store-size.md`: civicsmith's store against its 10 GB limit, what fills it, what already reclaims space.
- `09-side-chat-summary.md`: the owner's side conversation of 13 Dec, his positions in his words.
- `10-store-as-built-checks.md`: how the store is built (log, fold, tables), who chose the log, uses on push, the orphan
  leak, the coding standard's R1, R6 and S4, where enforcement could be held.
- `11-build-management-doc-against-store.md`: the owner's reference Doc "Process4 build management: design against
  requirements" quoted, and twelve departures of the built store from it.
- `12-store-inventory.md`: every kind of data, every reader and writer, when each record's need ends, the requirements
  matrix, 17 conflicts with options.
- `13-store-target-and-migration.md`: the target tables, measured operations, the migration steps C0 to C5, twelve pull
  requests in order. `experiments/` holds its scripts and outputs (the bench databases are not kept).

- `14-review-of-store-plan.md`: the adversarial review of 12 and 13. As written the plan would not leave a working
  system: replay paths must be disabled before any strip, the stale-branch check and the replaced "before" rows kept,
  ended jobs kept as small permanent rows, a sequence counter, reasons moved to a table as they are, a protocol header at
  cut-over, a stronger proof, no way back after the lift. A corrected order of 18 steps.
- `15-admin-tool-coverage-audit.md`: the plan against the admin tool's decided functions and all 61 commands. Report 12's
  recommendations would remove functions the owner decided (ledger, words, `ask happened/told/moved`, reconcile/import/
  compare, reasons kept whole); six contradictions between 12 and 13; fourteen additions. Finding W: the walk commands
  read and write the GitHub issue, not the store (tool/lib/walk.mjs).
- `16-whole-process-sweep.md`: the register, all design parts, the decision subjects, build and starting texts and the
  owner's Doc against the corrected plan: 17 places it breaks or omits a requirement, 13 conflicts between two of the
  owner's own requirements that only he can settle, 16 rules about making the change, 26 gaps. Its stated limit: 43
  decision files and 12 build texts were read by keyword only; a further worker reads those in full.
- `17-sweep-completed.md`: the 54 decision files and 12 build texts that 16 had read by keyword, now read in full, with
  four research notes: 46 further items, 3 further conflicts between the owner's own statements (walk areas need handled
  notices; "rebuilt from the code" against sets read "as their version meant them"; a deploy that changes a product's
  stored data against acts made only from that product's sessions), 10 corrections to 16 (ROOT is on the new tool after a
  version move, only the watcher stays on the old; 13 would lose a notice a merged job did not answer). Its section 5
  says what "totality" still does not cover: his earlier words kept in process3 under `process4/owner_words/`, most of
  the research folder, the tool and service code line by line, civicsmith's own approvals and records.

- `20-the-plan-to-the-rule.md`: **the plan**, written to his rule with nothing added (no log, rows deleted when nothing
  refers to them, no added simulator, measures or checks). It replaces 18, which he refused on 14 Dec.
- `18-the-plan.md`: refused by the owner, kept as the record (PROCESS #90, 14 Dec). Three stages: A room and guard, B the database proper, C uses by
  key; the end state table by table; each clause of the rule with its mechanism and test; every requirement of 15, 16 and
  17 answered by row; eighteen conflicts between the owner's own requirements with the side the plan takes.
- `19-checks-of-the-plan.md`: three workers' checks of the first draft (against 16; against 17 and 15; against the code)
  and what became of each finding.

The owner's direction on the plan (13 Dec, unmarked): "I need a plan that meets requirements - not some of the
requirements. So this research and the resulting plan needs to be aware of all requirements across process4's totality.
Don't come back with a plan that doesn't meet all requirements." And: "the data store is a database. It must be managed
correctly. But of properly managed it won't need to be rebuild. So follow the distinctions made in the build management
design between github and the database. This work needs to be load-bearing." The plan is not yet written.
