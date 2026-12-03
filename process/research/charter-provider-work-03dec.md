# The conversions-only charter vs. provider work a conversion waits on (3 Dec 2026)

Surfaced by civicsmith coordinator #23, from ARCH #43 (3 Dec), verbatim: "ARCH rule 3 says to place the provider's work a
conversion waits on, but under the conversions-only charter the tool hands out only conversion work (tool/lib/round.mjs
charterAllows), so provider work placed for a conversion (here docprofile, for legistar-reader) is never handed out while the
conversion purpose is current. A conversion that needs a provider's correction therefore cannot finish within the purpose whose
completion requires it. It does not stop other work."

## The mechanism (read, not guessed)

`charterAllows(charter, view, module, w)` — tool/lib/round.mjs:282:
```
if (!charter || charter.kind === 'ordinary') return true;
const kindOk = w.kind === 'conversion' || (w.kind === 'told' && charter.notices === 'work');
if (charter.kind === 'conversions-only') return kindOk;
```
Under a conversions-only charter the gate passes ONLY conversion-kind work (and told/notice work where `notices==='work'`). A
provider correction for an already-converted provider (docprofile) is kind `ordinary`/`flaw`/`meaning` (workOf, round.mjs ~129–143),
so `kindOk` is false and `next-job` never hands it out. The charter is the orthogonal kind-filter the build plan sets (design
part 2 §3; R10.1/R10.2) — this restriction is INTENTIONAL, not a tool bug in isolation.

## Why it is a deadlock for that chain

- The conversions-only purpose's completion condition requires its modules converted, including legistar-reader.
- legistar-reader's conversion is blocked on a docprofile correction (a non-conversion kind).
- `scope widen` does NOT help: it changes the round-record scope (scopeOf), not the charter's kind-filter.
- ARCH cannot `plan advance`: the completion condition is not met (legistar-reader not converted) — precisely because of the block.
- So the chain cannot resolve inside the purpose. It does not stop other conversions.

## Preliminary option directions (NOT yet proposed — needs deeper research first)

1. **No change.** The purpose cannot resolve provider-correction-dependent conversions; the process absorbs it by ARCH
   deliberately advancing the purpose early (accepting legistar-reader unconverted for now) so ordinary work flows, then the
   conversion lands under a later purpose. Keeps the charter pure; costs a stall and a build-plan judgment.
2. **Narrow loosening of charterAllows** (candidate "correct what's broken", rule 2 — loosens a gate, adds none): under
   conversions-only, also allow a non-conversion provider job that an in-scope, currently-blocked conversion explicitly waits on.
   Needs the tool to read the "waits-on" dependency reliably (waiting-work / uses) and to bound it so it doesn't become a general
   escape hatch. Design-touching (part 2 §3), so the owner's word.
3. **Build-plan shape.** Treat a provider-fix phase as an explicit purpose the plan sequences before/around conversions, so
   corrections flow in their own purpose. A build-plan/design answer, owner's word.

## Owner input (3 Dec 2026, PROCESS #55 session)

The owner saw the four blocked jobs on the control panel and asked whether, since the providers they wait on would be fixed in
a later round, the blocked jobs should be deferred to that round and either (a) not counted against the slot limit or (b) have
their work saved and the jobs archived — his preference: "reducing the slots available and keeping the jobs — so that none of
the work they've done is lost." This is a defer strategy (research option 1 + option 3 blended), the alternative to fixing the
provider now (option 2 / charter option A).

**Verified facts that already answer his safety concern:**
- **Blocked jobs already do not hold slots.** `holdsSlot = (j) => j.state === 'open' && !j.blocked` (service/src/views.mjs:5);
  `statuses`/`next` count slots-in-use over non-blocked open jobs only. Live civicsmith: 8 slots, 6 in use, 4 blocked, 10 open →
  in_use 6 = the non-blocked open jobs. So the blocked jobs are not throttling throughput; 2 slots are free.
- **Their work is not lost.** A blocked job pushes its work to its PR branch, then records the block and stops (job.md rule 7),
  so the branch/PR holds it; the session ending loses nothing — contingent on the job having committed before pushing, which is
  exactly the job-commit gap (matter B, `job-commit-gap-03dec.md`). His instinct and that fix point the same way.
- **Side effect today:** the blocked PRs read as `open_no_session` anomalies (3 live) once their sessions end — they look stuck/
  neglected, not deliberately deferred.

**The real crux is purpose-completion semantics, not slots or work.** The build plan currently has one purpose, "convert every
module," and nothing after it, so the providers are not in fact "scheduled to be fixed later" yet — that phase would have to be
added. And that purpose cannot COMPLETE while the four modules are unconverted, so ARCH cannot `plan advance` to a later round
(the deadlock already recorded). To defer the blocked conversions cleanly the purpose must be allowed to complete with provider-
blocked conversions explicitly carried over to a later provider-fix purpose.

**So two coherent strategies, put to the owner (rule 1):**
- **A — fix now (option 2):** loosen charterAllows so the provider correction a blocked conversion waits on is dispatched this
  round; the four unblock and finish; "convert every module" completes cleanly. Smallest change; one purpose; build-ready.
- **Defer (his instinct; option 1+3):** add a later provider-fix purpose, let the conversion purpose complete with provider-
  blocked modules marked DEFERRED to it (keep their work — already safe; leave slots free — already free; mark them deferred so
  they stop reading as `open_no_session`). Needs two small pieces: a "complete-with-deferrals" completion rule for a conversion
  purpose, and the later purpose in the plan. Design-touching (part 2 §3; the completion condition), so the owner's word, and a
  short design write-up first.

Awaiting his marked direction: `Decision: build A`, `Decision: design the deferral approach`, or both (A now, deferral as the
general rule). Surfaced in chat 3 Dec.

## Status
RESOLVED — the owner's "Decision: A" (3 Dec 2026). BUILT (#55): `providersBlockingConversion` + a loosened `charterAllows`
(tool/lib/round.mjs) so `next-job` dispatches a provider correction an open, in-scope, blocked conversion waits on, under a
conversions-only or first-n charter; widens only, auto-closing (round.test.mjs: option-A unit tests). Folded: design part 2 §3;
decision record (dd4). Outcome in the decision record. civicsmith picks it up on its next version move (carries the new tip);
the deadlock then clears as ARCH places the docprofile/membership corrections and `next-job` hands them out. The defer
alternative was not taken (kept here for the record).
