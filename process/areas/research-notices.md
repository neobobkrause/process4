# Research area: notices
Archived entries: `research-notices-archive*.md`, moved there by `p4 doc archive` (resolved or superseded; read on demand).

**The notice-narrowing gate** — `precision-26nov/`: who-is-told measured; the real gate for any notice narrowing is
`measure.mjs` against `needs.json` (the notice-proof alone is necessary, not sufficient). `uses-metadata-25nov/`: the
coding standard's design and proofs ("Decision: C, the full standard, with the first pass of 8").

**Uses data and notices: is telling per push?** — `uses-and-notices-07dec.md`: no — merge only, items named; the
waste is needless tells. Decided 7 Dec: tell only where the used part changed.

**The reader and class members set by `this.x =`** — `reader-members-10dec.md`: `(unnamed)` loses no notice; a
member set in two places over-told through the second method's range. Fixed (every declaration ranged; named).

**Answering a notice in the store (12 Dec)** — `notice-answer-design-12dec.md`: the owner's decision of 11 Dec; notify runs a
told module's related tests on the tranche tip, a pass answered in the store, a failure a told job; open jobs told in the
store only; orphan sets retired; notify's reads cut. **OPEN: building (store PR first); civicsmith after its round.**

**Ready jobs pulled back by notices (12 Dec)** — `ready-job-notices-12dec.md`: 76 notices reached ready jobs on civicsmith,
69 changed nothing; hit jobs took 28 min to merge against 6. Decided 12 Dec (B) and built: notify answers a ready job's
notice itself, on its head merged into the tip.

**A notify run's cost (12 Dec)** — `notify-run-cost-12dec.md`: `notify 2367` took 2,528 s; 684 MB of reasons sent, 410 MB
printed (fixed: reason size and print bounded); the 20-minute answering budget answered 51 of 92 and swept 0 of 1,455.
Decided 12 Dec (B) and built: `notify <pr>` records the affected modules as untried; `notify --sweep` tests each once on
the tip.

**A more efficient notify (12 Dec)** — `notify-algorithm-12dec.md`: the owner asked. A run read every told module's uses
whole (about 660 MB), kept nothing between runs, and worked the changed items out twice. Built, who is told unchanged: the
narrow read survives a new name, a machine cache by set id, one reader; `uses verify --reads` compares both ways. Net
batching is unsound. **OPEN: measure on civicsmith; the type check with the owner.**

**Why so many modules are told (12 Dec)** — `why-told-12dec.md`: the owner asked. Ten notices, 695 tellings: 55% to a
module using nothing that changed, told because it lacks the `cleared` mark; 126 of 201 converted modules can never get
it (converted before 7 Dec, or no conversion job). 75% of decided notices found nothing. Decided B 12 Dec, built.

**Does the notice step earn its cost? (12 Dec)** — `notice-strategy-12dec.md`: the owner asked. Over a round the told
modules are nearly all of them, so per-merge notices save almost no test and cost 7 to 15 hours; one pass over every module
at the round's end is about 2 to 2.5 hours (inferred). Options A keep, B open jobs only, C none. **OPEN: with the owner.**

