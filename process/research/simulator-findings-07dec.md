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
**Cleared by the store decides, part 3: G3, and the one-slot difference after a provider merge** (below). A test run's key
names the act (an id `p4 test` makes, written in its record); `plan advance` keeps an unconfirmed advance's key for its
re-run; `close` records the job's own facts before it closes; a job ready again after its block holds no slot in the store
until next-job hands it out. Each new store rule switches on only with the new facts (a run id; `s.marks`), so civicsmith's
log folds as before (`compat-civicsmith.test.mjs`, `civicsmith-log.test.mjs`, unchanged; no version bump). Runs behind it:
twelve seeds of 250 steps (about 3,100), and the nine reproductions. No act crashed. **G1-G5, G7 and G8 held at every
step; G6 broke only as (b)**, the one `todo` left. A difference seen while a command is owed its re-run is the store
behind GitHub until it runs (the trace says how many are owed), not a violation.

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

## G3 Each fact once — cleared (the spool part by decision 6; the rest by part 3)
- Reproduction `spool` (decision 6): a run made in a store outage was lost with the job session's spool. Now `test` fails,
  not recorded; the re-run sends the last run under its key and runs nothing (`testrun.mjs` testCmd).
- Reproduction `twice` (seeds 1, 4, 6, 7, 8, 12 on main): two passing runs at one head in one minute shared one key (minute,
  result, failed-run count) and the fold kept one. Now `p4 test` writes an id in its test record (`run`); the key is the
  commit and the id (`jobevents.mjs` testsInstance), which `state import`/`reconcile` read back; the fold takes a run with
  an id once per id (`reducer.mjs` job.tests). A record without one keeps the old key and the minute match.
- `plan advance` (not simulated): a fresh key on each call advanced twice where the store took the advance but its answer
  was lost. Now the key and body wait in the checkout's git directory until the store answers, and the re-run sends that
  same advance and makes no other (`charter.mjs` planAdvanceCmd); a refusal keeps nothing.
- A fact owed by a job whose pull request closes first (seed 5 on main: `close --nothing-to-change` closed on GitHub, the
  store refused job.closed, and the harness dropped the re-run of a closed job's command). Now `close` sends the job's own
  facts as GitHub holds them (head, newest run, mark, block or its end: `migrate.mjs` jobOwnFacts, the derivation
  `reconcile` uses) before it closes, failing before GitHub is touched; the harness runs close again on the closed pull
  request, whose re-run records the close. Left: a pull request closed outside `close` (on GitHub); `reconcile` sends only
  `job.closed` for it, and a run sent after the close would step the module's machine for an ended job (`job.tests` has no
  ended-job guard), so that repair is not made.

## G4 Slots — cleared (the store decides, part 2)
Reproduction `slots` (four modules with work, three slots): a pass on a draft moved the store to `ready-to-merge`, which the
views count finished, so next-job handed out a fourth job on three slots. Now the pass leaves the job in-progress (its slot
held) until `ready` tells the store of the mark, and the refill waits. The oracle counts a job finished only where it is
marked ready with its pass standing at its head, and a held-flaw job's slot freed (design part 4 section 10).

## G5 The owner's stop — cleared (decision 6)
Reproduction `stop` (writes refused; the owner sets the stop; the store recovers; ARCH hands out) handed out a job while the
stop waited in the owner's spool. Now `state write stop` fails, not recorded; the owner sets it again; next-job declines.

## G6 What is shown is what governs — (a, b, c, d) and the slot count cleared
- (a) Cleared (part 2): reproduction `shown` — a pass on a draft, or a push after a pass, showed "merges" that merge would
  not do. The panel's "merges" now needs the store's ready-to-merge, which needs the mark and a pass at the current head.
- (b) **Cleared 9 Dec (PR 748, the owner's item 7):** import and reconcile read, once per converted module with no work
  and no open job, its newest merged job's pass (and a nothing-to-change close before it), which the store keeps on the
  ended job; `close --nothing-to-change` now marks its close in the store. The module settles at the round boundary. On
  civicsmith at most 77 comment reads per import or reconcile. Seed 1 at 200 steps shows one G8 (a command owed its
  re-run at step 190), on main before these changes too: not yet traced. The fault was: at bring-up every converted module with no work is `needs-work` in the store and listed in the panel's plan,
  which next-job never offers, and it never settles. Cause: the import seeds converted modules `needs-work`; DONE is proven
  only by a round record's verdict or a merged job with a pass (`reducer.mjs` doneOf); round open lists only modules with
  work or a job. A `finished` verdict for them is not within `settled` (decision 2, clause 3: "a recorded standing pass at
  the current tip"): the store holds no pass for them — import reads no comments of merged pull requests, so a conversion's
  pass on GitHub never reaches it, and nothing records a module's own tests at the tranche tip. What is missing: a test
  fact per converted module at the tip (or its newest merged job's pass, read once per module), which the store then reads.
- (c) Cleared (part 1): the panel's and `ask next`'s "start next" now name next-job's own pick (`commands.mjs` nextPick).
- (d) Cleared (part 2): after a job's third failed run the store holds it `held-flaw`; `ready` refuses the mark while it is
  held (reproduction `held`). A job marked ready before it was held keeps GitHub's mark; the store and merge hold it.
- Slot count, cleared (part 3; seed 6, reproduction `again`): a job blocked on a provider, the provider merged, slots full.
  The store took the job's slot back at the merge (in-progress, a slot holder) and showed four in use; next-job counted it
  ready again, holding no slot until it hands it out (`round.mjs` slots, readyAgain): the design's reading, as its session
  stopped when it blocked. A fault of the store's count. Now, under the mark rule, the fold keeps the ended block's time on
  the job (`again`) until a round record says it `restarted` since, and the slot views leave it out until then.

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
  Since 7 Dec G8 also runs `p4 compare` (compare.mjs, the read-only store-against-GitHub comparison PROCESS reads; option B
  items 2 and 4) after every step, told exactly which commands are owed: no unexplained difference in twelve seeds (six of
  150 steps, six of 250; about 2,400 steps).

## Harness limitations (what the simulator does not show)
- One clock in whole minutes; acts are atomic (an outage starts and ends between commands, never inside one). A role runs a
  command that failed, not recorded, again before anything else once the store answers (a job's by its current session, a
  restarted one taking it over; a close on its closed pull request); the store is behind GitHub until then.
- GitHub's required run is judged when `ready` marks, when `p4 test` asks a re-run, and on a push to a ready pull request
  (GitHub's synchronize run) — not later. A new requirement lands by a direct push to the tranche, standing for ARCH's
  merged work. A job's only provider change is its item's stated return type; the tests' runner is the one stand-in.
- Not simulated: walks, a tranche drop, purposes and plan advance, the push lease, the mechanical edit, a told job's
  related tests, the GitHub backend, an import key's times, the uses tables' rebuild, two sessions acting at once, a pull
  request closed by anyone but its job. The suite runs three 25-step seeds and eight reproductions (four processes); about
  0.2 s a step (git work; push and test run the TypeScript reader), so the long runs are run.mjs's.
