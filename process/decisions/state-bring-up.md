### Subject: The state service is a named bring-up step, assigned to ROOT

**The rule as it now stands.** Setting up a product's state service — the operational store (part 6 §5) the development
dashboard reads — is a named step of bringing a product up, not an afterthought left to be remembered. Its process config
names the service (`state`, build text 2d §7), and ROOT populates it from the current GitHub state with `p4 state import`
**before any role reads the store, so no session reads an empty one** (re-runnable). Every other step that changes the
store's data is ARCH's, which owns the store (14 December 2026, `store-use.md`); `reconcile` goes with the store's log. Because a running role is not refreshed for a version move, the fresh ROOT the owner starts on the new version is
the one that populates the store, as its first act before it reads the shared state. A product is brought up without the store
only where the owner explicitly chooses to skip it, recorded in his decisions, never by silent omission; without it there is
no development dashboard. Design part 6 §8 states it; ROOT's starting text names the act (rule 1, before the shared-state read).
**How much the import carries, and its times, now stand in the design too:** a product set up with its store from the start
fills it through the ordinary writing of state as work happens (its import finds little to carry); a product that ran without a
store and gains one later carries its whole past across in one import, the heavier case the import is built to stay practical
at. (The import's times, kept for its events by a privileged or an ordinary key, are no longer in the design: the store keeps
no log of events, 14 December 2026.) (The per-product store-deploy mechanics stay in research/the build text until the records-store trial proves
them end to end — option B, after the trial; rule 6.)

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
