# Round 3 (head c4855b1): PROCESS #94's provisional rulings, for PROCESS #95 to confirm and carry out

Round 3 left 82 open: 31 earlier (E-numbers, `round-3-earlier.txt`) and 51 new (`round-3-open.txt`, N1 to N51, each
with the part that found it). None new blocks a merge. Fourteen sequences against the required check found no way to
a pass or "none" with failed tests. Nothing below is fixed yet: #94 handed over at this pause.

## What the three rounds teach (read before ruling)

Each round's fixes made new departures where PROCESS ruled by invention instead of by the design's own sentence:
round 1's refusal "rows a failed run covered"; round 2's mark "check failed" from a job's own run and `merge` writing
the coordinator's record. Where a ruling needs a mechanism the design does not name, put it to the owner; do not
build it. Two such questions are now his (8 and 9 below).

## For the owner (the audit record cannot close without his word; ask plainly, recommendation first)

The seven already put to him (`../store-build-15dec.md`): 1 the service's name `p4-store`; 2 how the old store is
deleted; 3 the one "to be safe" telling kept; 4 his hold on a named merge; 5 the panel's lapse tile gone; 6 who
fills a new product's store; 7 what his stop holds (the code today: a job's `open`, `check-text`, `check-next`,
every `merge` and `round open --tranche` refuse; `open --title`, `drop`, the next round's `round open` and `plan
advance` do not; `fill`, `state write`, `push`, `test`, `ready` are never checked).

New from round 3:
8. A job whose tests failed and which then answers its notice "nothing to change". The design (requirement 25)
   makes only two notices unanswerable that way: one of the whole module, and one whose check session failed.
   Round 2 made a job's own failed run write the same mark; round 3 shows that can leave a notice no command can
   clear (a told job with nothing to test), and marks rows the failed run never checked. Recommend: the design as
   written — remove the mark from a job's run; keep only that `ready` writes no "none" over a fail at the same
   head. A job that fails and then claims "nothing to change" acts against its own text; that is told to him as
   what the tool does not hold.
9. Who ends his `module-first` note. Design: each record has one writer (the coordinator writes the standing
   notes). Built in round 2: `merge` rewrites that record when the module's job merges, with a retry on a
   conflict. Options: the store's merge step ends the note itself (one step, no second write, no retry);
   or the note stays until the coordinator's next write and the plan ignores it once that module has merged.
   Recommend the first.

Small stated departures to list with the final plan (each "as on main" or a limit of comparing rows): an older merge
resent after its rows are deleted is refused, not answered (E4); the records keep a version and refuse a write from
an older copy (E38); a constant with no stated type tells when its value changes (E42); the platform's per-request
logs (E31); the workflow file's comment (E53); the on-demand comparison gone (E64); walks stay on GitHub (E14); the
verdict comment's author unchecked (E15); the preflight warning still shows a widening or an addition inside a part
(E8: rows cannot tell them apart; exactness would need the type checker at the push); nothing measured at real size
and step 0 not done (E32); nothing installs the product for any session, a check session included (E30).

## To fix (no owner word needed; each by the sentence named)

- The design question lives with the MODULE, not the job: derive it from the module's count of failed runs (three
  or more) so a close and reopen cannot drop it, and drop the job row's `question` column (design section 2 names
  the count on the modules row; store N2, jobs N10, texts N16). What `push --unblocked` and `test --provider` print
  must be true (jobs N8).
- A flaw handed back twice is not placed again, and a module that handed a flaw back is finished for the round
  (design/02 section 4; process/decisions/round.md point 4; store N1, jobs N9).
- `module-first` puts a module first in the plan; it does not let `open` pass the freeze or open a module with no
  work (requirement 3; store N3, jobs N3; E17's `kindNow` fallback).
- `open --module` does not open a job on a module whose only work is notices no check has failed on (requirement
  25: a check session's; store N4, jobs N4).
- Notice rows are work under every purpose that sends notices; the purpose's focus does not hide them (store N5).
- A whole-module notice told again takes the new merge's line (store N6).
- STORE-API.md says what the Worker refuses (a product's name, a key's length: store N8).
- The notice proof's who-is-told runs through the store's real lookup, or a test holds the test lookup equal to it
  on the proof's rows (removal N1); the proof's words say what it replays (merge N6).
- `merge --meaning` is ARCH's own change only (not a job's pull request); a meaning for an item of a second module
  is attributed to that module; where a recording failed and another command recorded the merge, the message says
  the meaning was not carried (E43).
- `p4 check` and `p4 uses` read no stale `<module>.uses.json` (E44; requirement 36).
- `merge`'s wait: say plainly that a run that failed is waited on for the ten minutes (texts N13), or read the
  state that tells a failed run from one in progress if the pull request gives it; no retry without a limit
  (merge N5).
- The preflight uses the "asks less" mark and does not send `files: true` before a push (merge N1); an item that
  drops a member and only adds elsewhere is "asks less" (merge N2). A copy of a copy: the design does not say —
  leave, and list for the owner (merge N3).
- `ready` on a pass a later notice has voided; a re-test at the same head of an `--into-main` job; a pull request
  that is not a job's tested again at the same head; the tranche branch read from the base's process.json (jobs
  N5, N6, N7).
- Leftovers: printHappened's `round` option (E23), stale names (E21), unused imports, `READING`, the `--help` test
  weakened, own-repository behaviours with no test (removal N3: an already-merged pull request, `close` of a merged
  one, `open` without `--title`, `results` in progress), the suites' triggers (removal N2).
- Texts: arch.md rule 5 and the scope (only `state write round` sets one, or make `scope widen` do what the text
  says — read design/03b on a narrowed scope first); 05c "asks less"; arch.md on what ends a design question;
  how ARCH names a meaning in a job's work (no command carries it: texts N5 — find the design's sentence or it is
  the owner's); job.md when `test` stops on an unrecorded merge; who-is-told.md's renamed pointer; root.md's
  "where your state service is configured"; build/01 section 6; build/05 section 9 on the push lease's role;
  build-plan-redesign.md (its points 6 and 7 disagree; the owner's 9 December words dropped: restore);
  `merge --help` and the hold; store-build-15dec.md's list (add 8 and 9, the verdict comment, step 0).
