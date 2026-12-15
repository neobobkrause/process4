# Finishing a process change: the audit that fixes, one dialog, no hand-work (15 Dec 2026)

PROCESS #96's record, before the change is built (its rule 3). The sequence of design part 6, section 9: PROCESS described
it; he agreed informally; the weight he said: "Yes, no full path, no audit".

## What happened

- The store and notice build (pull request 880) went through seven audit rounds in one day: auditors that only listed,
  separate fixers, a fresh full re-read after each, about 25 workers and 28 questions to him.
- At its end PROCESS #96 committed his line to the build's own branch: `p4 branch` made the line's branch on GitHub and
  left the checkout where it was. Undoing and redoing the line showed him three dialogs for one change.

## His words (typed in PROCESS #96's session, 15 December 2026, unmarked, exactly)

On the rounds: "Why are you running audit after audit round instead of just finding issues, finding their solution, and
fixing them all in the same round? There's absolutely no reason I can see why multiple rounds are necessary."

On who fixes: "I'm certain that having the same session both identify and fix issues improves the opportunity for the fix
to not introduce additional issues because it understands so much more than a session focused solely on fixing that
single issue. You say that a new commit needs a new audit. If the finding and fixing are happening in the same session,
then fixes can be made without committing." And: "Many of these "technical findings" are best answered by you during the
audit/fixing process."

On its permanence: "This is a change to the process that can't be lost across refreshes. The plan must show how the
change will become a permanent element of the process. But it most be properly updated. Fold, don't just append."

Correcting PROCESS's description: "the audit session is the one that has sufficient context to identify, study, and fix
issues. The audit session can pass the technical finding to PROCESS, and even to me - WHEN APPROPRIATE. But every effort
must be made to properly delegate. If the audit sees the fix, then it should fix it. If PROCESS needs to get involved and
it sees the solution, then don't get me involved. The set of changes must conform to the rules (no unnecessary tests,
needless measurements, store record lifecycles, etc.)." And: "an audit is an audit, even if that includes fixes. A change
it makes mustn't change something that loses work, tell the wrong modules, let untested code merge, or weaken a control
of yours, or any other flaw the audit is tasked with, well, auditing."

On the dialog: "The UX of the approval process for process changes must be a single approvals dialog that the oner is
presented with at the time that the decision is made whether to change the process - not a day later when some other
merge happens. The UX must also NOT include any additional approval dialog hours (days?) later for a process change that
it already approved."

The sequence, in his words:

> "* the weight choices are made without a separate approval because they are a decision about how much assistance I need
> in developing the process change and confirming that it abides by the process change rules.
> * even if I say no to both the full path and the audit, I could during the brainstorming process ask that an audit be
> done on the current proposed change. That's my choice.
> * when I tell you that I believe a process change is ready you will run a final audit if I choose 'audit: yes'. After
> it passes, the full, clear explanation of the change is presented to me for a final visual review. If I say yes, then
> at that point I'm presented with the only approval dialog I'll see related to that process change.
> * if I allow in that dialog, then the change is made to the process without any further audit."

On the gate: "the gate is the only path to a process change, and this process gives me the flexibility during the change
development process, the option to audit the change, and a gate to ensure that the change doesn't damage the process as
it has been in the past." On the mistakes: "What needs to be fixed so that you don't make mistakes again?" PROCESS
answered with the three tool changes below; he: "Yes, that's the fix, and it joins that change".

On the model: "Everything should be running under Fable 5.2 medium" and "Cut the crap! Which model to use is not a change
of the process. You'd need a formal decision. Just do it!" On auditing part 2 (the tool and workflow part of this change):
"Part 2 ended up being slightly more involved than initially expected. You should audit part 2".

## The change (PROCESS's description, as he corrected it)

1. An audit of a process change is one pass by a session that has not built it. It finds, studies and fixes: where it
   sees the fix it makes it and tests it on the real path; where it does not, it passes the finding to PROCESS, which
   settles it where it sees the solution; the owner hears only what is his (his controls, what sessions may do, cost at
   real size, a change to what he decided). Every fix obeys the rules of a process change, and the audit holds its own
   fixes to everything it audits for. Nothing is committed until the pass is finished: one commit, one audit record.
2. The weight is informal; he may ask for an audit of the proposal at any time; the final audit runs once, when he says
   the change is ready and where he chose it; then the full explanation; on his yes, the one dialog; on his allow, the
   change is made with no further audit and no further dialog.
3. The hand-work around the dialog is the tool's: `approve <pr>` checks the change is ready, puts the checkout on a clean
   branch for the line and prints the line; `approve <pr> --land` commits the line he allowed, merges it and merges the
   change; `branch` leaves the checkout on the branch it made.

## Against the rules of a process change

(1) Each element is needed by his words above and used by PROCESS at every change. (2) Nothing is stored. (3) No test,
gate, review or stop is added, to a product or to Process4: the two commands check what the gate already checks, before
the dialog instead of after it. (4), (5) Nothing is measured; no failure is handled that did not happen (the wrong-branch
commit happened today). (6) Not a matter of size. (7) It adds two commands: put to him and agreed. (8) The earlier
problem it must not bring back: a line before his choice (`process/decisions/process-gate.md`); `approve` runs only after
his yes to the explanation.

## Homes

Design part 6, section 9; `process/audit-brief.md`; PROCESS's starting text (rule 3; the acts); build text 1b (the
commands); `process/decisions/process-gate.md`; `process/README.md` (workers run on Fable 5.2 at medium effort: his words,
"Everything should be running under Fable 5.2 medium", and that the model is no process change).
