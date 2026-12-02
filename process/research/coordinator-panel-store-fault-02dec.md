# Process fault: the coordinator's control-panel act requires a state service a product may not have (2 Dec 2026, PROCESS #42)

## The fault (civicsmith coordinator #17, met and written once)
The coordinator's starting text (`starting_texts/coordinator.md`, the act added by PR 528) says to keep the development
control panel by rendering `p4 dashboard --html` and republishing it. In civicsmith that command fails: "no state service is
configured: name state.url and state.product in process.json, or set P4_STATE_URL and P4_PRODUCT" (exit 1), because
civicsmith's `process.json` names no state service (the owner did not adopt the store at the restart). So that act cannot be
kept for a product not on the store. The coordinator keeps the owner's standing page by hand meanwhile; nothing else waits.

## Diagnosis
`p4 dashboard` reads the state service (store) views; with no `state` in `process.json` it exits 1 (correct — it has no
data to render). The coordinator act was written unconditionally, but the store is optional per product (a product runs on
the GitHub fallback until it adopts the store). So the act is over-broad: it assumes every product is on the store.

## The fix (starting-text correctness; narrows an over-broad act; adds no gate — rule 2)
Make the act conditional: keep the control panel **where the product's state service is configured** (its `process.json`
names `state`); **where none is, keep the owner's standing page by hand (rule 5), with no panel** — the pre-dashboard
behaviour, which rule 5 already requires and coordinator #17 is already doing. One bullet edited in `coordinator.md`;
line count unchanged; within the 8,192-byte / 10-rule limits (sizes --strict green). No design change: the panel is
store-backed by design (part 6 §5 / 06c); this only stops the coordinator attempting it without a store.

## Gate
`starting_texts/` change → needs the owner's marked word before merge (CLAUDE.md approvals). Built and opened; held for his
word. Alternative he may prefer instead: adopt the store for civicsmith (then the panel works) — a product action, but the
process must handle "no store" gracefully regardless, so this fix stands either way.

## Relation to the owner's halt question (2 Dec)
Same session raised: did moving civicsmith to the latest version release the halt? No — the `stop` record is per-product
(`PRODUCT_RECORDS`), and nothing in the move/drop/version path clears it; `stopGate` declines work while it stands. The
resume came from the restart instruction's "resume" clause (which lifts the stop), not the version move. The owner's
principle (running/halted is a product property) is already satisfied. No fix needed; verify-on-request.
