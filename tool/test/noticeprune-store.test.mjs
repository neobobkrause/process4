// A notice's reasons set the store no longer needs leaves its index (service/src/noticereasons.mjs reasonsPrune, 10 Dec): a
// read of it answers { none: true } where the store before answered { retired: true }. The tool civicsmith runs (807a7ff, its
// tool/ and service/ taken from git into a folder of this test) takes the two alike: a job block naming the set reads one
// `whole` reason in its place (the whole module's tests run), differing only in the words of why; and notify, run again,
// sends the set again, after which the store holds it whole. Run against the store at 807a7ff and against this checkout's,
// on workerd, through the old tool's own calls. Skipped where the checkout lacks 807a7ff or the service's packages.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { config, ctxFor, fakeGitHub, makeRepo, productFiles } from './helpers.mjs';

const OLD = '807a7ff77b8d604e859f939b56e2c1921607eac5';
const repoRoot = fileURLToPath(new URL('../../', import.meta.url));
const has = (() => { try { execFileSync('git', ['cat-file', '-e', `${OLD}^{commit}`], { cwd: repoRoot, stdio: 'ignore' }); return true; } catch { return false; } })();
const served = existsSync(join(repoRoot, 'service/node_modules/miniflare'));

function oldTree() {
  const dir = mkdtempSync(join(repoRoot, 'tool', '.old-'));
  const tar = execFileSync('git', ['archive', OLD, 'tool/lib', 'service/src', 'service/lib'], { cwd: repoRoot, maxBuffer: 256 * 1024 * 1024 });
  execFileSync('tar', ['-x', '-C', dir], { input: tar });
  return dir;
}

const product = 'nprune';
const R = [{ module: 'dates', item: 'parseDay', places: [{ file: 'src/orders/index.mjs', line: 1 }], before: 'a', after: 'b' }];

async function scenario({ ns, scriptDir }) {
  const { startService } = await import(pathToFileURL(join(repoRoot, 'service/lib/local.mjs')).href);
  const { connect } = await import(pathToFileURL(join(repoRoot, 'service/lib/client.mjs')).href);
  const svc = await startService(scriptDir ? { scriptDir } : {});
  const spool = mkdtempSync(join(tmpdir(), 'p4-spool-'));
  const env = { key: process.env.P4_STATE_KEY, spool: process.env.P4_SPOOL_DIR };
  process.env.P4_STATE_KEY = svc.keys.writer;
  process.env.P4_SPOOL_DIR = spool;
  try {
    const c = connect({ url: svc.url, key: svc.keys.writer, product, timeoutMs: 30000 });
    const head = async () => (await fetch(`${svc.url}/p/${product}/notice/reasons?pr=7&provider=dates&module=orders&head=on`, { headers: { authorization: `Bearer ${svc.keys.reader}` } })).json();
    const root = makeRepo({ ...productFiles(), 'process.json': config({ state: { url: svc.url, product } }) });
    const { ctx, out } = ctxFor(root, fakeGitHub());
    // notify sends the set; the told job carries it and merges: the set is retired (and, in this store, leaves the index)
    const first = ns.sendReasons(ctx, 7, [{ module: 'orders', from: 'dates', uses: R }]);
    assert.deepEqual(first.sent, ['dates:orders']);
    const set = first.sets.get('dates:orders');
    await c.append('module.declared', { modules: ['dates', 'orders'].map((name, i) => ({ name, order: i + 1, uses: [] })) });
    await c.append('job.opened', { pr: 12, module: 'orders' });
    await c.append('notice.carried', { job: 12, module: 'orders', notices: [{ from: 'dates', merged: 7 }] });
    await c.append('job.merged', { pr: 12 });
    const ended = await head();
    // a reader of a block naming the set (p4 related, p4 test, open's print)
    const block = { module: 'orders', uses: [ns.guardReason('dates')], notices: [ns.pointer('dates', 7, set)] };
    out.length = 0;
    const reasons = ns.blockReasons(ctx, block);
    const note = out.join('\n');
    // notify run again sends the set again, and the store holds it whole
    const again = ns.sendReasons(ctx, 7, [{ module: 'orders', from: 'dates', uses: R }]);
    const back = ns.readReasons(ctx, JSON.parse(JSON.stringify(config({ state: { url: svc.url, product } }))), 7, 'dates', 'orders');
    return { ended, reasons, note, again: again.sent, back, after: await head() };
  } finally {
    for (const [k, v] of [['P4_STATE_KEY', env.key], ['P4_SPOOL_DIR', env.spool]]) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    rmSync(spool, { recursive: true, force: true });
    await svc.stop();
  }
}

test('the tool at 807a7ff takes a pruned set (none) as it took a retired one: one whole reason, the whole module\'s tests; notify sends it again', { skip: !has ? 'the checkout does not hold 807a7ff' : !served ? 'the service packages are not installed' : false, timeout: 180000 }, async () => {
  const dir = oldTree();
  try {
    const ns = await import(pathToFileURL(join(dir, 'tool/lib/noticestore.mjs')).href);
    const was = await scenario({ ns, scriptDir: join(dir, 'service/src') });
    const now = await scenario({ ns });
    assert.equal(was.ended.retired, true, 'the store before: retired');
    assert.deepEqual(now.ended, { none: true, job: null, answered: false, carrier: 'none', carrier_job: null }, 'this store: gone from the index');
    // the same reasons, save the words of why
    const words = (x) => JSON.stringify(x).replace(/\(the store holds none\)|\(they are retired\)/g, '(why)');
    assert.equal(was.reasons.length, 1);
    assert.equal(was.reasons[0].module, 'dates');
    assert.match(was.reasons[0].whole, /the whole module's tests run/);
    assert.equal(words(now.reasons), words(was.reasons));
    assert.equal(words(now.note), words(was.note));
    // notify again: sent, and held whole, in both
    for (const x of [was, now]) {
      assert.deepEqual(x.again, ['dates:orders']);
      assert.deepEqual(x.back.reasons, R);
      assert.equal(x.after.complete, true);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
