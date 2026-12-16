# The start reads grew past a product's budgets (16 December 2026)

Research by PROCESS #97 and three workers, on the owner's direction of 16 December, typed in PROCESS #97's session:
"Spawn workers to research which of the governed files have grown since the last few process versions. We need to
understand what's changed, investigate whether the changes we folded or appended, and look for solutions that bring down
the numbers to fit within existing budgets. This is necessary in order for civicsmith to not just move to the latest
process version but to operate properly, efficiently, and productively using that process."

Nothing here is a decision. The clone was shallow (main from 88f4469, 12 December), so nothing before that was measured.

## 1. The fault

civicsmith moved from 65aecc0 to f597cc7 on 15 December; its store was filled on 16 December (01:39Z). Its pull request
2550 (process.json to ac813b6) fails the required check `module-tests` at the discipline gate's `sizes --strict`: "OVER
root: 93393 of 87446", "OVER lane: 131480 of 127860" (the lane's 114,544 process bytes and 16,936 product bytes).
Coordinator 150,554 of 151,653; arch 138,732 of 144,487. Every ready pull request into its tranche fails the same way.

## 2. What grew (measured)

Start-read bytes of the process share, 65aecc0 then ac813b6 (f597cc7 is the same): root 79,563 to 93,393; lane 103,065 to
114,544; coordinator 132,020 to 145,415; arch 120,147 to 125,597; job 118,246 to 110,775.

- `build/05-the-records-and-following.md`, 12,749 to 25,591, in pull request 883 (which carried 880). Sections 1 to 8
  were folded and shrank by 2,028. Sections 9 to 12 (the store's tables 6,160; a merge recorded 2,863; notice rows, a
  check session, two cells 2,378; the fill 3,469) were appended, 14,870 bytes, and grew in each audit round.
- `design/06d-changing-the-process.md`, 5,683 to 7,130, in pull request 875: section 9 (the sequence of a process change,
  1,659 bytes) appended; it restates parts of section 7.
- Every other file in the four sets was folded and shrank or stood still. Without build 5's growth all four roles would
  be within civicsmith's budgets.

## 3. Why the gates let it happen (measured)

- Process4's own gate: `doc check --strict --base` calls a section absent at the base a new home and allows it, its bytes
  counted only against the budgets. Process4's budgets had about 15,000 bytes of headroom (raised 7 December); they
  absorbed it. A product's copy of the budgets is not changed by a version move: civicsmith's headroom was about 7,900.
- A product's check: `sizes --strict` measures the process texts of the tool's own copy, fetched at the commit the BASE's
  process.json names, and reads the budgets and product files from the pull request's checkout. So the move to f597cc7 was
  judged with 65aecc0's texts and passed; the lock began at its merge. No text tells ARCH to compare a target version's
  sets with the product's budgets before a move.
- So a slimmer later version cannot free the product alone: any pull request is judged against f597cc7's texts. The one
  clean way out the code allows is a pull request that changes only the product's budgets (root at least 93,393, lane at
  least 131,480), which passes its own check; the owner merges it. Reproduced with a scratch product.

## 4. Who acts on the appended text (judged from the starting texts)

Sections 9 to 11 of build 5 are the store's and the tool's internals behind ARCH's commands; ROOT, a lane and the
coordinator act on nothing in them. Section 12 (the fill) is ARCH's once-per-product act, with a tail (739 bytes) that is
PROCESS's; its one sentence for ROOT is whole in `root.md` rule 2. Design 06d section 9 is PROCESS's alone.

## 5. Ways to bring the numbers down (bytes measured; risk judged)

A. Split build 5: sections 9 to 11 to a new file ARCH reads at start, section 12 to a new file ARCH reads before a fill
(a reference). With two folds (section 1's retry sentence, 253, restating design 4 section 4; section 10's request, 691,
restating the store's interface file): root 78,270, lane 99,421, coordinator 130,292, arch about 121,200 plus a new file's
header. Section numbers stay. Folding alone, without the split, leaves root 2,365 over.

B. Reading sets, a file moved to a role's reference list (read before the act that needs it): a lane's design 07b
(10,661; only the onboarding lane acts on its section 4) and 06e (3,755; the onboarding lane); ROOT's design 06d (7,130;
its one act there, the version move, is in `root.md` rule 5 and design 4c).

C. Text folds in the design: 06d section 9 and the rules bullet to a home only PROCESS reads (about 2,900 for the
coordinator); the three PROCESS-only bullets of design 4 section 11 (1,054); two leftovers of the issue-and-comment
design in design 4 section 4 (429).

D. Larger, not needed now: the coordinator's 06b and 04c to reference; design 2 section 7 (the notice, 10,990) to a file
the coordinator skips; design 4 section 10's scheduled stop cut to the rule.

A and B together (about): root 71,100; lane 85,000; coordinator 130,300; arch 121,600.

## 6. Found in passing

- `starting_texts/coordinator.md` rule 6 and design 4 section 4's table still say the stop record names the account;
  build 5's form dropped it.
- `starting_texts/arch.md` names "06e- (the fill)" as read before the act; arch's `reference` list omits it.
- So this cannot recur, three places a guard could live: a step of the move (ARCH runs the target version's `sizes
  --strict` in the product first); the check measuring the head-named version on a move; Process4's own check refusing a
  change that takes a role's set past a recorded product allowance. None is proposed here.

## 7. The fold map (a fourth worker, on the owner's second direction)

The owner, 16 December, in PROCESS #97's session: "While we're making these changes, we should also be looking at how to
fold as much of this new text into their proper places and minimize what's appended and new sections added unnecessarily."

Measured constraints: the gate refuses growth of any existing home, so a passage cannot be folded into a home unless that
home shrinks by as much; a whole section moved to another file of the same text keeps its key and is charged nothing. So
the moves the gate allows are deleting a restatement and moving a section whole. `build/05c-the-means.md` is in no start
set; `design/06c-the-tool.md` is only PROCESS's reference. No new file is needed.

Build 5 (bytes measured, verdicts judged). Deleted as restating an existing home, 6,381 of sections 9 to 12 and 253 of
section 1: section 9's opening (501), its "Written by" column (1,284; build 1b's commands), the rules inside its cells
(518; design 4 section 10, build 1b), "Calculated when read" (550); section 10's request (691), who is told (426), a full
round (119), the opening (122); section 11's 514; section 12's once-for-each-product (123), the list of refused commands
(520), the bring-up sentence (185), "No notice is carried" (88), the deploy tail (740; the decision record and 06e).
Kept, 8,489, moved whole with their numbers to 05c as ARCH's reference: what one row is and what deletes it (3,307), the
order of a merge's step, the tranche's merge and drop, the notice row and check session, the two cells, and of the fill:
what it refuses, a record written before it, the earlier store's move, what it writes.

Design 06d. Section 9: its restatement of section 7's "his line" (135) and of the audit (363; PROCESS's rule 3, the audit
brief) deleted; section 7's "His decision on a process change" bullet (356) folded into it; the section, 1,517, moved
whole to 06c. Section 7's other PROCESS-only bullets (the rules 1,241; "No change" 311; verification 308) can go to 06c
as a new section there. What ROOT, ARCH and the coordinator act on stays: the version move, the stop, how PROCESS is
started and found.

Start reads under the map, with a lane's 07b and 06e as references: root 74,395; lane about 85,000; coordinator 126,417;
arch 110,474 (05c a reference; 124,600 were it read at start); process 28,123.

To hold while building: keep the cap of 1.5 times the slot number and "a session that did not build the change" in a
governed home; `arch.md` names 05c in place of "06e- (the fill)" without growing; the "other sections" lines and the
indexes brought in step; the map not yet run through `doc check --base`.
