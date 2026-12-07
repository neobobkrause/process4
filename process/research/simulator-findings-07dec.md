# What the simulator found on today's code (7 Dec 2026)

Step B1 of option B (`load-bearing-07dec.md`): a simulator in the tool's own suite drives the REAL commands (next-job,
branch, open, push with its flags, test, ready, close, merge, notify, round-done, round open, reconcile, sessions, state
write) against GitHub in memory and the store's real fold and views, through generated sequences, and checks the eight
guarantees after every step. Code: `tool/test/sim/` (product, store, world, gen, checks, simulate, scenarios, run);
`tool/test/sim.test.mjs` in the suite. Run long: `node tool/test/sim/run.mjs <seed> <steps> [--trace]`; a reproduction:
`node tool/test/sim/run.mjs --scenario <name>`. This report is the work list; nothing in the tool or the service changed.

Runs behind it: nine seeds, 2,100 generated steps (6 x 200, 3 x 300), plus seven reproductions. No act crashed: every
command ended in an outcome or a refusal. **G2 (the notice gate) and G8 (the log rebuilds) held at every step.** G1, G3,
G4, G5, G6 and G7 break; each has a short reproduction below and a `todo` test in the suite naming its work item.
A violation is attributed to the spool where facts were waiting in one when it was seen (the trace says how many).

## G1 Nothing stranded — a notice to a module with no open job is never work
Reproduction `notice` (every module converted, only `orders` with work): ARCH hands out orders (2); its job changes
`order`'s stated type, tests, marks ready; ARCH merges it. notify tells `stock` and `report`, which have no open job.
After the merge both have work by the design, unfrozen, and next-job offers neither ("tool absent; store needs-work").
- Cause: notify writes a told module's waiting work to the GitHub issue on every backend — `tool/lib/notify.mjs:337-342`
  (`readRecords(ctx.gh, …)`, `writeRecord(ctx.gh, …)`), and its conversion clear at `notify.mjs:349-357`. next-job and
  open read the waiting work from the store's records (`tool/lib/commands.mjs:989`, `:457`; `tool/lib/round.mjs:180`).
  The store has the notice (`notice.arrived`, sent at `notify.mjs:327`) but holds no work line for it, so the picker never
  sees it; a later job of the module is opened without it, and the store's DONE predicate then takes that job as having
  taken the notice up (`service/src/reducer.mjs:223`), settling the module at the next boundary (seen in a long run).
- Also seen (attributed to the spool): a job whose session was archived while the listing that says so waited in ARCH's
  spool is shown to no one (no `open_no_session`).
- Fix category: **store decides** — notify records waiting work through the store (`recordStore`), or the store derives
  a notice's work from `notice.arrived` and next-job reads it there.

## G3 Each fact once — facts lost with a session's spool; two runs one fact
Reproduction `spool`: a job tests during a store outage (its run spooled in the job session's own spool); the outage ends;
the session is archived. The run is in no store and no live spool — lost (seen also for a block and a block's end).
- Cause: the spool is one file per machine (`tool/lib/spool.mjs:14-23`), flushed only by that machine's next send
  (`tool/lib/stateservice.mjs:62-70`); every live send goes through it and swallows the rest (`tool/lib/jobevents.mjs:44-55`).
  An archived job's session never sends again. `reconcile` repairs a run only while the job is open and its record still
  holds that run (`tool/lib/migrate.mjs:116`; the record is rewritten in place, so only the newest); an earlier run, a
  notice, or a record written through the spool (the stop, the round, waiting work) it never sends.
- Fix category: **write order: fail if not recorded** (decision 5's spool clause).

Reproduction `twice`: two passing runs at one head within one minute. GitHub's record and the store keep one.
- Cause: a run's key names its minute, result and failed-run count (`tool/lib/testrun.mjs:21`, `:160`;
  `tool/lib/jobevents.mjs:33`), and the fold takes a run with the same `ran_at` and result once (`reducer.mjs:603`).
- Fix category: **key names the act** (an id the command makes, written beside its record).

## G4 Slots — a pass frees the running slot before the job is marked ready
Reproduction `slots` (four modules with work, three slots): three jobs handed out; one tests and passes, still a draft;
next-job hands out a fourth: four jobs running on three slots ("the tool counted 3 in use of 3").
- Cause: a passing run moves the store to `ready-to-merge` (`service/src/transition.mjs:194-196`); the views count that
  state as finished, not running (`service/src/views.mjs:38`, `:193`), and next-job's slots read those holders
  (`tool/lib/round.mjs:392-396`). Design part 2 section 5 frees the slot of "a finished job awaiting merge": marked
  ready. Nothing tells the store of `ready` (`commands.mjs:527-549` sends only a no-test answer) or of a later push.
- Fix category: **store decides** (a `ready` fact and a new head move the state; the slots follow it).

## G5 The owner's stop — a stop the store refused to write lets work go
Reproduction `stop`: the store answers reads but refuses writes (500, "not recorded"); the owner sets the stop
(`state write stop` says it wrote it); the store recovers; ARCH's next-job hands out and opens a job while the stop stands.
- Cause: `stateWrite` (`commands.mjs:794-819`) writes through `serviceWriteRecord` (`stateservice.mjs:95-101`), whose
  `serviceSend` spools a 5xx (`stateservice.mjs:68`) into the writer's machine and returns as written. The stop waits in
  the owner's spool; every other role reads the store (`commands.mjs:989-994`), which has none.
- Fix category: **write order: fail if not recorded** (the owner sees the stop did not land, and sets it again).

## G6 What is shown is what governs — four places the panel and the commands differ
- (a) Reproduction `shown`: a job's pass on a draft makes the panel and `ask` show "merges"; merge would not merge
  (GitHub refuses a draft); likewise after a push following a pass (the head moved, GitHub's run fails, the store still
  says ready). Cause: as G4 — `transition.mjs:194-196`; push sends only the module's uses (`commands.mjs:213`);
  `views.mjs:341` reads the state. The merge itself is safe (GitHub refuses); what is shown is wrong.
- (b) At bring-up every converted module with no work is `needs-work` in the store and listed in the panel's plan, which
  next-job never offers, and it never settles. Cause: the import seeds converted modules `needs-work`
  (`reducer.mjs:512`); DONE is proven only by a round record's verdict or a merged job with a pass
  (`reducer.mjs:217-230`); round open records verdicts only for modules with work or a job (`round.mjs:329-331`), and an
  imported conversion carries no test fact.
- (c) The panel's and `ask next`'s "start next" come from the store's `/next` view, which names conversions only
  (`views.mjs:423-467`, `:816`; `tool/lib/interface.mjs:80-93`); next-job picks the earliest work of any kind
  (`round.mjs:484`): the panel says audit's conversion, next-job hands out orders.
- (d) After a job's third failed run the store holds it `held-flaw`; the job passes and `ready` (which reads GitHub only,
  `commands.mjs:527-549`) marks it ready; GitHub shows it ready, the store not.
- Fix category: **store decides** (one derivation every reader reads; the store told of `ready`, new heads, and settled
  at bring-up from GitHub's facts).

## G7 Rounds end — round-done reads a store that lags
- Reproduction `notice` (above): after the merge round-done says "done" while `stock` and `report` have notices waiting.
  Cause: G1's.
- Reproduction `round`: orders merges (the frontier freezes clock to orders); the store refuses writes; ARCH runs
  round-done (done) and round open, which says "opened t1 round 2"; the store recovers; a requirement lands on dates.
  round-done says done and next-job holds dates "frozen, at/before the merge-frontier": the round record waits in ARCH's
  spool (`commands.mjs:1113` through `serviceWriteRecord`). When it is sent, the store stamps it then and folds its boundary
  there (`reducer.mjs:767-771`, `:286`), after any merge made meanwhile: those modules freeze in the wrong round.
- Fix category: **write order: fail if not recorded**; and **counts not times** (a merge carries the round it is in).

## What held, and how hard it was pushed
- G2: no job merged with a notice unanswered. The tool's merge reads the GitHub job block's notice count beside the store
  (`commands.mjs:722-723`); the gate refused such merges many times in the runs ("a notice reached … after its tests ran").
- G8: the refold of the whole log equals the live fold after every step, and GitHub and the store never disagreed on a job's
  end, a standing block or a conversion where both held the fact.

## Harness limitations (what the simulator does not show)
- One clock in whole minutes; acts are atomic (an outage starts and ends between commands, never inside one).
- GitHub's required run is judged when `ready` marks, when `p4 test` asks a re-run, and on a push to a ready pull request
  (GitHub's synchronize run) — not later. A new requirement lands by a direct push to the tranche, standing for ARCH's
  merged work. A job's only provider change is its item's stated return type; the tests' runner is the one stand-in.
- Not simulated: walks, a tranche drop, purposes and plan advance, the push lease, the mechanical edit, a told job's
  related tests, the GitHub backend, an import key's times, the uses tables' rebuild, two sessions acting at once.
- The suite runs three 25-step seeds and six reproductions (about 12 s, four processes); each command costs git work and
  push and test the TypeScript reader, about 0.2 s a step, so the long runs are run.mjs's.
