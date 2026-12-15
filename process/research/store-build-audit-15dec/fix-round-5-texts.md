# TEXTS (round 5): the texts after audit round 4 and the round 5 code fixes

Read `process/research/store-build-audit-15dec/fix-round-4-texts.md` first: its set-up (your branch here is
`fix5-texts`, from the LOCAL `work/store-build-15dec`), its files, its rules of the work and its report form all
hold, with these changes:

- **The true base is `origin/main` = 173d8e9** (it was stale before and is now refreshed; do not fetch). The check
  is `node tool/p4.mjs --as process doc check --strict --base origin/main`. At the start it FAILS with about ten
  findings: homes that grew (design/06e §8 +549 bytes, 02e §10 +212, 04 §4 +150, 06d §7 +89, 02 §8 +65, 09 §3 +6,
  arch.md +11, and whatever else it prints). build/07 section 6: a governed home is never longer than on the
  base. Your first task is to make it pass: say each thing once at its one home and shorten the home to its size
  on main or less, moving detail to where it belongs (a build text's NEW section is a new home and may hold it;
  the decision record holds his words and the why) without losing any rule. Do not get under the size by
  dropping a rule or a clause another text relies on: where a home cannot hold what it must, report it.
- His words: he typed "Approvals / 1. p4-state / 2. as recommended / 3. as recommended / 4. explain clearly /
  5. … 9. as recommended", then "decision: 4. as recommended", then "yes, deploy the new store under p4-state".
  Quote only those as his. Anything else is PROCESS's recommendation that he accepted: say so. Check every text
  you touch for a recommendation quoted as his words (audit round 4, texts new 1, found this in the code).

## What to bring (findings in `round-4-texts.json`, `round-4-jobs.json`, `round-4-merge.json`, `round-4-store.json`)

1. **A new product's bring-up never reads an empty store** (texts new 3; design/06e "filled before any role reads
   it"). The code now (tool/lib/build/jobcommon.mjs `filledAt`; service/src/store/writes.mjs `filledFirst`;
   tool/test/build-fill.test.mjs "point 7"): before the fill, records (roles, lanes, handovers, standing notes),
   the stop, the slots and sessions can be read and written, and a read answers empty; `round open` (both forms),
   `scope widen`, `state write round`, `plan set`, `plan advance`, `merge` and `rows reread` refuse "the fill comes
   first"; `fill` accepts a store that holds records and sessions but no rows; a second `fill` is refused. So:
   ROOT's and ARCH's start reads may read the records (they are ROOT's own to write); what must not be read
   before the fill is the build's state (the `brief`, the plan). Write it so: at a new product's bring-up ROOT
   starts ARCH first; ARCH's first act, before it reads the `brief`, is `fill`; ROOT has ARCH's word that it is
   done before it starts the coordinator or reads the `brief` itself. Homes: design/06e §8 (within its size),
   root.md rule 2 and its start read, arch.md rule 5 and its start read, coordinator.md only if it must change,
   state-bring-up.md, build/05 §12, build-plan-redesign.md point 7 (the full list of commands that refuse).
2. **design/04 line 13, "Each record has one writer"** (N38's remainder): make it true with the store's merge step
   taking a `module-first` note out (when its module's job merges, or its module leaves the list), in a clause,
   within the home's size.
3. **The round 5 code fixes** (`git log --stat 231f50c..HEAD -- tool service`; read the diffs):
   `merge --meaning [<module>:]<item>`, and a rerun on a recorded merge says only that it is recorded (build/01b
   command 6, arch.md rule 3, job-commands.md if it speaks of it); a job's pull request goes into the tranche's
   branch only, and one whose job has ended is refused by `merge` until ARCH opens it again with `open --module`
   (build/01b commands 3 and 6); an empty related list with a row marked "check failed" runs the whole module
   (job-tests.md point 3, job.md); a `module-first` note also ends when its module leaves the list (build/05 §3,
   round.md); at the tranche's end ARCH runs `ready` at the present head before `merge` (build/01b, arch.md
   within its size, design/03b only if it states the steps); Process4's own repository's `state read` and
   `state write` accept only handover-process, lanes, changes and handover-lane-<name> (build/05 §4).
4. **Small** (texts new 5, 6, 7): "where a store is configured" and the like in starting_texts/watcher.md:9,
   process/decisions/depth-limit.md:17, write-budget.md:4; panel-age.md's subject and decisions-index.md:65 still
   say "real lapses" (the rule as it stands; his 4 December words untouched); build/05 §12 on the R2 bucket:
   it stays, nothing in the build deletes it, listed for the owner.
5. **`process/research/store-build-15dec.md`, the stated departures** (his words and answers untouched):
   - take off N34 (fixed);
   - E4, complete: any merge older than the commit the rows describe whose merge row is gone (after a tranche's
     end, a drop, or the fill) is refused, not answered;
   - E38, complete: the version is also raised by the store's merge step when it takes a `module-first` note out;
   - E8, complete: the warning can also name a description (a part stated where it was any value) and a change
     only inside kinds that change member by member; 17 of the proof's 150 changes;
   - E15, complete: anyone who can comment on the pull request, a job's session too, can write a pass for any
     head, and a foreign comment that only begins with the mark is read first and never rewritten;
   - point 8's line, in full: such a job can then add a commit that changes no running code; `ready` writes
     "none", the check passes and the module merges with those tests failing; a later job's tests or a walk find
     it;
   - N20, complete: also, for such a pull request, `ready` can write "none" over a fail at the same head where
     the base moved;
   - add: the old store's R2 bucket (`p4-state-store`) stays, unused; nothing in the build deletes it;
   - add: the old store's program is removed from the repository while civicsmith runs on the deployed copy
     until its move (E3's remainder);
   - add: hand-written copies kept only inside an old uses file are dropped at that module's next merge; whether
     civicsmith has any is checked at its move, before the fill (merge new 6);
   - add: a draft's check passes at once and a failed run sets the pull request back to draft, as on main;
     GitHub merges no draft; the order of the two events the tool sends GitHub is not measured (jobs new 6);
   - add, as OPEN WITH HIM (a choice, PROCESS recommends holding it): under the stop a pull request that is not
     a job's still lands, ARCH's own change to the product's code among them (merge new 4);
   - the list is put to him on his standing page; his questions on four of them (15 December, typed in PROCESS
     #95's session, unmarked, exactly): "10. What is the justification for ARCH rerunning tests?
     11. Why does process4 repo contain references to CivicSmith?
     12. Which file is out to date?
     14. Why is this addition notified?" (the numbers are his page's: 10 is N20, 11 is N34, 12 is E53, 14 is E8).
     Record them under the list as asked and answered by PROCESS, not as decisions; N34 is fixed after his
     question.
6. The register's suite counts: fast 592, notice proof 11, store 101.

## Report
As the round 4 texts brief says, plus: the doc check's last line against `origin/main`; for each home you
shortened, what moved where; anything a home could not hold.
