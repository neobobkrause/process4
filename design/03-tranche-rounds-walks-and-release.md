# Part 3. The tranche, rounds, walks, and release

Length: 34 lines. Last section: "3. The walks".

Part 3's other sections: 1, 4, 5, 6, 7 and 8 in `03b-`.

## 2. A round

ARCH opens each round with the tool (no owner approval), which stamps the round's start and number; the end of a round is then a boundary the tool can act on, and the owner may schedule his stop to it (part 4, section 10).

A round drains the **build plan** — the modules not `settled`, in module order (part 2, section 4) — behind the merge-frontier invariant: every module that has work gets its job (part 2), and once a module merges it and all earlier ones are frozen for the current plan. The round's jobs are done when the plan is drained. The walks are the tranche's, run once its rounds drain (section 3), not a step within each round. A flaw a walk finds becomes work for a named module in a later round, "not the next tranche" — unless the current purpose does not take on flaws, when the flaw waits for the purpose that does (part 2, section 3).

## 3. The walks

- The walks run **at the tranche**, after its rounds drain the build plan (section 2), not per round, and are **staged:** the internal walk first, then — once clean — the external walk; a flaw either finds returns to rounds (a clean internal walk again preceding the external), and only a clean external walk opens the release deployment (section 6).
- The walks are partial, scoped to the areas ARCH names from the modules changed and notices since the last clean walk; without flaws when they list none there. An area is a screen or screen-group (internal walk) or a journey (external walk).
- **A flaw is one of three things:** the workflow as built does not match the Screens document; a journey cannot be completed; a journey completes with a wrong result. Anything else a walker notes goes to ARCH as an observation and does not hold the tranche.
- Where ARCH judges the document wrong and the product right, the UX lane corrects the document.
- Where it is in doubt how a change affects the product and the code cannot settle it, the walks exercise the workflow; if it behaves as expected, no problem. No test added; part of what ARCH names for the walks.
- **A full external walk is opt-in**, not made by default. If the owner asks the coordinator for one before the tranche's partial walks come clean, it is made, and the tranche ends only if it is clean. A full walk is without flaws when it lists none and omits no step the walk before it made.
- A journey that uses AI is walked only once the owner has connected an AI account to the development deployment (part 1, section 3). Until then it is recorded not walked, and a tranche may end with such journeys recorded not walked. For each such journey the UX lane sets the words for what must be present in any proper result.
- There is no walk outside a tranche. The only walk made on the owner's word is the opt-in full external walk. There are no triage lanes.

**The walks' documents.**

- The Screens document and the journeys are pages kept in the product repository's folder named in the process config. The UX lane owns them and maintains the journey list, which is the list to use; the owner does not approve that list per tranche (part 4, section 3).
- During a tranche they change only to correct an error a walk has shown, and each such change is named in the account after the round.

**Who makes a walk.**

- Walking sessions make both walks, on whatever product is being developed; ARCH starts them and its session makes the development deployment.
- A walk is shared among walking sessions by area, with at most as many walking sessions as there are slots. Each walking session's single run, and each step of a deployment, is kept within the time a session can run one thing.
- How a walk is made (its steps, its record, a flaw's form, and how ARCH turns a flaw into work) is in the build text `03-the-walks.md`.
- **Unproven:** that a session's browser can reach the development site; that a walk shared among sessions works; that a deployment can be made from a session in steps that fit; how many external walkers the hosting account can bear. No walk of either kind has ever been made by a session.
