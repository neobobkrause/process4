# 03 - Prior art: how the best systems decide "who must be told" after a change

Written 13 Dec 2026 by a research worker (DBA / build-systems background). No repository was read or touched.

Sourcing legend used throughout:

- **[V]** = confirmed in this session by fetching or searching the cited page (URL in section 9).
- **[M]** = from memory of the system's documentation, papers or source. Believed correct, not re-checked today. Anything marked [M] that the design comes to depend on should be re-checked against the cited primary source first.

Contents

1. The problem restated in build-system terms
2. Survey (A build systems, B interface-hash compile avoidance, C TypeScript, D incremental computation, E code-intelligence indexes, F test selection, G contracts and database dependency tracking, H subscription matching)
3. Comparison table
4. The principles the best systems share
5. Mapping each principle onto our problem (including the wildcard problem and the type-only-change question)
6. Anti-patterns these systems learned to avoid
7. What the survey implies for cost: a back-of-envelope
8. Open questions the survey cannot settle
9. Sources

---

## 1. The problem restated in build-system terms

| Our term | Build-system term |
|---|---|
| module (about 200, fixed order) | target / compilation unit / package |
| public interface: items, kinds, members | ABI / interface / export data / `.d.ts` / `.cmi` |
| a merge of one module into the tranche | a change to one input key |
| "uses" record row (user, provider, item, member, how, places) | a recorded dependency edge, with a use-kind and a payload |
| wildcard row (place names no module) | a dynamic / unresolved dependency |
| "which modules must re-run tests" | invalidation / dirtying / "affected" set |
| "type-check told users against new types" | the re-execution step that may end in early cutoff |
| reason (item, lines) | provenance / explanation of the invalidation |

Today's run is what the literature calls a **from-scratch re-derivation per change**: it rebuilds both sides of the diff (two checkouts, two compiler programs) to rediscover facts that were already known when each side was built. Every fast system surveyed below does the opposite: each producer and each consumer **publishes small facts once, when it is built**, and the per-change step is a **set lookup over those facts**.

Two different questions hide inside "must re-run tests". The systems below keep them strictly apart, and so should we:

- **Q-type:** did something the consumer relies on change *shape*, so the consumer might no longer type-check?
- **Q-behaviour:** did something the consumer calls change *behaviour* with the same shape, so the consumer's tests might now fail although it still compiles?

Interface hashing (section B) answers only Q-type. Test selection (section F) is about Q-behaviour. A design that uses an interface fingerprint alone to decide who re-tests is unsound for Q-behaviour; a design that uses file-level reachability alone is sound for both but imprecise.

---

## 2. Survey

Each entry gives: mechanism; key and data structure; when computed; invalidation rule; cost; what transfers.

### A. Build systems

#### A1. "Build Systems à la Carte" (Mokhov, Mitchell, Peyton Jones; ICFP 2018, JFP 2020) - the taxonomy [V for the classification, M for detail]

The paper splits a build system into a *scheduler* and a *rebuilder*. The rebuilder decides whether a key is out of date, and there are four kinds:

- **Dirty bit** (Make via mtimes, Excel): no memory of *what* changed. No early cutoff.
- **Verifying trace (VT)** (Shake, Ninja): for each key store `(hash of result, [(dependency key, hash of that dependency when I was last built)])`. A key is up to date iff every recorded dependency hash still equals the current one. Storage is hashes only.
- **Constructive trace (CT)** (Bazel, CloudBuild, Cloud Shake): the same, plus the result itself stored under the trace, so a result can be *fetched* rather than rebuilt, across machines.
- **Deep constructive trace (DCT)** (Nix, Buck): the trace records only the hashes of the *terminal inputs*, not of the intermediate keys. Simple, but loses early cutoff: an intermediate that is rebuilt to an identical result still forces everything above it.

**Early cutoff**: if a key is rebuilt and its new result hash equals the old one, its dependents are not rebuilt. VT and CT support it; dirty bits and DCT do not.

**Transfer.** Our "uses" record is half of a verifying trace: it lists the dependency keys but not *the hash of each dependency as the consumer last saw it*. Adding that hash turns the question "who must be told about this merge?" (an event, which can be missed or double-counted) into "which consumers hold a recorded hash that differs from the current one?" (a state comparison, which cannot be missed and is idempotent).

#### A2. Shake - early cutoff in its simplest form [M]

Per key, Shake's database stores: result hash, `built` step, `changed` step, and the ordered dependency list. A key is re-run if any dependency's `changed` step is later than the key's `built` step. If the re-run produces an equal result, `changed` is left alone, so nothing above re-runs. Dependencies are *dynamic* (monadic): they are whatever the rule actually asked for last time, recorded in order, and re-checked in that order.

**Transfer.** Dependencies are captured by observing what the consumer's build actually asked for, not by a separate analysis pass; and "changed" is a property of the *value*, not of the fact that the producer ran.

#### A3. Bazel / Skyframe - change pruning and content digests [M]

- Skyframe is a memoising graph of `SkyKey -> SkyValue`. On a change, the changed leaves are marked changed and their transitive reverse dependencies are marked *dirty* (cheap, bottom-up, no evaluation).
- A dirty node is not re-evaluated at once. Its direct dependencies are checked first, in the order they were requested. If none of them ended up with a different value, the node is marked clean without running. If the node does re-run and its value equals the old one, its parents are not re-run. Bazel calls this **change pruning**; it is early cutoff.
- Actions are keyed by a digest of (command line, environment, digests of every input file). Outputs live in a content-addressed store. A remote cache hit is a constructive trace lookup.
- Undeclared dependencies are not tolerated: sandboxing makes an undeclared read fail. Dynamic discovery is allowed only in controlled forms (C++ `.d` include scanning, "unused inputs" lists, tree artifacts).
- Cost per change: dirtying is proportional to the reverse transitive closure in node count; evaluation is proportional to the nodes whose inputs really changed.

**Transfer.** (1) Reverse edges are stored, so dirtying is a walk, not a search. (2) Unknown dependencies are made impossible rather than modelled. (3) The digest of an input is a function of its bytes only, so two builders that never spoke agree on it.

#### A4. Buck2 / DICE [M]

DICE is Buck2's incremental computation engine: keys, values, a global version counter, per-key "verified at" and "changed at" versions, and early cutoff by value equality. Its contribution over Skyframe is **projection keys**: a cheap, synchronous derived key that extracts one field from a large value. Dependents depend on the projection, so a change to a large value (a parsed `BUCK` file) that does not change the projected field (one target's attributes) does not invalidate them.

**Transfer.** The projection key is the general form of "depend on one item of a module's interface, not on the whole interface". The interface manifest is the large value; each item fingerprint is a projection.

#### A5. Pants v2 [M]

A Rust engine memoises rule invocations much like Skyframe. Distinctive: **dependency inference** - file-level dependencies are computed by parsing imports, not declared by hand - and `--changed-since=<ref> --changed-dependents=transitive` computes the affected set from a `git diff` plus the inferred file graph. Imports it cannot resolve are reported (configurable as warning or error) rather than silently dropped.

**Transfer.** Inference from source at file granularity is fast enough to run on every invocation when the per-file result is cached by file content hash. An unresolvable import is a *diagnostic*, not a row in the graph.

#### A6. Nix [M, the early-cutoff point V via the Guix thread and the paper's classification]

Classic Nix derivations are **input-addressed**: the output path is a hash of all inputs, transitively. This is a deep constructive trace; there is no early cutoff, so a comment change in a low-level package rebuilds the world. **Content-addressed derivations** (experimental, RFC 62) address an output by its own content, which restores early cutoff.

**Transfer.** A deep (Merkle, transitive) hash is the wrong key for invalidation. It changes whenever anything below changes, relevant or not, and it has to be recomputed whenever anything below changes. A fingerprint should be *shallow* (a function of the unit's own content) with dependencies kept as explicit edges.

### B. Compile avoidance by interface hash

#### B1. Bazel ijar, header jars, Turbine [M]

`ijar` rewrites a class jar into an *interface jar*: method bodies, private members and debug information are removed. Downstream `javac` actions take the interface jars as inputs, so a body-only change leaves the downstream action's key unchanged and it is a cache hit. **Turbine** produces the header jar directly from source, without a full compile, so downstream compiles can start before the upstream finishes and the interface does not depend on compiler internals.

Important limit: **tests still re-run.** The test action's runtime classpath is the full jars, so every transitive dependent's tests are re-executed after a body change. ijar answers Q-type only.

**Transfer.** The interface artefact is produced by the *producer's* build as a first-class output, in a normalised form with everything irrelevant to consumers stripped; and it can be produced by a much cheaper tool than the full compiler when declarations are explicit.

#### B2. Gradle compile avoidance, incremental Java compilation, annotation processors [M]

- Compile avoidance: the classpath is "snapshotted" by ABI (public and protected signatures; bodies, private members and resource changes ignored). Equal ABI snapshot means the consumer compile task is up to date.
- Incremental compilation inside a task: a class-level dependency graph from bytecode analysis. A changed class recompiles its dependents, transitively through classes whose own ABI changes.
- Constants were the long-standing hole: `static final` values are inlined by `javac`, leaving no bytecode reference, so for years any constant change forced full recompilation. Later versions record constant *usage* with a compiler plugin.
- **Incremental annotation processing** requires each processor to *declare* its category: **isolating** (each generated file derives from exactly one source element; reprocess only that) or **aggregating** (output may depend on any annotated element; always reprocess all). Undeclared processors disable incrementality.

**Transfer.** (1) Values that are copied into the consumer at build time (constants, inlined bodies) are part of the interface fingerprint, not of the implementation. (2) The isolating/aggregating split is a clean pattern for dynamic dependencies: the dependent *declares a class* of dependency, and the coarse class costs one edge.

#### B3. Kotlin classpath snapshot and lookup tracking [V for the design, M for granularity names]

- Since Kotlin 1.7 (default in 1.8.20) each dependency module's classes are **snapshotted**: a hash per class, and for modules that change often a hash per class *member*. The previous and current snapshots are diffed to give a list of changed ABI elements. Kotlin could not reuse Gradle's ABI notion because Kotlin's ABI includes the bodies of `inline` functions [V].
- The snapshot is then **shrunk** to the parts actually used by the consumer's last compilation [V].
- On the consumer side the compiler records **lookups**: every time name resolution asks "name N in scope S", the pair `(S, N)` is recorded against the file being compiled, including lookups that found nothing. The store is an inverted index `(scope, name) -> files`. A changed element `(S, N)` dirties exactly those files [M].

**Transfer.** The consumer's edge is recorded by the compiler's own name resolution as `(scope, name)` pairs, *including failed lookups* - which is how "a new member now shadows something" is caught. Granularity is chosen per provider: fine for volatile first-party modules, coarse for stable third-party ones.

#### B4. Zinc (Scala/sbt) name hashing - the closest analogue [V]

- Producer side: after compiling, Zinc extracts each source's API and groups definitions into **buckets by simple name**; each bucket gets one hash (`nameHashes`). Nested definitions hash into the bucket of their own name, not their parent's.
- Consumer side: each source records `usedNames` (the simple names it mentions) and its dependency edges on other sources/classes.
- **Invalidation rule:** after recompiling a changed source, compare its name hashes before and after. For each name whose hash changed, invalidate those dependents that *mention that name*. Adding `xyz` to `A` does not recompile `B` if `B` never mentions `xyz`.
- **Two edge kinds with different rules.** *Member-reference* dependencies are filtered by used names. *Inheritance* dependencies are "never marked as irrelevant": any API change in a parent invalidates the child, because a subclass's meaning depends on the whole parent (overriding, linearisation, abstract members).
- Zinc 1.0 moved the edges from source files to classes ("class-based name hashing"), reported as up to 7x fewer recompilations on one example [V, Scala blog].
- Use scopes [M]: a used name carries a scope - default, *implicit* (a change to any implicit of that name matters), and *pattern-match target* (the user matches on a sealed type, so a change to the set of children matters although the user names none of them).
- Macros [M]: a macro's clients are invalidated when anything the macro implementation depends on changes; the expansion is opaque, so the edge is coarse.
- The stated goal is "a conservative approximation": names, not resolved symbols. It can over-invalidate (same name, unrelated definition) but is designed not to under-invalidate.

**Transfer.** This is nearly our design problem in miniature:

1. the unit of change is *(provider, name)*, hashed at producer build;
2. the consumer records a *set of names*, not places;
3. the join is `changed names of P` intersect `used names of U`, restricted to U that depend on P;
4. some *kinds of use* (inheritance, pattern matching on a sealed family, implicits) depend on more than the named member and get a coarser rule;
5. name-only matching is what a wildcard row is - and Zinc bounds its cost by restricting it to providers the consumer actually depends on.

#### B5. Rust incremental compilation - query fingerprints, red-green [V]

- Every query result has a **fingerprint** (stable hash). The previous session's dependency graph (`reads(Q)` for each query Q) is loaded.
- `try-mark-green(Q)`: visit each node in `reads(Q)` *in the original order*; if all are green, Q is green without running. If any is red, re-execute Q, hash the result, and if the hash is unchanged mark Q **green** anyway. That last step is early cutoff.
- Granularity is the query key, typically a definition: `type_of(def)`, `fn_sig(def)`, `typeck(body)`. A function's signature and its body are separate nodes, so a body edit leaves callers green [M].
- Hashes are made **position-independent**: spans are hashed relative to the enclosing item, so inserting a line above a function does not change every fingerprint below it [M].

**Transfer.** Signature and body are separate keys per definition. Fingerprints must not include line numbers; line numbers are payload carried alongside.

#### B6. Swift - fine-grained dependencies in `.swiftdeps` [V for node shape, M for kinds and history]

- Each compiled file emits a small graph. A node key is `(kind, aspect, context, name)` with an optional **fingerprint**. `aspect` is `interface` or `implementation` [V].
- Kinds [M]: `topLevel` (a top-level name), `nominal` (a type), `member` (type + member name), **`potentialMember`** (type, *any* member), **`dynamicLookup`** (a member name with *no* type, for `AnyObject` dispatch), `externalDepend` (another module's file), `sourceFileProvide` (the file as a whole).
- A file both *provides* nodes (with fingerprints) and *depends on* nodes (`defsIDependUpon` [V]). The driver merges all files' graphs into one module graph with reverse edges. After a file is recompiled, the driver compares provided fingerprints with the previous ones and schedules the files that depend on a changed node; the wave continues only through files whose own *interface* nodes changed.
- An edge from a use inside a function body goes to the user's *implementation* aspect and so does not cascade to the user's own dependents; a use in a signature goes to the *interface* aspect and does (formerly "non-cascading" versus "cascading") [M].
- **Type-body fingerprints** [M]: a hash of a type's member declarations, so editing a function body in a file does not look like a change to the types the file declares.

**Transfer.** Swift has exactly three precision levels for a member dependency, and they map one-to-one onto our rows:

| Swift kind | Meaning | Our row |
|---|---|---|
| `member (T, m)` | uses member m of T | provider + item + member |
| `potentialMember (T)` | sensitive to any member of T being added/removed | provider + item, whole-shape use |
| `dynamicLookup (m)` | uses a member named m on something untyped | wildcard row: member name only |

The wildcard is a **key in its own small index (name -> files)**, one node per (file, name), not a row per place.

#### B7. OCaml `.cmi` digests [M]

A compiled interface `.cmi` carries a digest of the interface. Every `.cmo`/`.cmx` records the digests of the interfaces it was compiled against; the linker refuses to combine units whose recorded digests disagree ("inconsistent assumptions over interface"). With an explicit `.mli`, an implementation change leaves the `.cmi` untouched and dependents are not rebuilt. Exception: the native compiler reads `.cmx` for cross-module inlining, which makes dependents depend on the *implementation*; `-opaque` turns that off to restore separation.

**Transfer.** (1) The consumer stores the digest it was built against, and a mismatch is detected mechanically later - a verifying trace used as a safety net. (2) Any optimisation that copies implementation into consumers silently widens the interface; you either hash it or forbid it.

#### B8. Go export data and the build cache [M]

Compiling a package writes **export data** (the type information importers need). Importers read only export data, never source. The build cache keys each compile by an *action ID* that includes the content IDs of the dependencies' export data, so an upstream change that leaves export data byte-identical is a cache hit downstream. Go's rule that a package is one flat namespace, with no cyclic imports, keeps this simple.

**Transfer.** Same as ijar, with the interface artefact produced by the compiler itself.

#### B9. C++ modules (BMI) [M]

A built module interface is a serialised AST. It tends to change on nearly any edit of the interface unit, including ones that are not semantically visible, so naive use gives little cutoff. Two repairs: build tools re-stat or hash the BMI and stop if it is byte-identical; and compilers have added "reduced" BMIs that leave out non-inline function bodies and other non-interface content.

**Transfer.** An interface artefact that was designed for *loading speed* makes a poor fingerprint. The fingerprint needs a *normal form* designed for stability.

### C. TypeScript

#### C1. `tsc --incremental` and the builder state [V for fields and the rule; M for detail]

`.tsbuildinfo` stores, per file: `version` (hash of the file text), `signature` (hash of the file's emitted declaration text - its "shape"), `affectsGlobalScope`, and a `referencedMap` of file-to-file references [V]. The rule [V]: *if the signature of a file has not changed, its consumers do not need to be re-checked.*

Detail [M]:

- When a file's `version` changes, the builder computes its new `.d.ts` text and hashes it. If the signature is unchanged: only that file is re-checked. If changed: all files that reference it are affected, transitively through files that re-export it (`exportedModulesMap` was the structure that tracked re-export reach; later 5.x releases simplified it away).
- A file with `affectsGlobalScope` (a script, or one with `declare global` / module augmentation) invalidates **every** file when its signature changes. That is TypeScript's own answer to an unbounded dependency: one coarse flag per file, not per-use tracking.
- When no declaration text can be produced for a file, the builder falls back to using the file's `version` as its signature - i.e. any change counts as a shape change. Conservative, single coarse edge.
- Granularity is the **file**. A change to one exported item's type changes the whole file's signature and re-checks every importer, whether or not it uses that item. tsc has no per-symbol dependency tracking.

#### C2. Project references and `tsc -b` [M]

Each referenced project emits `.d.ts`; downstream projects type-check against the `.d.ts`, never against upstream source. `tsc -b` decides whether a downstream project needs rebuilding by comparing against the upstream's outputs; the build info records the newest *changed* declaration file, so an upstream rebuild that changed no `.d.ts` only bumps timestamps downstream instead of re-checking. It is ijar for TypeScript, at project granularity.

#### C3. `isolatedDeclarations` (TS 5.5) [M]

With this option, every export must carry enough explicit annotation that its declaration can be generated from that file's syntax alone, with no type checker and no other files. Purpose: `.d.ts` emit becomes a fast, parallelisable, per-file transform that other tools (swc, oxc, esbuild-style) can do. It is the TypeScript equivalent of Turbine.

**Transfer - probably the single highest-leverage idea for our setting.** If every public item of a module has an explicit JSDoc signature, the module's interface manifest is a function of the module's own text, computable by a parser in milliseconds, with no whole-product program. Where an item's type is *inferred* from its body or from another module, its shape is not known without the checker; the tsc fallback applies (treat the body hash as the shape hash, and record an edge to whatever it references).

#### C4. API Extractor and API report files [M]

API Extractor walks the entry point's exports and writes a normalised **API report** (`<pkg>.api.md`) which is committed. CI fails if the regenerated report differs from the committed one, so every interface change is a visible, reviewed diff. It also trims by release tag (`@public`, `@beta`, `@internal`).

**Transfer.** The interface manifest as a committed, diffable, normalised text artefact per module - the diff *is* the change notice, and review of it is free.

#### C5. The native compiler ("tsgo") [M, status not re-checked]

Microsoft announced in 2025 a native (Go) port of the compiler with roughly tenfold faster type-checking. It changes the constant factor of the *verification* step (re-checking a told consumer), not the structure of the problem. Whether its incremental and build-mode behaviour matches the JS compiler's in every respect should be checked against the current release before relying on it.

### D. Incremental computation frameworks

#### D1. Salsa (rust-analyzer) [M]

Inputs and derived queries; a global *revision*; each memo has `changed_at` and `verified_at`. Validation is red-green as in rustc, with **backdating** (re-computed equal value keeps its old `changed_at`: early cutoff). **Durability**: inputs are tagged low/medium/high; a query that depended only on high-durability inputs is skipped wholesale when only low-durability inputs changed - a one-integer shortcut that avoids walking the graph for library code. rust-analyzer's architecture rule: parsing and the "item tree" (signatures without bodies) are separate queries so that typing inside a function body never invalidates anything outside that function.

**Transfer.** A firewall layer: derive, per module, a small value that contains only what other modules can see, and let all cross-module dependencies go through it.

#### D2. Adapton [M]

Demand-driven incremental computation: a change *dirties* reverse edges eagerly (cheap), and recomputation happens lazily, on demand, cleaning as it goes. **Transfer.** Dirtying and re-verification are separate phases with very different costs; the split-second answer is the dirtying phase.

#### D3. Differential dataflow, Materialize, Noria [M]

A view is a dataflow of operators over collections of `(record, time, +/-count)`. Joins keep **arrangements** (indexes on the join key) of both inputs; an input delta is joined against the other side's arrangement, so the work is proportional to the size of the *change* and of its matches, not of the tables. Noria adds *partial* state: only keys that are read are materialised, others are filled by "upqueries" on demand.

**Transfer.** Our answer is literally an incrementally maintained join:

```
told(user, provider, item, member) :=
    changed(provider, item, member)  JOIN  uses(user, provider, item, member)
```

`changed` is the delta (tens of rows per merge); `uses` is arranged (indexed) by `(provider, item, member)`. The cost of the join is the number of matches.

#### D4. Datalog for code: Glean, CodeQL, Soufflé [M]

- **Glean** (Meta): typed facts of predicates defined in a schema, stored in RocksDB, queried in Angle. Facts are deduplicated by key. Incrementality is by **stacked databases**: a small database of facts for the changed files is layered over the base, with the base's facts for those files hidden. "Derived predicates" precompute reverse indexes (for example find-references).
- **CodeQL**: an extractor writes a relational snapshot of the code; QL (Datalog with objects) is evaluated bottom-up over it. Historically batch: a database per commit.
- **Soufflé**: Datalog compiled to C++, semi-naive evaluation; incremental variants exist in research.

**Transfer.** Uses records are *facts*; the reverse index is a *derived predicate*; a merge replaces one unit's facts (stacking) rather than regenerating the database. Batch Datalog over a full snapshot is the shape of today's slow run.

### E. Code-intelligence indexes with reverse references

#### E1. Kythe [M]

Nodes are named by a **VName**: `(corpus, root, path, language, signature)`. An indexer run per compilation unit emits edges such as `defines/binding`, `ref`, `ref/call` from *anchors* (file + span) to semantic nodes. Because VNames are deterministic, independently indexed units agree on the node for a shared symbol with no coordination. A post-processing pipeline builds serving tables keyed by node ticket holding pre-joined, paged cross-references.

#### E2. LSIF and SCIP (Sourcegraph) [M]

- LSIF: a graph dump per index; cross-repository linking via **monikers** `(scheme, identifier, kind = import | export | local)`.
- SCIP: a Protobuf of documents, each with *occurrences* `(range, symbol, role bits)`. A **symbol** is a structured string: `<scheme> <manager> <package> <version> <descriptor...>`, where descriptor suffixes encode the kind (`/` namespace, `#` type, `.` term, `().` method, and so on). Symbols that cannot be seen outside a file are `local N` and never enter the global index.
- "Who references X" = look up the symbol string in an inverted index of occurrences. Uploads are per repository and per commit; newer commits are served by nearest-indexed-commit plus position adjustment through diffs.

#### E3. Glean - see D4.

**Transfer from E.** (1) A symbol key is a **stable, human-readable, deterministic string** built from (module, item path, member), never a compiler-internal id. Two jobs on two branches produce the same key for the same thing. (2) Occurrence places are stored *under* the key as payload; the index over keys is small and the places are fetched only for the keys that matched. (3) Local symbols are excluded from the global index. (4) These systems are precise but **not designed to be sound** (they miss dynamic uses and say so); they are a model for keying and serving, not for the invalidation rule.

### F. Test impact analysis / regression test selection

| System | Dependency capture | Unit | Sound? | Notes |
|---|---|---|---|---|
| Google TAP [M] | static, build graph (Bazel reverse deps of changed files) | target | yes, w.r.t. declared deps | Memon et al., ICSE-SEIP 2017: most affected tests never fail; tests far from the change in the graph very rarely do; scheduling and batching added on top |
| Meta predictive test selection [V] | build graph first, then a learned model on top | test target | **no**, by design | catches over 95% of individual failures and over 99.9% of faulty changes while running about a third of tests; safety net is full runs later |
| Microsoft TIA (Azure Pipelines) [M] | dynamic, per-test coverage map of source files | test method -> files | within its limits | always adds previously failing and new tests; falls back to "run all" when it cannot reason about a change |
| Ekstazi [M] | dynamic, files (class files) each test class loads, with checksums | test class -> files | yes for what the JVM loads | Gligoric et al., ISSTA 2015; checksum ignores debug info; class-level beat finer-grained method-level tools end to end |
| STARTS [M] | static class-level type graph (jdeps), transitive closure | test class | no under reflection | Legunsen et al.; static class-level is close to Ekstazi in selection, cheaper to capture |
| Jest `--findRelatedTests` [M] | static import graph from the haste map | file | no for dynamic `require` | reverse-dependency walk; watchman supplies changed files |
| Nx / Turborepo "affected" [M] | project graph + file-to-project map + git diff | project | yes at project level | coarse; made bearable by content-hashed task caching |
| Launchable [M] | learned from history | test | no | ranking, not selection proof |

Findings that matter here:

- **Finer granularity is not monotonically better.** Method-level selection tools selected fewer tests but cost more in analysis and were less safe; class-level (file-level) was the practical optimum for Java. The lesson is "choose the coarsest granularity that gives acceptable precision", then make the lookup free.
- **Static capture is sound only for statically visible dependencies; dynamic capture is sound only for the executions observed.** Reflection defeats static; data-dependent paths and non-determinism defeat dynamic. Robust systems use the static graph as the outer, sound bound and use finer information only to *subtract* within it.
- **Every system has a "run everything" escape hatch** for changes it cannot reason about (build files, configuration, non-code inputs), and treats it as a normal, cheap-to-express outcome.
- **Previously failing consumers are always re-told**, independent of dependency analysis.

### G. Contracts, semver checkers, and database dependency tracking

#### G1. Pact - consumer-driven contracts [M]

Each consumer's own tests generate a **pact**: the exact requests it makes and the minimum response shape it needs. Pacts are published to a broker keyed by consumer version. The provider's build *verifies* itself against every consumer's pact. The broker keeps a matrix (consumer version x provider version -> verified?) and answers `can-i-deploy`. Pacts are content-hashed: republishing an identical pact does not trigger a provider build, and existing verification results carry over; a webhook fires only when the contract content changed.

**Transfer.** (1) The consumer states *exactly what it uses*, generated from its own tests, and that statement is a versioned, content-hashed artefact. (2) The matrix `(consumer state, provider state) -> verified` is a constructive trace: a verification result is reusable whenever both hashes recur.

#### G2. Breaking-change detectors [M]

- **buf breaking**: compares the current Protobuf image to a baseline image with rule categories `FILE`, `PACKAGE`, `WIRE_JSON`, `WIRE` - the *same diff* classified under different notions of "what consumers rely on".
- **cargo-semver-checks**: lints are queries over rustdoc JSON of two versions ("a public function that existed before no longer exists").
- **Elm**: `elm diff` / `elm bump` compute MAJOR/MINOR/PATCH from the API type diff, and publishing enforces it.
- **japicmp**, **API Extractor**: as above for Java and TypeScript.

**Transfer.** A changed item can be *classified* cheaply and syntactically on the producer side: **added** (no existing consumer can depend on it by name), **removed**, **changed compatibly** (for example a new optional member, a widened parameter), **changed incompatibly**. The class refines who must be told and what the reason says. Classification is done once per change, not once per consumer.

#### G3. PostgreSQL `pg_depend` [M]

Rows `(classid, objid, objsubid) -> (refclassid, refobjid, refobjsubid, deptype)`. `objsubid` is a column number, so a view's dependency on individual columns is recorded. Dependencies are captured when the dependent object is created, from its parsed, name-resolved definition, stored by OID. Postgres uses this to **prevent** (DROP COLUMN fails without CASCADE) rather than to invalidate. `SELECT *` is expanded to the explicit column list at view creation, so a wildcard is *resolved at capture time* and never stored as a wildcard. Function bodies are opaque strings and are not tracked - the well-known hole.

#### G4. Oracle fine-grained dependency tracking (11g onward) - the closest database analogue [V]

Before 11g, any DDL on a referenced object invalidated every dependent (coarse-grained). Since 11g the documented rule is [V]:

> a DDL statement that changes a referenced object invalidates only dependents for which either of these is true:
> the dependent relies on the attribute of the referenced object that the DDL statement changed; or the compiled
> metadata of the dependent is no longer correct for the changed referenced object.

Example from the manual: view `v` selects `c1, c2` from `t`; changing only `c3` does not invalidate `v`.

The exceptions are as instructive as the rule [V]. Fine-grained invalidation falls back to coarse when the dependent:

- uses `SELECT *` on the table,
- uses `table%ROWTYPE`,
- does an `INSERT` with no column list,
- (for some operations) references the table in a join or alongside a PL/SQL variable, where a new column could capture a name.

And for packages: a dependent is invalidated only if it references an item that was dropped or renamed, or whose *call signature* changed; "CREATE OR REPLACE with identical source has no effect"; and the manual advises adding new items at the *end* of a package so existing items' entry-point numbers do not shift. Invalidation is also **lazy**: a dependent hit by a fine-grained change shows INVALID only when next referenced, and is then recompiled; if it recompiles cleanly it is valid again with no error.

**Transfer.**

1. The dependency is recorded at *member* level (column, package item) when the dependent is compiled.
2. The invalidation test is "does the dependent rely on the changed attribute", plus a second clause for "compiled metadata no longer correct" - i.e. shape-dependent uses.
3. **Whole-shape uses are a property of the use, recorded once per (dependent, provider object), and they degrade that one dependent on that one object to coarse.** `SELECT *` / `%ROWTYPE` / column-less `INSERT` are exactly our "spread / construct / assign whole kind" uses.
4. Identical redefinition is a no-op (early cutoff on the producer side).
5. Layout-sensitive identity (entry-point numbers) leaks into the fingerprint unless you normalise it out: the manifest must be order-independent.
6. Invalidate cheaply and widely enough to be sound; **re-validate lazily** by recompiling the dependent, and treat a clean recompile as "still valid".

### H. Pub/sub and subscription matching

- **Content-based publish/subscribe** (Siena, Gryphon, Le Subscribe) [M]: a subscription is a conjunction of predicates over event attributes. The standard index is the *counting algorithm*: an inverted index `predicate -> subscriptions`; for an event, look up each satisfied predicate, increment a counter per subscription, and report those whose counter equals their predicate count. Equality predicates are a hash lookup. Cost is proportional to the number of matching predicates, not to the number of subscriptions.
- **Elasticsearch percolator** [M]: stores queries as documents and matches an incoming document against them - the same inverted idea.
- **Database triggers and CDC** (logical decoding, Debezium) [M]: the change stream is a by-product of the commit itself; consumers keep an offset and can replay. LISTEN/NOTIFY is the edge-triggered, lossy form; CDC with offsets is the durable, level-recoverable form.

**Transfer.** A use row is a subscription with equality predicates on `(provider, item, member)`. A wildcard row is a subscription with one predicate fewer (`member` only). Both are hash lookups in two inverted indexes. With 200 possible subscribers, a posting list is a 200-bit set (25 bytes).

---

## 3. Comparison table

Abbreviations: fp = fingerprint/hash; RTC = reverse transitive closure; "chg" = size of the change.

| System | Unit of change (granularity) | What consumers record | When the edge is captured | Invalidation test | Dynamic / unknown references | Cost per change |
|---|---|---|---|---|---|---|
| Make | file (mtime) | nothing (static rules) | hand-written | dep newer than target | not modelled | walk of graph |
| Shake | key, by value hash | ordered dep list + dep hashes (VT) | during consumer's build | recorded dep hash != current; early cutoff | first-class: deps are whatever was asked | O(RTC) checks, O(truly changed) work |
| Bazel / Skyframe | file digest; SkyValue | declared deps; action input digests (CT) | analysis + execution | digest differs; change pruning | forbidden (sandbox) or declared-coarse | O(RTC) dirty marks, O(changed) actions |
| Buck2 / DICE | key; *projection* of a value | deps per key with versions | during evaluation | value changed at version > verified | forbidden / declared | as Bazel, pruned by projections |
| Pants | file | inferred imports | on demand, cached by file hash | file fp differs | unresolved import = diagnostic | O(RTC) |
| Nix (input-addressed) | derivation (deep hash) | nothing separate | at instantiation | any transitive input differs; **no** early cutoff | forbidden (sandbox) | whole RTC rebuilt |
| ijar / Turbine | class jar ABI | action input digest | producer build | interface jar bytes differ | n/a | hash compare per dependent action |
| Gradle | classpath ABI; class | class-level deps; constant uses | consumer compile | ABI snapshot differs | aggregating processors: always rerun | diff of snapshots |
| Kotlin IC | class / class member ABI hash | lookups `(scope, name)` incl. misses | consumer compile (lookup tracker) | changed `(scope,name)` in lookup index | conservative widen to scope | diff + index lookups |
| Zinc | `(class, simple name)` hash | used names (+ use scope), member-ref vs inheritance edges | consumer compile | changed name in used names; inheritance always | name-only match within deps; macros coarse | O(changed names x dependents) set tests |
| rustc incremental | query result fp (per definition: signature, body separate) | `reads(Q)` in order | during query execution | try-mark-green; re-run and compare fp | none in language (macros expand first) | O(affected subgraph) |
| Swift fine-grained | `(kind, aspect, context, name)` + fp | depends-on node keys | consumer compile | provided fp differs -> files depending on node | `potentialMember(T)`, `dynamicLookup(name)` | graph lookups |
| OCaml | `.cmi` digest (whole unit) | digests of imported interfaces | consumer compile | digest differs | n/a | one compare per dependent |
| Go | package export data content ID | action ID incl. deps' export IDs | consumer compile | ID differs | n/a (reflection is runtime) | one compare per dependent |
| C++ modules | BMI (whole) | BMI dependency | consumer compile | BMI bytes/time differ | n/a | poor cutoff unless reduced BMI |
| tsc incremental | file `signature` = hash of d.ts text | `referencedMap` (file -> files) | consumer check | provider signature differs -> all referencing files | `affectsGlobalScope` -> everything; no d.ts -> version as signature | O(importers), each a re-check |
| tsc -b | project d.ts outputs | project references | declared | upstream d.ts changed | n/a | per project |
| Salsa | query memo | deps + revisions, durability | during execution | red-green + backdating | n/a | O(affected), skipped by durability |
| Differential dataflow | record delta | arrangement on join key | maintained continuously | join of delta with arrangement | n/a | O(chg x matches) |
| Glean | fact; file "unit" | derived reverse-index predicates | indexing | stacked DB hides old unit's facts | not sound; not modelled | O(changed units) to index |
| Kythe / SCIP | symbol (VName / symbol string) | occurrences with roles | per-unit indexing | none (query-time lookup) | unresolved refs dropped | index lookup per symbol |
| Google TAP | build target | build deps | declared | in RTC of changed files | declared data deps | O(RTC) |
| Meta PTS | change | history features | training | model score over threshold | n/a (probabilistic) | model inference |
| Ekstazi | file checksum | files each test class loaded | test execution (dynamic) | any recorded checksum differs (VT) | captured because executed | O(tests x deps) checksum compares |
| MS TIA | source file | per-test coverage | test execution | changed file in test's map | fallback run-all | lookup |
| Jest related | file | import graph | crawl, cached | reverse walk from changed files | dynamic require missed | O(RTC) |
| Pact | interaction in a contract | the contract itself (requests + needed response shape) | consumer tests | provider replays consumer's contract; reuse by content hash | n/a - only declared use counts | verification run per changed pact |
| buf / semver checkers | schema element | nothing | n/a | rule set over old/new diff | n/a | diff |
| PostgreSQL | object / column (`objsubid`) | `pg_depend` rows | DDL time, `*` expanded | prevents the change | function bodies untracked (hole) | catalog lookup |
| Oracle 11g+ | object attribute (column, package item signature) | fine-grained deps in dictionary | dependent compile | relies on changed attribute, or metadata now wrong; lazy revalidation | `SELECT *`, `%ROWTYPE` -> coarse for that dependent | dictionary lookup; recompile on next use |
| Content-based pub/sub | event attributes | subscription predicates | subscribe time | counting over inverted predicate index | fewer predicates = broader subscription | O(matching predicates) |

---

## 4. The principles the best systems share

**P1. The producer publishes its interface fingerprint once, at its own build, as a first-class artefact.** ijar, Turbine, `.cmi`, Go export data, `.d.ts` + signature, swiftdeps "provides", Zinc name hashes, Kotlin snapshots, API report files. Nobody recomputes the *old* side at change time; the old fingerprint is simply the stored one.

**P2. Fingerprints are per named unit, shallow, position-independent, and in a normal form.** Per unit: Zinc (name), Swift (node), rustc (definition), Kotlin (member), Oracle (attribute). Shallow: a function of the unit's own declaration, with references to other units kept symbolic (rustc, Salsa, Skyframe) - not a transitive Merkle hash (Nix's lesson). Position-independent: rustc relative spans, Ekstazi ignoring debug info. Normal form: ijar stripping, API Extractor reports, Oracle's entry-point-number lesson, C++ reduced BMI.

**P3. Signature and behaviour are separate fingerprints of the same unit.** Swift interface/implementation aspects, rustc `fn_sig` vs `typeck`, Salsa item tree vs bodies, OCaml `.mli` vs `.ml`, ijar vs full jar. Anything copied into consumers at build time (constants, inlined bodies, inferred types) belongs to the signature side (Gradle constants, Kotlin inline, OCaml `.cmx`).

**P4. The consumer records what it used as a set of keys, captured by the tool that resolves names, at the consumer's own build - together with the fingerprint it saw.** Zinc used names, Kotlin lookups, Swift depends, rustc reads, Shake/Ekstazi verifying traces, OCaml recorded digests, Pact contracts. Places (file:line) are payload under the key, never part of the key or of the match (Kythe/SCIP occurrences).

**P5. The per-change step is a join of a small delta against a reverse index.** Skyframe reverse deps, Kotlin lookup storage, Swift module graph, differential arrangements, pub/sub predicate index. Cost is proportional to the delta and its matches, independent of product size.

**P6. Early cutoff at every level.** Identical producer output -> nothing happens (Oracle identical `CREATE OR REPLACE`, Shake, Bazel change pruning). Changed producer, unchanged used keys -> consumer untouched (Zinc, Swift, Oracle). Consumer re-verified with an unchanged interface of its own -> its dependents untouched (rustc green, Swift interface aspect, tsc signature).

**P7. The kind of use decides the reach.** A use that depends on one named member gets the fine rule. A use that depends on the whole shape of a thing gets a coarser rule *for that consumer and that thing only*: Zinc inheritance and pattern-match scope, Swift `potentialMember`, Oracle `SELECT *` / `%ROWTYPE`, Gradle aggregating processors, tsc `affectsGlobalScope`.

**P8. Unknown or dynamic references are handled by one of three moves - never by per-place rows.**
(a) *Forbid or resolve at capture* (Bazel sandbox, Postgres expanding `*`, isolatedDeclarations, Pants diagnostics).
(b) *Widen the key* to the next coarser level that is certain: name-only (Zinc, Swift `dynamicLookup`), type-only (Swift `potentialMember`), module-only (tsc version-as-signature, macros in Zinc).
(c) *Declare a class* (Gradle aggregating). In every case the cost is one edge per (consumer, coarse key).

**P9. Invalidate cheaply and soundly first; verify lazily and precisely second; cache the verification.** Adapton dirty/clean, Oracle lazy revalidation, rustc try-mark-green, Pact matrix, Bazel remote cache. The fast answer is the sound over-approximation; the expensive check (recompile the consumer) runs only for the told set, off the critical path, and its result is memoised under (consumer fp, used-interface fp).

**P10. State, not events; and a universal escape hatch.** Verifying traces compare recorded against current, so a lost or duplicated notification cannot cause a miss (Shake, Ekstazi, OCaml link check, CDC offsets). And every system has a cheap way to say "everything depending on this unit" for changes it cannot classify (build files, global scope, unparsable input), plus "always re-tell what last failed" (TIA).

---

## 5. Mapping each principle onto our problem

### 5.1 P1 + P2 + P3: a per-module interface manifest, produced by the module's own job

For each module, produced at the time the module's pull request is built (it is already being type-checked then):

```
manifest(module M, content hash of M's files) =
  for each public item I (and each member m of a kind):
     key        = "M#I"  or  "M#I.m"            -- stable, readable, SCIP-style
     sig_fp     = hash(normal form of the declared shape of I or m)
     impl_fp    = hash(normal form of the body, for functions/classes/constants)
     sig_refs   = { keys of other items named in the shape }     -- symbolic, not expanded
     impl_refs  = { keys this body calls / reads }               -- within M and across modules
     lines      = file:line range                                -- payload only, not hashed
```

Why each choice, from the survey:

- **Shallow `sig_fp` with symbolic `sig_refs`** (rustc, Salsa; not Nix). A module's job runs on a branch whose base may be several merges behind the tranche. If `sig_fp` were a deep hash that folded in other modules' types, it would be wrong the moment another module merged, and would have to be recomputed against the merged tree - which is today's two-checkout run. A shallow fingerprint depends only on M's own text, and M's text is the same on the branch and after the merge (one module per job). Reach through other modules is recovered by following `sig_refs` edges at lookup time, which is a graph walk over a few thousand nodes.
- **Normal form** (API Extractor, ijar, Oracle): whitespace, comment text other than type-bearing JSDoc tags, declaration order, member order, and line numbers excluded. Otherwise every reformat tells the world.
- **`impl_fp` separate** (Swift aspects, rustc). It is what lets the reason say "behaviour of `M#f` changed, shape did not", and it is what a Q-behaviour policy keys on.
- **Inferred shapes** (isolatedDeclarations, tsc fallback). Where an exported item has no explicit JSDoc type, its shape is whatever the checker infers from its body. Two sound options: require explicit JSDoc on every public item (a lint; makes the manifest computable by a parser alone, in milliseconds), or, for items lacking it, set `sig_fp := impl_fp` and `sig_refs := impl_refs`. The second is tsc's own "use version as signature" rule, applied per item instead of per file.
- **Copied values** (Gradle, Kotlin, OCaml): exported constants' *values* and anything else a consumer's type-check can observe (literal types, enum-like object shapes under `as const`-style JSDoc) are in `sig_fp`.

The old side of a diff is the manifest already stored for the tranche. Nothing is checked out to obtain it.

### 5.2 P4: uses records become a consumer-side key set with seen-fingerprints

Today's row is (user, provider, item, member, how, places). The survey says to split it in three:

```
uses_keys(U)      : set of (key, use_class)                 -- small; the only thing matched
uses_seen(U)      : key -> sig_fp (and impl_fp) U was last verified green against   -- the verifying trace
uses_places(U,key): list of file:line                       -- payload; read only for told keys, for the reason
```

- `use_class` collapses "how it is used" to the few classes that change the rule (5.4).
- `uses_seen` is what makes the system level-triggered (P10): "U is stale with respect to key K" is `current_fp(K) != uses_seen(U)[K]`, whatever happened in between and in whatever order the round's hundred merges landed. A consumer that was told twice, or whose notification was lost, comes out right.
- Like Kotlin's lookup tracker, the capture should include **failed lookups that matter** in a structural language: a consumer that reads `x.m` where `m` does not exist on the provider's kind today (it type-checks via an index signature or `any`) depends on `m` *not* existing with another type. In practice this is covered by the whole-shape and wildcard rules below rather than by negative rows.

### 5.3 P5 + P6: the merge-time step

```
on merge of module M with new manifest N (old manifest O already stored):
  1. if hash(N) == hash(O): stop.                                   -- early cutoff, level 1
  2. delta := { (key, class) : class in {added, removed, sig-changed, impl-only-changed} }   -- O(items in M)
  3. close delta over sig_refs:  any item whose sig_refs reach a sig-changed key is itself
     "sig-changed (via K)" - across modules, using the stored manifests.                     -- small graph walk
  4. for each key in delta: told += index_exact[key]                -- 200-bit set per key
     for each (item-level whole-shape) key: told += index_shape[item]
     for each changed member *name* n:  told += index_name[n] AND depends_on_module[M]       -- wildcard, 5.5
  5. drop from told any U whose uses_seen already equals the new fingerprints.               -- early cutoff, level 2
  6. emit, per told U: the keys that matched, the class of change, and the places (fetched now).
```

Every step is a hash lookup or a bitset operation over data that fits in a few megabytes (section 7). This is the dirtying phase of Adapton / Skyframe and the delta-join of differential dataflow. Nothing is compiled.

Step 3 is where the "fixed order" helps if it is a dependency order: `sig_refs` edges only point one way, so the closure is a single forward pass.

### 5.4 P7: the "how it is used" column becomes the rule selector

TypeScript is *structurally* typed, which makes this more important than in Zinc's or Swift's nominal setting: a consumer can be broken by a member it never names.

| Use class | Examples in JSDoc-typed JS | What it depends on | Analogue |
|---|---|---|---|
| **member-read** | `x.m`, `x.m(...)`, destructuring `{m}` | `sig_fp` of `K.m` only (and removal of `m`) | Zinc member-ref; Oracle named column |
| **call** | `f(a, b)` | `sig_fp` of `f` | Oracle call signature |
| **name-only** | `import {K}` used as an opaque type passed through, `@type {K}` on a value that is only forwarded | existence of `K`; nothing about members | Swift `nominal` |
| **whole-shape** | constructs a `K` from an object literal; implements/extends `K`; assigns a `K` to another declared type; spreads `{...k}`; `keyof K`, mapped/conditional types over `K`; passes a callback typed by `K`'s member | *any* member added, removed, or re-typed | Zinc inheritance; Swift `potentialMember`; Oracle `SELECT *`, `%ROWTYPE`, column-less `INSERT` |
| **exhaustive** | `switch` over a union kind with a never-check | the *set of variants* of `K` | Zinc pattern-match-target scope |
| **value-copy** | reads an exported constant whose literal type matters | value in `sig_fp` | Gradle constants |

Rule: member-read and call rows match only their exact key. Whole-shape and exhaustive rows match **any** change to the item, and they are stored once per (user, item) in `index_shape`, not once per place. This is precisely Oracle's exception list and it is what keeps a fine-grained scheme sound.

Producer-side classification (G2) sharpens the reason and, where proven safe, the reach. For example an *added optional* member cannot break a member-read user (it names another member) and cannot break a consumer that only *constructs* K; it can still affect whole-shape users that do `keyof` or exhaustive checks. Start with "any change tells every whole-shape user"; subtract by class only where a rule is written down and tested, as Oracle's table does.

### 5.5 P8: the wildcard problem (about 190,000 rows today)

A wildcard row is a place that uses a name (`.m`, or a bare identifier) where the tool could not say which module provides it. Every surveyed system that faces this collapses it; none stores a row per place.

What the systems do, in order of preference:

1. **Resolve at capture (Postgres expands `*`; Kotlin/Swift ask the compiler).** A large share of "names no module" places are places where the *type checker* knows the answer although a syntactic pass does not: the receiver has a declared or inferred type that originates in a specific module. Capturing uses with the checker's resolved symbol (during the consumer's own build, where the program already exists) turns those into exact rows. The checker's symbol -> declaration -> file -> module map is the same information `referencedMap` is built from.

2. **Recognise that an `any`-typed access cannot break type-checking.** If the receiver's type is `any`/unknown to the checker, no change in any provider can make *that place* fail to compile. Such a place carries no Q-type dependency at all. It may carry a Q-behaviour dependency, which is covered by the module-level edge in move 4. tsc itself records nothing for these.

3. **Widen to a name-only key (Zinc; Swift `dynamicLookup`).** For what remains, store one entry per `(user module, member name)` in `index_name: name -> set of users`. At merge time a changed/removed member named `n` in M tells users in `index_name[n]` **intersected with users that depend on M at all** (Zinc's restriction: name matching is applied only along existing dependency edges). 190,000 place rows become the number of distinct (user, name) pairs - bounded by 200 x the number of distinct member names, and in practice a few thousand. The places remain available as payload for the reason text.

4. **Fall back to one coarse module edge (tsc version-as-signature; Zinc macros; Gradle aggregating).** If a consumer has places that are truly unanalysable (computed property names, `eval`, reflection over a module namespace object, dynamic `import()` of a computed path), mark `(U, M)` - or `(U, *)` - as **opaque**: any change to M's manifest tells U. One row. The count of opaque edges is a quality metric to drive down, as Bazel drives down undeclared inputs.

5. **Forbid (Bazel; isolatedDeclarations).** A lint that rejects new unanalysable cross-module access patterns keeps class 4 from growing.

The soundness argument is the one Zinc states: the name-only rule is a conservative approximation - same name on an unrelated provider causes an unnecessary tell, never a missed one - provided the dependency restriction in move 3 uses a sound module-level graph (static imports plus the opaque edges of move 4).

### 5.6 The "type-only change: does the consumer still compile?" question

How each relevant system answers it:

- **Zinc**: does not ask the question up front. A changed name hash invalidates the users of that name; they are recompiled; if their own API hashes come out unchanged the wave stops there. "Still compiles" is discovered by compiling, and only the told set is compiled.
- **Swift**: same shape. A changed interface fingerprint schedules dependents; a dependent whose own interface fingerprints are unchanged afterwards does not cascade.
- **tsc**: signature changed -> re-check every referencing file. No attempt to predict the outcome. (At file granularity, hence imprecise.)
- **rustc**: re-runs the dependent query (`typeck` of the using body) and compares result fingerprints.
- **Oracle**: marks the dependent invalid lazily; on next reference recompiles it; a clean recompile silently revalidates.
- **Pact**: replays each consumer's recorded expectations against the new provider; caches the verdict by the pair of content hashes.
- **Semver checkers**: predict from the diff alone, by rule class, without any consumer.

So the consensus is a two-stage answer (P9):

1. **Fast, sound stage (split second):** the told set from 5.3, with reason class from the producer-side diff. A user is told "shape of `M#K.m` changed; you read it at these places".
2. **Precise stage (seconds, asynchronous, cached):** type-check only the told users against the new declarations. Outcome per user: *breaks* (with the compiler's diagnostics as a sharper reason), or *still compiles* (downgrade the reason to "re-test: behaviour may differ" or, by policy, drop it). The verdict is memoised under `(content hash of U, fingerprints of the keys U uses)`, which is a constructive trace: when the same pair recurs
   - common when a hundred merges land in a round and most do not touch what U uses - the answer is a lookup.

   What makes this stage cheap is C2: check U against provider *declaration* files (the manifest's rendered form), not provider source, so the program is U plus a handful of `.d.ts`, not the whole product. With isolated-declaration-style explicit JSDoc these declaration files are produced without the checker.

The predictive route (semver-style rules: "added optional member is compatible") is an optimisation of stage 1's precision, to be used only for rule classes that are proven, as in 5.4. Structural typing has enough corner cases (excess-property checks, `keyof`, overload resolution, index signatures, declaration merging) that the surveyed TypeScript tools all re-check rather than predict.

### 5.7 Q-behaviour: what the interface fingerprint does not cover

No interface-hash system avoids re-running *tests* after a body change (ijar; Bazel re-runs the transitive dependents' tests). If the owner's requirement includes "U's tests might fail because `M#f` now behaves differently", the sound statement is:

```
U must re-test if U (transitively, at run time) reaches an item whose impl_fp changed.
```

Options seen in the survey, coarsest first:

- module-level reverse closure over imports (TAP, Nx, Jest) - sound, imprecise;
- item-level: U uses `M#f`, and `f`'s `impl_fp` changed, or `f`'s `impl_refs` closure reaches a changed body (Swift implementation aspect; static method-level RTS) - precise, but sound only if `impl_refs` is complete, which callbacks, dynamic dispatch and shared mutable state undermine;
- dynamic, per test (Ekstazi, TIA): record which modules/items each of U's test runs actually loaded or executed - sound for the executions observed, captures dynamic references for free, costs instrumentation.

The survey's guidance (F): use the module-level static closure as the sound outer bound, use item-level `impl_fp` reach to subtract within it and to word the reason, and keep the policy decision explicit - it is a different contract from Q-type and should be reported as a different reason class.

### 5.8 P10: state, batching, and the escape hatch

- With `uses_seen`, a round of a hundred merges needs no ordering discipline: after any prefix of merges, "who is stale" is a pure function of current manifests and each consumer's seen-fingerprints. Telling can be coalesced per consumer (one notice listing all changed keys since it was last green) - the CDC-offset pattern.
- Escape hatch: a change that is not a module's source (shared configuration, the type-checker version, global declarations, a file with `affectsGlobalScope` semantics, generated code) is one rule: "tell everyone", or "tell everyone downstream in the order". It should be a first-class, named reason, not an error path.
- Always re-tell consumers whose last verification failed (TIA).

---

## 6. Anti-patterns these systems learned to avoid

1. **Recomputing the old side at change time.** Checking out "before" to rebuild a fingerprint that was known when "before" was built. (Every system in B stores it.)
2. **Deep / transitive hashes as invalidation keys.** Nix input addressing; C++ BMIs. They change when anything below changes and cannot be computed without everything below.
3. **Fingerprints that include position or order.** Line numbers, declaration order, entry-point numbers (Oracle), absolute spans (early rustc), timestamps (Make). A reformat becomes a broadcast.
4. **Places as rows in the matching structure.** An index whose size is proportional to occurrences rather than to distinct (consumer, key) pairs; Kythe/SCIP keep occurrences as payload under a symbol.
5. **One row per unresolved place.** The wildcard table. Zinc, Swift, tsc and Oracle all represent "don't know" with a single coarser edge.
6. **Coarse-only invalidation** (Oracle before 11g; tsc at file level; OCaml whole-`.cmi`): sound, but every change tells every importer; drives people to distrust and ignore the notices.
7. **Fine-only invalidation with no whole-shape rule** (naive name matching in a structural type system; early Zinc before inheritance was separated): misses consumers broken by members they never name. Unsound.
8. **Treating compile-compatibility as test-compatibility.** ijar-style cutoff applied to test selection.
9. **Event-triggered notification without recorded state.** A missed or reordered event is a missed invalidation; LISTEN/NOTIFY versus CDC with offsets; Make's dirty bit versus traces.
10. **Dependencies declared by hand or by a separate analysis that can drift from the compiler.** Bazel had to add strict-deps checks and sandboxing; Pants and Kotlin capture from the resolver itself.
11. **Silently dropping what cannot be resolved.** Jest with dynamic `require`, STARTS with reflection, Postgres with function bodies. If it cannot be resolved it must become a coarse edge or a build error, never nothing.
12. **Over-fine granularity for its own sake.** Method-level RTS lost to class-level end to end. The lookup should be fine where producers are volatile and coarse where they are stable (Kotlin's two snapshot granularities; Salsa durability).
13. **Predicting compatibility instead of checking it**, in a type system too rich to predict (structural typing, implicits, macros). Zinc, Swift, tsc and Oracle all re-check the told set and let early cutoff stop the wave.
14. **Unbounded cascade.** Re-verifying dependents of dependents without testing whether the intermediate's own interface changed (the missing "green" step).
15. **Letting implementation leak into the interface unnoticed.** Inlined constants (Java), inline bodies (Kotlin), `.cmx` inlining (OCaml), inferred return types (TypeScript without explicit annotations).
16. **No escape hatch**, so that unclassifiable changes are either mis-handled or block the pipeline.

---

## 7. What the survey implies for cost: a back-of-envelope

Assumptions (to be replaced by measurements): 200 modules; 20 to 100 public items each, with members, say 20,000 keys in all; each module uses a few hundred distinct keys.

| Structure | Size | Notes |
|---|---|---|
| manifests | 20,000 keys x (2 hashes + refs) | about 2-4 MB as JSON; one small file per module |
| `index_exact` : key -> users | 20,000 x 200 bits | 0.5 MB as bitsets |
| `index_shape` : item -> users | about 5,000 x 200 bits | 0.1 MB |
| `index_name` : member name -> users | distinct names (thousands) x 200 bits | 0.1 MB; replaces the 190,000 wildcard rows for matching |
| `depends_on_module` | 200 x 200 bits | 5 KB |
| `uses_seen` | 200 x a few hundred (key, fp) | about 1-3 MB |
| places payload | all occurrences | large, but read only for told keys |

Per merge: diff two manifests of about 100 keys; closure over `sig_refs` (hundreds of edges); tens of bitset unions; fetch places for matched keys. This is **well under 100 ms** in any runtime, dominated by I/O to wherever the structures live. It is the same order as Kotlin's or Swift's per-file dependency lookup.

Where the time goes instead (and why that is acceptable): producing a module's manifest and uses keys happens in the module's own job, where a compiler program for that module already exists; the precise re-check of told users is asynchronous and cached (5.6).

---

## 8. Open questions the survey cannot settle

1. **What the 190,000 wildcard places actually are.** The collapse in 5.5 assumes most are either checker-resolvable or `any`-typed. A histogram by cause (receiver type unknown; computed key; global; test helper; other) decides which of moves 1 to 5 carries the weight.
2. **How much of the public interface has explicit JSDoc types.** This decides whether manifests can be produced by parsing alone (C3) or need the checker in the producer's job.
3. **Whether the fixed module order is a dependency order** (it makes the closure in 5.3 a single pass and bounds the wildcard intersection).
4. **The owner's policy on Q-behaviour** (5.7): tell on `impl_fp` reach, on module-level reach, or not at all when shape is unchanged.
5. **Declaration merging, module augmentation and globals** in the product: each is an `affectsGlobalScope`-style coarse edge and should be counted.
6. **Soundness test.** Zinc, Kotlin and Swift each validate their scheme by differential testing against a full rebuild on real histories. The equivalent here is replaying past merges and checking that the fast told set is a superset of the modules that really failed (and of today's batch run's told set, minus explained differences).

---

## 9. Sources

Confirmed this session [V]:

- sbt, "Understanding Incremental Recompilation" (name hashing, used names, member-reference vs inheritance): https://scala-sbt.org/1.x/docs/Understanding-Recompilation.html
- Scala blog, Zinc 1.0 (class-based name hashing, speed-up): https://scala-lang.org/blog/2017/11/03/zinc-blog-1.0.html
- Oracle Database Development Guide, "Understanding Schema Object Dependency" (coarse vs fine-grained invalidation, operations table, `SELECT *` examples, package item advice): https://docs.oracle.com/en/database/oracle/oracle-database/19/adfns/schema-object-dependency.html
- Oracle patent, "Finer grain dependency tracking for database objects": https://patents.google.com/patent/US7788285
- Rust compiler development guide, incremental compilation (red-green, try-mark-green, fingerprints): https://rustc-dev-guide.rust-lang.org/queries/incremental-compilation.html and https://rustc-dev-guide.rust-lang.org/queries/incremental-compilation-in-detail.html
- Swift fine-grained dependencies, source and test fixture (node kind/aspect/name/fingerprint, `defsIDependUpon`): https://sources.debian.org/src/swiftlang/6.0.3-2/swift/lib/AST/FineGrainedDependencies.cpp and https://sources.debian.org/src/swiftlang/6.0.3-2/swift-driver/TestInputs/Incremental/hello.swiftdeps.yaml
- JetBrains, "A New Approach to Incremental Compilation in Kotlin" (classpath snapshots, shrinking, inline bodies in ABI): https://blog.jetbrains.com/kotlin/2022/07/a-new-approach-to-incremental-compilation-in-kotlin/ and https://kotlinlang.org/docs/gradle-compilation-and-caches.html
- Mokhov, Mitchell, Peyton Jones, "Build Systems à la Carte" (ICFP 2018) and the JFP 2020 version: https://www.microsoft.com/en-us/research/uploads/prod/2018/03/build-systems-a-la-carte.pdf , https://www.microsoft.com/en-us/research/publication/build-systems-a-la-carte/ ; trace models: https://hackage.haskell.org/package/build-1.1/docs/Build-Trace.html
- Guix discussion of early cutoff and content addressing in the Nix model: https://lists.gnu.org/r/guix-devel/2021-03/msg00612.html
- TypeScript builder state overview (version, signature, affectsGlobalScope, referencedMap; "signature unchanged -> consumers not re-checked"), third-party summaries of `src/compiler/builderState.ts` and `builder.ts`: https://deepwiki.com/microsoft/TypeScript/8.3-builderprogram-and-state and https://deepwiki.com/microsoft/TypeScript/8.2-project-references
- Machalica et al., "Predictive Test Selection" (Meta): https://arxiv.org/abs/1810.05286 and https://engineering.fb.com/2018/11/21/developer-tools/predictive-test-selection/

From memory [M] - primary references to check before relying on a detail:

- Bazel Skyframe: https://bazel.build/reference/skyframe ; ijar: https://github.com/bazelbuild/bazel/tree/master/third_party/ijar ; Turbine: https://github.com/google/turbine
- Buck2 DICE: https://buck2.build/docs/insights_and_knowledge/modern_dice/
- Pants dependency inference and `--changed-since`: https://www.pantsbuild.org/
- Nix content-addressed derivations (RFC 62): https://github.com/NixOS/rfcs/blob/master/rfcs/0062-content-addressed-paths.md
- Shake: Mitchell, "Shake Before Building" (ICFP 2012); https://shakebuild.com/
- Gradle compile avoidance and incremental annotation processing: https://docs.gradle.org/current/userguide/java_plugin.html#sec:incremental_compile
- OCaml separate compilation and `-opaque`: https://ocaml.org/manual/ (chapters on `ocamlc` / `ocamlopt`)
- Go build cache and export data: `go help cache`; https://pkg.go.dev/cmd/go
- TypeScript project references: https://www.typescriptlang.org/docs/handbook/project-references.html ; `isolatedDeclarations`: https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-5.html ; API Extractor: https://api-extractor.com/ ; native port announcement: https://devblogs.microsoft.com/typescript/typescript-native-port/
- Salsa: https://salsa-rs.github.io/salsa/ ; rust-analyzer architecture: https://rust-analyzer.github.io/book/contributing/architecture.html
- Adapton: Hammer et al., "Adapton: Composable, Demand-Driven Incremental Computation" (PLDI 2014)
- Differential dataflow: McSherry et al. (CIDR 2013); Noria: Gjengset et al. (OSDI 2018); Materialize: https://materialize.com/docs/
- Glean: https://glean.software/docs/ ; CodeQL: https://codeql.github.com/docs/ ; Soufflé: https://souffle-lang.github.io/
- Kythe schema and VNames: https://kythe.io/docs/schema/ ; SCIP: https://github.com/sourcegraph/scip ; LSIF: https://microsoft.github.io/language-server-protocol/specifications/lsif/0.6.0/specification/
- Memon et al., "Taming Google-Scale Continuous Testing" (ICSE-SEIP 2017)
- Gligoric, Eloussi, Marinov, "Practical Regression Test Selection with Dynamic File Dependencies" (ISSTA 2015); Legunsen et al., "An Extensive Study of Static Regression Test Selection in Modern Software Evolution" (FSE 2016); STARTS (ASE 2017 tool paper)
- Azure Pipelines Test Impact Analysis: https://learn.microsoft.com/azure/devops/pipelines/test/test-impact-analysis
- Jest `--findRelatedTests`: https://jestjs.io/docs/cli ; Nx affected: https://nx.dev/ci/features/affected ; Turborepo: https://turborepo.com/docs
- Pact and the Pact Broker (`can-i-deploy`, contract-content-changed webhooks): https://docs.pact.io/
- buf breaking: https://buf.build/docs/breaking/ ; cargo-semver-checks: https://github.com/obi1kenobi/cargo-semver-checks ; Elm package versioning: https://elm-lang.org/ (`elm diff`, `elm bump`) ; japicmp: https://siom79.github.io/japicmp/
- PostgreSQL `pg_depend`: https://www.postgresql.org/docs/current/catalog-pg-depend.html
- Content-based publish/subscribe: Carzaniga, Rosenblum, Wolf, "Design and Evaluation of a Wide-Area Event Notification Service" (Siena, TOCS 2001); Fabret et al., "Filtering Algorithms and Implementation for Very Fast Publish/Subscribe Systems" (SIGMOD 2001); Elasticsearch percolator: https://www.elastic.co/guide/en/elasticsearch/reference/current/query-dsl-percolate-query.html
