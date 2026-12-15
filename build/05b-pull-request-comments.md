Length: 34 lines. Last section: "5. The comments on pull requests: the verdict, and the process repository's two records".

# Process4 build text 5b: the comments on pull requests

Section 5 of build text 5. Its other sections: 1 to 4 and 8 to 12 in `05-`; 6 and 7 in `05c-`. **Status: proposed. Built in the tool, not run in a process in force; nothing is in force.** The verdict's hold on `merge` is the design's (part 2, section 6). Every example is made up.

Marks: **Decided here:** a choice of this text; the owner or PROCESS can overrule any. **Unproven:** never shown to work.

## 5. The comments on pull requests: the verdict, and the process repository's two records

Each has a hidden mark on its first line and one JSON block, and is written only by the tool (the design, part 4, section 11).

The verdict, `<!-- process4-verdict -->`, is a product's one comment on a pull request, rewritten in place, its block followed by one plain line saying what it means:

```json
{ "commit": "<sha>", "result": "pass" }
```

- `result` is `pass` or `fail`, the tests the tool chose run at `commit` in the session that owns the work, or `none`: no tests are needed there, as no running code under a module changed and no notice waits.
- `test` writes it in the same command that records the run in the store (build text 1b, command 27). `none` is written by `ready` where nothing needs a run, by `drop` and by `round open --tranche` on the pull requests they open, and by `close --nothing-to-change` where the job declared a meaning.
- The required run reads it and the pull request as it is then, and passes a draft, or where the comment's commit is the present head and its result is `pass` or `none` (build text 1, section 5). The tool never reads its result back: it finds the comment only to rewrite it; a pull request not a job's has its last run kept in the store (build text 5, section 9).
- Nothing else of a job is written on GitHub: its work, kind, block, declared meanings, runs, notices and a conversion's report are in the store alone (build text 5, section 9).

The self-test record, `<!-- process4-self-test-record -->`, is the process's own repository's: written by `p4 self-test` in PROCESS's session, rewritten in place, and read by its `tool-tests` run, which passes only where `commit` is the head and every suite the change needs is listed as passed (build text 1, section 6):

```json
{ "commit": "<head sha>", "suites": [ { "suite": "tool-fast", "passed": true, "runtime_s": 52 } ], "node": "v22.23.5", "written": "2026-12-04T15:00Z" }
```

The audit record, `<!-- process4-audit-record -->`, is also the process's own repository's: written by `p4 audit record <pr> --from <file>`, from the file naming the audited commit and each departure the audit found, open or not. Where the owner's line for a change to Process4 says the audit runs, `gate verdict` passes only where this record's `commit` is the head and no departure is open (build text 1, section 6):

```json
{ "commit": "<head sha>", "departures": [ { "text": "<one plain sentence>", "open": false } ], "written": "2026-12-15T10:00Z" }
```
