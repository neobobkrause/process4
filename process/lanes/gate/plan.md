# The gate for changes to Process4: the plan to build it

The design is `design.md`. PROCESS builds this, after the owner's marked word at PROCESS. Building the gate is itself a
process change and is put to him as one; it adds a gate to changes of Process4 by his choice, and none to a product's
development.

## 1. Bring it to the owner

PROCESS puts the design to him on his page, in plain words, with section 8 of the design (what the lane settled without
him) and section 7 (what is and is not held), and asks for his marked word. The lane has not asked him to mark
anything.

## 2. Prove the dialog first

Before anything is relied on, on the real file in a PROCESS session under auto mode, once each:

1. an edit to the file with the edit tool stops and shows him the dialog, and the dialog shows the line;
2. a change to the file by a shell command is refused;
3. an edit of the settings file to remove the ask rule is refused or stops for him;
4. what a session nobody watches (a lane, a worker) does when it meets the dialog.

A proof that fails comes to him before the gate is built on it; the design then has a hole at section 4 ("What holds
it"), and the alternative he set aside (his own Merge click on GitHub for that file, locked by a GitHub setting) is put
to him again.

## 3. The owner's three files

Each by a pull request that changes only that file, which only he merges (his standing approvals):

- `CLAUDE.md`: name the file of approved changes; say a session may change it only by the edit he approves in the
  dialog, and may merge the pull request that carries only that approved line; say a process change is merged only
  where the file holds his line for it.
- `.claude/settings.json`: the ask rule for edits to the file.
- No change to `process/budgets.json` is foreseen.

## 4. The build, in order

1. The rules at their one home (design part 6, section 7), folded there and not appended; the line in PROCESS's starting
   text that points to them; the text of that section and of `starting_texts/process.md` (rules 2 and 3: "you merge
   only on those words") brought into step with the line.
2. The file of approved changes, with its opening section that defines a line.
3. In the tool: reading and judging a line (well-formed, for this pull request, approved, the version it names); the
   audit record written and read as the self-test record is; the verdict in the required run, run from the base's tool.
4. The audit worker's brief: the rules, what he approved, the code difference, the earlier departures; nothing else.
5. The tool's tests for the above, run once as `p4 self-test` requires.

Each element in this list names, in PROCESS's design note, the sentence of `design.md` that needs it and the code that
reads it; anything that cannot is not built.

## 5. The first change through the gate

The gate's own pull request cannot be judged by a check that does not exist on its base. It merges on his marked word at
PROCESS, as today; the first process change after it is the first judged by the gate. PROCESS says so to him plainly
when it asks.

## 6. What the owner does afterwards, for each process change

Reads the plain-words explanation; then, in the dialog, reads the one line and approves or refuses it. Nothing else.
