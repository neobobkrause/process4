# The preparation brief (P): bringing a product's canon under the discipline gate (4 Dec 2026)

Research, not governed. Written by PROCESS for the owner's "Decision: N1, P, S2" and "Decision: build the discipline gate as
described, with two-level indexes and status-based archiving" (4 Dec 2026; `discipline-gate-04dec.md`, `read-budget-04dec.md`,
`arch-reading-04dec/`). Required before a product's first round (design part 6 §8; build text 7 §7). civicsmith first.

## How the owner starts it

- **Where:** civicsmith's repository (`neobobkrause/civicsmith-copy` by the conversion plan; the owner confirms), while
  civicsmith is stopped. One session, write-enabled, unattended, under that repository's own approvals. No other civicsmith
  session runs meanwhile.
- **Branch:** it starts from the newest tranche branch (`process.json`'s `tranche_branch`) and works on `work/canon-prep`.
- **The prompt to paste:** "You are the canon-preparation session for civicsmith in this repository, guided by PROCESS of
  Process4 (<PROCESS's session name>). Fetch the newest tranche branch. Clone https://github.com/neobobkrause/process4 into
  `$HOME/process4-main` (main branch) and run `npm ci` in its `tool/`. Read `process/research/canon-prep-brief.md` there in
  full and follow it. Name yourself `civicsmith canon prep #1`."

## What the session does, in order

`p4` below is `node $HOME/process4-main/tool/p4.mjs --as lane`, run from the repository root, each on its own line (the copy
`process.json` names may predate the gate). Read build text 7 §2, §6, §7 and build text 2d §7 in that clone first.

1. **Inventory.** List every document each role reads at start, with its bytes (`wc -c`), from the starting texts and the
   4 Dec measurements (`arch-reading-04dec/c-effect.md`, `d-other-roles.md` §6). Expected: ARCH — `process.json`,
   `process/ranking.md`, the module order file, `process/decisions-owner.md` (~19 KB), `process/decisions-arch.md` (~62 KB,
   over the 60,000-byte maximum), `process/waiting-for-arch.md`; the coordinator — the ranking page, `decisions-owner.md`;
   ROOT and the watcher — no product file; a lane — the ranking page, its research index, its design pages (plane-scope's
   `design.md` 25 KB), the UX lane's Screens and journeys index. Then the founding texts the ranking page names (principles,
   standards, requirements, `docs/development/DECISIONS.md`, `build/rulings-active.md`), read on demand. Send the table to
   PROCESS before changing anything.
2. **One home per subject.** For each subject stated in more than one document, choose its one home (the most specific
   text), fold the others to a pointer, and record the choice in the pull request's description. A text over 60,000 bytes is
   split by subject. Nothing the owner typed is reworded.
3. **Decision records, one file per subject (S2).** Both records — ARCH's and the owner's — become one file per subject
   (`process/decisions/arch/<subject>.md`, `process/decisions/owner/<subject>.md`), each opening `### Subject: <subject>`,
   its entries moved whole and in date order. The owner's dated words are moved byte for byte, never edited, merged or
   summarised. Each record keeps one index read at start (`process/decisions/arch.md`, `process/decisions/owner.md`), one
   entry per subject; the index's head says that a new decision goes into its subject's file, and a new entry is added only
   for a new subject.
4. **Two-level indexes.** Every index read at start (the two decision indexes, the ranking page, each lane's research index,
   the UX lane's design index) is a top index of **areas**, one entry each, pointing to an **area index** read on demand
   (`process/areas/<area>.md`; a lane's under its folder), where the items go. An area index stays under 12,000 bytes, split
   in two when over. A closed entry carries `**RESOLVED` or `**SUPERSEDED`; `p4 doc archive` moves it to the area's archive.
   Run it once at the end.
5. **Handovers.** `p4 state read` each `handover-*` record; any over 8,000 bytes is named to PROCESS (its own role rewrites
   it at its next start, and the tool refuses a larger write). Write nothing to the store.
6. **The config.** In `process.json`, add only:
   - `governing`: the groups of build text 7 §2 — the indexes (kind `index`), the area indexes and archives (`area`), each
     decision record's folder (`subject`), the founding texts kept as numbered sections (`section`) or whole (`file`).
   - `reading`: per role — `arch`, `coordinator`, `root`, `watcher`, `lane` — `{ "files": [ … ] }`, the product files read
     in full at start: the indexes and small fixed pages only. A file that grows as data (the module order file,
     `process.json`, `waiting-for-arch.md`) stays out and is read on demand. `lane` lists every lane's files (each lane reads
     those outside every lane's folder and those in its own). `root` and `watcher` may be `{ "files": [] }`.
   Write the **budgets** in `process/budgets.json` (role → bytes), not in `process.json`, so the approvals can reserve that
   one file and leave `process.json` to ARCH. Each budget is the role's product bytes as `p4 sizes` reports them at the
   prepared commit plus the process's own budget for that role (`process/budgets.json` in the copy `process.json` names,
   else that role's process-set bytes in the report), so a version move within the process's budgets refuses nothing.
7. **The map and the checks.** `p4 doc update` (writes the length headers and `process/governing-map.json`), then
   `p4 doc check --strict` and `p4 sizes --strict`: both must pass. `doc check --base` is not run here: everything moves once.
8. **One pull request.** Commit on `work/canon-prep`, `p4 push`, `p4 open --title "Prepare the canon: one home, two-level
   indexes, S2, reading and budgets"`. Its description lists each move (from → to), each subject's chosen home, the bytes per
   role before and after, and the `sizes` output. Then `p4 ready`.
9. **The approvals text.** Draft the sentence the owner adds to the product's approvals: that `process/budgets.json` is his
   alone to change, merged only by him, like `CLAUDE.md` and `.claude/settings.json`. Give it to PROCESS and the owner. It
   is placed as the product's approvals say (the coordinator's act, a pull request changing only that file); the owner alone
   merges it. Until it merges, the budgets are held by the gate but not yet reserved.

## What it may not do

- Change product code, tests, the module list, requirement files, `.github/`, `CLAUDE.md`, `.claude/`, or any `process.json`
  field other than `governing` and `reading`; write a shared-state record; start, message or archive a civicsmith session;
  deploy.
- Edit, reorder within a day, or drop the owner's dated words; delete any content (it moves, with a pointer).
- Merge the approvals text, or anything changing the owner's approvals. Merge its own pull request only on PROCESS's
  confirmation of the review and only as this repository's approvals allow; otherwise the owner merges it.
- Open a second pull request while one is open (one at a time). A refused act is reported, not reworded.

## Reporting to PROCESS

By message where this repository's approvals allow it, else through the owner: the inventory (step 1) before any change; a
question whenever the one home of a subject is not clear (PROCESS answers; a product matter goes to the owner); the pull
request's number when ready, with the per-role bytes; then a last message, and the session ends. Name the session in each
message.

## After it merges

The gate runs on civicsmith's pull requests once its `process.json` names a Process4 version carrying it and its
`.github/workflows/module-tests.yml` is that version's `shims/module-tests.yml`: a version move, ARCH's act on the owner's
approval (design part 6 §7), done after this merge. From then on `module-tests` refuses any change that lengthens an existing
home, restates another, or leaves a role over its budget; only the owner raises a budget. The roles' starting texts read their
`reading` files and, of the shared state, only their own records and the `brief`.
