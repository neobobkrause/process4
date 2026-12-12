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

**A more efficient notify (12 Dec)** — `notify-algorithm-12dec.md`: the owner asked. A run (2 to 8 minutes) reads every
module's uses whole each time (about 660 MB; the narrow read falls back), keeps nothing between runs though one set
changes per merge, works the changed items out twice, and type-checks each told user on both sides. Tool-only, same
who-is-told: about 491 s to 250 s on the measured run. Net batching is unsound. Built 12 Dec, the safe speedups A to C
(the narrow read survives a new name; a cache on the machine; one reader process), each proven byte for byte, with
`uses verify --reads` as ARCH's replay; D (reasons sent several at once) was left. The type-check question waits for the
owner.

