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

## Area 1 — Store/service durability & reducer
- R1.1 A redeploy preserves the Durable Object's SQLite data. **MET** (worker.js).
- R1.2 Each message is safe to receive twice, judged at the row it changes (the store keeps no log; design part 6 §5).
  **GAP(M)** — as built, the check for a repeated message reads the log (dedup by kind+body+actor); the store plan
  (`process/research/store-cleanup-13dec/20-the-plan-to-the-rule.md`, step 2) moves it to the row.
- R1.3 The store's tables are the record; a row is deleted when nothing refers to it; the store keeps no log and is not
  backed up: a lost store is refilled from GitHub and from the code (design part 6 §5, 14 Dec). **GAP(M)** — as built the
  store keeps an event log, past versions of records and rows nothing refers to; the store plan, steps 1 to 4, removes them.

## Area 2 — Import / bring-up
- R2.1 A documented bring-up leaves dashboard/next/statuses/anomalies/brief correct, or enumerates the companion feeds required.
  **PARTIAL** — `import` carries only the facts GitHub holds (modules, job lifecycle, the eight records). The charter, the build
  plan and the session facts are **store-only** concepts GitHub never held, so import cannot carry them; they are re-established
  after a bring-up by ARCH (`plan set`/`charter set`/`sessions --from`, ARCH rule 5) — the documented re-set path (see the
  bring-up checklist below). **Test:** views.test "R2.1/R6.3/R9.1 bring-up round-trip" (a bare import is honest-but-degraded;
  the re-set makes plan/charter/roles correct and quiets the anomalies) (#49).
- R2.2 Import is re-runnable/idempotent. **MET** (migrate). Test: migrate tests. Its 409 message names `reconcile`, which
  goes with the store's log (store plan).
- R2.3 Import preserves time order; resilient to a writer key (no import key). **MET** — the writer-key 403 fallback (resend
  without `at`) is on main (PR 566).
- R2.4 After import, anomalies must not report pre-import history the import can't resolve. **GAP(M)** — no import boundary;
  `merged_not_archived` fires for every historical job (no `session.archived` fed). Mitigated once `sessions --from` runs.

## Area 3 — Backend cut-over
- R3.1 A documented procedure moves all of a product's sessions to one backend safely (no split-brain; watcher
  wake-consistency). **PARTIAL** — the bring-up/cut-over checklist is below; a fuller fold into a build text is for #48. Backend
  is per-session from `process.json`, so a partial move is a split-brain: every session must reach the version that names the
  one backend before development resumes.

## Area 4 — Dashboard view correctness
- R4.1 Never show the process working while a stop stands. **MET** — the dashboard threads the stop record into the derived
  views: no `next` module, no stuck-job anomaly under a halt (PR 569; deployed; verified on the live store). **Test:** views.test
  "dashboard R4.1".
- R4.2 The slot number comes from the standing-notes record. **MET** (PR 568). Test: views.test.
- R4.3 Every field reflects true store state. **MET** — the dashboard carries a `feeds` indicator (plan/charter/roles fed?), so
  the panel shows "not fed yet — ARCH runs `plan set` / `sessions --from`" when the store has events but a store-only feed is
  absent, distinct from a genuinely empty store (#48). **Test:** views.test "dashboard R4.3", panel.test (not-fed-yet vs fresh).
- R4.4 Counts reflect the current round. **MET** — the "this round" counts are scoped to the round boundary when the round
  record marks it (`round.since`), window 'round'; where it does not, the store cannot attribute a job to a round, so the tile
  reads "Overall / to date" (window 'overall') rather than claim "this round" over whole-log totals — honest either way (#48).
  **Test:** views.test "dashboard R4.4", panel.test (round-tile label). The store has no round of its own (a job carries no
  round number), so the round boundary comes from the round record ARCH now stamps with `round open` (command 13; the owner's
  Decision B, 2 Dec): it stamps `round.since`, making the counts exact; where a round was not opened by the tool the honest
  degradation above holds. **Test:** nextjob-service.test (round open stamps since).
- R4.5 Job status honest under a stop. **MET** — under a stop no job is "working"; the open-jobs bar reads "held (stopped)" with
  the muted colour, never an active working segment (PR 571, panel.mjs). **Test:** panel.test (halted bar).

## Area 5 — Control panel (configure, not just monitor)
- R5.1 Run-status control: halt and resume. **MET** — halt and a resume/lift control are both offered (surface-and-type); the
  halted strip carries the lift button and the composed "lift the stop" instruction (PR 571, panel.mjs). **Test:** panel.test
  (halted resume control). A *scheduled* stop keyed to a boundary is built: the `stop-after-round` note (the owner's Decision B,
  2 Dec), armed by `round open`/`next-job`, and the `stop-after-purpose` note (the owner's "Decision: add stop-at-end-of-purpose",
  3 Dec, dd3), armed when the plan advances past the current purpose (`plan advance` writes the `stop` and does not advance) — both
  the owner's own stop at a boundary, not a new gate (design part 4 §10; build text 5 §3). **Test:** nextjob-service.test (round
  open / next-job arm the round-stop), charter.test (plan advance arms the purpose-stop), panel.test (stop checkboxes / clear),
  panel-oneclick.test (stop checkbox send), views.test (dashboard surfaces round_stop / purpose_stop). The true one-click switch is
  **built and activated** (#51) and surfaced as **one-click controls** (#52, the owner's "Decision: yes", 3 Dec): the scheduled
  stop is a pair of compact **checkboxes by the run status — stop at the end of *this* round, or *this* purpose** (the arbitrary
  round-N input dropped, the owner's 3 Dec call), and they and halt/lift/slot carry an owner-authenticated "Send as my instruction" button (the owner's
  "Decision: B, authenticate", 3 Dec, dd3). Honoured by the governance (CLAUDE.md: an authenticated action on his own owner-only
  pages is his typed word, PR 588) and the coordinator starting text (declare the `user`/`comments` capabilities; read the panel's
  comments on refresh; write the note on an owner-authored control comment, never a session's). Proven by two rehearsals (a stand-in
  honoured his authenticated panel comment and refused a relayed instruction). Reaches a product on its version move. A control the owner sends
to Claude now **wakes the coordinator at once** (his "Decision: build the instant-wake (sendToClaude) fix", 3 Dec, #53): the
one-click send uses `sendToClaude` (posts his comment and wakes the coordinator, which keeps the panel watched so the wake lands),
with the no-wake `create` the fallback, read on the next refresh. This closes a stopped-state gap measured on civicsmith — while
development is stopped the coordinator held no poll, so "Lift the stop" (the control used only while stopped) sat unseen until
something else woke it. **Test:** panel-oneclick.test (sendToClaude used when Claude is reachable; the claude_unavailable fall-back
to create). Design part 4 §10 / part 7; starting_texts/coordinator.md (keep the panel watched so the sent control wakes you).
- R5.2 Purpose/focus management. **MET** — a dedicated **Purpose plan** card (separate from the per-round stop, since a purpose is
  a phase, not a round) shows the current purpose and the queued-next ones with reorder arrows, a **"+ Add a purpose"** control and
  click-a-card-to-revise. Add and revise take the owner's **intent** in plain words and send it (one-click authenticated, or
  surface-and-type); the coordinator drafts the precise, unambiguous name/focus/completion condition that meet his intent and the
  process4 requirements (a condition ARCH can judge met), proposes it, and sets it on his approval, passing it to ARCH (#52, the
  owner's "Decision: yes", 3 Dec: "the coordinator should propose text for these fields that meet the intent and requirements";
  design part 4 §10; starting_texts/coordinator.md). Reorder stays surface-and-type. **Test:** panel-oneclick.test (add-a-purpose
  intent; revise-a-purpose-by-intent card). The owner (3 Dec) flagged that "Round purpose & focus" read as per-round; #52 renamed it
  the Purpose plan, split it from the stop control, and put the explainer behind a collapsible "How this works".
- R5.3 Slot-max control. **MET** — clicking the monitor **Job slots** tile opens a change dialog that composes the slot instruction
  from the product and the number and sends it (one-click authenticated, or surface-and-type) (#52; PR 571, panel.mjs). **Test:**
  panel.test (slot dialog), panel-oneclick.test (slot dialog send). The **Open jobs** and **Anomalies** tiles likewise drill down
  on click — Open jobs lists each job with its status (from the merge-queue view), Anomalies shows what the records flag — so the
  tiles carry the detail and the panel stays compact (#52).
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

## Area 6 — Build plan of purposes / gating
- R6.1 The plan holds ordered purposes each with a completion condition; the tool advances only when met; next-job/merge
  respect the current purpose. **MET service-side** (reducer, views, commands; tested). The merge gate never filters by purpose
  (by design); the GitHub-backend next-job has no plan gating (service backend only).
- R6.2 The build-plan/charter commands are reachable by a running role. **MET** — ARCH's starting text names `charter set`,
  `plan set`, `plan advance`, `scope widen` and `sessions`, and rule 5 instructs it to set and advance the plan (PR 569). This
  closes the orphaned-command gap that left the owner's purpose plan unsettable.
- R6.3 Plan/charter survives import/cut-over. **MET by the re-set path** — store-only, not carried by import (R2.1);
  after a fresh bring-up ARCH re-sets them (rule 5). **Test:**
  views.test "R2.1/R6.3/R9.1 bring-up round-trip" (the plan/charter re-set path) (#49).

## Area 7 — Conversion/completion confirmation
- R7.1 Converted-state is reliable, including after a drop. **MET** — the GitHub path (drop/converted + merge-gate-uses-source
  fixed) and now the service path too: a drop pull request's merge mirrors a `tranche.dropped` event (jobevents `sendTrancheDropped`,
  `merge`), and the reducer reverts converted-state to only conversions merged since the drop (`converted_at > dropAt`), mirroring
  the GitHub rule (round.mjs hasConverted). Merged to main (PR 578); import/reconcile already fold the correct post-drop state.
  The **live worker deploy is deferred** — the store-deploy grant is PR 572, pending the owner's merge; it reaches a product on
  its version move + that deploy. **Test:** views.test "R7.1" (reducer revert), merge-gate-service.test "R7.1" (the mirror). (#49)
- R7.2 The completion condition gates advancement and is confirmable. **MET by design** — the owner decided ARCH's judgment is
  sufficient ("Decision: ARCH's judgment is sufficient", 3 Dec): the condition is ARCH's to determine and `plan advance` is the
  tool's computation on that determination, not an automatic gate (design part, build-plan-of-purposes entry, dd1). An automatic
  "every module converted" signal would be a new gate (rule 2) and is not wanted. (#49)

## Area 8 — Product test-efficiency (the refactoring-round benefits)
- R8.1 All tests in the tested modules run. **MET** (scope; tested).
- R8.2 Only tests related to the last changes run (the seven steps). **MET** (scope; tested per step).
- R8.3 Passed tests are not re-run (the test record is reused across heads). **MET** (testrun, testrecord; tested).
- R8.4 Jobs merge in an order that minimizes retesting. **PARTIAL GAP(M)** — provider-dependency holds + FIFO ready order; no
  computed retest-minimizing order, and nothing confirms the retest reduction. The owner wants this measured at the refactor
  round. (#48)

## Area 9 — Roles / sessions feed
- R9.1 A defined role runs `sessions --from` so roles + open_no_session/merged_not_archived populate. **MET** — ARCH owns the
  feed (its starting text names `sessions`; rule 5 instructs it to feed the listing, PR 569). The session facts are store-only
  (not carried by import); ARCH feeds them after a bring-up and as it manages sessions.

## Area 10 — Dead/unreachable machinery
- R10.1 Every view branch has a producer. **MET** — the owner's "Decision: Reuse the proven picker over the store records"
  (3 Dec): the never-produced work-selection kinds (`work.waiting`/`work.offered`/`work.taken`/`merge.refused`) and the state
  they fed (`waiting`/`offered`/`refusals`) are removed, and the service `next()` view no longer reads them (it names only the
  conversions the store can see; the tool picks converted-module work). `notice.arrived`/`notify.done` are KEPT — they feed a
  job's `notice_at`/`notify_done`, which the owed and merge-queue views read (used in tracking, so not dead by the owner's own
  R10.1 condition). REDUCER_VERSION 5→6 (refold; the removed kinds were never produced, so the refold's meaning is unchanged).
  **Test:** nextjob-service.test (the real picker, conversion + refactor + charter-hold), views.test "next". (#50)
- R10.2 The two scope systems are reconciled. **MET** — the round-record scope stays the one scope axis (scopeOf → workOf); the
  current purpose's charter is an orthogonal kind-filter on top (conversions-only/first-n), not a second scope. The service
  next-job runs the same records-reading selector (chooseNext/workOf) the GitHub path uses, so one selector reads one scope
  representation on both backends. This also makes **refactor and default rounds work on the service backend** (previously the
  store's own `next()` drove conversion rounds only — a converted module's unmet requirements and flaws need the repo). (#50)

## Area 11 — Requirement-encoding test coverage
- R11.1 Requirements are encoded as tests on the real paths. **PARTIAL** — covered: gating, scope, test-record, drop/converted,
  the dashboard stop/slot reads (R4.1/R4.2), the feeds "not fed yet" signal (R4.3), the round-window counts (R4.4), the
  panel's halted bar / resume / slot controls (R4.5/R5.1/R5.3, panel.test), the round-open boundary and the scheduled round-stop
  arming (nextjob-service.test), the records-check gate's verdict (selftest.test), the service-path drop revert + its mirror
  (R7.1, views.test + merge-gate-service.test), the import→re-set bring-up round-trip (R2.1/R6.3/R9.1, views.test), and the
  service-backend picker across a conversion round, a refactor round, a flaw from the waiting-work record and a charter-hold
  (R10.1/R10.2, nextjob-service.test). Missing: the configure-half client JS (needs a DOM), the retest-order measure. (#50)

## The bring-up / cut-over checklist (R2.1, R3.1, R6.3, R9.1)
When a product moves onto the state service, or re-imports, or cuts its sessions over to one backend:
1. **One backend.** Every session must reach the version of `process.json` that names the one backend before development
   resumes; a partial move is a split-brain (the backend is per-session). The version move (design part 6 §7) brings each
   session onto it; the watcher takes over only after two missed hourly wakes (part 4 §6), so a brief cut-over does not trip it.
2. **Import.** ROOT runs `state import` (re-runnable); it carries the modules, the job lifecycle and the eight GitHub records.
3. **Re-set the store-only facts.** The charter, the build plan of purposes and the session facts are store-only — import does
   not carry them. ARCH sets the plan and charter (`plan set`/`charter set`) and feeds the session listing (`sessions --from`);
   until it does, the dashboard's plan/focus/roles read empty and the anomalies are noisy (not a fault — not yet fed).
4. **Verify on the real path.** Read the live dashboard and confirm running/stop, slots, plan, focus and roles are correct
   before lifting any stop.
