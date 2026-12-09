# `uses verify` at civicsmith: the whole-set read's timeout, then five sets damaged in transit (9 Dec 2026)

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

## The check's second run: five sets damaged in transit (~17:05Z)

**Reported** by ARCH #71 through coordinator #48: `uses verify` at 8b61d63 (p4-tranche 92113fc10d) ran whole; 133 of 138
sets matched, 5 did not: basis-versions (from line 52), case-disclosures (425), case-inputs (321), ratification (68),
run-productions (539). Nothing deleted; `--mark` refused.

**Measured** by PROCESS #80 (read-only, civicsmith's store): each of the five, put together again, is not the blob the store
itself recorded for it (git's file at send), while case-document and case-grammar are. Each first differing line is exactly
the file's first line holding U+FFFD; every U+FFFD replaces a multi-byte character (an em dash as three marks, `§` as two)
in a test's name. Only those five hold any; civicsmith's records (328 KB) and folded state (748 KB) hold none.

**Cause:** `service/lib/sync-call.mjs`, the child every store call goes through, read its stdin as
`for await (const c of process.stdin) input += c`: each 64 KB chunk decoded alone, so a character split across a chunk
boundary became replacement marks. Any request over 64 KB with non-ASCII text was exposed; a uses slice is up to 96 KB.
Reproduced: a 390 KB request of em dashes to a local echo server came back with 2 marks through the old child, identical
through the fixed one. The store cannot tell: a whole set carries no rows' digest, and its slices' keys come from the true
rows, so the damaged set looked held and an ordinary re-send collapses as duplicates.

**Fix** (PROCESS's authority; no new step): the child joins the bytes and decodes once; `uses migrate` reads back each set
it would skip as held and compares it with git's file (the check's own comparison), and sends a damaged one again whole
under a new set id, which the store makes current (the latest set to complete). The migration's steps stay as instructed:
re-run `uses migrate`, then `uses verify`.

## The re-send at 19aabb3: a send-path timeout, worked round by re-running (~17:39Z)

**Reported** by ARCH #71 through coordinator #48. Run 1 (tip aca96cb68a): "held damaged, sent again whole: basis-versions,
case-disclosures, case-inputs, ratification, run-productions"; 1 sent (214 slices), 4 not sent: "the state service did not
answer ... TimeoutError". Run 2 (tip b4bf193f0d): 3 still damaged, 1 sent (62 slices), 2 not sent, the same timeout. The
owner's stop condition (anything but the five re-sent) was not met. Each run records at least one more set; ARCH re-runs
while each makes progress, then `uses verify` in full.

**Measured on the store's side** (Cloudflare analytics, read-only, 16:20–17:45Z): the Worker answered 2,932 requests, 20
"clientDisconnected" (the tool giving up at 3 s), no exceeded-memory or exceeded-resources status; its Durable Object
2,036 successes, 1 client disconnect. So not memory, as the owner asked (each tool call is a fresh child process): the store
takes longer than 3 s over these large sets.

**Fixed on the owner's ask** ("can't it be caught so that the tool can recover gracefully", and "can all operations from a
prior migration be confirmed as completed before the next migration begins?", 9 Dec, conversation): `uses migrate` gives
each send 60 s, and on a timeout waits and sends the same event again (5, 10, 20, 40 s; its natural key makes a part the
store took collapse as a duplicate) before calling the store unreachable; after a module's set is sent it reads the store's
index until that set is complete and current (up to about a minute) before the next module; one never confirmed is named
and the run fails, to be run again. A tool-correctness fix (PROCESS's authority).

**Carried to every uses send (PROCESS #80, 9 Dec, before civicsmith resumes jobs):** after the migration each push and
merge sends its module's uses set (`jobevents.mjs` sendSet) and a merge's `uses.merged` (sendUsesEvent) with the same 3 s
and no retry, so a whole set of a large module would fail a job's push or merge. The wait-and-send-again moved into
`stateservice.mjs` sendPatiently, used by `uses migrate` and both of those; its waits are the context's (`ctx.wait`).

**After jobs resumed (18:44Z): the store itself stalled.** ARCH: filings' push (PR 2134) failed three times (its uses send,
then twice reading the uses index); `p4 sessions --from` failed with a timeout and an HTML error page; small reads fine
before and after (0.2 s from PROCESS at 18:47). Cloudflare analytics: one Durable Object request ran 35.4 s and ended
"internalError" at 18:44, and 16 more ended "internalError" at 18:45 (the object reset); the Worker front shows 17
"scriptThrewException". The event log shows nothing written 18:44:06–18:44:42, then filings' set landing whole at 18:44:59.
Which request ran 35 s is **not known**: Workers Logs were off. Candidate (unmeasured): `GET /uses/rows` for a widely used
name, whose SQL (`DISTINCT` over the rows' data, then `ORDER BY`) is bounded in its answer but not in its work.
**Done:** a store read that does not answer is asked again after 2, 5, 10, 20 s (`syncCall`; writes keep their own
handling); Workers Logs turned on for `p4-state`, so the next slow request names itself. Then measure, then fix the request.
