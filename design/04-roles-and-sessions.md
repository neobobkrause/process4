# Part 4. Roles and sessions

Length: 65 lines. Last section: "11. Smaller rules a session needs".

Part 4's other sections: 1, 2, 3, 5, 7 and 9 in `04b-`; 6 in `04c-`.

## 4. The shared state

- What belongs to one job stays with that job, on its pull request and its row in the store, and what every role needs is in the shared state.
- What sessions say to each other, and the process's running records, never build up as files or commits in a repository.
- Every kind of standing note in the shared state says what ends it, and the coordinator's session removes the note, by the tool, when that comes true, save the one the store's merge step ends (the table below).

- The shared state is a small fixed set of records, each rewritten in place. Each record has one writer. It is read and written only through the tool, and writing it needs no merge.

| Record | Holds | Writer |
|---|---|---|
| Roles | Which session holds ROOT, the watcher, ARCH, the coordinator and PROCESS | The holder of ROOT; at a succession, the new ROOT (section 6) |
| Lanes | Which session holds each of the product's lanes | ARCH. PROCESS keeps a like record of its own lanes in the process's repository |
| Wakes | The time ROOT last woke | ROOT |
| Stop | A stop on the owner's word, naming the account | The coordinator |
| Standing notes | The owner's instructions now in force for running work: a held merge, a module put first, the slot number, a full external walk asked for, the purposes | The coordinator; the store's step that records a module's job's merge takes out the note putting it first |
| Round | The tranche, its scope where one is recorded, the round's number, the areas named, the walks open and whether each is without flaws | ARCH's session, by the tool |
| Flaws | Walk flaws and flaws reported by jobs, placed against modules: open, fixed by a merge, or set aside by ARCH | ARCH's session, by the tool |
| Handover, one for each long-lived role | What that role's successor needs to carry on | The holder of the role |

- Sessions name roles, not session addresses, so that a replaced role can be obeyed.
- The owner's decisions are not kept here. They are in the record of decisions (part 5).
- What carries the records: the product's store (part 6, section 5), with the jobs, notices and merges and the uses and interface records. It is the one source of truth for the build state, read and written only by the tool; a command whose fact it does not record fails, so work pauses while it cannot be reached. A module's state is calculated from the rows when read, never stored. A job writes its own facts (blocked, going on, nothing to change, a run) on its own row, by the tool. A message received twice is known by the row it would change and applied once. Process4's own repository has no store: its records are comments on one GitHub issue, rewritten in place, each with exactly one writing session, since GitHub silently loses one of two writes to one comment at the same moment.
- On a failed write the tool waits as long as GitHub's rate-limit answer says, or longer at each try, and tries again up to four times. If the write still fails, that is a process fault. It keeps no list of writes to make later.
- Each record is kept under the single-text maximum, as a rule.
- **Unproven:** all of it. The tool builds the shared state and passes its own tests; it has not run in a round. Not verified from GitHub's own pages: the size a comment can hold, that rewriting a comment notifies no one, and any limit on how often one comment can be rewritten.

## 8. Messages

- A message wakes its receiver at once.
- Whatever the receiver needs is saved before the message is sent. It is saved in the sender's pull request, in the repository, in a record of the shared state, or for a walk in that walk's own issue; the message itself is not stored.
- Where a harness has not been shown to wake a session at once, that is noted as a shortcoming (part 8).

## 10. When something goes wrong

- **A job fails its tests.** The job fixes its module and runs the tests again. The tool counts the module's failed runs in the store until its job merges or ARCH settles the design question, except a run the job traces to a provider's change: a legitimate failure, recorded as the provider's and taken off the count; where the module was not told, ARCH sends the uses gap to PROCESS. At the module's third failed run the module is recorded as blocked with the reason, its slot is freed, and the matter goes to ARCH as a design question. There is no replace-and-retry step; a session that compacts or dies is found by refresh and ROOT's wake (sections 5, 11).
- **A loop that would not end.** A flaw handed back twice is decided by ARCH as a design question (part 2, section 4). A job blocked twice by the same other module is the same: the boundary between the two is an architecture bug (part 2, section 8). A design that ARCH has sent back to a lane twice comes to the owner as a question, with both views. A chain of notices ends of itself, because a module is used only by modules after it. A tranche's rounds end on the owner's word (part 3, section 5), and planned successions at the limit on depth (section 6). In each case other work goes on.
- **A session dies or stops.** ROOT's hourly wake finds it, and it is woken or replaced as section 5 says.
- **A stop nothing called for** is a process fault. Some need no change to Process4, for example a stop caused by a compaction; then the stopped session is woken or replaced. Each such case may be studied and reported to PROCESS. While Process4 is on trial every such stop is reported to PROCESS; the simpler handling applies once it is beyond trial.
- **The process itself has a fault:** part 6, section 6.
- **A stop on the owner's word.** He tells the coordinator, which writes the stop record and tells ARCH, which interrupts each job; lifted, the coordinator clears it and ARCH wakes or replaces each job from its pull request. It takes effect in the turn a session receives it; ROOT reads it at every wake, so the hourly wake does not undo it. It holds everything of the build: handing out, opening a job, a check session, every job's merge, a tranche's opening, its end and a drop; a pull request outside the build still lands (a version move, a record of his words).
- **A stop scheduled to a boundary.** The owner may schedule his stop for the end of the current round or the end of the current purpose, from the control panel. The coordinator records it as a standing note; the tool arms the ordinary stop with his words at that boundary — a round's end when the tool opens the next round (part 3, section 2), a purpose's end when ARCH advances the plan past it (part 2, section 3) — so that round or purpose finishes and the next does not start; it is lifted like any stop. A prominent one-click control he operates on his own owner-only control panel is his own marked word, by his standing rule, delivered to the coordinator through the panel's authenticated owner→session channel as a message that wakes it at once (section 8), even while development is stopped; the coordinator keeps the panel watched, reads its comments and writes the note on one he himself authored, never on a session's, which is never his word (section 4; part 1, section 4). The binary controls — halt, lift, the scheduled stop (at a round's or the current purpose's end) and the slot number — he sets directly this way. The purposes he keeps apart from the per-round stop (a purpose is a phase, not a round; part 2, section 3): he adds, reorders and revises them, and a purpose's focus and completion condition he does not set by hand — he expresses his intent in plain words and sends it the same authenticated way, and the coordinator drafts the precise, unambiguous wording that meets his intent and the process4 requirements — a completion condition ARCH can judge met — proposes it to him, and sets it only on his approval (part 2, section 3; part 5, section 2), so the text that aims the work accurately reflects his intent and is unambiguous.

## 11. Smaller rules a session needs

- **Starting texts** are kept in the process's repository beside the tool, one for each role, at the product's fixed version. PROCESS writes and changes them, as a process change. The tool fills in a job's and a walking session's. This design is kept there too, in a folder of its own beside the build texts, and a session reads it from its copy of the process.
- **Who directs whom.** The session that started a session directs it. The owner directs every session he speaks to. The coordinator's message carrying the owner's marked words is an instruction to ARCH.
- **Naming a role to message it.** A session resolves a role to its current session address from the roles record, and a lane from the lanes record, and messages that address, never one it remembered (section 4). The live PROCESS is found as section 5 says; PROCESS finds each product's ROOT in its products registry (build text 5, section 4). A role whose session the record does not yet name cannot be messaged until it is recorded.
- **Naming a session.** Every session carries a standard name, so the owner can see each one and its lineage. A session that holds a role is named `<product> <role> #<generation>`; PROCESS, which serves no one product, `PROCESS #<generation>`. The generation counts that role's sessions on that product — one for the first, one more at each refresh or replacement — and for a long-lived role it is kept in that role's handover record, so it continues across a full stop and never resets. A job, which holds no role, is named `<product> <module> #<n>`, `<n>` its job number (part 2, section 3); a walking session `<product> walk #<number>`, its walking-session number (part 3, section 3). A session that keeps a handover record names itself on start, from the generation there; ARCH names a job and a walking session when it starts them. How a name is set is in the harness part.
- **ROOT's start.** The owner's plain prompt tells ROOT to fetch the process's copy and read ROOT's starting text. ROOT then reads the roles record. If it names sessions, this is a restart, and ROOT archives them first (section 7), save at a succession the watcher started (section 6). ROOT makes its own scheduled wake; the watcher makes its own.
- **A stopped session** is first woken by a message from ROOT. If it has not answered by ROOT's next wake, ROOT replaces it, or asks ARCH to where it started it.
- **Pull requests that are not a job's.** The role that writes one opens it and merges it by the tool: a lane for its own folder; ARCH for requirement text, the module list and its decision record; the coordinator for the owner's decision record; PROCESS in the process's repository, on the owner's word. Each recorded decision is one pull request.
- **For a job,** ARCH's session makes the branch and opens the pull request before it starts the job's session, and the tool writes on the job's row in the store its kind and the work handed out: its requirements by number, flaws and notices; the job reads a requirement's words in its own checkout.
- **A check session** (part 2, section 7) has one short starting text. ARCH starts one at a hand-out where a module whose only work is notices waits and a slot is free. It asks the tool for such a module, frozen or not, checks it, asks again, and ends when the tool gives none.
- **A job that reaches the fill level** pushes, tells ARCH in one message, and stops. ARCH replaces it from the same branch. A walking session that reaches it writes its last lines in the walk's issue, tells ARCH, and stops; ARCH gives the areas not yet walked to a fresh session. A walking session starts no workers.
- **A natural pause** is a moment between two pieces of work, with nothing half done and everything saved.
- **What ARCH learns from the coordinator** (a held or approved merge, a module put first, a new slot number, a request for a full external walk) comes by the standing notes, which the tool reads before every merge, and a message.
- **The one message when the process is completely blocked** is sent by the coordinator, or by ROOT where the coordinator is what has stopped.
- **The tool:** only PROCESS changes it, as a process change merged on the owner's word (part 6, section 7). The owner merges none of its pull requests.
- **"At most ten rules"** counts the numbered rule lines of a starting text, the lines that say what the session never does among them. A line may hold closely related rules. A starting text must name every act its session may take. The size limit applies to the role's instructions as filled in for a session, with the one mechanical fetch line (the clone command the session runs once and never rereads) left out of the count. What is filled in is names and addresses only. A list (the work handed out, a walk's areas) stays in the store.
