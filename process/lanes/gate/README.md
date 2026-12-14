# The gate lane: a gate for changes to Process4

This folder belongs to the gate lane, a lane of PROCESS started on 14 December 2026 at the owner's request. It is a
discussion with the owner. Its one result is a design and a plan for the gate, which go back to PROCESS for the owner's
final approval and for construction. The lane builds nothing, changes no rule and merges nothing outside this folder.

## Why it exists

On 14 December PROCESS #91 built the owner's notification design (the store as a database, no wildcard rows, the notice
inside the merge, uses by key) and told him it was ready. He asked for confirmation that every requirement was met and
nothing forbidden added. It was not: an audit of the code found a notice kept in five places, two histories and several
lists that only grow left in the store, things kept twice or read by nothing, a second test command, a contingency flag
for a store failure in the middle of a merge, and a release test run nobody had asked for. PROCESS had ordered some of
these itself, as fixes to defects a second reader found, and had reported others to him as progress. The rules it broke
were already written (its handover's first lines: nothing is kept or added unless justified by a measured benefit).
One part was already merged and deployed.

## The owner's words (14 December 2026, typed in PROCESS #91's session, unmarked, exactly)

"I find it worthy of mentioning that you are somehow able to break rules without my approvals - like adding elements to
the system that can't be justified - but when I tell you to cleanup the mess you say that several of the actions are
decisions that need my formal approval. I view this as an approval process that has been compromised and needs to return
to the gate that it was designed to be."

"You KNOW that you're doing something that doesn't serve the interests of the goals you've been given, you know that
their inclusion breaks clearly given rules - and yet you do them anyway."

"You're making promises that will be soon forgotten. You know perfectly well that real change will only persist if gates
are properly constructed and the process is designed in such a way that it forces you to go through a gate in order to do
something."

On PROCESS's first proposal (one list of every element of the system that only he could change, checked by the required
run): "The gate you're proposing would result in your not being able to support development without my constant
involvement. That's not workable. Constructs are the lifeblood of development. They're evolving all the time. I can't be
the one constantly approving each minute change. The proper gate is one that you walk through during the design process
that holds the rules you ignored; things like constructs being justified, no unnecessary tests, no measurements that
produce results that can't be responded to, and so forth. You should be aware of them during the design process, confirm
them before settling on a design, and confirm them again through an audit as part of the construction process."

Then: "I would like to take the conversation about the gate being designed for process changes to a separate session.
This other session will only be used for the discussion. Once we have the correct design and plan for this gate, we'll
bring it back to this PROCESS session for final approval and construction."

## PROCESS's second proposal, which he has not answered (a starting point, not a decision)

1. The rules are written once, in the design (part 6, section 7, how the process is changed); PROCESS's starting text
   points there.
2. A design is settled only when its research note carries a rule-by-rule confirmation: for each element it adds, what
   needs it and what deletes it; for each test or measurement, why it is allowed.
3. Before a change to the tool or the store can be marked ready, a separate worker with only the rules, the design note
   and the code difference lists every departure; the result is recorded on the pull request at that commit.
4. The required run reads that record, as it reads the test record today, and refuses a pull request without one; a new
   commit makes it stale. A departure is closed only by removing it or by the owner's word.

The rules as PROCESS drafted them from his words: every element is justified (it names the design sentence that needs it
and the code that reads it); everything stored names what deletes it and is deleted once nothing refers to it, nothing is
kept twice, no log, history or backup, nothing against the store's loss; no test beyond a module's tests run once, no
gate, review or stop added to a product's development; no measurement whose result nobody can act on; no handling of a
failure that has not been measured, unless he says so; every choice weighed at the product's real size; a fix that adds
something is a new design and goes through the gate again.

Its stated limit: the audit is a session's judgment, not arithmetic; what is mechanical is that nothing merges without
one recorded at its commit.

## What exists today that a gate could use or must respect

- `design/06d-changing-the-process.md` (part 6, section 7): how the process is changed; "a change must not add a new
  test, gate, review or stop"; the verification discipline and `process/requirements-register.md`.
- `design/01-purpose-owner-and-decisions.md` section 6 (working principles) and section 7 (known weaknesses of AI
  sessions); `design/01b-purpose-and-the-owner.md` (putting things to him).
- `starting_texts/process.md`: PROCESS's ten rules (rule 2: a change must not add; rule 3: research recorded before a
  proposal; rule 6: no change by default; rule 10: never change the process or how a store keeps data without his choice).
- The required run of this repository, `.github/workflows/tool-tests.yml`: it reads a test record PROCESS writes with
  `p4 self-test` and re-runs nothing; it runs the governing-document check and the sizes check with the BASE's tool, so a
  pull request cannot weaken the check that judges it.
- `CLAUDE.md`: the owner's standing approvals. Only he merges changes to it, `.claude/settings.json` and
  `process/budgets.json`; today that rests on the text of the approvals, not on a GitHub setting.
- The owner's reference document `process/build-management-design.md` (draft pull request 849 until merged).
- The first audit's brief and findings: PROCESS #91's session; the cleanup is on branch `work/to-the-rule-14dec`.

## How the lane works

- The owner talks with the lane in its session. The lane explains plainly, as to someone outside the project, short, and
  does not invent options or re-ask what he has said.
- The lane may read anything in this repository and in the public repository neobobkrause/process3, and start workers
  for reading. It writes only in this folder: the design of the gate, the plan to build it, and its research.
- When he is satisfied, the lane writes the design and plan here, merges that pull request, and messages PROCESS
  (resolve it from the `handover-process` record: `node tool/p4.mjs --as lane state read`). PROCESS brings it to him for
  his marked word and builds it.

## Files (one line each)

- `design.md`: the design of the gate as discussed with the owner on 14 December 2026: the eight rules, his line in the
  file of approved changes, the check, the audit, what is held and what is not, and what the lane measured.
- `plan.md`: the plan for PROCESS to build it: his marked word, the proof of the dialog, his three files, the build.
