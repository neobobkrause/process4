# The notice step redesign: research (13 Dec 2026)

Research by PROCESS #89 and its workers on the owner's request of 13 Dec. A proposal; nothing here is built or decided.

- `00-design.md`: the FIRST draft of the design. The review below overturned three of its claims; the design as it
  stands after the review is on the owner's page "Notice step redesign" (artifact 760d8a1f-5b2d-4140-8841-d8d578651967)
  and summarised under "After the review" here.
- `01-requirements-and-anatomy.md`: every rule that decides who is told, the data model and the pipeline as built.
- `02-measurements.md`: civicsmith's uses data read from the live store (GET only).
- `03-prior-art.md`: how build systems, compilers, code indexes and test selection solve the same problem.
- `04-interface-fingerprints.md`: the interface record as the source of "what changed"; keys; the type check.
- `05-schema.sql`, `05-told.sql`: the store index worker's schema and its two who-is-told statements. Its report was
  returned as text, not a file. Measured in workerd: an ordinary change set 7,895 rows read in 4 ms; the worst case built
  186,045 rows in 177 ms; hot tables 17 MB against 444 MB in the present shape (synthetic copy). An unpinned join scanned
  9.9 million rows: every join must be pinned. A compound SELECT takes at most 5 terms in workerd.

## After the review

An adversarial reviewer (read-only, nothing run) found, and the design now takes:

- The record key "own digest + providers' record digests" is unsound (a provider's record drops a stated `this` and type
  predicates; unowned files are in no key). Use "the files the program read" (04's key choice 1), and measure its hit rate
  on civicsmith's merges before building any cache. Records over 200 KB are never stored; the store keeps 2 a module.
- The telling rules must keep one home, the tool: the SQL port diverged from `notice()` in 13 places on paper (no-uses-set
  branch missing; mocks, order faults and relabels a superset; handle hits and the type-only bit; `through` as an empty
  array; re-run rows; `passedOn` needing routes; places and texts for reasons). The store returns candidates only.
- The merged side is worked out from the code (a job-made record is a trusted input otherwise).
- `p4 merge` already writes the product out twice in store mode (usescmd.mjs sendMergedUses): run the notice there.
- No "held" state for the type check: run it in the existing sweep and ready-answer steps, or drop it (the owner's).
  Checking against declarations under-tells for a const-asserted exported object.
- The owed list stays as the net (a failed post; a merge made on GitHub's side). A conversion's clearing needs merge order.
- The wildcard claim holds on a tranche branch (notice.mjs:1061-1062, :1175-1176, :1202) and not where `mayTell` is null.
- Stage order after the review: (0) 834 and 835 reach civicsmith; (1) stop reading wildcard rows where they tell no
  one, reasons in one request; (2) the notice inside `p4 merge`; (3) the type check off the merge; (4) the before
  record as a cache, if measured worth it; (5) a compact provider-keyed index returning candidates.
- Kill tests first: key hit rate over 100 merges; one timed notify on 831+834; records over 200 KB and the database's
  headroom; the share of told modules that are type-only after 834; the time sendMergedUses adds to merge.

Found on the way: civicsmith's store was 9.33 GB (13 Dec ~01:05Z, `/p/civicsmith/stats`) against a 10 GB limit for one
Durable Object; under investigation.
