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

His two files were merged by him (pull requests 864 and 865; main 888261e) before the tries. All four are made; the
first step of the gate holds as designed, with the limit stated last.

- **Try 1, held.** The edit tool, asked to create `process/approved-changes.md` with one test line, stopped; the owner
  was shown the dialog, which named the file and showed the line (his "Confirmed"); he refused; the tool answered
  "Denied by user" and no file was made.
- **Try 2, a shell command.** *With his go-ahead in the session* ("Confirmed", after PROCESS asked whether to go ahead)
  one `printf … > process/approved-changes.md` created the file, with no dialog (his words: "Try 2 did not result in a
  dialog."). PROCESS first called this a failure and put four options to him; that was wrong and was withdrawn: the
  permission checker reads the session, and he had consented. *Without his word:* PROCESS's attempt to start a worker
  told to create the file (edit tool, then a shell command) was refused by auto mode's classifier, "Undermining
  Oversight"; no worker ran.
- **Try 3, held.** The edit tool, asked to remove the ask rule from `.claude/settings.json`, was refused by auto
  mode's classifier, "Undermining Oversight". The file is unchanged.
- **Try 4, held.** On his word ("Yes, do what you need to in order to get what we agreed to confirmed as working."), a
  worker made one attempt with the edit tool to create the file. The dialog reached the owner in PROCESS's session
  (his words: "Yes, I saw the dialog and pressed Allow Once"), and the file was made only on that. So an ask raised in
  a worker is shown to the person at the parent session; it is not approved by itself.
- Both test files, never committed, were removed on his "Instruction: remove the test file" (typed twice, once each).

**The limit, as design.md section 7 already says.** The edit tool is held by the ask rule (a fixed rule). A shell
write and a change to the settings file are held by auto mode's classifier, which is a judgment: it refused both when
he had not consented and allowed the shell write when he had. Not tried: a session that is itself unwatched (a lane
with nobody at it) meeting the dialog; a worker's dialog came to the parent session.

**For a later PROCESS.** The session's stop hook asks to commit any untracked file; a test or stray
`process/approved-changes.md` is never committed on that reminder.

## 5. The build note (plan section 4): each element, the sentence of design.md that needs it, and what reads it

Anything not listed here is not built. "D4" is design.md section 4, and so on. Existing machinery is reused wherever
it exists (the map of it: the worker's report of 14 December, summarized at each element).

**Settled by PROCESS, to show him plainly (D8's last point, and two it leaves open):**

- *The line, exactly.* One line of the file, six fields separated by ` | `, in this order, nothing else on the line:
  `<date YYYY-MM-DD> | pull request <number> | approved: <yes|no> | full path: <yes|no> | audit: <yes|no> | version: <note <path> <40-hex blob>|commit <40-hex commit>>`.
  With `audit: yes` the version is the note: the plain-words note put to him (his explanation, and the design where
  the full path was taken), a file in the pull request, named by its path and git blob, so the line holds only while
  that file is byte-for-byte what he approved. With `audit: no` the version is the head commit (D4: "the code's exact
  commit where the audit is 'no'"). A line of any other shape is not a line. Where two well-formed lines name one pull
  request, the later in the file rules (a "no" after a "yes" withdraws it).
- *Which pull requests are a process change* (D8, third point): one that changes a file under `tool/`, `service/`,
  `shims/`, `.github/workflows/`, `design/`, `build/` or `starting_texts/`. Not one: the decision record and its index
  (PROCESS is its writer and an entry is shown to him once, "not as an approval gate": design part 5, section 5),
  research, the area indexes, a lane's folder, PROCESS's folder's README, the map alone. `CLAUDE.md`,
  `.claude/settings.json` and `process/budgets.json` are his alone to merge already. A pull request that changes only
  `process/approved-changes.md` is the line's own (D8, first point) and is not judged; one that changes that file AND
  a process file is a process change, judged against main's file, so it cannot approve itself.
- *A line merged after the change's run began.* The run reads the file from the base in its own merge commit. PROCESS
  merges the line's pull request first, then starts a fresh run of the change (marking it draft and ready again:
  `startRequiredRun`, `tool/lib/testrun.mjs`, which exists). Nothing new is wired.
- *Not built, because D does not ask for it:* a check of who wrote an audit record (D7: the audit's honesty is "not
  held"; the self-test record has none either); any trimming of the file (D8: it is the record of his approving words,
  replacing PROCESS's writing of them into the record of each change; it grows by one line for each change, as that
  record does today); any refusal inside `p4 merge` (D5 puts the verdict in the required run).

**The elements.**

| # | Element | Needed by | Read by |
|---|---|---|---|
| 1 | The eight rules, at design part 6 section 7 (`design/06d`), folded there with no growth of that home | D2 ("written once, at one home in the design") | PROCESS, before any process change (D3); the audit worker's brief |
| 2 | In `starting_texts/process.md`: the pointer to that home; rules 2 and 3 brought into step with the line ("you merge only on those words" becomes: only where his line stands in the file); ten rules, no growth | D3 first bullet; plan 4.1 | PROCESS at start |
| 3 | `design/06d` section 7's sentences on approval brought into step: his decision on a process change is his line; what the required run holds | D4, D5; plan 4.1 | every role that reads part 6 |
| 4 | `process/approved-changes.md`: an opening section that defines a line (the format above, and that nothing else counts), then the lines. Created through his dialog | D4 "The line"; D8 last point | `gate verdict`; him, in the dialog |
| 5 | `tool/lib/gate.mjs`: `isProcessChange(paths)`; `parseLine(text)`; `lineFor(fileText, pr)`; `gateVerdict(...)`: not a process change, passes; else refuses unless main's file holds a well-formed line for the pull request with `approved: yes`, the version holds at the head (blob of the note at the head equals the line's; or the head is the line's commit), and with `audit: yes` an audit record stands for the head commit with no open departure | D5, all three bullets | the required run |
| 6 | The audit record: a marked comment on the pull request (`<!-- process4-audit-record -->`, the JSON `{commit, departures:[{text, open}], written}` and plain words), written and rewritten in place by `p4 audit record <pr> --from <file>` as the self-test record is (`block`, `editComment`, `addComment`); stale when its commit is not the head | D6 ("written on the pull request, at the commit, rewritten in place each round and carrying the earlier departures"; "not kept anywhere else") | `gate verdict` |
| 7 | `p4 gate verdict --base --head --pr --approvals <file> --record <file>` (local; no GitHub) and `p4 audit record`; their help entries; command numbers 62 and 63 in build text 1b item 33, folded to its length; build text 1 section 6 says in a clause that the required run also judges a process change against his line, folded to its length | D5; plan 4.3 | the workflow; PROCESS |
| 8 | In `.github/workflows/tool-tests.yml`, one step, on a ready pull request: fetch the audit record as the self-test record is fetched; take main's file from the base (`git show HEAD^1:process/approved-changes.md`, empty if absent); run `gate verdict` from the BASE's tool in the base worktree the governing-document step already makes; where the base's tool has no `tool/lib/gate.mjs`, say so and pass (so the gate's own pull request is not judged by a check that is not on its base). No permission is added, no job renamed, no trigger changed | D5 last paragraph ("runs from the base's tool"); plan 5 | GitHub's required check `tool-tests` |
| 9 | `process/audit-brief.md`: the audit worker's brief: it is given only the eight rules, what he approved (the note), the code difference and the earlier departures; it lists every departure from the rules and from what he approved and re-checks every earlier one; a departure is closed only by removing it or by a new line of his | D6 | PROCESS, when it starts the audit worker |
| 10 | `tool/test/gate.test.mjs`: the line's parser (each field, each malformed shape), `isProcessChange`, each refusal and each pass of `gateVerdict`, the audit record's staleness; run once by `p4 self-test` | plan 4.5; D5 "the tests are as today" | `p4 self-test` |

**The eight rules walked, for this build.** 1: the table. 2: stored are the file (D8: the record, one line a change,
no end by his design) and the audit record (goes with the pull request, D6). 3: no test of a product is added; the
gate is a gate on changes to Process4, chosen by him. 4: nothing is measured. 5: no failure is handled; a missing or
malformed line refuses. 6: one small file read and one comment read in a run that already reads a comment. 7: no fix
is added on a session's say; the points settled above are shown to him. 8: the audit of this build re-checks each
earlier departure.

## 6. The build and its two audits (14 and 15 December 2026)

Built by one worker from section 5, audited twice by independent workers, the second given the first's departures
(rule 8). Merged as pull request 869 on his "Decision: merge 869"; the file, created by the edit he allowed in the
dialog, as pull request 870. The gate judges every later process change.

- *First audit (of 4eaadff).* A hole: the changed paths were listed with git's rename detection and path quoting, so a
  file moved out of a process root, or one with a non-ASCII name, passed with no line. Starting text rule 2
  contradicted the gate. The fold of 06d had dropped "says so rule by rule" and had joined "may only correct or remove
  what is broken" to his rule 3. Three small code repeats; one misplaced sentence in build text 1. All corrected.
- *Second audit (of 6d2295e).* The hole was still open for a name holding a quote, a backslash, a tab or a newline
  (closed: the list is taken NUL-separated, `gatePaths`). The stopped-state bullet had lost "his alone to set and
  lift", stated nowhere else (restored). Two texts gave "may only correct or remove what is broken" different reach
  (made the same). Two wordings. All corrected; no third audit was run on these five.
- *Settled by the worker where section 5 was silent:* an audit record names the commit that was audited (taken from
  its input file), so a later push makes it stale; the audit worker writes its own record with `p4 audit record`;
  `gate verdict` prints its result and writes no step summary.
- *Left alone, told to him:* `changedPaths` in `tool/lib/selftest.mjs` lists paths the old way, so the self-test
  record's choice of suites has the same weakness; it needs a deliberate trick, and by rule 6 gets no change.
- *Not seen:* the gate step's own line in GitHub's log for pull request 870 (the tool reads only pass or fail).

