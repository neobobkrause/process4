### Subject: Special-purpose rounds send no notices; one full round follows

**The rule as it now stands.** A purpose may be set to send no notices. Under it a merge does everything a merge does
(its record, the module's uses and interface data made current, the freed slot) and tells no module. The conversion,
fixes and refactoring purposes are run this way. The first general purpose after them is a full round: every module is
told that the interfaces it uses may have changed, so each module's tests are run once by the tool, and a job is made
only where those tests fail or a requirement is unmet; a merge in that round tells only what will not otherwise be
tried after it. The round after it runs only told jobs. The switch is built on the present version now; the full round
is built with the second iteration of the store and notice design. The design files are brought to this rule when the
switch is built.

**Why.** Through these rounds interfaces change most and the notice work cost about five minutes a merge on civicsmith,
with 648 notices waiting on 41 modules at the end of round 6. One full round answers all of it at once. The research:
`process/research/to-the-rule-14dec/no-notice-rounds.md`. It adds no test, gate, review or stop: it removes notices
from named rounds and uses the tests the design already has.

**The owner's words.** 14 December 2026, in PROCESS #92's session. His suggestion, unmarked: "The conversion purpose has
been completed, as has the fixes purpose. The next special purpose is the refactoring round. I want to suggest that all
of these rounds be considered as being run without notices, and then when the first general purpose round is run after
the refactoring every module be marked to run. This full round would run all tests, address all unmet requirements, but
notify only those modules earlier in the order so that the next round would run only told jobs." On PROCESS's reading
that every module would get a job, unmarked: "Actually, what I was suggesting is that every module be told that the
interfaces it uses have potentially changed. If I understand you're design, this would cause a checker to run for every
module, and those modules that have tests that fail would then have a job created." Then: "Decision: A", of the options
PROCESS had put on his standing page: A build "no notices" now on today's version and the full round with the new
design; B build both now on today's version; C build both only with the new design; no change.
