Length: 61 lines. Last section: "5. The comments on pull requests: a job's three, a conversion's report, a declaration, and the notice's".

# Process4 build text 5b: the comments on pull requests

Section 5 of build text 5. Its other sections: 1 to 4 and 8 in `05-`; 6 and 7 in `05c-`. **Status: proposed. Built in the tool, not run in a process in force; nothing is in force.** The test record's hold on `ready` and `merge` is the design's (part 2, section 6). Every example is made up.

Marks: **Decided here:** a choice of this text; the owner or PROCESS can overrule any. **Unproven:** never shown to work.

## 5. The comments on pull requests: a job's three, a conversion's report, a declaration, and the notice's

Each has a hidden mark on its first line and one JSON block, one writing session, and is written and read only by the tool (the design, part 4, section 11).

The job block, `<!-- process4-job -->`, is written by ARCH's session, first by `open --module <name>` from the waiting-work record and the requirements file, and again by `notify` for each notice that reaches the job while it is open:

```json
{ "module": "orders", "work": ["notice from pricing (pull request 40)"], "kind": "told", "meaning": [],
  "notice_seq": 0, "notices": [ { "from": "pricing", "merged": 40, "store": true, "reasons": 3, "digest": "<sha-256>" } ],
  "uses": [ { "module": "pricing", "whole": "the reasons are in the store" } ] }
```

- `work` is the work placed: requirement numbers, notices, and flaws by number and link.
- `notice_seq` (absent is 0) counts the notices `notify` has added while the job is open; `notices` holds each notice the block carries, those `open --module` copied among them, so a second run for the same merge adds nothing. Each added notice puts its words in `work`; the kind stays. A block with no `notices` that names a notice in its `work` counts as holding it.
- `kind` is `conversion`, `told` or `ordinary`, as `open` decides (build text 1b, command 3).
- `meaning` holds each item ARCH named in the work placed, from the waiting-work `meaning` entries: `{ "item", "line" }`.
- A reason holds: the provider; the changed `item`; `found`, `means`, `named` (in ARCH's placed work), `declared` (on the provider's pull request) or `any change` (a reason of point 3 of section 6, which names no one item), with `items`, the provider's changed items, where any; `namedBy`, where the tool found an item changed by its means and ARCH named or the pull request declared it too, which; `changes`, the parts of the means that differ (build text 2b, section 6); `why`, a named or declared change's line; `route`; `places`, from the told module's uses set, the first six and `and N more`; `before` and `after`, the parts that differ; `members`, for a change told member by member, the members `added`, `removed`, `changed`, made `optional`, or changed only inside another kind (`through`). A place outside the standard gives `outside`, an order fault `orderFault`, each `<rule> <file>:<line>`, or, for a module with no uses set, read from its imports, `imports <file>:<line>`, with `noUsesFile` and `places`; a use of type `mock`, `mock`; a module with no uses set, `noUsesFile`; a use through a kind another module relabelled as its own, `copy`, that module and its kind; a name that now reaches the module through another's re-export, `resolves`, `{ "via": <that module> }`; and `whole`, where the reason runs the whole module's tests (a reason that cannot fit).
- **A notice's reasons** are in the product's store, whole, one set for each merged pull request, provider and told module, sent by `notify` before it writes on GitHub; its `notices` entry names the set, and `uses` holds for it only the reason shown, which an older tool reads as the whole module's tests. Readers take the block's `uses`, then each entry's set in `notices` order; a set the store does not give whole (a retired one too), or not the one named, reads as one `whole` reason, and the tool says so. The store retires a set when the job carrying it merges or closes with nothing to change, when its waiting notice is cleared or written back, or when a newer one replaces it. `notify` run again sends a retired set again, and rewrites an open job's entry that names another set, adding one to `notice_seq`.
- **The earlier form** (reasons in the block and its `process4-job-uses` parts, or in `process4-notice` comments on the merged pull request) is still read, and written only where the store does not take the reasons. `notice migrate` copies the waiting notices' reasons from those comments to the store as they stand, `notice verify` checks both ways, and `notice export <pr>` writes a merge's waiting notices (not an open job's entries) back; the comments are never emptied.

The job's record, `<!-- process4-job-record -->`, is written only by the job's session and holds one of three things, and beside it the notices that need no change:

```json
{ "blocked": { "by": "pricing", "why": "<one plain sentence>", "at": "<written>" } }
{ "unblocked": "<one plain sentence>", "notice_needs_no_change": { "notice_seq": 2, "why": "<one plain sentence>" } }
{ "nothing_to_change": "<one plain sentence>", "notice_needs_no_change": { "notice_seq": 1, "why": "<one plain sentence>" } }
```

- `blocked` is written by `push --blocked <module> "<why>"`, `unblocked` by `push --unblocked "<why>"` (ARCH ended the block; the job then holds its slot), `nothing_to_change` by `close <pr> --nothing-to-change "<why>"`, and `notice_needs_no_change` by `push --notice-nothing "<why>"`, with the n of `--notice <n>` (the last notice the job read, not above the block's `notice_seq`), else the job block's `notice_seq` then, and by `close --nothing-to-change` where notices reached the job, beside its `nothing_to_change` in one record. It answers the notices up to its count, never a later one. A later record rewrites it in place, keeping `notice_needs_no_change` and `blocked` with its `at`.
- The tool reads `blocked.by` to make the job ready again when that module merges after `at` (else the comment's time); `nothing_to_change` to count the module finished on a pull request closed unmerged (design part 2, section 4); and it and `notice_needs_no_change` as the test record below says. No test runs for them.
- **Decided here:** one JSON block for each.

The conversion's report, `<!-- process4-conversion -->`, is written by `ready` on a conversion job for the owner's review, from the uses set at the head and as `uses` reads the base (places converted by rule, copies, what each place still outside waits on, time from opening, cost where it can be read): `{ "converted": { "S5": 3, "R1": 12 }, "copies": ["<file>:<line> <item>"], "waits": ["S5 <file>:<line>: <waitsOn>"], "time": "2h 10m", "cost": "unmeasured" }`.

The declaration, `<!-- process4-meaning -->`, written by `push --meaning <item> "<was; is now>"` by the session that owns the pull request (the job; ARCH for its own), holds one line for each item whose meaning it changes, and, written by `push --same <item> "<why>"`, each item the tool found changed whose domain and range the job records as the same: `{ "meaning": [ { "item": "priceOf", "line": "<was; is now>" } ], "same": [ { "item": "totalOf", "why": "<one line>" } ] }`. `notify` reads it on the merged pull request; a `same` item tells no one unless ARCH named it or `meaning` holds it (the design, part 2, section 7, "The insides only").

The test record, `<!-- process4-test-record -->`, is written only by the session that ran the tests, by `p4 test` (the job's; ARCH's for a pull request that is not a job's), and rewritten in place at each run:

```json
{ "commit": "<head sha>", "notice_seq": 1, "scope": "related", "why": "told job of orders: 2 related test file(s), 5 left out",
  "modules": ["orders"], "files": ["test/orders/lines.test.mjs", "test/orders/total.test.mjs"], "passed": 14, "failed": 0,
  "result": "pass", "fails_total": 1, "written": "2026-11-24T20:00Z", "run": "<id>" }
```

- It stands for a head commit when `result` is `pass`; `commit` is that commit, or an earlier one from which the head differs only in the module's uses set or `process.json`'s `process`; and its `notice_seq`, or the job's record's `notice_needs_no_change.notice_seq`, is at least the job block's (`testrecord.mjs`). Where the scope is nothing (build text 1, section 5) no record is needed, except by a `told` job whose job's record does not hold `nothing_to_change`, which stands in for its test record, or a job whose block's `notice_seq` is above 0 and above its record's `notice_needs_no_change`. `ready`, the run's verdict and `merge` read it so (design part 2 §6; build text 1b, commands 4, 6).
- `modules` names the modules whose tests ran; with scope `whole module`, those whose whole tests ran on the merged result. `notify` reads it for the whole-tests exception (section 6), where the record is a pass made at a commit from which the merge commit differs in uses sets at most.
- `fails_total` counts the fails across every run on the pull request, with no reset, save a fail marked `--provider`: `"cause": "provider", "provider": { "module", "why" }` (the design, part 4, section 10). `run` names the run.

The self-test record, `<!-- process4-self-test-record -->`, is the process's own repository's: written by `p4 self-test` in PROCESS's session, rewritten in place, and read by its `tool-tests` run, which passes only where `commit` is the head and every suite the change needs is listed as passed (build text 1, section 6):

```json
{ "commit": "<head sha>", "suites": [ { "suite": "tool-fast", "passed": true, "runtime_s": 52 } ], "node": "v22.23.5", "written": "2026-12-04T15:00Z" }
```
