# Bulk maintenance reads yield points headroom to a role's writes (2 Dec 2026)

**Status: built by PROCESS #45 on the owner's request ("make maintenance/bulk operations yield to a role's essential
writes"), test:fast green, on branch work/pacer-write-yield. Corrects broken behaviour (a bulk reader starved a role's own
writes); adds no gate. PROCESS authority (tool).**

## The measured problem
During civicsmith's dashboard cut-over, `p4 state import` (ROOT's one-time store bootstrap) did hundreds of serial GitHub
reads. Reads and writes draw from the same per-minute REST-points budget (ROOT's share is 22/min, `pace.mjs` SHARES). The
import filled ROOT's points window, so ROOT's own critical WRITES waited behind it — ROOT #18's `handover-root` write sat
~6 min. This is NOT a GitHub-limit problem: the account token's 5,000/hour primary limit was idle throughout (`primaryUntil=0`,
`notBefore=0`); it is pure in-role contention between a bulk reader and the role's writes.

## The fix (owner's choice: bulk ops yield to essential writes)
`pace.mjs`: a module-level `bulk` flag with `setBulk(on)` / `isBulk()`. While set, a READ's effective per-minute points share
is `sh.points - POINTS_WRITE_RESERVE` (reserve = 5, one write's cost), so a write (5 points) always has room; a write, or an
ordinary (non-bulk) read, keeps the role's full share. Only bulk ops back off — ordinary traffic is unchanged (the existing
watcher REST-points test stays green). `migrate.mjs`: `importState` and `reconcileState` wrap their bodies in
`setBulk(true); try { … } finally { setBulk(false); }`, so every GitHub read they make (readView, jobFactEvents, moduleList)
yields, and the flag never leaks. Test added in `pace.test.mjs`: with bulk on, 17 reads fit and an 18th waits, but a write is
immediate (17+5=22); with bulk off, the full 22-share is restored.

## What this is NOT, and what remains
- Trade-off: a bulk op's reads run with slightly less headroom (ROOT 22→17/min), so bulk ops are marginally slower — the
  point is they no longer starve the role's writes. Acceptable and owner-approved.
- Distinct from the import read-reduction (`import-scale-02dec.md` / PR 566): that cut the number of reads; this stops a bulk
  read burst starving writes. They compose.
- NOT done (deliberately): the separate "let the one-time bootstrap use MORE of the idle budget while stopped" lever (would
  speed a cold bulk import). The warm-cache re-run handled the one-time import's speed for civicsmith, so this lever was not
  needed; it stays a possible future improvement, not built.
- The pacer still meters points per-minute only, not the 5,000/hour primary (reactive via `primaryUntil`); that was never the
  cause here (primary idle) and is left unchanged.

## Deployment
Tool change, merges to main when the Actions backlog clears (not on the dashboard's critical path). civicsmith picks it up on
a later version move; it does not affect the in-flight import (which runs from branch commit d5348c0 and civicsmith's pin a54a19e).
