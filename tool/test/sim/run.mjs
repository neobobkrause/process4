#!/usr/bin/env node
// A long run of the simulator: node tool/test/sim/run.mjs <seed> <steps> [--trace] [--no-shrink] [--mix <x>] [--shrink-seconds <s>]
// or one reproduction: node tool/test/sim/run.mjs --scenario <name> (scenarios.mjs)
// Prints a summary of the violations by guarantee, the first failing step of each, and the shortest sequence the shrinker
// cut it to (load-bearing-07dec, option B1). Exit 1 where any guarantee broke.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { actName, shrink, simulate, summary } from './simulate.mjs';
import { SCENARIOS } from './scenarios.mjs';

const args = process.argv.slice(2);
const flag = (k) => args.includes(k);
const val = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const [seed = '1', steps = '200'] = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && ['--mix', '--shrink-seconds', '--scenario'].includes(args[i - 1])));
process.env.P4_SPOOL_DIR = mkdtempSync(join(tmpdir(), 'p4-sim-spool-'));
process.on('exit', () => rmSync(process.env.P4_SPOOL_DIR, { recursive: true, force: true }));

// --scenario <name>: replay one of scenarios.mjs (a reproduction) with its trace, and say which guarantees it broke.
const scen = val('--scenario', null);
if (scen) {
  const sc = SCENARIOS[scen] || (console.error(`no scenario ${scen}; there are: ${Object.keys(SCENARIOS).join(', ')}`), process.exit(2));
  const r = simulate({ acts: sc.acts, product: sc.product, trace: (l) => console.log(l) });
  r.world.cleanup();
  const g = [...new Set(r.violations.map((x) => x.g))];
  console.log(`scenario ${scen}: ${r.acts.length} acts; ${g.length ? `broke ${g.map((x) => `G${x}`).join(', ')}` : 'every guarantee held'}`);
  process.exit(g.length ? 1 : 0);
}
const r = simulate({ seed: Number(seed), steps: Number(steps), mix: Number(val('--mix', 1)), trace: flag('--trace') ? (l) => console.log(l) : null });
r.world.cleanup();
console.log(`seed ${seed}: ${r.acts.length} steps in ${(r.ms / 1000).toFixed(1)} s; acts ${r.outcomes.ok} ok, ${r.outcomes.refused} refused, ${r.outcomes.crash} crashed`);
const s = summary(r.violations);
if (!Object.keys(s).length) { console.log('every guarantee held'); process.exit(0); }
for (const [g, x] of Object.entries(s)) {
  console.log(`\nG${g} ${x.name}: ${x.count} violation(s); first at step ${x.first.step} (${x.first.act})`);
  console.log(`  ${x.first.what}${x.first.detail ? `\n  [${x.first.detail}]` : ''}`);
  for (const [k, n] of [...x.kinds].sort((a, b) => b[1] - a[1]).slice(0, 6)) console.log(`  ${n} x ${k}`);
  if (flag('--no-shrink')) continue;
  const short = shrink(r.acts, Number(g), { seconds: Number(val('--shrink-seconds', 120)) });
  if (short) console.log(`  shortest sequence found (${short.acts.length} acts, ${short.tries} replays):\n${short.acts.map((a, i) => `    ${i + 1}. ${actName(a)} (+${a.dt} min)`).join('\n')}`);
}
process.exit(1);
