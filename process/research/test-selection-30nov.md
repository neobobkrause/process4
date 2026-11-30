# Test selection: specific now, general with the tool-capabilities work

30 November 2026, PROCESS #26. Background for the tool-capabilities work (research, not a governing text).

## What was built (specific)

The required run was scoped so the ~2-minute notice proof (`notice-proof.test.mjs`) runs only when a file in its closure
changes; the fast tests always run on a tool change (PR 450; design build text 1 §6; `.github/workflows/tool-tests.yml`,
`tool/package.json` `test:fast`). This is a **specific** carve-out for the one slow test — not a general mechanism. It was
chosen because today the notice proof is the only slow test; the rest run in ~36 s together, so the carve-out captures
essentially all the benefit available now, at low complexity and low risk (the closure is drawn wide, to fail safe).

## The owner's point, and his decision

The owner asked whether item 2 limits only that one test or checks more broadly that only the tests that need to run are
run, noting the distinction "will become even more important if we end up updating the tool with the many new capabilities
being considered." That is correct: as the tool grows test suites (some possibly slow), a pile of per-test carve-outs becomes
brittle, and the general answer — each test runs only when something it depends on changes — is the scalable design.

Recommended, and accepted: keep the specific carve-out now; build the **general test-selection mechanism as part of the
tool-capabilities work**, when the new tests exist and their real dependencies are known. The general version subsumes the
specific carve-out. The owner's words (30 Nov 2026, PROCESS #26's session): "Item 2: as recommended."

## Design intent for the general mechanism (to settle when the tool work is scoped)

- **Not a pure import graph.** Some tests depend on data files read at runtime, not imported — the notice proof reads its
  fixtures that way. An imports-only analysis would be unsound and skip such a test when its data changes. So the general
  mechanism must cover runtime data dependencies.
- **Likely shape:** each test file declares the source and data paths it depends on (a small manifest or header); CI runs a
  test only when the diff touches its declared paths; tests with no declared deps (cheap or global) always run. Explicit and
  sound, and it scales without per-test carve-outs in the workflow.
- **Fail safe:** when in doubt, run the test. The fast tests always running is the backstop.
- Fold this into the records-store / administrator-tool design, which is where the new tool capabilities (and their tests)
  will be planned (see `admin-tool-27nov/`, `scale-thread-29nov.md`).
