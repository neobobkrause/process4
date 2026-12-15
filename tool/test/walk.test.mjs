// The walk commands on a product with a store (tool/lib/walk.mjs): walks are unchanged by the store and notice design of 14
// December 2026 (section 10); the walk issue stays on GitHub; the round, the owner's stop, the modules told of a change and each
// module's users are read from the store (on workerd, through Miniflare).
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { walkOpen, walkClose, walkWrite, walkRead, walkText, walkAreas } from '../lib/walk.mjs';
import { git } from '../lib/util.mjs';
import { useRows } from '../../service/src/store/rows.mjs';
import { config, ctxFor, fakeGitHub, makeRepo } from './helpers.mjs';
import { failure, startStore } from './build-records-helpers.mjs';

let s;
before(async () => { s = await startStore(); process.env.P4_STATE_KEY = s.keys.writer; });
after(() => s.stop());

// orders uses pricing uses dates, as their uses rows in the store say. orders names areas (a screen and a journey), the others
// name none.
const uses = (providers) => ({ uses: providers.map((p) => ({ provider: p, item: 'x', type: 'call', where: [] })) });
let n = 0;
async function product({ converted = ['dates', 'pricing', 'orders'], rows = { pricing: uses(['dates']), orders: uses(['pricing']) } } = {}) {
  const name = `walk-${process.pid % 1000}-${++n}`;
  const root = makeRepo({
    'process.json': config({ walks_folder: 'lanes/ux/walks/', state: { url: s.url, product: name } }),
    'process/modules/order.txt': 'dates\npricing\norders\n',
    'process/modules/dates.json': { name: 'dates', files: ['src/dates/'], tests: ['test/dates/'] },
    'process/modules/pricing.json': { name: 'pricing', files: ['src/pricing/'], tests: ['test/pricing/'] },
    'process/modules/orders.json': { name: 'orders', files: ['src/orders/'], tests: ['test/orders/'] },
    'process/modules/dates.md': '- **R1** [met] a day is 1 to 31.\n',
    'process/modules/pricing.md': '- **R1** [met] a price is whole pence.\n',
    'process/modules/orders.md': '- **R1** [met] the basket shows the total. (screen: Checkout / basket)\n- **R2** [met] a buyer can check out. (journey: Buy a thing step 2)\n',
    'test/orders/walk/internal/basket.test.mjs': 'requirement: orders 1\nfollows: screen Checkout / basket / total\nexpects: the total is shown\n',
    'test/orders/walk/external/buy.test.mjs': 'requirement: orders 2\nfollows: journey Buy a thing / step 2\nexpects: the order is placed\n',
  });
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  const modules = ['dates', 'pricing', 'orders'];
  for (const m of modules) await s.post(name, '/fill/rows', { module: m, uses: { put: useRows(m, rows[m] ?? { uses: [] }) }, interface: { put: [] } });
  // the fill enters the default purpose, which sends notices: each converted module is told of its whole module
  await s.post(name, '/fill', { commit: git(['rev-parse', 'HEAD'], { cwd: root }), modules: modules.map((m, place) => ({ name: m, place, converted: converted.includes(m) })), round: { tranche: 't1', number: 2 } });
  const gh = fakeGitHub();
  return { root, gh, name, ...ctxFor(root, gh) };
}
const issueOf = (t) => t.gh.createIssue('o/product', { title: 'Process4 walk: t1 / round 2 / internal', body: 'x', labels: ['process4-walk'] }).number;

test('walk write writes a walking session comment and rewrites it in place', async () => {
  const t = await product();
  const issue = issueOf(t);
  const f = join(t.root, 'c.txt');
  writeFileSync(f, 'walk: t1 / 2 / internal\narea: Checkout | walked to the end | flaws: 0\n');
  assert.equal(walkWrite(t.ctx, issue, { _: [], session: 1, from: f }), 0);
  let mine = t.gh.s.comments.filter((c) => c.on === issue && c.body.startsWith('<!-- process4-walk-session: 1 -->'));
  assert.equal(mine.length, 1);
  assert.match(mine[0].body, /walked to the end/);
  writeFileSync(f, 'walk: t1 / 2 / internal\narea: Checkout | walked to the end | flaws: 1\n\nflaw: t1-2-I-1-1\nkind: does not match the Screens document\n');
  walkWrite(t.ctx, issue, { _: [], session: 1, from: f });
  mine = t.gh.s.comments.filter((c) => c.on === issue && c.body.startsWith('<!-- process4-walk-session: 1 -->'));
  assert.equal(mine.length, 1, 'still one comment');
  assert.match(mine[0].body, /flaws: 1/);
});

test('walk read prints the comments and a single flaw; walk close closes the issue', async () => {
  const t = await product();
  const issue = issueOf(t);
  const f = join(t.root, 'c.txt');
  writeFileSync(f, 'walk: t1 / 2 / internal\nflaw: t1-2-I-1-1\nkind: does not match the Screens document\narea: Checkout\nobservation: t1-2-I-1-O1\narea: Checkout\n');
  walkWrite(t.ctx, issue, { _: [], session: 1, from: f });
  t.out.length = 0;
  walkRead(t.ctx, issue, 't1-2-I-1-1');
  const printed = t.out.join('\n');
  assert.match(printed, /flaw: t1-2-I-1-1/);
  assert.doesNotMatch(printed, /observation:/);
  assert.equal(walkClose(t.ctx, issue), 0);
  assert.equal(t.gh.s.issues.find((i) => i.number === issue).state, 'closed');
});

test('walk areas lists the screen pages and journeys of the modules a notice waits for, and of the users of one that names none', async () => {
  // every module told: orders names its own areas
  let t = await product();
  walkAreas(t.ctx);
  let out = t.out.join('\n');
  assert.match(out, /candidate areas for t1 round 2/);
  assert.match(out, /internal areas[\s\S]*Checkout <- orders \(requirement\), orders \(step header\)/);
  assert.match(out, /external areas[\s\S]*Buy a thing <- orders \(requirement\), orders \(step header\)/);
  // only pricing told (the others not yet converted): it names none, so its user orders' areas, from the store's uses rows
  t = await product({ converted: ['pricing'] });
  walkAreas(t.ctx);
  out = t.out.join('\n');
  assert.match(out, /Checkout <- orders/);
  // orders no longer uses pricing: pricing's areas are none
  t = await product({ converted: ['pricing'], rows: { pricing: uses(['dates']), orders: uses(['dates']) } });
  walkAreas(t.ctx);
  assert.doesNotMatch(t.out.join('\n'), /orders/);
});

test('R26: walk open is refused while the owner\'s stop stands; walk open and walk text need what the store\'s round row does not hold, and say so', async () => {
  const t = await product();
  await s.post(t.name, '/stop', { stopped: true, words: 'halt' });
  assert.match(failure(() => walkOpen(t.ctx, 'internal')), /stop stands/);
  await s.post(t.name, '/stop', { stopped: false, words: 'go' });
  assert.match(failure(() => walkOpen(t.ctx, 'internal')), /issue number, areas and walking sessions/);
  assert.equal(t.gh.s.issues.length, 0, 'no issue is opened');
  assert.match(failure(() => walkText(t.ctx, 1)), /issue number, areas and walking sessions/);
});
