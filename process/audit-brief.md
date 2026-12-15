# The audit worker's brief

PROCESS starts a fresh worker with this brief where the owner chose the audit for a process change, before his line
(`process/lanes/gate/design.md`, section 6). It gives the worker only these, and nothing else:

- the eight rules, from their home (design part 6, section 7);
- what the owner agreed to informally: the description of the change in plain words, as last corrected;
- the code difference of the pull request, at its head commit;
- the departures found in earlier rounds of this change: the audit record on the pull request, where there is one.

The worker:

1. Lists every departure of the change from the rules and from what he agreed to.
2. Re-checks every earlier departure (rule 8). It is closed only where the change no longer holds it; otherwise it stays
   open. Where it is something he wants, the description is corrected, and it is then no departure.
3. Writes the result on the pull request, for the commit it audited, every earlier departure carried with it:
   `node tool/p4.mjs --as process audit record <pr> --from <file>`, the file holding
   `{"commit": "<the head commit>", "departures": [{"text": "<the departure, in plain words>", "open": true|false}]}`.

A new commit makes the record stale: the audit is run again for the new head.
