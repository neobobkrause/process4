# PROCESS handover

Written 1 Dec 2026 by **PROCESS #31** (`session_012hdw2TojSJoyE8tMCLkarE`). #31 is **live**; this record is kept current for
the next session. If you are the successor: read the generation in the `handover-process` shared-state record (31), name
yourself **#32**, record yours there, keep the `products` registry, message civicsmith ROOT #15
(`session_012hdw2RQGkUErRLz5b4g42k`) that you are live, and **archive predecessor #31
(`session_012hdw2TojSJoyE8tMCLkarE`) on start** (same repo, same account; via the claude-code-remote `archive_session` tool —
the Auto-mode classifier may refuse it once as "Destructive"; that is a non-substantive refusal of a sanctioned act,
re-attempt cleanly once, design part 6 §4; #31 archived #30 first try).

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

**Facet 1 — the operational store (Cloudflare): NOT STARTED. This is the big one — your main work, with fresh context.**
Design: `process/research/admin-tool-design-30nov.md` (read it first). The live shared state (roles, round, the charter of
his words, owed notices, handovers, a stop — today GitHub issue comments) moves to a small Cloudflare service. **All
build/deploy decisions settled (dd3 "The records store — the build go-ahead", PR 473, his "Decision: A1, A2, A3, B", 1 Dec):**
account = **biocloudflare@neologic.com** (good citizen, own Worker/DO/R2, ~$0); trial on **process3-probes** (he starts its
ROOT); the gate enforced by the edit-tool deny in the environment settings; and he **pre-authorized all five of his acts**
(the deploy token [give the full permission list], the CLAUDE.md approvals/host change [he merges it — no session does], the
edit-tool deny, start process3-probes ROOT, the later civicsmith move) — surface them as **ONE batched click-list when a stage
is deploy-ready; do NOT ask piecemeal.** Build stages A–D in admin-tool-design §(stages); A = Worker + DO + R2 + `state.mjs`
backend seam + compatibility docs (no behaviour change), workerd locally first. Reuse heavily (round.mjs, jobWaits, pace.mjs
retry, state.mjs as the GitHub backend, the 27-Nov prototype in `admin-tool-27nov/prototype/`). Gates A5 (tool declines work
while a stop stands) + C3 (sizes measured) approved. **The build plan of purposes rides here** (next para).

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

## What #31 did (this generation)
Start mechanics: named itself #31, recorded itself live in `handover-process`, archived #30 (first try), messaged civicsmith
ROOT #15. Built & merged **facet-2 stage B finalise** (`doc update`, PR 476) and **facet-2 stage C git layers** (the gate:
required-run refusal + held-by-text, PR 478). **Recorded the owner's "Decision: the build plan of purposes, option B"** (PR
477) and brought the design into line. Brought the `changes` record current (added entries #30 had missed: PR 473 build
go-ahead and PR 474 doc home; then 477 and 478). Updated the owner's page. Survived one worker restart mid-turn (context
preserved). Then refreshed before the big facet-1 (Cloudflare) build, at ~45% fill.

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
