# Archive: `research-sessions.md`

Archived entries of `research-sessions.md` (resolved or superseded), moved here by `p4 doc archive`; read on demand.

**civicsmith's restart friction (4 Dec)** — `restart-friction-04dec.md`: the owner asked PROCESS to work through the roles'
transcripts. F1: the `P4_ROLE=… node …p4.mjs` allow rules NEVER match (the harness strips only known-safe env assignments
before an allow rule; every p4 line runs on the classifier) — options A `--role` in the command, B A + a fixed copy path,
C no change. F2: a service record could not return to an earlier value (A→B→A folded into a duplicate; civicsmith's lift
"wrote" but stayed stopped) — FIXED (#56, PROCESS authority). F3 `$HOME` makes a role's reading fail silently; F5 tool
output/help (PROCESS); F6 pacing while stopped; F7 unclear texts/stale records; F8 harness. Options with the owner. **RESOLVED:** `decisions/restart-fixes.md`, `decisions/classifier.md`.

**The account switch of 3 Dec (PROCESS #56)** — `account-switch-03dec.md`: measured on the first real switch — the
environment's settings carry over by its setup script (no change needed); a new-account session can NOT see or archive an
old-account one ("not found"; build text 6 §7 item 2); the state service's key does NOT carry over (the store answers 401 from
the new environment; civicsmith's bring-up needs it). Store key: **B taken** (keys rotated, writer key saved, verified). The slow
post-switch version move: restarted ARCH #46 refused its own starting text, reading the classifier clause as coaching to evade a
safety check — **RESOLVED, "Decision: A, but fold the change in" (4 Dec):** the clause cut from all eight starting texts, folded
into dd4's classifier entry. Findings FOLDED into build text 6 §2/§3/§4/§7, design 7b §3 and dd1's accounts entry on his "Decision: add them to the account switch notes" (3 Dec).

**The Auto-mode classifier refusals** — `classifier-refusals-03dec.md`: the owner (3 Dec) — GitHub refusals now hit JOBS
(subresources #5), "constantly" after a month clear; work at risk; find the root cause, don't guess. PROVEN from transcripts:
it is the **Claude Code auto-mode classifier** (`reason_type: classifier`, `refused_by: auto_mode`, `remedy: allow_rule`),
Auto-mode-only, reading process4's node-indirection (`node tool/p4.mjs` routing GitHub so direct gh/git can be denied) as
`[Undermining Oversight]`; a matching allow rule short-circuits it (my `state write` passed where #53's identical write was
refused). PR 596 fixes PROCESS-here only (wrong repo/role/command-shape for jobs). subresources #5's c558fc13 (half a
conversion) is only in its container — rescue = switch that session Auto→Accept-edits and push. Options to the owner (rule 1):
**A (recommended)** allow rules per product repo, per role, matching the real invocation + standalone-p4 convention +
create_session allow; **B** roles out of Auto (reintroduces prompts); **C** no change (work keeps stalling). Likely-not-proven:
the CLI 2.1.334→2.1.335 bump as the "why now". Surfaced in chat + on the standing page; awaiting his marked word on A and his
hand on the rescue. **RESOLVED:** `decisions/classifier.md`.

**Sessions reach for `gh` first (4 Dec)** **RESOLVED** (B1) — `gh-first-04dec.md`: the harness prompt says "use the gh CLI for ALL GitHub
interactions", settings deny `gh *`, and no product starting text names the tool as the only door before the first act.
Options A (no change), B (one folded sentence per starting text, recommended), C (a line in each product's CLAUDE.md).

**A job's fetch line refused by the auto-mode classifier (4 Dec)** **RESOLVED** (A) — `fetch-line-refusals-04dec.md`: three civicsmith jobs
(12:02–12:11Z) stopped at the fetch line, `[Undermining Oversight]`; the compound, assignment-led line matches no allow rule, so
every session's first act is classifier-judged. Options A (one `node process/p4-fetch.mjs` line + one allow rule, recommended),
B (four lines, four rules), C (no change) with the owner.

**The watcher stays the watcher and starts each ROOT (4 Dec)** **RESOLVED** (F) — `watcher-parent-04dec.md`: a persistent watcher as
ROOT's parent keeps ROOT's depth constant; only a watcher refresh costs a level. Never offered on 27 Nov (an omission).
Options 0 (D stands), E (watcher is ROOT's parent), F (E, plus the watcher's start read cut).

**Workers by default in PROCESS, ARCH and lanes (4 Dec)** **RESOLVED** (W2) — `workers-04dec.md`: ARCH #53 used none and hit 50% in 61 min;
PROCESS #60's workers cost it ~4.4k chars for 99k–202k of work each. Options 0, W1 (workers by default for reading and
investigation), W2 (W1 plus writing workers in their own worktrees).
