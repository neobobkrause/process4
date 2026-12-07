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

**Cleared by the store decides, part 1: G1, G6 (c), and the notice part of G7** (below).

**Cleared by the store decides, part 2: G4, G6 (a, d) and G7** (below). The tool tells the store of a job's ready mark
(`job.ready`, sent by `ready` and its re-run) and of its pull request's heads (`job.head`, sent by `open`, `push`, `test`'s
merge of its base, a restart's advance, `ready`, and `state import`/`reconcile`); under them a job is ready-to-merge only
while marked ready with its newest run at its current head passed after every notice (`transition.mjs` `marks`,
`reducer.mjs` passStandsMarked), so it holds its running slot until then, and a new head takes a ready job back to running.
The rule switches on per product at its log's first such fact (`s.marks`); a log without one folds byte for byte as before
(`service/test/compat-civicsmith.test.mjs`, civicsmith's log event by event against the older reducer; no version bump).
Runs behind it: nine seeds, about 2,500 generated steps (5 x 300, 4 x 250), and the reproductions (`slots`, `shown`, `held`
and the rest). No act crashed. **G1, G2, G4, G5, G7 and G8 held at every step.** Left: G3 (`twice`; a closed job's owed
fact) and G6 (b), each a `todo` in the suite. A difference seen while a command is owed its re-run is the store behind
GitHub until it runs (the trace says how many are owed), not a violation.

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

## G4 Slots — cleared (the store decides, part 2)
Reproduction `slots` (four modules with work, three slots): a pass on a draft moved the store to `ready-to-merge`, which the
views count finished, so next-job handed out a fourth job on three slots. Now the pass leaves the job in-progress (its slot
held) until `ready` tells the store of the mark, and the refill waits. The oracle counts a job finished only where it is
marked ready with its pass standing at its head, and a held-flaw job's slot freed (design part 4 section 10).

## G5 The owner's stop — cleared (decision 6)
Reproduction `stop` (the store answers reads, refuses writes; the owner sets the stop; the store recovers; ARCH hands out)
used to hand out a job while the stop waited in the owner's spool. Now `state write stop` fails, "the store did not record
the stop record … run the same command again once the store answers"; the owner sets it again, and next-job declines. A
`todo` no longer: an ordinary test in the suite.

## G6 What is shown is what governs — (a, c, d) cleared, (b) left
- (a) Cleared (part 2): reproduction `shown` — a pass on a draft, or a push after a pass, showed "merges" that merge would
  not do. The panel's "merges" now needs the store's ready-to-merge, which needs the mark and a pass at the current head.
- (b) Left: at bring-up every converted module with no work is `needs-work` in the store and listed in the panel's plan,
  which next-job never offers, and it never settles. Cause: the import seeds converted modules `needs-work`
  (`reducer.mjs` module.declared); DONE is proven only by a round record's verdict or a merged job with a pass
  (`reducer.mjs` doneOf); round open records verdicts only for modules with work or a job (`round.mjs` moduleStates), and a
  new tranche's record none, and an imported conversion carries no test fact. Fix category: **store decides** — round open
  would give a `finished` verdict for every converted module without work; that changes what the round record holds and
  what round-done lists, more than a small change, so it is left.
- (c) Cleared (part 1): the panel's and `ask next`'s "start next" now name next-job's own pick (`commands.mjs` nextPick).
- (d) Cleared (part 2): after a job's third failed run the store holds it `held-flaw`; `ready` (GitHub only) marked it ready.
  Now `ready` reads the store's build state and refuses while it is held (reproduction `held`). A job marked ready before
  it was held keeps GitHub's mark (none is taken back); the store and merge hold it, and the check reads the store there.
- Seen once (seed 6; on main too, seed 8): after a provider merges, the store holds a job whose block ended in-progress
  (holding its slot) while next-job leaves it out of its running count (handed out again): the counts differ by one.

## G7 Rounds end — cleared (the spool and notice parts earlier; the rest by part 2)
- Seed 8: round-done said done while a job whose pass was recorded was still a draft (G4's cause): cleared with G4.
- Seeds 1, 4: a held-flaw job ran `push --unblocked`; the store took it as ARCH ending the work (needs-work) while the pull
  request stayed open, and round-done said done. Now, under the rule, the unblock lets the job go on (in-progress, or
  ready-to-merge where its pass stands; its count restarted), as the job does (reproduction `held`).
- Left for **counts not times**: a merge carries the round it is in (`reducer.mjs` round boundary); not seen as a violation.

## What held, and how hard it was pushed
- G4: no hand-out above the slot number or the cap, and no free slot left unfilled with work ready.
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
