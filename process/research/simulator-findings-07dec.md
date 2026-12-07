# What the simulator found (7 Dec 2026), and what has cleared

Step B1 of option B (`load-bearing-07dec.md`): a simulator in the tool's own suite drives the REAL commands (next-job,
branch, open, push with its flags, test, ready, close, merge, notify, round-done, round open, reconcile, sessions, state
write) against GitHub in memory and the store's real fold and views, through generated sequences, and checks the eight
guarantees after every step. Code: `tool/test/sim/` (product, store, world, gen, checks, simulate, scenarios, run);
`tool/test/sim.test.mjs` in the suite. Run long: `node tool/test/sim/run.mjs <seed> <steps> [--trace]`; a reproduction:
`node tool/test/sim/run.mjs --scenario <name>`. This report is the work list, kept current as changes clear it.

**Cleared by write order (decision 6, `build-plan-redesign.md`): G5, and the spool parts of G3 and G7.** A command fails if
its fact is not recorded (one line: what it did on GitHub, the fact, "run the same command again once the store answers");
nothing is spooled (`stateservice.mjs` serviceSend; a spool an older version left is still flushed). A re-run sends the same
fact under the same key and succeeds: merge of a merged pull request, close of a closed one, ready of a ready one, push
--blocked/--unblocked where the record says so, test whose record the store lacked (it runs nothing), open --module of an
open job, state write. The simulator's roles run such a command again once the store answers (`world.mjs` w.owed).

**Cleared by the store decides, part 1: G1, G6 (c), and the notice part of G7** (below). Runs behind it: eight seeds, 2,000
generated steps (4 x 300, 4 x 200), and the reproductions. No act crashed. **G1, G2, G5 and G8 held at every step; G3 lost no
fact; the panel's next job was next-job's pick at every step.** G3 (once), G4, G6 (a, b, d) and G7 break; each has a short
reproduction below and a `todo` test in the suite naming its work item. A difference seen while a command is owed its re-run
is the store behind GitHub until it runs (the trace says how many are owed), not a violation.

## G1 Nothing stranded — cleared (the store decides, part 1)
Reproduction `notice` (every module converted, only `orders` with work): ARCH merges orders' job, whose notice tells `stock`
and `report`, which have no open job. notify wrote their waiting work to the GitHub issue on every backend, while next-job,
open and round-done read it from the store: neither was offered, and round-done said done. Now notify reads and writes the
waiting-work record, and clears a converted module's notices, through the record store (`notify.mjs`, `recordStore`): on a
store product the notice's work is the store's record, the refill hands out `stock`, and round-done says not done; the GitHub
backend is unchanged. A write the store does not take fails notify (decision 6), naming the notices it wrote on GitHub; its
`notice.arrived` and `notify.done` now go last, so the store holds the fan-out owed until all of it is recorded. The store's
DONE predicate (`reducer.mjs:217-230`) needed no change: a job opened after a notice carries it (open reads the same record),
so "no signal after the newest job opened" again means the notice was taken up; no module was settled with a notice waiting
in 2,000 steps. An ordinary test in the suite now. (Cleared earlier by decision 6: a session's archive waiting in a spool.)

## G3 Each fact once — two runs one fact (the spool part cleared)
Cleared (decision 6): reproduction `spool` (a job tests in a store outage; the outage ends; its session is archived) lost the
run with the session's spool. Now `test` fails, not recorded; the job runs it again once the store answers, and the re-run
sends that run under its key and runs nothing (`tool/lib/testrun.mjs` testCmd: the last run is sent first). No run, block,
merge or notice was lost in 3,000 steps. Left: a fact owed by a job whose pull request closes before its re-run.

Reproduction `twice`: two passing runs at one head within one minute. GitHub's record and the store keep one.
- Cause: a run's key names its minute, result and failed-run count (`tool/lib/testrun.mjs:21`, `:173`;
  `tool/lib/jobevents.mjs:33`), and the fold takes a run with the same `ran_at` and result once (`reducer.mjs:603`).
- Fix category: **key names the act** (an id the command makes, written beside its record).

## G4 Slots — a pass frees the running slot before the job is marked ready
Reproduction `slots` (four modules with work, three slots): three jobs handed out; one tests and passes, still a draft;
next-job hands out a fourth: four jobs running on three slots ("the tool counted 3 in use of 3").
- Cause: a passing run moves the store to `ready-to-merge` (`service/src/transition.mjs:194-196`); the views count that
  state as finished, not running (`service/src/views.mjs:38`, `:193`), and next-job's slots read those holders
  (`tool/lib/round.mjs:392-396`). Design part 2 section 5 frees the slot of "a finished job awaiting merge": marked
  ready. Nothing tells the store of `ready` (`commands.mjs:579-606` sends only a no-test answer) or of a later push.
- Fix category: **store decides** (a `ready` fact and a new head move the state; the slots follow it).

## G5 The owner's stop — cleared (decision 6)
Reproduction `stop` (the store answers reads, refuses writes; the owner sets the stop; the store recovers; ARCH hands out)
used to hand out a job while the stop waited in the owner's spool. Now `state write stop` fails, "the store did not record
the stop record … run the same command again once the store answers"; the owner sets it again, and next-job declines. A
`todo` no longer: an ordinary test in the suite.

## G6 What is shown is what governs — three places the panel and the commands differ (c cleared)
- (a) Reproduction `shown`: a job's pass on a draft makes the panel and `ask` show "merges"; merge would not merge
  (GitHub refuses a draft); likewise after a push following a pass (the head moved, GitHub's run fails, the store still
  says ready). Cause: as G4 — `transition.mjs:194-196`; push sends only the module's uses (`commands.mjs:215`);
  `views.mjs:341` reads the state. The merge itself is safe (GitHub refuses); what is shown is wrong.
- (b) At bring-up every converted module with no work is `needs-work` in the store and listed in the panel's plan, which
  next-job never offers, and it never settles. Cause: the import seeds converted modules `needs-work`
  (`reducer.mjs:512`); DONE is proven only by a round record's verdict or a merged job with a pass
  (`reducer.mjs:217-230`); round open records verdicts only for modules with work or a job (`round.mjs:329-331`), and an
  imported conversion carries no test fact.
- (c) Cleared (the store decides, part 1): the panel's and `ask next`'s "start next" came from the store's `/next` view,
  which names conversions only, while next-job picks the earliest work of any kind. The store cannot name that pick: a
  converted module's work is its requirements not yet met at the tranche's newest commit, which only the repo holds. So the
  panel (`p4 dashboard`, `reports.mjs` shownPick) and `ask next` (`interface.mjs`) now name next-job's own pick
  (`commands.mjs` nextPick: chooseNext over storeView, telling the store nothing), or "cannot say" where it cannot be worked
  out; one derivation, no view changed. `next-work` still prints the raw `/next` view.
- (d) After a job's third failed run the store holds it `held-flaw`; the job passes and `ready` (which reads GitHub only,
  `commands.mjs:579-606`) marks it ready; GitHub shows it ready, the store not.
- Fix category: **store decides** (the store told of `ready`, new heads, and settled at bring-up from GitHub's facts).

## G7 Rounds end — round-done reads a store that lags (the spool and notice parts cleared)
- Cleared: reproduction `notice` (G1's cause: round-done said done while `stock` and `report` had notices waiting), and the
  spool part (decision 6: round open fails, not recorded; ARCH opens it again once the store answers).
- Seen in long runs (seed 8): round-done says done while a job whose pass is recorded is still a draft. Cause: G4's (the
  store holds a pass `ready-to-merge`, which counts as finished; a job blocked on it is carried).
- Seen in long runs (seeds 1, 4; on main too): a job held-flaw after its third failed run runs `push --unblocked`; the store
  takes `job.unblocked` as ARCH ending the work (`transition.mjs:234`, needs-work) though the job stays open on GitHub, and the
  tool keeps it blocked from the round record (`round.mjs:306`), carried: round-done says done with the job open.
- Left for **counts not times**: a merge carries the round it is in (`reducer.mjs:767-771`, `:286`).
- Fix category: **store decides** (as G4; held-flaw ended only by ARCH, or the job closed with it).

## What held, and how hard it was pushed
- G1: every module with work and no open job, unfrozen, was offered by next-job (or told to the store first).
- G2: no job merged with a notice unanswered. The tool's merge reads the GitHub job block's notice count beside the store
  (`commands.mjs:785-786`); the gate refused such merges many times in the runs ("a notice reached … after its tests ran").
- G5: no job handed out, opened or merged while the stop stood or the store could not be read, through outages of every
  kind (no answer, 5xx, 429, writes refused).
- G8: the refold of the whole log equals the live fold after every step, and GitHub and the store never disagreed on a job's
  end, a standing block or a conversion where both held the fact (save while a command was owed its re-run).

## Harness limitations (what the simulator does not show)
- One clock in whole minutes; acts are atomic (an outage starts and ends between commands, never inside one). A role runs a
  command that failed, not recorded, again before anything else once the store answers (a job's by its current session; a
  restarted session takes it over); the store is behind GitHub until then.
- GitHub's required run is judged when `ready` marks, when `p4 test` asks a re-run, and on a push to a ready pull request
  (GitHub's synchronize run) — not later. A new requirement lands by a direct push to the tranche, standing for ARCH's
  merged work. A job's only provider change is its item's stated return type; the tests' runner is the one stand-in.
- Not simulated: walks, a tranche drop, purposes and plan advance, the push lease, the mechanical edit, a told job's
  related tests, the GitHub backend, an import key's times, the uses tables' rebuild, two sessions acting at once.
- The suite runs three 25-step seeds and six reproductions (about 15 s, four processes); each command costs git work and
  push and test the TypeScript reader, about 0.2 s a step, so the long runs are run.mjs's.
