### Subject: PROCESS: who starts it and how others find it

**The rule as it now stands.** PROCESS is started and refreshed by **the owner, not by ROOT**: it is the one owner-facing
role, and every refresh happens with him present. At its refresh point PROCESS rewrites its handover record and asks the
coordinator; the coordinator puts the start prompt on the owner's standing page and notifies him; the owner starts the
successor, which starts only from the shared state and the repository, records its liveness and generation in its
`handover-process` record, and announces itself by message to each product's ROOT (design part 4, section 5; part 6,
sections 6–7; part 1, section 3).

The coordinator finds the live PROCESS from its **own product's `roles` record** (`process` field), a local read; it never
reads the process's repository, since a cross-repository read is refused (part 7, section 3). ROOT writes that field from
the message PROCESS sends it on start. PROCESS knows which ROOTs to message from a `products` registry in its
`handover-process` record (each product it serves and that product's ROOT session), seeded by the owner once per product
and kept current because ROOT, on its own start, messages the PROCESS named in `roles.process` its new address. When that
field names a running PROCESS, the coordinator messages it; when it is none, or names a session that no longer answers, the
coordinator surfaces starting PROCESS on the owner's standing page (part 6, sections 6–7; build text 5, sections 2 and 4).
No session writes or reads another repository's state; only cross-repository messages pass.

Why: ROOT's cross-repository session create to start PROCESS was never measured, and the one cross-repository lifecycle act
tried (ROOT archiving PROCESS) was refused twice, while messaging worked; the coordinator's first route, a cross-repository
read of `handover-process`, is refused (HTTP 403). Owner-start was option C of three (A no change; B make the autonomous
path run and measure it once; C owner-start by design). The coordinator's route was option C of five (A no change; B
add_repo push, an over-grant; C messaging registration; D persist the owner's answer; E find PROCESS by its session name).
Researched in `process/research/root-refresh-of-process-failed-again-19nov.md`,
`process/research/process-refresh-cross-repo-19nov.md` and
`process/research/coordinator-cannot-read-process-liveness-20nov.md`.

**The owner's words.** On owner-start: "Decision: option C (for now)" — 19 November 2026 (makes
owner-start the designed path for the PROCESS refresh, superseding decision B's
ROOT-starts-PROCESS mechanism for that one act; "for now" keeps the autonomous path open to
revisit).
On how the coordinator finds PROCESS: "Decision: option C" — 20 November 2026.
