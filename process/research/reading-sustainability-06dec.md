# Reading sustainability: index candidates and budget headroom (6 Dec 2026)

Owner, 6 Dec 2026, PROCESS #68: every session must read its start-read set IN FULL (no skipping), so keep
it sustainable by (1) fewer documents per list, (2) index-and-read-on-demand, (3) homing/folding/no-
contradictions on every change, (4) length limits on what is read in full. Three questions: (A) which
start-read files should become indexed/on-demand; (B) can budgets be raised without any session exceeding
SET_MAX = 175,000 B; (C) if so, which budgets, per role, without tipping a session over 175k. Analysis
below (worker, 6 Dec; all figures from `node tool/p4.mjs --as process sizes`, cross-checked against
`process/governing-map.json`).

## The binding fact: the coordinator

Per-role start-read totals (p4 `sizes`, starting text included) and headroom to 175k:
coordinator 146,977 (28,023 free) ← binding; arch 135,185 (39,815); job 133,216 (41,784); lane 110,628
(64,372); root 87,125 (87,875); walking-session 50,017 (124,983); process 34,686 (140,314); watcher 5,034
(169,966, budget 85,149 — far over its load). Budgets (`budgets.json`) are pinned at current size, so any
growth needs the owner to raise a budget. The coordinator reads the widest set, so EVERY file it reads has
only 28,023 B of fold room — fold room for the whole design core is governed by the coordinator.

High-churn ∩ coordinator-bound (the real pressure points): design/02 (+149 lines), build/02 (+136),
build/05 (+123), design/00 (+111), design/04b (+86), design/04 (+74). (Churn caveat: repo history is only
4–6 Dec, so these are total recorded edit activity, a valid relative signal, not isolated 14-day growth.)

## (A) Index candidates — the PRIMARY lever (the gate forbids growth, so shrink the start-read)

- **design/00 §6 "Words used" glossary — 7,128 B of 11,632, read at start by all 7 non-watcher roles.**
  A glossary is the canonical on-demand case ("look the word up"). Moving it to an on-demand reference
  relieves EVERY reading role by 7,128 B at once (coordinator 146,977→139,849, etc.). Highest breadth, lowest
  risk. Recommended first.
- **design/02 §7 "the notice to user modules" — 18,326 B of 31,933 (57%), read by coordinator/arch/job.**
  §7 is largely the tool-internal closure/means algorithm and the reaching-rule internals — reference, not
  start-read. Keep an always-read core (§1–§4, §6, §8, a trimmed §7: notice/domain/range/means definitions,
  the who-knows table, what-changes/not-a-change, what-a-told-module-does ≈ 17–18k) and move ≈ 13–14k of §7
  internals on demand. Relief ≈ 13–14k off EACH of coordinator/arch/job — the biggest single lever, and it
  hits the binding role. This is a real split (a process change), larger than the glossary.
- **build/02c §10 coding standard — 16,490 B, job-only.** Harder to split (a job needs most of it); ~6–8k of
  uses-file derivation detail could move. Job-only relief.
- Lesser: build/05 §2 record formats (5,785 B, RT/CO/AR/LA); design/04 §10/§11.

Combined, the glossary + design/02 split give coordinator/arch/job ≈ −20,600 each and −7,128 to the other
four roles — nearly doubling coordinator's 175k headroom (28,023 → ~48,700) with NO budget raise.

## (B) Can budgets be raised under 175k? YES

Every role is under 175,000; the amount under = the max a budget could be raised before that role could reach
175k: coordinator +28,023, arch +39,815, job +41,784, lane +64,372, root +87,875, ws +124,983, process
+140,314, watcher +169,966. Coordinator binds.

## (C) Budget-raise options (per role; budgets.json is owner-merged — PROCESS drafts, owner merges)

- **Option 1 — uniform +10,000 each** (watcher unchanged): coordinator 156,977 (89.7% of 175k), arch
  145,185, job 143,216, lane 120,628, root 97,125, ws 60,017, process 44,686. Simple; ~18k cushion below 175k.
- **Option 2 — round tiers:** heavy (CO/AR/JO) 160,000 (91.4%); mid (LA/RT) 125,000; light (WS/PR) 75,000;
  watcher unchanged. Memorable; fixed 15k cushion on the heavy tier.
- **Option 3 [recommended] — index-first, then a small raise on the reduced base.** Land the glossary +
  design/02 split FIRST (base drops ~20,600 for CO/AR/JO, 7,128 for the rest), then set budgets with ~15k
  fold headroom: coordinator 141,000 (80.6%), arch 130,000, job 128,000, lane 118,500, root 95,000, ws 55,000,
  process 45,000, watcher 85,149 (or trim to ~20,000). More long-run headroom at LOWER budget numbers;
  coordinator peaks at 80.6% with ~34k true fold room vs 28,023 today.

## Recommendation

The "never longer" gate makes the index-splits (A) the primary lever — they shrink the start-read so the
always-read index stays ≤ base, and they need no budget raise. Budget raises (C) are the enabling secondary
lever, best applied on the reduced base (Option 3). Suggested order: glossary split (broadest, safest) →
design/02 §7 split (biggest, on the binding role) → budget raise on the reduced base. Each is a process
change on the owner's marked word; budgets.json he merges himself.

Grounds: worker analysis 6 Dec 2026 (read matrix, headroom, fold-room ranking, churn, section sizes);
`process/reading-sets.json`, `process/budgets.json`, `process/governing-map.json`, `design/02-*.md` (§7),
`design/00-index.md` (§6).
