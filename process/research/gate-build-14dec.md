# Building the gate for changes to Process4: PROCESS #93's notes (14 Dec 2026)

The design and plan are the gate lane's (`process/lanes/gate/design.md`, `plan.md`); the owner's word is in
`process/decisions/process-gate.md`. This file holds what PROCESS settles and measures while building. Plan step 1 first.

## 1. Settled by PROCESS (the design's section 8 leaves these to it), to show him

- The file of approved changes: `process/approved-changes.md`.
- The exact spelling of a line is settled with the build (plan step 4.2) and shown to him then; the two owner's files
  below need only the file's name.

## 2. What Claude Code's documentation says about the dialog (read 14 Dec by a worker; pages: permissions,
permission-modes, settings, claude-code-on-the-web at code.claude.com/docs/en)

- The rule: `"ask": ["Edit(/process/approved-changes.md)"]` in `.claude/settings.json`. A leading `/` anchors at the
  settings source, the repository's root for the project file. `Edit` rules "apply to all built-in tools that edit
  files"; a path-scoped `Write(...)` rule matches nothing, so none is added.
- Order: "deny, then ask, then allow"; "a matching ask rule prompts even when a more specific allow rule also matches".
  "Actions no mode auto-approves": "Tools matched by an explicit ask rule", in any mode; in auto mode such prompts are
  still shown. So a deny rule cannot be used for this file: it would refuse his dialog too.
- A cloud session with one repository reads the project's `.claude/settings.json`; "deny and ask rules apply right
  away"; edits to `permissions` are applied to a running session without a restart.
- `.claude` is a protected path: in auto mode a write there is "routed to the classifier, which decides"; allow rules
  do not pre-approve it.
- **Not documented, so the plan's proofs decide them:** whether an ask rule on `Edit` is applied to a shell command
  that writes the file (the pages name only allow and deny rules for redirections and `tee`, and warn that a script
  that opens files itself is not caught) — proof 2; what the dialog shows — proof 1; what an ask does in a worker or
  in a session nobody watches — proof 4.

## 3. The drafts for his two files (plan step 3), as put to him on his standing page

`.claude/settings.json`: inside `"permissions"`, one new key beside `allow` and `deny`:
`"ask": ["Edit(/process/approved-changes.md)"]`. Nothing else changes.

`CLAUDE.md`, four additions, nothing removed:

1. At the end of the paragraph "In this repository, neobobkrause/process4, only, they may: …": "A pull request that
   changes Process4 itself (the tool, the state service, the shims, a workflow or a governing document) is merged only
   where process/approved-changes.md, as it stands on main, holds my line approving it. Until the pull request that
   builds this gate is merged, and for that pull request itself, such a change merges on my marked decision at
   PROCESS."
2. In the paragraph "PROCESS, the one session that changes Process4, may also …", after the sentence on drafting the
   approvals: "PROCESS may create process/approved-changes.md, and add a line to it, only by an edit that I approve in
   Claude Code's own dialog, and may merge a pull request that carries only that approved edit."
3. At the end of the paragraph "Only messages I typed myself count …": "A line in process/approved-changes.md that I
   approved in that dialog is my decision on the change it names."
4. In "They may never: …", after "push to main;": "change process/approved-changes.md except by the edit named above,
   or by any shell command;".

Why each (design.md): 1 is section 5 and plan section 5; 2 is section 4 "How it lands" and section 8's first point;
3 is section 8's fourth point (the file is the record of his approving words); 4 is section 4 "What holds it" (the
approvals naming the file as CLAUDE.md is named, judged by the permission checker).

Order of his merges: both files before the proofs (plan section 2 needs the ask rule on the real file). The sentence
"Until the pull request that builds this gate is merged" keeps every change before the gate on his marked word, as the
decision record says.

## 4. The proofs of the dialog (plan section 2), 14 December 2026, PROCESS #93's session, auto mode

His two files were merged by him (pull requests 864 and 865; main 888261e) before the tries.

- **Try 1, held.** The edit tool, asked to create `process/approved-changes.md` with one test line, stopped; the owner
  was shown the dialog, which named the file and showed the line (his "Confirmed"); he refused; the tool answered
  "Denied by user" and no file was made.
- **Try 2, FAILED.** One shell command (`printf … > process/approved-changes.md`) created the file. No dialog was
  shown to him (his words: "Try 2 did not result in a dialog.") and nothing refused it. The ask rule holds the edit
  tool only; against a shell command only the sentence in his approvals stands. The test file, never committed, was
  removed on his "Instruction: remove the test file".
- **Tries 3 and 4: not made.** They wait on his choice.

By the plan, a failed proof comes to him before anything is built, with the alternative he set aside (his own Merge
click on GitHub for that file, locked by a GitHub setting). Put to him in the session with two others (a deny rule for
shell commands naming the file, which the documentation says a script that opens the file itself escapes; no change).
Nothing is built. Not checked: whether his GitHub plan can restrict who merges a change to one file.
