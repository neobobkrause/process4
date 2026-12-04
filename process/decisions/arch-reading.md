### Subject: ARCH's reading load — a bounded core, bounded product reads, the true fill reading, and integration

**The rule as it now stands.** ARCH reads in full at start only the texts of its routine work: design 00, 01, 01b, 02, 02b,
04, 04b, 05, 05b, 06 and its harness's part; build 02, 05 and 05b; its starting text. The texts it needs only at an event are
references, read in full before the act that needs them: design 03, 03b and build 03, 03b (a walk, a round's end, a tranche's
opening, end or drop, a release), build 02d (writing the process config), design 06d (a version move), design 09 (a deployment),
build 02c (the coding standard) and build 01b (a command it has not used that session) (`starting_texts/arch.md`;
`process/reading-sets.json`). Of the product it reads at start the process config, ranking page, module list and the owner's
record in full; its own decision record through the index at the record's head, opening an entry when a question touches it
(design part 5 §5; build text 2 §8); and of the shared state its own records in one `state read` (its handover, roles, stop,
standing notes, lanes, waiting work) and the `brief` where a state service is configured, reading the round record when it
writes it. Every long-lived role reads its fill from the usage of its own newest model message, not from a figure that lags
(design part 4 §5; part 7's fill-level row). PROCESS keeps a rule at its one home and does not restate it in the other texts a
role reads; a new mechanism's running rules go to a reference text unless the role uses them in routine work. No size budget or
new check is added (rule 2).

**Why.** The owner asked for a deep dive into ARCH's reading load and the dynamics of its growth (4 December 2026). Measured
(`process/research/arch-reading-04dec/`): each ARCH reached its first act at 34–48% of its handover budget; the process texts were
~57K tokens of a 100–145K start read, the rest the product's decision record and the whole shared state, both unbounded; 53% of
the process texts served routine work, 18% events, 29% other roles or the tool; they grew ~3,650 bytes a day toward the 175,000
maximum (~7 December), as new mechanisms and fixes added rules in texts ARCH always reads and rarely removed any; and the fill
figure from `get_session` lagged, so one ARCH ran to compaction at 95%. O1 moved 28 KB of event-only text to references (core
165 KB → 137 KB); O2 cut the unbounded product reads; O3 corrected the fill reading; O4 removed restated rules and leaked history.
Reading was not the cause of ARCH's slow starts, and half its refreshes came from version moves; those are separate matters.

**The owner's words.** 4 December 2026, in PROCESS #58's session (the request): "the real issue affecting ARCH is that the body
of documents it needs to read has expanded beyond what's reasonable. You need to do a deep dive into that issue … a load-bearing
understanding not just of the ARCH document set but also the dynamics that are causing it to grow." 4 December 2026, in PROCESS
#59's session, on options O0–O4 put on his standing page: "Decision: O1, O2, O3 and O4".
