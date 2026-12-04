### Subject: The discipline gate: every start-read document governed, never longer, one home, budgets, two-level indexes

**The rule as it now stands.** Every document a role reads at start is governed, in every repository that runs the tool:
for the process, the design, the decision record, the build and starting texts, and the indexes (`process/research/README.md`,
`process/decisions-index.md`, `process/README.md`, `build/README.md`); for a product, the files its config names for each role.
The required run refuses, on the **base's** tool (`p4 doc check --strict --base`, so a pull request cannot weaken the gate that
judges it), a change that (1) makes a home present at the base longer (fold, never append); (3) adds text repeating an
eight-word run of another governed home (one home); (4) leaves a subject in two homes or the map stale; and `p4 sizes --strict`
refuses (5) a role whose start read is over its budget (N1; `process/budgets.json`, raised only by the owner). (2) A home absent
at the base is a new area and allowed; its bytes count against the budgets. The decision record is exempt from 1 and 3. Each
role's start read is its core, the top level of its two-level indexes, and its own records of the shared state; a handover
over 8,000 bytes is refused by `state write`. Every start-read index has two levels: a top index of areas (a new entry only
for a new area) and, per area, an index read on demand (governed, not budgeted) where items go. An area index over 12,000 bytes
is split into two areas; an entry marked `**RESOLVED` or `**SUPERSEDED` is moved by `p4 doc archive` to its area's archive,
with one pointer line left per area. The data behind the indexes grows without bound; only the start read is held. Each
product is prepared the same way before its first round (P); the decision records, the process's and each product's, are kept
one file per subject behind an index (S2). Design part 5 §1–§3, part 6 §5 and §7; build text 7 §6, build text 5 §1.

**Why.** The governing-document gate refused only structure, so a change placed at its home still grew it: governing changes
removed 9% of the bytes they added, the research index grew ~7.4K bytes a day, and PROCESS's start read 43,430 → 69,391 bytes
in a week; no product document was measured (`process/research/read-budget-04dec.md`; `arch-reading-04dec/`, b-growth and
d-other-roles). A rule stated in a text was not followed; a gate is. The design and its revision after the owner's questions —
two levels, so a fixed problem's top index has a natural maximum; status, not judged importance, decides what leaves the live
index; placement stays local — are in `process/research/discipline-gate-04dec.md`.

**The owner's words.** 4 December 2026, in PROCESS #59's session: "Rules aren't followed. Gates must be. How do we institute a
gate that enforces the needed discipline? * fold, only add when a new area * always in the right home * change must never
increase the document length. The research index must be a governed document - as must every document that is read at the
start. The same gated discipline must be instituted for all civicsmith's (and all products) roles. Process4 must enforce that
discipline." Then: "Decision: N1, P, S2" and "Decision: build the discipline gate as described, with two-level indexes and
status-based archiving".
