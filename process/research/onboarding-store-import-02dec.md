# Standardising the store bring-up + clean import in onboarding (2 Dec 2026, PROCESS #46)

**Status: assessment done; options ready for the owner. Opened by the owner's question (2 Dec, PROCESS #46 session):
whether the civicsmith store creation + population is a standard part of onboarding, and whether onboarding must be
updated to include a CLEAN import for future products — the flaws are being fixed reactively, but the process itself
should carry a clean import by design. NOT a marked decision; a design question to assess and put options on (rule 1).**

## What is already standard (so this is a gap-closing, not a from-scratch, change)
- **The import step is already named.** Design part 6 §8 ("The state service"), added on the owner's "Decision: as
  recommended" (PR 557, and PR 560 "import before read"): store setup "is a named step of bringing a product up, not an
  afterthought"; **ROOT runs a clean `p4 state import` to populate the store from the current GitHub state BEFORE any role
  reads it** (import-before-read), re-runnable; a product is brought up without the store only on the owner's explicit,
  recorded choice.
- **Every reactive fix is a TOOL fix — shared and versioned, so future imports run the fixed code automatically.** Not
  civicsmith-only patches: read-reduction (PR 566, import-scale-02dec), the writer-key **403 fallback** (#46, this branch),
  drop-detection (552/555), merge-gate-uses-source (#37, merge-gate-uses-source-01dec), conversion-report fit (561),
  import-before-read (560). For the tool, "fix the flaw" and "make future imports clean" are the same act.

## The genuine gaps — the provisioning specifics, absent from the design/build texts
1. **The import key.** The store is deployed with **reader / writer / import** bearer keys (trial-launch-01dec §4,
   `wrangler secret put KEYS`). The import key EXISTS at the service. But the importing session gets the **writer** key
   (on civicsmith's `BIO` env the proxy injects the writer bearer for the store host; `P4_STATE_IMPORT_KEY` is unset), so
   the backfill cannot set historical times → the store's 403 "only an import key may give an event its time" → #46's
   graceful fallback → **approximate times in the `ledger` view only**. The words "import key"/`P4_STATE_IMPORT_KEY`
   appear NOWHERE in design/ or build/. Onboarding never says how (or whether) the import key reaches the import session.
2. **Per-product store deployment** (the Cloudflare Worker + its KEYS secret + wiring `process.json.state`) lives in
   research and is executed reactively (trial-launch-01dec; the operational-store deploy). It is not yet an onboarding
   build-text step.
3. **Fresh vs. retrofit — the design blurs them.** A product onboarded **fresh** (store configured from day one) fills the
   store via the LIVE write path as work happens, so the initial `state import` finds little/no history → inherently clean
   and fast, and historical-time accuracy is a non-issue. A **retrofit** (civicsmith: ran without a store, gets one later)
   backfills a large PR history → where scale (import-scale-02dec) and historical-time accuracy (the import key, above)
   actually bite. Every reactive fix came from the retrofit case. Naming it explicitly makes the next retrofit clean by
   the book, not by rediscovery.

## Options for the owner (a process change; his to choose — rule 1, "no change" included)
- **A — No change beyond the tool fixes already landing.** The step is named; the tool now handles the writer-key case
  gracefully; retrofits accept approximate `ledger` times. Least work; the lesson lives only in research, so the next
  retrofit may re-walk the operational specifics.
- **B (likely recommended) — Fold a clean store-bring-up-and-import step into onboarding.** Part 6 §8 + the onboarding /
  trial build text carry: the per-product deploy (keys incl. import), the **import-key choice** (exact vs approximate
  historical times and how the import session gets the key), the **fresh-vs-retrofit** distinction, and re-runnability.
  Future products get a clean import by documentation, not rediscovery. Adds no gate/test/stop (rule 2) — it documents
  standard steps.
- **C — In-between.** Document only the decision-relevant parts in part 6 §8 (the import-key choice + fresh-vs-retrofit),
  leave the deploy mechanics in the build text/research.

## Owner's direction (2 Dec, conversation — not a marked decision)
"Of course we want to keep the process up to date in light of conditions we're experiencing. But these updates aren't time
critical, so can be developed and staged during wait times, but held until the next merge." So: develop + stage during
waits; HOLD the merge until the next merge wave. A design/build change needs his MARKED decision to merge (standing
approvals), so the file edit itself waits on that; what is staged now is the proposed wording below, ready to apply on his
word. Recommended scope now: the design-level change (part 6 §8), which is proven by what we just lived; DEFER the
build-text deploy-step formalization until the records-store trial (process3-probes) proves the deploy mechanics end to end
(rule 6 — don't fold unmeasured mechanics). That maps to option C now, option B after the trial.

## Proposed wording (STAGED — pending the owner's marked decision; parts 1–6 stay harness-neutral, so no provider/key names)
Replace the `**The state service.**` bullet in design/06e §8 with (additions in the same terse design voice):

> - **The state service.** Setting up the product's state service — the operational store (section 5) the development
>   dashboard reads — is a named step of bringing a product up, not an afterthought. Its process config names the service
>   (`state`, build text 2d, section 7), and ROOT populates it from the current GitHub state with `p4 state import` before
>   any role reads it, so no session reads an empty store (re-runnable; it runs on the fresh ROOT's start where the store is
>   configured and empty, since a running role is not refreshed for a version move). **How much the import carries depends
>   on when the store is set up:** a product set up with its store from the start fills it through the ordinary writing of
>   state as work happens, so its import finds little to carry; a product that ran without a store and gains one later
>   carries its whole past state across in one import, the heavier case the import is built to stay practical at. **The
>   import's times:** the store lets only a privileged key set an event's own past time, not an ordinary writing key. Where
>   the importing session holds the privileged key the past is carried with its true times; where it holds only an ordinary
>   writing key the import lets the store time each event as it arrives — the events are still carried in their true order,
>   so everything folds correctly, and only the record of when each past thing happened becomes approximate, in the one view
>   that shows that history. Which key the importing session holds is settled when the store is set up. A product is brought
>   up without the store only where the owner explicitly chooses to skip it, recorded in his decisions, never by silent
>   omission; without it there is no development dashboard (the coordinator keeps his page by hand, part 4, section 1).

On applying (after his marked decision): run `doc update` → `doc check --strict` → `sizes --strict` (the length header in
00-index for 06e changes); add the decision-record entry with his exact dated words; record in `changes`. Merge held until
the next merge wave (with PR 566/567) per his direction.

## Grounds
trial-launch-01dec.md (deploy facts, the three keys, the proxy credential), import-scale-02dec.md (scale + the 403
fallback), design part 6 §8, part 9 (Cloudflare terms), the state-service decision (design-decisions-3). Non-blocking on
the civicsmith cut-over (which proceeds in parallel).
