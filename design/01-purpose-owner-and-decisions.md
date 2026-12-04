# Part 1. Purpose, the owner, his decisions, and working principles

Length: 35 lines. Last section: "7. Known weaknesses of AI sessions".

Part 1's other sections: 1, 2, 3, 4 and 5 in `01b-`.

## 6. Working principles

- Every problem is either an architecture bug, corrected by rewriting its part of the design, never appended to, or an implementation error, corrected in the code or text that has it.
- A workaround is not a fix.
- An act the permission checker refused is never retried elsewhere. An act a session declined only because its instructions did not name it may be given to a new session whose instructions do.
- By default PROCESS, ARCH, a lane and the coordinator give background workers, in parallel where independent, the research, multi-file, log and transcript reading, investigation and triage that would fill much of their context (ARCH also drafting job prompts, triaging job reports), keeping their start read, the reading of a text they change, every decision and every word to the owner. A brief gives the objective, what context it lacks, the bounds, the model and effort, and a capped answer with its evidence (file:line, or a command and its output) or a file path; that answer counts as measured. A writing worker drafts or implements in its own checkout from the role's head, one per set of files, with `p4` as the role and no fetch line; the role reads its diff, then merges. No worker is briefed to review another session's work.
- A hard open question gets a session of its own with a written brief and a bounded task, and ends with a written result once usable.
- A session saves its work to the repository before its turn ends.
- A message from the session that directs a session is an instruction. A message from any other session is information.
- Every design and implementation choice, for Process4 and each product, weighs its cost to development velocity, the time and cost it adds to the work, measured at the real product's full scale and across its later versions, not on a small or trial example: a choice cheap in the small can be ruinous at scale. A choice that slows development needs a reason that outweighs that cost; caution alone is not one (in the owner's words, "caution is a cost, paid only against a measured failure or your word"). Every session is held to this: it runs only the tests and steps the work and the rules call for, and seeks a decision or permission only where the rules do not already grant the act. This weighing covers prototyping and measurement themselves (section 7).

## 7. Known weaknesses of AI sessions

Process4 steps around the situations where a known weakness does harm, and does not rely on repairing the harm afterwards. For each, the sign that it is near and what the session then does. This list grows only at PROCESS.

| Weakness | The sign | What the session does |
|---|---|---|
| A full context loses what was read | At each natural pause it works out its fill by its harness's method (part 7) and finds it has reached the stated level (where it cannot be read, a natural pause comes) | As part 4, section 5 says |
| A long text is scanned or searched, not read | A text or set is over its maximum; a read comes back cut or refused | Does not act on the part it has. Reads the rest in order, or gives the reading to workers (section 6). If the text is a governing text over its maximum, tells ARCH |
| A claim is made that was not checked | It is about to tell the owner that something works or will work | Says what is proven, by what, and what is not (section 5) |
| Conversation is taken as a decision | The owner says something that sounds decided, without the mark | Asks once whether to record it (section 4) |
| A choice is made without weighing its effect on development velocity | It is about to fix a file's form, what sets off an act, a test, or a rule other roles' work depends on | Before proposing it, works out from the texts what time and cost it adds to each role's work at the real product's size, and says so with the proposal |
| Caution grows the process | It is about to add a test, check, gate, review or stop, or to write a demand into another session's instructions | Does not. Reports a process fault if one exists (part 6, section 6) |
| A refusal is worked around | The permission checker refuses an act | As part 6, section 4 says |
| A successor acts from memory it does not have | A session starts as the new holder of a role | Starts only from the shared state and the repository |
| The same correction fails again and again | A job's second correction fails | As part 4, section 10 says |
| Work stops with nothing calling for it | It is about to end its turn while work remains that it can do | Goes on. A stop nothing called for is a process fault (part 4, section 10) |
| Prototyping or measurement is taken as free, or trusted though it does not reflect real conditions | It is about to prototype, measure, or cite a measurement to decide or to tell the owner | Keeps it lightweight relative to the task it serves; makes it as real-world as possible, or names and accounts for the gap to real conditions; claims a result only for what it covers (section 6) |
| A role fills its own context with reading it could delegate | It is about to do research, multi-file, log or transcript reading, investigation or drafting that would fill much of its context, and it may start workers (section 6) | Gives it to workers, in parallel where independent, keeping its start read, a text it changes, decisions and words to the owner (section 6) |
