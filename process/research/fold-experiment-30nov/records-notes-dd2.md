# Notes — audit of `process/design-decisions-2.md`

Built 30 Nov 2026.

## Counts

- **Subjects (entries) in DD2:** 16
- **Defects by kind:**
  - STALE: **6** (3 pre-identified in stage 1, verified; 3 new)
  - CONTRADICTION: **0** NEEDS-OWNER; 1 RESOLVED-BY-LATEST observation (cross-file, not a DD2 defect)
  - DUPLICATE: **0** asserted; 2 overlaps flagged (1 within DD2, 1 cross-file)
- **Single-home result:** all 16 subjects have exactly one entry in DD2 and are listed
  once in `decisions-index.md`; no subject duplicated within DD2 or across record files.

## STALE defects (one line each)

1. STALE-1 — "The round" pt 2: "and theirs in turn" vs design 02 §8 "direct … not theirs in turn" (29 Nov Group-3 fold). [stage-1]
2. STALE-2 — "Who a change tells" pt 7: "a real change of version tells" — version-bump auto-notify removed (29 Nov Group-2 fold). [stage-1]
3. STALE-3 — "A job's tests" pt 4: "a fresh session (the third failed run) and a block (the fifth)" — now blocked at the third run, no fresh-session step, no fifth (29 Nov Group-4 fold; design 04 §10). [stage-1]
4. STALE-4 — "A job's tests" pt 3: "where the tool cannot follow … code inside it … whole tests run" — now import-graph; no-uses-file branch now defensive-only (29 Nov Group-1 Rule 2 fold; design 02 §6/§7). [new]
5. STALE-5 — "How a notice reaches a user" pt 2: oversized notice "become one reason that runs the whole module's tests" — now spills across comments (29 Nov Group-1 Rule 4 fold). [new]
6. STALE-6 — "A record that outgrows one comment, and a starting job's block": "the largest notices each become one reason that runs the whole module's tests" — now spills across comments (29 Nov Group-1 Rule 4 fold). [new]

## File size

- `process/design-decisions-2.md`: **58,018 bytes** (close to the ~60,000-byte
  single-text maximum; the record continues in `design-decisions-3.md`).

## Effort

- ~9 tool calls: full reads of `design-decisions-2.md` (58 KB), `design-decisions-3.md`
  (the fold record), `decisions-index.md`, `design/00-index.md`, design part 2
  (`02-` and `02b-`), design part 4 (`04-`); 3 targeted greps (fold grounds
  `conservative-rules-implications-29nov.md`, build texts, DD2 itself) plus 2
  confirming greps.
- Cross-checks were targeted (per the brief): I read only the design sections the
  fold and the index pointed to (part 2 §§6–8, part 4 §10), not the whole design.
- Verification depth: each STALE item quoted against (a) the DD2 wording, (b) the
  current design wording with location, and (c) the governing dated decision; the
  3 new STALE items (4–6) were confirmed against the fold's grounds doc, and the
  build-text lag (build 01 §5, 05b §5) was noted as corroboration.
- Approx. reasoning/model effort for this task: ~145k tokens consumed of budget;
  moderate — one file audited end to end with focused design cross-reads.
