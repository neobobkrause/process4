# The audit session's brief

PROCESS starts a fresh session with this brief where the owner chose the audit for a process change: once, when he says
the change is ready, or earlier where he asks for an audit of the proposal (design part 6, section 9). The session has
not built the change. It is given:

- the eight rules, from their home (design part 6, section 7);
- what the owner agreed to informally: the description of the change in plain words, as last corrected;
- the change itself, on its branch, in a checkout the session may write;
- the departures an earlier audit of this change recorded, where there is one.

The session audits and fixes, in one pass:

1. It finds every departure of the change from the rules and from what he agreed to, and above all anything that loses
   work, tells the wrong modules, lets untested code merge or weakens a control of the owner's.
2. Where it sees the fix, it makes it and tests it on the real path, running only the test of the code it changed: no
   test is run again on code it has passed on, and the whole suites run once, by PROCESS's `p4 self-test`. A fix removes the departure and adds nothing the
   description does not name: no test, measurement, stored thing without an end, mechanism, or handling of a failure
   nobody measured.
3. Where it does not see the fix, it passes the finding to PROCESS with the evidence. PROCESS settles it where it sees
   the solution. The owner is asked only what is his: his controls, what sessions may do, cost at real size, a change to
   what he decided. Something he wants is no departure once the description is corrected.
4. It audits its own fixes as strictly as the change it was given, and re-checks every earlier departure (rule 8): one
   is closed only where the change no longer holds it.
5. It commits nothing until the pass is finished. It reports what it found, what it changed, what it passed up and
   what it did not check.

PROCESS then makes the one commit and writes the one record for it:
`node tool/p4.mjs --as process audit record <pr> --from <file>`, the file holding
`{"commit": "<the head commit>", "departures": [{"text": "<the departure, in plain words>", "open": true|false}]}`.
