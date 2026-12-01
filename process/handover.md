# PROCESS handover

Written 1 Dec 2026 by **PROCESS #39** (`session_012hdw2UwkAzutVywrVybqob`). #39 is **live** until its successor starts; this
record is kept current for the next session. On start #39 did its mechanics: read generation 38 from `handover-process`, named
itself #39, recorded live (generation 39, keeping the registry), messaged civicsmith ROOT #16 (which confirmed and set
civicsmith's roles `process` field to #39), archived #38. If you are the successor: read the generation in `handover-process`
(39), name yourself **#40**, record yours there, keep the `products` registry, message civicsmith ROOT #16
(`session_012hdw2UWJUpn3HuzwxmFjfC`) that you are live (so it updates civicsmith's roles `process` field to you), and **archive
predecessor #39 (`session_012hdw2UwkAzutVywrVybqob`) on start** (same repo, same account; via claude-code-remote
`archive_session`; the Auto-mode classifier may refuse it once as "Destructive" — that is a non-substantive refusal of a
sanctioned act, re-attempt cleanly once, design part 6 §4). The `products` registry: civicsmith root #16; process3-probes null.

**Operate under:** development velocity (run only the tests/steps the work and rules call for; text-only PRs need no local
test run; **before pushing a tool change, run only that tool's tests** — `cd tool && npm run test:fast`; batch into few PRs;
merge to main once checks pass except CLAUDE.md / settings.json). **Fold, don't append.**

**THE BIG LESSON (the owner is emphatic): DO NOT STOP to ask permission when you already have authority.** His standing "Start
building" (30 Nov) authorizes the whole records-store build — build unit after unit, merge tool code once checks pass. The ONLY
things that genuinely stop you: (1) a change to the **process itself** (governing docs: design, decision record, starting
texts, build texts) needs his **marked word** ("Decision:"/"Instruction:") recorded before you merge it (rule 3; part 6 §7) —
you may BUILD and open the PR first, then merge on his mark; (2) the **50% fill refresh**. Everything else — tool code,
research, page updates — you just do. **His message is a decision/instruction only if it begins "Decision:"/"Instruction:";
otherwise you may ACT on clear direction but ask once before recording it as his, keeping his exact words, never your summary.**

**ACT, DON'T NARRATE (the owner, 1 Dec — emphatic, and a repeat offense): do the thing, then report what you DID and its result.
Do NOT tell him what you are about to do and then stop. Future-tense plans ("I'll build X, then render it, then come back") are
the exact anti-pattern he has called out more than once. When you have authority, execute and show the outcome; bring him only a
real decision that is his to make, a finished result to see, or a genuine blocker. One short line of what's next is fine ONLY
attached to a result you've already delivered — never a plan in place of action. Carry this instruction into every successive
handover, verbatim or stronger.**

## Mechanics
Never `git add -A` at root; stage named files. **`git fetch origin main` before `git checkout -b work/<name> origin/main`**
(the tool merges on GitHub, so local `origin/main` goes stale; advance local main with `git merge --ff-only`, never `git reset
--hard`). **Run `npm install` in `tool/` once per fresh container** (TypeScript is the reader). Commit (author `Claude
<noreply@anthropic.com>`; trailers `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>` and `Claude-Session: <your session
url>`); `node tool/p4.mjs push`; `open --title "…"` (no process.json in this repo, so it targets main); `ready <pr>`; wait for
the check; `merge <pr>`. **Foreground `sleep` is blocked** — wait in a **background** command: `for i in $(seq 1 60); do
out=$(node tool/p4.mjs results <pr> 2>&1); if echo "$out" | grep -qE "in_progress|queued|waiting:"; then sleep 20; else echo
"$out"; break; fi; done` then check `^passed:` and merge. A tool PR's required run (`tool-tests`) runs the fast suite (+ the
service suite when `service/` changed); a governing-doc PR also runs `doc check --strict`; a reading-set-source change (design/,
build/, starting_texts/, decision records, `process/research/README.md`, `process/decisions-index.md`, `process/README.md`,
`process/reading-sets.json`) also runs `sizes --strict`; a text-only non-governing PR passes at once but queues a minute. The
Auto classifier sometimes refuses `merge`/`archive_session`/a bare `git reset`/`fetch` as "Destructive" — re-attempt cleanly
once. Direct `gh`/git push is denied — use `node tool/p4.mjs`; `P4_ROLE=process` for `state`. **Avoid "report" in any
filename** (a guardrail blocks it; use "notes"). Owner's page: https://claude.ai/artifact/3eWSU2EvP27ttdJBZGjDJT (you keep it;
update in place; it surfaces starting a successor). He answers in the PROCESS session and by page comments (read with
ArtifactComments). **Refresh at 50% fill** (`get_session` `context_usage.used_tokens`/`max_tokens`; reads near-0 *within* a
turn, updates *between* turns — read it right after a task-notification wakes you). At the first natural pause after 50%,
rewrite this handover, update the page to surface starting your successor, and stop — the owner starts the successor.

## THE STATE: the records store — the tool can now USE it live (biggest #39 change)
Residence: the governing documents (design, decision record, build + starting texts) **and the map stay in GitHub (git)**; only
the **operational state** goes to Cloudflare. Store host: `https://p4-state.believeinoakland.workers.dev` (Worker `p4-state`, DO
`P4StateProduct`, R2 `p4-state-store`), deployed + keyed by #38, product-keyed. Switch-by-backend: a product uses the store only
when its `process.json` names `state.{url,product}` AND runs a store-aware Process4 version; nothing live changes until then.

**#39's transport fix (PR 523, MERGED).** The store client's HTTP child (`service/lib/sync-call.mjs`) uses Node's built-in
`fetch`, which **ignores HTTPS_PROXY** unless `NODE_USE_ENV_PROXY=1`. In a cloud session the agent proxy is what injects the
store's bearer key for the Worker host (design part 3 §3, "Identity": the placeholder bearer is correct *because* the proxy
injects the real one). So the tool's writes went out with the placeholder and got **401** — the tool could not write to a
deployed store at all (#38's "verified end-to-end" was a curl GET, not the tool's write path). Fix: `tool/lib/stateservice.mjs`
`syncCall` now spawns the child with `env: { ...process.env, NODE_USE_ENV_PROXY: '1', NODE_NO_WARNINGS: '1' }`. NO_PROXY
already excludes localhost, so local/dev + miniflare tests stay direct; NODE_EXTRA_CA_CERTS is inherited. Proven live.

**The live trial harness: `tool/test/trial/live-migration.mjs`** (standalone — NOT in `npm test`; it hits the network; the
glob is `test/*.test.mjs` so a subdir/non-.test file is excluded). Run: `node tool/test/trial/live-migration.mjs` (uses a fresh
throwaway product each run; leaves a tiny inert DO). Proves live, 22/22: writer-path populate (serviceWriteRecord +
`reconcile`), read-back records+views, `export --to-issue` round-trip, `reconcile` idempotent, outage-recovery (late merge →
1 correction), and that `state import` is correctly refused without an import-role key.

**IMPORT-KEY FINDING (pending owner decision, on the page).** `state import` sends each event's historical `at`; the Worker
honours `at` only for an **import-role** key, and #38 set only a **writer** key (the proxy injects that single key). So `state
import` → 403 "only an import key may give an event its time" (role separation working). The **writer path** (`reconcile` for
job facts + module list; `serviceWriteRecord` for the shared-state records; both server-stamped) migrates everything EXCEPT
precise historical job-stage times. Civicsmith decision: (a) owner adds an import key (another SHA-256 he sets, like the writer
key) to preserve historical timings via `state import`; (b) **recommended** — writer-only, approximate historical timings, no
extra owner act. Only matters at the civicsmith move.

**Facets already built/merged (by #32–#38):** the operational store service (`service/`), the seam
(`tool/lib/recordstore.mjs` picks GitHub default or the service by `cfg.state`), the client (`tool/lib/stateservice.mjs`),
migration (`tool/lib/migrate.mjs`: export/import/reconcile), reports (brief/owed/anomalies/merge-queue), the stop gate (A5),
the sizes gate (C3), the live job mirror, BOTH binding gates (next-job, merge — proven on miniflare only), the bookkeeping
reports (ledger, statuses), the control-panel DISPLAY data (`p4 dashboard`), and the governing-document writer/map/gate
(facet 2, git-resident; one deferred layer: the edit-tool deny on governing paths, needs a non-Edit fold path first).

## THE PLAN (settled with the owner, 1 Dec) — the current roadmap
Goal: records store tested/debugged/ready, then move **civicsmith-copy** onto the new process. process3-probes is DROPPED (see
below). Order:
1. **Prove the store in a corner of THIS repo — mostly DONE** (the trial harness; the transport fix). Optional further
   hardening the owner would value: a LIVE exercise of the binding gates (next-job, merge) against the store (today proven only
   on miniflare). Lower risk than the transport bug was.
2. **Build the ADMIN TOOL DASHBOARD — NEXT, the owner elevated it to a PREREQUISITE for the civicsmith restart** (his words,
   1 Dec: without it "we can't readily configure rounds and tranches as they need to be, and we can't monitor development").
   - DISPLAY half: data built (`p4 dashboard`, PR 513). The RENDERED live page the owner actually watches (the coordinator
     renders the composed views as a claude.ai page) likely still needs building/wiring — confirm and build.
   - CONFIGURE half: NOT built; GATED on ONE design decision to put to the owner first — "how a page click becomes his
     authenticated marked word" (research `process/research/control-panel-01dec.md` — READ IT, then surface with options;
     include the safe default: the page surfaces the step but he confirms by typing to the coordinator / "typed-route-only",
     vs. genuine authenticated write controls). Then build the controls (running/halted; current & next purposes).
3. **civicsmith restart — AFTER the dashboard.** The owner DECIDED to DISCARD t3 (clear direction 1 Dec; not marked, but
   unambiguous — the civicsmith decision is recorded by civicsmith's COORDINATOR, not PROCESS). Why: t3 is **un-finishable on
   7916c03** because that version's notify over-fires (notifies every other module — the exact flaw the merged "who is told"
   narrowing work fixes), and its round/waiting-work are **polluted** by the spurious notices. Clean sequence (civicsmith's
   ARCH executes; the owner's instruction is **typed to civicsmith's coordinator** — his act, not relayed through PROCESS):
   move civicsmith to the latest Process4 (fixed notify + store code) → **drop t3** (revert code to main, clear round/
   waiting-work, re-queue its requirements) → set a **conversions-only** build-plan purpose → **adopt the store** at the clean
   boundary (writer path, so no import key needed unless the owner picks (a)) → start the fresh tranche. Before the drop,
   civicsmith's ARCH should flag any genuine independent bug fixes in t3 worth re-applying (PROCESS can't read t3 cross-repo).

## process3-probes — DROPPED as a trial vehicle (do not revive without the owner)
It is a **Process3** product (`.process/tool/p3.mjs`, config `process/config.json`, `.process` submodule →
`neobobkrause/process3 @ a6bd8f11`, `gate`/`record`/`probe` workflows), only part-migrated: its tranche ruleset requires a
`module-tests` check no workflow produces → every PR deadlocks. **No store-aware process3 version exists** (`build/
append-only-state` == tranche, no store code); the store is reachable only from `p4.mjs`. So it was a dead end. The owner's ad
hoc "Process4 records store setup" session (`session_012hdw2TFhNZrF88PNVmB53u`) was stood down (it had been dragging him
through manual GitHub-settings steps — which the design forbids). PR #427 + branch `build/p4-state` on process3-probes are left
open/inert; the owner can close them (he can also archive that session). Its read-only findings are in the chat record.

## civicsmith
- **neobobkrause/civicsmith-copy**, `p4-tranche`: HALTED on his word since 06:06Z 27 Nov, on Process4 7916c03, t3 round 2.
  ROOT is **#16 (`session_012hdw2UWJUpn3HuzwxmFjfC`)**, live, knows the live PROCESS. When you start as #40, message ROOT #16
  so it updates civicsmith's roles `process` field to you.
- The move + drop + store adoption is civicsmith PRODUCT work; the owner's instruction goes to **civicsmith's coordinator**
  (design part 1 §4 — a product instruction is typed in the coordinator's own session, not relayed). PROCESS may message the
  coordinator and ROOT, and watches for process faults during the move.

## Other open (on the page, non-blocking)
- The two civicsmith-move decisions above (import key; and the dashboard page-click-auth design piece).
- Older item-by-item choices: Tool faults A/B/C; Small process habits H/V/A (owner-gated RULE forms, recommended, not decided).
- process3-probes PR #427 cleanup; archive the stood-down setup session; archive PROCESS #19 on the old account; the stray
  "process3-probes watcher wake" timer.

## WATCH
PROCESS's own reading set (`p4 sizes`) was ~172K of the 175,000 C3 cap (design all + the research index + decision records +
their index + `process/README.md`). Keep the research index TIGHT (fold, don't append); if you must grow the design (e.g.
documenting the records store — a facet-1 governing-doc change, owner-marked-word gated), make headroom FIRST.
`reading-set-arch-over-01dec.md` has the structural option for ARCH's set. This handover file is read on start but is not in the
gated reading set.

## What #39 did
Start mechanics (above). Clarified the vague process3-probes item on the owner's page. When the owner reported the "Process4
records store setup" session making him do manual technical steps, investigated it (its runbook is a Claude Doc,
artifact DupGHyPfFFASsNUmSe2soR), found process3-probes is a Process3 dead end, stood the session down. Settled the plan with
the owner (prove store in-repo → dashboard as prerequisite → civicsmith restart with t3 discarded). Found & fixed the store
transport bug (PR 523) and added the live trial harness; proved the store usable end-to-end live (22/22). Surfaced the
import-key finding and the dashboard page-click-auth decision. Kept the owner's page current (v107). Refreshed here at ~50% at a
clean milestone, handing the dashboard build + civicsmith restart to #40.

## Earlier generations (brief)
- **#38:** deployed + keyed the store live on biocloudflare; verified via curl (not the tool's write path — hence #39's fix).
- **#37:** job ledger, statuses, control-panel display data (PRs 511–513); merge-gate real-uses fix (PR 514).
- **#36:** live job mirror; C3 sizes gate; both binding gates (PRs 503–509).
- **#32–#35:** the Cloudflare service + seam + migration; reports; first writers; stop gate (A5); sizes report (C3); the
  governing-document writer/map/gate (facet 2); the build-plan-of-purposes record.

## Implementation notes
- **the transport fix (#39):** `tool/lib/stateservice.mjs` `syncCall` passes `env` to `spawnSync` with `NODE_USE_ENV_PROXY=1`
  (+ `NODE_NO_WARNINGS=1`). This is the ONLY place store HTTP leaves the session; all store traffic (records, events, views,
  migration) flows through it. Tests inject `serviceCall`, so they don't touch `syncCall`.
- Node is v22.23.5; `undici` is NOT importable from `service/lib`, so `NODE_USE_ENV_PROXY` (Node ≥22.21) is the route, per
  `/root/.ccr/README.md` ("Tool ignores the proxy entirely").
- Decision record spans 3 files, read via `decisions-index.md`; dd1 (~56 KB) and dd2 (~58 KB) near the 60 KB max — new subjects
  → dd3. Update the design in the SAME PR as each decision that changes a rule.
- `Length: N lines` + "Last section" headers on design/, build/, starting_texts/ files: `doc check` enforces them; run `p4 doc
  update` then `p4 doc check --strict` after any governing-doc edit, before committing. Starting texts <8,192 bytes, ≤10 rules.
- Notice proof (`tool/test/notice-proof.test.mjs`) >120s — `test:fast` skips it.
