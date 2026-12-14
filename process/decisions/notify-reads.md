### Subject: What the notice reads

**The rule as it now stands.** The notice, worked out inside `merge` since 14 December 2026 (`notice-reaches.md`), reads only
what a merge can affect, and no user's code (build text 1b, command 6).

1. It works out which modules a merge changed from the two module lists and the changed file names alone, before reading
   any code; where none changed it says so and reads nothing.
2. For each changed module it works out each item's means before and after (design part 2, section 7), from that
   module's files and its providers' stated types, over the closure within the module. It adds the items ARCH's placed
   work names and the job declares.
3. It then reads the later modules' uses rows, a lookup with no code read, and tells the modules that use a changed part
   of an item; those with a place outside the standard that names the module, or an order fault naming it, where an item
   changed; those with a place reading its files by path or starting its program, for any change to its files; and those
   with no uses file yet that import it (the subject "Who a change tells").
4. The commands that read a product's code (`listing`, `merge`, `check`, `uses`) run with a memory allowance of three
   quarters of the machine's memory where node's default is less. (What `notify` did where a reading still did not fit, say
   so, tell nobody and name the notice owed, is not carried into the merge: the design of 14 December does not say.)

The staged reading of the later modules' code (decision D of 23 November, and the early provider's first fix of 25
November) is retired by decision C of 25 November (the subject "Who a change tells"): the users' files replace it.

Why: on civicsmith (204 modules) `notify` ran out of memory, at 12 GB too, reading and type-checking the whole product for
every merge; after an early provider's merge it took most of an hour and once took down ARCH's machine. The first repair was
option B of three (A no change; B both repairs; C the first only); the staged reading, option D of four (A no change; B read
one side at a time; C B with a plain message; D read only what a merge can affect); the early provider's fixes, option B of
three (A no change; B the three fixes: this reading, who is told, no notice lost; C fixes 1 and 3 only). The owner's
uses-file idea (a file per module written at its job) was built and tested: same answers, little gain once kinds are worked
out once. Researched in `process/research/notify-out-of-memory-23nov.md` and
`process/research/notify-slow-early-provider-25nov.md`.

**The owner's words.** On the first repair: "Decision: B" — 23 November 2026 (a comment on his page, on option B).
On reading only what a merge can affect: "The huge need for memory by this tool leaves me wondering if the tool is properly designed for
the purpose it serves. Is there a more efficient design for this tool that can meet all requirements?" — 23 November
2026 (conversation). "Decision: D" — 23 November 2026 (a comment on his page, on option D).
On the early provider's merge (the three fixes): "Before we bring civicsmith over to the latest version, there seems to be a question about the
amount of time it takes for the tool that notifies users that a provider has changed. This tool seems to take a VERY long
time - unreasonably long. Research this to understand what we can do to make the tool go as fast as it can while doing
the task correctly." — 25 November 2026 (conversation). "We know it's slow. We also know from looking at the code why it's
slow. What we need to figure out is how to meet the tool's requirements much faster than how it does it now." — 25
November 2026 (conversation). "Decision: B, as recommended" — 25 November 2026 (in PROCESS #12's session, on the options
for this item).
