### Subject: The administrator tool — its store and its architecture

**The rule as it now stands.** The administrator tool for Process4 (design part 6, section 5) follows the *in-between capable
design*: the read-only reports (worked out from what GitHub and the shared-state records already hold — the brief, "what did
not happen", the merge queue, sizes), plus the few failure-driven *binding* functions (the tranche charter that holds the
owner's exact words and its kind and binds the work the tool hands out to that intent; the merge queue with "Y", so a passed
job is not kept waiting by newer work; and the owed-notice ledger), plus the bookkeeping group (roles, names and generations;
session-replacement counts; walks; the round's and tranche's phase; the mechanical edit and the dropped tranche; version
moves and account switches) and the coordinator-kept dashboard the owner asked for. Its persistent, shared store is
**Cloudflare**: a Worker with one SQLite Durable Object per product used as a database, its tables the record (`store-use.md`, 13 Dec), and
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
