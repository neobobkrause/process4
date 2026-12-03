# Two civicsmith faults: a job on an older tool, and the host description's gaps (3 Dec 2026)

PROCESS #56. Relayed by civicsmith coordinator #24 from ARCH #45 (3 Dec), carried in #55's handover; triaged there,
researched here. Both are non-blocking to the round.

## Fault 2: the host description lacked `node:util` and the test context's hooks

**Report.** file-safety #4 (civicsmith PR 1919): the tool's host description lacks `node:util`'s `promisify` and some
`NodeTestContext` methods (`after`; `diagnostic` was named too), so the job's uses of them were left as places (`^`/`*`).

**Measured on main (1a98322), not guessed.**
- `tool/lib/notice/host.d.ts` declared no `node:util` module at all (nor the bare `util` alias), so every use of it was
  an undescribed host facility, a place.
- `NodeTestContext` (host.d.ts) had `name`, `test`, `diagnostic`, `skip`, `todo`, `plan`, `mock` — not the context's
  hooks `before`/`after`/`beforeEach`/`afterEach`, nor `signal`, `fullName`, `filePath`, `runOnly` (Node 22,
  test.html, "Class: TestContext"). `diagnostic` was already present: that part of the report reflects civicsmith's
  older pin, not main.

**Disposition: a tool correction (PROCESS authority).** The facility list is maintainable (the 26 Nov decision; the
precedent is the "N" facilities in `tool/test/host-gaps.test.mjs`); describing a genuine host facility removes a false
place and adds no test, gate, review or stop (rule 2).
- host.d.ts: `node:util` (promisify, callbackify, format, inspect, isDeepStrictEqual, inherits, deprecate, parseArgs,
  types as a named `NodeUtilTypes`, TextEncoder/TextDecoder) and the `util` alias; `NodeTestContext` gains the hooks
  and `signal`, `fullName`, `filePath`, `runOnly`.
- facilities-build.mjs: `node:util` reviewed as `in` (each computes on what it is handed; promisify/callbackify wrap the
  function handed in, whose own use is classified where it is named), except `deprecate` (a process-wide warning) and
  `parseArgs` (reads `process.argv` when given no args): `out`. The test context's new members fall in `tests` by the
  existing prefix rule. `facilities.json` rebuilt by the builder (1822 in, 64 tests, 712 out). The bare-alias
  `util.deprecate`/`util.parseArgs` stay unclassified (a place), as `url.pathToFileURL` already does.
- Test: host-gaps "N (civicsmith file-safety #4)"; test:fast 489 green.

civicsmith picks it up on its next version move.

## Fault 1: a job ran a tool version other than the one process.json names

**Report.** file-safety #4 (PR 1919) and acquisition #5: the job's fetch line pinned process commit ab130be8 while
`process.json` (and so `p4 open`) now named c79fe32.

**Measured from the code.** `fetchLine` (tool/lib/config.mjs) and `p4 open` both read `cfg.process.commit`; they cannot
disagree within one read. The job's fetch line named ab130be8 because that was `process.json`'s commit when the job was
opened; a later version move set c79fe32. The design already says what happens to an open job then: ARCH's rule 6 —
"whether moving to a new version or restarting after an approvals edit, bring each open job onto the new version"
(design part 6 §7; part 3 §1). So these jobs should have been brought onto c79fe32 and were not: an execution miss at
the move, not a tool fault. Nothing measured shows harm beyond the older tool's known gaps (fault 2 among them).

**Options for the owner (rule 1).**
1. **No change.** The design already names ARCH's duty; the coordinator reminds ARCH at the next move.
2. **A visibility print.** `p4` prints a WARNING when the copy it runs from (`toolVersion()`, already computed for the
   uses file) differs from the commit `process.json` names, so a missed restart is seen by the job and ARCH at once.
   A print, not a gate (like the job-commit warning, dd4); PROCESS authority as a tool correction, but it changes what
   every role sees, so it is put to him.

Recommendation: 2, small and in the spirit of the job-commit warning; 1 is sound if he prefers no new output. Rule 6
("nothing measured") weighs toward 1 only for a fault with no evidence; here the miss is measured (two jobs).
