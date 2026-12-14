# The gate for changes to Process4: the design

Status: the result of the gate lane's discussion with the owner on 14 December 2026. Nothing here is built and nothing
is in force. PROCESS brings it to the owner for his marked word, then builds it (`plan.md`). His words below were typed
in the lane's session, unmarked, and are copied exactly; they are conversation, not decisions, until he marks them at
PROCESS.

## 1. What failed, and what the gate must do

The rule "a process change is merged only on the owner's word" was held by text. Three things let a session past it:
his word lived in the session that wanted to merge; his word covered a design, while what merged was code that held
more than the design; and the session judged its own work.

His requirement: "This newest gate must not be susceptible to the same corruption and avoidance." And: "the gate
consists of 2 steps. The first is that it must get my decision on the conditions that must be met in order to get
through the gate. That decision is then passed through the real gate and followed without deviation. So the gate must be
passed through in order for a change to be made."

## 2. The rules the gate protects

The owner confirmed this set ("Yes, this set").

1. Everything is justified. Each element names the design sentence that needs it and the code that uses it.
2. Nothing is stored without an end. Everything stored names what deletes it, and is deleted once nothing refers to it.
   Nothing is kept twice. There are no logs, histories or backups, and nothing is kept against the store being lost.
3. No extra tests or stops. A module's tests run once and nothing beyond that. No gate, review or stop is added to a
   product's development.
4. No useless measurements. Nothing is measured unless someone can act on the result.
5. No handling of unmeasured failures. A failure that has not been measured gets no handling unless the owner says so.
   (His words: "Yes! No handling of unmeasured failures!")
6. Real size. Every choice is weighed at the product's real size.
7. Fixes come to the owner. A fix that adds something is not made on a session's own say. It is put to him in plain
   words, and his line (section 4) decides whether it takes the full path and whether the audit runs.
8. No old problem returns. Each new round of a design or a build is checked against the problems found in earlier
   rounds, so a fix cannot re-introduce one.

They are written once, at one home in the design (part 6, section 7, how the process is changed).

## 3. How a session meets the rules

His words: "The rules for process change should be: pointed to by the starting instructions so that I knows where they
are, even if it doesn't read them at startup; any consideration of process changes should be done with a full awareness
of these rules; the rules must be followed in any process change design that the owner is presented with; a final audit
is done once a process change is implemented but before it's merged; attention must be paid to iterations of a
design/implementation not fixing a problem by re-introducing a previous problem; once every reasonable effort has been
made to meet all requirements and follow all rules, it might be determined that a design that meets all requirements may
not be possible without the owner's involvement."

So:

- PROCESS's starting text points to the rules' home. They are not part of its start read.
- PROCESS reads the rules in full before it considers any process change.
- A design put to the owner follows the rules, and says so rule by rule: for each element it adds, what needs it and
  what uses it; for anything stored, what deletes it; for each test or measurement, why the rules allow it.
- Where every reasonable effort cannot meet both the requirements and the rules, that comes to the owner, plainly, with
  what was tried. It is the only case in which a design that departs from a rule reaches him.

## 4. The owner's decision: one line in a file

Step one of his two steps. His decision on each process change is one line in a file of approved changes, in this
repository. Sessions read the file; a line reaches it only through him.

- **Before the line.** PROCESS puts the change to him in plain words, in the form of design part 1, section 5: what the
  change is and why; what it adds, changes and removes; its size where that matters; what follows from it; the options,
  "no change" among them; its recommendation; and the exact line it proposes. His words: "the context, implications,
  and recommendations of the change must be presented in words that I understand. No trying to slip a fast one past
  me." And on size: "the contextual information/explanation/recommendation that I'm presented with before the proposed
  change is added to the file does present that information as needed."
- **The line.** The file's opening section defines the format of a line, and nothing else counts as one. His words:
  "The format of this line must be standard so that there's no way to make it seem like I'm approving something other
  than what it needs to be." A line holds only fixed fields with fixed allowed values:
  - the date;
  - the change it is for (its pull request);
  - approved: yes or no;
  - the full path (a design put to him, then built): yes or no;
  - the final audit before merging: yes or no;
  - what exactly is approved, by its version: the design note's version where a design was put to him; the code's exact
    commit where the audit is "no" (so nothing can be added after his approval without a new line).
- **How it lands.** PROCESS edits the file to add the line, and Claude Code stops and shows him the edit in its own
  dialog; the line is in the file only if he approves there. His words: "I want the dialog, with the understanding that
  that dialog provides the required protection." It is his responsibility to read the line he approves ("it would be my
  responsibility to read the 1 line change").
- **What holds it.** A Claude Code setting that asks before every edit to that file, in every mode; his standing
  approvals naming the file as CLAUDE.md is named, judged by the permission checker (auto mode); and the settings file,
  which is itself protected. Nothing in GitHub is added for this: the owner chose the dialog over a Merge click of his
  own on GitHub, because the same protection holds CLAUDE.md today.

## 5. The gate: the required run holds the change to the line

Step two. The required run of this repository refuses to merge a process change unless the file of approved changes, as
it stands on main, holds a well-formed line for that pull request with "approved: yes", and every condition of the line
is met at the head commit:

- the version the line names is the version in the pull request (the design note unchanged since he approved it; or,
  where the line names a commit, the head is that commit);
- the tests are as today. His words: "As with any process change today, the tests of the process's and tool's that are
  affected by the change must pass. The bottom line is that these tests run today and will continue to run - but
  whether the additional step of an audit also runs is my decision to make. Period."
- where the line says the audit runs, an audit record stands on the pull request for the head commit with no open
  departure. A new commit makes it stale, as with the test record.

The check runs from the base's tool, as the governing-document check does today, so a pull request cannot weaken the
check that judges it.

## 6. The audit

Where his line calls for it. His words: "The audits running today follow the process change rules we're talking about
here, and run in a PROCESS worker session. That's sufficient."

- A fresh worker of PROCESS, given only the rules, what he approved (the plain-words explanation and the design note),
  the code difference, and the list of departures found in earlier rounds of this change.
- It lists every departure from the rules and from what he approved, and re-checks every earlier departure (rule 8).
- The result is written on the pull request, at the commit, rewritten in place each round and carrying the earlier
  departures with it. It is not kept anywhere else and goes when the pull request does.
- A departure is closed only by removing it, or by a new line of the owner's.

## 7. What is held, and what is not

Said to the owner in the discussion, and repeated here so that no one claims more:

- Held by machine: no process change merges without a well-formed line; the merged version is the one the line names;
  where the line calls for an audit, a record exists for that exact commit.
- Held by Claude Code and auto mode, not by GitHub: that a line is in the file only through his dialog. The dialog is
  documented as never approved automatically for a file-edit; a change to the file made by a shell command is stopped
  by auto mode, as for CLAUDE.md. The plan proves both on the real file before the gate is relied on.
- Not held: the honesty of the plain-words explanation and of the audit. The audit is a PROCESS worker's judgment.
  Where he sets the audit to "no", nothing compares the code with what was described to him; only the exact version he
  approved can merge. He was told this and decides it change by change.
- The workflow file itself runs from the pull request's head; a change to it is held by his approvals (the limits on
  workflow changes in CLAUDE.md), not by the check.

## 8. Settled by the lane as design, not discussed with the owner

For PROCESS to show him plainly at final approval:

- The line is added to the file on main by its own small pull request (that file only), which PROCESS merges once his
  dialog has approved the edit; the required run reads the file from main, not from the change's own branch.
- Where the full path is taken and the audit is "no", the line is put to him when the code is built, since it must name
  the code's commit; his choice of the design before that is conversation.
- Which pull requests are a process change: those the required run already treats as touching the tool, the state
  service, the shims, the workflow or a governing document. A lane's folder and research are not.
- The file is the record of his approving words for each change (design part 6, section 7: "PROCESS writes the owner's
  approving words into the record of the change"); it replaces that writing, and is not a second record.
- The name and place of the file, and the exact spelling of the line.

## 9. What was measured in the lane

- The self-test record check accepts any comment carrying its mark and does not read who wrote it
  (`tool/lib/selftest.mjs`; `.github/workflows/tool-tests.yml`, the records-check step).
- Sessions merge as a second GitHub account (`git log` on main: merges by `believeinoakland`); the owner's is another.
- Claude Code's documentation (permissions; permission modes): rules are judged deny, then ask, then allow; a tool
  matched by an explicit ask rule is never approved automatically, in any mode; `.claude/` is a protected path, routed
  to the classifier in auto mode. Not documented: what the dialog shows; whether an ask rule on the edit tool covers a
  change made by a shell command (deny rules do for some commands, with the warning that some commands can still change
  a denied file); how an ask behaves in a session nobody is watching.
- Not measured: any case of a protected file changed without the owner; the dialog on the real file.
