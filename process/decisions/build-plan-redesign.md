### Subject: The build-plan management redesign — the per-module build state, the three loops, the Done/`settled` definition, the store as the one source of truth, and the build-management design (9 Dec)

**The rule as it now stands.** The management of a product's build is one system over **one truth: each module's
build state, calculated from the store's rows when read, never stored** (the design of 14 December, section 2). The build plan, the rounds, the tranche and the walks are all derived from, or drive, that one truth, so the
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
   coding standard, still converted after any drop; (2) every in-scope requirement met; (3) its own module tests pass at its
   current code — not stored: it holds by how code can change (the design of 14 December, section 2, and his point 3); (4) no unanswered notice; (5) no open flaw (walk or job-reported); (6) no open
   job. A module leaves `settled` exactly when one of clauses (2)–(5) becomes false through a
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

3. **The three nested loops.** Over the one truth (each module's build state):
   - **ROUND** drains the **build plan** (the derived work-set) in **module order** behind the **merge-frontier invariant**:
     once a module merges, it and every earlier module are **frozen for the current plan**; a change aimed at a frozen or
     earlier module waits for the **next** round's plan and does not reopen the current one — this is
     what makes "drain in module order" terminate. 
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
   dashboard and the build mechanics; transient data does not belong in GitHub. The store holds the facts of acts and what
   the tool works out from the code, as tables in which a change replaces the row; GitHub holds the code, tests,
   requirements, the module order and the pull requests; where both hold a thing, the design's section 5 names its source of
   truth, why the copy and how it is kept consistent (the design of 14 December). A command fails if its fact is not
   recorded. The tool is the only writer and reader: roles ask it the decision questions (what runs next, what depends on
   what, what has happened) and receive bounded, already-reasoned answers. The uses data is rows, one for each use of a part
   of a provider's item, looked up by provider and item, with no per-module size limit; a merge sends a module's rows as a
   change against its current rows. No log, history or versioning window is kept (`store-use.md`).

6. **Making it load-bearing (option B).** The guarantees of `process/research/load-bearing-07dec.md` are held by the
   store's tables and its one step for each merge, and shown by the tool's and the store's tests, a whole run through the
   real commands among them. His condition stands: none of it may materially slow civicsmith's development, and civicsmith
   moves to a new version only on his approval.

7. **The build-management design (9 December).** The owner's reference Doc "Process4 build management: design against
   requirements" states build management's requirements and the design that meets them; the third iteration of the design
   (`store-notice-design.md`) builds it. Within it:
   - **Interface rows are kept and compared at a push** (preflight, a warning), so a job learns before it is ready whom its
     change would tell. At a version move that changes how the tool reads code every row is read again (`rows reread`).
   - **The uses data is wholly in the store**; a product moves to it by the fill (`state-bring-up.md`).
   - **The system does not run on a store not yet filled** (his words of 9 December, below: "the system should not run on an
     un-migrated system"). As the build carries it: until the fill has set the commit the store's rows describe, `round open`
     (both forms), `scope widen`, `state write round`, `plan set`, `plan advance`, `merge`, `rows reread`, `flaw`, `flaw
     aside`, and `test` and `ready` of a pull request that is not a job's refuse, saying the fill comes first, the round,
     scope, purposes, a merge, a flaw, a flaw set aside and a kept run refused by the store itself (`service/src/store/schema.mjs`
     filledFirst, called by `writes.mjs` and `merge.mjs`; `tool/lib/build/jobcommon.mjs` filledAt), so nothing but the fill
     sets the commit of an unfilled store; a check session's take-in fails the same way; an unfilled store
     holds no module and no job, so `next-job` names none and `open --module` and a job's `test` find none. The records
     (roles, lanes, handovers, standing notes), the stop, the scheduled stop, the slots and the sessions are read and written
     before it, a read answering empty; `fill` takes a store that holds those and no rows, a record it carries replacing the
     one of its key (its version raised) and the rest kept, sessions all kept (it carries none), a stop, a scheduled stop and
     a slot number kept, ARCH's file giving each only where none is held (requirement 26: "Only you set and lift it"), and
     refuses a second fill (build text 5 §12).
   - **No routine store-against-GitHub check.** The read-only comparison PROCESS ran on demand, which this point kept, is
     gone with what it compared (the design of 14 December, section 7); put to him on the list of stated departures, which he
     accepted on 15 December: "I accept the remaining items on the list" (`process/research/store-build-15dec.md`).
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
