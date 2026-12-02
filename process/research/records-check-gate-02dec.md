# The records-check gate: a result-check for suites over 3 minutes (2 Dec)

The owner's marked word, 2 Dec (PROCESS #48's session), exactly: **"Decision: develop a records-check gate for suites over 3
minutes; keep re-running suites at or under 3 minutes."** Grounds: the exchange on whether the CI gate must re-run tests it
already ran. This note is the build-ready design; the build is for #48 (if context allows) or #49.

## The point
The process's **own** repository's required check (`tool-tests`) re-runs the tool and service suites on a clean machine, which
duplicates the run PROCESS already did before pushing (starting-text rule: run the tool's tests before a push). For **product**
work this duplication does not happen: a job's module tests "run once, in the session that owns it, and GitHub's required run
only reads the result" (build text 1 §5) — the `module-tests` check reads a **SHA-bound test record** via `run verdict` and
runs no product code. The owner's decision extends that proven result-check model to the process's own slow suites, keeping the
cheap re-run for the fast ones.

**The split:** a suite whose run time is **over 3 minutes** is certified by a records-check (run once in the session, the gate
reads the SHA-bound record); a suite **at or under 3 minutes** keeps re-running on the clean machine. The clean re-run is kept
where it is cheap and where environment drift matters most (fast, dependency-sensitive suites); the records-check is used where
re-running costs the most and the suite is least environment-sensitive.

## Which suites this is actually about
`tool-tests` runs, by what changed: `doc check --strict` (seconds), `sizes --strict` (seconds), the tool tests, and the service
tests (~2s, 36 tests). The tool tests are `test:fast` (~40s) **or** the full `npm test` with the **notice-proof**
(`notice-proof.test.mjs`, a ~2-minute replay of 150 recorded changes), which runs only when its closure changes. With the fast
suite and CI `npm ci` overhead on top, the **full suite with the notice-proof is the one case that crosses 3 minutes**. So the
records-check gate is, concretely, for the notice-proof / full tool suite; every other suite stays a re-run. (Re-measure as the
suites grow; the 3-minute line is the rule, the notice-proof is today's instance.)

## The design (mirrors the product test-record / run-verdict pattern)
1. **A self-test record, SHA-bound, written by the tool.** A command — extend `test`, or a new `self-test` — runs the named
   slow suite(s) in the session's checkout, **measures the run time**, and writes a record (a PR comment under a hidden mark,
   like the product test record, build text 5 §5; one writer, rewritten in place) carrying: the **head commit SHA**, which
   suite ran, pass/fail, the measured **run time**, and the **environment facts that bound trust** (at least the Node major and
   that `npm ci` installed from the committed lockfile). PROCESS/ARCH runs it before marking ready, as a background command of
   the kind `test` already is.
2. **The gate reads the record (no re-run) for the slow suite.** The `tool-tests` workflow, for a suite classified over 3
   minutes, runs a deterministic verifier (extend `run verdict`, which already reads `--test-record` and checks "stands for the
   head") instead of `npm test`: it passes iff the self-test record (a) is for the PR **head SHA**, (b) says that suite
   **passed**, and (c) records a sound environment (the Node major the workflow pins, lockfile-clean). Otherwise it fails with
   `no self-test recorded for <sha>; run p4 <self-test>` — the same shape as the product verdict. For suites at or under 3
   minutes it runs them as now (`npm ci && test:fast`, the service tests, `doc check`, `sizes`).
3. **The 3-minute classification.** Decide per suite, not per PR. Simplest sound form: a small static list (the notice-proof is
   over-3-min; the rest are under) kept with the workflow/tool, justified by the measured run time the self-test record carries
   — so the classification is checkable against measurement, not guessed. A suite not on the list re-runs (fail-safe: an
   unclassified suite is never skipped).

## Trust — why this is a legitimate pass, not a weaker one
A result-check is as rigorous as a re-run when the result is (a) bound to the exact commit, (b) tamper-evident / written by a
trusted actor, and (c) produced in a sound environment. The product path already relies on exactly this posture, so the
process is consistent with itself. For the process's own repo:
- (a) SHA binding: the verdict already refuses a record that does not stand for the head.
- (b) authorship: the record is written by the tool under the acting session's identity, as the product test record is; the
  integrity posture is **identical to the product gate** the owner already runs. (If stronger integrity is ever wanted — a
  signature, or a trusted-runner identity — it applies equally to the product gate and is a separate, later question.)
- (c) environment: the one thing the clean re-run uniquely proves. It is kept for the fast, dependency-sensitive suites. For
  the slow suite it targets (the notice-proof), the suite is a **pure deterministic replay** with no dependency beyond the
  pinned type reader, so environment drift cannot change its result; recording the Node major and lockfile-clean fact in the
  record closes the residual gap. This is why the >3-min suites are precisely the safe ones to certify by record.
- **Bootstrapping caveat (kept in mind, not blocking):** the tool's own suite is what certifies everyone else's results, so we
  do not want the certifier to certify *itself* from an unsound container. This is why (c) is recorded and why only the
  environment-stable slow suite is moved; the fast tool suite (`test:fast`) keeps re-running on the clean machine.

## Rule-2 check
This does not add a test, gate, review or stop; it changes **how** an existing required gate certifies a pass (re-run →
SHA-bound record) for slow suites, on the owner's explicit decision. It only ever makes a slow suite's certification cheaper,
never skips a suite (an unclassified or unrecorded suite still re-runs, fail-safe).

## Folds the build will touch
- Build text 1 §5 (the required run; "runs once … reads the result") and §6 (the tool's own tests / `tool-tests`): state the
  3-minute split and the self-test record for the process's own suites.
- The `tool-tests` workflow (`.github/workflows/tool-tests.yml`): for a slow suite, read the record via the verdict instead of
  re-running; keep the existing scoping (draft passes; non-tool change passes; notice-proof only when its closure changed).
- Build text 1b: the new/extended command and `run verdict`'s new inputs.
- Build text 5 §5: the self-test record's form.
- The decision record (`design-decisions-3.md`) with the owner's exact words above + the index line, written when the build lands.
- Tests: the verdict reading a self-test record (stands/does-not-stand for the head); the classification is fail-safe.

## Open questions to settle in the build
- Extend `test` vs a new `self-test` command (the product `test` is module-scoped; the tool's own suites are not modules, so a
  distinct command/record key is cleaner).
- Record integrity beyond authorship (defer; equal to the product gate's current posture).
- Whether the classification list lives in the workflow, the tool, or the process config.
