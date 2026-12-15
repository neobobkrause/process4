# PROCESS's rulings on audit round 1 (94 departures; `all.txt` beside this file, numbered 1-94)

A departure is closed only by removing it from the change (design part 6 section 9). Where PROCESS judges the code
right under the design or a decision on main, the ruling says "STANDS" with the sentence that warrants it, and the
next audit is told so. Items marked OWNER wait for him: do not change the code for them.

FIXER A = the store (all `service/` except `service/src/store/rows.mjs`, `told.mjs`, `uses.mjs`) and the tool's
commands in `tool/lib/build/` EXCEPT `merge.mjs`, `tranche.mjs`, `fill.mjs`; plus `tool/lib/store.mjs`, `walk.mjs`,
`pace.mjs`, `panel.mjs`, `selftest.mjs`, `tool/p4.mjs`, `tool/lib/own/`, `shims/`, and their tests.
FIXER B = `tool/lib/notice/`, `tool/lib/mergeread.mjs`, `tool/lib/build/merge.mjs`, `tranche.mjs`, `fill.mjs`,
`tool/lib/usesfile.mjs`, `tool/lib/github.mjs`, `service/src/store/rows.mjs`, `told.mjs`, `uses.mjs`, the notice
proof and its fixture, and their tests.
Neither edits `tool/test/whole-run*.mjs` except to correct an expectation its own fix changes (say which).
TEXTS (a later worker): design/, build/, starting_texts/, process/.

## Who is told (blocking)

- 1, 17, 72 — FIX (B). A place outside the standard that names a module (any rule but S5/S6) and an order fault
  naming a module are told of a change to ANY item of the module they name (design/02 line 99; who-is-told.md
  point 1): not of a change to its files alone. Carry it in the row (a part that means "names the module") and
  make the lookup return those rows for any changed item of that provider. Re-record the proof: door's tells return.
- 18, 72 — FIX (B). A module that reads a kind a middle module wrote as a copy of another module's kind is told when
  the original changes (design/02 line 98, "reads a kind relabelled from one"). Carry it by rows only: the middle
  module's row records "this item of mine is a copy of <provider>.<item>"; who-is-told, for a changed item, finds
  such copy rows and then the users of the copy — a second lookup inside the same step, over rows, no cache, no
  join table, no code read. (PROCESS's earlier "no second pass" was wrong: the design asks only that it be found
  inside the store's step, from rows.) A14 front is told again; missed returns to 19.
- 19 — OWNER (the one "to be safe" telling kept for a measured out-of-memory failure). No change.
- 23 — FIX (B). Preflight shows only what would tell: compare the parts that tell, never an item's code digest or a
  constant's value; the test must run the real path (the store's own comparison).
- 24 — FIX (B). A notice row's one line says what changed: what it was and what it is (the words compareItem
  already works out), not only the kind of change.
- 30 — FIX (B). `files` is true only where the module's files changed.
- 12 — STANDS. A use reached through a middle module names that item in the module's own uses: requirement 18's
  "a module it directly uses" is by its uses rows (design/02 line 116: "the direct providers its branch's uses
  name, not theirs in turn").
- 69 — FIX (B). Restore unit tests that errors, channels, arguments written into and a constant's value tell no
  one, and that a changed stated type or bound tells.

## The required check and a job (blocking)

- 34 — FIX (A). A recorded fail is never overwritten by "none": `ready` writes no verdict and marks nothing where
  the store's last run of the job is a fail at that head; the verdict on GitHub is always what the store's run for
  that head says. A job whose run failed makes the change and runs `p4 test` again (a new head). "Nothing to
  change" answers a notice the job has NOT tested: refuse it for rows a failed run of that job covered.
- 37, 48 — FIX (A). A failed run sets the job not ready in the store and marks the pull request draft in the same
  command ("a fail gives it the change to make"); `ready` again after a pass.
- 46 — FIX (A). Where `ready` writes "none" for a job, the same command records it on the job's row in the store.
- 35 — STANDS as carried from main, and is put to the OWNER as a known, existing rule (a pull request into main
  needs no tests). No change.
- 47 — STANDS as carried from main (needs a deliberate attack; PROCESS rule 6). Listed for the OWNER.
- 53 — STANDS as carried from main: ARCH may open a job the plan would not name (requirement 9, "only your word").

## The store

- 2 — FIX (A). Remove every length cap and the request-size refusal the tool or store defines.
- 3 — FIX (A). One fact: drop `clean`; "without flaws" is the walk's outcome.
- 6, 84 — FIX (A). The stop stores no time.
- 7, 8 — FIX (A). A write lease stores no role and no counter; no AUTOINCREMENT anywhere; `pool` prints what the
  rows give.
- 9 — FIX (A) the comment. 14 — FIX (B): a uses entry's data is stored once.
- 10, 25 — STANDS. design/02 line 35 ("When the other module merges, the job is made ready again") and
  process/decisions/round.md point 3 hold it; the design did not replace them.
- 11 — STANDS. The tool answers the store's 409 by starting again from the commit the store names and then finds
  nothing to send: applied once. 85 — STANDS: the fill is "into a new, empty store"; the refusal is how a repeat
  of it is known. But 16 — FIX (A): a repeat of the fill's last request (the store's commit already that commit)
  is answered "already filled", not refused; `report take` must not lose a report to a lost answer (read with GET
  /reports, then delete with a request that names what was read; a repeat finds none). A second write lease on a
  repeat STANDS (a lease has no identity; nothing to recognise it by).
- 13 — STANDS. Requirement 4: "A purpose is a round's aim and the round's ending condition" (name = the aim).
- 15, 89 — FIX (A) the README's sentence only: the Worker keeps the platform's per-request logs, as main does
  (kept since a measured failure of 9 December); the store itself keeps no log.
- 45 — FIX (A). Under the stop a check session's request deletes its row and frees its rows, and answers the stop.
- 75 — FIX (A, with the tool's print). At a module's third failed run the store records the job blocked with the
  reason and its slot is freed (design/04 line 41); ARCH's `question settle` ends that block. `failed-runs` and the
  job's `test` say so.
- 91 — FIX (A). The plan reads the `module-first` standing note: that module is first (requirement 9).
- 93 — FIX (A). The round's scope limits what is handed out, conversions too (a module outside it is not handed
  out), as build text 5 section 2 states.
- 92 — FIX (A). A stop scheduled for the end of a NAMED purpose fires only when that purpose is left.
- 40 — FIX (A). The dashboard's next and `ask next` name the module that starts at once.
- 39 — STANDS. The design's "Told" says of a module whose only work is notices: "ARCH starts one at a hand-out
  where such a module waits and a slot is free". "Latest running job": as main's chooseNext counted it.
- 36 — FIX (A). A lane's handover record is deleted when the lane ends: the command that records a lane ended
  deletes it.
- 4, 55, 77 — OWNER (the Worker's name). 5, 21, 54, 74 — OWNER (how the old store is deleted); TEXTS: build/05
  section 12 must say only what is built.

## Merging, the tranche, the fill

- 20, 56 — STANDS, and is listed for the OWNER: the `held-merge` note is his own hold on a named merge, on main
  today (build text 5 section 3: ended by "the owner's approval, or his lifting it"); the tool adds nothing.
- 22 — FIX (B). With `--uses`, the fill does not read uses from the code.
- 26 — FIX (B). No fallback for a reader process that failed: the command fails.
- 27 — FIX (B). No timings.
- 28 — FIX (B). A failed store read fails the command.
- 29 — STANDS. Without reading a check run the tool cannot know when the run ended; asking GitHub again is the
  wait. TEXTS: job-commands.md already says so.
- 31 — FIX (B). Everything used once for the fill is inside the block marked for deletion; one input form.
- 32 — FIX (B). The fill carries an open job's declared meanings and "same" items (read from GitHub this once).
- 33, 60-64 — FIX (A and B, each in its files). Delete dead files, exports, imports, branches and stale comments.
- 94 — FIX (B, with A for the refusal in jobs.mjs). ARCH names a meaning on its own change at `merge <pr>
  --meaning <item> "<was; is now>"` (it has no job row to hold it); the merge sends it as "what ARCH names".
  TEXTS: arch.md rule 3.

## Hand-out, controls, views, the pacer

- 38 — FIX (A). `sessions --from` takes a walking session's role from its title "<product> walk #<n>", as main did.
- 41 — FIX (A) for `check-text` only (a hand-out). `open --title` and `drop` STAND as on main: a version move's
  pull request is opened while the stop stands (process/decisions/update-keeps-stop.md).
- 42, 58 — FIX (A). Remove the setter `slots <n>`; the number is set by the coordinator's note on his word.
- 43, 65 — FIX (A). The panel renders nothing the store does not feed: remove the anomaly tiles, latest words and
  feeds code and their tests; never print "All clear". 78a — OWNER (his 4 December decision on the anomaly tile).
- 44 — STANDS. He was shown on 14 December (pull request 863's card): "Walks stay exactly as they are now."
- 49 — FIX (A). Name the 1.5-times cap where it is what binds.
- 50 — FIX (A). A conversion report holds what the conversion changed; no constant cost, no time from GitHub.
- 51, 59 — FIX (A). No special refusals or "not kept" notes for removed flags and records.
- 52, 57 — FIX (A). The newest slot-number note is the last in the record's list, not by time.
- 66 — FIX (A, B). Test helpers live with the tests.
- 67, 68 — FIX (A). No silent skip: the tool's suite installs the service's packages; a change to the service's
  package files asks for the tool's suite too.
- 70 — FIX (A). Tests for requirements 16, 17, 28, 29, 31 where a real path can show them; a command prints a
  round's account (requirement 46: `ask happened --round` or as the build texts name it) and is tested. 30, 39,
  40 cannot be tested here: say so.
- 76 — FIX (A). Where the reader cannot follow a call, a told module's related tests are reached by the import
  graph, not the whole module (design/02 line 49).
- 71 — STANDS (records, not behaviour).

## Texts (for the TEXTS worker, after the code)

73 OWNER (who fills a new product's store; the decision assigned bring-up to ROOT) — restore the entry to what is
decided. 74, 80, 81, 82, 83, 86, 87, 88, and 78 b-g (bring each entry's rule to the design and the built code, his
words untouched). 79: the heading in store-build-15dec.md becomes "The description PROCESS gave him", saying which
of it he answered. 90: for the OWNER's information (nothing measured at real size).
