# Approved changes to Process4

This file holds the owner's decision on each change to Process4, one line for each change. A line reaches this file only
by an edit the owner approves in Claude Code's own dialog. Nothing but a line of the form below counts as his decision.

## The form of a line

One line, six fields separated by " | ", in this order, with nothing else on the line:

    <date> | pull request <number> | approved: <yes or no> | full path: <yes or no> | audit: <yes or no> | version: <what is approved>

- date: the day he approved it, written YYYY-MM-DD.
- pull request: the number of the change's pull request in this repository.
- approved: yes or no.
- full path: yes where a design was put to him and then built; no otherwise.
- audit: yes where the final audit must stand before the change is merged; no otherwise.
- version: what exactly is approved: the word "commit" and the 40-character final commit of the change's pull
  request, so nothing can be added after his approval without a new line.

Where two lines name one pull request, the later one rules.

## The lines

2026-12-15 | pull request 872 | approved: yes | full path: no | audit: yes | version: note process/research/selftest-paths-15dec.md f773dd76b1deec613213272d919bb37f1d805093
2026-12-15 | pull request 875 | approved: yes | full path: no | audit: yes | version: note process/research/gate-line-last-15dec.md cb10f111fb0a7a7737b13e54e7ffbaaa59b35421
2026-12-15 | pull request 880 | approved: yes | full path: no | audit: yes | version: commit d076e16dabb4da45ad29d2557b1260ed6268d71e
2026-12-15 | pull request 883 | approved: yes | full path: no | audit: yes | version: commit 936b292adf1f07b065b936d2e3ffab703d5465df
2026-12-16 | pull request 885 | approved: yes | full path: no | audit: no | version: commit 1b32e611611c9977c96bb060a2f92fa8824924c8
2026-12-16 | pull request 886 | approved: yes | full path: no | audit: no | version: commit a7e9fb2283ac0b6dd65941e01415594db5654ca8
