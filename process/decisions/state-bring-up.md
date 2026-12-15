### Subject: The store is a named bring-up step: ARCH fills it first, ROOT sees it was done

**The rule as it now stands.** Setting up a product's store — the operational store (part 6 §5) the development dashboard
reads — is a named step of bringing a product up, not an afterthought left to be remembered. Its process config names the
service (`state`, build text 2d §7), and the store is filled **before any role reads the build's state from it** (design
part 6 §8): the `brief` and the plan. Before the fill a read answers empty, and the records, the stop, the slots and the
sessions can be read and written, so ROOT's and ARCH's start reads may read their records; a record the fill then carries
replaces the one of its key, one it does not carry stays, and so does every session, which the fill does not carry
(PROCESS's ruling after audit round 5), and a stop, a scheduled stop or a slot number held before it (after audit round 6). That these are read and written before the fill was put to him on his page's list of
stated departures, which he accepted on 15 December (below). At a new product's bring-up ROOT
starts ARCH, whose first act, before it reads the `brief`, is `fill` (build text 5 §12): from the code at the tip, the module
list and the requirements files; ROOT's bring-up still names the step, and ROOT starts the watcher and the coordinator, and
reads the `brief` itself, only once ARCH tells it the fill is done (his answer of 15 December, below, to the question his decision of 2
December left open once the fill was ARCH's; the order within it, ARCH started before the coordinator and the `brief` read
after the fill, is PROCESS's ruling after audit round 4, carrying out the correctness follow-up of 2 December below). A product that ran on an older store is moved by ARCH's fill too, with the stop
standing and no session of it working, also from that store's export; the old store's data is dropped later by PROCESS's
deploy, on his instruction (the design of 14 December, section 6; `store-notice-design.md`). The commands that run the
build refuse until the fill has set the commit the store's rows describe (`build-plan-redesign.md`, point 7). The import from
GitHub, its key and its past times, and `reconcile`, went with the log. Every product has a store: the code for a product
without one is removed (the design of 14 December, section 7).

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

15 December 2026, typed in PROCESS #95's session, unmarked, on point 6 of the nine on building the design of 14 December, who
fills a new product's store (recommended: ARCH, as its first act; ROOT sees it was done; his whole message in
`process/research/store-build-15dec.md`): "6. as recommended".

15 December 2026, typed in PROCESS #95's session, on the list of stated departures put to him on his standing page, among
them item 26, the store's shared records read and written before the fill (his whole messages in
`process/research/store-build-15dec.md`): "build 1, 10, 17 and 25 as described, and I accept the remaining items on the
list".
