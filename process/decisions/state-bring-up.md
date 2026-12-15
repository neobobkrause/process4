### Subject: The state service is a named bring-up step, assigned to ROOT

**The rule as it now stands.** Setting up a product's state service — the operational store (part 6 §5) the development
dashboard reads — is a named step of bringing a product up, not an afterthought left to be remembered, and it is ROOT's
(his decision of 2 December, below). Its process config names the service (`state`, build text 2d §7), and the store is
filled **before any role reads it, so no session reads an empty one** (design part 6 §8). The store is filled by `fill`,
once: from the code at the tip, the module list and the requirements files, and for a product that ran on an older store
also from that store's export. The design has ARCH run civicsmith's fill, with the stop standing and no session of
civicsmith working, the old store then deleted whole (the design of 14 December, section 6; `store-notice-design.md`).
Who runs the fill for a new product, given this decision and the design, PROCESS has put to the owner; it is not answered.
The import from GitHub, its key and its past times, and `reconcile`, went with the log. A product is brought up without the
store only where the owner explicitly chooses to skip it, recorded in his decisions, never by silent omission; without it
there is no development dashboard.

**Why.** civicsmith reached its development stop with no dashboard: the store had been skipped at its restart (the owner's
"skip the store import", relayed 00:29Z 2 Dec), and nothing in the design or any role's starting text made store setup a
named, assigned step, so the omission was silent and `p4 state import` — named in the tool as ROOT's act — sat in no role's
charter (ARCH #38 and ROOT #16/#17 met this as a process fault, 2 Dec). This closes the assignment/ordering gap behind it; it
adds no test, gate, review or stop — it names and assigns an act that already existed in the tool. The owner then asked (2 Dec)
whether a clean import should be a standard part of onboarding by design rather than fixed reactively: the import step was
already named, but the **import-key choice** (exact vs. approximate historical times, and whether the importing session holds
the privileged key) and the **fresh-store-vs-retrofit** distinction lived only in research — the retrofit case (civicsmith) is
where scale and historical-time accuracy bite. Folding the decision-relevant parts into part 6 §8 makes the next retrofit clean
by the design, not by rediscovery; it still adds no gate.

**The owner's words.** 2 December 2026, on his standing page, on the option "Named & assigned step (recommended)" put to him
(the choices: no change / named-&-assigned step / always required): "Decision: as recommended". Built as pull request 557; a
correctness follow-up moved the import before ROOT's shared-state read (so no role reads an empty store) after ROOT #17 and
ARCH #38 caught that pull request 557 ran it too late — merged under this same decision, as it completes the approved step
rather than changing it. On folding the import-key choice and the fresh-vs-retrofit distinction into part 6 §8 (the choices put
to him: A no change / B the fuller fold incl. the per-product deploy step, after the trial / C the decision-relevant parts now),
3 December 2026, on his standing page: "Decision: C".
