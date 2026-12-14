Length: 57 lines. Last section: "5. The comments on pull requests: a job's three, a conversion's report, a declaration, and the notice's".

# Process4 build text 5b: the comments on pull requests

Section 5 of build text 5. Its other sections: 1 to 4 and 8 in `05-`; 6 and 7 in `05c-`. **Status: proposed. Built in the tool, not run in a process in force; nothing is in force.** The test record's hold on `ready` and `merge` is the design's (part 2, section 6). Every example is made up.

Marks: **Decided here:** a choice of this text; the owner or PROCESS can overrule any. **Unproven:** never shown to work.

## 5. The comments on pull requests: a job's three, a conversion's report, a declaration, and the notice's

Each has a hidden mark on its first line and one JSON block, one writing session, and is written and read only by the tool (the design, part 4, section 11).

The job block, `<!-- process4-job -->`, is written by ARCH's session, first by `open --module <name>` from the waiting-work record and the requirements file, and by `merge` for a notice reaching the open job where no store counts them:

```json
{ "module": "orders", "work": ["notice from pricing (pull request 40)"], "kind": "told", "meaning": [],
  "notice_seq": 0, "notices": [ { "from": "pricing", "merged": 40, "line": "priceOf: bound changed" } ] }
```

- `work` is the work placed: requirement numbers, notices, and flaws by number and link.
- `notices` holds each notice the block carries, `open --module`'s copies among them: the provider, its merged pull request and one line of what changed; the places are the job's own uses rows. `notice_seq` (absent is 0) counts those `merge` added while the job was open, where no store counts them. A store counts later ones; readers take the larger count and both lists. A block with no `notices` naming a notice in its `work` holds it.
- `kind` is `conversion`, `told` or `ordinary`, as `open` decides (build text 1b, command 3).
- `meaning` holds each item ARCH named in the work placed, from the waiting-work `meaning` entries: `{ "item", "line" }`.

The job's record, `<!-- process4-job-record -->`, is written only by the job's session and holds one of three things, and beside it the notices that need no change:

```json
{ "blocked": { "by": "pricing", "why": "<one plain sentence>", "at": "<written>" } }
{ "unblocked": "<one plain sentence>", "notice_needs_no_change": { "notice_seq": 2, "why": "<one plain sentence>" } }
{ "nothing_to_change": "<one plain sentence>", "notice_needs_no_change": { "notice_seq": 1, "why": "<one plain sentence>" } }
```

- `blocked` is written by `push --blocked <module> "<why>"`, `unblocked` by `push --unblocked "<why>"` (ARCH ended the block; the job then holds its slot), `nothing_to_change` by `close <pr> --nothing-to-change "<why>"`, and `notice_needs_no_change` by `push --notice-nothing "<why>"`, with the n of `--notice <n>` (the last notice the job read, not above the block's `notice_seq`), else the job block's `notice_seq` then, and by `close --nothing-to-change` where notices reached the job, beside its `nothing_to_change` in one record. It answers the notices up to its count, never a later one. A later record rewrites it in place, keeping `notice_needs_no_change` and `blocked` with its `at`.
- The tool reads `blocked.by` to make the job ready again when that module merges after `at` (else the comment's time); `nothing_to_change` to count the module finished on a pull request closed unmerged (design part 2, section 4); and it and `notice_needs_no_change` as the test record below says. No test runs for them.
- **Decided here:** one JSON block for each.

The conversion's report, `<!-- process4-conversion -->`, is written by `ready` on a conversion job for the owner's review, from the uses rows at the head and as `uses` reads the base (places converted by rule, copies, what each place still outside waits on, time from opening, cost where it can be read): `{ "converted": { "S5": 3, "R1": 12 }, "copies": ["<file>:<line> <item>"], "waits": ["S5 <file>:<line>: <waitsOn>"], "time": "2h 10m", "cost": "unmeasured" }`.

The declaration, `<!-- process4-meaning -->`, written by `push --meaning <item> "<was; is now>"` by the session that owns the pull request (the job; ARCH for its own), holds one line for each item whose meaning it changes, and, written by `push --same <item> "<why>"`, each item the tool found changed whose domain and range the job records as the same: `{ "meaning": [ { "item": "priceOf", "line": "<was; is now>" } ], "same": [ { "item": "totalOf", "why": "<one line>" } ] }`. `merge` reads it; a `same` item tells no one unless ARCH named it or `meaning` holds it (the design, part 2, section 7, "The insides only").

The test record, `<!-- process4-test-record -->`, is written only by the session that ran the tests, by `p4 test` (the job's; ARCH's for a pull request that is not a job's), and rewritten in place at each run:

```json
{ "commit": "<head sha>", "notice_seq": 1, "scope": "related", "why": "told job of orders: 2 related test file(s), 5 left out",
  "modules": ["orders"], "files": ["test/orders/lines.test.mjs", "test/orders/total.test.mjs"], "passed": 14, "failed": 0,
  "result": "pass", "fails_total": 1, "written": "2026-11-24T20:00Z", "run": "<id>" }
```

- It stands for a head commit when `result` is `pass`; `commit` is that commit, or an earlier one from which the head differs only in the module's uses file or `process.json`'s `process`; and its `notice_seq`, or the job's record's `notice_needs_no_change.notice_seq`, is at least the job's notice count (`testrecord.mjs`; the run's verdict reads the block's). Where the scope is nothing (build text 1, section 5) no record is needed, except by a `told` job whose job's record does not hold `nothing_to_change`, which stands in for its test record, or a job whose notice count is above 0 and above its record's `notice_needs_no_change`. `ready`, the run's verdict and `merge` read it so (design part 2 §6; build text 1b, commands 4, 6).
- `modules` names the modules whose tests ran; with scope `whole module`, those whose whole tests ran on the merged result. `merge` reads it for the whole-tests exception (section 6), where the record is a pass made at a commit from which the merge commit differs in uses files at most.
- `fails_total` counts the fails across every run on the pull request, with no reset, save a fail marked `--provider`: `"cause": "provider", "provider": { "module", "why" }` (the design, part 4, section 10). `run` names the run.

The self-test record, `<!-- process4-self-test-record -->`, is the process's own repository's: written by `p4 self-test` in PROCESS's session, rewritten in place, and read by its `tool-tests` run, which passes only where `commit` is the head and every suite the change needs is listed as passed (build text 1, section 6):

```json
{ "commit": "<head sha>", "suites": [ { "suite": "tool-fast", "passed": true, "runtime_s": 52 } ], "node": "v22.23.5", "written": "2026-12-04T15:00Z" }
```
