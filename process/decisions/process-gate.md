### Subject: The gate for changes to Process4

**The rule as it now stands.** The gate designed in the gate lane (`process/lanes/gate/design.md`, with its plan,
`plan.md`) is to be built. Eight rules a process change must follow, at one home in the design; the owner's decision
on each process change is one line of fixed form in a file of approved changes, which reaches the file only through
Claude Code's edit dialog that he approves; the required run refuses a process change without a matching line and
holds it to the line (the version named; an audit record where the line calls for one). It is built and in force from 15 December 2026 (pull requests 869 and 870): the rules are at design part 6, section
7; the file is `process/approved-changes.md`, whose opening defines a line; a process change is a pull request that
touches the tool, the state service, the shims, a workflow, the design, the build texts or the starting texts. The
dialog was proved on the real file first (`process/research/gate-build-14dec.md`, section 4). A process
change follows the sequence of design part 6, section 9 (in force from 15 December 2026, pull request 875): it begins
as informal talk, in which he may be wrong that it is needed; PROCESS describes the change; he agrees informally or
corrects it; he says the weight informally (the full path, an audit, both or neither), and nothing is built or audited
before that, though he may ask for an audit of the proposal at any time; the work runs on a branch, as experiment with
proposed changes, until he says the change is ready; where he chose the audit, the final audit runs then, once; PROCESS
gives him the full, clear explanation; on his yes his line is added through the dialog, the only dialog he sees for that
change; where he allows it the gate judges and PROCESS merges, with no further audit or dialog. An audit is one pass by
a session that did not build the change and that fixes what it finds, committing nothing until the pass ends; what it
cannot settle goes to PROCESS, and to him only what is his; its fixes obey the eight rules and are held to all it audits
for (`process/audit-brief.md`). The hand-work around the dialog is the tool's (`approve`, `approve --land`; `branch`
leaves the checkout on a `work/` branch it made), from 15 December 2026 (`process/research/finishing-a-change-15dec.md`). The one decision is his line, which names the exact final commit
(the "note" form of pull requests 872 and 875 is no longer read). A departure the audit finds is closed only by
removing it, or, where he wants it, by correcting the description (`process/research/gate-line-last-15dec.md`).

**Why.** His words in PROCESS #91's session on 14 December: "I view this as an approval process that has been
compromised and needs to return to the gate that it was designed to be." and "real change will only persist if gates
are properly constructed and the process is designed in such a way that it forces you to go through a gate in order
to do something." The gate lane's design quotes the words that shaped it. What it holds and does not hold, and the
points the lane settled without him, were put to him on his standing page before his word.

**The owner's words.** 14 December 2026, in PROCESS #92's session: "Decision: build the gate as designed in the gate
session". On the wording of the additions to his two files (four sentences in `CLAUDE.md`, one entry in
`.claude/settings.json`, naming the file of approved changes `process/approved-changes.md`; the texts are in
`process/research/gate-build-14dec.md`), in PROCESS #93's session: "Decision: place the two texts as drafted" — 14
December 2026. Placed unchanged in pull requests 864 and 865, which only he merges. On the built gate, put to him on his standing page with the three points PROCESS settled (the form of
a line, which pull requests are a process change, a line merged after a change's check began) and what was not built,
in PROCESS #93's session: "Decision: merge 869" — 15 December 2026. On the file's opening section, shown to him in the
session and then in the dialog, unmarked: "Yes, I saw the dialog, the text matched, and I allowed it" — 15 December 2026. On the order of the gate's actions, when PROCESS #93 had started an audit of pull request 872 and
filled in a line before he had chosen, unmarked: "I must have the opportunity toselect the process and approve it
before anything else. Otherwise you could expend a lot of effort on something I haven't even agreed to." Then,
unmarked: "It seems that the fix you've already made should be combined with the change to the order of gate actions
as one approved process change." Then, on the three choices put to him (make it; the full path; the audit): "Decision:
yes, no, yes" — 15 December 2026. His line for it is in `process/approved-changes.md`.

On the sequence of a process change, 15 December 2026, in PROCESS #93's session, each unmarked unless it shows the
mark. First:

> "We clearly need another change to the sequencing of steps and approvals when the process changes. The sequence should
> be...
>
> * clearly describe the change
> * once I informally agree to the change description, I've given the opportunity to choose whether the full process is
> used and/or whether an audit is run.
> * based on the initial informal agreement of the change and the weight of the process that will be used, that process
> is run through as many iterations as needed until I like what has passed all chosen phases of the process
> * only then is the line added to the process change file and run through the gate
> * the change that makes it through the gate is the fully refined change that all are happy with."

On the description of it: "Yes, that description is right". On its weight: "Decision: not full path, but audit". After
the first audit:

> "When I think that a change to the process is needed I could be wrong. So what I'm looking for is an informal
> brainstorming process that helps me understand. But the weight of that process, from start to finish, needs to be
> appropriately flexible and informal - as should be the process I use for choosing the weight. My choice of the weight
> shouldn't need to be a decision because at that point we're just brainstorming. However the option of a heavier process
> should also be available to me. And THAT'S why at some point it gets to the point where the sequence I'm laying out gets
> started. Again, that sequence should be...
>
> * you clearly describe the change as you understand it at that point
> * once I informally agree to the change description, I've given the opportunity to choose whether the full process is
> used and/or whether an audit is run.
> * based on the initial informal agreement of the change and the weight of the process that will be used, that process
> is run through as many iterations as needed until I like what has passed all chosen phases of the process
> * only then is the line added to the process change file and run through the gate
> * the change that makes it through the gate is the fully refined change that all are happy with."

> "Like now. I think we understand each other. But just to make sure, you clearly describe the change as you understand it
> at that point. And that's how the process starts.
>
> As I've indicating the process I think is appropriate for this change is not the full path, but yes to the audit. Once
> the audit passes, you once again clearly describe your plan, when I agree, that's when you add a proposed line to the
> process change file. If I agree (and at that point I will probably agree) you make the change."

On what the change keeps:
"The gate remains the only way for a process change to be made, every change has been developed using a process that I choose, and the change is exactly what I've agreed to and usually been audited. All the flexibility and safeguards are preserved."
On section 9, shown to him in full: "Yes, section 9 reads right". On the work of step 4:
"The work that that is done during step 4 is just experimenting with proposed changes. It's not real work, nor are the porposed changes actual changes."
On opening a pull request and adding a proposed line before his approval:
"I'm not sure what this small point is all about. A pull can be discarded as easily as it can be merged. So opening a pull and adding a proposed line - that can only really be added with my approval is not making a change without my approval."
His line for pull request 875 is in `process/approved-changes.md`.

On how a change is finished, 15 December 2026, in PROCESS #96's session, unmarked (his whole words in
`process/research/finishing-a-change-15dec.md`), after seven audit rounds of pull request 880 and three dialogs for its
one line: "There's absolutely no reason I can see why multiple rounds are necessary."; "the audit session is the one that
has sufficient context to identify, study, and fix issues."; "an audit is an audit, even if that includes fixes."; "If I
say yes, then at that point I'm presented with the only approval dialog I'll see related to that process change."; "if I
allow in that dialog, then the change is made to the process without any further audit." On the weight of this change:
"Yes, no full path, no audit". On the tool's part: "Yes, that's the fix, and it joins that change".
