# Building the store and notice design: the technical layout (15 Dec 2026)

PROCESS #94's working layout for the build described in `store-build-15dec.md`. It adds no rule to the design
(`to-the-rule-14dec/design-iteration-3.md`, "the design" below; the owner's reference document
`process/build-management-design.md`). Where this file and the design differ, the design rules and this file is
wrong. It is PROCESS's technical choice of how the design is carried, for the builders and the audit.

## 1. For every builder

- Build exactly the design. Read it in full first, and the reference document. Add nothing it does not name: no
  table, column, route, log, history, counter, backup, retry store, refusal, test of a product's code, gate or
  measurement beyond it. The eight rules (design part 6, section 7, `design/06d-changing-the-process.md`) bind every
  line.
- Where the design does not say what to do, or cannot be built as written, STOP on that point and report it to
  PROCESS as a question with the evidence. Do not settle it in code. Do not add handling "to be safe".
- Every stored thing has a reader in the code and a deleter in the code, as the design's section 2 table names them.
  A column nothing reads is a fault.
- A repeat of a message is known by the row it would change (design section 4). No table of seen messages.
- One writer per set of files; each builder's brief names its files. Do not commit, push, run `p4`, deploy or use
  the network. Do not touch `design/`, `build/`, `starting_texts/`, `CLAUDE.md`, `.claude/`,
  `process/approved-changes.md`, `process/budgets.json`.
- Tests are of Process4's own code: each piece of new code has tests of the real path it runs (the real SQL in
  workerd's SQLite through Miniflare for the store; real git repositories for the tool), not only happy-path units.
  A test encodes a requirement of the reference document or a finding of an earlier audit where it can, and says
  which in its name.

## 2. The store

- A new Worker, named `p4-store` in `wrangler.toml`, with its own SQLite Durable Object class `P4Store`, one object
  per product (`idFromName(product)`), its own `v1` migration. It shares nothing with the deployed `p4-state`. No R2
  binding. (Whether it is deployed under that name is the owner's: his approvals name only `p4-state`.)
- During the build the new store's files stand beside the old ones in `service/` under new names
  (`service/src/store/*.mjs`, `service/src/store-worker.js`, `service/test/store-*.test.mjs`). The old service's
  files are deleted in the removal step, and `wrangler.toml` then names the new worker's entry.
- Routing and keys as today: `/p/<product>/<route>`; the bearer key's sha-256 looked up in the secret `KEYS`; roles
  `reader` (GET only) and `writer`.
- The tables are the design's section 2 table, one SQL table each, plain rows, a change replaces the row. No state
  held in memory between requests, no reducer, no events. Each write route is one `transactionSync`.
- `uses`: the row form of the branch `ref/to-the-rule-14dec` (`service/src/useskeys.mjs`: module, line, key, n,
  part, provider, item, kind, data; `line` is '' for a module's current rows, the job's pull request for branch rows;
  one index on provider, item). `interface`: one row per module, line, item, part.
- The merge step (design section 3, "The store's one step") is one route, one transaction, with the five numbered
  parts in the design's order. It refuses a request whose "commit compared against" is not the commit the rows
  describe, answering that commit, and answers "already recorded" for a commit already recorded or passed.
- Who is told is found inside that step, from rows, by a pure function shared with the tool
  (`service/src/store/told.mjs`): one use row against the list of changed parts. No code is read in the store.
- Calculated when read, by routes that store nothing: a module's state, the plan (the next module with work), the
  slots in use, the frozen frontier, the merge order, what is owed, who would be told (preflight), the dashboard,
  the statuses the pacer reads.

## 3. The tool

- At a merge (design section 3, "Merge"): for each unrecorded merge commit of the shared branch, oldest first, the
  tool works out, in its own checkout, the modules whose files differ from the commit recorded before it; their
  changed parts by comparing their code before and after under requirement 24 and his words of 14 December; their
  uses and interface rows at that commit; the unmet in-scope requirements of each module whose requirements file
  changed; the module list if it changed. One request for each merge.
- The rule of what is a change is the branch `ref/to-the-rule-14dec`'s (`isAddition`, `addsOnly`, `dropsMember`,
  `memberLevel`, the type check of told modules gone), run on the two commits of each merge as main's
  `mergeNotices` runs it; never on what a push worked out.
- Pass or fail on GitHub: the tool writes one comment on the pull request holding the commit and pass, fail or
  "no tests needed", in the same command that records the run in the store. The product's required run
  `module-tests` (its job's name unchanged, its permissions unchanged) reads that comment and nothing else of the
  job. The tool reads no check run and no such comment back.
- A product's commands read and write the store only, save the pull requests themselves and that comment.
  Process4's own repository has no store: its three records on its GitHub issue, `state read`/`state write`,
  `self-test`, `gate verdict`, `audit record`, the `doc` commands, `sizes`, and `branch`, `push`, `open`, `ready`,
  `results`, `merge`, `close` with no `process.json` keep working as they do today.

## 4. The whole run

A harness with no network: real git repositories, the fake GitHub of `tool/test/helpers.mjs`, and the new store on
workerd through Miniflare. It runs the real commands through a small tranche: opening, jobs, merges, a told working
job, a told ready job, a module checked by a check session, a failed check that makes a job, a purpose that sends
no notices and the full round after it, a merge made outside the tool, a drop, a tranche merged into main, and a
fill. The recorded changes of the notice proof (150 real changes) check who is told.

## 5. What the surveys found that the build must respect (15 Dec, four workers; evidence in their reports)

- The deployed `p4-state` runs code that may be older than main's `service/`; redeploying it restarts every live
  object. The build never redeploys it.
- No route deletes a product's storage today. The fill's last step (design section 6, step 4) needs one on the OLD
  worker, or the owner's deletion of the old worker; not known which; not built until asked of him.
- A use's "part" today is the item's name with a member suffix, and `value`/`member` for kinds, handles and
  classes: nothing deeper. Three of today's matching rules need more than one row against the changed list (kinds
  relabelled as copies; new names found through `export *` or operation tables; "passed on"). The builder of the
  matching reports how each is carried in rows, or that it cannot be.
- The notice proof on main encodes the rule before 14 December (417 told / 320 without need / 15 missed); the
  branch re-recorded it to the new rule (235 / 142 / 19). Not re-measured by PROCESS.
- `process/decisions/state-bring-up.md` assigns the store's filling to ROOT by `state import`; the design has ARCH
  fill. The record is brought to the design with the texts.
- The service's tests had one failure in two runs on main (243 tests); not found which.
- A new role (the check session) needs entries in the pacer's shares (`tool/lib/pace.mjs`), a reading set
  (`process/reading-sets.json`), and its text among the tool-filled texts (`tool/lib/selftest.mjs`).
