# The version warning moved restarted jobs onto an older, broken tool (4 Dec 2026)

Reported by civicsmith ARCH #53 via coordinator #30 (09:23Z): seven conversions restarted on branches made before the move to
5da96ea (provenance, provenance-routes, sources, file-safety, extraction, content, entities) moved their `current` link onto
c79fe32 — the commit their branch's `process.json` still named — and every `p4` command then silently did nothing (c79fe32
predates the entry-guard fix, PR 614).

**Cause (the tool).** `versionWarning` (tool/lib/config.mjs; dd4 "The tool warns when it runs from a version other than the
product names", built #56) compared the running copy with the **working tree's** `process.json` and said: "After a version move
every open session is brought onto the named version … fetch the copy the fetch line names". On a stale job branch the named
version is the OLD one, so the print read as an instruction to move backward, and the jobs followed it. The design meant the
version the product moved to, which lands on the tranche branch.

**Fix (PROCESS authority: a tool fault; it narrows a print, adds nothing).** Compare with the tranche branch's `process.json`
(`origin/<tranche_branch>`, `trancheConfig`), say nothing where it cannot be read, and reword: ARCH restarts sessions onto the
version; a session not restarted tells ARCH and never moves its copy itself. Tests: version-warning.test.mjs (a branch naming A
with the tranche at B: running B warns nothing, running A warns naming the tranche); test:fast 512/512. Reaches civicsmith with
its next version move; until then ARCH's recovery (re-point to 5da96ea, restart future jobs on fresh branches) holds.
ARCH's suggested "refuse to run as an older version" was not taken: a refusal is a new gate (rule 2), and the print now points
the right way.
