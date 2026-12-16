# Part 6 (continued): how the process is changed

Length: 0 lines. Last section: "7. How the process is changed".

Part 6's other sections: 1, 3, 4 and 6 in `06-`; 2 in `06b-`; 5, 9, 10 in `06c-`; 8 in `06e-`.

## 7. How the process is changed

The owner's words, in full:

"Lets be clear about how the process is changed (and how it's not changed). Process changes only happen in a separate process lane call PROCESS that I interact with. Though process changes are often technical and detailed, the PROCESS session will explain the nature of the problem and suggestion options for fixing it for me to explore and ultimately choose. Because updates require my involvement and I might be away from my computer for extended periods, there could end up being more than one change being proposed in the PROCESS session at a time. When that happens, the set of changes are considered together as a group that could potentially have interactions and implications between. The process after a proposed change is made must continue to meet the process4 requirements (or the requirements changed with my explicit approval). The transition from the process a product is being built using to the updated process will be done only with my prior approval, with PROCESS proposing the best and least disruptive means of making the update."

What follows from them:

- No session building a product may change the process, add a test, check, gate or review to it, or adopt a changed process on its own (**unproven:** nothing physical stops it). ARCH moves a product to a changed process only on the owner's prior approval, by the means PROCESS proposes: his one instruction, in the coordinator's session, to move it to the latest or a named version, with no commit id. The coordinator records his words and tells ARCH; ARCH resolves the latest (`latest-version`), sets the product's process config to it by a pull request it merges; it replaces shims that differ from the product's by a second pull request, merged after the first (part 2 §9). The sessions refresh onto it as part 3 §1 says, losing no work: ROOT fetches the new copy and refreshes ARCH and the coordinator, keeping the watcher; ARCH restarts each open job from its branch. The coordinator tells the owner in one line when every session is on it.
- A version move or an edit of his approvals (part 4 §7) never sets, clears or overrides his stop (his alone to set and lift: part 4 §10): it moves sessions and open jobs over, but **resumes a job only where his stop does not stand**. A pause to land an update is its own step, not his stop, and the move's pull requests land under his stop.
- The owner starts and refreshes PROCESS, one session at a time, which works with him in the process's repository, keeps its folder there and records its research before it proposes; its change to a governing text must pass the discipline gate (part 6 §5). The coordinator talks to it and surfaces its start or refresh on his page.
- The coordinator finds PROCESS by the `process` field of the product's roles record (part 4 §5): it messages a running one, asking for no second; where it is empty or does not answer, it surfaces starting PROCESS on the owner's standing page. **Unproven** with two products.
