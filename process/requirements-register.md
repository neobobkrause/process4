# Process4 requirements register

PROCESS keeps this register (the owner's "Decision: enact option B", 2 December 2026). It states, per area, what Process4
must guarantee, with the current verification status of each requirement. It is the discipline's first part (design part 6
§7): Process4 applies its own rigor to itself, so a change is verified against the relevant requirements on the real paths,
and each requirement carries a test where one is feasible. The register is a PROCESS reference, read on demand (design part 5
§3), not one of the governing documents a role follows; PROCESS keeps it current like the design, in the same step as each
change. It is not a new gate on product work (rule 2): it is how a change to Process4 is checked.

The catch-up audit that opened it is `process/research/verification-discipline-02dec.md` (the evidence, by file:line).
Status: **MET** / **GAP** / **PARTIAL**, with severity **H/M/L** for what is not met. "Test" names the requirement-encoding
test where one exists.

## Area 1 — Store durability
- R1.1 A redeploy preserves the store's SQLite data; the store keeps no log: its tables are the record and a change replaces
  the row (the design of 14 December, section 2). **Not verified** — built on the branch of 15 December; never deployed (service/STORE-API.md).
- R1.2 A repeat of a message changes nothing; it is known by the row it would change (design section 4). **built on the branch of 15 December**; tested by
  the store's suite (service/test/store-*.test.mjs) and tool/test/whole-run.test.mjs ("R33: the same merge run twice records
  once"); not run on a product.
- R1.3 Nothing is kept against the store's loss; what it holds of the code is worked out again from the code (the owner's
  decisions in `store-use.md`). The re-reading is `rows reread`: **built on the branch of 15 December**; tested by tool/test/build-tranche.test.mjs and tool/test/whole-run.test.mjs (the `rows reread` step);
  not run on a product.

## Area 2 — Bring-up: the fill
- R2.1 The store is filled before any role reads the build's state from it, by ARCH's `fill` (for a move, with the stop
  standing; design part 6 §8; the design of 14 December, section 6): modules, the open tranche's conversion merges, open jobs with their work and branch rows, uses and
  interface rows, requirement rows, flaws, records, round, purposes, and the slots and stop where none is held, the commit the rows describe set last.
  **built on the branch of 15 December**; tested by tool/test/build-fill.test.mjs and tool/test/whole-run.test.mjs (the fill of a product with no old store, and of one with an
  old store's export); step 4 is not the tool's: the new store is deployed under `p4-state` and the old store's data is
  dropped by PROCESS's later deploy, on the owner's instruction (his answers of 15 December); not run on a product.
- R2.2 The fill is refused on a store that holds rows, and the build's commands (`round open`, `scope widen`, `state write
  round`, `plan set`, `plan advance`, `merge`, `rows reread`) before it (build text 5 §12). **built on the branch of 15 December**;
  tested by tool/test/whole-run.test.mjs (a second fill refused) and tool/test/build-fill.test.mjs ("point 7"); not run on a product.
- R2.3 No time is kept as order, so nothing carried needs its past times (design section 7). By design.
- R2.4 The fill carries no history of ended jobs or sessions, so no view can report one as a lapse. By design; the anomaly
  views are not built.

## Area 3 — Moving to the new store
- R3.1 All of a product's sessions move to the new store together: the fill runs with the stop standing and no session of
  the product working, and every session reaches the version naming the new store before the stop is lifted (design part 6
  §8). **Not verified.**

## Area 4 — Dashboard view correctness
- R4.1 Never show the process working while a stop stands. **built on the branch of 15 December** (GET /dashboard); the
  stop's refusals tested by tool/test/whole-run.test.mjs ("R26"); the dashboard under a stop not by a named test.
- R4.2 The slot number comes from the store's settings. **built on the branch of 15 December**; tested by tool/test/build-records.test.mjs (a slot-number
  note goes to the store); not run on a product.
- R4.3 Every field reflects true store state: the dashboard is calculated from the rows when read and stores nothing.
  **built on the branch of 15 December**; tested by tool/test/build-views.test.mjs; not run on a product.
- R4.4 Counts reflect the current round: each merge row carries its round; the merged count counts job merges only. **built on the branch of 15 December**; not
  verified by a named test; not run on a product.
- R4.5 Job status honest under a stop. **Not verified** on the new store (panel.mjs unchanged; its own tests are of the old
  data).

## Area 5 — Control panel (configure, not just monitor)
- R5.1 Run-status control: halt and resume, and the scheduled stop at a round's end (the owner's "Decision: B now, then a
  true one-click switch as part of the configure-half design", 2 Dec) or at the end of a named purpose ("Decision: add
  stop-at-end-of-purpose", 3 Dec), one-click on his own page ("Decision: B, authenticate", 3 Dec; "Decision: yes", 3 Dec),
  waking the coordinator at once ("Decision: build the instant-wake (sendToClaude) fix", 3 Dec). The panel's controls are
  unchanged (panel.test, panel-oneclick.test); the scheduled stop is armed by `round open` and, for the purpose named, by
  `plan advance`, on the store: **built on the branch of 15 December**; tested by tool/test/build-controls.test.mjs, build-records.test.mjs and
  service/test/store-rulings.test.mjs ("audit 92"); not run on a product.
- R5.2 Purpose/focus management. **MET** — a dedicated **Purpose plan** card (separate from the per-round stop, since a purpose is
  a phase, not a round) shows the current purpose and the queued-next ones with reorder arrows, a **"+ Add a purpose"** control and
  click-a-card-to-revise. Add and revise take the owner's **intent** in plain words and send it (one-click authenticated, or
  surface-and-type); the coordinator drafts the precise, unambiguous name/focus/completion condition that meet his intent and the
  process4 requirements (a condition ARCH can judge met), proposes it, and sets it on his approval, passing it to ARCH (#52, the
  owner's "Decision: yes", 3 Dec: "the coordinator should propose text for these fields that meet the intent and requirements";
  design part 4 §10; starting_texts/coordinator.md). Reorder stays surface-and-type. **Test:** panel-oneclick.test (add-a-purpose
  intent; revise-a-purpose-by-intent card). The owner (3 Dec) flagged that "Round purpose & focus" read as per-round; #52 renamed it
  the Purpose plan, split it from the stop control, and put the explainer behind a collapsible "How this works".
- R5.3 Slot-max control. The panel's slot dialog is unchanged (panel.test, panel-oneclick.test); the number is set only by
  the coordinator's slot-number note on his word, and `slots` only reads it: **built on the branch of 15 December**; tested by
  tool/test/build-records.test.mjs and build-controls.test.mjs ("audit 42, 58"); not run on a product. The panel has no
  anomaly tile (his decision of 4 December on it is with him).
- R5.4 Controls are surface-and-type (a click can't change development; it shows the words to type). **MET** (panel.mjs).
- R5.5 The configure-half behaviour is tested. **MET** (#51, extended #52) — `tool/test/panel-oneclick.test.mjs` drives the real page
  in Chromium (Playwright, resolved through the global require and **self-skipping** when no browser is present, so the required
  `tool-tests` run stays green) and checks the one-click send on every control: it reveals only for the signed-in owner with the
  `comments` capability, posts the exact composed instruction (via `sendToClaude` when Claude is reachable — which also wakes the
  coordinator — else the no-wake `comments.create`), confirms, and otherwise (no runtime /
  non-owner / null capability / declined consent) falls back to surface-and-type. #52 added the prominent direct tiles (slot,
  stop-after-a-round) and the Purpose-plan add/revise dialog (owner intent posted, not final field text). The build (the
  owner's "Decision: B, authenticate", 3 Dec, dd3; "Decision: yes" for the tiles, 3 Dec; `configure-half-03dec.md`): the
  `user`+`comments` capabilities carry the owner's authenticated comment to the coordinator, who writes the note or, for a purpose,
  drafts and proposes the wording. **Coordinator activation** (declare the capabilities, watch, act on the owner-authored comment)
  is in the coordinator starting text (#51 PR 589; #52 added the purpose-intent path; #53 added the instant-wake `sendToClaude`
  send and the continuous panel watch). **UNPROVEN** until live: that the owner's one-click `sendToClaude` wake actually lands on
  the running coordinator (to prove in a rehearsal, like part 3 §6), and that the checker accepts the coordinator's write when so
  woken. An earlier pass fixed a click-blocking modal-overlay bug the browser test caught (`[hidden]` now authoritative, panel.mjs).

## Area 6 — The purposes
- R6.1 The store holds the ordered purposes, each with its kind, focus, condition and whether it sends notices; `plan advance`
  moves on when ARCH judges the condition met; the plan and `open` respect the current purpose; a full round begins when a
  purpose that sends notices follows one that sent none. **built on the branch of 15 December**; tested by tool/test/build-controls.test.mjs, service/test/store-check.test.mjs
  and tool/test/whole-run.test.mjs ("§3 'A full round', R4"); not run on a product.
- R6.2 The purposes' commands are reachable by a running role: ARCH's starting text names `plan set`, `plan advance`,
  `scope widen` and `sessions`. **Met in the text.**
- R6.3 The purposes survive the move: ARCH enters them in the fill. **built on the branch of 15 December**; tested by tool/test/build-fill.test.mjs; not run
  on a product.

## Area 7 — Conversion/completion confirmation
- R7.1 Converted-state is reliable, including after a drop: the drop's merge marks unconverted each module a merge of the
  tranche converted (design section 3). **built on the branch of 15 December**; tested by tool/test/build-tranche.test.mjs and tool/test/whole-run.test.mjs ("R22, §3 'A drop'"); not run on a product.
- R7.2 The completion condition gates advancement and is confirmable. **MET by design** — the owner decided ARCH's judgment is
  sufficient ("Decision: ARCH's judgment is sufficient", 3 Dec): the condition is ARCH's to determine and `plan advance` is the
  tool's computation on that determination, not an automatic gate (design part, build-plan-of-purposes entry, dd1). An automatic
  "every module converted" signal would be a new gate (rule 2) and is not wanted. (#49)

## Area 8 — Product test-efficiency (the refactoring-round benefits)
- R8.1 All tests in the tested modules run. **MET** (scope; tested).
- R8.2 Only tests related to the last changes run: a told job's and a check session's related tests are found from the
  branch uses rows and the notice rows; where the reader cannot follow a call, by the import graph; for a told module with no uses rows at all, its whole tests.
  **built on the branch of 15 December**; tested by tool/test/build-jobs.test.mjs, build-check.test.mjs and tool/test/whole-run.test.mjs
  ("R25" steps), build-check.test.mjs ("audit 76") and build-jobs.test.mjs ("a told module with no uses rows") on small
  products; not run on a product. Picking the related tests is not proven at a real size.
- R8.3 A passed test is not re-run: a pass deletes the notice rows it covered; a push that changes only the process version
  carries the pass. **built on the branch of 15 December**; tested by tool/test/build-jobs.test.mjs; not run on a product.
- R8.4 Jobs merge in an order that minimizes retesting: ready jobs earliest in the order first, and a merge held while a job
  of a module it uses is open. **built on the branch of 15 December**; tested by tool/test/build-handout.test.mjs and build-merge.test.mjs. No computed
  retest-minimizing order; nothing confirms the retest reduction. **PARTIAL GAP(M)**.

## Area 9 — Roles / sessions
- R9.1 ARCH feeds the session listing with `sessions --from`, a walking session's role read from its title "<product> walk
  #<n>"; a check session is recorded by `check-text` and archived when
  dead (`sessions --archive`). **built on the branch of 15 December**; tested by tool/test/build-controls.test.mjs (a dead check session archived; "audit 38", a walking session
  by its title); not run on a product.

## Area 10 — One plan, read from the store
- R10.1 Every read has a reader and every row a deleter (the design of 14 December, section 2); one picker, nothing
  selecting work by events (the owner's "Decision: Reuse the proven picker over the store records", 3 Dec, its substance
  carried by the store's plan). **built on the branch of 15 December**; not verified as a whole.
- R10.2 One plan: `next-job` reads the store's plan alone, the scope and the current purpose within it. **built on the branch of 15 December**; tested by
  tool/test/build-handout.test.mjs; not run on a product.

## Area 11 — Requirement-encoding test coverage
- R11.1 Requirements are encoded as tests on the real paths. **PARTIAL** — the tool's fast suite (among it
  tool/test/whole-run.test.mjs: one product through three tranches and a second product's fill, through the real commands),
  the notice proof (its 150 changes through the store's own merge step on workerd) and the store's suite (service/test/store-*.test.mjs, store-rulings.test.mjs, store-rulings-2.test.mjs and store-rulings-3.test.mjs
  among them) name the requirement or the audit item each encodes, on workerd through Miniflare and real git: at the texts'
  check of 15 December the tool's fast suite ran 607 tests, all passing; the notice proof 11; the store's count is the
  self-test record's; Process4's own-repository
  commands by tool/test/own-commands.test.mjs. Requirements 30, 39 and 40 cannot be tested here; 17 (only ARCH merges) is
  held by the texts. No test has run on a product. Missing: the configure-half client JS (needs a DOM),
  the retest-order measure.

## The move to the new store (R2.1, R3.1, R6.3, R9.1)
The steps are the fill's, in design part 6 §8 (the design of 14 December, section 6); after it:
1. **Verify on the real path.** Read the dashboard and confirm running/stop, slots, purposes and roles are correct before
   lifting the stop.
