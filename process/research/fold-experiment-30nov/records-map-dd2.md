# Single-home MAP — `process/design-decisions-2.md`

Built 30 Nov 2026. One row per subject in DD2. "Home" = the heading and its line
range in DD2 (line numbers as the file now stands, 58,018 bytes). "Single-home?"
checks (a) exactly one entry for the subject inside DD2 and (b) from
`decisions-index.md`, the subject is listed once and not duplicated in another
record file. "Current rule" is a one-line statement of the rule as it now stands
(corrected to the latest decision where the entry is STALE — see
`records-audit-dd2.md`).

| # | Subject (heading) | Home (lines) | Single-home? | Current rule (one line) |
|---|---|---|---|---|
| 1 | The form of a job's branch | 9–22 | Yes | A job's branch is the flat `job/<module>.<n>`; the tool still reads the old `job/<module>/<n>`; the design names no branch form. |
| 2 | A job's commands: naming the pull request, and `ready` | 24–48 | Yes | PR-naming commands default to the current branch's one open PR (or `--branch`/number); `ready` only marks, runs nothing, says plainly when already ready/merged/closed, no `gh pr ready` fallback. |
| 3 | The round: slots, merge order, blocked jobs and a flaw handed back | 50–85 | Yes | Slots fill earliest-first below the number (told jobs may jump above it); a ready job merges once no job is open among its **direct** providers (see STALE); a blocked job frees its slot and `push --unblocked` resumes it; a flaw found un-needed is handed back to ARCH, twice = design question. |
| 4 | A job's tests, the test record and the required check | 87–138 | Yes | Required check is `module-tests`/`tool-tests` per repo and only reads the record; a job's tests run once in the job on its branch brought up to the tranche; scope set by the tool; failed-run handling now blocks at the **third** run (see STALE). |
| 5 | When the tool's own tests run | 140–155 | Yes | The tool's tests run only where a file of the tool changed; PROCESS runs only the changed tool's tests; `tool-tests` reports on every PR but runs only on a ready PR that changes a tool file. |
| 6 | What the check refuses | 157–197 | Yes | `check` (part of `p4 test`) takes only two refusals (comment-vs-code; code-vs-provider-interface) plus the declared-uses/order check; error-assertion wrong types and un-stated plain code are "cannot tell"; `language_reader.exclude` files are left out. |
| 7 | Who a change tells | 199–342 | Yes | Uses are computed by the tool under the coding standard and kept in each module's uses file; who is told is a lookup in later modules' uses files; only a change of an item's stated types or bounds tells; a version first written — and (now) a version bump — tells no one (see STALE on the version-bump line). |
| 8 | How `notify` reads the product | 344–382 | Yes | `notify` reads only what a merge can affect and no user's code: which modules changed from the two lists, each item's means, then the later modules' uses files; bounded memory, says plainly and names the owed notice rather than crashing. |
| 9 | How a notice reaches a user | 384–426 | Yes | Merging goes on while `notify` runs; an open job gets the notice in its block; a merged user gets a told job; no repeats; oversized notices spill across comments (see STALE on the whole-module collapse line). |
| 10 | The walks' five matters | 428–450 | Yes | 9.1 UX lane keeps the journeys list (no per-tranche owner approval); 9.2/9.3 AI steps judged like module tests, recorded not-walked when no AI account; 9.4 ARCH may set a non-flaw aside (named in the account); 9.5 parts walked by hand, measured against the document. |
| 11 | Cleaning up Process4 before further improvements | 452–468 | Yes | Before further improvement the texts and tool are cleaned in place, changing no rule/behaviour (except where a text/tool breaks a stated rule), adding no test/gate/review/stop; choice 6 (waiting-work/block overflow) waited on the who-is-told fix. |
| 12 | What PROCESS reads in full | 470–481 | Yes | PROCESS reads in full its starting text, the design (00–10) and its handover; the decision record, build texts and research through their indexes, opening an entry when a question touches it. |
| 13 | The limit on depth, and a fresh ROOT | 483–514 | Yes | Each takeover deepens ROOT; near the harness limit ROOT posts a fresh ROOT for the owner to start; takeover only at fill level or on death, never for a version move (decision D, 27 Nov). |
| 14 | A record that outgrows one comment, and a starting job's block | 516–531 | Yes | A shared-state record spreads over as many <60,000-char comments as needed, read back as one; a starting job's block is kept under 60,000 at `open` as at `notify` (see STALE on the whole-module collapse line); refuses no work for size. |
| 15 | The tool's reading of a product under the standard | 533–572 | Yes | The tool reads facilities and kinds per build text 2c / design part 2 §7; R15 by union member; R19 lifted to guidance (the fold); host description extended by hand (decisions J, N); option C (describe Node from published types) still waits. |
| 16 | GitHub's limits | 574–618 | Yes | Sessions stay within GitHub's published limits with a ~95% margin and obey rate-limit answers; the tool counts its own per-machine shares (per minute/hour, points, pushes); honours every published limit and adds no unpublished restriction; waits GitHub's retry-after on refusal. |

## Single-home findings

- **No DD2 subject is duplicated within DD2.** Each of the 16 subjects has exactly
  one entry.
- **No DD2 subject is duplicated across files in the index.** `decisions-index.md`
  lists each of the 16 subjects once, pointing to `design-decisions-2.md`.
  "Development velocity" was moved out of DD2 to `design-decisions-3.md` (the index
  now points there) and does **not** appear in DD2 — no stray duplicate left behind.

### Overlaps to watch (not clean duplicates — flagged, not asserted)

1. **Oversized-notice / 60,000-char block collapse** is stated in **two** DD2 entries:
   subject 9 "How a notice reaches a user" point 2 (the notice into an *open* job's
   block) and subject 14 "A record that outgrows one comment, and a starting job's
   block" (the block at `open`, "at `open` as at `notify`"). The collapse mechanism
   coincides; the two entries frame different moments (notify vs open), and subject 14
   reads as the home with subject 9 cross-referencing it. Both are STALE (see audit).
   Borderline duplicate — flagged, not asserted as a hard duplicate.
2. **The ~95% per-role write shares** appear in subject 16 "GitHub's limits" (DD2,
   "kept in one table in the tool") and in "The GitHub write budget: one product-wide
   allowance" (`design-decisions-3.md`, 30 Nov). Distinct primary subjects (limit-
   honouring mechanism vs budget-allocation model) that overlap on the shares fact.
   Cross-file overlap — flagged, low confidence, not a DD2 defect.
