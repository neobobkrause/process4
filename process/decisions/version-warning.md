### Subject: The tool warns when it runs from a version other than the product names

**The rule as it now stands.** Every `p4` command, run in a product, first compares the copy of the tool it runs from
(its git commit, `toolVersion()`) with the commit the product's **tranche branch** names in its `process.json`, as the machine
last fetched it (`origin/<tranche>`; `trancheConfig`) — the version a version move lands on. Where they differ it prints a
WARNING naming both and saying that ARCH brings every open session onto that version by restarting it (ARCH rule 6; design part
6 §7), so a session not restarted on it tells ARCH, and that a session never moves its copy to another version itself. It is a
print, not a gate: the command still runs and nothing is refused (rule 2). It says nothing in the process's own repository (no
`process.json`), where the tranche branch cannot be read, where either side is not a 40-character commit, or on GitHub's machines,
where the required run deliberately fetches the tool at the commit the base names (build text 1 §5), so a version move's own pull
request differs by design. A job's own branch may name an older version until the tranche is merged into it; that is stale
branch state, never a version to move to. `versionWarning`/`trancheConfig`, `tool/lib/config.mjs`; called from `main`,
`tool/p4.mjs`; tested in `tool/test/version-warning.test.mjs`. Grounds: `process/research/civicsmith-faults-03dec.md` (fault 1),
`process/research/version-warning-backward-04dec.md`.

**Why.** On 3 December 2026 two civicsmith jobs (file-safety #4, acquisition #5) were found running the tool at ab130be8
while `process.json` named c79fe32: they had opened before a version move and were not brought onto the new version, as
ARCH's rule 6 requires. The tool could not disagree with itself (the fetch line and `p4 open` read the same field), so this
was a missed restart at the move, which nothing made visible. PROCESS #56 put the options to the owner (rule 1): **1** no
change (the coordinator reminds ARCH at the next move); **2** a print when the running copy and the named version differ, so
a missed restart is seen at once by the session itself and by ARCH. He chose 2. As first built, the print compared with the
working tree's `process.json` and told the session to fetch "the named version". On 4 December 2026 ARCH #53 restarted seven
conversions on branches made before the move to 5da96ea; each branch still named c79fe32, so the print told each job to move
its copy back onto it — the tool with the entry-guard fault 5da96ea had fixed — and every command then did nothing. PROCESS #58
corrected the print (a fault in the tool, rule 2): it compares with the tranche branch and never tells a session to move itself.

**The owner's words.** 3 December 2026, a comment on his Process4 standing page (on option 2): "Decision: As recommended".
