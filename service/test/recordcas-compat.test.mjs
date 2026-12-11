// Conditional record writes and the tool versions around them. The Worker is deployed before a product moves its tool, so
// a tool from before conditional writes (BASE: origin/main when they were made) must be served exactly as before by this
// Worker: its plain read is the same answer, and its write, which names no base, is taken whatever the record's version.
// And this tool, against a Worker from before them, reads no versions and writes as before. Both old sides are loaded from
// git (skipped where the checkout does not hold BASE), and both run through the tool's own synchronous transport.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startService } from '../lib/local.mjs';
import * as now from '../../tool/lib/stateservice.mjs';

const BASE = '807a7ff77b8d604e859f939b56e2c1921607eac5';
const repo = fileURLToPath(new URL('../..', import.meta.url));
let dir = null;
let old = null; // the tool's stateservice.mjs at BASE
const env = { key: process.env.P4_STATE_KEY, spool: process.env.P4_SPOOL_DIR };

before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'p4-cas-compat-'));
  process.env.P4_SPOOL_DIR = join(dir, 'spool'); // no spool of this machine's is flushed into the test's store
  try {
    execFileSync('sh', ['-c', `git -C "${repo}" archive ${BASE} tool/lib service/lib service/src | tar -x -C "${dir}"`], { stdio: 'pipe' });
    old = await import(pathToFileURL(join(dir, 'tool/lib/stateservice.mjs')).href);
  } catch { old = null; }
});
after(() => {
  for (const [k, v] of [['P4_STATE_KEY', env.key], ['P4_SPOOL_DIR', env.spool]]) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  if (dir) rmSync(dir, { recursive: true, force: true });
});

const cfgOf = (svc, product) => ({ state: { url: svc.url, product } });
const plain = async (svc, product) => (await fetch(`${svc.url}/p/${product}/records`, { headers: { authorization: `Bearer ${svc.keys.reader}` } })).json();

test('a tool from before conditional writes, against this Worker: the same read, and every write it makes taken as before, whatever the record\'s version', async (t) => {
  if (!old) { t.skip(`the checkout does not hold ${BASE}`); return; }
  const svc = await startService();
  try {
    process.env.P4_STATE_KEY = svc.keys.writer;
    const cfg = cfgOf(svc, 'oldtool');
    // the old tool makes the record, reads it and changes it (its read-modify-write, no base)
    old.serviceWriteRecord(cfg, 'waiting-work', { work: ['a'] });
    let rec = old.serviceReadRecords(cfg).records['waiting-work'];
    assert.deepEqual([rec.data, rec.words, rec.seq], [{ work: ['a'] }, '', undefined], 'the old read: the record, and no version in it');
    old.serviceWriteRecord(cfg, 'waiting-work', { work: ['a', 'b'] }, '', { prev: rec });
    assert.deepEqual(await plain(svc, 'oldtool'), { 'waiting-work': { data: { work: ['a', 'b'] }, words: '' } }, 'the plain read is the same answer');
    // this tool writes with a base; then the old tool writes from its older copy: no base, taken, the last write stands (as today)
    const v = now.serviceReadRecords(cfg).records['waiting-work'];
    assert.equal(now.versionsTold(now.serviceReadRecords(cfg).records), true);
    now.serviceWriteRecord(cfg, 'waiting-work', { work: ['a', 'b', 'c'] }, '', { prev: v, base: v.seq });
    old.serviceWriteRecord(cfg, 'waiting-work', { work: ['a', 'stale'] }, '', { prev: rec });
    assert.deepEqual(old.serviceReadRecords(cfg).records['waiting-work'].data, { work: ['a', 'stale'] });
    // a record the old tool never wrote, written first by it: taken
    old.serviceWriteRecord(cfg, 'lanes', { lanes: [] });
    // this tool, writing from the copy it read before the old tool's write, is refused and writes nothing
    assert.throws(() => now.serviceWriteRecord(cfg, 'waiting-work', { work: ['x'] }, '', { prev: v, base: v.seq }), (e) => e.conflict?.record === 'waiting-work');
    assert.deepEqual(Object.keys(await plain(svc, 'oldtool')).sort(), ['lanes', 'waiting-work']);
    assert.deepEqual((await plain(svc, 'oldtool'))['waiting-work'].data, { work: ['a', 'stale'] });
  } finally { await svc.stop(); }
});

test('this tool against a Worker from before conditional writes: no versions are told, and its writes, base or none, are taken as before', async (t) => {
  if (!old) { t.skip(`the checkout does not hold ${BASE}`); return; }
  const svc = await startService({ scriptDir: join(dir, 'service/src') });
  try {
    process.env.P4_STATE_KEY = svc.keys.writer;
    const cfg = cfgOf(svc, 'oldworker');
    now.serviceWriteRecord(cfg, 'waiting-work', { work: ['a'] });
    const read = now.serviceReadRecords(cfg).records;
    assert.equal(now.versionsTold(read), false);
    assert.equal(read['waiting-work'].seq, undefined);
    now.serviceWriteRecord(cfg, 'waiting-work', { work: ['a', 'b'] }, '', { prev: read['waiting-work'] });
    // a base sent all the same (a version remembered from a newer Worker, rolled back) is not looked at by the old one
    now.serviceWriteRecord(cfg, 'waiting-work', { work: ['c'] }, '', { prev: read['waiting-work'], base: 999 });
    assert.deepEqual((await plain(svc, 'oldworker'))['waiting-work'].data, { work: ['c'] });
  } finally { await svc.stop(); }
});
