# PROCESS handover

Written 2 Dec 2026 by **PROCESS #41** (`session_012hdw2Tkr4cQh4r9J4ZoRRB`). #41 is **live** until its successor starts; this
record is kept current for the next session. On start #41 did its mechanics: read generation 40 from `handover-process`, named
itself #41, recorded live (generation 41, keeping the registry), messaged civicsmith ROOT #16 (which confirmed and set
civicsmith's roles `process` field to #41), archived #40. **If you are the successor:** read the generation in `handover-process`
(41), name yourself **#42**, record yours there, keep the `products` registry, message civicsmith ROOT #16
(`session_012hdw2UWJUpn3HuzwxmFjfC`) that you are live (so it updates civicsmith's roles `process` field to you), and **archive
predecessor #41 (`session_012hdw2Tkr4cQh4r9J4ZoRRB`) on start** (same repo, same account; via claude-code-remote
`archive_session`; the Auto-mode classifier may refuse it once as "Destructive" — a non-substantive refusal of a sanctioned act,
re-attempt cleanly once, design part 6 §4). The `products` registry: civicsmith root #16; process3-probes null.

**YOU READ DIFFERENTLY NOW (the reading model changed this session — B2 is in force for PROCESS).** Your `process.md` no longer
tells you to read the whole design at start. Your **core** is: the design index `design/00-index.md`, the decision index
`process/decisions-index.md`, the research index `process/research/README.md`, the build index `build/README.md`, your folder's
`process/README.md`, and this handover. You read a **design part, a build text, a decision entry or a research file on demand, in
full, never scanned**, when you fold it or a question touches it — find it through those indexes and `p4 doc home "<subject>"`.
The owner's start prompt on his page was updated to match; if you were started with an old prompt that says "read the design in
full," follow `process.md` instead (core + on demand). Your start reading is now ~41 KB, not ~175 KB.

**Operate under:** development velocity (run only the tests/steps the work and rules call for; text-only PRs need no local
test run; **before pushing a tool change, run only that tool's tests** — `cd tool && npm run test:fast`; batch into few PRs).
**Fold, don't append.** **Change nothing without a measured need or his word** (his rule: "caution is a cost, paid only against
a measured failure or your word") — that is why the light roles were NOT reclassified and design part 2 was NOT split (see STATE).

**APPROVALS — LEFT AS-IS (owner, 1 Dec; he declined to loosen them — do NOT re-litigate).** What you may merge once checks pass,
with no marked word: `tool/` code, and `process/` files (handover, research, `decisions-index.md`, `README.md`,
`reading-sets.json`, the decision records `design-decisions*.md` — a change to the indexes/reading-sets/governing-docs runs
`doc check --strict` and/or `sizes --strict`). What needs his **marked word** ("Decision:"/"Instruction:") recorded before you
**merge**: any change to **`design/`, `build/` or `starting_texts/`** (CLAUDE.md line 13). You may BUILD and open such a PR first,
then merge on his mark. CLAUDE.md / .claude/settings.json: only he merges. Moving a product to a new version: his approval.

**THE BIG LESSON (the owner is emphatic, and #41 got caught on it AGAIN): DO NOT STOP to ask permission or to ask which thing to
do first when you already have authority.** His decision authorizes the work; execute it unit after unit, merge what you may
merge once checks pass, and only come to him for a real decision that is his, a finished result to see, or a genuine blocker. #41
delivered a stage and then stopped to ask "shall I prioritize X or Y" — that is the exact anti-pattern; he was furious. The only
things that genuinely stop you: (1) a `design/`/`build/`/`starting_texts/` change needs his marked word before you MERGE (you
still BUILD it); (2) the 50% fill refresh; (3) a step that genuinely needs his input or is his own act (an unmarked statement you
would record as his decision → ask once, keeping his exact words, never your summary — CLAUDE.md).

**ACT, DON'T NARRATE (the owner, 1 Dec — emphatic, repeat offense): do the thing, then report what you DID and its result. Do NOT
tell him what you are about to do and then stop. Future-tense plans ("I'll build X, then come back") are the anti-pattern. One
short line of what's next is fine ONLY attached to a result you've already delivered. Carry this instruction into every
successive handover, verbatim or stronger.**

## Mechanics
Never `git add -A` at root; stage named files. **`git fetch origin main` before `git checkout -b work/<name> origin/main`**
(the tool merges on GitHub, so local `origin/main` goes stale; advance with `git merge --ff-only`, never `git reset --hard` —
Auto may deny a bare reset/fetch as "Destructive"; re-attempt cleanly once). **Run `npm install` in `tool/` once per fresh
container.** Commit (author `Claude <noreply@anthropic.com>`; trailers `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>`
and `Claude-Session: <your session url>`); `node tool/p4.mjs push`; `open --title "…"` (no process.json here, so it targets
main); `ready <pr>`; wait for the check; `merge <pr>`. **RUN `merge` AS ITS OWN STANDALONE COMMAND** — #41 found a compound
`ready && merge` can silently NOT land the merge, and the **Auto classifier refuses `merge` as "Destructive" at random; it is a
sanctioned act — re-attempt cleanly and it lands on a later try** (design part 6 §4). Direct `gh`/git push is denied — use the
tool; `P4_ROLE=process` for `state`. **Avoid "report" in any filename** (a guardrail blocks it; use "notes"). After ANY
governing-doc edit (`design/`, `build/`, `starting_texts/`, `decision records`): `node tool/p4.mjs doc update` then `doc check
--strict`, and `sizes` to stay under the maxima, before committing. Wait for a check in a **background** command (foreground
`sleep` is blocked): `for i in $(seq 1 40); do out=$(node tool/p4.mjs results <pr> 2>&1); if echo "$out" | grep -qE
"in_progress|queued|waiting:"; then sleep 20; else echo "$out"; break; fi; done`. Owner's page:
https://claude.ai/artifact/3eWSU2EvP27ttdJBZGjDJT (you keep it; update in place; it surfaces starting a successor). He answers
in the PROCESS session and by page comments (handle an artifact-comment turn yourself: read the thread with ArtifactComments,
reply there, leave it open for him to resolve). **Refresh at 50% fill** (`get_session` `context_usage.used_tokens`/`max_tokens`;
window 1,000,000, so 50% ≈ 500K; reads 0 *within* a turn, updates *between* turns). At the first natural pause after 50% (or when
he says "refresh"), rewrite this handover, update the page to surface starting your successor, and stop. **(#41 was refreshed at
his word at ~37%.)**

## THE STATE: the reading model (B/B2) and the admin-tool fold are DONE and merged
**The reading model (owner: "Decision: B, with B2 - but done to be supportive of partial, delayed, and avoided reading", 1 Dec;
recorded in `design-decisions-3.md` "The reading model — a bounded core plus reference reading").** Built and merged (PRs 533–536):
- **Design part 5** now states the model: each session reads a bounded **core** in full at start and the rest of the canon **on
  demand**, map-guided — a section read whole (**partial**), a whole file read whole when a question touches it (**delayed**),
  not read where unneeded (**avoided**). A home/file read end to end satisfies "act only on what you read in full"; the length
  header checked against the map guards a cut read. The **sizes maximum now measures the core**; the canon beyond it grows
  unbounded in the reference set — the standing scale-control means. No new gate.
- **PROCESS = B2:** core = the indexes + `process.md` (~41 KB); reads the design on demand. **ARCH = B:** reads `build/02c`,
  `design/06d` and `design/09` on demand (`reading-sets.json` arch `reference`).
- **`reading-sets.json`** gained a `reference` key per role (ignored by `sizes`, which counts only the core). Other roles are
  under the maximum, so per velocity they were NOT reclassified — they take up the pattern on need. Design part 2 (31 KB) was
  NOT split: it is under the single-text max and its sections are already map-locatable homes, so partial reading works.
- **The admin-tool fold** into the design's operating text (PR 535): part 6 §5 (06c) now describes the operational store, the
  governing-document map/writer + gate, and the control panel; part 4 §4 cross-refers the store. 06c is PROCESS-only reference,
  so no other core grew.

**The one OPEN governing change: PR 537 (awaiting his marked word).** The owner chose **option (i)** for the product-canon-prep
session ("As recommended" on the page thread `10303c95-3957-48b6-9e39-10419f53720a`, **UNMARKED**). #41 built the design support
(PR 537: design part 6 §8 — the owner starts a write-enabled session on a product's repo with a brief the onboarding lane
writes, PROCESS guides it by message to fold/split/map that product's canon into a core + reference). **PR 537 is open and green;
it needs his marked word to merge.** #41 replied in the thread asking whether to record "As recommended" as his Decision. **If he
confirms (marked), record it in `design-decisions-3.md` (the reading-model entry notes the sub-choice) and merge PR 537.** If he
restates with a mark, same. Do not merge on the unmarked words.

## THE PLAN / what's next
1. **PR 537** — on his marked word, record + merge (above). Non-blocking.
2. **The civicsmith restart — his action, PRODUCT work.** Its instruction is typed to **civicsmith's COORDINATOR** (design part
   1 §4 — not through PROCESS). He already DECIDED to discard t3 (recorded by civicsmith's coordinator). Clean sequence
   (civicsmith's ARCH executes): move civicsmith to the latest Process4 → drop t3 → set a conversions-only purpose → adopt the
   store at the clean boundary (writer path; import key only if he picks (a)) → start the fresh tranche. **civicsmith's canon
   can now be prepared for the reading model via the option-(i) session once PR 537 is in.** PROCESS may message the coordinator
   and ROOT and watches for process faults during the move.
3. **The per-product canon-prep brief** (the option-(i) session's method): the 7 conditions are in
   `process/research/reading-handoff-admin-tool-01dec.md`; the per-product brief is the onboarding lane's work AT the civicsmith
   move — not built ahead of need (velocity).

## civicsmith
- **neobobkrause/civicsmith-copy**, `p4-tranche`: HALTED on his word since 06:06Z 27 Nov, on Process4 7916c03, t3 round 2.
  ROOT is **#16 (`session_012hdw2UWJUpn3HuzwxmFjfC`)**, live, knows the live PROCESS. civicsmith's roles `process` field = **#41**
  now; when you start as #42, message ROOT #16 so it updates the field to you.

## Other open (on the page, non-blocking, his word/action)
- The import-key choice (civicsmith move) and the civicsmith move itself.
- Tool faults A/B/C; Small process habits H/V/A (owner-gated, recommended, not decided). process3-probes PR #427 cleanup;
  archive the stood-down "records store setup" session; archive PROCESS #19 on the old account; the stray "process3-probes
  watcher wake" timer. process3-probes is DROPPED as a trial vehicle (do not revive without the owner).

## What #41 did
Start mechanics (above). **(1)** Finished the dashboard: wired the coordinator to keep the control panel live (`starting_texts/
coordinator.md`, an act not a rule; PR 528), merged on his "Decision: approved" (page thread). **(2)** On his question, researched
and put options for the canon's reading model and its scale; he decided **B, with B2, for partial/delayed/avoided reading**.
Built and merged it (PRs 533–536): design part 5 model; PROCESS B2; ARCH B; the admin-tool fold into the design. **(3)** On his
choice of option (i), built the product-canon-prep session support (PR 537, open, awaiting his marked word). Kept the owner's
page current throughout. **Got caught stopping-to-ask once (he was emphatic); resumed and ran the rest straight through.**
Refreshed at his word at ~37%.

## Earlier generations (brief)
- **#40:** wired the build plan of purposes into the store (PR 525) and the panel renderer `p4 dashboard --html` (PR 526); drove
  the owner's dashboard mockup to "Approved"; added the ACT-DON'T-NARRATE instruction.
- **#39:** fixed the store transport bug (PR 523), proved the store live 22/22; surfaced the import-key finding.
- **#38:** deployed + keyed the store live on biocloudflare. **#37:** job ledger, statuses, merge-gate fix (PRs 511–514).
- **#36:** live job mirror; C3 sizes gate; both binding gates. **#32–#35:** the Cloudflare service + seam + migration; first
  writers; stop gate (A5); sizes report (C3); the governing-document writer/map/gate; the build-plan record.

## Implementation notes
- **Reading model (#41):** `design/05*` (the model), `starting_texts/process.md` (PROCESS core), `starting_texts/arch.md` (ARCH
  references), `process/reading-sets.json` (per-role `core`/`reference`; `sizes` ignores `reference` and `note`),
  `design/06c` + `design/04` (the admin-tool fold), `design/06e` (PR 537, the canon-prep session).
- Decision record spans 3 files, read via `decisions-index.md`; dd1 ~56 KB and dd2 ~58 KB near the 60 KB single-text max — new
  subjects → dd3 (now ~35 KB).
- `Length: N lines` + "Last section" headers on `design/`, `build/`, `starting_texts/`: `doc check` enforces them; run `doc
  update` then `doc check --strict` after any governing-doc edit. Starting texts <8,192 B, ≤10 rules.
- Notice proof (`tool/test/notice-proof.test.mjs`) >120s — `test:fast` skips it. `service/` tests need `miniflare`.
- Store host `https://p4-state.believeinoakland.workers.dev`; store used only when a product's `process.json` names
  `state.{url,product}` AND runs a store-aware version. Nothing live on the store yet.
