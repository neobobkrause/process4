# `uses verify` stopped by the whole-set read's timeout (9 Dec 2026)

**Reported** by civicsmith ARCH #71 through coordinator #47 (9 Dec ~16:34Z), migration at Process4 68ddcc6: `p4 uses verify`
failed twice, each time "the store's uses could not be read for ... (the state service did not answer: ... TimeoutError)",
at different modules (run 1 case-document, case-grammar, case-import...; run 2 strength, subresources, test-support...).
`uses migrate` had finished (tip 5cc89e9c6d: 2 sent, 136 duplicate; main b356b42b2e: 138 none); nothing deleted, `--mark`
not run.

**Measured** by PROCESS #80, read-only, from a session through the proxy, against civicsmith's store:
- `storeUses` (tool/lib/usesread.mjs) asks GET /uses/module `whole=on` through `serviceView`, which gives every read
  `syncCall`'s default 3,000 ms. The store answers a whole question with one set and defers the rest, so each set is one read.
- Each of the 138 sets read alone: 786 MB in all, 78.9 s. Slowest: ratification 3.68 s (40.6 MB), case-disclosures 3.25 s
  (45.3 MB), publication 2.81 s (32.2 MB); twelve sets over 1.4 s. Through the tool with 3,000 ms: ratification failed
  "did not answer" at 3.1 s (reproduced).
- Separately, 2 of about 40 reads of ratification came back as a server error (one 500 with a 17-byte body; one HTML
  page); the next read of the same set answered whole. Transient; cause not traced.

**Fix** (PROCESS's authority: corrects what is broken; adds no test, gate or stop): the whole-set read alone gets 60 s
(`WHOLE_TIMEOUT`, about 16 times the slowest), and is asked once more where the store did not answer (a read; nothing
written). Every other read keeps its timeout. With it, all 138 current sets read from the real store: 785 MB, 98 s; main:
138 with none, as ARCH reported.

**Reach:** every reader in store mode goes through `storeUses`, so without the fix any command touching one of the largest
modules would stop after `--mark` too, not only the check. civicsmith runs it only once moved to the version that carries
it: the owner named 68ddcc6, so the move to the fixed version is his to approve (PROCESS rule 5).

**Also reported (fault 1, does not stop work):** arch.md names `uses` among ARCH's acts but not `uses migrate`,
`uses verify`, `reconcile` or `state export --uses`, which the tool's usage gives to "ROOT or ARCH". ARCH #71 carries on
under the owner's marked instruction. A starting-text change needs his word; put to him on his page.
