# The record of the owner's decisions about the Process4 design, third file

PROCESS is the only writer of this record (design part 5, section 5). It continues `design-decisions.md` and
`design-decisions-2.md`, which say how the record works; all three files are read through `decisions-index.md`. This file
was opened because `design-decisions-2.md` had reached the single-text maximum (part 5, section 2); it takes each new
subject the same way, until it nears 60,000 bytes. The split continues the established file-1-to-file-2 pattern and answers
the open item on splitting the record (part 10, section 2, item 10), by that same mechanism and nothing new.

## Entries

### Subject: The over-conservative-rules fold (Groups 1–6)

**The rule as it now stands.** On the owner's instruction (29 November 2026) PROCESS researched the whole rule set for
over-conservative rules to remove, with the implications fully traced against the design and build texts (the grounds:
`process/research/conservative-rules-implications-29nov.md`, superseding the raw audit `conservative-rules-audit-29nov.md`;
the owner's review document, artifact `SBJT4CqxpRfzxaGDYf9SvQ`). The result is selective, not sweeping: the removable
over-caution is concentrated where it is backed by the measured civicsmith failure (the 199-module notice and the
whole-module retests), while much of what the audit flagged is a correctness floor, a published-limit guard the owner asked
to honour, an acceptance test, or a measured invariant, and is kept. The owner adopted the recommendations as a group. What
the decision adopts, group by group — each folded in its own pull request, the rule as it now stands stated in the subject
entry named:

- **Group 1 (notice reach).** Narrow Rule 1 (an outside-standard place reaches only its module's transitive providers, not
  every earlier module; `mayRefer: '*'` only for an unresolved computed import), Rule 2 (a told job's related tests chosen by
  recorded places and the import graph, not the whole module: a mock's notice runs the tests that mock the changed member,
  and a change the tool cannot follow a call into reaches its tests by the import graph; the no-uses-file whole-module branch,
  dead for a told job, is kept only as a defensive fallback for a missing or unreadable uses file), and Rule 4 (an oversized
  notice spills across comments rather than collapsing to the whole module). Keep Rules 3, 5, 6 and 7 — the preconditions
  that make the narrows safe. (Subjects "Who a change tells", "How a notice reaches a user", "The round: slots, merge order,
  blocked jobs and a flaw handed back".)
- **Group 2 (over-detection).** Narrow the equivalent-rewrite over-report (the precision tightening) and mock telling (only
  on a real interface change of the mocked member); keep the late-notice rule. The equivalent-rewrite precision was the
  26-November "only a change of an item's stated types or bounds tells" tightening (already in force); under it the design's
  blanket sentence that the tool "may find a change in an equivalent rewrite, never miss one in a different one" is removed as
  inaccurate (30 November 2026), while the computed-means signals that still tell — a value becoming a class instance, an item
  newly needing `this` — are kept, since dropping them would miss real changes whose stated type is unchanged (verified
  against the converted proof), with a job's `--same` record the valve for the over-reports. Remove the auto-notify on a
  package or host version bump — his resolved choice; the exposure is caught at the using
  module's next job, the walks, and the release-time install and update. (Subjects "Who a change tells", "How `notify` reads
  the product".)
- **Group 3 (GitHub throughput).** Keep the throughput margins as mechanisms that each track a published GitHub limit; keep
  the 30-minute cap freely tunable. (The per-role-shares-as-per-product-config part this group first proposed was later
  dropped — one product at a time — see the subject "The GitHub write budget: one product-wide allowance", 30 November.)
  Narrow the merge wait to direct providers (drop "and theirs in turn", design part 2, section 8); keep the no-uses-file
  direct-import fallback.
  (Subjects "The round: slots, merge order, blocked jobs and a flaw handed back", "GitHub's limits".)
- **Group 4 (let-fail over catch-in-advance).** Remove "the fresh session first works out why the corrections were made, so
  as to foresee the others" (design part 4, section 10). Narrow the failure-count handling: at the third failed run (two
  failed corrections) the module is recorded blocked and the matter goes to ARCH as a design question, with no
  replace-the-session-and-try-twice-more step and no fifth-run threshold; a session fault (compaction, death) stays handled
  by refresh-at-fill and ROOT's wake. Narrow the account-switch one-for-one sweep to a trial-only confirmation, not a
  standing per-switch gate (build text 6, section 5). Keep the walks and the fresh per-round deployment, **and keep the
  internal walk as it stands** — the owner's resolved choice, no change to it. (Here; build text 6; the subject in
  `design-decisions-2.md`.)
- **Group 5 (coding-standard bans).** Lift R19 (narrowing — intra-module), R13 (same-base quantities — narrowed to where
  requirements distinguish them or two coexist at an interface), and R21 for a purely intra-module top-level timer. Hold R20
  (conditional / `infer` / indexed-access with a literal key) and R10 `@overload` behind the ban as language-reader work,
  until the tool can read the construct. Keep R16/S4, the product `.d.ts` ban, template-literal and mapped-over-`keyof`
  types, and R22 (a determinism rule implementing part 2, section 6). (Subject "What the check refuses".)
- **Group 6 (process-internal gates).** Fold "three refusals in a row stop a session, which is replaced" into the existing
  clean-re-attempt-and-escalate-to-owner path (design part 6, section 4), being redundant with it. Keep the rest — the
  research-grounding, the trial-only stop reporting, settle-before-build, and the 6f set (the lane double-live refusal,
  wake-cleanup-on-archive, ROOT fetch-or-stop, the locked state issue). (Subject "A refused act, an act that cannot be done,
  and naming a role to message it", `design-decisions.md`.)

A change here adds no test, gate, review or stop; every item is a removal or a narrowing (design part 6, section 7). The
his-call items the research surfaced — an install and an update confirmed before a public release, and the external-walker
count — are **not** in this decision and are not cut.

Why: the design had grown over-conservative in ways that cost development velocity, most sharply the two measured civicsmith
failures (the notice to ~199 unconverted modules and the whole-module retests), which halted its conversion. The owner's
standing rule governs: "caution is a cost, paid only against a measured failure or your word." Each rule was kept only
against a concrete uncaught failure or a load-bearing requirement, never out of caution. The groups were considered together
as one set with their interactions (part 6, section 7): in Group 1 the rules kept (3, 6, 7) are the very preconditions that
make the rules narrowed (1, 2, 4) safe, and no recommendation conflicts with the capabilities still under discussion (the
administrator tool, the build-plan of purposes, a hosting store).

**The owner's words.** As put to him, with the two sub-items in brackets for his choice: "Decision: adopt the Group 1–6
recommendations as written in the rules-to-remove doc, with Group 4's internal walk [kept as-is, no added layer | the second
layer dropped] and Group 2's package/host retest [removed | kept]." — 29 November 2026. Resolving the two brackets, in his
follow-up the same day: "Refresh now; keep the internal walk as-is, package/host retest removed." — 29 November 2026. So
Group 4's internal walk is kept as it stands (no change), and Group 2's package/host version-bump auto-notify is removed.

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

### Subject: Archiving a superseded PROCESS session

**The rule as it now stands.** When a new PROCESS session starts, it archives its predecessor PROCESS session. PROCESS
sessions run in the process's own repository under one account, so this is a same-repository, same-account archive — not the
cross-repository session-lifecycle act that is refused (design part 7, section 3). The owner starts and refreshes PROCESS
(part 6, section 7), so the general rule that a session's starter archives it left no one assigned for a superseded PROCESS;
this fills that gap. The act is named in PROCESS's starting text and in design part 4, section 5. The standing approvals do
not yet name it explicitly (they name archiving PROCESS's own lanes); the act succeeded under them in this session, and
whether to add it to the approvals for certainty is the owner's call.

Why (30 November 2026): three finished PROCESS sessions (#22, #24, #25) had been left unarchived because no role was
assigned to archive a superseded PROCESS, and leaving finished sessions open risks the account's room (design part 7,
section 3; part 10, section 2, item 13). PROCESS #26 archived the three, and the owner set the standing responsibility.

**The owner's words.** 30 November 2026, PROCESS #26's session: "Decision: a new PROCESS session is responsible for
archiving its predecessor."

### Subject: The GitHub write budget: one product-wide allowance

**The rule as it now stands.** GitHub's change-rate limits are the whole account's, and only one product is in
development at a time, so the account's budget is that product's. The tool divides it into per-role shares that sum to
about 95% of each limit (design part 6 §3; `pace.mjs` `SHARES`) — not because the product's budget is cut up per session,
but because each session runs on its own machine and no client can read, in real time, how near the account is to its
content-creation cap (GitHub does not expose it), so independent machines stay under the shared cap only by each keeping to
a pre-allocated share. The budget is therefore not divided per product (one product at a time), and the per-session shares
are a coordination mechanism, not a cut to the product's budget — the product already holds the whole account cap. Turning
the fixed shares into a single live pool across a product's sessions, so a busy session may draw an idle one's share, needs
a shared, fast store for the live count (the GitHub shared-state issue is too slow and would itself spend the write budget);
it is deferred to the records store being considered in the scale work. The earlier G3b proposal — per-product write-share
config — is dropped: with one product at a time there is nothing to split.

Why (30 November 2026): asked whether to build G3b (per-product write-share config, an item of the over-conservative-rules
fold), the owner corrected the model. Reading the mechanism showed the current per-role shares already give the one product
the whole account cap, and that a true single pool needs a shared store, so the item folds into the records-store work
rather than being built now.

**The owner's words.** 30 November 2026, PROCESS #26's session: "The github usage budget shouldn't be divided per session.
The usage spans across all sessions of a product, with the understanding that only one product will be under development at
a time." and, on the recommendation to keep the per-role shares as coordination now and build the live pool on the records
store: "Item 3: as recommended".

### Subject: The administrator tool — its store and its architecture

**The rule as it now stands.** The administrator tool for Process4 (design part 6, section 5) follows the *in-between capable
design*: the read-only reports (worked out from what GitHub and the shared-state records already hold — the brief, "what did
not happen", the merge queue, sizes), plus the few failure-driven *binding* functions (the tranche charter that holds the
owner's exact words and its kind and binds the work the tool hands out to that intent; the merge queue with "Y", so a passed
job is not kept waiting by newer work; and the owed-notice ledger), plus the bookkeeping group (roles, names and generations;
session-replacement counts; walks; the round's and tranche's phase; the mechanical edit and the dropped tranche; version
moves and account switches) and the coordinator-kept dashboard the owner asked for. Its persistent, shared store is
**Cloudflare**: a Worker with one SQLite Durable Object per product for the live event log and folded views (kept lean), and
an **R2 bucket for transient, cleanable state** (events past a retention window once folded into a durable snapshot, exports,
large blobs) aged out by lifecycle rules so the store stays minimal — R2 deletes freely where GitHub does not (the owner's
direction, 30 Nov). It removes the GitHub-side limits that pressed on the fuller tool (the 64 KB comment ceiling, the silent
lost-write race, the account content-write budget) and solves the cross-repository reads the roles need. The account was
checked (30 Nov, `process/research/cloudflare-account-check-30nov.md`): it already runs many SQLite Durable Objects and nine
R2 buckets, so the feared single-DO limit does not apply; the real constraint is a shared, busy, low-cost account, in which
the admin tool is a **good citizen** (its own uniquely-named Worker, DO class and R2 bucket, minimal footprint).
**Hooks are an optional hint layer, never load-bearing**: the tool's correctness never depends on a hook — "called at defined
points" is held by text (sessions call the tool at the lifecycle points their starting texts name, as the process already
works), the authoritative facts come from what is derived from GitHub or passed in plus `reconcile`, and the "what did not
happen" report is the backstop for a missed call. A hook may be used where it helps, strictly as a hint the tool may use but
never trust (an unreliable hook degrades to the text path; a hook that fires too often is easily disabled or ignored). A
separate hooks-implications study designs each such use, benefit-with-protection, before it is committed. The binding
functions are designed *fail-safe*: where the tool cannot be sure, it does not block or redirect (as the merge-wait logic goes
three-valued and does not force on "unknown"). The two genuine gates the design carries — the tool declining work while a stop
stands (A5), and sizes measured against the limits (C3) — each cross the no-new-checks rule (design part 6, section 7); the
owner **approved both on 30 November**, so both are in the committed design. Nothing judgmental moves to the tool: where a flaw belongs,
interface decisions, a lane's design, a round's walk areas, flaw-or-observation, the plain words to the owner, and whatever a
charter leaves open stay with the AI (design part 4, section 1).

This is a decision on the store and the architecture (direction). The concrete design — exactly which functions are in and
out, the fail-safe binding design, the records-and-store schema, what a Cloudflare and process3-probes trial must prove
before it is called load-bearing, and the specific gates needing the owner's explicit word — is PROCESS's next work and is
put to the owner before anything is built (design part 6, section 7). The design and build texts are updated when that
concrete tool is built, as the process change he then approves; the admin tool is not yet operating, so the design document's
operating text is unchanged by this entry (its only present reference, the deferred live write-pool in part 6, section 3,
stays accurate — the pool is still deferred, this names only its store).

Why (30 November 2026): the live scale work is to overcome the Claude shortcomings that silently ran civicsmith's tranche t3
past Claude Code's capacity — acting from memory, intent lost across refreshes and handovers, unreadable state, not noticing
what did not happen, and judgment drift. Read-only reporting (the earlier "T1") overcomes most of these by reading and
reporting, but it can only *display* intent; only *binding* reaches the intent-loss and autopilot drift that cost t3 most.
The fuller tool (the earlier "T2") was more capable but carried real questions of functional reliability and efficiency. Two
of the owner's choices retire most of those: Cloudflare as the store removes the GitHub-side reliability and efficiency drag,
and excluding hooks removes the single biggest reliability hazard (process3 saw a Stop hook hold sessions against a stop, and
hooks vanish after a resume); the local prototype had already proved the store mechanics (idempotent append-and-fold, 200
concurrent writers with no loss, single-writer atomicity, a ~90 KB record). What remains — a binding function that is wrong
actively misdirecting, and the still-unproven real Cloudflare deploy and permission checker on the new host — is held by the
fail-safe design plus the "what did not happen" and read-from-the-system backstops, and proved by a staged trial, not
asserted. The requirements of the tool include giving an efficient and reliable supporting role to the continuous flow of
architectural and design decisions over an evolving canon of requirements (the owner, 30 November). Grounds:
`process/research/admin-tool-architecture-30nov.md`, and `admin-tool-27nov/` parts D (synthesis), L (recommendation) and M
(the full set), with the review document (artifact `RDKPVKMMCVcQ3EuUrudb3A`).

**The owner's words.** 30 November 2026, PROCESS #27's session. The store had been left open in the record (the synthesis
said "No option is chosen here"), and was put to him with the in-between capable design recommended, by two questions —
record Cloudflare as the store? and confirm the in-between capable design as the direction? He answered: "Decision: Use
Cloudflare as the admin tool store using the in-between capable design". Earlier in the same exchange, as conversation
(unmarked), he directed that "the implications and consequences of the use of hooks need to be fully considered before being
committed for use by the admin tool", and that "the requirements of the admin tool include providing an efficient and
reliable supporting role" in the continuous architectural and design decision-making of real development.

Later the same day, PROCESS #27's session, after the concrete design was written (`process/research/admin-tool-design-30nov.md`)
and the account was checked: he **approved both gates** — "Decision: A5, yes; C3, yes" — and, as conversation (unmarked),
refined the design and gave standing direction:
- On the store: "I believe that the current account is only able to have a single durable object. A challenge for using
  Cloudflare for the admin tool will be to do so within the confines of an existing low-cost account along side the other uses
  of that account." (The account check showed many DOs already run, so the single-DO limit does not hold; the good-citizen /
  minimal-footprint constraint is carried.)
- On R2: "while github's design doesn't readily lend itself to deletes, R2 does. The admin tool's use of R2 will include
  transient state that can, after a point, be cleaned out to keep the store's size fairly minimal."
- On hooks (clarifying that they are not out): "I'm not saying that hooks are out entirely… hooks have value and shortcomings.
  So the use of hooks, if there is to be any use, must be designed in to take advantage of their benefits while protecting the
  process from their shortcoming… a hook that doesn't reliably fire could be used as a hint that the tool can benefit from
  while not relying on it. And a hook that fires too often must either be easily disabled or ignored."
- On prototyping and measurement (standing direction): "all prototyping and measurements have a cost — sometimes those costs
  are very significant. Those that don't reflect real world conditions and results aren't [sic] not just a waste, they can be
  dangerous… any prototyping and measurements you engage in must be very lightweight relative to the tasks they contribute to,
  and they must be as real world as possible, or at least the differences between them and real world conditions must be
  understood and accounted for." (Now recorded as a decision and folded into the "Development velocity" subject above and
  design part 1, sections 6 and 7 — 30 November 2026, PROCESS #29's session.)

### Subject: The fold/map experiment, and what it resolved

**The rule as it now stands.** On the owner's instruction PROCESS ran a fold/map experiment: could the canon be re-expressed
as a single-home "map" of properly folded text, faithfully, and at what cost and benefit? It ran as a slice (part 2's
notice), then A1 (the decision record) and A2 (the design), map-first and records-first, touching no live canon (grounds:
`process/research/fold-experiment-30nov/`, `experiment-conclusion-30nov.md` first). What it found, and what the owner
resolved:

1. **The current design is kept as authoritative** — not replaced by a generated clone. The design is already at its *folded
   floor*: a faithful single-home fold does not shrink it (about 1–2 KB recoverable of 143 KB), so A3 (generating the whole
   mapped design for a size figure) was skipped as merely confirmatory. The recoverable redundancy and the staleness live not
   in the design but in two *restatement engines* — the decision record's "rule as it now stands" copies and the glossary's
   verbatim restatements — whose cure is single-home across artifacts, which is the records store's governing-document work.
2. **The two-product slot provision (design part 2, section 5, file `02b`) is kept as a latent capability** — no change to the
   design. The 30 November write-budget decision is "one product at a time" and dropped the per-product *write*-share; the
   per-product *slot* share stays dormant, for if two products ever run at once (still marked unproven there).
3. The stale decision-record entries the experiment found were folded current (PR 466, 30 November), the owner's exact dated
   words kept; the one intra-design duplicate (04b §3 ↔ 05c §3) was folded to a single home with a pointer.

Points 1 and 2 are "keep as-is" rulings and change nothing in the design; point 3 is the record-maintenance fold.

**The owner's words.** 30 November 2026, PROCESS #29's session, in answer to being asked whether to record the two rulings
above (together with the prototyping-and-measurement discipline, recorded under "Development velocity"): "Decision: record
all three." The two "keep as-is" resolutions trace to his 30 November direction given during the experiment.

### Subject: The records store — the governing-document writer

**The rule as it now stands.** The records store's second facet makes the process's own tool the only way to change the
governing documents — the design, the decision record, the build texts, the starting texts; configurable per repository, so a
product later names its own foundation (such as civicsmith's multilayered taxonomy). A single map (subject to its one home),
kept by the tool by raising the indexes that already exist into one authoritative map, drives every change: one tool
operation finds the subject's home, serves the AI that home and its neighbourhood, the AI folds the change in (never
appends), and the tool updates the map as a side effect, enforces the structural invariants (one home, home exists, no
structural duplication, size, cross-references resolve) and commits as a process change. The governing documents and the map
stay in GitHub (git — version control, review by diff, history, the owner's own merge of his approvals); the Cloudflare
operational store (the other facet) holds no governing document. The owner confirmed the direction 30 November 2026 ("force a
tool to be the only means by which changes can be made, and that tool will use the map to find its home so that the AI can
properly fold it rather than just append").

Its enforcement carries a gate: the tool is the only way in — the edit tools are denied on the governing-document paths, and
the required run refuses a change that leaves the map out of step, a subject with two homes, or a text over its maximum; the
residue is held by text (the tool guards mistakes, not a session bent on defeating it, design part 6, section 1). The gate
adds a refusal and so crosses the no-new-gates rule (design part 6, section 7), so it needed the owner's explicit word, as A5
and C3 did. The concrete design is `process/research/governing-documents-design-30nov.md`; it becomes build texts as the tool
is built. Stage A — the tool-kept map (`p4 doc map`, `process/governing-map.json`) and the read-only structural check
(`p4 doc check`), which flags length-header drift, an over-size text, a two-home subject and a stale map but refuses nothing
— is built, as build text 7 (`build/07-the-governing-documents.md`), 30 November 2026. Stage B — the change operation, as serve
and finalise bracketing the AI's fold: `p4 doc home` serves the subject's home and its neighbourhood, and `p4 doc update`
finalises a fold by rewriting the length headers to match and regenerating the map (so `doc check` passes), the commit carried
by the tool's ordinary `branch`/`push`/`open`/`merge` — is built, 1 December 2026. Stage C (the gate) carries the new refusal
the owner approved, in three layers; two are built, 1 December 2026, and one is deferred. Built: the required run (`tool-tests`)
runs `p4 doc check --strict` on a governing-document pull request and refuses it on any finding (layer 2, the refusal), and
PROCESS's starting text holds the rule that only the tool changes the governing documents, folding each at its home and
finalising with `doc update`, never appending (layer 3, held-by-text). Deferred: denying the edit tools (Edit, Write,
MultiEdit) on the governing paths in the environment settings (layer 1) is one of the owner's batched acts, enacted with the
operational-store deploy (the build go-ahead entry below); it waits on one open point — a session applies its fold with the
edit tools today, so a way to apply a fold without them is needed before the deny is enacted (build text 7, stage C). The gate
adds a refusal the owner approved; the design document's operating text is unchanged, as the gate alters how a change is made,
not what the process does. The failure the gate guards is measured (the decision-record drift the fold experiment found; the
bloat that pushed reading sets over the maximum).

**The owner's words.** 30 November 2026, PROCESS #29's session, on the gate: "Decision: I approve the gate you've described."
He directed the build the same day (unmarked): "Start building."

### Subject: The records store — the build go-ahead (account, trial, gate enactment, the owner's acts)

**The rule as it now stands.** The records store is built on the owner's go-ahead (30 November 2026, "Start building"), staged
and reversible. On 1 December 2026, to stop the build halting for one choice at a time, the owner asked for every still-open
element at once and settled them in one marked decision:

- **Account and cost (A1).** The operational store (the Cloudflare facet) is built and deployed on the owner's existing
  **biocloudflare@neologic.com** account as a good citizen — its own uniquely-named Worker, Durable Object and R2 bucket,
  minimal footprint, the object hibernating when idle (~$0 running cost). This is the cost sign-off design part 1, section 3
  requires; a Process4-own account is not used.
- **Trial (A2).** Before the store is load-bearing it is proven locally with workerd and then once against real Cloudflare,
  the real check trialled on **process3-probes** (the owner starts its ROOT).
- **Gate enactment (A3).** The governing-document-writer gate (already approved) is enforced by denying the edit tools
  (Edit/Write) on the governing-document paths in the environment settings — the owner's click on the harness prompt — not
  held by text alone.
- **The owner's acts (B).** The owner pre-authorized the five acts the build needs, to be surfaced as one batched,
  fully-drafted click-list when each stage is ready, so the build runs straight through: the Cloudflare deploy token (PROCESS
  gives the full permission list, once, for the tool's whole lifecycle, part 1 section 3); the one-line approvals/host change
  that lets sessions reach the Worker (PROCESS drafts it; the owner lands the CLAUDE.md change by his own click, part 6 section
  2 — no session merges it); the edit-tool deny (A3); starting process3-probes ROOT; and, later, the owner's one-liner moving
  civicsmith onto the new version to resume. The pre-authorization removes the question of whether to pursue each; the clicks
  the harness reserves to the owner still happen at his hand at the right moment.

The design document's operating text stays unchanged until each stage is built, as with the administrator-tool and
governing-document-writer entries above; this entry records the build go-ahead and the owner's acts, not a change to the
process now in force.

**The owner's words.** 30 November 2026, PROCESS #29's session (the go-ahead): "Start building." 1 December 2026, PROCESS
#30's session, settling the remaining choices: "Decision: A1, as recommended; A2, trial on process3-probes; A3, as
recommended; B, you have my approval for all 5 changes."

### Subject: The reading model — a bounded core plus reference reading (partial, delayed, avoided)

**The rule as it now stands.** The owner chose option B, with B2 (1 December 2026), built so the canon supports partial,
delayed and avoided reading. Each role reads a bounded always-read **core** — the governing-document map/index, the text it
directly follows or authors, and the pointers that say when to pull more — and reads the rest of the canon on demand, guided by
the map, in three ways: **partial** (a single home — a section the map locates — read in full), **delayed** (a whole file read
in full when a question touches it), and **avoided** (not read where a role does not need it). A session still acts only on what
it has read in full or measured (design part 5 §1): a home or a file is a coherent whole the map defines, and the
length-header/structure check guards a cut read, so reading a located home in full is map-guided reading of a whole unit. The
existing sizes gate (C3) measures the bounded core, not the whole canon, so the canon can grow in the reference set without the
core — or the handoff — growing past the maximum; this is the standing means of keeping the canon's scale in check. The change
adds no test, gate, review or stop (it removes always-read load and reuses the map and the sizes gate), so it does not cross
design part 6 §7. For PROCESS (B2), which authors and folds the whole canon, the core is the map/indexes and its starting text;
it reads a design file or home in full when it folds or a question touches it (`doc home`), so its core stays bounded as the
canon grows.

**Preparing a product's canon, guided by PROCESS.** The owner's accompanying direction (1 December 2026): a product's canon
(civicsmith's taxonomy, or another's) is prepared for this model by a **separate session with that product's repository
mounted, guided by PROCESS**, using the governing-document tool configured for that product's canon (build text 7 §2) to fold,
split and map it. PROCESS owns the preparation method; the product-repo session carries it out and reports back. The concrete
mechanism is settled under this marked word: the owner starts a write-enabled session on the product's repository with a brief
the onboarding lane writes, and PROCESS guides it by message as it folds each subject to one home, splits a text over the
maximum, lets the tool build the map, and sets the product's core and reference sets (option (i), the variant the owner
recommended-accepted and the most conservative — he starts it himself, mirroring the read-only onboarding reading). It is
written into design part 6 §8 as the write-enabled counterpart of that read-only reading, and fits the onboarding lane.

This is a decision on the reading model and the direction; the concrete design was built in reversible stages on this marked
word. **Built 1 December 2026 (PROCESS #41):** design part 5 (§1, §2, §3) now states the model — a bounded core read in full
at start and the rest of the canon read on demand (partial, delayed, avoided), map-guided, the sizes maximum measuring the
core; PROCESS reads a bounded core (the design index plus the decision/research/build indexes and its starting text) and the
design on demand (B2, its measured core from over the maximum to ~41,000 bytes); ARCH reads the coding standard, the
version-move part (06d) and the hosting table (09) on demand (B); and the admin tool is folded into the design's operating
text (part 6 §5 — the operational store, the governing-document map/writer and gate, the control panel; part 4 §4 cross-refers
the store). The other roles are under the maximum and take up the pattern on need (the velocity rule — no change without
measured need). **Built 2 December 2026 (PROCESS #42):** the product-canon-prep session mechanism is written into design part
6 §8 as option (i), owner-started (PR 537, merged on this marked B/B2 word after the owner confirmed the support was included
in his approval). Grounds: `process/research/reading-handoff-admin-tool-01dec.md`, `scale-thread-29nov.md`,
`reading-set-arch-over-01dec.md`, build text 7.

**The owner's words.** 1 December 2026, PROCESS #41's session. The direction: "What we need to support is a separate session
with the product's (civicsmith's) repo mounted that is guided by PROCESS as it makes changes to its canon to support partial,
delayed, and avoided reading." The decision: "Decision: B, with B2 - but done to be supportive of partial, delayed, and avoided
reading."

### Subject: The Worker/Durable-Object platform model — host types and the own-channel SQL test (A, B, C and D)

**The rule as it now stands.** The tool's picture of the host, and its who-is-told semantics, model the Cloudflare
Worker + Durable-Object-SQL platform a product may run on, so that a conforming conversion's use of the host's own facilities
is own-channel and clears the standard rather than being listed as outside it. Four parts, decided as one group because they
are one platform gap (design part 6 §6; the precedent is the tool-reading corrections of 26 November, pull requests
369/376/379, each taken on the owner's marked word because it changes who-is-told semantics):

- **A — a member reached by a special key is named by that key, not by a shifting number.** A host or package member reached
  through a well-known key (not a positional index that moves as a type gains members) is identified by that key, so the tool
  does not miscount it when a package adds to a host type (first seen in pdf-pixels, where a package extends the host's `URL`).
- **B — what the host declares stays the host's, whatever a package adds.** A facility the host declares remains a host
  facility (own-channel) even where a package augments the same type, so a package addition cannot turn a host member into an
  outside-standard place.
- **C — the gaps in the tool's picture of the host are filled.** The checker library gains the Worker-platform facilities its
  conversions need — among them `Request`, `Response`, `Headers`, `WebAssembly` (and `WebAssembly.Instance`), `Proxy`,
  `TransformStream`/`FixedLengthStream`, further `URL` members, `AbortSignal.timeout`, crypto `digest()`, `fs/promises`
  open/rename, `node:module` register and `console.debug` — so every Worker module's answers and requests are typed rather
  than `any`. (Before this, ~170 R1/S4 places per fuller Worker module could not be cleared by any conversion; every Worker
  module hit the same wall.)
- **D — the own-channel test recognises a module's own stored SQL rows as its own channel.** Decoding a value read back from
  the module's **own** storage is its own channel, like `@storedrows`, and is not held R2 ("decoding a value not from this
  module's own channel").

**What was built.** All four parts were built in the tool (the notice/checker subsystem, `tool/lib/notice/`; `tool/test/`),
reviewed and re-tested. A, B, C and the **node:sqlite** part of D: pull request 543 (`a9dd465`, 2 December 2026; the
implementation delegated to a subagent and reviewed before merge). The **workerd `ctx.storage.sql` own-table form** of D — a
module reading its own Durable-Object SQL tables with raw SQL and no get/list/put handle: pull request 555 (`aff9046`,
2 December 2026, by PROCESS #44; delegated to a worker, reviewed and re-tested before merge). On investigation this needed
**no new coding-standard form** (the earlier expectation recorded here): R2's "own channel" is conceptual and the tool derives
which mechanisms qualify (02c §10 and its Settings/Facilities notes), so modelling the workerd `SqlStorage` type — host-type
picture work, like C — and recognising a module's own `ctx.storage.sql` reads by the same ownership data-flow as the node:sqlite
part completed D tool-only, within the owner's existing decision, with no author-facing change and no under-telling risk
(a foreign Durable Object is reached by a Fetcher/stub via fetch/RPC, never as a `DurableObjectStorage`). Grounds:
`process/research/civicsmith-worker-tool-gaps-02dec.md`.

**The owner's words.** 2 December 2026, PROCESS #42's session, on the options above put to him (A/B/C/D, recommended as one
tool change): "Decision: A, B, C and D".

### Subject: The state service is a named bring-up step, assigned to ROOT

**The rule as it now stands.** Setting up a product's state service — the operational store (part 6 §5) the development
dashboard reads — is a named step of bringing a product up, not an afterthought left to be remembered. Its process config
names the service (`state`, build text 2d §7), and ROOT populates it from the current GitHub state with `p4 state import`
**before any role reads the store, so no session reads an empty one** (re-runnable; `p4 reconcile` where the store and GitHub
diverge). Because a running role is not refreshed for a version move, the fresh ROOT the owner starts on the new version is
the one that populates the store, as its first act before it reads the shared state. A product is brought up without the store
only where the owner explicitly chooses to skip it, recorded in his decisions, never by silent omission; without it there is
no development dashboard. Design part 6 §8 states it; ROOT's starting text names the act (rule 1, before the shared-state read).
**How much the import carries, and its times, now stand in the design too:** a product set up with its store from the start
fills it through the ordinary writing of state as work happens (its import finds little to carry); a product that ran without a
store and gains one later carries its whole past across in one import, the heavier case the import is built to stay practical
at. The store lets only a privileged key set an event's own past time; where the importing session holds it the past is carried
with its true times, and where it holds only an ordinary writing key the import lets the store time each event as it arrives —
the events are still carried in their true order, so everything folds correctly and only the record of when each past thing
happened becomes approximate, in the one view that shows that history. Which key the importing session holds is settled when the
store is set up. (The per-product store-deploy mechanics stay in research/the build text until the records-store trial proves
them end to end — option B, after the trial; rule 6.)

**Why.** civicsmith reached its development stop with no dashboard: the store had been skipped at its restart (the owner's
"skip the store import", relayed 00:29Z 2 Dec), and nothing in the design or any role's starting text made store setup a
named, assigned step, so the omission was silent and `p4 state import` — named in the tool as ROOT's act — sat in no role's
charter (ARCH #38 and ROOT #16/#17 met this as a process fault, 2 Dec). This closes the assignment/ordering gap behind it; it
adds no test, gate, review or stop — it names and assigns an act that already existed in the tool. The owner then asked (2 Dec)
whether a clean import should be a standard part of onboarding by design rather than fixed reactively: the import step was
already named, but the **import-key choice** (exact vs. approximate historical times, and whether the importing session holds
the privileged key) and the **fresh-store-vs-retrofit** distinction lived only in research — the retrofit case (civicsmith) is
where scale and historical-time accuracy bite. Folding the decision-relevant parts into part 6 §8 makes the next retrofit clean
by the design, not by rediscovery; it still adds no gate.

**The owner's words.** 2 December 2026, on his standing page, on the option "Named & assigned step (recommended)" put to him
(the choices: no change / named-&-assigned step / always required): "Decision: as recommended". Built as pull request 557; a
correctness follow-up moved the import before ROOT's shared-state read (so no role reads an empty store) after ROOT #17 and
ARCH #38 caught that pull request 557 ran it too late — merged under this same decision, as it completes the approved step
rather than changing it. On folding the import-key choice and the fresh-vs-retrofit distinction into part 6 §8 (the choices put
to him: A no change / B the fuller fold incl. the per-product deploy step, after the trial / C the decision-relevant parts now),
3 December 2026, on his standing page: "Decision: C".

### Subject: An update to the process does not change a product's development running or stopped state

**The rule as it now stands.** An update to the process a product runs on — a version move, or an edit to the owner's
approvals — does not change whether the product's development is running or stopped. The owner's stop is his alone to set and
lift; no update sets, clears or overrides it. An update refreshes the sessions and restarts any open job onto the new version
or approvals, losing no work, but resumes a job to active development only where the owner's stop does not stand; where it
stands, the jobs are brought onto the new version or approvals and stay stopped until he lifts it. Any pause an update takes
to land safely (open jobs push and stop) is the update's own operational step, not the owner's stop. Design part 6 §7 states
the invariant; part 3 §1 (the version move) and part 4 §7 (the approvals edit) carry it; ARCH's starting text (rule 6) names it.

**Why.** The design restarted a product's open jobs on every update — a version move (part 3 §1, part 6 §7: "ARCH restarts
any open job from its branch") and an approvals edit (part 4 §7) — unconditionally, so an update resumed development the owner
had halted. The owner reported halting civicsmith repeatedly, with each version update restarting it, and named the fix: "an
update to a new process4 version should not change the development running state of a product." The fix corrects the
unconditional restart to honour the owner's stop; it adds no test, gate, review or stop (rule 2) — it makes an update respect
the stop that already existed.

**The owner's words.** 2 December 2026, in PROCESS #44's session: "Decision: fix both variants of the stopped state flaw",
on the two variants PROCESS had put to him — the version move and the approvals edit, which share the restart mechanism.
Built as pull request 562.

### Subject: The verification discipline (option B) and the requirements register

**The discipline as it now stands.** Process4 applies its own rigor to itself (design part 6 §7). PROCESS keeps a requirements
register — per area, what the process must guarantee, with each requirement's verification status
(`process/requirements-register.md`, a PROCESS reference read on demand, not one of the governing documents a role follows) —
and verifies each change to Process4 against the relevant requirements on the real paths, not happy-path units, encoding a
requirement as a test wherever one is feasible so a regression is caught in CI rather than by the owner. It is rigor on how
Process4 is developed (the meta-process); it adds no test, gate, review or stop to a product's own development (rule 2). Its
four parts: the register; verify-before-done; a requirement-encoding test where feasible; and a catch-up audit of machinery
already built (`process/research/verification-discipline-02dec.md`).

**Why.** The owner reported catching gaps reactively — too many Process4 requirements (the dashboard, the store, the build plan
of purposes) were not checked as the machinery was built — which erodes the trust needed to run civicsmith, a large,
production-quality product, on Process4. He put four options to himself through PROCESS and chose B: make Process4 verify
itself. The catch-up audit (three workers, PROCESS #46) produced the register and a severity-ranked gap list. PROCESS #47
enacted the first, highest-trust fixes — R4.1 (the dashboard never shows the process working under a stop; deployed and
verified on the live store) and R6.2/R9.1 (ARCH's starting text now names and uses the orphaned build-plan and session-feed
commands, so the owner's purpose plan is settable and the store's roles and anomalies populate) — and folded the discipline and
the register here. The remaining gaps are tracked in the register, each to be corrected as its own change.

**The owner's words.** 2 December 2026, in PROCESS #47's session: "Decision: enact option B". Built as pull request 569 (the
first fixes) and this pull request (the discipline, the register and this entry).

### Subject: The round boundary and the scheduled round-stop (the owner's round-stop switch)

**The feature as it now stands.** ARCH opens each round with the tool (`round open`, build text 1b command 13), which stamps
the round's start (`since`) and number — no owner approval — so the end of a round is a boundary the tool can act on and the
dashboard scopes "this round" to (R4.4; design part 3 §2, build text 5 §2). The owner may schedule his stop for the end of a
round he names, from the control panel: the coordinator records a `stop-after-round` standing note (build text 5 §3); when that
round completes — the tool opening the next round, or, defensively, `next-job` finding the round already past it — the tool arms
the ordinary `stop` record with his words and drops the note, so the round finishes and the next round does not start, and it is
lifted like any stop (design part 4 §10). It is the owner's own stop, scheduled to a boundary, not a new gate (rule 2, with his
approval). The configure-half is built and proven (his Decision: B, 3 December): a one-click control the owner operates on his own owner-only
control panel is his own marked word — his standing rule, added to CLAUDE.md on 3 December, makes an authenticated action on his
owner-only pages a message he typed himself — delivered to the coordinator through the panel's authenticated owner→session channel
(the panel's `user`/`comments` capabilities carry his own comment; the coordinator reads it on refresh and writes the note), never
on a session's, which is never his word (part 1 §4; CLAUDE.md). The configure controls are prominent, directly-clickable one-click
tiles (his Decision: yes, 3 December): the binary controls — halt, lift, the round-stop switch, the slot number — he sets directly
this authenticated way. The purposes that aim the work are a separate **Purpose plan** card, not a per-round control (a purpose is
a phase, not a round, so the owner flagged the first "Round purpose & focus" label as confusing, 3 Dec, and #52 renamed and split
it): he adds, reorders and revises purposes; a purpose's focus and completion condition he does not hand-author — he expresses his
intent in plain words, sends it the same authenticated way, and the coordinator drafts the precise, unambiguous wording that meets
his intent and the process4 requirements (a completion condition ARCH can judge met), proposes it, and sets it only on his approval,
passing it to ARCH (design part 4 §10, part 2 §3; starting_texts/coordinator.md). The channel was proven by two rehearsals (#51): a
coordinator stand-in honoured his authenticated panel comment and refused a relayed instruction; the tiles' client behaviour is
proven by the panel browser test (R5.5, #52). Grounds: `process/research/configure-half-03dec.md`.

**Why.** The owner asked whether ARCH hand-writing the round record "shouldn't" be so, and for the ability to "click a switch
in the dashboard to stop development when it gets to the end of a specific round"; opening a round, he said, should not need his
approval. Hand-authoring left no reliable round boundary, so "this round" counts and "the end of round N" were undefined. The
fix makes the boundary a tool act (`round open`) and hangs the scheduled stop on it, reusing the existing stop machinery. The
grounds, including the three-block design and the deferral of C: `process/research/round-stop-switch-02dec.md`.

**The owner's words.** 2 December 2026, in PROCESS #48's session: "Decision: B now, then a true one-click switch as part of the
configure-half design." (Option B is the scheduled round-stop with a surface-and-type switch and the `round open` boundary; C,
the true one-click switch, is deferred to the configure-half design.)
On the configure-half's authentication (how a one-click control becomes his own authenticated marked word — Option A no change /
B authenticate by his identity on his owner-only panel / C an owner-held store key): "Decision: B, authenticate" — 3 December
2026, in PROCESS #50's session. (Option B: a control the owner operates on his own owner-only panel is his own marked word,
proven by his claude.ai identity and delivered to the coordinator through the panel's authenticated owner→session channel, which
writes the note; no new secret and no forgeable page→store write. The binary controls first.) Built and proven by two rehearsals
(#51). The CLAUDE.md clause that honours it — an authenticated action on his own owner-only Process4 pages counts as a message he
typed himself — was added on his marked word, 3 December (PR 588; his exact words are in the changes record).
On the prominent one-click tiles and the coordinator drafting the purpose text (3 December 2026, in PROCESS #51's session): he
first said, "What I'm not seeing in the page are the one-click tiles that I need to be able to click on to configure/reconfigure a
round, change the slot max, etc."; then, confirming the two levers (the scheduled round-stop and the round's purpose/focus), "Yes,
your two levers are what I'm referring to for reconfiguring a round. But proper development results require that the text in
purpose, condition, and focus to accurately reflect the intent and be unambiguous. So the coordinator should propose text for these
fields that meet the intent and requirements."; and, approving the build above, "Decision: yes". So the binary controls are direct
one-click tiles and the purpose/focus/completion go through intent → the coordinator drafts and proposes → he approves (#52).
Grounds: `configure-half-03dec.md`; options put to him on his standing page.

### Subject: The records-check gate for a suite over three minutes

**The gate as it now stands.** The process's own `tool-tests` required run re-ran every suite on a clean machine, duplicating
the run PROCESS already makes before pushing. The records-check gate was built to let the run read a result instead of
re-running a suite over three minutes, extending the product result-check model (a pull request's tests run once in the session;
the required run reads the result, build text 1 §5): `p4 self-test` runs a suite once in the session and writes a SHA-named
record comment (`<!-- process4-self-test-record -->`, build text 5 §5); `p4 self-test verdict`, on GitHub's machines, reads it
(with the read-only `pull-requests: read` scope CLAUDE.md allows a records-check gate) and passes where the record is for the
head commit and says it passed, else refuses (build text 1 §6). **It is dormant today.** The dogfood measured the notice proof —
the only candidate — at ~57 seconds, under the three-minute line; so by the owner's rule ("keep re-running suites at or under 3
minutes") every suite re-runs on the clean machine and the gate certifies nothing yet. It is kept ready, with the read scope in
place, to activate (the workflow's `RECORDS_CHECK`, and `p4 self-test`) when a suite grows past three minutes. It adds no gate —
it changes how the existing gate would certify a slow suite, on the owner's decision (rule 2); its correctness is covered by
`tool/test/selftest.test.mjs`.

**Why.** The owner asked whether the required gate must re-run tests PROCESS already ran, since for a suite over three minutes
the re-run is the slow part. The product path already reads a result rather than re-running; the process's own repository was the
exception. The comment-based record needed the `tool-tests` workflow to read a pull-request comment — a read-only scope the
standing approvals forbade — so a narrow CLAUDE.md relaxation (allowing a records-check gate to add a read-only scope, never a
write scope) was made first and the owner merged it (PR 576). Grounds: `process/research/records-check-gate-02dec.md`.

**The owner's words.** 2 December 2026, in PROCESS #48's session: "Decision: develop a records-check gate for suites over 3
minutes; keep re-running suites at or under 3 minutes"; then "Decision: the Comment-based approach"; then, authorising the build
through completion once he had merged the CLAUDE.md change, "Decision: approve the CLAUDE.md read-only-scope wording in PR 576 as
drafted, and authorize PROCESS to build, merge and bring live the comment-based records-check gate — the SHA-named self-test
record comment, the tool-tests workflow reading it (with pull-requests: read) for the notice-proof while the ≤3-minute suites
keep re-running, and the design/build-text folds, decision record and tests — proceeding through completion without further
approval once I have merged PR 576." The CLAUDE.md wording he approved, 2 December 2026: "I approve the edit" (the
read-only-scope clause of CLAUDE.md, placed unchanged in PR 576, which the owner merged). On the dogfood measurement — the notice
proof at ~57 seconds, under the three-minute threshold — PROCESS put to him that no current suite qualifies, and he chose to land
the gate as ready-but-dormant infrastructure: "Decision: A, as recommended" (2 December 2026).
