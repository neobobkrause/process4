// The simulator in the tool's own suite (process/research/load-bearing-07dec.md, option B1): a small product, GitHub in
// memory and the store's real fold and views (test/sim/), driven through generated sequences of the REAL commands — jobs
// handed out, worked, tested, blocked, told, merged; the owner's stop; store outages; repeated commands; reconcile; sessions
// archived mid-job — with the eight guarantees of load-bearing build management checked after every step; and the short
// reproductions of each guarantee today's code breaks (sim/scenarios.mjs). The runs go side by side, one process each
// group. A guarantee today's code breaks is a `todo` naming its work item, so it runs and reports without failing the suite
// (process/research/simulator-findings-07dec.md); each that holds is an ordinary test. Long runs, a trace, and the shortest
// failing sequence: node tool/test/sim/run.mjs <seed> <steps> [--trace]; one reproduction: --scenario <name>.
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { GUARANTEES } from './sim/checks.mjs';
import { SCENARIOS } from './sim/scenarios.mjs';

// Each real command costs git work and, for push and test, the TypeScript reader: about a fifth of a second a step. So the
// suite runs three short seeds and the reproductions (but `shown`, whose faults the others show too), in four processes;
// run.mjs runs the long ones.
const STEPS = 25;
const GROUPS = [
  [{ seed: 1, steps: STEPS }, { scenario: 'stop' }, { scenario: 'held' }],
  [{ seed: 2, steps: STEPS }, { scenario: 'spool' }],
  [{ seed: 3, steps: STEPS }, { scenario: 'twice' }, { scenario: 'again' }],
  [{ scenario: 'notice' }, { scenario: 'slots' }, { scenario: 'round' }],
];

// The guarantees today's code breaks, each with its work item (the findings report names each cause, file and line, and the
// reproduction that shows it). Decision 6 (fail if not recorded, no spool) cleared G5, and the spool parts of G3 and G7; the
// store decides, part 1 (notify's waiting work through the record store; the panel and ask name next-job's own pick) cleared G1
// and G6's next start; part 2 (the store told of a job's ready mark and its heads; a held-flaw job's unblock lets it go on)
// cleared G4, G6 (a, d) and G7; part 3 (a test run's key names it by the id `p4 test` makes; close records the job's own
// facts first; the store counts a job ready again after its block only once next-job hands it out) cleared G3; a module's
// standing pass (state import/reconcile read the newest merged job's test record of each converted module with no work, and
// the store keeps it on the ended job) cleared G6 (b), the last. None is left.
const TODO = {};

let runs;
before(async () => {
  const worker = fileURLToPath(new URL('./sim/worker.mjs', import.meta.url));
  const done = await Promise.all(GROUPS.map((runsOf) => new Promise((resolve, reject) => {
    const ch = spawn(process.execPath, ['--no-warnings', worker, JSON.stringify(runsOf)], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    ch.stdout.on('data', (d) => { out += d; });
    ch.stderr.on('data', (d) => { err += d; });
    ch.on('close', (code) => { try { resolve(JSON.parse(out)); } catch { reject(new Error(`the simulator exited ${code}: ${err.split('\n').filter((l) => !/^p4: waiting/.test(l)).join('\n').slice(-2000)}`)); } });
  })));
  runs = done.flat();
});

const name = (r) => (r.scenario ? `scenario ${r.scenario}` : `seed ${r.seed}`);
const of = (g) => runs.flatMap((r) => r.violations.filter((x) => x.g === g).map((x) => ({ run: name(r), ...x })));
const say = (list) => list.slice(0, 6).map((x) => `${x.run}, step ${x.step} (${x.act}): ${x.what}${x.detail ? ` [${x.detail}]` : ''}`).join('\n');

test('the simulator drives the real commands: every act an outcome or a refusal, none a crash; jobs open, merge and are told', () => {
  for (const r of runs) {
    // a command the store did not record is run again once it answers, as a step of its own (`rerun`): not counted here
    assert.equal(r.acts.filter((a) => !a.rerun).length, r.scenario ? SCENARIOS[r.scenario].acts.length : STEPS, `${name(r)} ran every step`);
    assert.ok(r.outcomes.ok > r.outcomes.refused, `${name(r)}: most acts go through (${JSON.stringify(r.outcomes)})`);
  }
  assert.ok(runs.some((r) => r.acts.some((a) => a.kind === 'merge')), 'some run merges');
  const crashes = of(0);
  assert.equal(crashes.length, 0, say(crashes));
});

for (const [g, words] of Object.entries(GUARANTEES)) {
  test(`G${g} ${words}, after every step of every run`, TODO[g] ? { todo: TODO[g] } : {}, () => {
    const list = of(Number(g));
    assert.equal(list.length, 0, `${list.length} violation(s):\n${say(list)}`);
  });
}
