# The Process4 state service (records store, facet 1)

This is Process4's **operational state store**: a single Cloudflare Worker fronting **one SQLite-backed Durable
Object per product** (one for Process4 itself). It keeps what GitHub cannot — who, when, what is owed, the owner's
words, the charter, session ids — and a mirror of GitHub facts.

## How it works
Each product's Durable Object holds an **append-only event log**. The derived state (the merge queue, anomalies, the
next work, owed acts, a role's brief, records) is **folded from that log by a pure reducer** `(state, event) -> state`
(`src/reducer.mjs`); the views (`src/views.mjs`) are pure functions of the folded state and a time. The object keeps
the folded state in memory and as many small rows (`src/staterows.mjs`): each entry of a growing map (jobs, modules,
sessions, the uses index, ...) and of an append-only list is its own row, written only when an event changes it, the rest
one small core row; GET `/stats` reports what is kept and written (`state`). A change to the reducer's meaning bumps
`REDUCER_VERSION`, and the object refolds the whole log on its next start (the schema migration). Every view takes `now=` (for "how long") and
`asof=` (the log folded up to a past time). The Worker checks a bearer key (SHA-256 against a role: reader, writer,
import) and hands each request to the product's object, which stamps every event with its own clock and writes each
one whole inside a single synchronous transaction, so concurrent writers cannot interleave.

The object also hands out **push leases** (`POST /p/<product>/push-lease`, `{slug}`): GitHub takes about six pushes a
minute to one repository and a push answers with no rate-limit header, so the object, which runs each request alone,
grants at most six in any 63.2 seconds (5.7 a minute, the 95 percent margin) per repository across all the product's machines (`{go: true}`, or `{go: false, retryAt,
waitMs}`). The grants are kept in their own table, apart from the event log, and survive a restart.

It counts the product's **content writes** the same way (`POST /p/<product>/write-lease`, `{kind: 'write', role,
session?}`): GitHub takes 500 content-generating requests an hour and 80 a minute from the account as one total, so the
object grants at most 447 in any sliding hour and 71 in any sliding minute (95 percent, less PROCESS's own 28 and 5) across all the product's machines,
recording each grant's role and session (`{go: true}`, or `{go: false, retryAt, waitMs}`). `GET /p/<product>/write-pool`
shows the pool: each window's cap, used and left, and the hour's grants by role and by session. ARCH may hold back up to
half the hour for its own writes (`POST /p/<product>/write-pool/reserve`, `{for: 'arch', count, role: 'arch'}`; default
0): a write of any other role is then refused once the hour reaches 447 less the reserve. Grants and reserve are kept in
their own tables, apart from the event log, and survive a restart.

Ported faithfully from the proven local prototype at
`process/research/admin-tool-27nov/prototype/`; the logic is identical, with Cloudflare resource names made
good-citizen (see below).

## Deploy
Deployed later, and **only on the owner's acts**: which Cloudflare account, the deploy key, and the approvals wording
that lets a session deploy and reach the host are the owner's. Nothing here deploys or reaches any network beyond
localhost. `wrangler.toml` is for `wrangler dev --local` only.

## Good-citizen naming (design 30 Nov, section 3)
The shared account is busy and low-cost, so this service touches none of the existing `bio-*`, `p3dev`, or `agent-*`
resources. Everything it owns is uniquely prefixed: the Worker `p4-state`, the Durable Object class `P4StateProduct`
(binding `P4STATE_PRODUCT`, migration tag `v1`), and the R2 bucket `p4-state-store` (binding `P4STATE_R2`).

## Run the tests locally
The tests run the Worker on `workerd` through Miniflare — no Cloudflare account, no network beyond localhost.

```
cd service
npm install     # miniflare only (pinned)
npm test        # node --test over test/*.test.mjs
```
