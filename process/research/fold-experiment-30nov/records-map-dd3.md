# Single-home map — `design-decisions-3.md`

Audit of `process/design-decisions-3.md` only (238 lines, 23,640 bytes). Cross-checked against
`process/decisions-index.md`, the other two records (`design-decisions.md`, `design-decisions-2.md`), and the
current design in `design/`.

5 subjects. All 5 are correctly homed in `design-decisions-3.md` by the index (index lines 15, 16, 44, 46, 47),
and none of the 5 subject titles appears in `design-decisions.md` or `design-decisions-2.md` (grep: no matches;
"Development velocity" was cleanly moved out of dd2, not left behind). So each subject has exactly one home entry.

The caveats below are not duplicate *subjects*; they are (a) one later entry in this same file that supersedes a
sub-item of an earlier entry in this file, and (b) this file's two meta-entries (the fold, the admin tool) that
reach back into `design-decisions-2.md`/`design-decisions.md` and the design.

| # | Subject (exact heading) | Home (heading line + range) | Single-home? | Current rule (one line) |
|---|---|---|---|---|
| 1 | The over-conservative-rules fold (Groups 1–6) | L11; entry L11–80 | One entry here; not duplicated in another file. **Meta-entry that governs rules whose home entries live in dd2/dd.md** (Groups 1–3 → dd2 "Who a change tells", "How a notice reaches a user", "The round…", "How `notify` reads the product", "GitHub's limits"; Group 4 → build text 6 + a dd2 subject; Group 5 → dd2 "What the check refuses" / build text 2c; Group 6 → dd.md "A refused act…"). **Its Group 3 sub-item is itself superseded by subject #4 below (see audit).** | On the owner's 29 Nov instruction, the Group 1–6 recommendations are adopted as a group — selective removals/narrows of over-conservative rules (notice reach, over-detection, GitHub throughput, let-fail, coding-standard bans, process-internal gates), each folded in its own PR, internal walk kept as-is and package/host retest removed. |
| 2 | Development velocity | L82; entry L82–116 | One entry here; not duplicated elsewhere (cleanly moved from dd2). Matches design 01 §6 (L16) and §7 weakness row (L28). | Every design/implementation choice for Process4 and each product weighs its cost to development velocity, measured at the real product's full scale and across versions; caution alone is no reason; every session runs only the tests and steps the work and rules call for, and seeks permission only where the rules do not already grant the act. |
| 3 | Archiving a superseded PROCESS session | L118; entry L118–133 | One entry here; not duplicated elsewhere. Matches design 04b §5 (L62, L64). | A new PROCESS session archives its predecessor PROCESS session (same-repository, same-account); fills the gap left because the owner starts/refreshes PROCESS; standing approvals do not yet name it explicitly (owner's call whether to add it). |
| 4 | The GitHub write budget: one product-wide allowance | L135; entry L135–157 | One entry here; not duplicated elsewhere. Matches design 06 §3 (L17). **SUPERSEDES the Group 3 sub-item of subject #1** ("make the per-role shares a per-product process-config value" / G3b). | GitHub's change-rate limits are the whole account's; with one product in development at a time that is the product's budget; per-role shares (~95% of each limit) are a coordination mechanism, not a per-session cut; a true live pool needs a shared store and is deferred to the records store; the G3b per-product write-share config is dropped. |
| 5 | The administrator tool — its store and its architecture | L159; entry L159–239 | One entry here; not duplicated elsewhere. **Meta/direction entry**; its A5/C3-gate claim reaches into design 06c §5 (see audit). **Heading/index-title mismatch:** index L47 titles it "its store (Cloudflare) and its architecture (the in-between capable design)"; file heading L159 titles it "its store and its architecture." | The administrator tool follows the *in-between capable design* (read-only reports + failure-driven binding functions + bookkeeping + dashboard); its store is **Cloudflare** (per-product SQLite Durable Object + R2 for cleanable transient state); hooks are an optional hint layer, never load-bearing; binding functions are fail-safe; the A5 and C3 gates were approved by the owner on 30 Nov; this is a store-and-architecture direction, with the concrete design still PROCESS's next work and the design/build texts updated when the tool is built. |

## Notes on single-home / cross-file

- **No duplicated subject** across the three record files for any of the 5 (index + grep confirm).
- **One in-file supersession, left un-folded:** subject #4 (30 Nov) drops the G3b sub-item that subject #1's
  Group 3 (29 Nov) still states as adopted. Classified in the audit as CONTRADICTION (RESOLVED-BY-LATEST).
- **Cross-file supersessions visible from here (for the dd2 auditors, not resolved here):**
  - Subject #1 Group 3's "make the per-role shares a per-product process-config value" is **not** reflected in
    dd2 "GitHub's limits" (L574–; shares are "kept in one table in the tool", L586) — and is in any case dropped
    by subject #4. The dd2 entry is consistent with the *later* (30 Nov) rule, not with Group 3's wording.
  - Subject #1 Group 5 points to dd2 "What the check refuses" as the home for the R-ban lifts (R19/R13/R21), but
    that dd2 entry (L157–197) never names R10/R13/R16/R19/R20/R21/R22/S4 — those bans live in build text 2c (the
    coding standard). So Group 5's lifts land in build text 2c; the dd2 subject pointer is imprecise. Flagged, not
    asserted as a defect (outside this file's scope).
- **Design already reflects the fold's notice/merge/let-fail narrows** (design 02 §6 L50, §7 L90/L102/L130; §8
  L141; 04 §10 L42), so those parts of subject #1 are not stale against the design.
