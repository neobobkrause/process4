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

## Status
NON-BLOCKING (does not stop other work). Recorded 3 Dec; acknowledged to coordinator #23. Queued behind the live Auto-mode
classifier matter. Needs deeper research (how the tool would identify "waits-on" provider work for option 2; the design
implications for part 2 §3 / R10.1/R10.2) BEFORE options go to the owner. Do not propose until researched and recorded fully.
