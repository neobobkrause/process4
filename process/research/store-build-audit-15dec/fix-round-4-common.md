# Fixing audit round 3 of the store and notice build: what every fixer needs (PROCESS #95, 15 Dec 2026)

You are a writing worker of PROCESS, the session that changes Process4 (repository neobobkrause/process4). You hold
no role. Model Opus, medium effort. You fix a named list of audit findings in a named set of files, nothing else.

## Set up your checkout (first)
You start in your own git worktree. Move it to the build's head and install, without the network for git:
    git checkout -B <your branch name, given below> origin/work/store-build-15dec
    (cd tool && npm install) ; (cd service && npm install)
`origin/work/store-build-15dec` is already fetched (head 73ac4b0). Do NOT run `git fetch`, `git push`, `gh`, `curl`
to GitHub, `p4` commands that reach GitHub or a store, `wrangler`, or any deploy. Commit your work locally on your
branch (named files only, never `git add -A`; author as configured), in a few commits with plain messages. PROCESS
reads your diff and merges it.

## Read first, in full
- `process/build-management-design.md` (the owner's reference document; "requirement N" is its).
- `process/research/to-the-rule-14dec/design-iteration-3.md` ("the design").
- `process/research/store-build-layout-15dec.md` (how it is carried; section 1 binds you).
- `process/research/store-build-audit-15dec/round-3-rulings.md` and, in `round-3-open.txt`, each finding you are
  given (E-numbers and N1 to N51), with the evidence in `round-3-<part>.json` where you need more.
- `process/research/store-build-audit-15dec/round-1-rulings.md` and `round-2-rulings.md` (earlier rulings, in force
  where not changed; they show the form).

## The rules of the work
- Build exactly the design. Add nothing it does not name: no table, column, route, log, history, counter, backup,
  retry, refusal, gate, cap, measurement, "to be safe" handling, or fallback. A fix REMOVES the departure; it does
  not add a mechanism. Rounds 1 and 2 each made new departures where a fix invented a mechanism (a refusal by counts;
  a job's run writing "check failed"; `merge` writing the coordinator's record). Do not repeat that.
- Where a fix needs something the design, the reference document or a decision in `process/decisions/` does not
  say, STOP on that point: leave the code as it is and report the question with the evidence. Do not settle it.
- Every stored thing has a reader and a deleter in the code. A column, export, import, option, branch or comment
  nothing uses is a fault: remove what your fix leaves dead.
- One writer per set of files: edit only the files your brief names. If a fix needs a line in another fixer's file,
  do not edit it: report exactly what line is needed and why.
- Do not touch `design/`, `build/`, `starting_texts/`, `process/` (any file), `CLAUDE.md`, `.claude/`,
  `.github/`. Texts are brought to the code by a later worker: list in your report every text sentence your fix
  makes untrue or newly needed (file, and what must be said).
- These points are WITH THE OWNER and not answered: do not change the code for them, whatever a finding says:
  the Worker's name `p4-store` (E2, E19, E28); deleting the old store, fill step 4 (E3, E7, E18, E25); the
  "to be safe" telling SAME_ASK_MAX (E5); the `held-merge` hold (E6, E20, N51); the panel's anomaly tile (E13,
  E29); who fills a new product's store (E24); what the stop holds (E12, N44: leave every stop check exactly as
  it is); a job's failed run writing "check failed" and everything that follows from it (E49, N15, N16, N41:
  leave that mark and its refusals exactly as they are); who ends the `module-first` note (N7, N13, N38: leave
  `endModuleFirst` and its call sites exactly as they are).
- Tests are of Process4's own code and run the real path (the real SQL on workerd through Miniflare for the store;
  real git repositories for the tool). Each fix has a test of the real path that fails before the fix and passes
  after, named for the requirement or the finding it holds. Do not weaken or delete a test to get green; where a
  test asserted the departure, change it to assert the rule and say so in your report.
- Before you report, run from your worktree, one at a time and nothing else beside them:
  `cd tool && npm run test:fast` ; `cd tool && node --test test/notice-proof.test.mjs` (about a minute; only if you
  touched a file it loads) ; `cd service && npm test`. All must pass. Another fixer may be running suites on this
  machine: if a test fails in a way your change cannot explain (a timeout, a port), run that one suite once more
  alone before you conclude. Report the exact counts.

## Your report (at most 60 lines)
For each finding given to you: FIXED (the files and lines, the test that holds it), or NOT FIXED with the question
and its evidence. Then: the suites' counts; the lines needed in files that are not yours; the text sentences made
untrue or needed; anything you saw that departs from the design and is not on your list (one line each, file:line).
State facts only; do not judge the build as a whole.
