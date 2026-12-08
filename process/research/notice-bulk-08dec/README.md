# The bulk notification test (PROCESS #75, 8 December 2026)

It checks one strategy for the uses data and the notices against the product's own history, before any of it is built:

1. **Slim uses records.** One record per (user, provider, item): how the item is used, which of its parts, through which
   module, its places as (file, enclosing function); no test-case names, takes-in or package rows (no code path reads them).
2. **Telling through a traceable use unchanged** (the owner's decisions of 26 November to 7 December).
3. **A place outside the standard tells only where its file imports the changed item** (from the provider or a module
   re-exporting it), or imports all of the module, or has an import the tool cannot read; today any interface change of
   the provider tells every such place that may reach it.
4. **An order fault tells only where it names a changed item.**

It replays every merge into the tranche branch that changed a provider's public files or the module list (the only
merges that can change an interface), each through today's tool, with the merge's pull request read as `notify` reads
it, and compares who would be told with who actually broke: every later module type-checked before and after, and the
tests of every module the merge could reach run before and after (a failure counts only where it fails twice after and
passes before). Nothing is generated. The report gives, per band of the changed module's reach, who is told and who
breaks under the strategy and under today's tool, and lists every module broken and not told with its first new error.

## Running it in a civicsmith session

In civicsmith's repository root, on the tranche branch, with its packages installed as for its tests:

1. Get this test and the tool it runs (Process4's main as of the bulk test's commit, with the listing-crash fix):
   `git clone <process.repository from process.json> /tmp/p4bulk`, then `git -C /tmp/p4bulk checkout <the commit PROCESS names>`,
   then `npm ci` in `/tmp/p4bulk/tool`.
2. The plan, in minutes (reads git only): `node /tmp/p4bulk/process/research/notice-bulk-08dec/bulk.mjs --product . --out /tmp/bulk-out --plan`.
   Send PROCESS the count it prints and `/tmp/bulk-out/plan.json`'s `candidates` and `byModule`, and wait for the go-ahead.
3. The run: the same command without `--plan`. It works out every module's uses once at its start (the longest single
   step), then one merge after another; it can be stopped and run again (it resumes). Several sessions can share it with
   `--shard 0/3`, `--shard 1/3`, `--shard 2/3`, each with its own `--out`.
4. The report: `node /tmp/p4bulk/process/research/notice-bulk-08dec/bulk.mjs --report /tmp/bulk-out`, then send PROCESS
   `/tmp/bulk-out/report.md`.

The test writes nothing to civicsmith's repository, its GitHub or its store; it reads each merged pull request's
comments once (cached in `pull-requests.json`).

## Files

- `bulk.mjs` — the test. `report.mjs` — the report.
- Tried on a product built from the converted proof (`../precision-26nov/converted-proof`) with six job merges, offline.
