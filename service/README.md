# The Process4 store

A product's **store**: a single Cloudflare Worker (`src/store-worker.js`) fronting **one SQLite-backed Durable Object per
product** (`P4Store`, `idFromName(product)`). It holds the tables of the store and notice design of 14 December 2026
(`process/research/to-the-rule-14dec/design-iteration-3.md`, section 2): modules, uses, interface, jobs, notices,
requirements, flaws, merges, the last runs of pull requests that are not a job's, conversion reports, round, purposes,
settings, records, sessions and write leases. A change
replaces the row; the store itself keeps no log, and nothing is folded or kept in memory between requests (the Worker keeps the
platform's per-request logs, as main does, kept since a measured failure of 9 December). What is calculated (a module's state, the
plan, the slots, the frozen frontier, the merge order, what is owed, preflight, the dashboard, the statuses the pacer reads)
is worked out from the rows when it is read and stored nowhere. Process4's own repository has no store.

## How it works
Every route is `/p/<product>/<route>`; `STORE-API.md` lists them. The Worker checks a bearer key (its sha-256 looked up in
the secret `KEYS`: `reader` may only read, `writer` may read and write) and hands the request to the product's object. Each
write is one synchronous transaction: refused, it writes nothing; a repeat changes nothing and says so. The merge step
(`src/store/merge.mjs`) finds who is told from the uses rows (`src/store/told.mjs`, shared with the tool), writes the notice
rows and moves the rows forward one merge at a time. The tool (`tool/lib/store.mjs`) is the only reader and writer.

Source: `src/store-worker.js` (routing, keys, the object), `src/store/schema.mjs` (the tables), `writes.mjs`, `reads.mjs`,
`merge.mjs`, `fill.mjs`, `uses.mjs`, `state.mjs`, `leases.mjs`, `rows.mjs` and `told.mjs` (both pure, shared with the tool).

## Deploy
`wrangler.toml` names the Worker `p4-state`: the new store is deployed under the old store's name, with no second service
(the owner's answer of 15 December 2026 on point 1, "yes, deploy the new store under p4-state"), by PROCESS inside civicsmith's move. Its
Durable Object class is `P4Store` (binding `P4STORE`, migration `v2`); the migrations continue the deployed history, whose `v1`
made the old store's class `P4StateProduct`. The Worker keeps exporting `P4StateProduct` as a stub with no routes, which
nothing binds or routes to, so the old store's objects keep their data until a later deploy of `p4-state`, after the move
and on the owner's instruction, drops it with a `deleted_classes` migration and removes the stub and its `v1` entry. The tool
deletes nothing of the old store. The deploy drops the old store's R2 binding (`P4STATE_R2`), which this Worker does not
have; the bucket `p4-state-store` itself stays until PROCESS deletes it after the move is confirmed, on the owner's marked
instruction of 15 December 2026, "Instruction: PROCESS deletes the Cloudflare bucket p4-state-store after civicsmith's move
is confirmed." (`process/decisions/store-notice-design.md`). The Worker keeps its request logs. A deploy is PROCESS's act under the owner's approvals.

## Run the tests locally
The tests run the Worker on `workerd` through Miniflare (`test/store-local.mjs`): no Cloudflare account, no network beyond
localhost.

```
cd service
npm ci          # miniflare only (pinned)
npm test        # node --test over test/*.test.mjs
```
