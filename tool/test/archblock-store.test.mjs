// ARCH's block in the round record, read by the store (civicsmith, 10 Dec: plane's open conversion, pull request 2204, parked
// for a later purpose by ARCH's round entry `{ module, state: "blocked", pull_request, why }` with no `by`). On the store's path
// the tool takes each module's state and the slots from the store (round.mjs followStore, slots), so a store that never read
// the round entry kept the job in-progress: round-done said "open", a job blocked by it waited for it, and it held a slot.
//
// This runs the tool civicsmith runs (807a7ff, its tool/ and service/src/ taken from git into a folder of this test) against
// the store of this checkout on workerd, and against the store as it was at 807a7ff, through the tool's own synchronous calls.
// Skipped where the checkout does not hold 807a7ff or the service's packages are not installed.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { git } from '../lib/util.mjs';
import { block } from '../lib/github.mjs';
import { config, converted, ctxFor, fakeGitHub, makeRepo, productFiles } from './helpers.mjs';

const OLD = '807a7ff77b8d604e859f939b56e2c1921607eac5';
const repoRoot = fileURLToPath(new URL('../../', import.meta.url));
const has = (() => { try { execFileSync('git', ['cat-file', '-e', `${OLD}^{commit}`], { cwd: repoRoot, stdio: 'ignore' }); return true; } catch { return false; } })();
const served = existsSync(join(repoRoot, 'service/node_modules/miniflare'));

// The old tool and the old store, from git, in a folder under tool/ (so the tool's one package resolves).
function oldTree() {
  const dir = mkdtempSync(join(repoRoot, 'tool', '.old-'));
  const tar = execFileSync('git', ['archive', OLD, 'tool/lib', 'service/src', 'service/lib'], { cwd: repoRoot, maxBuffer: 256 * 1024 * 1024 });
  execFileSync('tar', ['-x', '-C', dir], { input: tar });
  return dir;
}

const product = 'arch';
const files = (url) => ({
  ...productFiles(),
  'process.json': config({ state: { url, product } }),
  'process/modules/order.txt': 'dates\norders\nreport\n',
  'process/modules/report.json': { name: 'report', files: ['src/report/'], tests: ['test/report/'], uses: ['orders'] },
  'src/report/index.mjs': "import { o } from '../orders/index.mjs';\nexport const r = o;\n",
});

const WHY = 'Decision: the conversion waits for a later purpose';
const roundData = (orders) => ({ data: { tranche: 't3', round: 1, modules: [orders, { module: 'report', state: 'blocked', pull_request: 2, by: 'orders', why: 'parseOrder' }] }, words: '' });

async function scenario({ tool, scriptDir }) {
  const { startService } = await import(pathToFileURL(join(repoRoot, 'service/lib/local.mjs')).href);
  const { connect } = await import(pathToFileURL(join(repoRoot, 'service/lib/client.mjs')).href);
  const svc = await startService(scriptDir ? { scriptDir } : {});
  const spool = mkdtempSync(join(tmpdir(), 'p4-spool-'));
  const env = { url: process.env.P4_STATE_URL, key: process.env.P4_STATE_KEY, spool: process.env.P4_SPOOL_DIR };
  process.env.P4_STATE_KEY = svc.keys.writer;
  process.env.P4_SPOOL_DIR = spool;
  try {
    const c = connect({ url: svc.url, key: svc.keys.writer, product, timeoutMs: 30000 });
    const read = async (path) => (await fetch(`${svc.url}/p/${product}${path}`, { headers: { authorization: `Bearer ${svc.keys.reader}` } })).json();
    // the store: three converted modules; orders' job (1) blocked by dates and then going on, report's job (2) blocked by orders
    await c.append('module.declared', { modules: ['dates', 'orders', 'report'].map((name, i) => ({ name, order: i + 1, uses: [], converted: true })) });
    await c.append('job.opened', { pr: 1, module: 'orders' });
    await c.append('job.blocked', { pr: 1, by: 'dates', why: 'parseDay' }, { key: 'import:job.blocked:1:2026-11-20T09:00:00Z' });
    await c.append('job.unblocked', { pr: 1 });
    await c.append('job.opened', { pr: 2, module: 'report' });
    await c.append('job.blocked', { pr: 2, by: 'orders', why: 'parseOrder' }, { key: 'import:job.blocked:2:2026-11-20T09:30:00Z' });
    for (const [key, data] of [['standing-notes', { data: { notes: [] }, words: '' }], ['waiting-work', { data: { work: [] }, words: '' }]]) await c.append('record.put', { key, data });
    // GitHub: the same two open jobs; orders' record says it goes on, report's that it is blocked by orders
    const root = makeRepo(files(svc.url));
    git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
    const gh = fakeGitHub();
    converted(gh, ['dates', 'orders', 'report']);
    for (const [module, rec] of [['orders', { unblocked: 'ARCH: go on', ended: '2026-11-20T09:00:00Z' }], ['report', { blocked: { by: 'orders', why: 'parseOrder', at: '2026-11-20T09:30:00Z' } }]]) {
      const pr = gh.createPR('o/product', { head: `job/${module}.2`, base: 'tranche', title: `${module}: job 2`, draft: true });
      gh.addComment('o/product', pr.number, block('process4-job', { module, work: ['R1'], kind: 'ordinary' }));
      gh.addComment('o/product', pr.number, block('process4-job-record', rec));
    }
    // ARCH parks orders' job: `state write round` with its entry blocked, no `by`
    await c.append('record.put', { key: 'round', data: roundData({ module: 'orders', state: 'blocked', pull_request: 1, why: WHY }) });
    const run = (fn) => { const { ctx, out } = ctxFor(root, gh); assert.equal(fn(ctx), 0); return out.join('\n'); };
    const done = run(tool.roundDoneCmd);
    const next = run(tool.nextJob);
    const after = { states: await read('/build-states'), plan: await read('/build-plan'), round: (await read('/records')).round };
    const doneAgain = run(tool.roundDoneCmd); // after next-job rewrote the round record from what it read
    // ARCH takes the entry away (the job goes on)
    await c.append('record.put', { key: 'round', data: roundData({ module: 'orders', state: 'open', pull_request: 1 }) });
    const back = { states: await read('/build-states'), plan: await read('/build-plan') };
    return { done, next, after, doneAgain, back };
  } finally {
    for (const [k, v] of [['P4_STATE_URL', env.url], ['P4_STATE_KEY', env.key], ['P4_SPOOL_DIR', env.spool]]) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    rmSync(spool, { recursive: true, force: true });
    await svc.stop();
  }
}

test('the tool at 807a7ff, against this store: ARCH\'s blocked entry frees the slot, round-done reads it blocked and carries its users; against the old store it did not', { skip: !has ? 'the checkout does not hold 807a7ff' : !served ? 'the service packages are not installed' : false, timeout: 180000 }, async () => {
  const dir = oldTree();
  try {
    const tool = await import(pathToFileURL(join(dir, 'tool/lib/commands.mjs')).href);
    // the store before this change: the fault as civicsmith saw it
    const was = await scenario({ tool, scriptDir: join(dir, 'service/src') });
    assert.match(was.done, /orders: open, pull request 1/);
    assert.match(was.done, /report: blocked by orders, which an open job of the round can clear/);
    assert.match(was.done, /not done/);
    assert.match(was.next, /slots in use 1 of 8/);
    assert.equal(was.after.states.orders.build_state, 'in-progress');
    assert.equal(was.after.round.data.modules.find((e) => e.module === 'orders').state, 'open', 'next-job wrote ARCH\'s block away');

    // this store
    const now = await scenario({ tool });
    assert.match(now.done, new RegExp(`orders: blocked, carried into the next round: ${WHY}`));
    assert.match(now.done, /report: blocked by orders, carried into the next round: parseOrder/);
    assert.doesNotMatch(now.done, /not done/);
    assert.match(now.next, /slots in use 0 of 8/);
    assert.equal(now.after.states.orders.build_state, 'held-flaw');
    assert.deepEqual(now.after.plan.slots.holders, []);
    const kept = now.after.round.data.modules.find((e) => e.module === 'orders');
    assert.deepEqual([kept.state, kept.why, kept.by], ['blocked', WHY, undefined], 'next-job kept ARCH\'s entry as it was');
    assert.equal(now.doneAgain, now.done, 'the record next-job wrote reads the same');
    // ARCH's entry gone: the job goes on, and holds its slot again
    assert.equal(now.back.states.orders.build_state, 'in-progress');
    assert.deepEqual(now.back.plan.slots.holders.map((h) => h.module), ['orders']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
