// Short hand-made sequences, each the least the simulator needed to break one guarantee (the reproductions of
// process/research/simulator-findings-07dec.md); those a change has cleared stay, to show the guarantee holding there. Replayed by run.mjs --scenario <name>. Pull request 1 is the GitHub
// shared-state issue, so a run's first job is pull request 2. `dt` is the clock's move, in minutes, before the act.
import { MODULES } from './product.mjs';

const a = (kind, role, args = [], dt = 1) => ({ kind, role, args, dt });
const handout = (dt) => a('handout', 'arch', [], dt);
const work = (n, change = false) => a('work', 'job', [n, { change }]);
const test = (n, pass = true, dt = 1) => a('test', 'job', [n, { pass }], dt);
// Every module converted; only the named ones with a requirement not yet met.
const only = (unmet) => ({ convertedModules: MODULES, unmet });

export const SCENARIOS = {
  // G1, G7 (cleared by the store decides, part 1): a merge whose notice tells modules with no open job used to write their
  // waiting work to the GitHub issue, while next-job reads the store's record: neither module was offered, and round-done said
  // done. Now notify writes it through the record store; the refill hands out one, and round-done says not done.
  notice: { product: only({ orders: 1 }), acts: [handout(), work(2, true), test(2), a('ready', 'job', [2]), a('merge', 'arch', [2])] },
  // G3 (cleared by decision 6): a test run made in a store outage used to wait in the job session's spool, lost when the session
  // was archived. Now the test fails, not recorded; the job runs it again once the store answers, which records the run.
  spool: { product: only({ orders: 1 }), acts: [handout(), work(2), a('outage', 'store', ['down']), test(2), a('outage', 'store', [null]), a('archive', 'harness', [2])] },
  // G3 (cleared by the store decides, part 3): two passing runs at one head in one minute used to be one fact (the key named
  // the minute). Now each run's key names it by the id `p4 test` makes and writes in its test record.
  twice: { product: only({ orders: 1 }), acts: [handout(), work(2), test(2), test(2, true, 0)] },
  // G4 (cleared by the store decides, part 2): a recorded pass used to free the job's running slot before the job was marked
  // ready, and a fourth job started on three slots. Now the job runs (in-progress, its slot held) until marked ready.
  slots: { product: only({ clock: 1, dates: 1, orders: 1, stock: 1 }), acts: [handout(), handout(), handout(), work(2), test(2), handout()] },
  // G6 (d), G7 (cleared by the store decides, part 2): orders, blocked on dates, goes on when dates merges; its third failed run
  // holds it (held-flaw, a design question with ARCH). It used to be marked ready on GitHub while the store held it, and its
  // own push --unblocked put the store at needs-work with its pull request open (round-done said done). Now ready refuses the
  // mark while the store holds it, and the unblock lets the job go on in the store too; it passes, is marked and merges.
  held: {
    product: only({ dates: 1, orders: 1 }),
    acts: [handout(), handout(), work(3), a('block', 'job', [3, 'dates']), work(2), test(2), a('ready', 'job', [2]), a('merge', 'arch', [2]),
      test(3, false), test(3, false), test(3, false), work(3), test(3), a('ready', 'job', [3]), a('round', 'arch'), a('unblock', 'job', [3]),
      a('round', 'arch'), test(3), a('ready', 'job', [3]), a('merge', 'arch', [3])],
  },
  // G6 (the store decides, part 3; seed 6): orders, blocked on dates, is ready again when dates merges, and waits for a slot
  // (stock, report and audit run on three). The store took its slot back at the merge and showed four in use, next-job three.
  // Now the store, too, counts it only once next-job hands it out again (the round record's `restarted`).
  again: {
    product: only({ dates: 1, orders: 1, stock: 1, report: 1, audit: 1 }),
    acts: [handout(), handout(), a('block', 'job', [3, 'dates']), handout(), handout(), work(2), test(2), a('ready', 'job', [2]), handout(), a('merge', 'arch', [2])],
  },
  // G5 (cleared by decision 6): the owner's stop written while the store refuses writes used to wait in the owner's spool while
  // ARCH handed out work. Now `state write stop` fails; the owner sets it again once the store answers, and next-job declines.
  stop: { product: only({ orders: 1 }), acts: [a('outage', 'store', ['write5xx']), a('stop', 'owner', [true]), a('outage', 'store', [null]), handout()] },
  // G6: at bring-up the store's plan used to hold every converted module needing work, which next-job does not offer (b,
  // cleared by the module's standing pass: import reads each such module's newest merged job's test record, and the first
  // round's boundary settles it); a pass on a draft used to show "merges" on the panel, which merge refuses (a, cleared by
  // part 2).
  shown: { product: only({ orders: 1 }), acts: [handout(), work(2), test(2)] },
  // G7 (its spool part cleared by decision 6): a round opened while the store refuses writes used to say it opened while the
  // store held the old round. Now round open fails; ARCH opens it again once the store answers.
  round: { product: only({ orders: 1 }), acts: [handout(), work(2), test(2), a('ready', 'job', [2]), a('merge', 'arch', [2]), a('outage', 'store', ['write5xx']), a('round', 'arch'), a('outage', 'store', [null]), a('develop', 'arch', ['dates'])] },
};
