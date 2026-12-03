# The tool attributes a host global to a node_modules .d.ts (false order faults) (3 Dec 2026)

Surfaced by civicsmith coordinator #23 from ARCH #43, met by the pdf-pixels #8 job (civicsmith PR 1905), verbatim:
"`p4 check pdf-pixels` refuses 63 uses as order faults, \"uses pdf-worker pdf-worker/node_modules/esbuild/lib/main.d.ts:URL
(construct|conversion|pass on|receive), and pdf-worker is later in the order\". Each is a plain use of the host's global `URL`
(`new URL('./fixtures/…', import.meta.url)` in the tests and fixtures, `new URL(request.url)` in pagepixels-worker.mjs:18).
esbuild's main.d.ts (installed, git-ignored, under pdf-worker/node_modules, which the module list gives to pdf-worker by
`pdf-worker/`) merges into the global with `declare global { interface URL {} }`, and the tool attributes the global URL type to
that declaration and so to pdf-worker. No other module's uses file shows it (only modules whose files sit under pdf-worker/ meet
that node_modules). I cannot settle it in my own files without working round the tool." ARCH: pdf-pixels' conversion will likely
end recorded blocked on it; other work goes on.

## Nature (preliminary — not yet traced in the tool)

A tool fault. The means/uses reader treats a `.d.ts` inside `pdf-worker/node_modules` as pdf-worker's own code and reads its
`declare global { interface URL {} }` as pdf-worker DECLARING the host global `URL`; every plain `new URL(...)` elsewhere then
looks like a use of pdf-worker (later in the order) → false order faults. `walk` (notice/model.mjs) excludes `node_modules` by
name from file enumeration, but this attribution path (the TS/means reader following the module's `pdf-worker/` file glob, or
resolving into node_modules, and reading global-merge declarations) evidently does not apply the same exclusion. This is the
SAME theme as the symlink-walk bug (`model.mjs` walk following a node_modules symlink): the tool's readers do not consistently
hold node_modules out. Likely fix direction: exclude node_modules (and vendored/installed `.d.ts`) from the global-attribution /
uses reader as `walk` already does for enumeration, and/or never attribute a host global (`URL`, etc.) to a module because a
node_modules declaration merges into it. Needs tracing in the means/uses reader (notice/refs.mjs, the TS reader, config
language_reader source/exclude globs) before a fix or options.

## FIXED (#54)
Traced: the order fault's provider module comes only from `moduleOfFile` (model.mjs), and `URL` is already a host global
(refs.mjs HOST_GLOBALS). `moduleOfFile` mapped any path under a module's folder to that module — including the module's
`node_modules` — even though `walk()` excludes node_modules from the module's own files. So a package `.d.ts` the reader
resolved into `<module>/node_modules` (esbuild's `declare global { interface URL {} }`) was attributed to the module, and
plain `new URL(...)` uses became false order faults against it. **Fix:** `moduleOfFile` now returns null for any path with a
`node_modules/` or `.git/` segment, mirroring `walk()`'s exclusion (narrow — the module's real files still attribute). PROCESS
authority (corrects broken tool behaviour, adds no gate; rule 2). Tests: new `tool/test/model.test.mjs` (3) + `test:fast` 482
green. On main once the PR merges; civicsmith picks it up on its next version move.

## Status
NON-BLOCKING (pdf-pixels was recorded blocked; other work continued). Recorded + fixed 3 Dec; acknowledged to coordinator #23.
The **symlink-walk crash** is a SEPARATE bug in a different function (`walk`, not `moduleOfFile`) and is still open — same
node_modules theme, but not the same fix; it needs the real worker-worktree layout to reproduce before a fix.
