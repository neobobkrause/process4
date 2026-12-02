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

## Posture / status
Surfaced to the owner as one grouped decision (page: the tool type-gap section, now "a wall", plus the SQL-channel part). All
"stop part of the work, not all" (design part 6 §6): Worker modules' affected places cannot clear until the fix lands and
civicsmith re-moves; non-Worker work proceeds. **Not yet built** — the group is sizeable (host-type model + two reading rules
+ the own-channel/SQL recognition), so build on his marked word; if PROCESS is near its refresh point when he decides, a fresh
PROCESS builds it (the decision + this note carry it). Relevant tool areas to start from: the checker library / host-facility
list (build text 2c §10, `tool/lib/usesfile.mjs` facilities, `tool/test/host-gaps.test.mjs`); the own-channel/R2 logic and
`@storedrows` handling. Re-read the write-ups and the A/B/C page item before building.
