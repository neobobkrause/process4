# The administrator tool: the concrete load-bearing design (30 Nov 2026, PROCESS #27)

The design to build from, following the owner's decision of 30 November: **Cloudflare store, the in-between capable design**.
It is grounded in a read of the architecture study (`admin-tool-27nov/h-architecture.md`), the working local prototype
(`admin-tool-27nov/prototype/` — `src/reducer.mjs`, `src/views.mjs`, `src/worker.js`; 20/20 tests pass, the t3 replay runs),
the recommendation and full-set parts (L, M), and the three build-readiness checks of 30 November. Figures marked **I** are
inferred; **U** unproven. Nothing judgmental and no act on a session moves to the tool (design part 4 §1).

This is PROCESS's concrete design. On the owner's approval of the build it becomes a build text and the design/build texts are
updated as the process change (design part 6 §7); the two gates (§7) are built only on his explicit word.

## 1. The shortcomings, and what answers each

The choice is anchored to overcoming the Claude shortcomings that ran civicsmith's t3 past capacity:

| Shortcoming | What answers it |
|---|---|
| 1. Acting/reporting from memory, not a read of the system | `brief`, `dashboard`, statuses from the tool (C4); the store is the read-from-the-system |
| 2. Intent/direction lost across refreshes and handovers | The charter (A1) — it *binds* the work handed out, not just displays it; the build plan (A2) |
| 3. Context limits → unreadable state → scanning | `brief` (C1) replaces the 89,773-byte round record read; handovers shrink to judgment-in-flight (C2) |
| 4. Not noticing what did not happen | The anomalies / "what didn't happen" report (B4); owed acts (derived); the merge queue (B5) |
| 5. Judgment drift (ARCH widened scope, chose next work) | The charter binds `next-job`; a scope-vs-charter mismatch shows on the dashboard. The *judgment* stays with AI; the tool surfaces the mismatch |

Read-only reporting (the old "T1") reaches 1, 3, 4. Only *binding* (the charter, Y) reaches 2 and part of 5 — which is why
the in-between design, not pure reporting, is the load-bearing answer.

## 2. The function set — in and out

**In (the in-between capable design):**
- **Read-only reports** [all derived, no behaviour change]: `brief` per role (C1), the anomalies/"what didn't happen" report
  (B4), the merge queue (B5 view), the plan (A2 print), sizes (the size figures, *reported* — the C3 *gate* is separate, §7).
- **Binding functions** [failure-driven, fail-safe — §4]: the tranche **charter** (A1), the **merge queue with Y** (B5), the
  **owed-notice / owed-act** ledger (B6, derived).
- **Supporting records the above need**: the build plan (A2), the owner's words captured exactly (A4), the job **ledger**
  (B1, mostly derived from GitHub), statuses only from the tool (C4), handovers shrunk to judgment-in-flight (C2).
- **Bookkeeping group** (F1–F6): roles/names/generations and role→session resolution; session-replacement counts and the
  "replace now / record blocked" points; walks (areas shared, walkers tracked, flaws/observations tallied — naming areas
  stays ARCH's); the round's and tranche's phase; the mechanical edit and the dropped tranche's steps; version moves and
  account switches as printed step lists.
- **The dashboard** (D1), rendered by the coordinator from the store.

**Hooks — an optional hint layer, never load-bearing** (the owner's clarification, 30 Nov: hooks are not out; they have value
and shortcomings, so any use is designed to take the benefit while protecting against the shortcoming). The floor is that the
tool's correctness never depends on a hook: "called at defined points" is held by **text** (each session calls the tool at
the lifecycle points its starting text names, as the process already works), the authoritative session facts come from a
listing the session **passes in** (`sessions --from <file>`) plus `reconcile`, and the anomalies report catches a missed
call. On that floor, a hook may be used where it helps — e.g. a SessionStart-after-compaction hook printing the `brief`, or a
PostToolUse hook feeding a session-created fact — strictly as a **hint the tool may use but never trust**: a hook that fires
unreliably degrades silently to the text/derived path, and a hook that fires too often is **easily disabled or ignored** (its
own settings entry, off until proven). The **hooks-implications study** designs each such use, benefit-with-protection,
before it is committed.

**In, now approved (30 Nov):**
- **The two gates** A5 (the tool declines work while a stop stands) and C3 (sizes measured against the limits) — §7.

**Out of the committed design:**
- **Everything judgmental** — §6.

## 3. The store (Cloudflare), concretely

**The account, checked 30 Nov** (`process/research/cloudflare-account-check-30nov.md`): the development/hosting account
(`Biocloudflare@…`, paid/standard) already runs **at least 8 SQLite Durable Objects** across several Workers and **9 R2
buckets**, so the feared single-DO limit does not apply. The real constraint is a **shared, busy, low-cost account**, so the
admin tool is a **good citizen**: its own single Worker, its own DO class and migration, its own R2 bucket, uniquely named,
touching none of the existing `bio-*` / `p3dev` / `agent-*` resources, minimal footprint.

**Shape.** One Cloudflare Worker; behind it one SQLite-backed Durable Object (DO) per product (one for Process4). The DO
holds the **append-only event log** and the **views folded from it** by a pure reducer `(state, event) → state` (prototype
`reducer.mjs`, 24 event kinds today; ~35 for the full set) — the consistency-critical core, kept **lean**. GitHub keeps code,
pull requests, merges, test records and the decision records; the store keeps what GitHub cannot — who, when, what is owed,
his words, the charter, session ids — and a *mirror* of GitHub facts, reconciled by `p4 reconcile` (GitHub wins on PR facts).

**R2 for transient, cleanable state** (the owner's direction, 30 Nov). Unlike GitHub, R2 deletes freely and has
object-lifecycle auto-expiry. So the store splits by durability: the DO holds only the live event log and views; **R2 holds
transient and bulk state that can be aged out** — events past a retention window once folded into a durable snapshot,
exports, large one-off blobs — with **lifecycle rules deleting them after a point**, so the DO stays small and the store's
size and cost stay minimal. Cleanup is safe because the authoritative current state is the DO's folded snapshot; R2 holds
only history and overflow that nothing live needs.

**One writer, by construction.** The DO is single-threaded; "any series of write operations with no intervening `await`…
is submitted atomically". Sessions *send* events; only the object *writes*, each request whole, in arrival order, inside
`transactionSync` (prototype `worker.js` `append`). So today's "one writing session per record, held by text" becomes **one
sender per event kind, checked by the service** — and the silent lost-write race of GitHub comments is gone (it was a real
hazard of the issue-comment store). This is *stronger* than the property the owner asked for ("one session that writes…
no contention"): here no session writes state at all.

**Correct under disorder and retries** (all proven in the prototype's 20 tests):
- **Idempotency** by natural-key ids (`pr-merged:<n>`, `test:<n>:<sha>:<run>`, `words:<sha256>`, `session-created:<id>`, …):
  the same fact sent twice collapses (`200 {dup:true}`); a different body under the same key is `409` + an anomaly.
- **Forward-only, order-tolerant reducers**: a job stage only advances, a terminal stage is never left, times are first-wins.
  The prototype *found* that storing owed acts as rows broke on out-of-order events (a late `ready` after `merged`), so
  **owed acts are derived at read time**, never stored (§4).
- **Clocks**: every time is the service's; a session's own time is kept as `client_at` only (sessions ran 25–30 min ahead in
  t3). "Ready 30 min", "takeover due", his words' date all use service time. The DO sets no alarm, so it hibernates (~$0).
- **Migration / rebuild**: a `REDUCER_VERSION` bump refolds the whole log on next load; a wrong event is undone by a
  compensating void event, never an edit; the log is the truth, views are derivable.

**API** (`/p/<product>/…`, JSON over HTTPS; prototype routes): `POST /events` (+ `:batch`), `GET /brief`, `/next`, `/owed`,
`/anomalies`, `/merge-queue`, `/dashboard`, `/plan`, `/records` (the eight build-text-5 records as compatibility documents),
`/events` and `/export` (the log as JSON lines). Every view takes `now=` and `asof=` (the log folded to a past time). **Sizes
are refusals, never silent cuts** (413/413-batch), reported as a process fault — the opposite of the harness's silent read
cut that the design warns of.

**Coexistence with today's GitHub shared state.** `tool/lib/state.mjs` gets a backend seam: `backendFor(cfg)` returns
`github` (today's issue comments — kept as fallback and for migration) or `service` when `process.json` names
`"state": {"url": …}`. `readRecords`/`writeRecord` keep their signatures via the compatibility documents, so **every existing
command works unchanged on day one**. `state import` (ROOT, once, re-runnable) loads the issue's records and every job PR's
GitHub facts under natural ids; `state export`/`--to-issue` writes the log and the eight records back out, so the GitHub
backend can resume. A long outage: GitHub acts go on, events spool to `$HOME/.p4-spool-<product>.jsonl`, flushed on return,
then `reconcile`.

**Identity.** One bearer key per environment (a network secret the proxy injects; the tool sends a placeholder, no session
sees the key). It proves "a Process4 session of this owner", not a role; the role is claimed (`P4_ROLE`) and the session id
read from `CLAUDE_CODE_REMOTE_SESSION_ID`. Authority-bearing event kinds (`owner.words`, `charter`, `stop`, `roles`) are
accepted only from the session the role-holder view names; others get 403 + an anomaly. A session that lies about its role is
not *stopped* — the same trust today's text-held rules carry (design part 6 §1: the tool guards mistakes, not a session bent
on defeating it).

**Deploy ownership — the owner's, and a trial prerequisite.** The Worker's code lives in Process4's repository (`service/`),
tested with workerd (as civicsmith's tests already run workerd). But **which Cloudflare account, the deploy key, and the
approvals wording that lets a session deploy and reach the host are the owner's** — "until then nothing runs." Resolved
before the trial (§8).

## 4. The fail-safe binding design — the heart of reliability

The one genuine reliability risk of a capable tool is that a *binding* function, wrong, **actively misdirects** (unlike a
report, which only misinforms and is caught by reading the system). The design answer, proven in the prototype's pure views:
**where the tool cannot be sure, it does not block or redirect — it says so and defers.**

- **The charter** (`charter.set`: his exact `words` + a `kind` + an optional module list). `next-job` reads it first and
  offers only work the kind allows; work the kind excludes is **held** (listed, a hold the kind allows), never dropped.
  *Fail-safe:* `next` returns `"cannot say"` where a module's order or its converted-state is not recorded — it declines to
  guess and never hands out wrong work (prototype `views.next`). ARCH may **narrow** the list, never widen it (logged); a
  `scope_vs_charter` mismatch is raised as an anomaly and shown on the dashboard beside the plan, so a drift is *visible* —
  but the choice to widen stays ARCH's judgment (design part 3 §1 unchanged). Only the owner's next marked word changes the
  charter. Kinds to finalize at build (the prototype carries `conversions-only`, `first-n`, `ordinary`; the architecture doc
  adds `all`, `listed`, `fixes-only`): a small named set that covers "conversions only" (= X), a module list, and ordinary.
- **The merge queue with Y** (`views.mergeQueue`, `yEffect`). A passed job is not held by a provider job opened *after* its
  tests passed. *Fail-safe:* Y is **three-valued** — `holds` / `free` / `unknown`. Where a provider's opening time is known
  only as "no later than", the verdict is `unknown` and the tool **does not force a merge** — it reports unknown and leaves
  the merge to ARCH. So Y can free a wrongly-held job but can never cause a wrong early merge (prototype test; the t3 replay
  could not show Y's effect where openings were "no later than", and the design preserves that honesty rather than guessing).
- **Owed acts** (`views.owed`) are a **query over the views at the moment of asking**, never stored — so a late or duplicate
  event cannot manufacture a false "owed". A missed call surfaces as an *anomaly* (an open PR with no session, a merge with
  no notify), not a silent gap.

**Backstops for all binding:** the anomalies report ("what didn't happen"), and the standing rule that a session states a
status only from a read of the system (so a wrong view is always catchable against GitHub). The tool guards mistakes, not
sabotage.

## 5. Continuous-churn support (the owner's 30-Nov requirement)

Real development is a continuous flow of architectural and design decisions over an evolving canon of requirements. The tool
gives that flow an efficient, reliable **supporting** role; every judgment stays with the AI.

| The churn activity | Tool support | Stays with AI |
|---|---|---|
| Unmet / new / refined requirements | charter + build plan hold the current direction across rounds; `brief` shows it without rereading bloated records | ARCH writes and rewords requirement text |
| Flaws, contradictions found | flaw placement & holds as append events (no whole-record hand-rewrite that silently drops entries); loop counts | where a flaw belongs; flaw vs observation |
| Clarifying questions, interface changes | the notice ledger carries owed notices across refreshes; the existing tool computes the means and who is told | interface decisions; the clarifying answer |
| Work stalling unseen | the anomalies report names a case-checker-style wait at once, not after six hours | — |
| State lost across refreshes | `brief` + handover-shrink + statuses-from-the-tool | judgment in flight |

The tool is the **stable shared memory + mechanical bookkeeping**; the design's division (part 4 §1: the tool does what has
one right answer) is kept exactly.

## 6. What stays with AI (unchanged)

Reading his words into a charter kind (and asking once when unmarked — free words bind nothing); where a flaw belongs;
interface decisions and the order of changes that land together; a lane's design; a round's walk areas; flaw vs observation;
the plain words put to the owner; what to do about an anomaly the tool lists; and whatever a charter leaves open. Every act
*on* a session (start, message, interrupt, archive, wakes) stays the session's — no program calls the harness's tools.

## 7. The two gates — approved (30 Nov)

Each crosses the "a change must not add a new test, gate, review or stop" rule (design part 6 §7), so each needed the owner's
explicit word. He gave it, 30 November: "Decision: A5, yes; C3, yes." Both are in the committed design:
- **A5 — the tool declines work while a stop stands.** `next-job`, `open`, `merge`, `walk open` refuse and print his stop
  words while the stop record stands (fail-safe: an unreachable service means the stop is not read, so the command declines
  rather than acts — the stop is never silently lost).
- **C3 — sizes measured against the limits.** At each PROCESS refresh and before a text change, the tool measures every text
  and reading set and flags any over a limit.

## 8. The trial — what must be proven before "load-bearing"

**Prototyping and measurement discipline** (the owner's standing direction, 30 Nov). All prototyping and measurement has a
cost, sometimes large; results that do not reflect real-world conditions are not just wasted but *dangerous* (misleading). So
any prototyping or measurement here must be (a) **lightweight relative to the task it serves**, and (b) **as real-world as
possible, or the gap to real-world understood and accounted for**. The existing local prototype is treated exactly this way:
its results are claimed only for the *mechanics* (fold, idempotency, one-writer, refold, fail-safe views), and the gap to
real Cloudflare — real DO durability, the checker, proxy injection, real concurrency — is named and closed by the trial
below. No timing or synthetic-load figures are taken (they are not real-world).

The trial is a **real-world, minimal** proof on **process3-probes** (its ROOT must be started on this account first — the
owner's act). It deploys the actual Worker to the real account and makes real tool calls from a real session — not a synthetic
rig. It proves what the local prototype cannot:
1. The real Cloudflare **deploy** (account, key, approvals wording — the owner's) and the Worker serving a real DO + R2
   bucket with lifecycle cleanup.
2. The **permission checker** accepting the tool's calls to the Worker's **new host**, and the **proxy injecting** the bearer
   secret into the tool's request. The *mechanism* is now confirmed for one host — this session's own calls to
   `api.cloudflare.com` go through the injecting proxy and the checker allows them — so what the trial proves is that the same
   mechanism, applied to the admin tool's own Worker host (a different host), works: the host named in the `autoMode` settings
   (the owner's click) and a network secret, with node's `fetch` using the proxy (or `curl`). Explained in detail in the
   reply of 30 Nov.
3. One-writer, idempotency and ordering **under real network concurrency**; migration in and back out; version pinning (a
   wrong `process_commit` refused until a version move).
4. That "called at defined points" **holds by text**, with the anomalies report catching a missed call; and, if any hook is
   trialled, that it is a safe hint only (degrades silently, easily disabled).

What the trial still cannot show (carried as known limits): a full tranche on a real product; the checker's pass rate at real
volume over time.

## 9. Build stages (smallest useful first; each tried on process3-probes)

- **A. The service + the seam.** The Worker + DO in `service/`, tested with workerd; `state.mjs` backend seam + the
  compatibility documents. No behaviour change — today's commands run on the service. (Deploy ownership resolved first.)
- **B. The read-only reports.** `brief`, `anomalies`, `merge-queue`, `plan`, sizes-reported. Pure value; nothing binds yet.
- **C. The fail-safe binding + records.** The charter and `next-job` gating; Y; owed; the ledger; owner's-words captured;
  statuses-from-the-tool; handover-shrink.
- **D. The bookkeeping group + the dashboard** (F1–F6, D1).
- **Gates** (A5, C3): only on his explicit word, slotted where they fit.
- Each stage is useful on its own and reversible (the GitHub backend remains); the general "run only the tests a change
  affects" mechanism (the deferred Item 2) is built with Stage A's tooling.

## 10. Size and reuse

From the architecture study (`wc -l`, 27 Nov): ≈3,000–4,300 lines of code and ≈3,450–4,900 of tests — about as large again
as the tool's `lib/` outside the notice (the 6,642-line notice is untouched). Heavy reuse: `round.mjs` (`workOf`,
`chooseNext`, `moduleStates`, `roundDone`, `blockOf`) for the plan and charter; `jobWaits` for Y; `pace.mjs`'s retry shape
for the sender; all of today's `state.mjs` as the GitHub backend; the prototype's store, reducer and views as the pattern.

## 11. Open with the owner (surfaced, not assumed)

1. The **two gates** (§7) — **approved 30 Nov** (A5 yes, C3 yes); in the committed design.
2. The **Cloudflare account, deploy key and approvals wording** for the service (§3, §8) — his acts. The account is checked
   (`cloudflare-account-check-30nov.md`); the deploy credential is a narrower, edit-scoped token than the read token this
   session carries. I will draft the approvals wording and give the account/key steps on his page when Stage A is ready to
   deploy. Open: deploy to this shared account (as a good citizen) or a Process4-own account — his choice.
3. **process3-probes' ROOT** started on this account for the trial (§8) — his act; I will surface it with steps when we
   reach the trial.
4. The **hooks-implications study** — a separate piece of research that designs each hook use (benefit-with-protection, as a
   non-load-bearing hint), before any hook use is committed.

None of these blocks writing and proving Stages A–B of the design; they are resolved before the real deploy and the trial.
