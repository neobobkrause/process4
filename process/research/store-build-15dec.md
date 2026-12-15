# Building the store and notice design: the description, his words, the plan (15 Dec 2026)

PROCESS #94's record. The change: the first build, as code, of the store and notice design, third iteration
(`to-the-rule-14dec/design-iteration-3.md`; his reference document `process/build-management-design.md`; decided 14
December, `process/decisions/store-notice-design.md`). It follows the sequence of design part 6, section 9.

## His words (typed in PROCESS #94's session, 15 December 2026, unmarked, exactly)

Opening the talk: "Let's talk about building the store and notice design". Then: "Show me the plan."

When PROCESS had called the steps of its own work "rounds": "I'm confused. Are you saying that the migration of the
data from the old store to the new store involves 7 rounds? What are these rounds? Like a round that create module
jobs? If so, that's a crazy amount of work!"

On hearing that the code of the third iteration is not built: "I thought that you already built the code. Are you
saying that you haven't?"

On what is built: "We've gone through an extensive iterative design process to finalize a load-bearing build
management system design. This is what you're going to build, correct?"

On the weight, when PROCESS had suggested no further design step and an audit: "The design has already been finished -
included being audited. So neither are needed again." When PROCESS had said the audit it meant is of the built code,
not of the design: "What code do you want the audit? The code you're about to build?" Then: "Yes, audit the code
you're about to build. Iterate over the audit results until you have a load-bearing version that passes all tests."

## The description PROCESS gave him

Of his words above, "This is what you're going to build, correct?" was answered yes by PROCESS, and his words on the
weight followed; the bullets beyond what is built (the first) are PROCESS's plan, which he did not answer point by point.

- What is built is his build management design: the reference document as it stands, with the third iteration.
  Exactly that and nothing else. Where the build meets something the design did not foresee, it comes to him.
- It is the first build of that design. Merged and running today: the store keeps no log (pull request 846); the
  switch for rounds that send no notices (855). Built on 14 December to the earlier design and never merged: drafts
  844, 845, 847, 848 and the branch `work/to-the-rule-14dec`; two audits found them not to his rules.
- One change, on one branch, a draft until his line. Built beside what runs today; civicsmith stays on its present
  version and store throughout.
- The new store runs beside the old one. The old one is not altered until civicsmith has moved off it, and is then
  deleted, as the design says.
- From main, borrowing what the audits said was done right in the drafts.
- civicsmith's part is one act: the fill, once, with development stopped, on his instruction to its coordinator.
  Nothing changes for civicsmith when the build merges.

**The weight:** no further design step (full path: no); an audit of the built code by a worker who has not seen the
build (audit: yes), repeated until the build holds and every test passes.

## The steps of PROCESS's own work (not rounds of a product)

0. Measure what the design lists as not known: a check session's start; a merge's working-out of the changed modules'
   rows; the fill's reading of all modules; deleting a large store.
1. The new store: its tables and the one step that records a merge.
2. The tool on the new store: push, test, merge, close, handing out work; who is told checked against the 150
   recorded changes.
3. The told path: the check session and its starting text, the full round, purposes that send no notices.
4. A tranche's opening, its end and a drop; a version move.
5. The fill; removing what the design lists as removed.
6. The build texts and starting texts brought to the built code.
7. A whole run on a trial product: a small tranche from opening to end, a drop and a fill among it.

## Told to him, and open

- His approvals name one service PROCESS may deploy, `p4-state`. A second service beside it is not named. PROCESS
  leans to a second service, which leaves civicsmith's store untouched; that needs his approvals to name it when the
  time comes. Not yet answered.
- The measurements at civicsmith's real size need civicsmith's code; PROCESS does not act on its repository.
- Put to him after the first audit of the built code, each not yet answered:
  - The new store's service name: his approvals name only `p4-state`.
  - How the old store is deleted, the fill's last step: no route deletes a product's storage.
  - The one "to be safe" telling kept, for a measured out-of-memory failure.
  - His hold on a named merge (the `held-merge` note), kept as on main.
  - The panel's lapse tile (his decision of 4 December on its count), gone from the built dashboard.
  - Who fills a new product's store, given his decision that the bring-up step is ROOT's.
