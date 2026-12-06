# The uses data in the store: whole-file blobs vs. a targeted index (PROCESS #67, 6 Dec 2026)

**The owner's question (6 Dec, in PROCESS #67's session, conversation):** is the uses data moved into the store as a single
block per module, so that every read of a module's record reads the whole of it — and is there a speedier, more targeted
design?

## What is built (PR 9, PR 11) — measured on civicsmith, 6 Dec ~18:40Z

- **Yes: one whole block per module.** `uses.projected {module, commit, reader_version, blob, uses}` carries the module's
  whole uses file as one JSON value (`tool/lib/usesstore.mjs` `usesProjection`), kept in the event's body; the fold keeps only
  a small per-module index (`s.uses_projected`). A read (`GET /uses?modules=…`) returns whole bodies, capped at 400 KB per
  answer (the rest `deferred`).
- **Over the cap, no body at all.** A file over 200 KB (`USES_PROJECTION_CAP`, under the 256 KB one-event limit) is sent with
  `uses: null`, and its readers fall back to the file in git. civicsmith's migration (ARCH #58, 18:32Z, commit `14c1fd9`):
  **64 modules with a uses file; 41 over the cap (no body); 23 held.** A batch read of the 23 returned 7 before the 400 KB
  answer cap deferred the rest.
- **What a file holds** (the 7 returned, 15–159 KB each, ~528 KB together): `uses` (each reference to a provider's item, with
  its places) 39%; `takesIn` (what each own item takes in of providers' errors/channels/types) 29%; `outside` (places outside
  the standard) 24%; `packages` 7%; `copies`, `orderFaults`, the rest ~0%.
- **What the readers need is narrow, but they read everything.** `notify <pr>` reads EVERY module's uses, at both the
  merge's base and head (`tool/lib/notify.mjs` ~:286, `readStoreUses` for both sides, then `readNotices` over the written-out
  trees) — about 2 × the whole product's uses data per merge — yet it needs only: the references naming the changed
  provider (and its changed items), the places outside the standard that may refer to it, the order faults naming it, the
  mocks of it, and the `takesIn` chains from its changed items onward. `related <pr>` needs only the told module's own
  places for the changed items. The git-file path costs the same (it reads every file); the store path, as built, saves
  nothing for 41 of 64 modules and little for the rest.

## The finding

The store holds the data in the shape it is WRITTEN (one file per user module), but it is READ by provider ("who uses P's
items X, Y?"). Every read therefore pays for the whole product, and the large modules cannot be held at all. That is the
cost the owner named.

## Options (put to the owner; rule 1)

- **A. No change.** Correct today (the fallback reads git; notices are identical), but no faster, and 41 of 64 modules are
  not in the store at all — the "one runtime truth" holds for a third.
- **B. Keep whole blobs, lift the cap** (bodies over the limit in the Worker's reserved R2 bucket). Every module is held, but
  every read still pulls whole files — the owner's concern unaddressed.
- **C. A targeted reference index (recommended).** On send, split a module's uses data into small rows — one per reference
  (user, provider, item, kind: use | mock | outside | order-fault | takes-in | package, place) — sent as one bounded event
  per (module, provider) slice, so no size cap remains. The state service keeps them in its own SQL table, indexed by
  (provider, item) and by user, replaced per module when its projection changes, and rebuildable from the events (refold-safe,
  like everything else). `notify` asks "what names provider P (items X, Y)?" and gets just those rows, plus the `takesIn`
  chain followed hop by hop; `related` asks for one module's rows for the changed items. A whole uses file is reassembled
  only for export or rebuild. Reads cost what changed, not the product's size, and grow with the change, not with civicsmith.
  Cost: one build PR in the service and the tool; it touches the notice-reading code, so the slow notice-proof suite runs, and
  the same "identical notices from the store and from the files" test must hold. Then one re-run of `p4 uses migrate` (a
  single run, as before). Rule 2: it moves where and how derived data is read; it adds no gate, test phase or stop.

**Interaction:** C supersedes B (no blobs remain to cap) and makes PR 9's follow-up "retire the uses files from git" a
realistic next step (the store would then hold every module, queryable). A and C leave the files in git meanwhile.

## After the build: civicsmith's re-run, measured (PROCESS #67, 6 Dec ~19:55Z)

The owner chose C (PR 674); built in PR 675, deployed (reducer 15); civicsmith's ARCH re-ran `uses migrate` on the latest
version. **Correct:** 64 of 64 modules held, every set complete, none pending; the 23 old blocks with a body retired to stubs
(the 41 `uses: null` ones carried none); targeted reads answer in 0.2–0.9 s per page (`/uses/rows?names=record-core`: 52 rows,
paged). **But the size is a measured risk:**

- civicsmith's uses data, in rows, is **358,832 rows / 344,621 name entries**: the log grew **7.3 MB → 184 MB** of event bytes
  (`uses.slice` 188 MB of it; largest modules extraction 33 MB, acquisition 22 MB, journey-check 17 MB) and the store's
  database **8.8 MB → 475 MB**. This is ONE set per module: the true size of the data, not duplication.
- **Every merge of a module re-sends its whole set**, and superseded sets' slices stay in the log: a merge of extraction adds
  ~33 MB. At a normal round's merge rate the log grows by tens of MB a day.
- **A refold replays it all.** A full refold of civicsmith's 4,065 events with the uses tables rebuilt, run locally (node:sqlite,
  this container): **10.5 s** (fold 58 ms; tables 8.1 s). In the Worker it is slower, and a Durable Object's start-up is
  bounded (~30 s): a REDUCER_VERSION bump, or an `/admin/rebuild`, would come close to that now and pass it as the log grows,
  leaving the store unable to start (disaster recovery from GitHub). No refold is pending: PROCESS bumps no reducer version
  until this is settled.

**Corrections (technical; rule 2 — they correct, add no gate):** (1) retire superseded `uses.slice` bodies by tombstone once a
newer complete set is current (as the old blocks were), so the log holds only live sets and grows only with the code; (2) give
the uses tables their own form version, so an ordinary reducer bump refolds the fold alone (~60 ms) and leaves the tables, which
are rebuilt only when the row form itself changes — and then in bounded chunks across requests, never in one start-up;
(3) send a changed module's rows as a delta against its current set where that is smaller (a merge usually changes a few
references, not 39,000).
