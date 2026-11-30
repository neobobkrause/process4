# Fold experiment — clause inventory of the design slice

Scope: `design/02-modules-jobs-tests-and-the-notice.md`, **§6 (module tests), §7 (the notice to user
modules), §8 (who decides an interface)** — lines 47–143. Read for context, not inventoried: §1–§4 of the
same file and §9 (the mechanical edit / required run / dropped tranche) in `02b-slots-and-other-changes.md`.

Each clause: a one-line statement; the decision(s) behind it (record file + subject + date + the owner's
exact quoted words where the record carries them); and whether the slice states it **once (single-home)**
or **repeats/overlaps** it elsewhere in the slice. Line numbers are of the design file.

Record shorthand: **DD2** = `process/design-decisions-2.md`, **DD3** = `process/design-decisions-3.md`.
"Rule as it now stands" = the governing statement each DD entry carries under that heading.

---

## §6 Module tests (lines 49–59)

### C1 — The fixed test set (line 49)
*The tests are module tests, the internal walk and the external walk; before a release an install and an
update are each confirmed; nothing more — no further phases, gates, reviews or full regression; no other
check stops work.*
- DD2 "A job's tests, the test record and the required check" (the required check); DD2 "The walks' five
  matters" (the two walks) — 20 Nov 2026.
- Install/update-before-release is a **his-call item the fold explicitly left standing**: DD3 "The
  over-conservative-rules fold" — "an install and an update confirmed before a public release … are **not**
  in this decision and are not cut." — 29 Nov 2026.
- "No other check stops work" is the no-new-checks principle (design part 6 §7), reinforced by the fold.
- **Single-home.**

### C2 — When and how much a test runs; scope set by the tool (line 50)
*A test runs only with a fully informed reason; the tool sets scope — whole module (ordinary job), related
tests (told job), nothing where no running code changed, whole module where a told module's uses file is
missing/unreadable; a mock's notice runs the tests that mock the changed member (by the places named, not
the whole module); a change the tool cannot follow a call into reaches its related tests by the import
graph; comments/layout-only is not running code changed.*
- DD2 "A job's tests…" item 3 "The scope." "Decision: as recommended" — 20 Nov 2026 (told job's tests).
- "Nothing where no code runs" — owner: *"There's no need for the module jobs to run tests when no code is
  being run."* — 25 Nov 2026 (DD2 "Who a change tells").
- The mock / import-graph narrowing and the missing-uses-file fallback: DD3 fold **Group 1** (Rule 2) —
  "a told job's related tests chosen by recorded places and the import graph, not the whole module … the
  no-uses-file whole-module branch, dead for a told job, is kept only as a defensive fallback." — 29 Nov 2026.
- **Repeats/overlaps:** the told-job scope is restated at line 118; "nothing where no running code changed"
  recurs at lines 51 and 117–119, 121.

### C3 — A job's tests run once, in the job; the required run only reads the record (line 51)
*Own module only, once, before ready, in the job's own session, as one command it waits for; the tool
records the result on the PR; ready/merge only on a pass recorded after every notice for which the job
changed code; GitHub's required run only reads that record and runs no product code; a failure goes back to
the job; held by text; unproven.*
- DD2 "A job's tests…" items 1–2. Owner, 23 Nov 2026: *"running a test only as much as is minimally
  necessary to confirm that the test passes"; "a test should not be running multiple times"; "a job marks
  itself ready once it's already passed its tests"; "There's no reason for a job not to get the [notice]
  immediately".* Required-check name (fix A): *"Decision: adopt the round-4 fixes B, A and C in PR #14"* —
  19 Nov 2026. The two-part GitHub run, its 45-min limit and the second run removed by: *"Decision: the
  update plan as laid out"* — 24 Nov 2026. On tests not touching secrets: *"Tests are code. They don't even
  reference the environment's secret values…"* — 24 Nov 2026.
- **Repeats/overlaps:** "one command of a session" recurs at line 52; the record's existence is cross-referenced at line 109.

### C4 — A non-job PR is tested by ARCH's session, each module whole (line 52)
*A PR that is not a job's and changes module code/tests is tested the same way by ARCH's session, each
touched module whole (except a dropped tranche's, whose files are all main's); a test file moved unchanged
is not run for the move (runs at the new owner's next job); a module whose tests exceed one command of a
session is ARCH's to split.*
- DD2 "A job's tests…" item 5 — "tested the same way by ARCH's session, each touched module whole … A test
  file the module list gives to another module, unchanged, is not run for the move. A module whose tests
  take **more than two hours** is ARCH's to split." (The design abstracts "two hours" as "one command of a
  session"; see note in contradictions.md — this is a deliberate abstraction, not a conflict.)
- **Single-home** in the slice.

### C5 — Test quality duty (line 53)
*Coverage, correct results, error conditions properly identified/communicated, bounds checked; a test does
not fail for a different-but-valid response; "must be complete yet fast and efficient"; a duty of the job,
held by instructions, nothing measures it.*
- Owner's phrase *"complete yet fast and efficient"* — carried as design part 2 §6 (quoted in
  `process/research/module-tests-timeout-23nov.md`); not a dated "Decision:" line in the record. The
  different-but-valid-response rule mirrors the walks' AI-journey rule (DD2 "The walks' five matters" 9.2).
- **Single-home.**

### C6 — Structured comments and the tool can inform tests (line 54)
*So that boundaries are properly checked.*
- Build text 2b / DD2 "What the check refuses" (structured comments). **Single-home.**

### C7 — Every requirement tested at the module's interface (line 55)
- Design part 2 §7 (echoed at line 79: "The provider's own tests test every requirement at its interface").
- **Repeats/overlaps:** restated at line 79.

### C8 — The declared-uses-against-order check (line 56)
*Module tests include a check that declared uses match imports; it reads tests too ("I think it has to
check tests too"); declared uses = the providers the uses file names (tool-written from code+tests), matching
imports by construction; it refuses a use of a module not before this one in the order; a place outside the
standard that may refer to a later module is "cannot tell", not refused; a job cannot settle an order fault
in its own files — it reports to ARCH and is recorded blocked, and ARCH corrects the order/list/boundary.*
- DD2 "What the check refuses" item 3 "Declared uses." Owner: *"decision: option B, as recommended"* —
  22 Nov 2026 (a declared use of a later module). *"I think it has to check tests too"* — owner, carried in
  design line 56 and `process/research/uses-metadata-25nov/texts.md` (not a separate dated Decision line).
  Uses-file-by-construction: DD2 "Who a change tells" item 1.
- **Repeats/overlaps:** the order-fault/blocked path recurs at line 130 (rule 2) and §3 line 35 (outside
  slice); "declared uses = the uses file" is re-defined at line 94.

### C9 — The two further refusals, and no other (line 57)
*Beside the order check: (a) a structured comment disagreeing with the module's code; (b) the module's code
disagreeing with a provider's stated interface (the receiving side's comment counts); a wrong-typed value
inside an error assertion is "cannot tell", never refused; a reader complaint about plain uncommented code,
or one resting only on a gap in the tool's host description, is "cannot tell".*
- DD2 "What the check refuses" items 1–2. Owner: *"Decision: B"* — 19 Nov 2026 (fault D); *"Decision: 3B, as
  recommended"* — 22 Nov 2026 (refuse only what a comment states). The host-gap "cannot tell": decision H —
  27 Nov 2026 (DD2 "Who a change tells"; DD2 "The tool's reading…", decision J).
- **Repeats/overlaps:** the host-gap "cannot tell" recurs at line 94 and in the "tool's reading" entry.

### C10 — Tests and walk steps are product work (line 58)
*Each exists only to prove a named product requirement; a test or step serving the process is not allowed;
a rule in text.*
- Design part 2 §6 principle. **Single-home.**

### C11 — Built files never committed (line 59)
*Built at each walk, deployment and release.*
- **Single-home.**

---

## §7 The notice to user modules (lines 63–136)

### C12 — It is a notice, not a test; domain / range / means / change-of-meaning (line 63)
*Purpose is to save work; the owner's domain/range definition; means = the part the tool can check; a change
of meaning = a change to domain/range the means cannot show; no test of users runs before a provider's
change merges.*
- DD2 "Who a change tells" — owner's words, 14 Nov 2026 (recorded in neobobkrause/process3,
  `process4/owner_words/bob_words_14nov_notice_session.md`, commit 2a43eb5): *"The interface to a provider is
  it's domain. The bounds of valid values passed to and received from a provider are it's range. So what I'm
  saying is that any change to either a provider's domain or range necessitates that its users be retested.
  But if both domain and range stay the same, then no retesting of users is needed."*
- **Repeats/overlaps:** domain/range recur at lines 90 and 92.

### C13 — Who knows that an interface changes (table, lines 65–73)
*A table mapping each change-cause (requirement/flaw; a notice or own failed tests; a conversion; a
mechanical edit / module-list change / dropped tranche; an urgent fix) to who knows (ARCH / the job / the
tool).*
- DD2 "Who a change tells" item 2 — *"ARCH, the lanes behind its requirements, and the job are how a change
  no type or bound shows reaches its users."* Owner's note that *ARCH and the lanes, not the tool alone, give
  jobs the perspective to declare what tells* — 26 Nov 2026.
- **Repeats/overlaps:** the ARCH-names / job-declares split recurs at lines 77–78, 90 and 113.

### C14 — How that knowledge reaches the tool (lines 75–80)
*ARCH names each interface change (item, was/is); the job recognizes from what it changed and from each
notice (type→stated type, bound→bound line, meaning→PR declaration); the provider's own tests catch
accidental meaning changes; the tool works out the means, adds what is named and declared, takes off what
the job records, and tells the users.*
- DD2 "Who a change tells" items 2 & 5; DD2 "How `notify` reads the product."
- **Repeats/overlaps:** "provider's own tests at interface" = lines 55, 79, 121; the tool's add/subtract =
  lines 90 and 113.

### C15 — Items and their means (lines 82–88)
*Definition of an item; the full enumeration of "what it accepts" and "what it hands back"; kind/class
members; program-starter channels; taking in providers'; the closure (what is reached, what is left out).*
- DD2 "Who a change tells" item 2; build text 2b §6; `process/research/types-and-bounds-only-26nov.md`
  (the parts table).
- **Repeats/overlaps:** the telling subset is repeated at line 90; the closure is referenced again at line 113.

### C16 — What changes (what tells) (line 90)
*Owner: "only a change of an item's stated types or bounds tells…"; a changed item = stated types differ /
bound lines differ / removed / new type error / ARCH named / PR declared; errors, a value within a stated
type (a constant's included), other channels/settings/files, args written and test needs are listed but
tell no one; any difference in what it accepts (accepting more included) changes domain/range; transitive
ripple through the uses file.*
- DD2 "Who a change tells" item 2. Owner: *"only a change of an item's stated types or bounds tells; new
  errors, other values within the range, side effects and test prerequisites do not."* — 26 Nov 2026; then
  *"Decision: A"* — 26 Nov 2026 (a started program's start arguments and output tell; four readings stand).
  "Accepting more" reversal: *"Decision: remove the rule that accepting more tells no one; any change to what
  a provider accepts tells its users."* — 25 Nov 2026, 23:07 UTC.
- **Repeats/overlaps:** heavy — restates the domain/range of line 63, the means parts of lines 82–88, and
  point-1 telling (line 100).

### C17 — Not a change (line 92)
*Describing an item (stating a part the checker read as any value, code unchanged or change is the module's
conversion); a new item (unless it changes what an already-used name resolves to); a change to the insides
only.*
- DD2 "Who a change tells" item 3 — *"Describing is not changing; accepting more is."* Carries decision 2 of
  25 Nov (an unknown kind becoming known tells no one) and decision 1B (the union case).
- **Repeats/overlaps:** "insides only" is restated at line 113; describing-at-conversion overlaps line 121.

### C18 — Who uses what: the uses file (line 94)
*The uses file, tool-written from code+tests (never by hand but for a data file's copy); records each use
(a long enumeration), the places outside the standard, and the providers' parts each own item takes in;
rewritten only on own-code/tests change or a module-list move, never on a version/facility-list change;
names the tool version as information only; Node-feature-gap notes not kept; a place concerning only
Node/workerd/language/package tells no one.*
- DD2 "Who a change tells" item 1. Owner on uses-file versioning — 26 Nov 2026; decision A of 26 Nov (a
  Node/package place tells no one); decision H of 27 Nov (host gap is "cannot tell"). The full standard:
  *"Decision: C, the full standard, with the first pass of 8…"* — 25 Nov 2026, 18:51 UTC. Host
  classification: *"Decision: use the simplification: the tool carries Node's and workerd's facility
  classification; ARCH names the boundary modules and classifies the packages its product uses."* — 25 Nov
  2026, 20:26 UTC.
- **Repeats/overlaps:** the "Node/package place tells no one" recurs at line 111 and rule 2 (line 130);
  "declared uses = the uses file" overlaps line 56.

### C19 — The coding standard (line 96)
*Every module's code/tests keep it; every way a change can change a later module is a listed use or a listed
place outside the standard, never refused; two premises (the pinned type checker; true host descriptions);
the tool classifies host facilities, ARCH names boundary modules and classifies packages.*
- DD2 "Who a change tells" item 1; host-classification simplification (25 Nov 2026). **Single-home.**

### C20 — Who is told (line 98 + points 1–3, lines 100–102)
*Owner: "ideally only the users of the entry that changed"; one notice per module whose files a merge
changed (a conversion's sends none); each notice tells each module once; a module whose conversion has not
merged is told of nothing; (1) later modules whose uses file names a changed item where the change reaches;
(2) modules holding a marked copy or reading a relabelled kind; (3) on any change to the provider's files,
later modules with a place outside the standard that may refer to it, and earlier modules with an order
fault naming it — a test that mocks a member told only where that member's interface changed.*
- DD2 "Who a change tells" items 1 & 6; DD2 "How a notice reaches a user." Owner: *"ideally only the users of
  the entry that changed"* (carried in design line 98; `process/research/who-is-told-25nov.md`). Mock-telling
  narrowed: DD3 fold **Group 2** — "mock telling (only on a real interface change of the mocked member)." —
  29 Nov 2026. A conversion's merge sends none: 26 Nov 2026 (below).
- **Repeats/overlaps:** "a conversion's merge sends none / tells no one" at lines 98, 111, 121; "told of
  nothing before conversion merges" at lines 98 and 111.

### C21 — When a change reaches every use, and the exceptions (lines 104–109)
*A change reaches every use except: (i) kind/class member changes reach by member; (ii) an item whose means
differ only inside such kinds is told through them; (iii) a change of meaning alone does not reach a module
whose every use only names/hands-back the item where a later receiver is told (decided last-to-first);
(iv) a merge does not tell a module whose test record already ran its whole tests on the merged result.*
- DD2 "Who a change tells" (member reach; decision 4B context); DD2 "The tool's reading of a product under
  the standard"; the reach narrowing of DD3 fold Group 1 (preconditions Rules 3, 5, 6, 7 kept).
- **Single-home** (the detailed reach rules appear once).

### C22 — Not telling the others is safe (line 111)
*For a standard-kept module every dependency is a listed use; in each exception the module touches nothing
changed or already ran; a converted-but-not-to-standard module (a place outside, an order fault) is told of
every change it might see, save a conversion's.*
- DD2 "Who a change tells" item 1 (the safety argument); DD3 fold Group 1 (the kept preconditions).
- **Repeats/overlaps:** restates the justification behind points 1–3; "a conversion's merge tells no one" again.

### C23 — The insides only, and the `--same` record (line 113)
*The job knows when a change stays inside the module and declares nothing; ARCH names nothing for
interface-preserving work; where the tool finds an item changed whose domain/range the job knows are the
same, the job records it with one line why and that item tells no one; the record takes off only that item;
a wrong record is caught as an accidental meaning change.*
- DD2 "Who a change tells" item 3; owner, 25 Nov 2026 (~23:10 UTC): *"1. a job's record that a changed
  item's domain and range are the same take that item off the notice so long as all other changes are still
  properly factored into the decision of who to notify and who not to notify".* DD3 fold Group 2 — "a job's
  `--same` record the valve for the over-reports."
- **Repeats/overlaps:** overlaps line 92 ("a change to the insides only") and line 90 (named/declared).

### C24 — What a told module / told job does (lines 115–119)
*A module with an open job gets the notice at once (ARCH tells the job; it reruns tests if it changes code,
or records nothing-to-change and its pass stands); a module with no open job gets a told job; a told job
checks only the changed parts and runs only the related tests (chosen whole-file by named places / reached
pieces / changed lines; walks never among them); a told job finding nothing to change records that and runs
no test — pushing and merging if it declares an own item or its uses file was rewritten, else closing
unmerged.*
- DD2 "Who a change tells" item 3; owner, 25 Nov 2026: *"2. a told module that finds nothing to change,
  should not still run its related tests before it closes".* DD2 "How a notice reaches a user" items 2–3;
  DD3 fold Group 1 Rule 2 (related tests by places + import graph).
- **Repeats/overlaps:** the told-job scope restates C2 (line 50); the rerun restates line 51.

### C25 — The conversion (line 121)
*A module's first job under the standard; brings references into the standard, states types, obtains/marks
copies, lets the tool write the uses file; changes no behaviour; runs tests only where running code changed;
its merge tells no one; clears the notices waiting for its own module; reports waits/order faults to ARCH;
conversions start earliest-first and merge as any job.*
- DD2 "Who a change tells" item 6 — *"Decision: a conversion's merge tells no one."* — 26 Nov 2026 (PROCESS
  #19). `process/research/conversion-tells-no-one-26nov.md`. Clears waiting notices: decision A of 27 Nov 2026.
- **Repeats/overlaps:** "tells no one" = lines 98, 111; "runs tests only where running code changed" = lines
  50, 51.

### C26 — When the module list changes (line 123)
*The change sends no notice of itself; an item moved/split/renamed is removed from one module and new in the
other (users told); a bare provider-name change is a mechanical edit.*
- DD2 "Who a change tells" item 1 (module-list uses-file rewrite) and item 4 "An item's name" (*"Decision:4b"*
  — 25 Nov 2026).
- **Repeats/overlaps:** overlaps line 94's module-list uses-file rewrite.

### C27 — Unproven marker (line 125)
*All of §7 on a real product, and following a use to the tests that reach it (part 10).* (Status flag, not a
rule.) Mirrors the "Unproven" flags at line 51 and in DD2 "A job's tests…" item 3.

### C28 — Rules for the tool that finds the change (six rules, lines 127–134)
*(1) users found by reading uses files; (2) a place outside the standard told until converted — transitive
providers where unnamed, every earlier module only for an unresolved computed import; (3) a bound a kind
cannot express on its own marked line, a change to those words an interface change; (4) code that checks or
builds what crosses an interface names the kind in a comment; (5) a call by name uses a written-out name
through the provider's one operations table; (6) both comparison sides worked out at the same moment with
the same tool version.*
- DD2 "Who a change tells" item 1 (place-outside / transitive providers) and DD3 fold Group 1 Rule 1
  (`mayRefer: '*'` only for an unresolved computed import). Rule 3 bound-line quote — owner: *"If those
  words are changing, then there must be a reason why. It must be that that interface is changing, right?"*
  (design line 131; `process/research/notify-rerun-repeats-25nov.md`; conversational, 25 Nov 2026, not a
  dated Decision line). Rules 1/2/5/6 restate DD2 "The tool's reading of a product under the standard"
  (R1/R2/R17, determinism R22).
- **Repeats/overlaps: this whole block is largely a restatement** — rule 1 = line 94 / point 1; rule 2 =
  lines 94 and 111; rule 3 = lines 78, 85, 90. See report.md (redundancy).

### C29 — Which language reader the tool uses (line 136)
*A fact of the product, named in its process config.*
- DD2 "Who a change tells" (language reader); DD2 "What the check refuses" item 4 (reader excludes).
- **Single-home.**

---

## §8 Who decides an interface, and changes that must land together (lines 140–143)

### C30 — ARCH decides the interface (line 140)
*ARCH decides the interface between two modules; a change to the domain/range of an item a later module uses
is ARCH's to decide before it is built, with the reached users from their uses files; a provider's job may
propose one and does not build it until ARCH decides.*
- DD2 "Who a change tells" item 2 (ARCH names interface changes); design part 4 §1 (ARCH decides). **Single-home.**

### C31 — The merge wait (line 141) — SEE CONTRADICTION #1
*A job's PR merges once no job is open among the modules it uses — **the direct providers its uses file
names**, read at the tranche's newest commit and at the job's head, **not theirs in turn**; a blocked job
holds no one; a module with no uses file yet waits on the earlier modules it imports; a transitive ripple
needs no wait.*
- Design here follows DD3 fold **Group 3** — "Narrow the merge wait to direct providers (drop 'and theirs in
  turn', design part 2, section 8)" — 29 Nov 2026. **But** DD2 "The round: slots, merge order, blocked jobs
  and a flaw handed back" item 2 still reads "the providers its uses file names … **and theirs in turn**."
  See `contradictions.md` #1 (RESOLVED-BY-LATEST; the DD2 entry is stale/un-folded).
- **Repeats/overlaps:** "A blocked job holds no one" restates §3 line 35 and the DD2 round entry.

### C32 — No multi-module merge but the mechanical edit (line 142)
*Where modules must change together, ARCH orders the work so each merge passes on its own (provider accepts
the new form beside the old → users move → provider drops the old).*
- Design part 2 §8; the mechanical edit (02b §9). **Single-home.**

### C33 — An unachievable boundary is an architecture bug (line 143)
*ARCH corrects the module list or the interface and does not work round it.*
- Design part 2 §8 / part 4 (architecture-bug principle). **Single-home.**

---

**Total distinct clauses inventoried: 33** (C1–C33). Of these, 2 are status/marker lines (C27 is a pure
"Unproven" flag; the rest are rules). Distinct decisions behind them: see `report.md`.
