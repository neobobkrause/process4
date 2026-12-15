### Subject: A tranche opens: from main, by ARCH, with its scope

**The rule as it now stands.**

1. **No owner approval.** A tranche opens because the product has work to do — requirements added or changed, issues
   raised by its lanes, flaws found by walks or by jobs, and notices between modules. There is no single purpose to state
   and no owner review or approval before it opens: ARCH opens the tranche and decides its scope. The owner directs the
   product continuously — through the coordinator and the lanes, and by marked instructions (put a module first, change the
   slot number, stop, move versions) — and still approves every public release (design part 1, section 3; part 3, section
   1; part 4, section 1).
2. **From main.** A product's tranche branch is made from the newest commit of its main branch, also where main already
   holds an earlier history; its opening is recorded in the store as a merge is (the design of 14 December, section 3) (design part 7, section 4, act 8; part 6, section 2; build text 4, stage 1).
3. **Its scope.** Where a tranche holds less than all the work, ARCH records its scope in the store's round: the tranche, and
   the requirements (`<module> R<n>`) or whole modules it holds. While it stands, a requirement not yet met is work only where
   the scope names it; every other requirement waits until the tranche ends. Notices, walk flaws and flaws a job reports are
   always work, since they come from the tranche's own changes. ARCH rewrites the scope as it adds work, and in the same act
   as a split moves requirement lines. With no scope, every requirement is work. The store keeps a row only for an unmet requirement in scope, so the plan and
   `open` honour it; a job is handed only those, and leaves the module's others alone. The scope ends with the tranche (design part 3, section 1; build text 5,
   section 2; build text 1b, commands 3 and 9; ARCH's rule 6; the job's rule 1). Not given by it: confirming stability
   before other work starts is the owner's halt.
4. **The build plan of purposes.** The owner may give the product a build plan: an ordered list of purposes, each a focus
   its jobs take on (for example, convert every module; then refactor; then the default — unmet requirements, flaws and
   notices), with a completion condition. The current purpose sets the tranche's scope (point 3) and persists across
   successive tranches until ARCH judges its condition met; the tool then advances the plan to the next purpose, and to the
   default purpose when none remains or none was stated (so a product that wants no phases is unchanged). ARCH and the jobs
   read only the current focus, never whether it is special or default; the tool holds the sequence and advances it, which
   keeps them simple and out of ARCH's context. A purpose is a filter on what counts as work, as the scope is: it adds no
   test, gate, review or stop, and advancement is the tool's computation on ARCH's determination, not an owner gate. Flaws
   are work within the current purpose; a purpose that does not take on flaws defers them to the purpose that does. Notices
   stay always work, since a merge's users must be re-checked within the tranche (a conversions-only purpose still sends
   none, a conversion's merge telling no one), and the work a purpose surfaces but does not take on (notices to merged
   modules, flaws) is recorded against those modules and carried to a later round whose focus takes it on, never chased and
   never stalled on. The owner states the build plan as marked direction through the coordinator (part 1, section 4), where
   it is held; the tool derives the current scope into the round record as now. The tranche's merge to main is unchanged — a
   purpose spans one or more tranches (the least-disruptive reading; whether each purpose takes its own tranche is a
   sub-detail left open, part 10). The build plan's hold and advance are built with the operational store (the records
   store's first facet; part 10). Grounds: `process/research/build-plan-purposes-27nov.md`.

**Terminology evolved (6 Dec 2026; `build-plan-redesign.md`).** The owner's ordered sequence of purposes — the mechanism this
subject records — is retained in full (he states it; the tool holds and advances it). What changed is the words: "build plan"
is now reclaimed for the per-round **derived work-set** (the modules not `settled`), and the owner's ordered sequence is now
named just **"the purposes"**. "Purpose" is a round's aim and end condition; "focus" is the per-job work (split apart). See
`build-plan-redesign.md` for the three-loop model this sits in.

Why: the owner's approval of a tranche was a step nothing needed; the trial's tranche branch, made with a history of its own,
could not merge into main (the one-off repair was option C: ARCH joined the two histories by one pull request into main, and
the owner carried his approvals onto the tranche branch by clicks); and the tool counted every unmet requirement as work, so
ARCH could hold none out. The scope was option D of four (A no change; B a held mark; C a held list; D a scope list).
Researched in `process/research/tranche-unrelated-to-main-20nov.md` and `process/research/held-requirements-23nov.md`.

**The owner's words.** On the trial's tranche branch: "Decision: option C (But, god, I hope this doesn't take any more time. We've
already sent 2 hours on this silly problem.) Go!" — 20 November 2026. "Decision: fix the setup
text" — 20 November 2026.
On approval of a tranche: "Decision: Remove the owner's tranche-approval" — 20 November 2026.
On a tranche's scope: "Decision: D, as recommended" — 24 November 2026 (in PROCESS #11's session).
On the build plan of purposes: "Decision: the build plan of purposes, option B" — 1 December 2026 (in PROCESS #31's session).
The options put: 0 no change; A a single current purpose the owner states each time; B the build plan — an ordered sequence of
purposes with completion conditions, the tool advancing automatically, the default when none remains (recommended, his
direction). Grounds: `process/research/build-plan-purposes-27nov.md`.
On whether the completion condition needs an automatic "every module converted" signal to gate advancement, or ARCH's
determination is enough (register R7.2): "Decision: ARCH's judgment is sufficient" — 3 December 2026 (on his standing page). This
confirms the design as it stands — advancement is the tool's computation on ARCH's determination, not an automatic gate — so no
change; adding an automatic completion gate would be a new gate (rule 2), and is not wanted.
On how the next job is picked on the state-service backend (resolving R10.1, the dead selection branches, and R10.2, two scope
representations): "Decision: Reuse the proven picker over the store records" — 3 December 2026 (chat, in PROCESS #49's session).
The service backend now runs the same proven records-reading selector the GitHub backend uses (`next-job` over the stored round,
waiting-work and module records, reading the repo for unmet requirements and flaws), with the current purpose's charter as an
orthogonal kind-filter on top; the round-record scope (point 3) stays the one scope axis (R10.2). The store's own, never-fed
work-selection event parallel is removed (R10.1): the never-produced kinds `work.waiting`/`work.offered`/`work.taken`/
`merge.refused` and the state they fed. This makes refactor and default rounds work on the service backend — a converted
module's work needs the repo, which the store's own view cannot read — and confirms the design as it stands (one picker; the
build plan sets scope, point 4): no design change, a tool-correctness alignment.
