# The Process4 store

A product's **store**: a single Cloudflare Worker (`src/store-worker.js`) fronting **one SQLite-backed Durable Object per
product** (`P4Store`, `idFromName(product)`). It holds the tables of the store and notice design of 14 December 2026
(`process/research/to-the-rule-14dec/design-iteration-3.md`, section 2): modules, uses, interface, jobs, notices,
requirements, flaws, merges, conversion reports, round, purposes, settings, records, sessions and write leases. A change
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
`wrangler.toml` names the Worker `p4-store`, its Durable Object class `P4Store` (binding `P4STORE`, migration `v1`) and
keeps its request logs. A deploy is PROCESS's act under the owner's approvals.

## Run the tests locally
The tests run the Worker on `workerd` through Miniflare (`test/store-local.mjs`): no Cloudflare account, no network beyond
localhost.

```
cd service
npm ci          # miniflare only (pinned)
npm test        # node --test over test/*.test.mjs
```
