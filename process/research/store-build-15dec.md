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

All the bullets below are PROCESS's words: the first is PROCESS's answer to his question "This is what you're going to
build, correct?", the rest PROCESS's plan. He did not answer them point by point; his words on the weight followed.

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

## His answers to the nine points (15 December 2026, typed in PROCESS #95's session, exactly)

The nine points as PROCESS #95 put them, each with a recommendation (his standing page, entry "Nine points on the
store and notice build"): 1 the new store's service (recommended: his approvals name `p4-store` too); 2 deleting the
old store after civicsmith's move (PROCESS deletes the whole old `p4-state` service on his instruction); 3 the one
telling "to be safe" (keep); 4 his hold on one named merge (keep); 5 the panel's "something is off" tile (accept it
gone); 6 who fills a new product's store (ARCH, as its first act; ROOT sees it was done); 7 what his stop holds
(everything of the build; a pull request that is not part of the build still lands: a version move, a record of his
words); 8 a job whose tests failed and which then answers "nothing to change" (the design as written: no added
refusal); 9 who ends his "this module first" note (the store, in the step that records the merge).

His first message, unmarked: "Approvals

1. p4-state
2. as recommended
3. as recommended
4. explain clearly
5. as recommended
6. as recommended
7. as recommended
8. as recommended
9. as recommended"

After PROCESS explained point 4 (the stop halts everything; the hold is on one pull request, at his asking; the
design's list of a merge's refusals does not name it; keep it, recommended, or remove it): "decision: 4. as
recommended"

On point 1 PROCESS read "p4-state" as: no second service, the new store deployed under the existing name, inside
civicsmith's move; point 2 then becomes a later deploy of `p4-state` that drops the old store's data. Put to him to
confirm ("Is this what you meant by "p4-state": no second service, the new store deployed under the existing
`p4-state` name during civicsmith's move, and the old data dropped by a later deploy instead of deleting the
service?"), he answered, unmarked: "yes, deploy the new store under p4-state". No change to his approvals is then
needed for points 1 and 2. Not checked with Cloudflare: one service carrying the old data unused beside the new.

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
  - What his stop holds: on main, a job's opening and merge, administrative merges still landing; in the design of 14
    December, every pull request.
- Small stated departures PROCESS will put to him with the final plan: an older merge resent after its rows are deleted is
  refused, not answered; the records keep a version and refuse a write from an older copy; a constant with no stated type
  tells when its value changes (as on main); the platform's per-request logs are kept (as on main); the workflow file's
  comment on the suites is out of date (the file is not changed); the on-demand comparison of the store with GitHub is gone
  with what it compared; walks stay on GitHub as they are.
