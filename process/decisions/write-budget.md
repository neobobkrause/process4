### Subject: The GitHub write budget: one product-wide allowance

**The rule as it now stands.** GitHub's change-rate limits are the whole account's, and only one product is in
development at a time, so the account's budget is that product's. The tool divides it into per-role shares that sum to
about 95% of each limit (design part 6 §3; `pace.mjs` `SHARES`) — not because the product's budget is cut up per session,
but because each session runs on its own machine and no client can read, in real time, how near the account is to its
content-creation cap (GitHub does not expose it), so independent machines stay under the shared cap only by each keeping to
a pre-allocated share. The budget is therefore not divided per product (one product at a time), and the per-session shares
are a coordination mechanism, not a cut to the product's budget — the product already holds the whole account cap. Turning
the fixed shares into a single live pool across a product's sessions, so a busy session may draw an idle one's share, needs
a shared, fast store for the live count (the GitHub shared-state issue is too slow and would itself spend the write budget);
it is deferred to the records store being considered in the scale work. The earlier G3b proposal — per-product write-share
config — is dropped: with one product at a time there is nothing to split.

Why (30 November 2026): asked whether to build G3b (per-product write-share config, an item of the over-conservative-rules
fold), the owner corrected the model. Reading the mechanism showed the current per-role shares already give the one product
the whole account cap, and that a true single pool needs a shared store, so the item folds into the records-store work
rather than being built now.

**The owner's words.** 30 November 2026, PROCESS #26's session: "The github usage budget shouldn't be divided per session.
The usage spans across all sessions of a product, with the understanding that only one product will be under development at
a time." and, on the recommendation to keep the per-role shares as coordination now and build the live pool on the records
store: "Item 3: as recommended".
