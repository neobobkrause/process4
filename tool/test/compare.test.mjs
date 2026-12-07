// `p4 compare` (compare.mjs): the read-only comparison of a product's store against GitHub that PROCESS reads (the owner's
// option B, items 2 and 4). Driven on the simulator's product (GitHub in memory, the store's own fold and views: test/sim/):
// a product the real commands ran reports no difference; a merge, a block and a run GitHub holds and the store lost are each
// reported once, with the difference a lost merge carries told with it; each is labelled explained only by what explains it
// (a recent fact, a command owed its re-run, a store with no ready marks or heads); and it writes nothing anywhere.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { block } from '../lib/github.mjs';
import { compareCmd, compareProduct, reportLines } from '../lib/compare.mjs';
import { RECORD_MARK, JOB_MARK } from '../lib/round.mjs';
import { TEST_MARK } from '../lib/testrecord.mjs';
import { main } from '../p4.mjs';
import { git } from '../lib/util.mjs';
import { fakeGitHub } from './helpers.mjs';
import { simulate } from './sim/simulate.mjs';
import { PRODUCT, SLUG, makeClock } from './sim/product.mjs';
import { simStore } from './sim/store.mjs';

const a = (kind, role, args = [], dt = 1) => ({ kind, role, args, dt });
let w;
let spool;
before(() => {
  spool = mkdtempSync(join(tmpdir(), 'p4-compare-spool-'));
  process.env.P4_SPOOL_DIR = spool;
  // dates (2), orders (3) and stock (4) handed out; dates worked, tested and marked ready; stock blocked on orders
  const r = simulate({
    product: { unmet: { dates: 1, orders: 1, stock: 1 } },
    acts: [a('handout', 'arch'), a('handout', 'arch'), a('handout', 'arch'), a('work', 'job', [2]), a('test', 'job', [2, { pass: true }]),
      a('ready', 'job', [2]), a('block', 'job', [4, 'orders'])],
  });
  w = r.world;
});
after(() => { w?.cleanup(); rmSync(spool, { recursive: true, force: true }); });

const kindsFile = () => join(mkdtempSync(join(tmpdir(), 'p4-kinds-')), 'kinds.json');
const ctxOf = (over = {}) => ({ root: w.p.root, slug: SLUG, gh: w.p.gh, log: () => {}, nowMs: () => w.clock.ms, kindsFile: kindsFile(), serviceCall: w.store.call, ...over });
const writes = () => ({ events: w.store.events().length, calls: w.p.gh.s.calls.length, comments: JSON.stringify(w.p.gh.s.comments) });
// A job record or test record on a pull request: its first such comment rewritten, or one added.
function setRecord(n, mark, data) {
  const c = w.p.gh.s.comments.find((x) => x.on === n && x.body.startsWith(`<!-- ${mark} -->`));
  if (c) { c.body = block(mark, data); c.updated_at = w.clock.iso(); } else w.p.gh.addComment(SLUG, n, block(mark, data));
}

test('compare: a product the real commands ran reports no difference, reads within bounds, and writes nothing', () => {
  const pr = (n) => w.p.gh.getPR(SLUG, n);
  assert.deepEqual([2, 3, 4].map((n) => pr(n)?.state), ['open', 'open', 'open'], 'the three jobs are open');
  assert.equal(pr(2).draft, false);
  const was = writes();
  const r = compareProduct(ctxOf(), { grace: 0 });
  assert.deepEqual(r.differences, [], reportLines(r).join('\n'));
  assert.equal(r.compared.jobs, 5 + 3, 'the five conversions merged before, and the three jobs');
  assert.equal(r.compared.open, 3);
  assert.equal(r.compared.modules, 6);
  assert.ok(r.compared.facts >= 3 * 6 + 6 * 2, `facts compared: ${r.compared.facts}`);
  assert.equal(r.reads.store, 2);
  // the list (one page), the three open jobs' comments, the module list, and the earlier conversions' kinds (five)
  assert.ok(r.reads.github <= 1 + 3 + 1 + 6, `GitHub reads: ${r.reads.github}`);
  assert.ok(r.marks_from && r.store_from);
  assert.deepEqual(writes(), was, 'nothing written to the store or GitHub');
  assert.match(reportLines(r).join('\n'), /^no difference$/m);
});

test('compare: a lost merge, a lost block and a lost run are each reported once, labelled by what explains them', () => {
  const was = writes();
  const ctx = ctxOf();
  w.clock.advance(1);
  const t = w.clock.iso();
  // orders' job merged on GitHub, which the store never took: stock's block by orders ends with it on GitHub
  Object.assign(w.p.gh.getPR(SLUG, 3), { state: 'closed', merged_at: t, closed_at: t });
  // dates' job blocked on GitHub, which the store never took
  setRecord(2, RECORD_MARK, { blocked: { by: 'clock', why: 'clock must change first', at: t } });
  // and a newer run of dates' job, which the store never took
  const tr = JSON.parse(w.p.gh.s.comments.find((c) => c.on === 2 && c.body.startsWith(`<!-- ${TEST_MARK} -->`)).body.match(/```json\n([\s\S]*?)\n```/)[1]);
  setRecord(2, TEST_MARK, { ...tr, run: 'abcd-1234-lost', written: t.replace(/:\d\dZ$/, 'Z'), result: 'fail', passed: 0, failed: 1 });
  const injected = writes();
  w.clock.advance(5); // compared five minutes on

  const strict = compareProduct(ctx, { grace: 0 });
  const got = strict.differences.map((d) => `${d.kind} ${d.pr}`);
  assert.deepEqual(got, ['run 2', 'block 2', 'merged 3'], reportLines(strict).join('\n'));
  assert.equal(strict.unexplained, 3);
  const merged = strict.differences.find((d) => d.kind === 'merged');
  assert.equal(merged.store, 'open');
  assert.match(merged.github, /^merged /);
  assert.deepEqual(merged.also, ['the block of pull request 4 (stock) ends with it'], 'the dependant\'s block is told with the merge, not again');
  const run = strict.differences.find((d) => d.kind === 'run');
  assert.match(run.github, /^fail at [0-9a-f]{10} \(run abcd-1234-lost\)$/);
  assert.match(run.store, /run\(s\), not this one$/);
  const blk = strict.differences.find((d) => d.kind === 'block');
  assert.equal(blk.store, 'not blocked');
  assert.match(blk.github, /^blocked by clock since /);

  // within the grace, each is a command that may be owed its re-run
  const recent = compareProduct(ctx, { grace: 30 });
  assert.equal(recent.unexplained, 0);
  assert.ok(recent.differences.every((d) => /^recent \(5 min\)/.test(d.why)), reportLines(recent).join('\n'));
  // told exactly which command is owed (the simulator's way): that one alone is explained
  const owed = compareProduct(ctx, { grace: 0, owed: (pr) => pr === 3 });
  assert.deepEqual(owed.differences.filter((d) => d.explained).map((d) => `${d.kind} ${d.pr}`), ['merged 3']);
  assert.match(owed.differences.find((d) => d.kind === 'merged').why, /^owed: /);
  assert.equal(owed.unexplained, 2);

  // the printed report: bounded, and the same counts
  const out = [];
  assert.equal(compareCmd({ ...ctx, log: (l) => out.push(l) }, { grace: '0', max: '2' }), 0, 'exit 0 whatever it finds');
  assert.match(out.join('\n'), /3 difference\(s\): 3 unexplained, 0 explained/);
  assert.match(out.join('\n'), /\(and 1 more; --json lists every one\)/);
  assert.deepEqual(writes(), injected, 'nothing written');
  assert.notDeepEqual(injected, was);
});

test('compare --repository: run from a checkout that is not the product\'s, it reads GitHub and the store alone', () => {
  // a checkout of another repository (as Process4's own is), with no process.json
  const root = mkdtempSync(join(tmpdir(), 'p4-not-a-product-'));
  git(['init', '-q'], { cwd: root });
  git(['remote', 'add', 'origin', 'https://github.com/o/process4.git'], { cwd: root });
  const env = { url: process.env.P4_STATE_URL, product: process.env.P4_PRODUCT };
  process.env.P4_STATE_URL = 'https://sim.example';
  process.env.P4_PRODUCT = PRODUCT;
  try {
    const ctx = ctxOf({ root, slug: 'o/process4' });
    assert.throws(() => compareProduct(ctx, { grace: 0 }), /--repository <owner\/name>/);
    const direct = compareProduct(ctx, { repository: 'https://github.com/o/product', grace: 0 });
    assert.equal(direct.repository, SLUG);
    assert.equal(direct.branch, 'tranche', "the tranche branch from the product's process.json on GitHub");
    assert.deepEqual(direct.notes, []);
    const fromCheckout = compareProduct(ctxOf(), { grace: 0 });
    assert.deepEqual(direct.differences, fromCheckout.differences);
    assert.equal(direct.reads.github, fromCheckout.reads.github + 1, 'one read more: process.json');
    // through the command line, as PROCESS runs it (P4_STATE_URL=… P4_PRODUCT=… node tool/p4.mjs --as process compare …)
    const out = [];
    const { slug: _, ...over } = ctx; // the command line works out this checkout's own repository
    const code = main(['compare', '--repository', SLUG, '--grace', '0', '--json'], { ...over, log: (l) => out.push(String(l)) });
    assert.equal(code, 0);
    const json = JSON.parse(out.slice(0, -1).join('\n'));
    assert.equal(out.at(-1), 'ok');
    assert.equal(json.product, PRODUCT);
    assert.deepEqual(json.differences.map((d) => `${d.kind} ${d.pr}`), direct.differences.map((d) => `${d.kind} ${d.pr}`));
  } finally {
    for (const [k, v] of [['P4_STATE_URL', env.url], ['P4_PRODUCT', env.product]]) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    rmSync(root, { recursive: true, force: true });
  }
});

test('compare: an older tool\'s store (no ready marks or heads) explains their absence; the module list unread is a note', () => {
  const clock = makeClock('2026-12-02T10:00:00Z');
  const store = simStore({ clock, product: 'old' });
  const gh = fakeGitHub();
  const pr = { number: 7, state: 'open', draft: false, created_at: '2026-12-02T09:00:00Z', head: { ref: 'job/orders.1', sha: 'a'.repeat(40) }, base: { ref: 'tranche' } };
  gh.s.prs.push(pr);
  gh.addComment(SLUG, 7, block(JOB_MARK, { module: 'orders', work: ['R1'], kind: 'ordinary' }));
  store.call(null, '/p/old/events', { method: 'POST', body: { key: 'import:job.opened:7', kind: 'job.opened', body: { pr: 7, module: 'orders' } } });
  const env = { url: process.env.P4_STATE_URL, product: process.env.P4_PRODUCT };
  process.env.P4_STATE_URL = 'https://old.example';
  process.env.P4_PRODUCT = 'old';
  const root = mkdtempSync(join(tmpdir(), 'p4-not-a-product-'));
  try {
    const r = compareProduct({ root, slug: 'o/process4', gh, log: () => {}, nowMs: () => clock.ms, kindsFile: kindsFile(), serviceCall: store.call }, { repository: SLUG, grace: 0 });
    assert.equal(r.marks_from, null);
    assert.deepEqual(r.differences.map((d) => [d.kind, d.explained]), [['head', true], ['ready', true]]);
    assert.ok(r.differences.every((d) => /marks rule is off/.test(d.why)));
    assert.equal(r.notes.length, 2, 'process.json and the module list could not be read (no file read on this GitHub)');
    assert.equal(store.events().length, 1, 'nothing written');
  } finally {
    for (const [k, v] of [['P4_STATE_URL', env.url], ['P4_PRODUCT', env.product]]) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    rmSync(root, { recursive: true, force: true });
  }
});
