# The Process4 state service (records store, facet 1)

This is Process4's **operational state store**: a single Cloudflare Worker fronting **one SQLite-backed Durable
Object per product** (one for Process4 itself). It keeps what GitHub cannot — who, when, what is owed, the owner's
words, the charter, session ids — and a mirror of GitHub facts.

## How it works
Each product's Durable Object is a database: its tables are the record, a message changes the rows it names, and nothing
keeps the messages (no log; `process/decisions/store-use.md`). The state (jobs, modules, sessions, the notices not yet dealt
with, ...) is changed by a pure function `(state, message) -> state` (`src/reducer.mjs`) and kept as many small rows
(`src/staterows.mjs`): each entry of a map is its own row, written only when a message changes it, the rest one small core row;
GET `/stats` reports what is kept and written (`state`). The uses are plain rows updated by key (`src/useskeys.mjs`). The views
(`src/views.mjs`) are pure functions of the state and a time; every view takes `now=` (for "how long"). A message sent again
is known by the rows it would change (`repeated`) and changes nothing. The Worker checks a bearer key (SHA-256 against a role:
reader, writer, import) and hands each request to the product's object, which stamps every message with its own clock and
takes each one whole inside a single synchronous transaction, so concurrent writers cannot interleave.

The object also hands out **push leases** (`POST /p/<product>/push-lease`, `{slug}`): GitHub takes about six pushes a
minute to one repository and a push answers with no rate-limit header, so the object, which runs each request alone,
grants at most six in any 63.2 seconds (5.7 a minute, the 95 percent margin) per repository across all the product's machines (`{go: true}`, or `{go: false, retryAt,
waitMs}`). The grants of the last window are kept in their own table and survive a restart.

It counts the product's **content writes** the same way (`POST /p/<product>/write-lease`, `{kind: 'write', role,
session?}`): GitHub takes 500 content-generating requests an hour and 80 a minute from the account as one total, so the
object grants at most 447 in any sliding hour and 71 in any sliding minute (95 percent, less PROCESS's own 28 and 5) across all the product's machines,
recording each grant's role and session (`{go: true}`, or `{go: false, retryAt, waitMs}`). `GET /p/<product>/write-pool`
shows the pool: each window's cap, used and left, and the hour's grants by role and by session. ARCH may hold back up to
half the hour for its own writes (`POST /p/<product>/write-pool/reserve`, `{for: 'arch', count, role: 'arch'}`; default
0): a write of any other role is then refused once the hour reaches 447 less the reserve. The grants of the last hour and the
reserve are kept in their own tables and survive a restart.

## Deploy
Deployed later, and **only on the owner's acts**: which Cloudflare account, the deploy key, and the approvals wording
that lets a session deploy and reach the host are the owner's. Nothing here deploys or reaches any network beyond
localhost. `wrangler.toml` is for `wrangler dev --local` only.

## Good-citizen naming (design 30 Nov, section 3)
The shared account is busy and low-cost, so this service touches none of the existing `bio-*`, `p3dev`, or `agent-*`
resources. Everything it owns is uniquely prefixed: the Worker `p4-state` and the Durable Object class `P4StateProduct`
(binding `P4STATE_PRODUCT`, migration tag `v1`).

## Run the tests locally
The tests run the Worker on `workerd` through Miniflare — no Cloudflare account, no network beyond localhost.

```
cd service
npm install     # miniflare only (pinned)
npm test        # node --test over test/*.test.mjs
```
