### Subject: What the check refuses

**The rule as it now stands.** `check` is part of a module's tests, run by `p4 test` before the tests in scope.

1. **Two refusals, and no other.** It refuses a structured comment of the module that disagrees with the module's code
   (refusal (a)), and the module's code where it disagrees with a provider's stated interface in its public files (refusal
   (b)); for a value handed across, refusal (b) counts only the comment on the side that receives it. It refuses a type
   disagreement only when what it contradicts is stated by a structured comment: a disagreement on plain code that no
   structured comment states is "cannot tell" and never refused (design part 2, section 6; build text 1b, command 18; build
   text 2b, section 5).
2. **Error-condition tests.** A wrong-typed value a test passes on purpose inside an error assertion (`assert.throws`,
   `assert.rejects` and their kin), to show that an error condition is "properly identified and communicated", is neither
   refusal: the tool reads it as "cannot tell".
3. **Declared uses.** A module's declared uses are the providers its uses file names, which the tool writes from the
   module's code and tests under the coding standard (the subject "Who a change tells"). The check refuses a use of a
   module that is not before this one in the order. A place outside the standard that may refer to a later module is
   "cannot tell". A job cannot settle a needed use of a later module in its own files: it reports to ARCH and is recorded
   blocked, other work goes on, and ARCH corrects the order, the module list or the boundary (design part 2, sections 1, 3,
   6 and 8; build text 2c). The reading of declared uses from imports (the update of 24 November) is replaced by decision
   C of 25 November.
4. **What the reader leaves out.** The process config's `language_reader.exclude` names files the reader leaves out
   (vendored copies, committed built bundles), which no module then owns, checks or lists (build text 2, section 7). A file
   the language's own reader cannot walk is "cannot tell"; the tool's walks over a file do not overflow the stack on a very
   long expression.

Why: `check` reported every type disagreement in a module's files, failing correct error-condition tests (fault D; option B
of four, which flipped one of the proof's 48 recorded refusing decisions, P09; researched in
`process/research/faultD-check-wrong-type-tests-19nov.md`). Nothing in the tool compared declared uses with the order
(option B of three: A no change; B the existing check refuses it; C the tool tells ARCH and refuses nothing; it makes an
existing check refuse one more thing, on his word; researched in
`process/research/tests-referring-to-later-modules-22nov.md`). On civicsmith's real code `check` refused nearly every module,
mostly on plain uncommented code (option 3B of three: 3A no change; 3B refuse only what a comment states; 3C refuse only
changed lines; the proof's T14 re-recorded; researched in `process/research/check-on-real-code-22nov.md`). The update of 24
November mended the declared-uses reading (`require`, the product's own name); decision C of 25 November
replaced that reading with the uses file.

**The owner's words.** On fault D: "Decision: B" — 19 November 2026.
On a declared use of a later module: "decision: option B, as recommended" — 22 November 2026.
On refusing only what a comment states: "Decision: 3B, as recommended" — 22 November 2026 (a comment on his standing page, on
option 3B; PROCESS read "as recommended" as including the two smaller repairs recommended beside it, and said
so to him on the same thread).
