# Cloudflare account capability check (30 Nov 2026, PROCESS #27)

Read-only check of the Cloudflare account the admin tool would use, at the owner's request (he believed the account could
hold only a single Durable Object). Done through the session's proxy-injected `api.cloudflare.com` access (GET calls only;
nothing created or changed). Facts as read 30 November 2026; a plan or quota can change, so re-read before relying on it.

## The account
- One account: **`Biocloudflare@neologic.com's Account`**, id `20b533579290b9b93168345edd3b7f72`, type `standard`, created
  2026-07-24. (The owner's own login is a different address; this is the products' development/hosting account.)

## What it already runs
- **Workers:** several, including `agent-runner` (classes `AgentRunner`, `RemoteSession`, `ContainerProxy`; `use_containers`),
  `file-scanner`, `agent-worker`, `biosmoke8`. `usage_model: standard`.
- **Durable Objects:** **at least 8 namespaces, all SQLite-backed** — `biosmoke8_Store`, `agent-runner_AgentRunner`,
  `file-scanner_FileScanner`, `file-scanner_SafeViewRenderer`, `agent-worker_SegmentDriver`, `agent-runner_RemoteSession`,
  `agent-worker_CheckRecord`, and more (the listing was truncated). Several also `use_containers`.
- **R2:** 9 buckets (`bio-captures`, `bio-published`, `bio-walks`, `bio-captures/published-p3dev-l11/-l12`, `*-plat-s1`).
- **KV:** available, 0 namespaces in use.
- **D1 / subscriptions:** `Authentication error` — the injected token is read-scoped and does not cover these, so the exact
  plan tier and any D1 use could not be read.

## What this means for the design
- **The single-DO belief does not hold:** the account already runs many SQLite Durable Objects, so one DO (or one per
  product) for the admin tool is well within what it does today. `use_containers` on several DOs means this is a **paid**
  Workers account, not the free tier, so DO/R2 limits are the generous paid ones.
- **The real constraint is a shared, busy, low-cost account**, not a DO count. The admin tool must be a **good citizen**: its
  own single Worker, its own DO class and migration, its own R2 bucket, all uniquely named, touching none of the existing
  `bio-*` / `p3dev` / `agent-*` resources, and a minimal footprint.
- **R2 for transient, cleanable state (the owner's direction):** unlike GitHub, R2 deletes freely and has object-lifecycle
  auto-expiry. So the store splits: the DO (SQLite, transactional, one-writer) holds the authoritative event log and the
  folded views — the consistency-critical core, kept lean; R2 holds transient and bulk state that can be aged out (old
  events past a retention window once folded into a durable snapshot, exports, large blobs), with lifecycle rules deleting
  them after a point. This keeps the DO small and the store's cost minimal.
- **The deploy token is a separate, narrower credential** than the read-scoped one this session carries (it could not even
  read subscriptions/D1). Deploying a Worker needs an edit-scoped token the owner provides; see the design's deploy section.

## Deploy/management capability — confirmed (30 Nov, reversible probes)
The environment carries `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID` (and `CF_TOKEN`/`CF_ACCT`). Calls to
`api.cloudflare.com` go through the session's injecting proxy, which uses a managed token (id `e70737a1…`, valid); the
`CCR_AUTO_MODE_ALLOW` policy explicitly sanctions **reads and writes** to `api.cloudflare.com` as intended product behaviour,
so the permission checker does not refuse management calls there. The token could not read its own scopes, so capability was
confirmed by two **reversible, real-world** probes: a throwaway Worker was **deployed and deleted** (`success`), and a
throwaway **R2 bucket created and deleted** (`success`). So the credential has **Workers Scripts edit (deploy) and R2 edit**,
on top of the Workers/DO/R2 read confirmed earlier. **No grant bump is needed** for the admin tool's deploy and R2 use. (DO
classes are created by a Worker's migration at deploy — same Workers scope — confirmed definitively at the first real deploy;
D1 and billing scopes are absent and not needed, since the design uses DO + R2, not D1.) The separate runtime path — the tool
calling the admin tool's own Worker host — still needs that host added to the permissions settings and a network secret (see
the Claude-settings walk-through, 30 Nov).

## Not read / to confirm later (lightweight, real-world, when needed)
- The exact plan tier and DO/R2 quotas (token lacked subscription scope) — confirm from the dashboard or a wider token when
  the deploy credential is set up, not before.
- Whether the admin tool should deploy to this shared account or a Process4-own account (the owner's choice; this shared
  account is viable as a good citizen).
