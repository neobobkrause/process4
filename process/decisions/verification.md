### Subject: The verification discipline (option B) and the requirements register

**The discipline as it now stands.** Process4 applies its own rigor to itself (design part 6 §7). PROCESS keeps a requirements
register — per area, what the process must guarantee, with each requirement's verification status
(`process/requirements-register.md`, a PROCESS reference read on demand, not one of the governing documents a role follows) —
and verifies each change to Process4 against the relevant requirements on the real paths, not happy-path units, encoding a
requirement as a test wherever one is feasible so a regression is caught in CI rather than by the owner. It is rigor on how
Process4 is developed (the meta-process); it adds no test, gate, review or stop to a product's own development (rule 2). Its
four parts: the register; verify-before-done; a requirement-encoding test where feasible; and a catch-up audit of machinery
already built (`process/research/verification-discipline-02dec.md`).

**Why.** The owner reported catching gaps reactively — too many Process4 requirements (the dashboard, the store, the build plan
of purposes) were not checked as the machinery was built — which erodes the trust needed to run civicsmith, a large,
production-quality product, on Process4. He put four options to himself through PROCESS and chose B: make Process4 verify
itself. The catch-up audit (three workers, PROCESS #46) produced the register and a severity-ranked gap list. PROCESS #47
enacted the first, highest-trust fixes — R4.1 (the dashboard never shows the process working under a stop; deployed and
verified on the live store) and R6.2/R9.1 (ARCH's starting text now names and uses the orphaned build-plan and session-feed
commands, so the owner's purpose plan is settable and the store's roles and anomalies populate) — and folded the discipline and
the register here. The remaining gaps are tracked in the register, each to be corrected as its own change.

**The owner's words.** 2 December 2026, in PROCESS #47's session: "Decision: enact option B". Built as pull request 569 (the
first fixes) and this pull request (the discipline, the register and this entry).
