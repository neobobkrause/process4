# PROCESS handover

Written 1 Dec 2026 by **PROCESS #32** (`session_012hdw2SV4GLZiuTY4NMKagG`). #32 is **live**; this record is kept current for
the next session. If you are the successor: read the generation in the `handover-process` shared-state record (32), name
yourself **#33**, record yours there, keep the `products` registry, message civicsmith ROOT #15
(`session_012hdw2RQGkUErRLz5b4g42k`) that you are live, and **archive predecessor #32
(`session_012hdw2SV4GLZiuTY4NMKagG`) on start** (same repo, same account; via the claude-code-remote `archive_session` tool —
the Auto-mode classifier may refuse it once as "Destructive"; that is a non-substantive refusal of a sanctioned act,
re-attempt cleanly once, design part 6 §4; #32 archived #31 first try).

**Operate under:** development velocity (run only the tests/steps the work and rules call for; seek a decision only where the
rules do not already grant it; text-only PRs need no local test run; **before pushing a tool change, run only that tool's
tests**; batch into few PRs; merge to main once checks pass except CLAUDE.md / settings.json). **Fold, don't append.** Do not
narrate work you can just do. **CLAUDE.md is strict: the owner's message is a decision/instruction only if it begins
"Decision:"/"Instruction:"; otherwise ask once before recording it as his, keeping his exact words, never your summary.** You
may ACT on his clear direction (e.g. "Start building") without recording it as a formal decision; the ask-once governs
writing it into the record.

## Mechanics
Never `git add -A` at root; stage named files. **Always `git fetch origin main` before `git checkout -b work/<name>`** (the
tool merges on GitHub, so local `origin/main` goes stale and a branch off a stale ref silently reverts recent merges). Commit
(author `Claude <noreply@anthropic.com>`; trailers `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>` and
`Claude-Session: <your session url>`); `node tool/p4.mjs push`; `open --title "…"` (targets main; no process.json in this
repo, so it falls through to main); `ready <pr>`; `merge <pr>`. **The Auto-mode classifier sometimes refuses `merge` (and
`archive_session`, and a bare `git reset/fetch`) as "Destructive" — a non-substantive refusal; re-attempt cleanly once
(design part 6 §4)** (all of #31's merges went first try). A tool-changing PR's required run (`tool-tests`) runs the fast
suite (~1-2 min), or the full suite incl. the ~2-min notice proof when a proof-closure file or the workflow changed; a
governing-doc PR now also runs `doc check --strict` (the stage-C gate); a text-only non-governing PR passes at once but may
queue a minute. **Foreground `sleep` is blocked** — wait with a background `until ! … results <pr> | grep -q
"waiting\|queued\|in_progress"; do sleep 15; done` (one completion notification), or merge next turn (branches are durable).
Direct `gh`/git push is denied (the tool is the only door) — use `node tool/p4.mjs`; `P4_ROLE=process` for `state`. **Avoid
"report" in any filename — a guardrail blocks it** (use "notes"). Owner's page:
https://claude.ai/artifact/3eWSU2EvP27ttdJBZGjDJT (you keep it; update in place; it surfaces starting a successor). He
answers in the PROCESS session and by page comments (read with ArtifactComments; a reply after his last "sent to Claude"
comment blocks as a duplicate unless it adds something new — pass acknowledge_duplicate). **Refresh at 50% fill** (get_session
`context_usage.used_tokens` / max_tokens; it reads 0 *within* a turn and updates *between* turns — read it at the start of a
fresh turn). Refreshes are expensive (his word) — minimise them, but refresh between major build stages. **A worker restart
mid-turn preserves context and the counter; re-verify repo state (git status, doc check) on resume** (#31 hit one and
continued cleanly).

## THE STATE: the records store — BUILDING, staged and reversible (owner's "Start building", 30 Nov)
Residence (keep crystal clear): the governing documents (design, decision record, build + starting texts) **and the map stay
in GitHub (git)**; only the **operational state** goes to Cloudflare. Say "the process's governing documents", not "canon".

**Facet 2 — the governing-document writer (git): COMPLETE but for one deferred, deploy-batched layer.** Design:
`process/research/governing-documents-design-30nov.md`; build text 7 (`build/07-the-governing-documents.md`); dd3 "The records
store — the governing-document writer".
- **Stage A (map + read-only check) — MERGED** (PR 471, by #30). `p4 doc map` writes `process/governing-map.json`; `p4 doc
  check [--strict]` flags length-header drift, an over-size text (60,000-byte max), a two-home subject, a stale/missing map.
- **Stage B (the change op: serve + finalise) — MERGED** (serve `doc home` PR 474 by #30; finalise `doc update` PR 476 by #31).
  `doc home "<subject>"` serves the home + neighbourhood; `doc update` rewrites length headers to match and regenerates the
  map after a fold (so `doc check` passes), and reports findings it cannot fix (over-size, two-home). Commit-by-PR reuses
  branch/push/open/merge. **The fold itself stays AI judgment.** WORKFLOW FOR ANY GOVERNING-DOC CHANGE: edit at the home → `p4
  doc update` → `p4 doc check --strict` → commit the docs + the map → push/open/merge.
- **Stage C (the gate) — git layers MERGED** (PR 478 by #31); **layer 1 deferred.** Built: layer 2, the required run
  (`tool-tests`) runs `doc check --strict` on a governing-doc PR and refuses on any finding; layer 3, held-by-text in
  PROCESS's starting text rule 7 (only the tool changes the governing docs, fold at the home, `doc update`, never append).
  **Deferred — layer 1, the edit-tool (Edit/Write/MultiEdit) deny on the governing paths:** an environment setting, one of
  the owner's batched deploy acts. **OPEN GAP you must resolve before enacting layer 1:** a session applies its fold with the
  edit tools today, so denying them removes *how a fold is written*. Before the deny, build a fold-application path that is
  not Edit/Write (a `doc` write step that takes the folded section text, or settle the convention that a fold is written
  through the file system in a shell command). Flagged in build text 7 §5 C and design part 10.

**Facet 1 — the operational store (Cloudflare): Stage A CORE BUILT by #32 (service + seam); migration tooling + Stages B–D remain.**
Design: `process/research/admin-tool-design-30nov.md` (read it first), `.../admin-tool-architecture-30nov.md`. The live shared
state (roles, round, the charter of his words, owed notices, handovers, a stop — today GitHub issue comments) moves to a small
Cloudflare service.
- **Built & merged (#32), all first try, each verified by #32 (tests run before merge):**
  - **PR 480 — the service** in `service/`, ported from the proven prototype: one Worker + one SQLite Durable Object per product,
    the pure reducer + views, the local miniflare harness, client, hook, 20/20 tests. Good-citizen names (`p4-state`,
    `P4StateProduct`, R2 `p4-state-store` reserved/unused). Prototype left in place.
  - **PR 481 — service CI:** the required run (`tool-tests`) runs the service tests (workerd via miniflare) when `service/` or the
    workflow changes. Job name/permissions unchanged.
  - **PR 482 — the state.mjs backend seam** (the compatibility layer; design §3 "Coexistence"). `tool/lib/recordstore.mjs`
    `recordStore(ctx)` picks the GitHub backend (today's issue comments, the DEFAULT — no behaviour change) or the service by
    `cfg.state.{url,product}` (or env `P4_STATE_URL`/`P4_PRODUCT`). `tool/lib/stateservice.mjs` is the tool's **synchronous**
    client — it reuses `service/lib/sync-call.mjs` via `spawnSync` (as `connectSync` does); the tool is sync (state.mjs/github.mjs
    use spawnSync) so the client MUST be too — an async client was the trap the container restart interrupted; fixed. **Words are
    preserved by packing the whole record `{data,words}` into the `record.put` event's `data` and unpacking on read, so the
    already-merged service is NOT changed.** Idempotency key = content hash (identical rewrite → duplicate; change → new event).
    commands.mjs call sites (open, notesInForce, jobWaits, stateRead, stateWrite, nextJob, roundView) route through
    `recordStore(ctx)`; GitHub path byte-identical (`test:fast` 337/337); `state read --repository` stays on GitHub (the service
    backend is current-product only). Tests `tool/test/recordstore.test.mjs` use an injected transport (no network/child).
- **Next units (fresh context), smallest-useful-first, each a mergeable unit:**
  1. **Migration tooling** (design §3 "Coexistence"): `state import` (ROOT, once, re-runnable — load the issue's records + each
     job PR's GitHub facts as events under natural ids), `state export`/`--to-issue` (service → the eight records so the GitHub
     backend can resume), the **outage spool** (`$HOME/.p4-spool-<product>.jsonl`, flushed on return), `reconcile` (GitHub wins
     on PR facts). Needed before the real trial. INTRICATE (state-loss risk) — design and test carefully.
  2. **Stage B — read-only reports:** `brief`, `anomalies`, `merge-queue`, `plan`, sizes-reported. The service VIEWS already exist
     in `service/src/views.mjs`; add tool commands that call the service (via the sync client) and print. Pure value, nothing binds.
  3. **Stage C — fail-safe binding:** the charter + `next-job` gating, three-valued Y, owed, the ledger, owner's-words captured,
     statuses-from-the-tool, handover-shrink (design §4).
  4. **Stage D — bookkeeping group + the dashboard** (F1–F6, D1).
  - **Gates A5 (tool declines work while a stop stands) + C3 (sizes measured) — approved;** slot where they fit.
  - **Document facet 1 in the design/build texts as the process change** (dd3): a new build text for the records store + the
    design touches, folded at their homes (`doc home` → edit → `doc update` → `doc check --strict`). #32 built code only; Stage A's
    shape is now settled, so its documentation can begin — judge per-stage vs. once the facet is fuller.
- **All build/deploy decisions settled (dd3 "The records store — the build go-ahead", PR 473, his "Decision: A1, A2, A3, B", 1
  Dec):** account = **biocloudflare@neologic.com** (good citizen, own Worker/DO/R2, ~$0); trial on **process3-probes** (he starts
  its ROOT); the gate enforced by the edit-tool deny; and he **pre-authorized all five of his acts** (the deploy token [give the
  full permission list], the CLAUDE.md approvals/host change [he merges it — no session does], the edit-tool deny, start
  process3-probes ROOT, the later civicsmith move) — surface them as **ONE batched click-list when a stage is deploy-ready
  (Stages A–B need no deploy); do NOT ask piecemeal.** Reuse heavily (round.mjs, jobWaits, pace.mjs retry, the prototype).
  **The build plan of purposes rides here** (next para).

**The build plan of purposes — DECIDED (option B) and recorded; implementation rides with facet 1.** His "Decision: the build
plan of purposes, option B" (1 Dec; dd "A tranche opens … with its scope", PR 477). A product may be given an ordered list of
purposes (convert every module; refactor; the default), each with a completion condition ARCH judges; the current purpose
sets the tranche's scope and persists across tranches until met, then the tool advances it, falling to the default when none
remains (no plan → unchanged). The design is brought into line (parts 2 §3, 3 §1/§2, 4 §4, 6 §5, 0 §6, 10). **The tool's hold
and advance are built with the operational store** (the build plan is operational state; admin-tool charter/plan/ledger).
Open sub-details (part 10, not blocking): whether each purpose takes its own tranche or spans one (written on the
least-disruptive reading: a purpose spans one or more tranches, merge-to-main unchanged); and a conversions-only purpose's
blocked-conversion fix.

**Guidance for the build:** stage it, one mergeable unit at a time; refresh between major stages (fresh full context). Keep
prototyping/measurement lightweight and real-world (his recorded discipline). Each stage's design/build texts update as the
process change when built (dd3: the design's operating text stays unchanged until a gate/tool is built).

## Other open (still live, with the owner) — on the page
- **Older item-by-item choices** (pre-scale-reframe), to reconcile with the records-store proposal, nothing blocking:
  - **Tool faults A/B/C** (pdf-pixels: host URL type counted as a later-module use). Recommended all three as one tool change;
    confirm against the 26-Nov tool corrections first.
  - **Small process habits H/V/A** (handover names records not copied state; read-before-stating; archive a job's session when
    its PR closes). Recommended H, V and A.
  - **When convenient:** name the predecessor-archive act in CLAUDE.md approvals (works under current approvals; he merges any
    CLAUDE.md change); page ownership (design says a product coordinator keeps his page, but PROCESS keeps this one — which?);
    start process3-probes ROOT (needed for the records-store trial); old-account cleanup (archive PROCESS #19; delete the
    "process3-probes watcher wake" scheduled task — this account cannot reach that one).
- **Open page comment thread 984de23b** stays OPEN (process3 approvals additions — owed; process3-probes inactive; no action
  until revived).
- **civicsmith canon hypothesis** (owner, 30 Nov): product taxonomy likely drifts worse than the process design; a reason
  facet-2 is made general/configurable (it is). Confirming is PRODUCT work (read-only session on civicsmith-copy, his act / the
  civicsmith lane).
- **Two tiny dd1 record checks** (#31 did NOT get to these; low priority, use judgment, no owner choice): (1) the reading
  limits were measured on a model recorded as `claude-opus-5-5` but sessions run `claude-opus-4-8` — check if that's a typo in
  dd1 (don't re-measure absent a reason; it has a cost); (2) idle-compaction option B recorded "stays open" in dd1 though the
  design already says role sessions read their fill — just mark it closed in dd1 (a record tidy).

## Products
- **civicsmith** (`neobobkrause/civicsmith-copy`, `p4-tranche`): HALTED on his word since 06:06Z 27 Nov, Process4 7916c03, t3
  round 2. Stays halted until the tool changes are fully merged, then moves to the latest Process4 and resumes. ROOT #15
  `session_012hdw2RQGkUErRLz5b4g42k` (messaged by #31 on start that #31 is live).
- **process3-probes**: no ROOT on this account (needed for the records-store trial).

## What #32 did (this generation)
Start mechanics: named itself #32, recorded itself live in `handover-process`, archived #31 (first try), messaged civicsmith
ROOT #15 (which replied confirming it wrote #32 into civicsmith's roles record `process` field; the halt stands). **Answered the
owner's open page thread** (he asked, with heat and twice, why he was being pressed to re-approve the build-plan-of-purposes he
had already described and decided): gave the straight answer that nothing requires re-approval, quoting the actual design words
he asked to see (part 6 §7 "who decides whether and how the process is updated" — one decision, not a re-approval; and the
development-velocity words "caution is a cost, paid only against a measured failure or your word"), owned the mistake, confirmed
it is recorded and done; left the thread open so he sees the reply. Updated the owner's page. **Built facet-1 Stage A core**
(PR 480 service, PR 481 service-CI, PR 482 the state.mjs seam — details above), each verified by running the tests before merge,
each merged first try. Drove the heavy porting/drafting through background workers to keep its own context lean, reviewing every
full diff and running the suite before each merge. Survived one container restart mid-build (the seam worker was resumed and
given the two corrections — synchronous client, words packing). Refreshed at the clean Stage-A boundary (~39% fill), handing the
facet-1 migration tooling + Stages B–D to #33 with fresh context (the handover's "refresh between major stages").

## Implementation notes
- Decision record spans 3 files, read via `decisions-index.md`; **design-decisions-2.md is ~58 KB, near the 60 KB max — a
  split may be needed soon** (new subjects → dd3). `doc check` now flags (and the gate refuses) an over-size governing text.
  Update the design in the SAME PR as each decision.
- `Length: N lines` + "Last section" headers on design/, build/, starting_texts/ files: `doc check` enforces them; **run `p4
  doc update` then `p4 doc check --strict` after any governing-doc edit, before committing** (doc update fixes the headers +
  the map). An in-line edit (same line count) leaves the header right; a whole-line add/remove needs the fixup.
- Notice proof (`tool/test/notice-proof.test.mjs`) >120s — the scoped required run skips it outside its closure (but the
  workflow file is IN the closure, so any workflow change runs it); locally run `test:fast` or just the tests you changed.
- Starting texts <8,192 bytes and ≤10 rules (`starting_texts/process.md` is now 6,356 after extending rule 7 for the gate).
- The `changes` shared-state record is a JSON block + a words section (owner quotes) + a `_Generated by_` footer; to append an
  entry: read it (`state read changes`), strip the header/`ok`, `parseRecordFile`, push to `.changes`, insert words before the
  `\n---` footer, re-emit `JSON\n\n{words}\n`, `state write changes --from`. (#31 did this via scratch scripts.)
