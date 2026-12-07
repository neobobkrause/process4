// Uses data out of GitHub, part 2 adds the branch kinds without a reducer version or uses-form bump: a log without them must
// fold to the very state, and give the very uses tables, it gave before. This replays old-form uses events — whole sets, sets
// sent as a change and made current by the object's own uses.current, a chain superseded whole and so retired to stubs, a
// change that does not match (left pending), the pending cap, a replay of retired parts, and notify.done (which the new code
// reads for past sets) among other kinds — through the uses code before the change (commit BASE, loaded from git) and through
// this checkout's, each as the worker takes events, and checks: the state after every event, the tables (row ids included),
// the log's bodies (the stubs), the refold of the stored log, a rebuild of the tables from it, and the answers to the uses
// questions, all deep-equal. Where the checkout does not hold BASE (a shallow clone), the test is skipped.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as R from '../src/reducer.mjs';
import * as T from '../src/usestable.mjs';
import * as V from '../src/views.mjs';
import { C, changeSet, memStore, usesFile, wholeSet } from './usesmem.mjs';

const BASE = 'e6ba175';
const repo = fileURLToPath(new URL('../../', import.meta.url));

// BASE's service/src, written to a folder of its own and imported from there (null where git cannot give it).
async function baseCode() {
  let names;
  try { names = execFileSync('git', ['-C', repo, 'ls-tree', '--name-only', `${BASE}:service/src`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n').filter(Boolean); } catch { return null; }
  const dir = mkdtempSync(join(tmpdir(), 'p4-uses-base-'));
  for (const f of names) writeFileSync(join(dir, f), execFileSync('git', ['-C', repo, 'show', `${BASE}:service/src/${f}`], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));
  const imp = (f) => import(pathToFileURL(join(dir, f)).href);
  return { dir, R: await imp('reducer.mjs'), T: await imp('usestable.mjs'), V: await imp('views.mjs') };
}

// The old-form log: [kind, body, key] in order.
function oldLog() {
  const out = [];
  const put = (evs) => { for (const e of evs) out.push([e.kind, e.body, e.key]); };
  const other = (kind, body) => out.push([kind, body, `k:${kind}:${out.length}`]);
  other('module.declared', { modules: [{ name: 'orders', order: 1, converted: true }, { name: 'dates', order: 2, converted: true }] });
  other('job.opened', { pr: 7, module: 'orders' });
  const a = wholeSet('orders', C('1'), C('a'), usesFile('orders', 40));
  put(a.events);
  const d0 = wholeSet('dates', C('1'), C('b'), usesFile('dates', 3));
  put(d0.events);
  const d = changeSet('orders', C('2'), C('c'), a.set, usesFile('orders', 40), usesFile('orders', 40, 5));
  put(d.events);
  other('job.merged', { pr: 7 });
  other('notify.done', { pr: 7 });
  const e = changeSet('orders', C('3'), C('d'), d.set, usesFile('orders', 40, 5), usesFile('orders', 40, 12, 'more'));
  put(e.events);
  // a whole set supersedes the chain: a, d and e are retired to stubs
  const w = wholeSet('orders', C('4'), C('e'), usesFile('orders', 6));
  put(w.events);
  // a change that does not form what its header says: ready, left pending
  const bad = changeSet('orders', C('5'), C('f'), w.set, usesFile('orders', 6), usesFile('orders', 6, 1));
  bad.events[0].body.rows[0].v.item = 'tampered';
  put(bad.events);
  // the retired sets' parts sent again: duplicates
  put(a.events); put(d.events);
  // dates replaced whole; then five sets of report that never complete (the pending cap drops the oldest)
  put(wholeSet('dates', C('6'), C('7'), usesFile('dates', 1)).events);
  for (let i = 0; i < 5; i++) put(wholeSet('report', C(String(i)), C('8'), usesFile('report', i)).events.slice(0, 1));
  other('notify.done', { pr: 99 });
  return out;
}

test('old-form uses events fold, table, retire, refold and rebuild exactly as before the branch kinds (no reducer or uses-form bump)', async (t) => {
  const base = await baseCode();
  if (!base) { t.skip(`the checkout does not hold ${BASE} (a shallow clone)`); return; }
  try {
    assert.equal(base.R.usesTouched, undefined, 'the base is the code before the branch kinds');
    assert.equal(base.R.KINDS.has('uses.merged'), false);
    assert.equal(base.R.REDUCER_VERSION, R.REDUCER_VERSION, 'no reducer version bump');
    assert.equal(base.T.USES_FORM_VERSION, T.USES_FORM_VERSION, 'no uses-form bump');
    const old = memStore({ R: base.R, T: base.T });
    const now = memStore({ R, T });
    const log = oldLog();
    for (const [kind, body, key] of log) {
      const a = old.send(kind, structuredClone(body), key);
      const b = now.send(kind, structuredClone(body), key);
      assert.deepEqual(b, a, `${kind} ${key}`);
      assert.deepEqual(now.st.s, old.st.s, `the state after ${kind} ${key}`);
    }
    // the scenario did what it says
    const stubs = now.events().filter((e) => e.body.retired);
    assert.ok(stubs.length >= 6, `${stubs.length} parts retired`);
    assert.ok(Object.values(now.st.s.uses_pending).some((p) => p.module === 'orders' && p.ready));
    assert.equal(Object.values(now.st.s.uses_pending).filter((p) => p.module === 'report').length, R.USES_PENDING_CAP);
    assert.ok(now.events().some((e) => e.kind === 'uses.current'));
    for (const k of ['uses_branch', 'uses_past', 'uses_stale']) assert.equal(k in now.st.s, false, `no ${k} in an old log's state`);
    // the tables, row ids included, and the log's bodies (the stubs) are the same
    assert.deepEqual(now.tables(), old.tables());
    assert.deepEqual(now.events(), old.events());
    // the refold of the stored log (stubs, no rows) gives the same state on both, and the live one
    const ro = old.refold(); const rn = now.refold();
    assert.deepEqual(rn, ro);
    assert.deepEqual(rn, now.st.s);
    // the answers to the uses questions are the same (the index's old parts; the rows; the modules, whole and paged)
    const ask = (x, VV) => {
      const idx = VV.usesIndex(x.st.s);
      return { modules: idx.modules, pending: idx.pending, rows: x.T.usesRowsQuery(x.q, x.st.s, { names: 'dates,calendar,^,report' }),
        mod: x.T.usesModuleQuery(x.q, x.st.s, { modules: 'orders,dates,report', limit: 7 }), whole: x.T.usesModuleQuery(x.q, x.st.s, { modules: 'orders,dates,report', whole: true }) };
    };
    assert.deepEqual(ask(now, V), ask(old, base.V));
    // a rebuild of the tables from the log in bounded steps gives the same tables on both, and the live ones' content
    const live = now.content();
    old.rebuild(); now.rebuild();
    assert.deepEqual(now.tables(), old.tables());
    assert.deepEqual(now.content(), live);
  } finally {
    rmSync(base.dir, { recursive: true, force: true });
  }
});
