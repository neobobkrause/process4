# Over-conservative rules: researched implications and firm recommendations (29 Nov 2026, PROCESS #23)

At the owner's instruction (29 Nov, this session): the design is too extensive for him to assess tab by tab, so the
recommended removals "should be the result of fully researched implications to the proper, stable, efficient, and
productive functioning of the process meeting all functional requirements," and the "rules to remove" document must fully
reflect that. This file is the grounds (PROCESS rule 3: record research before proposing). It supersedes the raw candidate
list in `conservative-rules-audit-29nov.md`, which this research found too blunt.

## Method

Four workers (separate briefs, parallel) traced the full implications of removing each group of candidate rules against the
whole design (`design/`) and the build texts (`build/`), each answering, per rule: what it guards; what depends on it; the
worst realistic failure if removed/narrowed and exactly where it is caught (the provider's own interface tests, the user
module's next job, the walks, the required run) or whether it reaches `main` uncaught; whether any functional requirement
would break (the design *is* the requirements, part 0 §1) or must change (needing the owner's explicit approval); the
effect on stability, efficiency and productivity; and a firm recommendation, keeping a rule only against a concrete uncaught
failure or a load-bearing requirement, never out of caution.

PROCESS then verified the decision-critical claims against the source directly (the owner's rule: check workers' key
claims; state only from a read). Confirmed by read: design 02 §3 (scope default), 02 §6 ("a test does not fail because it
got a different but still valid response"; "a pass recorded after every notice for which the job changed code"), 02 §7
(completeness premise; "every function member for a computed access"; points 3–4), 02 §8 ("and theirs in turn"); build 02c
R13/R16/R19/R20/R21/R22 wording and line 52 ("a place that breaks one is listed with its rule, never refused, and told");
build 05c §6–§7 (mayRefer `*`; mock/package/whole → every test file; module-bounded closure); build 03b §2 (walk climbs to
transitive users; ARCH trims) and §5 (redeploy fresh); build 05b §5 (size-collapse to `whole`; a late irrelevant notice
needs no test).

## The headline finding

The audit framed six groups as one "remove/narrow" family. Fully researched, the result is **selective, not sweeping**:
the removable over-caution is concentrated in a few places that are each **backed by the measured civicsmith failure** (the
199-module notice and whole-module retests), while much of what the audit flagged is **not conservatism** — it is a
correctness floor, a published-limit guard the owner asked to honour, an acceptance test, or a measured invariant. Several
audit items were **mis-filed or mis-framed** (corrected below). Crucially, in Group 1 the rules to **keep** (3, 6, 7) are
the very preconditions that make the rules to **narrow** (1, 2, 4) safe.

## Group 1 — "cannot tell → the broadest set" (the scale killer)

The notice rests on the coding standard: for a converted, standard-kept module every dependency is a listed use (02 §7),
so none of these fallbacks fire for it — each fires only on outside-standard/unconverted code, and a conversion's merge
tells no one. So a narrowed miss lands in the owner's already-accepted bucket (the user's next job and the walks), except
where the walk itself is what is narrowed (Rule 7).

- **Rule 1 — "a place outside the standard may refer to EVERY EARLIER module" [the one he named]. NARROW.** This is the
  199-module-notice cause (notice frequency ≈ product size). The reach can be bounded without loss: an outside place in
  module M reaches another product module only through M's imports (its transitive providers, already computed for merges)
  or through an unresolved computed import. Replace `mayRefer: '*'` with M's transitive providers; keep `'*'` only for a
  place whose mechanism is an unresolved computed `import`/`require`. Residual miss: a dependency through a global/singleton
  registry M never imports — caught at M's next job and the walks. The functional guarantee ("told of every change it might
  see," 02 §7) is **not weakened**, only re-scoped to its true extent; it rests on a stated language premise (a cross-module
  binding comes only from an import or an unresolved computed import) the owner should bless. **Requirement flag.**
- **Rule 2 — a told job's related tests collapse to the WHOLE MODULE (cannot-follow / no-uses-file / mock or package).
  NARROW (three parts).** (i) The "no uses file" branch is unreachable for a told job (a told module has a merged
  conversion, which writes the uses file) — remove the dead branch. (ii) mock/package reasons name a provider and a
  recorded place — select the test files reaching those places, not the whole module. (iii) cannot-follow-code falls back
  to import-graph reachability (the design's own 02 §7 form), not the whole module. This is the whole-module-retest cause.
  Moves toward the stated rule "runs only the tests that relate" (02 §7); no requirement change. Safe only because Rule 3
  is kept (below).
- **Rule 4 — a notice too large for the job block collapses to `whole` → whole-module tests. NARROW (really remove the
  collapse).** The driver is a self-imposed single-comment size limit, not real uncertainty — the places are known. Reuse
  the existing comment-spill (build 5 §1, "a record of 60,000 characters or more is written in as many comments as it
  needs"); collapse only a single reason that alone exceeds a comment (astronomically unlikely). No places lost, so no
  downstream catch needed. Independent and purely beneficial — safe to do first. **See the capability interaction below:
  a move of records to an external store removes the comment-size limit entirely, which would moot this fix.**
- **Rule 3 — an unresolved import makes the WHOLE TEST FILE related. KEEP.** Already at the fix principle's "confine to the
  one unresolved place" (file granularity, not the module). It is the confinement that makes Rule 2(iii) safe. Nothing
  over-broad to remove.
- **Rule 5 — "no scope, or one naming another tranche, counts every requirement." KEEP (mis-filed into Group 1).** This is
  the default meaning of design requirement 02 §3 ("the scope is all the work unless ARCH records a smaller one"), not a
  tool-uncertainty-to-reach conversion. Narrowing it would halt or mis-scope a round. **Note: this text is exactly where
  the build-plan-of-purposes edits land** (build 5 §2) — handle it with the build-plan, not separately.
- **Rule 6 — means closure: "where the language does not decide which piece is meant, every candidate is in." KEEP
  (mis-characterised as a scale item).** It is the soundness floor of the means and underwrites "safe not to tell" (02
  §7) — i.e. it is *why* Rule 1's narrowing is safe for standard modules. It is already type-narrowed ("every function
  member for a computed access") and **module-bounded, not product-scale** (the closure is of the module's own pieces;
  a stateless module's insides are left out). Over-inclusion also mostly lands on the non-telling parts of the means.
- **Rule 7 — a deep module naming no walk area → walk all its transitive users. KEEP (the clearest keep).** The transitive
  users are the *actual* dependents (not uncertainty-to-reach), and the walk is the catch-of-last-resort — the net under
  every other narrowing. Narrowing it to the told-set would couple the backstop to the analysis it backstops, producing the
  **one uncaught-to-main path** in the group (a change-of-meaning the tool and job both missed, on a screen whose user was
  not told). It is already trimmed by ARCH's judgment (03b §2). Do not narrow.

**Dependency structure (the heart of it):** Rule 1's narrowing is safe only because Rule 6 is kept (uses files stay
complete for standard modules); Rule 2(iii) is safe only because Rule 3 is kept (the unresolved-import file is still run);
all three narrows' residual misses rely on Rule 7 being kept (the walks catch them). The three keeps are the preconditions
of the three narrows. Order: Rule 4 first (independent, no risk); then Rules 1 + 2; no change to 3, 5, 6, 7.

## Group 2 — over-detection / notify-when-nothing-changed

- **Equivalent-rewrite asymmetry ("may find a change in an equivalent rewrite, never miss one in a different one").
  NARROW.** The stated-type/bound comparison is already exact; the asymmetry bites only the computed means parts. The
  measured proof told 281 without need (54 "computed over-approximations") against 16 missed. Adopt the precision-26nov
  tool tightening (which fixes real misses too, 16→1), keep exact stated-type/bound comparison and `--same`; drop the
  standing licence to over-report. Residue caught at provider interface tests / next job / walks. The biggest instance
  (converting a product) is already neutralised by "a conversion's merge tells no one."
- **Notify on any provider change for outside-standard places and mocks "whether or not an item changed." NARROW (mocks
  only).** The outside-standard/order-fault telling is uncomputable-to-narrow and already the owner's transitional
  decision (self-extinguishing on conversion) — keep it. The enduring over-detection is the mock case: narrow to an actual
  interface change of the mocked member. Residual mock-drift caught at the walks and the provider's own interface tests.
- **Retest on a package/host version bump. NARROW toward removal — but YOUR CALL.** This is the one Group-2 item with a
  genuine open reconciliation: it sits against the owner's decided "test prerequisites do not tell" and the 26-Nov "a uses
  file is not rewritten for a version change," yet removing the auto-notify **widens the in-tranche exposure window** for a
  silent package break (caught at the using module's next job, the walks, and the release-time install/update). Present as
  his trade, not a settled narrowing.
- **A late notice voids the pass. KEEP — and correct the audit.** The audit said it forces "a full retest even if it
  touches nothing." Inaccurate: a late irrelevant notice is cleared with a **one-line record and no test** (02 §7; build
  05b §5, "No test runs for them"); a relevant one reruns only related tests. This rule *is* the merge-time enforcement of
  the owner's core retest requirement (02 §6) and is already as narrow as that requirement permits. Its apparent cost is
  inherited from the false notices of the three items above; fix those and it fires only on real changes.

## Group 3 — GitHub-throughput caution

The measured suspension (process3) came from unbounded **push** growth on a never-merged state branch, which Process4 has
already removed structurally (state in issue comments rewritten in place; unchanged bodies not rewritten). What the
remaining margins guard is the set of **published GitHub limits the owner asked to honour**, several of them **invisible**
(80/min, 500/h), where "obey the measured response" is impossible without risking the ban GitHub warns of.

- **Forced 1-minute merge gap; per-role ~95% shares; secondary-limit refusal freezes the machine's writes; 1-second write
  spacing; the 30-minute wait cap. KEEP (the mechanisms).** Each tracks a published limit or is the minimal correct
  reaction to an actual refusal; none scales with product size. Tunable, not conservatism: make the 95% shares a per-product
  config value and raise toward 100% where headroom is measured; the 30-minute cap figure is freely tunable (it loses no
  work — it prints when to rerun).
- **Merge waits on the FULL TRANSITIVE CLOSURE of providers' open jobs (and no-uses-file waits on all imports). NARROW.**
  The direct-provider wait is the owner's decision (02 §8) — keep it; the no-uses-file fallback is the direct set by
  another route — keep it. Drop only "and theirs in turn": the notice mechanism already carries transitive ripples
  post-merge with no test failure, so the transitive wait is catch-in-advance that scales with dependency depth.
  **Requirement flag (02 §8).**

## Group 4 — catch-in-advance vs let-fail-and-diagnose

- **Replacement session "first works out why the corrections were made, so as to foresee the others." REMOVE.** Speculative
  and not even operationalised (not in the job's starting text; design narrative only). The failure count already catches a
  persistent wall. **Requirement flag (design 04 §10 text).**
- **Replace the session on a failure count. NARROW.** Keep the count and the escalation to ARCH as a design question; drop
  the intermediate "replace the session and try twice more," which assumes the session, not the code, is at fault, with no
  measured basis. Measured session-faults (compaction, death) are handled elsewhere (refresh-at-fill, ROOT's wake) and stay
  untouched. **Requirement flag (04 §10, command 15, ARCH rule 2).**
- **Account-switch one-for-one verification sweep. NARROW to a trial-only confirmation.** The restart ("the one way back")
  already reads the shared state to rebuild (ARCH starts a session per open PR from the round record) — that is the
  one-for-one use of the state; the switch provably cannot alter GitHub state. Make the sweep a trial stage-7 confirmation
  (self-ending, like during-trial stop reporting), not a standing per-switch gate. Build-text only (06 is "Decided here").
- **The manual re-walk of "what no step covers," and redeploy-fresh every round. KEEP.** The walk *is* the acceptance test
  — the place misses are meant to surface, already partial/scoped — and a fresh, seeded deployment is what makes the
  external walk a *valid* test (environment hygiene, fixed names, no per-round resource growth). Neither is caution.
- **The internal walk as a second layer over job tests. YOUR CALL.** The trade: it catches screen-vs-Screens mismatches off
  the journeys' critical paths that the external walk would not; if you accept those surfacing later, it is the reducible
  one. **The external walk must not be removed** — it is the less-reducible acceptance test with nothing behind it.

## Group 5 — coding-standard bans

The dividing test: because the notice *selects which tests run*, lifting a ban that makes a cross-module dependency
unreadable is NOT caught "at its use/test" (the test is never selected until a walk or the user's next unrelated job). So a
ban is load-bearing only where lifting it would leave a real cross-module dependency unrecorded.

- **Safe to lift now (do not blind the notice):** **R19** (narrowing — intra-module; a violation is already a listed place;
  risk surfaces at the module's own tests) — remove/demote to guidance. **R13** ("could confuse" — not mechanically
  checkable as written; job discipline; the change-of-meaning channel backstops) — narrow to where requirements distinguish
  the quantities or two same-base values coexist at an interface; note it trades a compile-time catch for the declaration
  channel. **R21** — allow a purely intra-module top-level timer (the statelessness test classifies it correctly); keep the
  server/listener/worker/reach-out-at-import portion (ambient cross-module channel + import-time test coupling) or fold it
  into R14.
- **Lift only after the tool learns to read the construct (tool-reader work, NOT the admin tool):** **R20** conditional /
  `infer` / indexed-access-with-literal-key and the generic restrictions — liftable once the tool records the use through
  the operator and models member-level "reaches." **R10 `@overload`** — liftable once the means/listing model represents
  and compares every signature (cannot tell from the design whether it already does).
- **Keep — load-bearing or a stated requirement:** **R20 template-literal and mapped-over-`keyof`** (synthesize names the
  uses file cannot enumerate; the S7 family — a dropped pattern target would go unrecorded). **R10 product `.d.ts`** (global
  augmentation / declaration merging is invisible cross-module coupling; the closure is "worked out from its code," which a
  code-less `.d.ts` defeats). **R16 narrowing cast on another module's value + S4 no-relabel + S4 caught-error guard** (the
  visibility mechanisms that turn otherwise-untold dependencies — on an unstated bound, on an error shape in a channel that
  "tells no one" — into recorded uses; R16 is already a *place*, listed and told, not a refusal). **R22 real-time
  assertions** — not an "analyzer can't read it" ban at all but a **determinism** rule implementing 02 §6 ("a test does not
  fail because it got a different but still valid response"); lifting it manufactures a flaky-failure class and would need
  that requirement changed. Keep firmly.

## Group 6 — process-internal gates

Mostly low, one-time, non-scaling, and sitting on measured invariants or on decision/design quality the owner's trade does
not accept letting fail. **Keep:** lane/PROCESS research-grounding (6a/6b — one-time, and a bad design decision ripples and
surfaces late); the trial-only "every unexplained stop reported" (self-ending — it is the trial's own diagnostic channel);
"settle the design before building" (= the owner's own "stabilize foundational interfaces," which is what makes let-fail
cheap); and the 6f set (the lane double-live refusal = the measured lost-write invariant; wake-cleanup-on-archive; ROOT
fetch-or-stop = fail-stop on an actual failure; the locked state issue = cost-free, its open question is a trial item).
**Narrow:** **"three refusals in a row stop a session, which is replaced"** — fold into the existing clean-re-attempt-and-
escalate-to-owner path (06 §4); it is redundant with that path and shares Group-4's session-is-at-fault assumption, and the
design itself (06e §8) marks the permission-checker working rules as first to re-examine as models improve. **Requirement
flag (06 §4 and its echo in every starting text).**

## His-call items (not clearly conservatism)

- **Install and update confirmed before a public release** (03 §6 / 01 §2): a release cannot be let-fail in front of users;
  his domain, not a caution to cut.
- **External-walker count starts at one** (03b §5): cites his own Cloudflare-limits caution; a velocity cap he may raise
  once the account's capacity is known.

## Interaction with the upcoming tool capabilities (considered as a group, rule 1)

No recommendation conflicts with the capabilities being considered (the administrator tool T1/T2, the build-plan of
purposes, single-home/folding, a Cloudflare store). Most are complementary. Conditional on adopting each:

- **The Group-5 keeps protect the capabilities' accuracy.** The build-plan's per-module "changed-provider" property and the
  admin tool's "owed notices" are computed from the notice machinery, whose completeness the Group-5 keeps (R16/S4,
  `.d.ts`, template/mapped) preserve. Lifting them would quietly undermine the tool's own bookkeeping.
- **The Group-1/2 narrows refine the tool's inputs** (fewer false "changed providers," fewer spurious told-jobs on the
  dashboard). Complementary.
- **A Cloudflare store relieves Group 3** (fewer GitHub writes → headroom to raise the 95% shares) and **moots Rule 4** (if
  the job block moves off 65,536-char comments, the size limit that forces the collapse disappears — so Rule 4 is interim
  or skipped if the store is coming).
- **Rule 5 lives in the text the build-plan rewrites** (build 5 §2 scope); its default meaning agrees with the build-plan's
  default purpose (= all work) — fold them together.
- **3e must match the tool's merge-queue (B5) and Y** — all reduce merge waits; co-design so the merge-queue implements the
  narrowed direct-provider wait.
- **4e synergises with the tool's "moves/switches" (F6) and "statuses from the tool" (C4)** — the tool can do the
  reconciliation as a report, subsuming the manual sweep.
- **The Group-5 "tool-work" items are language-reader enhancements, a different track from the admin tool** (bookkeeping,
  not the reader) — do not conflate; "the tool is getting more capable" does not auto-unlock R20/`@overload`.

## Functional-requirement changes needing the owner's explicit (marked) approval

Per CLAUDE.md every design/ and build/ change needs his marked decision; the finer flag is for changes touching a
functional guarantee:

1. **Rule 1** — design 02 §7 rule 2 text; the guarantee is unchanged (re-scoped), but the language premise behind it should
   be blessed.
2. **3e** — drop "and theirs in turn" from design 02 §8; keep the direct-provider wait and the no-uses-file direct-import
   fallback.
3. **4a** — remove the "foresee the others" sentence from design 04 §10.
4. **4b** — narrow the failure-count handling (04 §10, command 15, ARCH rule 2) to escalate to ARCH rather than replace the
   session; keep refresh-at-fill and death-replacement.
5. **4d** — the internal walk as a second layer (design 03 §2, a named test in 02 §6): his call; the external walk stays.
6. **6d** — narrow "three refusals → replace the session" (06 §4 and its starting-text echoes) into the clean-re-attempt
   path.
7. **G2 package/host retest** (design 02 §7 point 4) — his trade (widened in-tranche window).
8. **R22** cannot be lifted without changing 02 §6 — recommend against; flagged only because the audit listed it.
9. Narrowing **Rule 6** or **Rule 7** would require weakening 02 §7 (the completeness floor) or 03 §3 (the walk backstop) —
   recommend against; flagged so any future attempt is known to need his approval.

Within PROCESS's reach without a design-requirement change (all "Decided here"): Rules 2 and 4 (build/tool text, toward 02
§7 "runs only the tests that relate"); the Group-2 equivalent-rewrite and mock narrows (tool); tuning 3b's shares to a
per-product config value and toward 100%; the 30-minute cap figure; narrowing 4e to trial-only; R19/R13/R21 (02c);
R20/`@overload` as reader work when undertaken.

## Open implementation checks (cannot tell from the design; confirm in the tool when building, not blockers to the direction)

- Rule 1: the exact set of outside-place kinds for which the tool emits `mayRefer: '*'` vs a named set.
- Rule 2: any path by which a told job reaches a block with no uses file (appears unreachable).
- R10 `@overload` / R20: whether the means/listing model already represents and compares multiple signatures and models
  member-level "reaches" through type-level operators.
