// An object an older Worker wrote, its event log and all, loaded by this Worker: it answers from its tables, reading nothing
// from the log, and ARCH's conversion (POST /convert) releases what nothing needs, then deletes the log in bounded steps and drops
// it, copying nothing out of it: what only the log held (the interface records, each record's writer) reads as gone; a
// notice's reasons text and the notice runs a merge owed, kept by the older Worker, are read by nothing; the views and the
// uses reads answer as before.
// The older Worker is the main this change was made on (OLD), loaded from git; skipped where the checkout does not hold it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startService } from '../lib/local.mjs';
import { connect } from '../lib/client.mjs';

const OLD = 'fa7a357';
const repo = fileURLToPath(new URL('../../', import.meta.url));
const sha = (x) => createHash('sha256').update(x).digest('hex');
const NOW = '2026-12-20T00:00:00Z';

function oldSource(dir, edits = []) {
  let names;
  try { names = execFileSync('git', ['ls-tree', '--name-only', `${OLD}:service/src`], { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n').filter(Boolean); } catch { return null; }
  const src = join(dir, 'src-old');
  mkdirSync(src);
  for (const f of names) writeFileSync(join(src, f), execFileSync('git', ['show', `${OLD}:service/src/${f}`], { cwd: repo, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));
  for (const [f, from, to] of edits) writeFileSync(join(src, f), readFileSync(join(src, f), 'utf8').replace(from, to));
  return src;
}

const place = (i) => ({ file: 'src/orders/index.mjs', side: 'code', line: i + 1, in: `f${i}` });
const usesFile = (n) => ({ module: 'orders', written: { commit: 'a'.repeat(40), tool: 't' }, providers: ['dates'],
  uses: Array.from({ length: n }, (_, i) => ({ provider: 'dates', item: `it${i}`, itemKind: 'function', type: 'call', route: 'direct', standard: true, where: [place(i)] })) });
// a set's events as the older tool made them (its usesrows.mjs, loaded with its Worker: oldStore)
let oldRows = null;
function setEvents(commit, data, { module = 'orders', branch = null } = {}) {
  const { head, rows } = oldRows.usesRows({ ...data, module });
  const slices = oldRows.usesSlices(rows);
  const set = sha(JSON.stringify([module, branch, commit, head, slices])).slice(0, 24);
  const common = { module, commit, reader_version: 'typescript 5.6.3', ...(branch ? { branch } : {}) };
  return [...slices.map((r, i) => ({ key: `uses.slice:${module}:${set}:${i}`, kind: 'uses.slice', body: { ...common, set, slice: i, of: slices.length, rows: r } })),
    { key: `uses.set:${module}:${set}`, kind: 'uses.set', body: { ...common, ...(branch ? {} : { blob: 'b'.repeat(40) }), set, slices: slices.length, rows: rows.length, head } }];
}
function reasonsSet(reasons, size = 30) {
  const text = JSON.stringify(reasons);
  const digest = sha(text);
  const of = Math.ceil(text.length / size);
  return Array.from({ length: of }, (_, i) => ({ key: `notice.reasons:7:dates:orders:${digest.slice(0, 8)}:${i + 1}`, kind: 'notice.reasons', body: { pr: 7, provider: 'dates', module: 'orders', digest, part: i + 1, of, count: reasons.length, bytes: text.length, text: text.slice(i * size, (i + 1) * size) } }));
}
const iface = (d) => ({ module: 'dates', digest: d.repeat(64), means_version: 'a'.repeat(32), reader: 'typescript 5.6.3', commit: d.repeat(40), bytes: 9, record: { form: 1, d } });
const REASONS = [{ item: 'parseDay', before: 'whole number, 1 to 31', after: 'whole number, 1 to 30' }];

// What the tool reads, read through one key.
async function reads(url, key) {
  const get = (path) => fetch(`${url}/p/old${path}`, { headers: { authorization: `Bearer ${key}` } }).then((x) => x.json());
  return {
    dashboard: await get(`/dashboard?now=${NOW}`), queue: await get(`/merge-queue?now=${NOW}`), plan: await get('/build-plan'), next: await get(`/next?now=${NOW}`),
    owed: await get(`/owed?session=S1&now=${NOW}`), records: await get('/records?versions=on'),
    uses: await get('/uses'), module: await get('/uses/module?modules=orders&whole=on'), rows: await get('/uses/rows?names=dates'),
  };
}
// The older Worker's reads but what this one keeps no longer: the notice runs a merge owed, and the notice reasons it took.
const unowed = (r) => ({ ...r, uses: { ...r.uses, caps: (({ notice_reasons: _r, notice_answered: _a, ...c }) => c)(r.uses.caps) }, plan: (({ notices_owed: _n, ...p }) => p)(r.plan), owed: { ...r.owed, owed: r.owed.owed.filter((x) => x.act !== 'notify') } });
const without = (x) => { const { seq: _s, past: _p, form: _f, ...rest } = x; return { ...rest, ...(rest.caps ? { caps: (({ notice_answered: _a, ...c }) => c)(rest.caps) } : {}) }; };
const until = async (fn, what) => { for (let i = 0; i < 400; i++) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 50)); } throw new Error(`${what}: not reached`); };

async function oldStore(t, edits) {
  const dir = mkdtempSync(fileURLToPath(new URL('../.logempty-', import.meta.url)));
  const src = oldSource(dir, edits);
  if (!src) { rmSync(dir, { recursive: true, force: true }); t.skip(`the checkout does not hold ${OLD}`); return null; }
  oldRows = await import(pathToFileURL(join(src, 'usesrows.mjs')).href);
  return { dir, src, persist: join(dir, 'do') };
}

test('an old object\'s log: the new Worker reads nothing from it; ARCH\'s step takes in what only it held, empties and drops it; every read answers as before', async (t) => {
  const o = await oldStore(t, []);
  if (!o) return;
  const started = [];
  const start = async (x) => { const s = await startService(x); started.push(s); return s; };
  try {
    const one = await start({ persist: o.persist, scriptDir: o.src });
    const c = connect({ url: one.url, key: one.keys.writer, product: 'old' });
    await c.append('module.declared', { modules: ['dates', 'orders', 'report'].map((name, i) => ({ name, order: i + 1, converted: true, uses: i ? ['dates'] : [] })) });
    await c.append('session.created', { session: 'S1', role: 'arch', title: 'p ARCH #1' });
    await c.append('job.opened', { pr: 1, module: 'dates' }, { key: 'import:job.opened:1' });
    await c.append('job.session', { pr: 1, session: 'S1' });
    await c.append('job.tests', { pr: 1, passed: true, ran_at: '2026-12-01T00:00Z' });
    await c.append('job.merged', { pr: 1 }, { key: 'import:job.merged:1' });
    await c.append('job.opened', { pr: 2, module: 'orders' }, { key: 'import:job.opened:2' });
    for (const e of setEvents('c'.repeat(40), usesFile(30))) await c.append(e.kind, e.body, { key: e.key });
    for (const e of reasonsSet(REASONS)) await c.append(e.kind, e.body, { key: e.key });
    await c.append('notice.carried', { job: 2, module: 'orders', notices: [{ from: 'dates', merged: 7 }] });
    await c.append('notice.arrived', { module: 'orders', provider: 'dates', pr: 1, items: ['parseDay'], places: [] });
    for (const d of ['1', '2', '3']) await c.append('iface.record', iface(d));
    await c.append('record.put', { key: 'round', data: { data: { tranche: 't', round: 1, since: '2026-12-01T00:00:00Z' }, words: '' } }, { actor: 'S1' });
    await c.append('record.put', { key: 'waiting-work', data: { data: { work: [] }, words: 'w' } }, { actor: 'S1' });
    // report's conversion merges: the older Worker keeps the set it replaced for ever (no notice is owed for a conversion)
    const was = setEvents('e'.repeat(40), usesFile(5), { module: 'report' });
    for (const e of was) await c.append(e.kind, e.body, { key: e.key });
    await c.append('job.opened', { pr: 3, module: 'report', kind: 'conversion' }, { key: 'import:job.opened:3' });
    for (const e of setEvents('f'.repeat(40), usesFile(6), { module: 'report', branch: 'job/report.3' })) await c.append(e.kind, e.body, { key: e.key });
    await c.append('job.merged', { pr: 3 }, { key: 'import:job.merged:3' });
    await c.append('uses.merged', { branch: 'job/report.3', pr: 3, commit: '9'.repeat(40), head: 'f'.repeat(40) }, { key: 'uses.merged:job/report.3:3' });
    const oldState = await (await fetch(`${one.url}/p/old/state`, { headers: { authorization: `Bearer ${one.keys.reader}` } })).json();
    assert.deepEqual([oldState.uses_past.report.length, oldState.jobs['3'].state], [1, 'merged'], 'the older Worker keeps them');
    const before = unowed(await reads(one.url, one.keys.reader));
    const seq = (await (await fetch(`${one.url}/p/old/stats`, { headers: { authorization: `Bearer ${one.keys.reader}` } })).json()).events;
    await one.stop();

    // the new Worker: no stored data changed at load; the state, views and uses reads as before; the log not read
    const two = await start({ persist: o.persist });
    const rd = (path) => fetch(`${two.url}/p/old${path}`, { headers: { authorization: `Bearer ${two.keys.reader}` } }).then((x) => x.json());
    const st = await rd('/stats');
    assert.deepEqual([st.loaded.state, st.seq, st.log.log, st.log.messages], ['rows', seq, 'kept', seq]);
    const mid = await reads(two.url, two.keys.reader);
    for (const k of ['dashboard', 'queue', 'plan', 'next', 'owed', 'module', 'rows']) assert.deepEqual(mid[k], before[k], k);
    assert.deepEqual(without(mid.uses), without(before.uses));
    assert.equal((await fetch(`${two.url}/p/old/events`, { headers: { authorization: `Bearer ${two.keys.reader}` } })).status, 410);
    assert.equal((await fetch(`${two.url}/p/old/next?asof=${NOW}`, { headers: { authorization: `Bearer ${two.keys.reader}` } })).status, 410);

    // ARCH's one conversion: started by one request, carried on by the alarm to the end (the log, then the uses sets, then the
    // notices of the older form and the leftovers)
    const convert = () => fetch(`${two.url}/p/old/convert`, { method: 'POST', headers: { authorization: `Bearer ${two.keys.writer}` } }).then((x) => x.json());
    const go = await convert();
    assert.equal(go.converted, false);
    await until(async () => (await convert()).converted === true, 'the conversion done');
    assert.equal((await rd('/stats')).log.log, 'none');
    const after = await reads(two.url, two.keys.reader);
    for (const k of ['dashboard', 'queue', 'plan', 'next', 'owed']) assert.deepEqual(after[k], before[k], k);
    const noBy = (r) => Object.fromEntries(Object.entries(r.records).map(([k, { by: _b, ...v }]) => [k, v]));
    assert.deepEqual(noBy(after.records), noBy(before.records));
    assert.equal(after.uses.form, 'rows');
    // what nothing needs went: the conversion's replaced set and its ended job; the counts the same
    const st2 = await rd('/state');
    assert.deepEqual([st2.uses_past, st2.jobs['3'], st2.jobs['1'] != null], [undefined, undefined, true], 'job 1 is still owed its session\'s archive');
    assert.deepEqual(await convert(), { converted: true, log: 'none', uses: 'rows' });
    // it goes on: a message taken, the same message sent again a duplicate, and a restart reads the tables alone
    const c2 = connect({ url: two.url, key: two.keys.writer, product: 'old' });
    const a = await c2.append('job.tests', { pr: 2, passed: true, run: 'run-0001' });
    assert.deepEqual([a.duplicate, a.seq], [false, seq + 1]);
    assert.equal((await c2.append('job.tests', { pr: 2, passed: true, run: 'run-0001' })).duplicate, true);
    const kept = await reads(two.url, two.keys.reader);
    await two.stop();
    const three = await start({ persist: o.persist });
    const again = await reads(three.url, three.keys.reader);
    assert.deepEqual([again.owed, again.queue], [kept.owed, kept.queue]);
  } finally {
    for (const x of started) await x.stop().catch(() => {});
    rmSync(o.dir, { recursive: true, force: true });
  }
});
