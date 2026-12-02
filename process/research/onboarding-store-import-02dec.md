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

## Grounds
trial-launch-01dec.md (deploy facts, the three keys, the proxy credential), import-scale-02dec.md (scale + the 403
fallback), design part 6 §8, part 9 (Cloudflare terms), the state-service decision (design-decisions-3). Non-blocking on
the civicsmith cut-over (which proceeds in parallel).
