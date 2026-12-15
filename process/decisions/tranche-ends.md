### Subject: A tranche ends: clean, merged with its flaws named, or dropped

**The rule as it now stands.**

1. **Clean.** A tranche ends when its rounds' partial walks, internal and external, come clean, each scoped by ARCH to the
   areas that round changed. Those walks are what shows the journeys named for the tranche complete; no end-of-tranche sweep
   is added. A full external walk is opt-in, made only on the owner's request (design part 3, sections 3 and 5).
2. **Merged with its flaws named.** A tranche that does not come clean goes on in rounds until the owner says; he then
   chooses between merging it with its flaws named, its flaws becoming work in the next tranche, and dropping it. The
   process neither forces nor forbids a release from a flaws-named tranche: whether anything is released is his judgement,
   governed by his release approval and a confirmed install and update (part 3, sections 5–6). Process4 is a
   software-development process, not the product, and leaves the balance of time, resources and quality to him.
3. **Dropped.** A dropped tranche is carried out as the tranche's merge into main run the other way. ARCH runs `p4 drop
   --tranche <name>`, which puts back on the tranche branch main's version of every module code and test file the tranche
   changed, and nothing else: requirements files, the module list, the process's named files, the decision records and the
   lanes' folders stay. That pull request runs none of the tests, as none runs on the tranche's own pull request into main,
   and only when every file it changes is main's own. Its pull request also marks unmet each requirement the tranche had marked met that main does
   not hold as met. ARCH merges it with `merge`; its recording undoes the tranche's conversions, reopens the flaws it fixed,
   closes its jobs, and deletes its notices and merge rows; `merge` prints the pull requests the drop closed, and
   ARCH closes each with `p4 close`. No notice is sent and no test runs (the design of 14 December,
   section 3, and his point 8 of 14 December; design part 3, section 5; part 2, section 9; build text 1, section 5, step 4; build text 1b,
   command 26; ARCH's starting text).

Why: the walks already show the journeys complete; the earlier reading that no release could follow until a later tranche
ended clean was withdrawn; and the design named dropping but gave no way to carry it out: when the owner dropped
civicsmith's tranche t1 ("Decision: drop
tranche t1. The refactor starts from main's code as it is; keep the requirements, the module list, the decision records
and the lanes' design work.", typed in civicsmith's coordinator session, 24 Nov), a restoring pull request ran every module
it touched whole. The drop was option C of three (A no change, each module's next job restores its own files; B the owner
merges a restoring pull request past the required run; C a drop is the tranche's merge run the other way). Researched in
`process/research/dropped-tranche-24nov.md`.

**The owner's words.** On how a tranche ends: "Decision: make no changes to the testing policy we've defined and confirmed ad nausium." — 20 November 2026.
On the balance the process must leave him (conversation,
20 November 2026): "The development of large workflows like civicsmith is a process of
balancing 3 things: time, resources, and quality. ... I have no intention to ever ship a
product with known flaws. But what we've designed here isn't a product, it's a software
development process. That process, by necessity, must have the real world flexibility to
create the proper balance that the product requires." Confirming the reading restated on
the review page's item-3 thread: "Decision" — 20 November 2026.
On a dropped tranche: "Decision: C, as recommended" — 24 November 2026 (a comment on his standing page, on option C).
