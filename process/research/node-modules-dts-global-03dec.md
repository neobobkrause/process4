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

## Status
NON-BLOCKING (pdf-pixels recorded blocked; other work continues). Recorded 3 Dec; acknowledged to coordinator #23. One of three
process/tool faults surfaced this day (with the symlink walk and the conversions-only-charter deadlock); the symlink one and this
one share a node_modules-handling root and may fold together. Queued; needs tracing before PROCESS proposes.
