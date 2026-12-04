### Subject: The Worker/Durable-Object platform model — host types and the own-channel SQL test (A, B, C and D)

**The rule as it now stands.** The tool's picture of the host, and its who-is-told semantics, model the Cloudflare
Worker + Durable-Object-SQL platform a product may run on, so that a conforming conversion's use of the host's own facilities
is own-channel and clears the standard rather than being listed as outside it. Four parts, decided as one group because they
are one platform gap (design part 6 §6; the precedent is the tool-reading corrections of 26 November, pull requests
369/376/379, each taken on the owner's marked word because it changes who-is-told semantics):

- **A — a member reached by a special key is named by that key, not by a shifting number.** A host or package member reached
  through a well-known key (not a positional index that moves as a type gains members) is identified by that key, so the tool
  does not miscount it when a package adds to a host type (first seen in pdf-pixels, where a package extends the host's `URL`).
- **B — what the host declares stays the host's, whatever a package adds.** A facility the host declares remains a host
  facility (own-channel) even where a package augments the same type, so a package addition cannot turn a host member into an
  outside-standard place.
- **C — the gaps in the tool's picture of the host are filled.** The checker library gains the Worker-platform facilities its
  conversions need — among them `Request`, `Response`, `Headers`, `WebAssembly` (and `WebAssembly.Instance`), `Proxy`,
  `TransformStream`/`FixedLengthStream`, further `URL` members, `AbortSignal.timeout`, crypto `digest()`, `fs/promises`
  open/rename, `node:module` register and `console.debug` — so every Worker module's answers and requests are typed rather
  than `any`. (Before this, ~170 R1/S4 places per fuller Worker module could not be cleared by any conversion; every Worker
  module hit the same wall.)
- **D — the own-channel test recognises a module's own stored SQL rows as its own channel.** Decoding a value read back from
  the module's **own** storage is its own channel, like `@storedrows`, and is not held R2 ("decoding a value not from this
  module's own channel").

**What was built.** All four parts were built in the tool (the notice/checker subsystem, `tool/lib/notice/`; `tool/test/`),
reviewed and re-tested. A, B, C and the **node:sqlite** part of D: pull request 543 (`a9dd465`, 2 December 2026; the
implementation delegated to a subagent and reviewed before merge). The **workerd `ctx.storage.sql` own-table form** of D — a
module reading its own Durable-Object SQL tables with raw SQL and no get/list/put handle: pull request 555 (`aff9046`,
2 December 2026, by PROCESS #44; delegated to a worker, reviewed and re-tested before merge). On investigation this needed
**no new coding-standard form** (the earlier expectation recorded here): R2's "own channel" is conceptual and the tool derives
which mechanisms qualify (02c §10 and its Settings/Facilities notes), so modelling the workerd `SqlStorage` type — host-type
picture work, like C — and recognising a module's own `ctx.storage.sql` reads by the same ownership data-flow as the node:sqlite
part completed D tool-only, within the owner's existing decision, with no author-facing change and no under-telling risk
(a foreign Durable Object is reached by a Fetcher/stub via fetch/RPC, never as a `DurableObjectStorage`). Grounds:
`process/research/civicsmith-worker-tool-gaps-02dec.md`.

**The owner's words.** 2 December 2026, PROCESS #42's session, on the options above put to him (A/B/C/D, recommended as one
tool change): "Decision: A, B, C and D".
