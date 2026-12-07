// Short hand-made sequences, each the least the simulator needs to break one guarantee on today's code (the reproductions
// of process/research/simulator-findings-07dec.md). Replayed by run.mjs --scenario <name>. Pull request 1 is the GitHub
// shared-state issue, so a run's first job is pull request 2. `dt` is the clock's move, in minutes, before the act.
import { MODULES } from './product.mjs';

const a = (kind, role, args = [], dt = 1) => ({ kind, role, args, dt });
const handout = (dt) => a('handout', 'arch', [], dt);
const work = (n, change = false) => a('work', 'job', [n, { change }]);
const test = (n, pass = true, dt = 1) => a('test', 'job', [n, { pass }], dt);
// Every module converted; only the named ones with a requirement not yet met.
const only = (unmet) => ({ convertedModules: MODULES, unmet });

export const SCENARIOS = {
  // G1, G7: a merge whose notice tells modules with no open job writes their waiting work to the GitHub issue; next-job reads
  // the store's record, so neither module is offered, and round-done says the round is done.
  notice: { product: only({ orders: 1 }), acts: [handout(), work(2, true), test(2), a('ready', 'job', [2]), a('merge', 'arch', [2])] },
  // G3: a test run made in a store outage waits in the job session's spool; the session is archived; the run is lost.
  spool: { product: only({ orders: 1 }), acts: [handout(), work(2), a('outage', 'store', ['down']), test(2), a('outage', 'store', [null]), a('archive', 'harness', [2])] },
  // G3: two passing runs at one head in one minute are one fact (the key names the minute, not the run).
  twice: { product: only({ orders: 1 }), acts: [handout(), work(2), test(2), test(2, true, 0)] },
  // G4: a recorded pass frees the job's running slot before the job is marked ready; a fourth job starts on three slots.
  slots: { product: only({ clock: 1, dates: 1, orders: 1, stock: 1 }), acts: [handout(), handout(), handout(), work(2), test(2), handout()] },
  // G5: the owner's stop written while the store refuses writes waits in the owner's spool; ARCH, reading the store, hands
  // out a job while the stop stands.
  stop: { product: only({ orders: 1 }), acts: [a('outage', 'store', ['write5xx']), a('stop', 'owner', [true]), a('outage', 'store', [null]), handout()] },
  // G6: at bring-up the store's plan holds every converted module needing work, which next-job does not offer; a pass on a
  // draft shows "merges" on the panel, which merge refuses.
  shown: { product: only({ orders: 1 }), acts: [handout(), work(2), test(2)] },
  // G7: a round opened while the store refuses writes: the tool says it opened; the store holds the old round and its frontier.
  round: { product: only({ orders: 1 }), acts: [handout(), work(2), test(2), a('ready', 'job', [2]), a('merge', 'arch', [2]), a('outage', 'store', ['write5xx']), a('round', 'arch'), a('outage', 'store', [null]), a('develop', 'arch', ['dates'])] },
};
