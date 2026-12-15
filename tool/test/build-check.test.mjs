// The check session on the new store (tool/lib/build/check.mjs): real git repositories, the product's real tests run by
// `node --test`, and the store on workerd. The GitHub given fails at any call: a check writes nothing in GitHub (R25).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { git } from '../lib/util.mjs';
import { productFiles } from './helpers.mjs';
import { failure, product, pushShared, startStore } from './build-records-helpers.mjs';
import { checkNextCmd, checkTextCmd } from '../lib/build/check.mjs';

let s;
before(async () => { s = await startStore(); });
after(() => s.stop());

const files = (over = {}) => ({
  ...productFiles(),
  'test/dates/d.test.mjs': "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\nimport { d } from '../../src/dates/index.mjs';\ntest('d', () => assert.equal(typeof d, 'number'));\n",
  'test/orders/a.test.mjs': "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\nimport { o } from '../../src/orders/index.mjs';\ntest('o', () => assert.equal(typeof o, 'number'));\n",
  'test/orders/b.test.mjs': "import { test } from 'node:test';\ntest('b', () => {});\n",
  ...over,
});
const USES = { orders: { uses: [{ provider: 'dates', item: 'd', type: 'call', where: [{ file: 'src/orders/index.mjs', line: 2 }] }] } };
const checker = async (p, name = 'check-1') => {
  await s.post(p.name, '/session', { id: name, role: 'check' });
  p.ctx.role = 'check';
  return name;
};

test('R25, design Told: a check session passes each told module once; a pass deletes the rows it covered and writes nothing in GitHub; on none its row goes', async () => {
  const p = await product(s, { files: files(), uses: USES, settle: false });
  const me = await checker(p);
  checkNextCmd(p.ctx, { session: me });
  assert.match(p.out.join('\n'), /module: dates, 1 notice row\(s\)[\s\S]*whole module, because a notice of the whole module[\s\S]*dates: passed; 1 passed[\s\S]*passed: 1 notice row\(s\) of dates deleted/);
  assert.equal(git(['rev-parse', 'HEAD'], { cwd: p.root }), p.tip, 'the newest shared code is taken in');
  checkNextCmd(p.ctx, { session: me });
  assert.match(p.out.join('\n'), /module: orders[\s\S]*orders: passed; 2 passed/);
  checkNextCmd(p.ctx, { session: me });
  assert.match(p.out.at(-1), /none waits: end this session/);
  assert.equal((await s.get(p.name, '/statuses')).counts.check_sessions, 0, 'the session row is deleted on none');
  assert.deepEqual((await s.get(p.name, '/modules')).modules.map((m) => m.state), ['settled', 'settled']);
});

test('R25: a failed check marks the rows "check failed"; the module then needs a job, which is handed those rows', async () => {
  const bad = { 'test/dates/d.test.mjs': "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\ntest('d', () => assert.equal(1, 2));\n" };
  const p = await product(s, { files: files(bad), uses: USES, settle: false });
  const me = await checker(p);
  checkNextCmd(p.ctx, { session: me });
  assert.match(p.out.join('\n'), /failed: dates's notice row\(s\) are marked "check failed"/);
  const m = await s.get(p.name, '/module', { name: 'dates' });
  assert.equal(m.notices[0].failed, true);
  assert.equal(m.held, null, 'the hold ends');
  assert.equal(m.work_for, 'job');
  const opened = await s.post(p.name, '/job/open', { pr: '3', module: 'dates', kind: 'told' });
  assert.deepEqual(opened.work.notices.map((r) => r.provider), [''], 'the job is handed those rows');
});

test('design Told, section 8: where the shared code holds a merge the store has not recorded, the check says which, for ARCH, and runs nothing; the module stays held', async () => {
  const p = await product(s, { files: files(), uses: USES, settle: false });
  const me = await checker(p);
  const sha = pushShared(p.root, { 'src/dates/index.mjs': 'export const d = 2;\n' }, 'Merge pull request 4');
  const why = failure(() => checkNextCmd(p.ctx, { session: me }));
  assert.match(why, new RegExp(`1 merge\\(s\\) the store has not recorded[\\s\\S]*${sha.slice(0, 10)} \\(Merge pull request 4\\)[\\s\\S]*ARCH records them with merge`));
  const held = await s.post(p.name, '/check/take', { session: me });
  assert.deepEqual([held.module, held.already], ['dates', 'given']);
});

test('R25, R12: a told module\'s related tests are found from its uses rows and its notice rows: only the test that reaches the changed item runs', async () => {
  const p = await product(s, { files: files(), uses: USES });
  const sha = pushShared(p.root, { 'src/dates/index.mjs': 'export const d = 2;\n' }, 'Merge pull request 5');
  const changed = [{ module: 'dates', files: true, items: [{ item: 'd', parts: [{ part: '', text: 'd changed' }] }] }];
  await s.post(p.name, '/merge', { commit: sha, compared: p.tip, kind: 'other', changed, rows: [], modules: { put: [], gone: [] }, requirements: [] });
  const orders = await s.get(p.name, '/module', { name: 'orders' });
  assert.deepEqual(orders.notices.map((n) => [n.provider, n.item, n.part]), [['dates', 'd', '']]);
  const me = await checker(p);
  for (let i = 0; i < 3; i++) checkNextCmd(p.ctx, { session: me });
  const out = p.out.join('\n');
  assert.match(out, /module: orders, 1 notice row\(s\)\nat [0-9a-f]{10}: related, because 1 related test file\(s\) for 1 notice row\(s\), 1 left out\norders: passed; 1 passed/);
  assert.match(out, /none waits/);
});

test('R26: while the stop stands a check session is given nothing and ends', async () => {
  const p = await product(s, { files: files(), settle: false });
  const me = await checker(p);
  await s.post(p.name, '/stop', { stopped: true, words: 'halt' });
  checkNextCmd(p.ctx, { session: me });
  assert.match(p.out.at(-1), /stop stands: no module is given/);
});

test('R8, design Told: check-text records check session n in the store (it counts in the slots) and prints starting_texts/check-session.md filled with its names alone', async () => {
  const p = await product(s, { files: files() });
  checkTextCmd(p.ctx, '2', { by: 'arch-1' });
  const text = p.out.join('\n');
  const raw = readFileSync(new URL('../../starting_texts/check-session.md', import.meta.url), 'utf8');
  for (const k of ['<number>', '<product>', '<name>', '<fetch line>']) assert.ok(raw.includes(k), `the text names ${k}`);
  assert.doesNotMatch(text, /<number>|<product>|<name>|<fetch line>/);
  assert.match(text, /check-2/);
  assert.match(text, /node process\/p4-fetch\.mjs/);
  assert.equal((await s.get(p.name, '/statuses')).counts.check_sessions, 1);
  assert.match(failure(() => checkTextCmd(p.ctx, 'x', {})), /check-text <n>/);
});

test('R1: the check run before a module\'s tests is the tool\'s own `check`, reading the module\'s uses from its code: a use of a later module is refused, and the check fails', async () => {
  const later = { 'src/dates/index.mjs': "import { o } from '../orders/index.mjs';\nexport const d = o;\n" };
  const p = await product(s, { files: files(later), uses: USES, settle: false });
  const me = await checker(p);
  checkNextCmd(p.ctx, { session: me });
  assert.match(p.out.join('\n'), /dates: FAILED, check found a disagreement[\s\S]*failed: dates's notice row\(s\) are marked "check failed"/);
});

test('audit 45, design Told and section 2 sessions ("a check session\'s when the store answers it that no module waits"): under the stop the check session\'s request deletes its row and frees the rows it held, and it ends', async () => {
  const p = await product(s, { files: files(), settle: false });
  const me = await checker(p);
  const t = await s.post(p.name, '/check/take', { session: me });
  assert.equal(t.module, 'dates');
  await s.post(p.name, '/stop', { stopped: true, words: 'halt' });
  checkNextCmd(p.ctx, { session: me });
  assert.match(p.out.at(-1), /stop stands: no module is given; end this session and tell ARCH/);
  assert.equal((await s.get(p.name, '/statuses')).counts.check_sessions, 0, 'its row is gone: it holds no slot');
  assert.equal((await s.get(p.name, '/module', { name: 'dates' })).held, null, 'the rows it held wait again');
});

test('audit 41, R26 ("While your stop stands, nothing is handed out, opened or merged"): check-text starts no check session while the stop stands', async () => {
  const p = await product(s, { files: files() });
  await s.post(p.name, '/stop', { stopped: true, words: 'halt' });
  assert.match(failure(() => checkTextCmd(p.ctx, '3', {})), /the owner's stop stands: "halt"; no check session is started/);
  assert.equal((await s.get(p.name, '/statuses')).counts.check_sessions, 0, 'nothing is recorded');
  assert.equal(p.out.length, 0, 'no starting text is printed');
});

test('audit 76, design/02 l.49 ("a change the tool cannot follow a call into reaches its related tests by the import graph ... neither runs the whole module"): a reader that cannot make the related list is not answered with the whole module; the command fails, saying why', async () => {
  const { relatedScope } = await import('../lib/build/takein.mjs');
  const p = await product(s, { files: files(), uses: USES });
  const at = git(['rev-parse', 'HEAD'], { cwd: p.root });
  const st = (await import('../lib/store.mjs')).storeFor(p.ctx);
  const rows = [{ provider: 'dates', item: 'd', part: '', count: 1 }];
  // the commit the lines count from is not one the reader can read: it cannot make the list
  assert.throws(() => relatedScope(p.ctx, st, { module: 'orders', rows, at, base: 'f'.repeat(40) }), (e) => !/whole module/.test(e.message));
});
