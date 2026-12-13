### Subject: The build-plan management redesign — the per-module build state, the three loops, the Done/`settled` definition, the store as the one source of truth, and the build-management design (9 Dec)

**The rule as it now stands.** The management of a product's build is one system over **one persistent truth: each module's
build state.** The build plan, the rounds, the tranche and the walks are all derived from, or drive, that one truth, so the
accounting cannot drift (it replaces two parallel derivations of "each module's build state" — the store fold and the GitHub
recompute — that nothing reconciled). It corrects broken state handling; it adds no test, gate, review or stop (rule 2).
Design part 2 §3–§4 (the job's life, the build state and `settled`), part 3 §1–§3, §5 (the three loops and the staged walks),
part 4 §4 (the store as the one source of truth), and part 0 §6 (the words).

1. **Terminology.** Three words are redefined and split apart:
   - **Build plan:** the per-round **derived work-set** — the modules **not `settled`**, filtered by the current round's
     purpose and focus. It is derived fresh at each round's open from each module's current build state, never a stored list.
     (It no longer means "an ordered list of purposes"; that ordered sequence of purposes is kept — the owner states it and
     the tool advances it — and is now named just "the purposes".)
   - **Purpose:** a round's **aim and its end condition** (judged met at the round's end). The owner may give the product an
     ordered sequence of purposes (convert every module; refactor; then the default — unmet requirements, flaws and notices);
     the tool holds the sequence and advances it when ARCH judges a purpose's condition met, and to the default when none
     remains. Split apart from focus.
   - **Focus:** the **per-job work** a round's jobs take on. Split apart from purpose.
   - **The walks** move **up from the round to the tranche** (staged and gated; part 3 §3).

2. **The Done / `settled` definition (the owner delegated it to PROCESS and marked the exhaustive answer).** A module is
   `settled` — **out of the plan** — exactly when ALL hold, at the tranche branch's newest commit: (1) converted under the
   coding standard, still converted after any drop; (2) every in-scope requirement met; (3) its own module tests pass — a
   recorded standing pass at the current tip; (4) no unanswered notice; (5) no open flaw (walk or job-reported); (6) no open
   job, and not `reentry_pending`. A module leaves `settled` exactly when one of clauses (2)–(5) becomes false through a
   change-signal. The **exhaustive** reasons a module needs updating (so none is forgotten):
   - **A — own work incomplete:** not converted (conversion in scope); an unmet in-scope requirement; own tests not passing;
     an open job in flight.
   - **B — a provider it depends on changed:** a provider changed the stated types or bounds of an item it uses (an
     unanswered notice); its own item changes *with* a provider's (a value computed from the changed item, or a bound handed
     back — the "told" case); a provider reference or a module-order change altered its declared uses.
   - **C — an outside change about it:** a new or changed requirement (the development loop); an evolved or added own test;
     an open flaw (walk or job-reported); a split moved items it uses, or a test was moved into it.
   - **D — a reset:** a tranche drop reverted its conversion, so it re-converts.
   - **Deliberately NOT a re-entry reason** (the intentional boundary, from his earlier decisions): a provider change that is
     not a stated-types-or-bounds change (a new error, a side effect, a value within the type, a changed setting or argument);
     a package or host version bump; a Process4 version or facility-list change; a conversion merge (tells no module);
     comments or layout only. A provider that must change to serve a user's new need surfaces as a requirement or flaw on that
     provider (B/C), never silently — so every path in is one of A–D, with no "other" bucket.

3. **The three nested loops.** Over the one persistent truth (each module's build state):
   - **ROUND** drains the **build plan** (the derived work-set) in **module order** behind the **merge-frontier invariant**:
     once a module merges, it and every earlier module are **frozen for the current plan**; a change aimed at a frozen or
     earlier module marks it for the **next** round's plan (`reentry_pending`) and does not reopen the current one — this is
     what makes "drain in module order" terminate. At the round boundary each merged-frozen module resolves to `settled`
     (clean) or `needs-work` (if `reentry_pending`).
   - **TRANCHE** runs a sequence of rounds, then the walks: **special-purpose rounds lead** (e.g. convert, refactor; most
     tranches have none), then **default-purpose rounds** run until the next round's plan is empty, then the **walks run,
     staged and gated**. The tranche's purpose is **to deploy a properly functioning workflow.**
   - **DEVELOPMENT** is the requirements evolving release to release: ARCH, with the owner, the design lanes and the
     architectural principles, evolves requirements, which change module states and raise the conditions to open the next
     tranche.

4. **The staged, gated walks (inside the tranche, part 3 §3).** After the default-purpose rounds drain: the **internal walk**
   runs; if it changes any module state → back into rounds until the plan empties → the internal walk **re-runs**; only once
   it is **clean** does the **external walk** run on a development deployment; a change from the external walk likewise sends
   it back into rounds, after which a **clean internal walk must again precede** the external walk; only once the external
   walk is clean is the **release deployment** begun.

5. **The data boundary and the tool interface (decision 3).** One single source of truth, readily accessible by both the
   dashboard and the build mechanics; transient data does not belong in GitHub. Where a product uses the operational store:
   - **The store is the stable, authoritative single source of truth** for the derived build state, kept **in step by
     construction** — every fact that changes the build state flows into it through the tool as it happens, not
     re-derived-and-compared; a command fails if its fact is not recorded, so in a store outage work pauses rather than goes
     on unrecorded (decision 6). There is no second derivation to disagree with, so the
     drift is designed out.
   - **GitHub is the ground truth for the store's inputs** (code, tests, requirements, the module order, PR facts).
     Rebuilding the store from GitHub is **disaster recovery** (the store wiped or corrupted), not a routine reconciliation —
     and it matters because generating the uses data is gargantuan, so the normal path never pays that cost; it reads the
     store.
   - **The tool interface is the abstraction boundary, and the only writer as it is the only reader.** Roles do not read
     GitHub-versus-store directly; they ask the tool the decision questions (what runs next, what depends on what, what has
     happened, what happens next) and receive bounded, token-cheap, already-reasoned answers. Nothing mutates the build state
     out of band. This feeds the reading-model and velocity principles by shrinking what every role must read.
   - **Derived state lives in the store, generated once when a module's code merges and kept while a tool function reads it (`store-use.md`)** — the uses data included, so
     `notify`/`related` read one runtime truth. The hand-authored `copies` is given an **authored home** so the uses
     derivation stays a clean function of code. The uses data is held as a **targeted reference index**, not one block per
     module: each reference (user, provider, item, kind, place) is its own small row, looked up by provider and item and by
     user, so a read costs what changed, not the product's size; with **no per-module size limit**, since it is read a piece at
     a time (decision 4, `process/research/uses-store-targeted-06dec.md`, option C); a module's
     replaced set is retired once its newer set is complete, the rows keep their own form version so a routine refold leaves them
     (rebuilt only when their form changes, in bounded steps), and a merge sends a module's rows as a change against its
     current set (decision 5, the three corrections measured on civicsmith in the same research file).
   - **A surgical, bounded versioning window** is a first-class part of the interface: it answers exactly the change-questions
     the build process needs (why a module re-entered the plan, what moved since the last round, what a merge told whom), and
     retention is pruned to what a named interface question justifies; everything else ages out.

6. **Making it load-bearing (option B).** The store holds the eight guarantees of
   `process/research/load-bearing-07dec.md` (nothing stranded; the notice gate; each fact once; slots by his rules; his
   stop; one derivation shown and governing; rounds end as part 2 §4 says; the log of facts rebuilds from its last saved state, `store-use.md`), proven first: a simulator in
   the tool's own tests (no product gate), driving the real tool and reducer through generated sequences, its failures the
   work list; then the store decides on a store product (counts, not arrival times; a key names the act; `reconcile` a
   read-only check plus explicit corrections), and a read-only store-against-GitHub comparison PROCESS reads. A trimmed copy
   of civicsmith's log (job, module, charter, plan and stop facts) is kept in Process4's tests as a fixed case. His
   condition: none of it may materially slow civicsmith's development — few GitHub writes, a reducer deployed only after
   civicsmith's log refolds to the same state, and civicsmith moved to a new version only on his approval.

7. **The build-management design (9 December).** The owner's reference Doc "Process4 build management: design against
   requirements" states build management's requirements and the design that meets them; its table of where each fact lives
   (store or GitHub, one home each) is accepted. Within it:
   - **Interface records are kept and compared at a push** (preflight), so a job learns before it is ready whom its change
     would tell; a record is kept until no comparison needs it. Two conditions keep a stored side from going stale: a stored
     record is compared only where the same tool-and-reader version made both sides, else both are worked out afresh from
     the code; and a record holds only its own module's facts, naming a provider's kinds and errors by reference (design
     part 2 §10, rule 6).
   - **The uses data moves wholly into the store** by the safe migration (stop; every session onto the new version; every
     copies file written; each uses file copied into records, every set whole, at the tranche tip and main; a two-way check
     before anything is deleted; a write-back way back). The copy step and the check can each run on chosen modules, to work
     on a failure; only a check of every module allows the deletion (PROCESS's guard). It starts when he lifts the build gate. A version that holds the
     move refuses to run on a product not yet migrated.
   - **No routine store-against-GitHub check at a round's boundary.** The read-only comparison PROCESS runs on demand (6)
     stays.
   - **A module blocked twice by one provider becomes a design question for ARCH** — PROCESS's ruling on the question he
     handed it, following the anti-loop intent of a flaw handed back twice; not his word.

Why: the owner's directive (PROCESS #63) was to review the build-plan management as one system and make the accounting
load-bearing, not to patch readouts and counters one at a time. The AS-IS reducer was an event-folding field-bag, not a
transition table: terminal states were not absorbing, out-of-order facts were silently discarded, and the derived accounting
was neither halt-aware nor staleness-aware (six findings, `build-plan-state-machine-05dec.md`). The one-system answer is one
authoritative build state with a total transition function, the plan derived from it, and the store as the one runtime source
read through the tool. The migration of the ~65 already-converted modules' uses data into the store is a bulk mechanical move
done by workers, not one Process4 job per module (the owner's 6 Dec directive; carried in the implementation, not a gate).
Grounds: `process/research/build-plan-state-machine-05dec.md` (the agreed model, the full state×event transition table, the
AS-IS maps and findings, the data-boundary analysis), superseding the held accounting patches of
`build-plan-accounting-review-04dec.md`; for 7, `build-design-decisions-09dec.md`.

**The owner's words.** 6 December 2026, in PROCESS #65's session.
On delegating the Done definition to PROCESS: "I'd throw that question back at you — so that there's no chance that I'm
forgetting to mention some other reason that a module may need to be updated".
On the Done definition (1): "Decision (1) agreed on your definition".
On the terminology (2): "Decision: (2) I agree with the terminology you're using."
On the data boundary / tool interface / versioning window (3): "(3) agreed".
On how the uses data is held in the store (4), 6 December 2026, in PROCESS #67's session: "Decision: C, without limits on
per-module of space (not needed because it's read a piece at a time)".
On the three corrections after civicsmith's re-run was measured (5), 6 December 2026, in PROCESS #67's session: "Decision:
The fix I'd make (three corrections, no new gates or stops): approved".
On making build management load-bearing (6), 7 December 2026, in PROCESS #70's session: "Decision: B; pause in an outage;
keep the trimmed copy All of this, but only if this won't materially slow down civicsmith development going on at the same
time."

On the build-management design (7), 9 December 2026, in PROCESS #77's session: "1. Decided: the where everything goes table
looks correct" (on the Doc's table of where each fact lives). Then, answering #77's four points:
"1. The design says that the system should kep all records until they're no longer needed. So, Decided: A
2. Decided: A
3. Decided, as recommended
4. That is a technical question I'm not suited to answer


Yes, the system should not run on an un-migrated system.

With these answers, integrate the answers and assess whether what we have is load-bearing"

On building the rest of the design (items 4, 5, 6, 7 and 9 of PROCESS #78's list of what is unmet: 4 interface records kept
and compared at a push; 5 requirement changes and walk flaws reaching the store as they happen; 6 the 9 Dec review's X1, X2,
X3, X5 and X6; 7 a converted module with no work settling on a recorded pass; 9 the canon fold of the uses data in the store),
9 December 2026, in PROCESS #78's session: "Decision: do 4, 5, 6, 7, 9,"

On running the migration's copy step and check on chosen modules (7), 9 December 2026, in PROCESS #80's session, after
PROCESS asked once whether to record his unmarked words as a decision and he first typed "Decision: v": "Decision: The
migration tool and check process need to be flexible enough that they can run on specific modules rather than all modules
every time the tools are run. This will allow the work to identify the cause of the 5 modules failing migration to be
focused on so that they can be fixed."
