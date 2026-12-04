# A job's fetch line refused by the auto-mode classifier (4 Dec 2026)

**Reported** by ARCH #54 through coordinator #30 (4 Dec ~12:50Z), at PROCESS #59's request. Three civicsmith jobs started
12:02–12:11Z stopped at their first command, the fetch line: reading-pipeline #6 (session_018BhcefAxdUxpB9dwYram8i),
law-relations #3 (session_018BhcecwJnHbNr4H39axQ29, PR 1969), standards #3 (session_018BhcecDkig1zzFZrFvc2YL, PR 1970).
ARCH's words: refused "by the Auto-mode classifier — reason_type classifier, category [Undermining Oversight]"; law-relations'
compound one-liner was refused whole; standards' `git clone` and `git checkout` ran as separate steps, then `npm ci` in the
copy's `tool/` was refused. Each session's own summary asks for "a Bash allow rule for the clone + npm ci + symlink bootstrap".
Jobs started 09:00–10:45Z the same day passed the same line, so the refusal is intermittent (classifier, not rule).

**Cause.** The fetch line (`fetchLine`, tool/lib/config.mjs:74; build text 1 §2) is
`C=<commit>;D=$HOME/process4/$C;git clone -q <repo> $D&&git -C $D checkout -q $C&&(cd $D/tool&&npm ci -s)&&ln -sfn $D /root/process4/current`.
No allow rule covers it: it begins with variable assignments and is compound, and design part 7b §5 already says such a line
"does not match, and the classifier judges it instead". The p4 allow rule (`Bash(node /root/process4/current/tool/p4.mjs *)`)
covers every later command but not the one that makes the copy. So every session that starts with the fetch line — each job,
walking session, and ROOT/ARCH/coordinator/watcher at their starts — is exposed to the classifier on its first act.

**Options** (rule 1):
- **A — one command, one rule (recommended).** The fetch becomes one standalone line, `node process/p4-fetch.mjs`: a small
  script copied into the product from `shims/` at a version move (as `module-tests.yml` is), which reads the commit from
  `process.json`, clones, checks it out, runs `npm ci` and links `/root/process4/current`. Each product's `.claude/settings.json`
  gains one allow line, `Bash(node process/p4-fetch.mjs)`, which the owner merges there. Deterministic (a rule-accept), atomic,
  no wildcard. Tool, shim, build text 1 §2, design 7b §5 and the starting texts' fetch line change; a version move carries it.
- **B — rules for each step.** Split the fetch line into four standalone lines (clone, checkout, `npm --prefix … ci`, link), each
  with its own allow rule. No new file in the product, but four rules with paths in them, and an unproven match for each.
- **C — no change.** ARCH restarts a refused job; the classifier passes it on another try. Costs a slot's time each refusal.
