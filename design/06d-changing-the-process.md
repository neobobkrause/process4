# Part 6 (continued): how the process is changed

Length: 36 lines. Last section: "9. The sequence of a process change".

Part 6's other sections: 1, 3, 4 and 6 in `06-`; 2 in `06b-`; 5 in `06c-`; 8 in `06e-`.

## 7. How the process is changed

The owner's words, in full:

"Lets be clear about how the process is changed (and how it's not changed). Process changes only happen in a separate process lane call PROCESS that I interact with. Though process changes are often technical and detailed, the PROCESS session will explain the nature of the problem and suggestion options for fixing it for me to explore and ultimately choose. Because updates require my involvement and I might be away from my computer for extended periods, there could end up being more than one change being proposed in the PROCESS session at a time. When that happens, the set of changes are considered together as a group that could potentially have interactions and implications between. The process after a proposed change is made must continue to meet the process4 requirements (or the requirements changed with my explicit approval). The transition from the process a product is being built using to the updated process will be done only with my prior approval, with PROCESS proposing the best and least disruptive means of making the update."

What follows from them:

- **The rules of a process change.** PROCESS reads them in full before considering one; a design put to him meets each and says so rule by rule (what needs and uses each element, what deletes each thing stored, why each test or measurement is allowed), or says plainly which it cannot and what was tried. (1) Everything is justified: each element names the design sentence that needs it and the code that uses it. (2) Nothing is stored without an end, or twice: what is stored names what deletes it and goes once nothing refers to it; no logs, histories or backups, nothing kept against losing the store. (3) No extra tests or stops: a module's tests run once and nothing beyond that; no gate, review or stop is added to a product's development. (4) No useless measurements: nothing is measured unless someone can act on the result. (5) No handling of an unmeasured failure unless the owner says so. (6) Real size: every choice is weighed at the product's real size. (7) Fixes come to the owner: a fix that adds something is put to him in plain words, never on a session's say; he chooses whether it takes the full path and is audited. (8) No old problem returns: each round of a design or build is checked against earlier rounds' problems.
- "No change" is always among the options, and a change to how a product is developed may only correct or remove what is broken. His written instructions: "caution is a cost, paid only against a measured failure or your word", and "the default answer to a finding with nothing measured behind it is no change".
- His decision on a process change is his line in `process/approved-changes.md`, there only by the edit he approves in Claude Code's dialog. It comes last, in the sequence of section 9. The required run refuses the change unless main's file holds his line approving the head and, where it calls for the audit, a record for the head with no open departure.
- **The verification discipline:** PROCESS keeps a requirements register (`process/requirements-register.md`) and verifies each change against relevant requirements on the real paths, not happy-path units, encoding a requirement as a test wherever feasible so a regression is caught in CI, not by the owner.
- No session building a product may change the process, add a test, check, gate or review to it, or adopt a changed process on its own (**unproven:** nothing physical stops it). ARCH moves a product to a changed process only on the owner's prior approval, by the means PROCESS proposes: his one instruction, in the coordinator's session, to move it to the latest or a named version, with no commit id. The coordinator records his words and tells ARCH; ARCH resolves the latest (`latest-version`), sets the product's process config to it by a pull request it merges; it replaces shims that differ from the product's by a second pull request, merged after the first (part 2, section 9). The sessions refresh onto it as part 3, section 1 says, losing no work: ROOT fetches the new copy and refreshes ARCH and the coordinator, keeping the watcher; ARCH restarts each open job from its branch. The coordinator tells the owner in one line when every session is on it.
- A version move or an edit of his approvals (part 4, section 7) never sets, clears or overrides his stop (his alone to set and lift: part 4, section 10): it moves sessions and open jobs over, but **resumes a job only where his stop does not stand**. A pause to land an update is its own step, not his stop.
- The owner starts and refreshes PROCESS, one session at a time, which works with him in the process's repository, keeps its folder there and records its research before it proposes; its change to a governing text must pass the discipline gate (part 6, section 5). The coordinator talks to it and surfaces its start or refresh on his page.
- The coordinator finds PROCESS by the `process` field of the product's roles record (part 4, section 5): it messages a running one, asking for no second; where it is empty or its session does not answer, it surfaces starting PROCESS on the owner's standing page. **Unproven** with two products.

## 9. The sequence of a process change

- A possible change begins as an informal conversation between the owner and PROCESS that helps him understand it. He may be wrong that it is needed. Nothing said there is a decision, and the change can be dropped. How heavy to make it is something he also says informally; it needs no "Decision:" mark.
- Once a change is worth pursuing, it follows this sequence:
  1. PROCESS clearly describes the change as it understands it at that point. That is how the process starts.
  2. He agrees informally to the description, or corrects it.
  3. He says the weight: the full path (a design shown to him before it is built), an audit, both or neither. Nothing of the change is built or audited before he has agreed and said it. Until his approvals name this sequence, a change to the design, the build texts or the starting texts also needs his marked word before those files are touched.
  4. The work runs through what he chose, in as many rounds as needed. PROCESS shows him each round's result, until he likes what has passed.
  5. PROCESS clearly describes the final plan once more.
  6. When he agrees, PROCESS adds the proposed line to `process/approved-changes.md`, and Claude Code's dialog shows that edit to him.
  7. If he allows it, the gate judges that final change and PROCESS merges it.
- The one decision is his line; everything before it is conversation in PROCESS's session, with no entry on his standing page. The line names the exact final commit, so nothing can change after it without a new line.
- A departure the audit finds is closed only by removing it from the change. Where it is something he wants, the description is corrected, and it is then no departure.
