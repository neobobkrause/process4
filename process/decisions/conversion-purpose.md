### Subject: A conversion purpose hands out a provider correction a blocked conversion waits on, and lets a conversion correct its own module's failing test

**The rule as it now stands.** A purpose that hands out only conversions (the `conversions-only` charter, and a `first-n`
charter) normally defers every non-conversion flaw to a later purpose. The one exception: it also hands out a provider's
**correction** that an open, in-scope **conversion** job has recorded itself **blocked on** (`push --blocked <provider>`). So
when a conversion cannot finish because a provider it uses must have its converted interface corrected — a stated type widened
to match the code, or two providers' stated types reconciled — that correction is dispatched within the same purpose, and the
conversion unblocks and completes. It is implemented in the records-reading selector both backends share: `next-job` computes
the providers named in the held blocks of open, in-scope conversion jobs (`providersBlockingConversion`, `tool/lib/round.mjs`)
and `charterAllows` lets a provider in that set be worked whatever the kind of its work. It **widens only** what may be handed
out — it adds no test, gate, review or stop (rule 2) — and is **auto-closing**: a provider leaves the set the moment no blocked
conversion names it (its block ends when the correction merges, or the conversion's job closes). ARCH still decides the
interface and places the correction as the provider's work; the charter no longer refuses to dispatch it. The round record and
`roundDone` are unchanged (a blocked job already carries into the next round only where no open job of this round can clear it).
The second exception, of 4 December 2026: a conversion that cannot pass because a test of its **own** module already fails on
the tranche branch (so the conversion did not cause it) corrects that failure itself, where ARCH names the correction in the
conversion's job block, and so merges and completes. It holds only where the correction changes no item's meaning (a conversion's
merge tells no one); one that would waits for the purpose that takes flaws. No tool change: the job is still a conversion, which
the charter hands out. It widens only what a conversion may change; adds no test, gate, review or stop (rule 2).
Folded: design part 2 §3; `starting_texts/job.md` rule 2; `starting_texts/arch.md` rule 3. Grounds:
`process/research/charter-provider-work-03dec.md`, `process/research/conversion-own-flaw-04dec.md`.

**Why.** On 3 December 2026 four civicsmith conversions were blocked on providers (legistar-reader and roster-reader on
docprofile; provenance and provenance-routes on membership) whose converted interfaces each needed a correction — a stated type
narrower than the code, or two providers disagreeing on a shared type. Under the conversions-only purpose "convert every module"
the tool handed out only conversions, so those corrections were never dispatched and the purpose could not complete (ARCH could
not `plan advance`, its condition unmet). PROCESS #55 put the choice to the owner (rule 1): **A** loosen the charter to dispatch
a provider correction a blocked in-scope conversion waits on (fix now, ARCH-gated, narrow, auto-closing); **Defer** add a later
provider-fix purpose and let the conversion purpose complete with those modules carried over (keeps the round pure, needs a
"complete-with-deferrals" rule); **no change**. He weighed the downsides of fixing now (it presupposes the fix belongs in the
provider, and mixes interface corrections and their notices into a conversions-only round — both bounded by the narrow scope and
ARCH's interface judgment) and chose A.

On 4 December 2026 civicsmith's reading-pipeline conversion (PR 1924) failed a memory test of its own module (about 67.6 MB
against a 64 MB bound) that failed on the tranche too; the purpose took no flaws, so the conversion could not merge and "convert
every module" could not complete (ARCH #53, via coordinator #30). PROCESS #58 put the options (rule 1): **A** allow the
correction within the purpose, as for provider corrections; **B** defer the module with a record and let the purpose complete
without it (a design change and tool work); **C** no change. He chose A.

**The owner's words.** 3 December 2026, in PROCESS #55's session: "Decision: A". On a conversion's own module's failing test,
4 December 2026, in PROCESS #58's session: "Decision: A, allow the fix now".
