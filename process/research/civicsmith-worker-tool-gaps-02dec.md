# The tool's model of the Cloudflare Worker/DO platform is incomplete — a cluster from civicsmith's t4 (2 Dec 2026, PROCESS #42)

civicsmith's conversions-only t4 (its first real Worker-fleet conversion at scale) is surfacing a coherent cluster of
tool/coding-standard gaps: the tool does not fully model the Cloudflare Worker + Durable-Object-SQL platform civicsmith runs
on. These are **coding-standard / who-is-told semantics → the owner's decision** (precedent: the tool-reading corrections
PRs 369/376/379, each on his marked word). They should be decided and built as **one group** (rule 1). On his word I build +
merge together; civicsmith re-moves onto the result. Grounds = the fault write-ups below, passed ARCH #36 → coordinator #17 →
PROCESS, unchanged.

## The gaps measured

### (A/B/C) Host types missing — a wall for the whole Worker fleet
This is the standing "Tool faults A/B/C" item on the owner's page, now measured hard:
- **sheet-worker #5:** the checker library (ES2023 + node.d.ts) has no `WebAssembly` value, no `WebAssembly.Instance`, no
  `Response`/`Request`. Three kinds kept wrongly as places: `WebAssembly.*` as a value (S4 + R1 `any`), `Response` in a JSDoc
  type (S4 "Cannot find name"), and the `any`/`Response` places that flow from those. ~60 of its places stand only on this.
- **file-scanner #5 (fuller):** missing `Response`, `Request`, `Headers`, `TransformStream`, `FixedLengthStream`,
  `URL.username/password`, `AbortSignal.timeout`, hash `digest()`, `fs/promises` open/rename, `node:module` register,
  `console.debug`. Every Worker answer/request is therefore `any`: ~170 R1/S4 places no conversion can clear + ~191 dropped
  notes. **Every Worker module's conversion hits the same wall.**
- The options already on the owner's page: **A** name a member reached by a special key by that key, not a shifting number;
  **B** anything the host declares stays the host's, whatever a package adds; **C** fill the gaps in the tool's picture of the
  host (Request, Response, WebAssembly, Proxy, and the fuller list above). Recommended: A, B and C, as one tool change.
  Grounds for A/B first seen in pdf-pixels (a package adds to the host's `URL` type and the tool miscounts it).

### (D) The own-channel test doesn't know SQL storage
- **record-core #3:** build text 2c (Settings) says "Stored data is cast only where it is read back and decoded." The tool's
  own-channel test knows only `@storedrows` carriers, not SQL storage, so each decode of the module's **own** DO-SQL rows is
  held R2 ("decoding a value not from this module's own channel"). Scalar columns were avoided by narrowing to declared column
  types; three decodes of the module's own stored JSON remain R2 (the settings value and the tombstone key; index.mjs ~2809,
  2838, 2844). Fix direction: the own-channel test should recognise the module's own SQL storage as its own channel, like
  `@storedrows`.

## Posture / status — COMPLETE
The owner marked **"Decision: A, B, C and D"** (2 Dec; changes record / dd3 "The Worker/Durable-Object platform model"). Built
and merged in two parts, both tool-only (host-type model + own-channel recognition; no new coding-standard rule text, no new
author-facing form; rule 2 kept):
- **A, B, C and the node:sqlite part of D** — PR 543 (#42, `a9dd465`): host types filled (Response/Request/WebAssembly/…),
  host-declared types stay the host's whatever a package adds, and a node:sqlite database the module owns reads its own
  channel. `tool/lib/notice/host.d.ts`, `facilities.json`, `refs.mjs`, `tool/test/host-gaps.test.mjs`.
- **The workerd `ctx.storage.sql` own-table part of D** (the piece PR 543 flagged as backlog item 1) — PR 555 (#44,
  `aff9046`): `SqlStorage`/`SqlStorageCursor`/`DurableObjectStorage`/`DurableObjectState` modelled host-declared, and
  `ownChannel` recognises `<cursor>.one()/toArray()/raw()/next()` from the module's own `ctx.storage.sql.exec(...)`, reusing
  the node:sqlite machinery. The `ctx`/`state` parameter counts (workerd hands each DO its own state; a foreign DO is a
  Fetcher/stub via fetch/RPC, never a `DurableObjectStorage`), so it only clears own-channel R2 and cannot under-tell.
  test:fast 445, notice-proof 10/10.

civicsmith's Worker modules clear their own-storage R2/R16 holds and can fully convert once it re-moves to `aff9046` (the
owner's word, at resume). **Residual (matches the node:sqlite path exactly, not a regression; extend both together later if
needed):** for-of/spread iteration of a cursor and `String(x)`-wrapped decodes are not traced; the common civicsmith patterns
(`.one()`, `.toArray().map(...)`, a const-held cursor) are covered. Only `DurableObjectState.storage` and
`DurableObjectStorage.sql` are modelled (not `id`/`blockConcurrencyWhile`/`storage.get/put/list`); other DO members hit the
ordinary unknown-host behaviour, unchanged.
