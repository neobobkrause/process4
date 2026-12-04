# Coordinator's two possible process flaws — investigated 4 Dec 2026 (PROCESS #62)

The coordinator raised two things on civicsmith's dashboard that "could be flaws in the process."
The owner relayed them (neither blocks a restart) and asked PROCESS to find the conditions,
the cause, and whether a process flaw caused them. **Finding: neither is a process flaw.** The
tool's views reported both correctly; both are civicsmith's abnormal stopped-cohort state, not a
fault in Process4. No change proposed (design rule 2; rule 6).

Evidence read live from civicsmith's state service (`p/civicsmith/merge-queue`, `/anomalies`,
`/state`, `/owed`) on 4 Dec ~21:15Z, read-only.

## 1. capture "blocked by acquisition" while acquisition is merged — NOT a stale block

- merge-queue `not_ready`: `{pr:1964, module:capture, why:"blocked by acquisition"}`.
- acquisition's conversion PR 1915 **merged** 2026-12-03T22:02Z (`converted:true`).
- capture PR 1964 (conversion) **opened** 2026-12-04T09:44Z — ~11 h *after* acquisition merged —
  and was **blocked at 10:28Z**, later still. So the block was recorded against an
  already-merged provider; it is not a leftover timing wait.
- The block `why` (job 1964's record) is **substantive**: "acquisition's CaptureStore and its
  UnpackStore/KeyedStore/RangeStore/IndexStore constituents, and RowExtra/PlainRefusal/entries/
  UnpackTask/ArchiveList*/Unpack*, are not in acquisition's interface files; capture's store can't
  reference them under S5 (part 2 §8)." i.e. acquisition merged **without exposing** the interface
  symbols capture's conversion needs.

**Mechanism.** `j.blocked` is a *recorded* field (views.mjs:43 prints `blocked by <by>`), set by
`push --blocked` at ARCH's direction and cleared only by ARCH's `push --unblocked` ("where ARCH
ended the block by its own decision"). A provider merging does **not** clear it; nothing in `owed`
or `anomalies` auto-clears or re-surfaces it. On the service backend a blocked job sits in
`not_ready`, so `merge` refuses it (commands.mjs:661-666) — the block really holds the merge, it is
not cosmetic.

**Why this is correct, not a flaw.** The merge gate already auto-holds a job while a direct
provider has an *open* job (jobWaits / holders) and releases on merge — so ARCH never needs a
recorded block for pure timing. ARCH records a block for a *substantive* reason, as here (an
interface-completeness / design question — the commands.mjs:988 "take it as a design question"
path). Such a block **should** persist after the provider merges until ARCH resolves the design
issue. The owner's/coordinator's "stale block that clears once capture resumes" reading is
mistaken: this will **not** auto-clear; civicsmith's ARCH must resolve the acquisition⇄capture
interface (a product decision, not PROCESS's). Aligns with the owner double-checking with ARCH.

**Only soft observation:** the merge-queue `not_ready` line is terse (`blocked by acquisition`) and
does not carry the `why`, so a substantive interface block reads like a timing dependency — which is
what prompted the false alarm. The `why` is recorded and readable on the job. Surfacing it in the
view would be an enhancement, not a correction of something broken (nothing is broken); default
"no change" unless the owner wants it.

## 2. 17 ended-job sessions not archived — expected housekeeping, surfaced correctly

- `anomalies.merged_not_archived` = 17 (PRs 1870,1872,1873,1874,1875,1876,1887,1889,1915,1917,1918,
  1919,1920,1924,1925,1926,1929), all with session ids the store knows. The view covers any **ended**
  job (`merged_at || closed_at`); PR 1917 (capture) is actually *closed*, not merged — the name
  "merged_not_archived" is slightly broad but intentional (any ended job's session should be archived).
- Archiving is an **owed** act (views.mjs:152), **not** stop-gated (stopGate guards only
  next-job/open/merge/walk). So the halt does not forbid archiving; the roles simply are not running
  the sweep while halted. The 17 are fully visible in the anomaly tile/list and clearable on resume.
- No correctness/slot/restart impact: merged/closed jobs hold no slot; unarchived harness sessions
  only linger in the session list. Matches the owner's read exactly.
- Owed-routing note (observation, no measured harm): archive is owed by the job's `started_by`
  session, or by ARCH when `started_by` is null. In this cohort 6 have null starter (→ ARCH) and 11
  have a `cse_…` starter; ARCH's `/owed` returned empty here because the store did not resolve the
  queried ARCH session's role (role:null — session facts/roles not imported for this cohort). Either
  way the anomaly view surfaces all 17, so a role/human clears them from that list on resume; the
  owed routing is a convenience, not the only path. No change (rule 6: no measured harm).

## Disposition
No process change for either item. Reported to the owner 4 Dec (clarity discipline): item 1 is a
real interface block for civicsmith ARCH, not stale; item 2 is paused housekeeping the view already
surfaces. The one open choice offered to him: whether to carry the block `why` into the merge-queue
view (default no change).
