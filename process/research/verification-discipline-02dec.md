# Process4 verification discipline (option B) + requirements register + catch-up audit (2 Dec 2026, PROCESS #46)

**The owner's concern (2 Dec):** too many Process4 requirements (dashboard, store, purposes/conditions, …) are not checked as
updates are made; he keeps catching gaps reactively, which erodes the trust needed to run civicsmith (large, production-quality)
on Process4. **He chose option B.** (He typed "Decide: option B" — MARKER NUANCE: his rule defines "Decision:"; #46 asked once
whether to record it as his marked Decision. Resolve before folding B into governing docs.)

## A. The discipline (option B) — Process4 applies its own rigor to itself
1. **This register** — per area, what the process MUST guarantee (below). Kept current like the design.
2. **Verify-before-done** — every change confirmed against the relevant requirements on the REAL paths (e.g. the dashboard
   against an actual stop RECORD, the import against a store whose VIEWS are then checked), not happy-path units.
3. **Requirement-encoding tests** — each requirement a test where feasible, so a regression is caught by CI, not the owner.
4. **This catch-up audit** — done; gap list below.
Rule-2 note: this is rigor on HOW Process4 is developed (the meta-process), not new gates on product work — consistent with
rule 2 ("the process after a change must still meet the process4 requirements").

## B. Requirements register + audit verdict (evidence file:line; audit by 3 subagents, #46)
Legend: MET / GAP / PARTIAL. Severity H/M/L.

### Area 1 — Store/service durability & reducer
- R1.1 A redeploy preserves DO SQLite data; a REDUCER_VERSION bump refolds the whole log. **MET** (worker.js:38-55).
- R1.2 Replays are idempotent (natural/content keys; dedup by kind+body+actor, not time). **MET** (jobevents.mjs:15, migrate.mjs:114-117, worker.js:85-89).
- R1.3 A refold can reconstruct ALL state from the event log. **GAP(L)** — the `records` TABLE is only written on live append (worker.js:98); a refold rebuilds `s.records` pointers but not record bodies; if the table were lost, refold would not restore contents (reducer.mjs:133). Register as "records durability is table-only" or make refold rebuild from record.put bodies.

### Area 2 — Import / bring-up
- R2.1 A documented bring-up leaves dashboard/next/statuses/anomalies/brief CORRECT (or enumerates the companion feeds required). **GAP(H)** — `import` emits only module.declared + job lifecycle + record.put (migrate.mjs:104-134); it carries NO charter.set/plan.set/owner.words/session.created/scope.widen. After a bare import: focus=null, plan=null, roles={}, words=0, waiting-work not folded into s.waiting, anomalies noisy. root.md:25,29 documents only `import`/`reconcile`, not the companion feeds. **The crux.**
- R2.2 Import re-runnable/idempotent; a changed fact 409s with "run reconcile". **MET** (migrate.mjs:119-128).
- R2.3 Import preserves time order; resilient to a writer key (no import key). **PARTIAL** — order MET (migrate.mjs:119-120; worker.js:92-93). The writer-key 403 fallback (resend without `at`) is **built on PR 566 @34e334e (deployed, used by ROOT's successful import) but NOT merged to main** — so main still aborts on the first event with a writer key (migrate.mjs:123-131 on main). Closes when 566 merges. (Audit 1 Gap C / audit read main, pre-566.)
- R2.4 After import, anomalies must not report pre-import history the import can't resolve. **GAP(M)** — no import boundary; `merged_not_archived` fires for EVERY historical job (no session.archived fed) → dashboard swamped (views.mjs:70-93).

### Area 3 — Backend cut-over
- R3.1 A documented procedure to move all of a product's sessions to ONE backend safely (no split-brain; watcher wake-consistency). **GAP(H)** — none in design/build/starting_texts (grep: no matches). Handled ad-hoc this session (handover + stop-gate research). Backend is per-session from process.json (recordstore.mjs:14-15), so a partial move = split-brain. Must be documented.

### Area 4 — Dashboard view correctness
- R4.1 Never show running while a stop stands. **MET at the banner** (views.mjs:295,305; worker.js:131-132) — fixed this session. **BUT GAP(H):** the stop record only skins the top banner; `next`/`mergeQueue`/`anomalies` inside dashboard() take event-state `s` (views.mjs:286-288) where s.stop is null (no stop.set producer), so the panel shows "Halted" while showing "Next → <module>" and a "working" bar. Halt is cosmetic below the banner (audit2 AG-1, audit1 Gap A).
- R4.2 slots.number from the standing-notes record. **MET** (views.mjs:276-302; worker.js:132) — fixed this session.
- R4.3 Every field reflects true store state. **GAP(M)** — after import: focus/plan null, roles {}, words 0, jobs.next degraded (null charter + empty s.waiting), slots.in_use understated, some anomalies can't fire. "Hollow but plausible" panel; nothing distinguishes "not fed yet" from "empty" (audit2 Req3/AG-3).
- R4.4 Counts reflect the CURRENT round. **GAP(H)** — "This round" tile shows LIFETIME totals (ledger over all jobs; no per-round scoping) (audit2 AG-2; panel.mjs:129-135, views.mjs:316-317,177).
- R4.5 Job status honest under a stop. **GAP(H)** — "working" bar ignores d.running (panel.mjs:139); shows work proceeding while halted (audit2 Req4).

### Area 5 — Control panel (configure, not just monitor)
- R5.1 Run-status control: halt AND resume. **PARTIAL GAP(H)** — Halt built (surface-and-type, panel.mjs:171-177); **resume/lift MISSING** — halted branch (panel.mjs:153-161) has no resume control (audit2 Req5a/AG-4).
- R5.2 Purpose/focus management (edit/add/reorder). **MET** (surface-and-type; panel.mjs:14-32,298,627-671).
- R5.3 Slot-max control. **GAP(H)** — display-only; no control (panel.mjs:247-252) (owner-confirmed).
- R5.4 Controls are surface-and-type (a click can't change dev; shows words to type). **MET** (panel.mjs:300-303,598-599).
- R5.5 Configure-half behavior tested. **GAP(M)** — client JS untested (no DOM); only rendering tested (panel.test.mjs).

### Area 6 — Build plan of purposes / gating  ← THE OWNER'S SEQUENCING LAYER
- R6.1 Plan holds ordered purposes each with a completion condition; tool advances only when met; next-job/merge respect the current purpose. **MET service-only** (reducer.mjs:84-99; views.mjs:97-133; commands.mjs:788-824; tested views.test.mjs:267-283, nextjob-service.test.mjs). CAVEAT: merge gate never filters by purpose (by design); GitHub-backend next-job (round.mjs:289) has NO plan gating at all.
- R6.2 **THE BIG ONE — A1 (H): the whole build-plan/charter/sessions layer is OPERATIONALLY ORPHANED.** NO role's starting text names `charter set`, `plan set`, `plan advance`, or `sessions --from` (checked every starting_texts/*.md; ARCH has `listing` = the module-interface listing, a DIFFERENT command; arch.md:12, root.md:17-26). So the owner's purpose/charter **cannot be set, advanced, or displayed by any running role** — the gating code is unreachable in practice. This is why civicsmith has no plan and the owner's convert→refactor→requirements sequence can't be enforced.
- R6.3 Plan/charter survives import/cut-over. **GAP(H)** — not carried by import (R2.1); after cut-over gating silently lost; no recovery path in any role text; no test (audit3 Req2).

### Area 7 — Conversion/completion confirmation
- R7.1 Converted-state reliable (incl. after a drop). **MET on GitHub path** (drop/converted + merge-gate-uses-source fixed: round.mjs:81-96, migrate.mjs:13,22-24; tested). **GAP(M) on the SERVICE path (A3):** reducer has no drop kind; job.merged sets converted permanently (reducer.mjs:113-117); after a drop the store is wrong until reconcile/import.
- R7.2 Completion condition gates advancement + is confirmable. **PARTIAL GAP(M)** — condition is DISPLAY-ONLY; plan.advance is unconditional (reducer.mjs:90-99); no "every module converted" signal for conversions-only (only first-n has "done"); ARCH is meant to judge but no role is instructed to (ties R6.2). A4(M, open): a conversion blocked by an earlier flaw can make "every module converted" unreachable (build-plan-purposes-27nov.md:57-66).

### Area 8 — Product test-efficiency (the refactoring-round benefits)
- R8.1 All tests in the tested modules run. **MET** (scope.mjs:62-81,127-149; tested).
- R8.2 Only tests related to the last changes run (the seven steps). **MET** (scope.mjs:31-90; tested per-step).
- R8.3 Passed tests not re-run (test record reused across heads). **MET** (testrun.mjs:79-83,192-208; testrecord.mjs:74-81; tested).
- R8.4 Jobs merged in an order that minimizes retesting. **PARTIAL GAP(M)** — only provider-dependency holds + FIFO ready order (views.mjs:60); no computed retest-minimizing order; nothing confirms retest reduction (audit3 Req4d). Owner wants this CONFIRMED (measure) at the refactor round.

### Area 9 — Roles / sessions feed
- R9.1 A defined role runs `sessions --from` (or the hook) so roles + open_no_session/merged_not_archived populate. **GAP(H)** — no role's text names it; the PostToolUse hook alternative (service/hook/post-tool-use.mjs → reducer.mjs:143-156) is also not installed/named (no hooks in .claude/settings.json) (audit3 Req5). Overlaps R6.2.

### Area 10 — Dead/unreachable machinery
- R10.1 Every view branch has a producer. **GAP(M)** — work.waiting/offered/taken, notice.arrived, notify.done, merge.refused have NO producer (commands.mjs only emits opened/blocked/unblocked/merged/closed); s.waiting/offered/refusals permanently empty → next()/owed() branches dead (audit1 Gap B).
- R10.2 Two scope systems reconciled. **GAP(M, A2)** — GitHub round-record scope vs service charter/plan; nextJobViaService still writes the round record (commands.mjs:802,813) but its scope isn't derived from the purpose; can diverge.

### Area 11 — Requirement-encoding test coverage
- R11.1 Requirements encoded as tests on real paths. **PARTIAL** — good: gating, scope, test-record, drop/converted. GAPS: no service-level (worker) test for the stop/standing-notes record reads; no import round-trip test for charter/plan; configure-half untested; no retest-order test; nothing catches the orphaned command layer.

## C. Severity-ranked batch for #47 to fix (enacting B)
HIGH: R6.2 (orphaned charter/plan/sessions commands — name them in role texts) · R4.1 (propagate the stop record into next/mergeQueue/anomalies; null jobs.next when stopped) · R5.1 resume control + R5.3 slot-max control · R4.4 per-round counts · R4.5 stop-aware job status · R2.1/R6.3 import carry (or documented re-set of) charter/plan · R3.1 documented cut-over procedure · R9.1 session feed owner.
MEDIUM: R2.4 anomaly import-boundary · R4.3/bring-up checklist + "not fed yet" · R7.1 service drop-awareness · R7.2 completion signal · R8.4 retest-min order (confirm/measure) · R10.1 dead branches · R10.2 scope reconciliation · R11.1 the missing tests · R5.5.
LOW: R1.3 records refold · R4 panel degenerate running/stop + slotNumberFromNotes sort · A5 purpose/tranche boundary.
PENDING-MERGE (not open): PR 566 (read-reduction + writer-key 403 fallback) + the dashboard-view fix branch — merge to main when CI clears.

## D. Enactment (for #47)
On the owner's marked word for B: fix the HIGH batch first (R6.2 + R4.1 are the trust keys), add requirement-encoding tests on the real paths as each is fixed, document the cut-over + bring-up checklist, fold the discipline + register into the design/decision record (governing-doc change — doc update/check/sizes). Deploy the service fixes (one wrangler deploy; account 20b533…; see handover deploy mechanics). civicsmith's plan must be SET before its stop is lifted (R6.2/R6.3) — coordinate with ARCH.
