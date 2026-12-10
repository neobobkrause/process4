# Map: moving the full notice reasons out of GitHub comments into the state store

Read-only research on `/home/user/process4` at `bc54d7c` (main, 10 Dec 2026). Nothing in the repository was changed.
Every statement not read directly from code or text is marked **(inferred)**.

Two corrections to the brief, found in code:

- **"Chunked sends (4 MB pieces)" is not how sends work.** A send is one event whose body is at most 256 * 1024 characters
  (`service/src/worker.js:17` `MAX_BODY`, checked at `:306`; a request at most ~832 KB, `:22`). Uses sets are sent as
  `uses.slice` events of at most 96 KB of JSON (`service/src/usesrows.mjs:19` `SLICE_MAX`), rows at most 16 KB (`:17`).
  4 MB is the **read** page: `tool/lib/usesread.mjs:112` `USES_PAGE = 4 * 1024 * 1024`.
- **The comment at `tool/lib/jobevents.mjs:424` is stale**: it says a notice not recorded "fails the command before it writes
  anything on GitHub", but `notifyCmd` sends the store events last (`tool/lib/notify.mjs:401-406`, `done()` called at
  `:407/:409/:427`), after the job blocks, notice comments and waiting-work record are written.

## 1. Inventory: writers and readers of the full reasons

A "reason" is one entry of a told module's `uses` (form: `build/05b-pull-request-comments.md`, the job block's bullets).
They are made in memory by `mergeNotices` (`tool/lib/notify.mjs:227-374`; `told.push({module, kind, from, merged, uses})`
at `:344`).

### Writers (all in ARCH's session; none on GitHub Actions)

| What | Where | Notes |
|---|---|---|
| Job block + spilled `process4-job-uses` parts for a told module with an open job | `notify.mjs:156-198` `toOpenJobs` (`jobBlockBodies` `:184`, `writeJobBlock` `:185`, undo `:190`); `noticecomments.mjs:62-86`, `:93-106` | Reasons lose `before`/`after` to fit (`cutReason` `:17`, `fitReason` `:43`), then spill; a single reason too large becomes `whole` (`fitOne` `:49`). So GitHub already holds **shortened** reasons in places. |
| `process4-notice` comments on the merged PR for told modules with no open job | `notify.mjs:411-414` -> `noticecomments.mjs:147-159` `writeNotice`, `:114-135` `noticeParts` | Same cutting. A second run rewrites in place, empties surplus parts. |
| Waiting-work entry `{module, kind:'notice', from, merged}` (no reasons) | `notify.mjs:415-426` via `recordStore` | In the store's `records` table where a store is configured. Older entries may carry `uses` (read as they are, `noticecomments.mjs:168`). |
| Store events `notice.arrived` (items/places capped at 50 each) and `notify.done` | `jobevents.mjs:426-456` (`NOTICE_LIST_CAP` `:426`, `noticeBody` `:427-433`) | Folded at `service/src/reducer.mjs:857-875`; feeds `notice_open`, `told` view (`history.mjs`). Not the full reasons. |
| Job block at `open --module`: copies waiting notices' reasons into `uses` | `commands.mjs:623-630` (`noticeReasons` `:624`, `jobBlockComments` `:627`/`:675-677`, `writeJobBlock` `:630`) | Reads the notice comments, re-cuts, re-spills. |

### Readers of the full reasons

| Reader | Where | Machine | What it needs of a reason |
|---|---|---|---|
| `jobBlockOf` / `spilledIn` (puts parts back as one `uses`; a lost part -> `whole`) | `round.mjs:34-56` | session | carrier only |
| `noticeReasons` (notice comments -> reasons, for `open`) | `noticecomments.mjs:167-175` | session (ARCH) | everything |
| `p4 related <pr>` | `notify.mjs:464-490` (block `:467`, `uses` `:481`) | session (job/ARCH) | `whole`, `noUsesFile`, `item`, `outside`, `orderFault`, `mock`, `module`, `places` (`notice/related.mjs:105-107`, `:211-215`). **Not** `before`/`after`. |
| `p4 test` scope | `testrun.mjs:235-237` -> `scopeForPR` `:67-90` -> `scope.mjs:69-74` `relatedList` | session (job) | same as `related` |
| `printJob` (what `open` prints: the whole block as JSON, which the job session reads) | `commands.mjs:506-514` | session (ARCH prints, job reads; `starting_texts/job.md:3`) | everything, `before`/`after` included: the only reader of the words |
| `toOpenJobs` re-fitting the held reasons when a new notice arrives | `notify.mjs:183-184` (`data.uses`) | session (ARCH) | everything (rewrites them) |
| `uses verify` part (b) | `usesverify.mjs:100`, `:164-167` | session (ARCH) | reasons from `mergeNotices` in memory, never from comments: unaffected |

### Readers of the job block that do NOT read the reasons (checked)

- **The required run on GitHub** (`shims/module-tests.yml:85-117`; `p4.mjs:138-145`; `testrun.mjs:296-311` `verdict`). See section 3.
- `ready`, `merge`, `results`, `close` (`commands.mjs:354-357`, `:704-713`, `:805-810`, `:912-913`, `:1068`): `kind`, `module`, `notice_seq` only (`related: false`).
- `push --notice-nothing` / `close --nothing-to-change` (`commands.mjs:381-396`): `notice_seq` only.
- `notify`'s no-repeats check (`notify.mjs:167`, `:173`): `notices` and `work`.
- `recordOpened` (`commands.mjs:656-670`), `compare.mjs:138/216`, `migrate.mjs:175`, `round.mjs:195`, `notify.mjs:239/277/299`: `kind`, `work`, `meaning`.
- The sim: `tool/test/sim/checks.mjs:104-132` (`notices`), `sim/product.mjs:90/154` (`notice_seq`).

## 2. Proposed store form (all of this section is a proposal, i.e. inferred)

**Unit.** One set per `(merged PR, provider, told module)`: the told module's reasons for that notice, in order, whole
(no `cutReason`, no `whole` for size). It is the same unit whether the module has an open job or not, so cases (a) and (b)
of today's `notify` become one write.

**Events** (the log is the truth; follow `service/src/iface.mjs`, the smaller of the two existing patterns: the body stays in
its event, the fold keeps a small index, a set no longer needed has its bodies retired to stubs, `ifaceRetire` `:47-60`):

- `notice.reasons {pr, provider, module, digest, part, of, count, bytes, text}`: `text` is a piece of the canonical JSON of
  the reasons array. Pieces must be cut so that `JSON.stringify(body).length` stays under `MAX_BODY` (256 K); a single reason
  can hold megabytes (`noticecomments.mjs:40-41`, civicsmith 10 Dec), so cutting by reason, as `uses.slice` cuts by row, is not
  enough. Key `notice.reasons:<pr>:<provider>:<module>:<digest16>:<part>`: a re-run collapses (`worker.js:309-312`); a re-run
  that tells differently is a new set, the newest complete one wins.
- `notice.carried {job, module, notices: [{from, merged}]}` from `open --module` and from `notify` when it adds to an open
  job: tells the store which job answers which set (needed for retirement; the store cannot see job blocks).
- Existing `notice.arrived` / `notify.done` stay as they are.

**Fold index** (small, no text): `s.notice_reasons["<pr>:<provider>:<module>"] = {digest, of, count, bytes, seqs, complete, job, retired}`.
The fold must not read `text`: add `WHEN 'notice.reasons' THEN json_remove(body, '$.text')` to `FOLD_BODY` (`worker.js:71-74`).
Make the index only when the first such event arrives, as iface does (`iface.mjs:11-12`), so an old log folds as before.
No new SQL table is needed: a part is read by `SELECT body FROM events WHERE key = ?` (`key` is `UNIQUE`, `worker.js:114`).

**Write.** `sendReasons(ctx, pr, t)` in the tool, one set per told module, sent with `sendPatiently`
(`stateservice.mjs:107`); in `notifyCmd` **before** any GitHub write, so a pointer never names an absent set. Not recorded
fails the command (decision 6), a re-run sends what is lacking.

**Read.** `GET /notice/reasons?pr=&provider=&module=[&after=<part>][&cap=<bytes>]` -> `{digest, count, bytes, of, parts:[{part,text}], next}`,
bounded as the uses reads are (4 MB pages). Tool side: one function `reasonsOf(ctx, notices, module)` that reads each set,
checks the digest and concatenates in `notices` order. That order is today's `uses` order (`commands.mjs:624-626`,
`notify.mjs:183`).
Callers, each replacing `block.uses`: `relatedCmd` (`notify.mjs:481`), `testCmd` (`testrun.mjs:235-237`), `printJob`
(`commands.mjs:506`). Also `GET /notice/held` (or in `GET /uses`-style `caps`: `notice_reasons: 1`) so the tool knows the
store takes them (pattern: `views.mjs:312` `USES_CAPS`).

**The job block.** Keeps `module`, `work`, `kind`, `meaning`, `notice_seq`, `notices`; each `notices` entry gains a pointer
and counts: `{from, merged, store: true, reasons: <count>, digest}`. No `uses`, no `uses_parts`, no spill, no cut: the block
is always small, so `jobBlockBodies`/`writeJobBlock`'s parts logic is not exercised in store form. The waiting-work entry
gains the same `store: true`. `open --module` then copies pointers and reads no reason.

**Retention.** A set is retired to stubs (index entry keeps counts and digest) when:
1. the job that carries it (`notice.carried`) merges (`job.merged`) or closes with nothing to change (the `job.closed` the
   reducer already treats as answering, `reducer.mjs:816-822`);
2. its module's conversion merges while it waits (today `clearNotices`, `notify.mjs:432-443`): the tool sends a clearing event;
3. a newer complete set for the same key replaces it.
A job closed unmerged without nothing-to-change: keep (see open question 4).

## 3. The required run on GitHub

- The shim reads three comments with the read-only `github.token` and `startswith("<!-- process4-job -->")`
  (`shims/module-tests.yml:93-106`). That match does not take `<!-- process4-job-uses -->` parts, so the spilled parts are
  **already never read** on GitHub's machines.
- The verdict step unsets every token (`:116`) and calls `run verdict` with files; `verdict` calls
  `decideScope(..., related: false)` (`testrun.mjs:297`), which for a told job returns at `scope.mjs:66-68` before
  `relatedList`; `recordNeed`/`recordStands` read only `kind`, `notice_seq` (`testrecord.mjs:29-78`).
- So of the reasons the required run reads **nothing**. It needs `kind`, `module`, `notice_seq` from the block, which stay.
- It does not reach the store: the shim carries no store URL, key or secret (grep of `shims/`: none; permissions
  `contents: read` only, `:19-29`), and `usesOnly` reads git only (`testrun.mjs:30-41`). No credential is needed and none
  should be added. The move does not touch the workflow file.

## 4. Migration from GitHub

**What exists on a product today:**
1. `process4-notice` comments on merged PRs, of which only those a waiting-work `notice` entry still names are live.
2. Open job PRs whose block holds `uses`, some with `process4-job-uses` parts.
3. Reasons already shortened (`cut`) or collapsed (`whole`). The words left out are gone from GitHub; recomputing them is
   not exact after `notify.done`, because the store drops the merge's past sets then (`reducer.mjs:875`, `:1142`) **(inferred:
   so copy what the comments hold, `cut` marks included; do not recompute)**.
4. Merged/closed job PRs' blocks: history only; `notify`'s no-repeats check reads their `notices`/`work`, not `uses`.

**Recommended shape (inferred): self-describing entries, so no product-wide mark and no refusal guard is needed.**
`noticeReasons` already dispatches on the entry (`uses` on the entry, else comments, `noticecomments.mjs:168`); add a third
branch (`store: true` -> store). A block read is: inline `uses` (+ parts) first, then the store sets of the `notices` entries
marked `store`. Old-form blocks and entries stay readable until they drain.

- **Waiting notices (item 1):** `notice migrate`: for each waiting-work `notice` entry without `store`, read
  `noticeReasons` from the comments, send the set (same key rule: idempotent), read it back, compare the JSON, then rewrite
  the entry with `store: true` in one waiting-work rewrite. `notice verify`: every entry marked `store` has a complete set
  whose digest matches, and (while comments exist) equals `noticeReasons` from GitHub; the other way, every live notice
  comment's users are either in the store or no longer waiting.
- **Open jobs (item 2):** two choices. (A) drain: leave their blocks; they are read in the old form until the job ends; a
  notice arriving later is added as a pointer beside the inline `uses`. (B) copy: the block's flat `uses` cannot be split by
  notice where one provider told twice (a reason names the provider, `module`, not the merged PR), so a copy needs one legacy
  set keyed by the job PR. (A) needs no extra store form and no quiet time for jobs; (B) reaches "store is the one source"
  sooner. Owner's choice (open question 1).
- **Old comments:** left in place, not emptied: they are the check's other side and the way back. Emptying is a later,
  separate act (GitHub deletes poorly; `process/decisions/admin-tool.md`).
- **What must be quiet:** only ARCH's `notify` and `open --module` (the two writers), for the minutes `notice migrate` and
  `notice verify` run; with (A), job sessions need not stop. With (B), also no `test`/`related` on the job being copied.
- **Way back:** keep `noticecomments.mjs`; `notice export <pr>` writes a set back as comments with the existing
  `writeNotice` / `jobBlockBodies`, and removes the `store` marks. Until stage 3, un-marked entries simply keep working.

**Does the tool's own test suite or sim depend on a no-store path? Yes.** Most unit tests run on the GitHub fake with no
state service: `tool/test/notify.test.mjs` (51 tests; only `:177-191` configure a store), `commands.test.mjs:264-265`,
`:816-846`, `large-kinds.test.mjs:106`, plus `related`/`scope`/`testrun` tests that pass `jobBlock.uses` directly. The sim
runs **with** a store (`sim/world.mjs:61`, `sim/store.mjs:104-125` mirrors the routes) and reads only `notices`/`notice_seq`.
`round.mjs:7-8` and `unmigrated.mjs:5` still state the GitHub backend as a kept path. So either the comment path stays as the
no-store path (cheapest; also the way back), or ~60 tests are re-based on a store fake.

## 5. Texts that state the current form (owner's marked decision needed), and tests

Build texts (in `build/`, changed only by his marked decision at PROCESS):
- `build/05b-pull-request-comments.md` section 5: the job block example and bullets (`uses`, "stays under 60,000 characters
  ... spill into `process4-job-uses`"), and the last paragraph, "The notice comments, `<!-- process4-notice -->`".
- `build/01b-the-commands.md` command 11: "A told user with an open job" (reasons to its `uses`, 60,000 characters) and
  "A told user with no open job" (notice comments); command 3 (`open`, line 15); the one-line list at 33 if `notice
  migrate`/`verify` are added (as 59 was).
- `build/05-the-records-and-following.md` section 2, "Waiting work" (line 75): "A notice's uses are not kept here but in the
  notice comments on the merged provider's pull request".
- `build/05c-the-means.md` section 7: "from the places the job block's `uses` names".
- `build/README.md:92`, `build/02-the-forms.md:28` and `:121` (they name the comments; wording may stand).
- `build/04-the-trial.md:94` ("it is added to the job block").
Design:
- `design/02-modules-jobs-tests-and-the-notice.md` section 7, line 103 ("gets the notice at once, in the job's record of
  its work"): generic, probably stands **(inferred)**. `design/02e-notice-internals.md`: states nothing about where reasons
  are kept; no change.
Starting texts:
- `starting_texts/job.md:3` ("The job block there holds ... the uses a notice carries: `p4 open` prints it") and `:22` ("is
  added to your job block"); `starting_texts/00-index.md:19`. They stay true if `open` still prints the reasons.
Decision record: a new entry beside `process/decisions/uses-records.md`.

Tests to change or add:
- Tool: `notify.test.mjs` (store-form cases: one set per told module, order of writes, re-run, a job merged meanwhile),
  `commands.test.mjs` (`open --module` with pointers; `printJob`), `large-kinds.test.mjs` (megabyte reason sent whole),
  `related.test.mjs`/`scope.test.mjs`/`testrun.test.mjs` (reasons from the store), `jobevents.test.mjs`, a new
  `noticestore.test.mjs`, `usesservice.mjs`-style fake route; `p4.test.mjs` (help), `entry-guard` if commands are added.
- Service: new `service/test/noticereasons.test.mjs` (validate, fold index, read pages, retire, refold gives the same
  index), `service.test.mjs` (route, 413), `usescompat`/`compat-civicsmith` (an old log folds unchanged).
- Sim: `sim/store.mjs` (new GET route), `sim/checks.mjs` unaffected unless `notices` entries' extra fields are compared.

## 6. Size, risk, stages

**Size (inferred, rough):** about 20 files, 1,200 to 1,600 lines with tests.
- Service ~450: `src/noticereasons.mjs` new (~150), `reducer.mjs` (+~40: kinds list `:163`, validate `:517`, cases),
  `worker.js` (+~20: `FOLD_BODY`, route, retire), `views.mjs` caps (+2), tests (~250).
- Tool ~650: `lib/noticestore.mjs` new (~180), `notify.mjs` (~50), `commands.mjs` (~50), `noticecomments.mjs` (~15),
  `testrun.mjs`/`scope.mjs` (~15), `sim/store.mjs` (~10), tests (~350).
- Migration ~350: `notice migrate`/`verify`/`export` (~200), `p4.mjs` help and lists (~15), tests (~150).
- Texts: about 8 passages, after his decision.

**Risky parts:**
1. **A tool that cannot read the pointer runs too few tests, silently.** A told job's block without `uses` gives
   `relatedList` no reason (`scope.mjs:74` `jobBlock.uses || []`), so only changed lines pick tests. An older pinned tool on
   a job branch would do exactly that. Guard **(inferred)**: the store-form block carries one inline reason
   `{module, whole: "the reasons are in the store"}` that an old tool reads as "whole module" (`related.mjs:106`) and the new
   tool drops; or gate store-form writes on the product's pinned version.
2. **What the job session sees.** `printJob` prints the whole block (`commands.mjs:510`). Whole reasons can be megabytes;
   printing them floods the job's context. Today the 60 K comment limit bounds it by accident. A print bound and a reader
   for one reason's words are needed (open question 2).
3. **Store size and the fold.** The log is ~900 MB on civicsmith (`worker.js:504-505`); megabyte sets add to it until
   retired. A reducer version bump refolds the whole log (`usestable.mjs:15-16`); adding the kind as iface did may avoid a
   bump **(inferred; must be checked against how `REDUCER_VERSION` 19 handled `iface.record`)**. The Worker must be deployed
   before any tool sends the kind (`validate` refuses unknown kinds, `worker.js:302`).
4. **Write order in `notify`:** reasons to the store first, then blocks, then waiting work, then `notice.arrived`/`notify.done`.
5. **Retirement needs `notice.carried`;** a wrong retirement loses a live notice's reasons. Fail-safe: a pointer whose set is
   retired or missing reads as `whole` (as a lost part does today, `round.mjs:53`).

**Stages, each safe alone:**
- Stage 0 (service only): the kind, index, read route, caps, retire function not yet called; tests; deploy. No tool sends it.
- Stage 1a (tool, write-also): `notify` also sends each told module's whole set; nothing reads it. Comments unchanged.
- Stage 1b (tool, store form): with caps present, `notify`/`open` write pointers, no `uses`, no notice comments; readers take
  inline `uses` then store sets. Old-form blocks and entries still read. Needs the owner's decision (texts) and risk 1's guard.
- Stage 2: `notice migrate` / `notice verify` / `notice export`; retirement switched on once `notice.carried` has been sent
  for every live set.
- Stage 3: once no entry or open block is in the old form on any product, remove the comment readers for store products
  (or keep them as the no-store path).

**Within about two hours:** stage 0 with tests, and stage 1a (the send, behind caps) with a test. Possibly not the deploy
and a civicsmith check within the same two hours. **Not within two hours:** stage 1b (touches three readers, `open`,
`notify`, the sim store, ~60 tests' assumptions, and needs his decision first), stage 2, stage 3, the text changes.

## 7. Open questions not settled by the code

1. Open jobs at cutover: drain in the old form (A) or copy to a job-keyed legacy set (B)?
2. What does a job session read of a reason: all words always (megabytes possible), or a bounded print with a command for
   the full `before`/`after`? This changes `starting_texts/job.md:3`.
3. Is the no-store (GitHub backend) path kept? The tool's unit tests and the way back rest on it today.
4. A job closed unmerged without nothing-to-change: `notify`'s no-repeats check treats the closed block as holding the
   notice (`notify.mjs:173-177`), so the notice is not re-placed by a re-run. Is that intended, and when do its reasons retire?
5. Do all open job sessions run the product's newest pinned tool, or can a job run an older one (risk 1)? `advanceOntoBase`
   (`commands.mjs:516-527`) says a restart brings the new version; a job not restarted since is not covered.
6. Does adding the kind need a `REDUCER_VERSION` bump (a full refold on civicsmith)?
7. Should `notice.arrived`'s 50-item cap stay, now that the full set sits beside it, or should the `told` view read counts
   from the set's index?
8. R2 is bound (`service/wrangler.toml:25-29`) but nothing in `worker.js` uses it; retired sets could go there rather than
   be stubbed. Not designed.
9. The brief's "4 MB pieces" for sends was not found; if a newer branch changes `MAX_BODY`, the piece size here follows it.
