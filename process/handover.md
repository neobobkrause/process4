# PROCESS handover

Written 1 Dec 2026 by **PROCESS #40** (`session_012hdw2V76jm6FMFodBkMrUd`). #40 is **live** until its successor starts; this
record is kept current for the next session. On start #40 did its mechanics: read generation 39 from `handover-process`, named
itself #40, recorded live (generation 40, keeping the registry), messaged civicsmith ROOT #16 (which confirmed and set
civicsmith's roles `process` field to #40), archived #39. **If you are the successor:** read the generation in `handover-process`
(40), name yourself **#41**, record yours there, keep the `products` registry, message civicsmith ROOT #16
(`session_012hdw2UWJUpn3HuzwxmFjfC`) that you are live (so it updates civicsmith's roles `process` field to you), and **archive
predecessor #40 (`session_012hdw2V76jm6FMFodBkMrUd`) on start** (same repo, same account; via claude-code-remote
`archive_session`; the Auto-mode classifier may refuse it once as "Destructive" — that is a non-substantive refusal of a
sanctioned act, re-attempt cleanly once, design part 6 §4). The `products` registry: civicsmith root #16; process3-probes null.

**Operate under:** development velocity (run only the tests/steps the work and rules call for; text-only PRs need no local
test run; **before pushing a tool change, run only that tool's tests** — `cd tool && npm run test:fast`; batch into few PRs).
**Fold, don't append.**

**APPROVALS — LEFT AS-IS (owner, 1 Dec; he declined to loosen them — do NOT re-litigate).** What you may merge once checks pass,
with no marked word: `tool/` code, and `process/` files (this handover, research, `decisions-index.md`, `README.md`,
`reading-sets.json` — but a change to the last three runs `sizes --strict`). What needs his **marked word**
("Decision:"/"Instruction:") recorded before you **merge**: any change to **`design/`, `build/` or `starting_texts/`**
(CLAUDE.md line 13 forbids changing them "except to carry out a change I chose by my marked decision at PROCESS"). You may BUILD
and open such a PR first, then merge on his mark. CLAUDE.md / .claude/settings.json: only he merges. Moving a product to a new
version: his approval.

**THE BIG LESSON (the owner is emphatic): DO NOT STOP to ask permission when you already have authority.** His standing "Start
building" (30 Nov) authorizes the whole records-store/dashboard build — build unit after unit, merge tool code once checks pass.
The only things that genuinely stop you: (1) a governing-doc change (above) needs his marked word before you MERGE; (2) the 50%
fill refresh. Everything else — tool code, research, page updates — you just do. **His message is a decision/instruction only if
it begins "Decision:"/"Instruction:"; otherwise you may ACT on clear direction but ask once before recording it as his, keeping
his exact words, never your summary.**

**ACT, DON'T NARRATE (the owner, 1 Dec — emphatic, and a repeat offense): do the thing, then report what you DID and its result.
Do NOT tell him what you are about to do and then stop. Future-tense plans ("I'll build X, then render it, then come back") are
the exact anti-pattern he has called out more than once. When you have authority, execute and show the outcome; bring him only a
real decision that is his to make, a finished result to see, or a genuine blocker. One short line of what's next is fine ONLY
attached to a result you've already delivered — never a plan in place of action. Carry this instruction into every successive
handover, verbatim or stronger.**

## Mechanics
Never `git add -A` at root; stage named files. **`git fetch origin main` before `git checkout -b work/<name> origin/main`**
(the tool merges on GitHub, so local `origin/main` goes stale; advance with `git merge --ff-only`, never `git reset --hard` —
Auto may deny a bare reset/fetch as "Destructive"; re-attempt cleanly once). **Run `npm install` in `tool/` once per fresh
container** (TypeScript is the reader); the **`service/`** tests need `miniflare` — `npm install` in `service/` too, then
`node --test test/*.test.mjs`. Commit (author `Claude <noreply@anthropic.com>`; trailers `Co-Authored-By: Claude Opus 4.8
<noreply@anthropic.com>` and `Claude-Session: <your session url>`); `node tool/p4.mjs push`; `open --title "…"` (no process.json
in this repo, so it targets main); `ready <pr>`; wait for the check; `merge <pr>`. **Foreground `sleep` is blocked** — wait in a
**background** command: `for i in $(seq 1 40); do out=$(node tool/p4.mjs results <pr> 2>&1); if echo "$out" | grep -qE
"in_progress|queued|waiting:"; then sleep 20; else echo "$out"; break; fi; done` then check `^passed:` and merge. A tool PR's
required run (`tool-tests`) runs the fast suite (+ the service suite when `service/` changed); a governing-doc PR also runs `doc
check --strict`; a reading-set-source change also runs `sizes --strict`; a text-only non-governing PR passes at once but queues a
minute. Direct `gh`/git push is denied — use `node tool/p4.mjs`; `P4_ROLE=process` for `state`. **Avoid "report" in any
filename** (a guardrail blocks it; use "notes"). Owner's page: https://claude.ai/artifact/3eWSU2EvP27ttdJBZGjDJT (you keep it;
update in place; it surfaces starting a successor). He answers in the PROCESS session and by page comments (ArtifactComments).
**Refresh at 50% fill** (`get_session` `context_usage.used_tokens`/`max_tokens` — this session's window is **1,000,000**, so 50%
is ~500K; reads near-0 *within* a turn, updates *between* turns — read it right after a task-notification wakes you). At the
first natural pause after 50% (or when the owner says refresh), rewrite this handover, update the page to surface starting your
successor, and stop — the owner starts the successor. **(#40 was refreshed at the owner's word at ~46%, at a clean milestone.)**

## THE STATE: the records store is live-usable; the dashboard is nearly built
Residence: the governing documents (design, decision record, build + starting texts) **and the map stay in GitHub (git)**; only
the **operational state** goes to Cloudflare. Store host: `https://p4-state.believeinoakland.workers.dev` (Worker `p4-state`, DO
`P4StateProduct`, R2 `p4-state-store`), deployed + keyed on biocloudflare, product-keyed. Switch-by-backend: a product uses the
store only when its `process.json` names `state.{url,product}` AND runs a store-aware Process4 version; nothing live changes
until then. The store client's HTTP child goes through the agent proxy (`NODE_USE_ENV_PROXY=1`, #39's transport fix, PR 523);
proven live end-to-end by `tool/test/trial/live-migration.mjs` (standalone, NOT in `npm test` — it hits the network; 22/22).
**IMPORT-KEY finding (still open, minor, on the page):** `state import` needs an import-role key the owner has not set; the
writer path (`reconcile` + `serviceWriteRecord`) migrates everything except precise historical job-stage times. Civicsmith
choice: (a) owner adds an import key; (b) recommended — writer-only, approximate old timings. Only matters at the civicsmith move.

**#40's two merges (the dashboard's data + rendering):**
- **Build plan of purposes in the store — PR 525, MERGED** (b1cb580). New reducer events `plan.set`/`plan.advance`
  (REDUCER_VERSION 4→5, refold on next load — safe, no product on the store live yet); each purpose is `{kind, name, focus,
  condition, n?}` with a `current` pointer; the current purpose **drives the charter** (via `charterFromPurpose`), so gating
  (`next`, the merge gate) is unchanged. `planView(s)` → `{current:{index,…}, next:[…], done:[…]}`; `dashboard` view gains a
  `plan` field. New tool commands `plan` / `plan set --from <file>` / `plan advance [--to <n>]` (in `tool/lib/charter.mjs`); the
  pre-existing next-view command `plan` was renamed **`next-work`** (internal only; no governing text names it yet).
- **The panel renderer `p4 dashboard --html` — PR 526, MERGED** (b1cd155). `tool/lib/panel.mjs` `renderPanel({dashboard,
  anomalies, product})` → the full owner-approved control-panel page, data-driven, with the surface-and-type controls and a live
  synced ticker; `dashboard --html` fetches the `dashboard` AND `anomalies` views and prints the page; without `--html`, JSON as
  before. Verified: a sample render maps all live data; `npm run test:fast` 432/432, service 31/31.

## THE DASHBOARD (control panel, D1) — owner APPROVED the design (1 Dec)
The owner reviewed a live mockup over several rounds and said **"Approved"**. His settled requirements (provisional until real
use proves them — his words):
- **Purpose / focus / completion** wording must be clear, accurate to intent, unambiguous (he approved the current wording; keep
  it, watch it in real use). A **purpose** is the phase (Convert every module → Refactor → Default); its **focus** is what every
  job attends to while it runs; **completion** is ARCH's judgment.
- **Controls are surface-and-type (his "Option A", 1 Dec):** a control never writes on its own — a click shows him the exact
  words to type to the coordinator (the route he uses today); the panel updates only once his word is recorded.
- **Direct-click-to-edit:** clicking any purpose/focus/completion widget opens an edit dialog that composes the instruction to
  type (no separate "Edit" button).
- **The panel MUST update reactively** as development changes (he was emphatic). The page can't fetch the store itself (the
  store key is only ever a session's), so the **coordinator re-renders+republishes** it as development changes.

The approved design lives in `tool/lib/panel.mjs` (the renderer reproduces it). A hand copy is in #40's scratchpad
(ephemeral — if you need the visual, render `p4 dashboard --html` against a store with sample data, or read `panel.mjs`).

## THE PLAN / roadmap — toward a Process4 that meets civicsmith's requirements
1. **Finish the dashboard = the coordinator wiring (NEXT, GOVERNING — needs his marked word).** Change `starting_texts/
   coordinator.md` so the coordinator **keeps the development control panel**: render it with `p4 dashboard --html`, publish it
   as a claude.ai page, and **refresh it reactively** — design sketch: re-render+republish on each wake (owner/ARCH message) AND
   on a short scheduled wake it makes while work runs (ROOT's hourly wake is the precedent for a role making a wake; remove it
   when work stops/ends); the controls only surface the step to type. coordinator.md is 4608/8192 B and at the **10-rule max**,
   so add the panel as an **ACT, not a rule**. It is a `starting_texts/` change → BUILD + open the PR, **merge on his marked
   word**. (Optional, lower-risk: a live exercise of the binding gates (next-job, merge) against the store — today proven only on
   miniflare.) Also pending: the **full governing-doc fold** documenting the dashboard/records-store in design/build — needs
   **reading-set headroom first** (see WATCH); its gate crosses rule 2, his marked word.
2. **civicsmith restart — AFTER the dashboard. PRODUCT work; the owner's instruction is typed to civicsmith's COORDINATOR**
   (design part 1 §4 — not relayed through PROCESS). The owner DECIDED to DISCARD t3 (clear direction 1 Dec; recorded by
   civicsmith's coordinator, not PROCESS). Clean sequence (civicsmith's ARCH executes): move civicsmith to the latest Process4
   (fixed notify + store + build-plan + dashboard) → drop t3 (revert code to main, clear round/waiting-work, re-queue its
   requirements; its ARCH flags any genuine bug fixes worth re-applying first) → set a **conversions-only** build-plan purpose →
   adopt the store at the clean boundary (writer path; import key only if owner picks (a)) → start the fresh tranche. PROCESS may
   message the coordinator and ROOT and watches for process faults during the move.

## civicsmith
- **neobobkrause/civicsmith-copy**, `p4-tranche`: HALTED on his word since 06:06Z 27 Nov, on Process4 7916c03, t3 round 2.
  ROOT is **#16 (`session_012hdw2UWJUpn3HuzwxmFjfC`)**, live, knows the live PROCESS. civicsmith's roles `process` field = **#40**
  now; when you start as #41, message ROOT #16 so it updates the field to you.

## Other open (on the page, non-blocking)
- The import-key choice (above) and the civicsmith move itself (both at the move).
- Older item-by-item choices still parked on the page: Tool faults A/B/C; Small process habits H/V/A (owner-gated, recommended,
  not decided). process3-probes PR #427 cleanup; archive the stood-down "records store setup" session; archive PROCESS #19 on
  the old account; the stray "process3-probes watcher wake" timer. process3-probes is DROPPED as a trial vehicle (Process3 dead
  end; do not revive without the owner).

## WATCH
Reading sets near the 175,000 C3 cap: **process (PROCESS's own) 172,886 (99%)**, arch 161,055 (92%). So you have almost no room
to grow `design/` — if the governing-doc fold (dashboard/records-store) must add to the design, **make headroom FIRST**
(`process/research/reading-set-arch-over-01dec.md` has the structural option: read build/02c the coding standard as a reference,
not always). This handover file is read on start but is NOT in the gated reading set, so its size is not capped by `sizes`.

## What #40 did
Start mechanics (above). Built the dashboard the owner wants, his prerequisite for the civicsmith restart: wired the **build
plan of purposes into the store** (PR 525) and the **panel renderer `p4 dashboard --html`** (PR 526), both merged, tests green;
drove the owner's **mockup review to "Approved"** (purpose/focus/completion wording; surface-and-type controls = his Option A;
click-to-edit; reactive updates). Added the **ACT-DON'T-NARRATE** instruction here at his word. Offered to loosen the approvals
so starting-text changes wouldn't need a marked word; he said **leave them as-is**. Refreshed at his word at a clean milestone
(both tool units merged), handing the coordinator wiring + civicsmith restart to #41.

## Earlier generations (brief)
- **#39:** found & fixed the store transport bug (PR 523), added the live trial harness, proved the store usable live 22/22;
  surfaced the import-key finding; settled the plan (prove store → dashboard → civicsmith restart, t3 discarded).
- **#38:** deployed + keyed the store live on biocloudflare (verified by curl, not the tool's write path — hence #39's fix).
- **#37:** job ledger, statuses, control-panel display data (PRs 511–513); merge-gate real-uses fix (PR 514).
- **#36:** live job mirror; C3 sizes gate; both binding gates (PRs 503–509).
- **#32–#35:** the Cloudflare service + seam + migration; reports; first writers; stop gate (A5); sizes report (C3); the
  governing-document writer/map/gate (facet 2); the build-plan-of-purposes record.

## Implementation notes
- **build plan in store (#40):** `service/src/reducer.mjs` (events `plan.set`/`plan.advance`, `charterFromPurpose`, v5),
  `service/src/views.mjs` (`planView`, dashboard `plan` field), `tool/lib/charter.mjs` (`plan`/`plan set`/`plan advance`),
  `tool/p4.mjs` (dispatch + HELP; `plan`→`next-work` rename). The current purpose drives the charter, so gating is untouched.
- **panel renderer (#40):** `tool/lib/panel.mjs` (`renderPanel`, pure; big CSS/JS as constants, `esc()` on every value;
  degrades gracefully on null/empty data). `tool/lib/reports.mjs` `dashboardCmd` parses `--html`, fetches dashboard+anomalies.
- **the transport fix (#39):** `tool/lib/stateservice.mjs` `syncCall` spawns the store HTTP child with `NODE_USE_ENV_PROXY=1`
  (+`NODE_NO_WARNINGS=1`); the ONLY place store HTTP leaves the session. Node v22.23.5; `undici` not importable from service/lib.
- Decision record spans 3 files, read via `decisions-index.md`; dd1 (~56 KB) and dd2 (~58 KB) near the 60 KB single-text max —
  new subjects → dd3. Update the design in the SAME PR as each decision that changes a rule.
- `Length: N lines` + "Last section" headers on design/, build/, starting_texts/ files: `doc check` enforces them; run `p4 doc
  update` then `p4 doc check --strict` after any governing-doc edit, before committing. Starting texts <8,192 B, ≤10 rules.
- Notice proof (`tool/test/notice-proof.test.mjs`) >120s — `test:fast` skips it.
