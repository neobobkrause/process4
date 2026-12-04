# ARCH's reading load, and why it grows (4 Dec 2026) — the study

The owner (4 Dec, PROCESS #58 session): "the real issue affecting ARCH is that the body of documents it needs to read has
expanded beyond what's reasonable. You need to do a deep dive into that issue … a load-bearing understanding not just of the
ARCH document set but also the dynamics that are causing it to grow." Three workers measured it; their full reports are the
grounds, to be read in full before options are put:
- `a-anatomy.md` — what ARCH reads at start, section by section, who it serves, duplication, reference reading.
- `b-growth.md` — the set's size over time from git history, what drove it, the fold discipline, structural causes, projection.
- `c-effect.md` — nine real civicsmith ARCH sessions (#46–#54) measured from their transcripts.

## Interim synthesis (PROCESS #58, from the three reports' summaries; to be checked against the full files)

1. **The start read costs a third to a half of ARCH's working budget, and the process texts are only part of it.** Each ARCH
   starts at ~86K tokens of fixed baseline, then reads 100–145K more: the 19 process texts ~57K tokens, product files 32–38K
   (decisions-arch.md alone ~57K chars and growing), the full shared-state read 23–25K (all 13 records, ~105 KB, the round
   record 61 KB, ~24% other roles' handovers). So 34–48% of the ~500K handover budget is gone before its first act (c §3, a §1, a §4).
   Only the process texts are measured against the 175,000-byte maximum.
2. **Half of the process texts serve ARCH's routine work** (53%); 18% is needed only at rare events (walks — none yet —,
   releases, tranche open/end, moves, switches, lanes); 29% is written for other roles or is the tool's internal algorithms and
   formats. History is negligible (~0.2%) and duplication a few KB (a §2–3, b §6).
3. **It grows ~3,650 bytes a day and will cross the maximum again around 7 Dec** (~18 more PRs). The 1 Dec cuts bought 22 KB;
   42% was gone in 2.5 days. Causes: new mechanisms land their running rules in texts ARCH always reads (54% of their bytes);
   fault fixes remove only ~11% of what they add; sections only ever grow (17 of 25); arch.md is at its rule cap so rules lengthen;
   the only brake is a ceiling (the 175,000 refusal), not a budget (b §1–5, §7–9). ARCH reads 68% of the design's bytes.
4. **Reading is not what makes ARCH slow to fill slots.** The reads take ~20–30 s; the 16–37 min to the first job went to
   reconciling stale state, `next-job` runs of 3–5.5 min, auto-mode denials, fault reports and decision PRs (c §5).
5. **Refreshes come every 1–2 hours regardless** (~15 ARCH generations a day): half from version moves, half from context.
   Working-life growth is 2.9–4.8K tokens a minute, ~60% the model's own retained thinking, then notifications (69–262K chars
   a session), `p4 open` texts and session listings. Removing the start read would lengthen each life by ~30–55%, not end
   frequent refreshes (c §1, §6–7).
6. **The fill gauge rule 9 relies on is stale.** `get_session`'s context figure lagged by turns; #53 believed it was at ~34–41%
   while at 64–94%, ran to 950K and was auto-compacted (losing what it read) before handing over (c §8).
7. **The set is incomplete as well as large**: ARCH's command reference (build/01b) and the state-service/charter/plan material
   are outside it, it points outside itself 67 times, and ARCH cannot read one section on demand (`doc home` is not its act and
   would read the product's map) (a §8, §10).

## Directions to develop into options (not yet options; rule 1 — "no change" among them)
- A bounded ARCH core plus reference reading on demand (the 1 Dec option B, `reading-handoff-admin-tool-01dec.md`), with the
  rare-event and other-role parts moved out and a way for ARCH to open a section of the process copy.
- Bounded product reads at start: the `brief` (or a scoped state read) instead of all 13 records; decisions-arch.md read by index.
- A growth brake that is a budget, not only a ceiling (e.g. a change to ARCH's core must fold out what it adds) — the owner's call.
- Working-life load: fewer wake notifications, shorter `p4 open` output, and a reliable fill measure for the handover rule.
- No change.
