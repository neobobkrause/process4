# civicsmith's overnight tool faults: the host description, the memory kill, attribution, own channel (10 Dec)

Reported by civicsmith's conversion jobs through ARCH #73 and coordinator #51 (13:23Z). None blocked a job.

**Fixed: `check` read less of the host description than `uses`** (stewards). `makeProgram` (`notice/ts.mjs`, used by
`check` and `related`) read only `node.d.ts`; the standard reading also read `host.d.ts`. Reproduced: `Cannot find name
'DurableObjectState'` / `'SqlStorage'` under `check` only. Now both read `host.d.ts`; the JSON.parse-to-unknown override
moved to `standard.d.ts`, read only by the standard reading, so `check` does not refuse a typed `JSON.parse`.

**Fixed: missing descriptions** (installer-account, plane). `FormData`, `File`, `RequestInit`, `Request/Response.formData`;
more of `node:fs`, `node:fs/promises`, `node:module`, `node:url`; `facilities.json` rebuilt, additions only. The DOM is
not added: `lib.dom` conflicts with the tool's descriptions in 47 places and puts a `setTimeout` returning `number` ahead
of Node's. Where a description is too small for a call's answer, `check` says "cannot tell" rather than refusing.

**Measured.** test:fast 752 pass; notice-proof 11 of 11; `precision-26nov/measure.mjs` identical before and after (needed
108, told 247, without need 155, missed 16). `check` on every module of the two fixture products at each recorded change
(4,312 readings per tool): refusals 105 and 103, identical line by line; cannot-tells 2,577 to 25 and 4,326 to 1,578.
Known effect: `check` now sees Node modules typed, so a comment contradicting a described kind refuses truthfully.

**Fixed (pull request 785): a memory kill was silent.** `p4.mjs` relaunches code-reading commands with a heap of 0.75 of
total memory; a kernel kill gave `status: null` and exit 1 with no output. Now the signal is named and the exit is 128 +
signal. The ceiling is unchanged: the product's real peak is unknown, so neither a cgroup-based nor a free-memory-based
figure could be shown safe. `usescmd.mjs` hands the same ceiling to up to four reader processes. **Open, unmeasured.**

**Not reproduced:** `setTimeout` "taking 0-1 arguments" (`node.d.ts` has `(callback, ms?, ...args)`); a test pins it.

**Not the tool:** Miniflare bindings as `Request_2<any>`: its types import `@cloudflare/workers-types/experimental`,
`any` where the product lacks that package.

**Likely the product's module list (facts asked of ARCH):** `build/modules.json` attributed to setup-words (ownership is
the longest matching `files`/`tests` path, any file kind: `model.mjs` `owner`); store-assembly's `index.mjs` "not in its
interface files" (`public` paths among files the module owns).

**A real gap, the owner's choice (on his page):** R2 own channel. `ownChannel` (`refs.mjs`) accepts
`spawnSync`/`execFileSync` output but not own source after a string transform, an async `spawn`'s collected output, a
`let` text, or a cookie from the module's own function. Widening it changes classification.
