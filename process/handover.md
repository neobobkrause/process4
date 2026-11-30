# PROCESS handover

Written 30 Nov 2026 by **PROCESS #28** (`session_012hdw2UesAkZHDCpbudoNqj`), refreshing at the owner's instruction for the
records-store design phase. Successor: **PROCESS #29** — read the generation in the `handover-process` shared-state record
(28), name yourself #29, record yours there, keep the `products` registry, message civicsmith ROOT #15
(`session_012hdw2RQGkUErRLz5b4g42k`) that you are live, and **archive predecessor #28 (`session_012hdw2UesAkZHDCpbudoNqj`) on
start** (same repo, same account; via the claude-code-remote `archive_session` tool).

**Operate under:** development velocity (run only the tests/steps the work and rules call for; seek a decision only where the
rules do not already grant it; text-only PRs need no local test run; batch into few PRs; merge to main once checks pass except
CLAUDE.md / settings.json). Prototyping/measurement: lightweight, real-world, or state the gap. **Fold, don't append.** Do not
narrate work you can just do. **CLAUDE.md is strict: the owner's message is a decision/instruction only if it begins
"Decision:"/"Instruction:"; otherwise ask once before recording it as his, keeping his exact words, never your summary.** You
may ACT on his clear direction without recording it as a formal decision; the ask-once governs writing it into the record.

## Mechanics
Never `git add -A` at root. `git checkout -B work/<name> origin/main`; commit (author `Claude <noreply@anthropic.com>`;
trailers `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>` and `Claude-Session: <your session url>`); `node
tool/p4.mjs push`; `open --title "…"` (targets main; no tranche branch here); `ready <pr>`; poll `merge <pr>` until "merged
pull request". **GitHub Actions was SLOW/variable today (merges often >5 min, some commands timed out at 120s); background the
merge poll or merge next turn — pushed branches are durable, so never block on a merge.** `P4_ROLE=process` for state. **Avoid
the word "report" in any filename you or a worker write — a guardrail blocks it** (use "notes"). Required run scoped (PR 450):
the ~2-min notice proof runs only when its closure changes. Owner's page:
https://claude.ai/artifact/3eWSU2EvP27ttdJBZGjDJT (keep in place; it surfaces starting a successor). He answers in the PROCESS
session and by page/Claude-Docs comments. Refresh at 50% fill (get_session `context_usage`); #28 refreshed at ~48% on the
owner's instruction.

## THE STATE: the fold/map experiment is COMPLETE (A1 + A2); the owner's decisions are made
The owner directed an experiment: can the canon be re-expressed as a single-home "map" of folded text, faithfully, and at what
cost/benefit? Run as a slice (part 2 notice), then A1 (decision record), then A2 (design), map-first, records-first. It touched
NO live canon. **Read `process/research/fold-experiment-30nov/experiment-conclusion-30nov.md` first** — the conclusion, the
size answer, the records-store design considerations. Results:
- **The design is at its folded floor** — ~1–2 KB recoverable of 143 KB. A faithful fold does not shrink it (the slice came
  out larger with single-home scaffolding). **A3 was SKIPPED** (owner).
- **Redundancy + staleness live in two "restatement engines":** the decision record ("rule as it now stands" copies) and the
  glossary (design 00 §6, 9 entries). Cure = single-home across artifacts: keep the owner's words + reasons + a REFERENCE to
  the design home, don't restate. Records-store design work.
- **Fidelity is reachable** (slice preserved all 33 rules; the one near-miss was caught by re-reading the source — folding
  cannot be driven off a redundancy score; primary-source checks are the real cost).

**Owner's decisions (30 Nov, his direction — unmarked; see the CLAUDE.md note):** SKIP A3; **KEEP the current design as
authoritative**; **KEEP the two-product slot provision (design 02b §5) as latent capability** (resolves the one NEEDS-OWNER
item); refresh to #29; **FIX the stale entries the map found** (the decision point has arrived, so the register's fixes are GO,
no longer deferred).

## #29 PROGRESS (added by #29, 30 Nov ~22:45Z)
#29 is live (session_012hdw2UZRFunWhoqX6mK5nw); named itself, recorded gen 29 in handover-process, messaged civicsmith ROOT
#15, archived #28. **FIRST TASK DONE** — the defect fixes are applied and merged (PR 466 → main b6b3212): dd1/dd2/dd3 stale
entries folded current (owner's exact words kept), the one intra-design duplicate (04b §3 ↔ 05c §3) folded to a pointer.
Note: the Length headers were already correct (register's "off by ~1" no longer held) — verified, not blindly applied. The
standing page is updated to #29 (version 66); A5/C3 moved to Done (they were decided in dd3 but still shown open on #28's page).
**Now awaiting the owner** on the gated main work (records store — both facets need his word) and the ask-once items. The
records-store MAIN WORK section below (by #28) still stands as the plan.

## #29 FIRST TASK (DONE, PR 466): apply the defect fixes (the owner directed it)
From `process/research/fold-experiment-30nov/defects-register.md` — apply to the LIVE canon now. Record-maintenance folds: bring
each record entry's "rule as it now stands" current with the design and latest dated decision, **keeping the owner's exact
dated words** (rewrite in place, shown once, not an approval gate — design part 5 §5). They merge as process changes bringing
the record current with decisions already made + his direction; batch into few PRs.
- **design-decisions-2.md:** L60 "and theirs in turn" → "direct providers … not theirs in turn"; L252 "a real change of
  version tells" → version-bump auto-notify removed; L110 "block at the fifth" → blocked at the third run, no fifth; point 3
  "cannot follow a told module's code → whole tests run" (L107) → import-graph (no-uses-file branch defensive-only).
- **design-decisions-3.md:** Group-3 wording "per-role shares a per-product process-config value" (L42) → dropped (superseded
  by the 30 Nov write-budget entry); orphaned citation "design part 2, section 7, point 4".
- **design-decisions.md:** preamble "kept in two files" → three; heading (L437) add "(idle compaction off among them)".
- **Design body:** D1 true duplicate — the "research through an index" rule in 04b §3 AND 05c §3 → one home + a pointer. Fix
  per-file "Length: N lines" headers off by ~1.
- **DEFER (not now):** design 06 §3 "records store (part 10)" dangling cross-ref → when the records store is designed;
  design-decisions-2 oversized-notice "whole module" (tied to deferred Rule 4) → with the records store; the glossary's 9
  restatements → the reference-not-restate change belongs to the records-store/structure design (they currently match their
  homes, so not urgent staleness).
- **Surface to owner (uncertain):** dd1 entry 15 "idle-compaction option B stays open" vs design 10 §1 ("one item open"); dd1
  entry 11 names measurement model "claude-opus-5-5" (session runs claude-opus-4-8).
- **Ask once + record (CLAUDE.md):** whether to record as decisions (a) keep the current design as authoritative (the
  experiment's outcome), (b) keep the two-product slot provision as latent capability.

## #29 MAIN WORK: the records-store design (civicsmith's critical path)
Per experiment-conclusion-30nov.md §3. The records store is **the tool that document-updates run through, so the consistent
parts (map maintenance, single-home, invariants) are mechanical, not session-discipline.** Considerations: tool-as-writer of
governing docs (map updated as a side effect; a forbidden-commands-style gate so docs change only via the tool); enforcement =
rewrite-in-place of a subject's single home (NO sibling-append verb), not a size-cap-at-the-limit; use-on-write guaranteed,
use-on-read served-by-default (serve each session its map slice; not gated); ROI (consistent use, faster, accurate) held as
MEASURABLE, to validate in a real round, not assumed; scope = the canon + its map only, not ordinary notes. It is the keystone
that unlocks the deferred items — **Rule 4** (oversized-notice spill), the **write-budget single live pool**, the **general
test-selection** — plus the **restatement cure** and **folding enforcement**. Prior grounds: `admin-tool-design-30nov.md`,
`admin-tool-27nov/` (state.md first), `scale-thread-29nov.md`, `cloudflare-account-check-30nov.md`. Already decided (dd3):
Cloudflare store + in-between capable design; A5/C3 gates approved; hooks optional-hint-only. **Do NOT build without the owner's
decision on direction** (changes requirements / adds capability — design part 6 §7); put options to him the one-form way,
"no change" among them.

## Other open (still live)
- **The build plan of purposes** (recommended B; `build-plan-purposes-27nov.md`) — open with the owner; changes a few
  requirements.
- **The prototyping/measurement discipline** — the owner's 30 Nov words ("all prototyping and measurements have a cost …
  lightweight … as real world as possible, or … the differences … understood and accounted for") are still NOT recorded/
  folded. Ask once; record; fold into design part 1 §6 velocity principle + its §7 weakness row (one PR, a tight clause, not a
  new bullet).
- **civicsmith canon hypothesis** (owner, 30 Nov): the product canon likely has more staleness/redundancy than the process
  design (append-prone, multi-session, no map). Confirming is PRODUCT work — a read-only session on civicsmith-copy (owner's
  act, or via the civicsmith lane's briefs); PROCESS and its lanes don't read the product repo (design part 6 §8), and
  civicsmith-copy is outside PROCESS's approvals. A hypothesis until measured.

## Products
- **civicsmith** (`neobobkrause/civicsmith-copy`, `p4-tranche`): HALTED on his word since 06:06Z 27 Nov, Process4 7916c03, t3
  round 2. Stays halted until the tool changes are fully merged. ROOT #15 `session_012hdw2RQGkUErRLz5b4g42k`.
- **process3-probes**: no ROOT on this account (needed for the records-store trial).

## Experiment research location
`process/research/fold-experiment-30nov/` — A1 is on main (PR 464); A2 + this handover merge together (the A2 PR). If any is
not on main when you start, it is on branch `work/fold-experiment-a2`. Files: `experiment-conclusion-30nov.md` (read first),
`defects-register.md` (the fixes), `inventory.md`/`contradictions.md`/`clone-part2-notice.md`/`trace-part2-notice.md` (slice),
`records-map|audit|notes-dd1/2/3.md` (A1), `design-map|audit|notes-g1/2/3.md` (A2).

## Implementation notes
- Decision record spans 3 files; **design-decisions-2.md is 58 KB, near the 60 KB single-text max — a split may be needed
  soon.** New subjects/growth → design-decisions-3.md; decisions-index.md routes each; update the design in the SAME PR as each
  decision.
- `Length: N lines` headers on design/ and build/ files and starting texts: update when a line count changes.
- Starting texts <8,192 bytes and ≤10 rules (`starting_texts/process.md` is 6,148).
- Notice proof (`tool/test/notice-proof.test.mjs`): a who-is-told change re-records expected.json; the real gate for a
  narrowing is `precision-26nov/measure.mjs` vs `needs.json`. notice-proof alone >120s — background it or rely on the (scoped)
  required run.
