### Subject: The round: slots, merge order, blocked jobs and a flaw handed back

**The rule as it now stands.**

1. **Slots.** New jobs start, earliest in the order first, only while the product's slots in use (its open jobs not
   recorded blocked, and its live walking sessions) are below the slot number. After a provider's interface change, a
   module with a notice waiting and no open job, earlier in the order than the latest running job's module, starts its told
   job at once, above the slot number; a later one waits its turn. After a merge ARCH refills the slot in the same turn
   (design part 2, sections 3 and 5).
2. **Merge order.** A ready job merges once no job is open among the modules it uses: the direct providers its uses file names,
   read at the tranche's newest commit and at the job's head, not theirs in turn; a module with no uses file yet waits on
   the earlier modules it imports. `merge` says which job it waits for and merges nothing; ARCH merges once that job has
   merged. A blocked job holds no one. `merge` also refuses a job whose tests ran before its latest notice (design part 2,
   sections 3 and 8). The reading of uses by following imports (the update of 24 November) is retired by decision C of 25
   November (the subject "Who a change tells").
3. **A blocked job.** A job stopped by another module records that it is blocked and its slot is freed; when that module
   merges, the job is ready again. Where ARCH ends the block by its own decision instead (a change to the module list, the
   order or a boundary, design part 2, section 8) and tells the job to go on, the job pushes with `--unblocked "<why>"`,
   which rewrites its own record to say it goes on; the round then shows it open and its slot used. The job is still the
   record's one writer (design part 2, section 3; part 4, section 11; build text 1b, command 2; build text 5, section 5; the
   job's starting text).
4. **A flaw handed back.** A module carrying a walk flaw, or a flaw another module's job reported, is finished by a merge;
   or, when its job finds that nothing in the module needs changing, by its job recording that in its pull request and
   closing it unmerged, which hands the flaw back to ARCH. ARCH re-places the flaw against another module, or gives it to the
   UX lane where the document is wrong; the module that handed it back is finished for the round, and the re-placed flaw is
   the other module's work. A flaw handed back twice becomes a design question (design part 2, section 4; part 4, section
   10; the tool's `finished` in `tool/lib/round.mjs`; build text 1b, command 12).

Why: the merge wait and the slot rule came with the update of 24 November 2026, the wait added on his explicit word (the
subject "A job's tests, the test record and the required check"); the tool read blocks ARCH had ended as blocked and their
slots as free, and ARCH filled slots by hand (option B of two: A no change; B `push --unblocked`; researched in
`process/research/blocked-record-not-cleared-23nov.md`); and the verification sweep found that a module whose job handed a
walk flaw back reached neither "finished" nor a next job, so `round-done` would hang once walks run.

**The owner's words.** On the round-done gap: "open item 12: decided - close the gap" — 20 November 2026.
On a block ARCH ended: "Decision: B" — 23 November 2026 (a comment on his page, on option B).
