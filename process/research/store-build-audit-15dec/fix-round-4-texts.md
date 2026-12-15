# TEXTS (round 4): the governing texts brought to the fixed code and to the owner's answers

You are a writing worker of PROCESS #95, the session that changes Process4 (repository neobobkrause/process4).
Model Opus, medium effort. You hold no role. You change TEXTS only: `design/`, `build/`, `starting_texts/`,
`process/decisions/` and `process/decisions-index.md`, `process/requirements-register.md`,
`process/research/store-build-15dec.md`, and the generated `process/governing-map.json`. You change no code, no
test, no `--help` line (report those), and never `CLAUDE.md`, `.claude/`, `.github/`, `process/approved-changes.md`,
`process/budgets.json`, `process/build-management-design.md`, `process/research/to-the-rule-14dec/`.

## Set up
You start in your own git worktree at the default branch. First:
    git checkout -B fix4-texts work/store-build-15dec      (the LOCAL branch; do not fetch)
    (cd tool && npm install)
No `git fetch`, `git push`, `gh`, network, deploy. Commit locally on `fix4-texts`, named files only.

## Read first, in full
- `process/build-management-design.md` (the owner's reference document) and
  `process/research/to-the-rule-14dec/design-iteration-3.md` ("the design").
- `process/research/store-build-15dec.md`, above all "His answers to the nine points": his words of 15 December.
- `process/research/store-build-audit-15dec/round-3-rulings.md` (its last section, "Texts") and in
  `round-3-open.txt` the findings named below; `round-3-texts.json` for their evidence.
- `process/decisions/README.md` (how the record works: his exact dated words are never edited; an entry states the
  rule as it now stands, rewritten in place, with his words quoted and dated) and `design/05b-records-of-decisions.md`.
- `build/07-the-governing-documents.md` section 6 (the discipline gate) before you edit any governed text.
- Each text in full before you change it.

## The rules of the work
- A text says what the code at this head does and what the design and his words hold; nothing more. Check each
  sentence you write against the code (file:line) before you write it. Where the code and the design differ and
  no answer of his covers it, do not paper over it: report it.
- Fold, never append: a rule is stated once, at its one home (`node tool/p4.mjs --as process doc home <words>`
  finds it); other places point to it or say it in a clause. No history in `design/` (no "was", "formerly",
  dates of change): only the rule as it stands. History and his words live in `process/decisions/`.
- His words are quoted exactly, with the date and where he typed them ("15 December 2026, typed in PROCESS #95's
  session, unmarked" for the answers to the nine points; "decision: 4. as recommended" is as he typed it). Never
  alter a quotation already in the record.
- No governed home may grow: where you add a sentence, shorten or remove what it replaces. A starting text stays
  under 8,192 bytes and at most ten rules (arch.md is AT ten: fold, do not add one). If a text cannot hold what
  it must within its size, stop on that text and report.
- After your edits: `node tool/p4.mjs --as process doc update`, then
  `node tool/p4.mjs --as process doc check --strict --base origin/main`, then
  `node tool/p4.mjs --as process sizes --strict` (each alone on its line, from the repository's root). All three
  must pass; commit the map. Then `cd tool && npm run test:fast` once (texts the tool fills in and reads are tested
  there). Report the outputs' last lines.

## What to bring (each: find every place that says it, make each true)

### A. The owner's answers of 15 December (record each in the decision record with his words, and bring the design, build texts and starting texts to it)
1. Point 1 and 2, the store's service: the new store is deployed under the existing name `p4-state`, by PROCESS,
   inside the product's move (after the old data is read out, the product stopped); the old store's data is dropped
   by a later deploy of `p4-state`, on his instruction, after the move is confirmed; no second service; his
   approvals unchanged. Until then the Worker keeps a stub of the old class (service/src/store-worker.js,
   service/wrangler.toml: migrations v1, v2). Places: build/05 sections 8, 9, 12; design/06e (line 14 "which is
   then deleted"); design/09-hosting-cloudflare.md; design/10 if it lists it open; process/decisions/admin-tool.md
   or store-notice-design.md (whichever is the home: use `doc home`). Say as not proven: Cloudflare's
   documentation does not say whether the old data stays reachable by redeploying the old code, or how long
   deleting about 9 GB takes.
2. Point 3: the one telling "to be safe" stays (a part whose written form is over about a megabyte is taken as
   changed; the measured failure of 10 December). Home: process/decisions/who-is-told.md; design/02 section 7 in
   a clause if it states "no telling to be safe" absolutely.
3. Point 4: his hold on one named merge stays ("decision: 4. as recommended"). The design's sentence that the
   merge's refusals are the document's own and the tool adds none gets, at its home in design/ and build/01b
   command 6, the clause that his `held-merge` note also holds the pull request it names. `merge --help` should
   name it: report the line (tool/p4.mjs is not yours).
4. Point 5: the panel's anomaly tile is gone; process/decisions/panel-age.md is brought to that (the 4 December
   decision's words stay quoted; the rule as it now stands says the tile is not shown, by his answer of 15
   December); remove its pointer to the deleted service/src/views.mjs.
5. Point 6: ARCH fills a new product's store as its first act; ROOT's bring-up list still names the step and ROOT
   sees that it was done before anyone reads the store. process/decisions/state-bring-up.md (subject, rule, his
   words of 2 December kept, his answer of 15 December added; the index line); starting_texts/arch.md and root.md;
   build/05 section 12; design/06e or 07b where bring-up is listed.
6. Point 7: what the stop holds: "The stop holds everything of the build: handing out, opening a job, a check
   session, every job's merge, a tranche's opening, its end and a drop. A pull request that is not part of the
   build still lands: a version move, a record of your words." Read the code for exactly what is refused
   (tool/lib/build/merge.mjs refusal; service/src/store/reads.mjs mergeCheck; tranche.mjs drop and trancheOpen;
   jobs.mjs open; check.mjs). Places: design part 4 section 10 and part 6 section 7 (homes on main), design/03b,
   build/01b (merge, drop, open), process/decisions/round-stop.md or update-keeps-stop.md (home by `doc home`),
   coordinator.md and lane.md (their record pull requests merge under the stop: N44 is closed by this), arch.md.
7. Point 8: a job's own failed run marks no notice row; only a check session's fail writes "check failed".
   process/decisions/job-tests.md:17 and wherever else it is said (build/05, 05b, job.md, arch.md). Say once, at
   its home, what the tool does not hold: a job that fails and then answers "nothing to change" acts against its
   text.
8. Point 9: the store's merge step takes a `module-first` note out when it records that module's job's merge;
   `merge` writes no record. build/05 section 2 (one writer each: the store's step is named for this note) and
   section 3 (the row, line 82); design/04 where the standing notes' writer is named.

### B. Round 3's text findings (round-3-open.txt)
N35 (arch.md rule 5 and the scope: read design/03b on a narrowed scope and tool/lib/build/controls.mjs and
records.mjs; the text names only acts the tool does); N36 (build/05c section 6: "asks less", as design/02 line 99
and the code); N37 (what ends a design question: now the module's count of failed runs, three or more; ended by
`question settle`, by a provider's fault taken off that brings it under three, or by the module's job's merge:
arch.md rule 2, build/05 section 9, build/01b); N39 (how ARCH names a meaning in a job's work: find the design's
sentence and the code's route; if no command carries it, say what the code does and report it for the owner; do
not invent a route); N40 (job.md: when `p4 test` stops on a merge not yet recorded, the job tells ARCH and runs it
again); N42 (who-is-told.md's pointer to the renamed subject); N43 (store-build-15dec.md's lists: complete and fair;
see D); N45 (root.md "where your state service is configured"); N46 (build/01 section 6: the suites' triggers as
tool/lib/selftest.mjs has them now); N47 (build/01b command 6 and job-commands.md point 3: merge's wait as the
code does it: a run that ended in failure is waited on for the ten minutes; do not alter his 11 December words);
N48 (build/05 section 9: a push lease keeps no role); N49 (build-plan-redesign.md: restore the owner's 9 December
words dropped, and state the rule as the build carries it: which commands refuse on an unfilled store); E64 (the
same entry's points 6 and 7 no longer disagree; the on-demand comparison is gone and listed for him); N33 (the
register's suite counts: fast 585, proof 11, store as `cd service && npm test` gives; run nothing but read the
counts PROCESS gives you here: store 100 or more: write "see the self-test record" if you cannot confirm); E30
(nothing installs the product for any session: say so once where the check session is described in build/, as
not built, listed for the owner).

### C. What the first two passes of fixes changed (make every text that describes these true)
- The design question lives with the module (no cell on the job's row): build/05 section 9 jobs row; build/01b
  commands 3 and 15; arch.md rule 2.
- `module-first` only orders the plan: build/01b command 3, arch.md rule 2, build/05 line 82: drop "unless the
  owner's module-first note names it" / "save on his word".
- `open --module` refuses a frozen module, one with no work the purpose and scope allow, and one whose only work
  is notices on which no check has failed.
- A flaw handed back twice is no longer work (it is ARCH's design question).
- Notice rows are work under every purpose that sends notices.
- `ready` refuses where a notice reached the module after the run at the head (job.md).
- `merge --meaning` is refused on a job's pull request (the job uses `push --meaning`); where the merge was
  already recorded it names the modules not told (build/01b command 6; arch.md rule 3).
- No uses file is read from a product anywhere (`p4 check`, `p4 uses`).
- The preflight uses the "asks less" mark and tells nothing of files before the first push.
- The notice proof runs the store's own merge step on workerd (register; build/01 section 6).
- `service/lib/store-local.mjs` moved to `service/test/`.
Use `git log --stat 73ac4b0..HEAD -- tool service` and the diffs to see exactly what changed.

### D. process/research/store-build-15dec.md
Keep his words and the record of his answers untouched. Rewrite "Told to him, and open" as what is now true:
nothing of the nine is open. Then one list, "Small stated departures, for the final plan", complete: an older
merge resent after its rows are deleted is refused, not answered (E4); the records keep a version and refuse a
write from an older copy (E38); a constant with no stated type tells when its value changes (E42); Cloudflare's
per-request logs are kept (E31); the workflow file's comment on the suites is out of date (E53); the on-demand
comparison of the store with GitHub is gone (E64); walks stay on GitHub (E14); the verdict comment's author is not
checked (E15); the preflight can still warn of a widening or an addition inside a part (E8); nothing is measured
at civicsmith's size and step 0 is not done (E32); nothing installs the product for a session (E30); ARCH's test
of a pull request that is not a job's can be run again at the same commit (N20); a copy of a copy is told one
level only (N11); "the module that handed a flaw back is finished for the round" is not built (no row says in
which round a flaw was handed back: N23); the old store's data is dropped by a deploy of PROCESS's, on his
instruction, though the reference document says a deploy changes no stored data; and whatever of section B you
had to leave.

## Your report (at most 60 lines)
For each lettered item: done (files), or left with the question and evidence. The three commands' last lines and
the fast suite's counts. The `--help` lines or code comments that are now untrue (file:line, what they must say).
Any place where a text and the code still differ. The final commit of `fix4-texts` and your worktree's path.
