# ARCH's reading load, and why it grows (4 Dec 2026) — the study

The owner (4 Dec, PROCESS #58 session): "the real issue affecting ARCH is that the body of documents it needs to read has
expanded beyond what's reasonable. You need to do a deep dive into that issue … a load-bearing understanding not just of the
ARCH document set but also the dynamics that are causing it to grow." Three workers measured it; their full reports are the
grounds:
- `a-anatomy.md` — what ARCH reads at start, block by block, who each block serves, duplication, reference reading.
- `b-growth.md` — the set's size over time from git history, what drove it, the fold discipline, structural causes, projection.
- `c-effect.md` — nine real civicsmith ARCH sessions (#46–#54) measured from their transcripts.

## Findings (PROCESS #59, checked against the three full reports)

1. **A start costs ARCH 34–48% of its handover budget before its first act; the process texts are under half of that.**
   Every ARCH begins at ~86K tokens of fixed baseline (system prompt, tools, CLAUDE.md, start message) and then reads
   100–145K more, reaching its first act at 171–239K of the ~500K at which rule 9 hands over (c §2b–2c). The clean full
   reads (#50, #52, #53) split as: the 19 process texts ~57K tokens (48–51%), product files 32–38K (27–33%), the shared
   state 23–25K (19–21%). The single largest reads are product and state, not process: `decisions-arch.md` (57→62K chars in
   six hours, ~5K chars added per 6 h, no split rule — build text 2 §9 leaves it "not settled") and the saved `state read`
   output (57–62K chars read of a ~114 KB file; all 13 records, 105 KB as printed, of which the round record is 61 KB and
   other roles' handovers 25 KB, 24%) (a §1b, c §2b). Only the process texts are measured against the 175,000-byte maximum.
2. **About half of the process texts serve ARCH's routine work.** 53% (88 KB) is routine; 18% (29 KB) is ARCH's only at an
   event — walks, round end and deployment (14 KB; no walk has ever been made), tranche open/end/drop (4.4 KB), release
   (3 KB; none made), version move/approvals restart/account switch (5.3 KB), lanes (2 KB); 29% (48 KB) is written for other
   roles (18 KB) or jobs and walkers (4 KB), or is the tool's own algorithm and comment forms (26 KB, e.g. design part 2 §7's
   who-is-told, build text 5b's records) (a §2). Five files are wholly or almost wholly event-only: design 03 and 03b,
   build 02d, 03 and 03b (28.5 KB). Dated history is small but leaking back (0.2–1.4% by marker; six dated attributions
   added 2–4 Dec after the no-history decision); verbatim duplication is a few KB, but one rule is often written in three or
   four places ARCH reads (24 cases, a §3) (a §2e, b §2.2, §3.3).
3. **The set is also incomplete.** ARCH's command reference (build text 1b, 30 KB) is outside its set and references, yet
   five of the seven sessions read it at start or mid-life; the state service, charter and plan have no home ARCH reads; the
   core points outside itself 67 times; and ARCH has no partial (one-section) reading of the process copy — `doc home` is not
   among its acts and would read the product's map, not the copy's (a §2f, §4; c §3c). Stale text: `starting_texts/00-index.md:37`
   lists 06d and 09 as ARCH's always-read files; design part 7's shared-state row says "on GitHub", untrue for civicsmith.
4. **It grows ~3,650 bytes a day and will cross the maximum again around 7 Dec** (range 6–8 Dec, ~18 more PRs that touch
   it), when the sizes gate will refuse the change that crosses (b §5). The 1 Dec moves bought 22 KB; 42% was gone in 2.5
   days. The growth is operative rule text (~95%). Its drivers: new mechanisms (~38.5 KB; since the last cut 69% of growth —
   a mechanism's specification goes to tool texts but its running rule to design 04 §10, build 05 §2–3, 05b and arch.md),
   owner refinements (+19.7 KB, removing 25% of what they add), fault fixes (+13.4 KB, removing 11%) (b §2). Since the fold
   gate (1 Dec) changes land at their home but are not integrated: removed/added fell from 38% to 9%; 17 of 25 changed
   sections only grew; #562 wrote one rule into four places (b §3). Structurally: ARCH reads 68% of the design's bytes, so
   nearly every process change lands in its set (31 of 37 design PRs since 27 Nov); the maximum is a ceiling, not a budget,
   and the only remedy used is moving whole files out; arch.md is at its 10-rule cap, so its rules lengthen (b §4).
5. **Reading is not what makes ARCH slow.** The 19 files load as parallel reads in 18–27 s; ARCH is grounded 4–5 min after
   start. The 16–37 min to its first job and 33–52 min to full slots went to reconciling stale state, `next-job` runs of
   3.3–5.5 min, auto-mode denials, fault reports and decision PRs (c §2d).
6. **Refreshes come every 1–2 hours whatever the start read.** Mean life 93 min (~15 ARCH generations a day). Of the eight
   finished generations, four ended at a version move (the 21st to 24th moves, within four hours) and four at context.
   Working life grows 2.9–4.8K tokens a minute: ~60% the model's own retained thinking (est.), ~25% tool results —
   notifications first (#53: 262K chars in 28 wakes, many "routine CI, nothing actionable"), then `p4 open` texts and session
   listings. A zero start read would lengthen each life ~30–55%, not end frequent refreshes (c §1, §3).
7. **The fill gauge rule 9 relies on is wrong.** `get_session`'s `used_tokens` lags by one or more turns and sometimes reads 0.
   #53 read 33% when it was at 57%, then estimated ~34–41% while at 64–94%, ran to 950K and was auto-compacted (losing what
   it read) before handing over. The true fill is the usage sum on the session's latest assistant message (c §4).
8. **The required reading is not followed evenly.** #49–#53 read it all; #47 late; #48 part; #51 skipped decisions-arch.md;
   #46 and #54 read none at start (#54 read 02c, 02 and 07 later on demand) (c §6).

## The problem, in plain words

Two problems sit under the owner's one. (I) **Each ARCH pays a large, fixed start read**, and more than half of it — the
product's decision record and the whole shared state — is outside any limit and grows without bound. (II) **The process texts
ARCH must read grow by a design habit**, not by bloat: ARCH reads nearly the whole design, so every new mechanism and fix
lands there, and the only brake is a ceiling that, when hit, forces whole files out. Two adjacent faults make it worse: the
fill gauge is stale (so the 50% handover misfires), and half of ARCH's refreshes come from version moves, not context.

## Options (rule 1: each can be taken alone; "no change" among them; their interactions below)

- **O0 — no change.** Every ARCH keeps paying ~100–145K tokens at start; the sizes gate refuses the change that crosses
  175,000 around 7 Dec, and the next fix will be another emergency file move.
- **O1 — a bounded ARCH core (process texts): move the event-only files to reference reading, with a trigger each.** Design 03
  and 03b, build 02d, 03 and 03b become references, read in full before a walk, round end or deployment, a tranche's
  opening, end or drop, a release, or a version move (where 06d already is). Build text 1b (the commands) joins the references
  ("before a command you have not used this session"), so reading that already happens is named, not added. Core
  165 KB → ~137 KB (78%), ~9–10K tokens less per start, ~8 days more of headroom at today's rate. A membership change like
  1 Dec's: reading-sets.json, arch.md's reading paragraph, the 00-index table. No rule text rewritten. **O1+ (later, larger):**
  also split the tool-algorithm and other-roles text out of design 02 §7, build 05 and 05b into tool-facing files (up to
  ~48 KB more), and give ARCH a way to read one home of its copy (`doc home --copy`); a C&D-sized refold.
- **O2 — bounded product reads at start.** (a) ARCH reads its own records (roles, stop, standing notes, lanes, waiting work,
  its handover) and the `brief` (now 3.6 KB, its stale anomaly list fixed by PR 616) instead of all 13 records; it reads the
  round record when it writes it. ~15–18K tokens less. (b) ARCH's decision record gets an index at its head, like PROCESS's
  decisions-index: ARCH reads the index at start and opens an entry when a question touches it. ~15–20K tokens less, and the
  one unbounded read stops growing with the record. Both are starting-text and build text 2 §8 changes.
- **O3 — fix the fill reading.** A long-lived role reads its fill as the usage sum of its own latest assistant message
  (`list_events` on itself), not `get_session`'s `used_tokens`; design part 7's fill-level row and 04b §5 say so. Applies to
  every long-lived role (PROCESS included). Measured fault (c §4); without it the 50% rule keeps misfiring whatever else is done.
- **O4 — integrate, don't only place (PROCESS's own practice, no gate).** One cleanup pass: remove the restated copies of a rule
  where its home is in the same set (the 24 cases), the six leaked dated attributions, and fix the two stale texts — a few KB,
  and three or four statements of a rule become one. Thereafter PROCESS writes a new mechanism's running rule into a reference
  text by default, and only routine rules into ARCH's core. A *budget gate* (a change to the core must net out) is not offered:
  rule 2 bars a new gate without your explicit change to the requirements.
- **Related, not reading (put for completeness):** (R1) half of ARCH's refreshes are version moves — fewer, batched moves
  (ARCH already queues the next to a round boundary) would halve refreshes more than any reading cut; (R2) routine CI wakes
  are the largest working-life tool cost — the source should be measured before a change (rule 6).

**Interactions.** O1, O2 and O3 all change starting texts (arch.md, and O3 every long-lived role's), so civicsmith takes them in
**one** version move — itself a cohort refresh; sending them together avoids extra moves. arch.md is at 7,263 of 8,192 bytes:
O1's triggers and O2's scoped read must fit by rewording rule text, not adding a rule. O1 and O4 together hold the core well under
the maximum without a gate; O2 cuts the larger, unlimited half of the start read. Together O1+O2 cut ~40–45K tokens per start
(about a third of the start read) and, with O3, make the 50% handover real.

**Recommended:** O1 + O2 + O3 + O4 together, in one change and one move; O1+ only if growth continues after them; R1/R2 as
follow-ups measured separately.
