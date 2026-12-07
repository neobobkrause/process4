// Runs of the simulator in a process of their own (sim.test.mjs runs several side by side: processes, not threads, as each
// command forks git, and a fork of a smaller process is cheaper). Its argument lists the runs, as JSON: { seed, steps } for a
// generated run, or { scenario } for a reproduction (scenarios.mjs). Prints each run's violations, acts and outcomes as JSON.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SCENARIOS } from './scenarios.mjs';
import { simulate } from './simulate.mjs';

process.env.P4_SPOOL_DIR = mkdtempSync(join(tmpdir(), 'p4-sim-spool-'));
const out = [];
for (const run of JSON.parse(process.argv[2])) {
  const sc = run.scenario ? SCENARIOS[run.scenario] : null;
  const r = sc ? simulate({ acts: sc.acts, product: sc.product }) : simulate({ seed: run.seed, steps: run.steps });
  r.world.cleanup();
  out.push({ ...run, violations: r.violations, acts: r.acts, outcomes: r.outcomes, ms: r.ms });
}
rmSync(process.env.P4_SPOOL_DIR, { recursive: true, force: true });
process.stdout.write(JSON.stringify(out));
