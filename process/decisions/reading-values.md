### Subject: The reading values and how they are measured

**The rule as it now stands.** The four reading figures (design part 5, section 2) rest on the reading-fidelity measurement
of 20 November 2026 on Claude Code (model `claude-opus-5-5`, effort `medium`, a 1,000,000-token window;
`measurement/results/report.md` and `role-text-upward.md`). A Codex re-measurement is owed before they govern there (part 8).

- **The largest single text read in full: 60,000 bytes on Claude Code,** and 24,000 bytes on Codex until Codex is measured;
  20 percent below the largest clean read. It is set per harness, the one exception to the maximums applying on both
  harnesses (part 5, section 1; part 7, section 2).
  Design part 2 is over the Codex figure; it stays whole while no product runs on Codex, and before one does, the Codex
  figure is measured or part 2 is split.
- **The largest set of texts read together: 175,000 bytes,** measured: read whole at every size up to 220,000 bytes, with a
  25 percent margin kept.
- **A role's starting text: 8,192 bytes, and at most ten rules.** The limit is measured against the role's instructions
  proper, leaving out of the count the one mechanical fetch line (the clone command a session runs once at start and never
  rereads), which carries names and addresses, not rules (part 4, section 11; part 5, section 2). The conciseness rule keeps
  the texts short (part 5, section 3).
- **The fill level for a refresh: 50 percent,** above the measurement's 40, so that refreshes, which are expensive and slow,
  are minimised while leaving room to work on. Where no fill level can be read, as on Codex, the refresh comes only at a
  natural pause (part 8).

Two findings of the measurement, each settled as recommended (option (a)):

- **A cut read is silent.** A text past the harness's read-cut (about 25,000 tokens) comes back partial with no notice (part
  7, section 2). The guard is the single-text maximum below the cut, and each governing text stating its line count and last
  section at its top (part 5, section 1). No reading check, gate or stop is added.
- **Reading one's own fill.** A session reads its fill from the harness's own usage data (`get_session`, field
  `context_usage`); a bare headless `claude -p` reader cannot see it and guesses. Where a session cannot read its fill, it
  refreshes only at a natural pause (part 7, section 1; part 5, section 2).

The tool refuses nothing for size (part 6, section 5).

Why: the figures were provisional until measured, and the fetch line was counted against a budget meant for rules (the
size-headroom finding of `process/research/verification-sweep-19nov.md`). "As recommended" was PROCESS's proposal on his
standing page ("Process4 Waiting for Bob", thread 70f2987e), drawn from `measurement/results/report.md`, which kept the fill
level at 40; his exception set it at 50.

**The owner's words.** On how the starting-text limit is measured: "Decision: change the way the limit is measured as you've recommended." — 20 November 2026.
On the four values: "decision: as recommended, except that session refreshes a expensive
and slow, and thus should be minimized. So the fill level should be set to 50% - which still
leaves a lot of room to continue work up to the 74% when compaction can occur." — 20 November
2026.
On the two findings: "Decision: as recommended" — 20 November 2026 (on the standing page,
the two-findings item; option (a) for each finding).
On design part 2 over the Codex figure: "Decision: 0" — 26 November 2026, about 00:00 UTC (in PROCESS #17's session; options:
0 leave it whole while no product runs on Codex, recommended; A split it now and trim elsewhere to keep a job's reading set
under 175,000).
