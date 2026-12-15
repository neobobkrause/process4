# Research area: the store
Archived entries: `research-store-archive*.md`, moved there by `p4 doc archive` (resolved or superseded; read on demand).

**The control panel's configure-half (the one-click switch)** — `configure-half-03dec.md`: the owner's "get going on the one-click
control panel" (3 Dec), building on his "Decision: B now, then a true one-click switch as part of the configure-half design"
(2 Dec). The crux: the permission checker refuses a relayed standing-note write, so a click must become his OWN authenticated
marked word, not a page's say-so. Options to him (rule 1): **A** no change (surface-and-type, already built); **B (recommended)**
authenticate by his claude.ai identity on his owner-only panel — a click delivers his instruction over the panel's authenticated
owner→session channel (the artifact comment/wake already proven), and the coordinator writes it; no new secret, no forgeable
page→store write; binary controls (halt/lift/round-stop/slot) first, free-text purpose edits later; **C** an owner-held store key
(literal direct write) — no safe custody path here (the proxy injects session keys, not the browser's), so not recommended.
He ruled **"Decision: B, authenticate"** (3 Dec). **#51 BUILT the client side:** the channel is the `user` (`isOwner`) + `comments`
(`create`, acting as the viewer under consent — claude.ai attributes the comment to the owner, unforgeable) capabilities; each
binary control gained a null-safe "Send as my instruction" button layered on surface-and-type (`tool/lib/panel.mjs`), tested by a
self-skipping Playwright harness (R5.5, `panel-oneclick.test.mjs`). Also fixed a bug the browser test caught — the `#editModal`
overlay (author `display:` beat UA `[hidden]`) was intercepting every click; `[hidden]{display:none!important}`. **#51/#52
ACTIVATED** the coordinator side (declare `{user,comments}`, watch, act on an owner-authored control comment, never a relay;
`starting_texts/coordinator.md`). **#53 INSTANT-WAKE** (his "Decision: build the instant-wake (sendToClaude) fix", 3 Dec): a
`create` page comment does NOT wake, so while development is stopped a control — above all Lift the stop — sat unseen until the next
poll (measured on civicsmith #23); the one-click now sends via `sendToClaude` (post + wake), `create` the no-wake fallback, and the
coordinator keeps a watch on the panel so the wake lands. UNPROVEN until live: that the `sendToClaude` wake lands on the running
coordinator, and the checker accepts the woken write (like part 3 §6).

**The round boundary and the scheduled round-stop switch** — `round-stop-switch-02dec.md`: the owner's decision of 2 Dec, quoted
in the configure-half entry above. **B built** (#48): `round open` makes the round a
tool-stamped boundary (`since` + number, no owner approval; R4.4 exact), and the owner can schedule his stop to a round's end
via a `stop-after-round` standing note, armed at the boundary by `round open`/`next-job`, set from a surface-and-type panel
switch (design part 4 §10, build text 5 §3). **C — a true one-click switch — is deferred** to the configure-half design
(`control-panel-01dec.md`: how a panel click becomes the owner's authenticated marked word), which also upgrades the
halt/resume/slot controls.

**Why the store stalls and resets (9 Dec)** — `store-stalls-09dec.md`: out-of-memory resets, stalls and a CPU kill
from whole answers, whole copies and a scan of every name; fixed. **OPEN: watching the logs.**

**The uses data in the store only (build step ii, 9 Dec)** — `uses-store-only-09dec.md`: readers, writers, gaps G1–G8,
store mode, the check, the way back, U1–U4, limits 11, 12; `uses-whole-timeout-09dec.md`: the check's two stops
(a timeout; damaged sets), fixed. **OPEN: with the owner.**

**The administrator tool / records store** — civicsmith's critical path; the keystone (Rule 4, the write-budget live
pool and general test-selection all ride on it):
- `trial-launch-01dec.md`: the launch path for the records-store trial on process3-probes (pure build A–D done) — the
  owner's acts (token permissions, approvals merge, env host, process3-probes-on-biocloudflare, ROOT start) with
  PROCESS's deploy/wire between; token scope and start-vs-bundle decided; the open items. Surfaced on the owner's page.
- `admin-tool-design-30nov.md`: the concrete load-bearing design (function set; the Cloudflare store — one-writer DO,
  idempotency, derived owed acts, the `state.mjs` seam; fail-safe binding; build stages A–D; open items). Grounded in
  `admin-tool-27nov/h-architecture.md` and the prototype (`admin-tool-27nov/prototype/`, 20/20 tests).
- `admin-tool-27nov/`: the whole-design study (parts A–C, synthesis D; 18 items; options 0/T1/T2). Read `state.md` first.
- `admin-tool-architecture-30nov.md`: the architecture finalisation (the five Claude shortcomings; T1 / in-between /
  full-T2 mapping; in-between capable design recommended).
- `cloudflare-account-check-30nov.md`: the account read (`Biocloudflare@…`, paid; ≥8 SQLite DOs, 9 R2 buckets;
  good-citizen footprint; the injected token has broad READ but its Workers/R2 **EDIT (deploy) scope is UNVERIFIED** — the
  "read-scoped" wording was inferred from a subscriptions/D1 auth error, which deploy-capable tokens also lack, so it does
  NOT prove edit is absent). Facts as of 30 Nov; re-read before relying.
- `control-panel-01dec.md`: the owner's widget set for the development **control panel** (the dashboard D1): running/halted,
  status (product, tranche/round, slots, jobs run/left, round purpose, focus), purpose/focus management. The display half rides
  with Stages B/D; the "configure" half (how a page action becomes his authenticated marked word) is a small design piece to
  put to him before any write control is built.
- `merge-gate-uses-source-01dec.md`: a latent service-merge-gate gap — `import`/`reconcile` set module `uses` from the
  entry's ignored field (empty), so the gate found no providers (wrong early merges). Fixed (#37): import/reconcile read real
  direct providers from the tree, reconcile refreshes the list, and a push live-refreshes a module's head uses. Part B
  (head-freshness emit) verify at the trial; transitive-vs-direct over-hold noted (safe).
- `uses-store-targeted-06dec.md`: the uses data is held as one block per module but read by provider; A/B/C put to the
  owner, who chose C (a targeted reference index; PR 674-675). Measured after civicsmith's re-run: correct, but 184 MB of log,
  a whole set re-sent per merge, a ~10.5 s refold; corrections (1)-(3) proposed.

**civicsmith's store: contents, dead data, aging (9 Dec)** — `store-check-09dec.md`: the owner's check, read-only. 2.0 GB,
97 % of the log the uses slices; the uses rows held twice (log and tables, ~790 MB each); no replaced set exists yet, so the
built retirement has not run; ~10 MB of dead record bodies; the log is never pruned, by design. Found: `state export` cannot
page civicsmith's log (HTTP 500 at 1,000). Options 0/A/B/F to him; PROCESS recommends 0 and F. **OPEN: with the owner.**

**The store's paged reads (10 Dec)** — `store-page-reads-10dec.md`: 1.6 billion rows read in a half hour of civicsmith's
notice run, no failure; two paged reads sorted every candidate row on every page. Two indexes and keyset streams; answers
identical; 28.8 M to 0.94 M and 106.9 M to 1.01 M rows a whole read; live, 1.6 billion to 25 M a notice run. **Resolved.**

**A notice's reasons in the store, not in GitHub comments (10 Dec)** — `notice-reasons-store-10dec.md`: the map of every
writer and reader, the store form, the migration, the texts it changes, stages. The write phase's hour is ARCH's 350
comments an hour. Decided 10 Dec; built in store form, reviewed. **OPEN: deploy, measure, civicsmith's migration.**

**A notice recorded long after its merge held jobs never told of it (12 Dec)** — civicsmith ARCH #88: pull request 2367
merged 00:40Z, its notices were recorded 15:39Z, and `notice.arrived` stamped every open job of a told module, also six
opened after that merge (about 240 such cases in the kept history); merge refused them, nothing showed them the notice.
Fixed in the reducer: a job opened after the provider's merge and not carrying the notice is not reached (its runs were on
code holding the merge); a told job so placed leaves its module a change-signal. The anomaly's unheld wait now counts from
when the job was freed (`free_since`, `held_until`). Not fixed: a job told mid-run that re-passes before the run ends.

**The tool's own round entry held a job as a design question (12 Dec)** — civicsmith ARCH #88, machinery-producers 2493:
`next-job` read the store while it held the job blocked on a provider; the store unblocked it at 15:56:04Z and the round
record written at 15:56:18Z still said `blocked` with no `by`, which the store reads as ARCH's own block: held-flaw. Fixed:
the tool marks such an entry as the store's own (`from: 'store'`) and the store does not read a marked entry as ARCH's.

**The store cleanup: from a log to a database (13–14 Dec)** — `store-cleanup-13dec/` (its README lists reports 07 to 19):
the owner's rule of 13 Dec; the inventory, target, review and two requirement sweeps; **report 18 is the plan** (A room and
guard, B the database proper, C uses by key), checked by three workers (report 19). **OPEN: with the owner** — eighteen
conflicts between his own requirements, on his page; nothing is built until his marked decision.

**Building the store and notice design** — `store-build-15dec.md`: the description the owner agreed to on 15 December, his
words, the weight (no design step, the built code audited), the steps of the work.
