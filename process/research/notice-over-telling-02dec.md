# Notice over-telling: a `^` place told of every earlier module when a test can't be fully read (2 Dec 2026, PROCESS #43)

The throughput-blocking over-telling (handover backlog item 2a), confirmed on the new version 69cb208a by civicsmith
court-citations #4 (PR 1847) → ARCH #38 → coordinator #18. A tool-correctness fix for a process fault: it **completes the
owner's already-approved Group 1 fold**, so PROCESS authority, no new marked word.

## What was measured (civicsmith, exact facts from ARCH #38)
- court-citations was told of record-grammar's merge with reason "…a place outside the coding standard that may refer to
  **any earlier module**" — the reachCannot fallback. record-grammar is **not** among court-citations' transitive providers
  (its uses file names providers `["setup-words"]` only).
- The told places are court-citations' own **code** `^` places (R1/S4 in build.mjs; e.g. `JSON.parse(readFileSync(own
  pins.json))`). The computed imports that trip the fallback are all in its **test** file
  (`import(pathToFileURL(out))`, `import('../index.mjs?r8=…')`, data-file imports); its code files have none.
- One such notice reached ~45 modules and spent most of ARCH's hourly write share; 8/8 told jobs closed with nothing to
  change — pure waste that stalls the round.

## Diagnosis (in the tool, confirmed)
`reachOfUser` (notice.mjs) resolves a `^` (PROVIDERS) place to the module's transitive providers via `transitiveReach`
(usesfile.mjs), which returns `cannot=true` if **any** file in the whole dependency closure — tests included — has an
unreadable import/path (a computed `import()`, an own-package import it can't follow, or a program/file started by a
variable path, e.g. `spawn(execPath, [WORKER_FILE])`). When `cannot`, every `^` place of that module fell back to **every
earlier module** (`anyEarlier = may.includes('*') || (providersPlace && reachCannot)`). Common, harmless **test**
machinery (a test spawning the module's own worker, importing its built output/data, or re-importing itself) therefore
made the module's **code** `^` places hear of every earlier module on any change.

This contradicts the owner's **Group 1 fold** (design-decisions-3.md): "an outside-standard place reaches only its module's
transitive providers, **not every earlier module**; `mayRefer: '*'` only for an unresolved computed import." The
`reachCannot` broadening is an incomplete implementation of that approved narrowing.

## A wrong first attempt (reverted)
Computing the reach from **code only** (`srcOnly`) under-told: reports' **test** cleanly imports bookings, which makes
bookings a real provider of reports (glossary: a module's tests are part of the module), so excluding tests dropped a
legitimate tell. The notice-proof gate caught it (9/10 cases, reports among the drops). Reverted. Lesson: a module's
Rule-1 reach **includes** its tests' clean imports; only the `reachCannot` **broadening** was wrong.

## The fix (built, PROCESS #43)
Drop the `reachCannot` broadening of `^` places: a `^` place reaches only its readable transitive providers
(`userReach`, from code **and** tests' clean imports); only a genuine `*` place (an unresolved computed import) still
reaches every earlier module. `notice.mjs`: `anyEarlier = may.includes('*')`; `reachOfUser` no longer tracks `cannot`.

## Validation — the narrowing gate (notice-proof vs needs.json)
needs.json is the independent ground truth of who **should** be told. Regenerating the recorded answers (told/refuses),
keeping `needs`, recomputing totals:
- `needed` 112 → 112 (unchanged); `told` 741 → 652; `toldWithoutNeed` 629 → **540** (−89 over-tells); `neededAndMissed`
  0 → **0** (no under-tell introduced).
- Every one of the 89 removed tells is `meter` (the fixture's only module whose test spawns its own worker) told of
  bookings/calendar/door/rooms/store/text-rules — modules meter does **not** use; `meter` stays told in all 6 cases where
  it is genuinely needed (its real provider money). Full fast suite green (443); notice-proof 10/10.

## Follow-through
civicsmith collects it via its final re-move (owner's action). The point-3 breadth question (2b) is now moot in practice
for this cause: the over-telling was this fallback, not a design-level breadth the owner must decide. If a residual
point-3 cost shows up after the re-move, it returns as a separate, measured item.
