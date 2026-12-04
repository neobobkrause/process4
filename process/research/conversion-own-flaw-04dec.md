# A conversion that cannot merge because of its own module's pre-existing failing test (4 Dec 2026)

Raised by civicsmith ARCH #53 via coordinator #30 (10:21Z), as a design question. reading-pipeline's conversion (PR 1924) changes
running code, so `p4 test` runs the module's tests, and a pre-existing test fails: memory.test R36 (BUDGET-2025-PER ~67.6 MB vs
its 64 MB bound). It fails on the tranche head too, so the conversion did not cause it. The purpose "convert every module" takes
no flaws, so the conversion cannot merge. Left open (not blocked), it held its users' merges (extraction waited); the tool cannot
record a job blocked on its own module (`push --blocked` names another module). ARCH closed PR 1924 (work kept on its branch) to
free its users, and will not restart it meanwhile.

**Read from the code.**
- A closed conversion without a nothing-to-change record leaves the module unfinished (`finished`, tool/lib/round.mjs:214), so
  it still "has work": `next-job` under the conversions-only charter can hand reading-pipeline out again; nothing records it
  deferred.
- The purpose's completion condition ("every module in process/modules/order.txt has had its conversion job merged, or closed
  with its record that nothing needed changing") cannot be met while reading-pipeline is unconverted. So, as with the provider
  corrections on 3 Dec (`charter-provider-work-03dec.md`), the purpose cannot complete and ARCH cannot `plan advance`.
- The same will recur for any module whose own tests already fail on the tranche.

**Options (to the owner; rule 1).**
- **A — fix it within the purpose** (the shape of his 3 Dec "Decision: A" for provider corrections): a conversion that cannot
  merge because of a pre-existing failing test in its own module may have that failure corrected within the conversion purpose:
  ARCH places the correction as the module's work, the charter lets it through, and the allowance ends once the conversion
  merges. Widens only; adds no gate. Cost: a behaviour fix (here, memory use or the bound) inside a conversions-only round.
  Recommended: keeps "convert every module" completable without a new deferral rule.
- **B — defer with a record**: ARCH records the module deferred to a later purpose (reason: its own pre-existing failure);
  next-job skips it, it holds no user, and the conversion purpose's condition counts it done-with-deferral; the deferred modules
  carry into the flaw-taking purpose. A design change (part 2 §3) and tool work.
- **C — no change**: reading-pipeline stays closed and unconverted; next-job may hand it out again, and the purpose cannot
  complete, so the plan cannot advance past it.
