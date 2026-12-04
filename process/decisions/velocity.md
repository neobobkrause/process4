### Subject: Development velocity

(Moved here from `design-decisions-2.md`, which had reached the single-text maximum, and extended on 30 November 2026.)

**The rule as it now stands.** Every design and implementation choice, for Process4 and for each product, weighs its cost
to development velocity — the time and cost it adds to the work. That cost is measured at the real product's full scale, and
across its later versions as the product grows — not on a small or trial example — because a choice that is cheap in the
small can be ruinous at scale. A choice that slows development needs a reason that outweighs that cost; caution alone is not
one. Every session is held to the same measure: it only runs the tests and takes the steps the work and the rules call for,
and seeks a decision or permission only where the rules do not already grant the act. The same measure governs prototyping
and measurement themselves: they carry a cost, sometimes large, and results that do not reflect real conditions mislead, so
each is kept lightweight relative to the task it serves and made as real-world as possible — or the gap to real conditions is
understood and accounted for — and a result is claimed only for what it covers. It is a working principle in design
part 1, section 6, and a known weakness in section 7: a choice made without weighing its effect on development velocity,
whose sign is a session about to fix a file's form, what sets off an act, a test, or a rule other roles' work depends on,
which the session meets by working out from the texts the time and cost the choice adds at the real product's full scale,
and saying so with the proposal.

Why (26 November 2026): the owner found, one after another, choices whose scaling cost no one had followed through — a uses
file holding the tool's own gaps, so each Process4 version rewrote all 203 of civicsmith's files; lines the tool could not
classify told of every earlier module; conversions read as changes; errors and side effects counted as interface changes.
A lesson in a handover lasts a generation or two; the design's principles and its table of weaknesses are read in full by
every role at every start. Researched in `process/research/weakness-implications-26nov.md`.

Why (30 November 2026): a set of process changes ran far slower than the work warranted, dominated by test runs and
confirmations nothing called for — PROCESS ran the tool's whole suite locally when the required run would run it anyway, and
asked the owner's word for acts the rules already granted. The owner extended the same measure to a session's own operation
and reworded the real-scale clause for clarity. The point is durability: a lesson that lives only in a session or a handover
dies within a generation or two, so it is placed where every role reads it fresh at every start.

**The owner's words.** 26 November 2026, PROCESS #19's session — in conversation first: "proper consideration should be made
of development velocity in design and implementation choices made by and for process4 and products like civicsmith and all
others." Then: "Decision: every design and implementation choice, for Process4 and each product, weighs its effect on
development velocity; add the principle and the known-weakness row as drafted." 30 November 2026, PROCESS #25's session —
the owner wrote and approved the full reworded principle verbatim as the design text (reproduced as "the rule as it now
stands" above, with his curly quotes normalized to the file's straight quotes), extending the measure to every session's own
operation, and then: "Refresh, adopting the new principles yourself. The new PROCESS will finish the plan. Let's see if the
velocity is significantly faster now."

30 November 2026, PROCESS #27's session, as standing direction (then unmarked): "all prototyping and measurements have a
cost — sometimes those costs are very significant. Those that don't reflect real world conditions and results aren't [sic]
not just a waste, they can be dangerous... any prototyping and measurements you engage in must be very lightweight relative
to the tasks they contribute to, and they must be as real world as possible, or at least the differences between them and
real world conditions must be understood and accounted for." Recorded as a decision on his marked word, 30 November 2026,
PROCESS #29's session, when asked whether to record it together with two other items: "Decision: record all three."
