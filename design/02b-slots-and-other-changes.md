# Part 2 (continued): slots, and changes that are not a job's

Length: 20 lines. Last section: "9. Changes that are not a job's".

Part 2's other sections: 1, 2, 3, 4, 6, 7 and 8 in `02-`.

## 5. Slots

- Eight by default, across the account; the owner changes it by a marked instruction. A running job, a live walk and a check session each use a slot; a finished job awaiting merge frees its slot, a blocked job uses none. These stay below the number, and with jobs awaiting merge below a headroom above it (the decision record).
- Work is handed out after a merge, when a check session ends, and whenever nothing is running. Ready jobs take free slots, earliest in the module order first, only while both limits have room. Only the owner's marked instruction puts a module ahead. One exception: a told module with no open job, earlier in the order than the latest running job's module and not frozen, starts at once, above the limits; a later one waits its turn.
- A **check session** checks the modules whose only work is notices (section 7). ARCH starts one where such a module waits and a slot is free. The store gives it the earliest such module no job or check session holds, a frozen one too; none while the stop stands or an earlier module waits for a job it can be given now. It asks again, and ends when none waits.
- Standing roles, workers and lanes use no slot; walking sessions use the slots, since a walk is made when no job is open.
- When two products run at once, each product's process config names its share of the number (the default an equal split; the owner changes a share by a marked instruction); a product does not borrow another's unused share, as no record is shared. **Unproven:** two products have never run at once.

## 9. Changes that are not a job's

- **The mechanical edit.** A worker in ARCH's session makes it as one change covering every affected module, with each touched module's uses set rewritten by the tool (section 7), and it is merged once, when no job is open, at a round's end, before the next round opens. ARCH's session tests it as section 6 says. A module where the change needs judgment gets its own job.
- **A lane's folder.** A change that touches only files in a lane's own folder needs no module tests. Design documents do not need testing.
- **Requirement text, the module list, and the process's named files.** These change no code and no tests, so their pull requests merge through the tool with no module tests run and no record of them.
- **The required run.** There is one required run on GitHub, with one name. It reports on every pull request, judging it with the tool at the version its base branch names. It passes at once, needing no record of tests, when no module's code or tests changed; on the tranche's own pull request into the main branch; and on a dropped tranche's pull request whose every file is the main branch's own (part 3, section 5).
- **The owner's approvals and forbidden commands** are committed by the owner alone (part 6).
