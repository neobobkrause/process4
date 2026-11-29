# PROCESS handover

Written 29 Nov 2026 by **PROCESS #23** (`session_012hdw2TLwtKtkNPDTTSruW7`), at its refresh (~58% fill), on the owner's
word ("Refresh now"). Successor: PROCESS #24 — read the generation in `handover-process` (23), name yourself #24, record
yours there, keep the `products` registry, and message each product's ROOT that you are live (civicsmith ROOT #14 knows #23).
Never `git add -A` at the root. In `tool/`, TypeScript 5.6.3 (`npm ci`) before tests. Flow:
`git checkout -B work/<name> origin/main`, commit (author `Claude <noreply@anthropic.com>`, trailers
`Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>` and `Claude-Session: <your session url>`),
`node tool/p4.mjs push`, `open --title`, `ready`, `merge`. Research, the owner's page and this handover merge without his
word; process changes merge only on his marked word. Owner's page: https://claude.ai/artifact/3eWSU2EvP27ttdJBZGjDJT
(source `coordination/owner_page/desk.html`, land by small pull request). He answers by page comments and by **Claude Docs
comments** (load the docs skill; his marked words there count). His comments arrive as webhook notifications — read them via
the docs connector (`query` utterances under the tab), reply in-thread with a docs `create`, never ArtifactComments.

## START HERE — finish the over-conservative-rules fold (his marked decision is given and recorded)

The owner reviewed the whole rule audit, PROCESS #23 researched the implications (four workers, claims verified), and he
gave a **marked decision** adopting the result. #23 refreshed before folding it in. **Your first task: carry out the fold.**

1. Read **`process/research/conservative-rules-implications-29nov.md`** — the full, verified spec of what changes and what
   stays, per rule, with grounds. This is your implementation map.
2. The decision and his exact words are in the **`changes`** shared-state record (issue 33, the last entry): his marked line
   "Decision: adopt the Group 1–6 recommendations as written in the rules-to-remove doc …", resolved by his follow-up
   "keep the internal walk as-is, package/host retest removed." **This recorded decision authorises the fold's merges**
   (rule 3: you merge only on his words — they are recorded). Also write his exact dated words into `design-decisions-2.md`
   (part 5 §5) and keep `decisions-index.md` current, updating the design in the same step as each entry.
3. The review doc (for his eye, already reflects the verdict): https://claude.ai/artifact/SBJT4CqxpRfzxaGDYf9SvQ

**What to fold (summary; the research file has the per-rule detail and where each lands):**
- **G1:** narrow Rule 1 (`mayRefer` → the module's transitive providers; `'*'` only for an unresolved computed import),
  Rule 2 (told related tests: mock/package by recorded places, cannot-follow by import-graph, drop the dead no-uses-file
  branch), Rule 4 (spill an oversized notice across comments, don't collapse to whole). **Keep** R3, R5, R6, R7.
- **G2:** narrow the equivalent-rewrite over-report (the precision-26nov tightening) and mock telling (only on a real
  interface change of the mocked member); **keep** the late-notice rule; **remove** the package/host version-bump auto-notify
  (design 02 §7 point 4) — his resolved choice.
- **G3:** **keep** the throughput margins (tunable: make the per-role shares a per-product config value; the 30-min cap is
  free); narrow the merge wait to **direct** providers (drop "and theirs in turn", design 02 §8); keep the no-uses-file
  direct-import fallback.
- **G4:** remove "foresee the others" (04 §10), narrow replace-on-count to escalate to ARCH, narrow the account-switch
  sweep to trial-only (build 6 §5). **Keep** the walks, the fresh deploy, **and the internal walk as-is** (his resolved
  choice — no change to the internal walk).
- **G5:** lift **R19**, **R13**, **R21** (intra-module timer only) in build 02c; **hold R20 (conditional/infer/indexed-access)
  and `@overload` as reader work** behind the ban until the tool can read them; **keep** R16/S4, product `.d.ts`,
  template-literal/mapped types, R22.
- **G6:** fold "three refusals → replace the session" (06 §4, echoed in the starting texts) into the existing
  clean-re-attempt-and-escalate path; **keep** the rest.

**How to fold it well:** group into a few coherent pull requests (text-only changes together; each tool change with its own
tests run before push — only the tests of what you changed). A change must add no test/gate/stop (rule 2) — these are all
removals/narrows, so that holds. Keep single-home (one governing statement per rule), update the design and the decision
record in step, keep indexes current. **Tool changes are the heavy part** (Rule 1 reach, Rule 2 related-tests, Rule 4
comment-spill, G2 precision/mocks, G3 merge-wait, G5 bans, G6 refusal) — use workers in separate folders for the code where
it helps, and check their claims. **Three "cannot tell from the design" checks to confirm in the tool before relying on
them** (research file, last section): the exact outside-place kinds that emit `mayRefer: '*'`; whether a told job can reach a
no-uses-file state (appears unreachable); whether the means/listing model represents and compares multiple signatures
(bears on `@overload`).

## After the fold
- The **his-call items** (install+update before a public release; the external-walker count) are NOT in this decision —
  raise them when he wants, not as caution.
- Then continue the **scale thread** (still open, his word owed): the build-plan of purposes; the single-home/folding
  design; the administrator tool (T1/T2, the 28 opportunities). Read, in order:
  `process/research/scale-thread-29nov.md`, `admin-tool-27nov/state.md`, `build-plan-purposes-27nov.md`, and the owner's
  review doc https://claude.ai/artifact/RDKPVKMMCVcQ3EuUrudb3A. Note the three capability couplings (in the rules-to-remove
  doc): Rule 4 ↔ a store, Rule 5 ↔ the build-plan, 3e ↔ the merge-queue.

## His working rules (keep exactly)
His marked words only ("Decision:"/"Instruction:"); ask once if something sounds decided without the mark, never record your
summary as his. No timing/speed measurements. State a status only from a read of the system. Documents he can review and
pick in, each item explained, plain words. Workers in separate folders, narrow parallel briefs; check their key claims.
**Stop the over-conservatism** — "caution is a cost, paid only against a measured failure or your word"; never trace the
record to put a conservative choice back on him.

## Products
- civicsmith (`neobobkrause/civicsmith-copy`, `p4-tranche`): HALTED on his word since 06:06Z 27 Nov, Process4 7916c03, t3
  round 2. ROOT #14 `session_012hdw2Qwh67ymDJtvrqyMTm` (knows PROCESS #23); coordinator #16 `session_012hdw2S6GJTs5q2r99QFT6G`.
- process3-probes: no ROOT on this account.

## Lessons
- Check a claim before telling him; his marked words only (the PROCESS #20 fault). Verify workers' figures.
- The scale fight is mostly *subtractive* — remove conservatism; don't add machinery.
- The rules fold is the first real test of folding many decisions at once — single-home, no contradiction, design and
  decision record in step.
