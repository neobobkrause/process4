// A notice in the store (the owner's design of 14 Dec 2026): `notice.answered` is validated, recorded answered in the told
// history and steps no machine; `notice.carried` with a count (`seq`) is kept on the open job's row with each notice's items
// and line, not taken by an ended one, and at the job's end its notices go; GET /build-states?open_job=on names each module's
// open job; GET /job-notices answers one job's notices; a reasons set of before folds to nothing.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startService } from '../lib/local.mjs';
import { connect } from '../lib/client.mjs';
import { answeredValid, carriedValid } from '../src/noticereasons.mjs';
import { apply, endedJob, initial, validate, KINDS } from '../src/reducer.mjs';
import { told } from '../src/history.mjs';
import { buildStates, mergeQueue, owed, usesIndex, USES_CAPS } from '../src/views.mjs';

let svc; let w; let r;
before(async () => {
  svc = await startService();
  w = (product) => connect({ url: svc.url, key: svc.keys.writer, product, timeoutMs: 30000 });
  r = (product) => connect({ url: svc.url, key: svc.keys.reader, product, timeoutMs: 30000 });
});
after(() => svc.stop());

const T = 'a'.repeat(40);
const answer = (o = {}) => ({ pr: 7, provider: 'dates', module: 'orders', commit: T, files: ['test/orders/day.test.mjs'], passed: true, count: 3, ...o });

/** A store in memory: the state each message is applied to (worker.js take). */
function mem() {
  const st = { s: initial(), n: 0 };
  const put = (kind, body, key = `k:${Math.random()}`) => {
    validate(kind, body);
    const at = new Date(Date.parse('2026-12-12T00:00:00Z') + 60000 * ++st.n).toISOString();
    const seq = st.s.seq + 1;
    apply(st.s, { seq, key, at, kind, body });
    return { seq, at };
  };
  return { put, get s() { return st.s; } };
}
const plain = (x) => JSON.parse(JSON.stringify(x));
const declare = (m) => m.put('module.declared', { modules: ['dates', 'orders', 'report', 'late'].map((name, i) => ({ name, order: i + 1, converted: true, uses: i ? ['dates'] : [] })) });

test('validation: notice.answered names its notice, told module, commit, test files, a pass and its count; notice.carried may name a count', () => {
  assert.ok(KINDS.has('notice.answered'));
  assert.doesNotThrow(() => validate('notice.answered', answer()));
  assert.doesNotThrow(() => validate('notice.answered', answer({ files: [], count: 0 })), 'an empty list passes at once');
  for (const bad of [{ pr: 0 }, { pr: '7' }, { provider: 'Bad' }, { module: '' }, { commit: 'abc' }, { commit: undefined }, { files: 'x' }, { files: [''] }, { files: [5] },
    { files: ['x'.repeat(1001)] }, { files: Array(5001).fill('t') }, { passed: false }, { passed: 'yes' }, { count: -1 }, { count: 1.5 }, { count: undefined }]) {
    assert.throws(() => answeredValid(answer(bad)), /notice\.answered: \{pr, provider, module, commit, files/, JSON.stringify(bad).slice(0, 80));
  }
  const c = { job: 12, module: 'orders', notices: [{ from: 'dates', merged: 7, items: ['parseDay'], line: 'dates parseDay: removed' }] };
  assert.doesNotThrow(() => validate('notice.carried', { ...c, seq: 2 }));
  assert.doesNotThrow(() => validate('notice.carried', { ...c, notices: [{ from: 'dates', merged: 7 }] }), 'a notice of before names no items');
  for (const seq of [0, -1, 1.5, '2', null]) assert.throws(() => carriedValid({ ...c, seq }), /notice\.carried: \{job, module, notices: \[\{from, merged, items\?, line\?\}\], seq\?\}/);
  for (const n of [{ items: 'x' }, { items: [1] }, { line: 5 }, { line: 'x'.repeat(1001) }]) assert.throws(() => carriedValid({ ...c, notices: [{ from: 'dates', merged: 7, ...n }] }), /notice\.carried/);
});

test('notice.answered is recorded answered in the told history, and moves no machine: notice_open and build_state stand', () => {
  const m = mem();
  declare(m);
  m.put('job.opened', { pr: 7, module: 'dates' });
  m.put('job.merged', { pr: 7 });
  // one told module that waited (notice.arrived before), one answered at once (no notice.arrived)
  m.put('notice.arrived', { module: 'report', provider: 'dates', pr: 7, items: ['parseDay'], places: [] });
  const before = plain(m.s.modules);
  const effects = m.s.effects_log.length;
  const one = m.put('notice.answered', answer(), 'notice.answered:7:dates:orders');
  const two = m.put('notice.answered', answer({ module: 'report', commit: 'b'.repeat(40), count: 0, files: [] }), 'notice.answered:7:dates:report');
  assert.deepEqual(plain(m.s.modules), before, 'no build_state, notice_open or signal moved');
  assert.equal(m.s.effects_log.length, effects, 'no machine step');
  const t = told(m.s, { pr: 7 });
  const by = Object.fromEntries(t.told.map((u) => [u.module, u]));
  assert.deepEqual(by.orders.answered, { at: one.at, by: 'notice-answered', commit: T, tests: 3 });
  assert.deepEqual([by.orders.items, by.orders.state], [[], m.s.modules.orders.build_state], 'told, with no items, in its state then');
  assert.deepEqual(by.report.answered, { at: two.at, by: 'notice-answered', commit: 'b'.repeat(40), tests: 0 }, 'the told entry that waited is answered');
  assert.deepEqual(by.report.items, ['parseDay'], 'its notice is kept');
  assert.equal(t.answered, 2);
  // an answer already standing is not replaced
  m.put('notice.answered', answer({ commit: 'c'.repeat(40) }));
  assert.equal(told(m.s, { pr: 7 }).told.find((u) => u.module === 'orders').answered.commit, T);
  // no merge owes a notice run: the merge writes its notice itself; a notify.done of before folds to nothing
  assert.equal('notices_owed' in m.s, false);
  const was = plain(m.s);
  m.put('notify.done', { pr: 7 });
  const { seq: _a, last_at: _b, ...now } = plain(m.s);
  const { seq: _c, last_at: _d, ...then } = was;
  assert.deepEqual(now, then);
  // a conversion merge tells no module: the history names no told module for it
  m.put('job.opened', { pr: 8, module: 'late', kind: 'conversion' });
  m.put('job.merged', { pr: 8 });
  m.put('notice.answered', answer({ pr: 8, provider: 'late' }));
  assert.deepEqual(told(m.s, { pr: 8 }).told, []);
});

test('notice.carried with a count: kept on the open job\'s row with its items and line, not taken by an ended job; at the job\'s end its notices go', () => {
  const m = mem();
  declare(m);
  m.put('job.opened', { pr: 20, module: 'orders' });
  const told = { from: 'dates', merged: 7, items: ['parseDay'], line: 'dates parseDay: hands back differently' };
  m.put('notice.carried', { job: 20, module: 'orders', notices: [told], seq: 2 });
  m.put('notice.carried', { job: 20, module: 'orders', notices: [{ from: 'dates', merged: 7 }, { from: 'report', merged: 8 }], seq: 1 });
  let j = m.s.jobs['20'];
  assert.deepEqual([j.notice_seq, plain(j.notices)], [2, [told, { from: 'report', merged: 8 }]], 'the largest count, the union of notices, each as first carried');
  m.put('notice.carried', { job: 20, module: 'orders', notices: [{ from: 'late', merged: 9 }], seq: 3 });
  assert.deepEqual([j.notice_seq, j.notices.length], [3, 3]);
  m.put('job.merged', { pr: 20 });
  j = endedJob(m.s, 20);
  assert.deepEqual([m.s.jobs['20'], 'notices' in j, 'notice_seq' in j], [undefined, false, false], 'ended, owed nothing: its row went, and its notices with it');
  assert.deepEqual(Object.keys(m.s.notice_carried), [], 'its merge took the index entries away (carriedEnded)');
  // a counted carry to an ended job is not taken: neither the index nor the row
  const was = plain(m.s);
  m.put('notice.carried', { job: 20, module: 'orders', notices: [{ from: 'dates', merged: 10 }], seq: 4 });
  const { seq: _a, last_at: _b, ...now } = plain(m.s);
  const { seq: _c, last_at: _d, ...then } = was;
  assert.deepEqual(now, then);
  // a plain close: its notices go from the row too; its index entries stay
  m.put('job.opened', { pr: 21, module: 'report' });
  m.put('notice.carried', { job: 21, module: 'report', notices: [{ from: 'dates', merged: 7 }], seq: 1 });
  m.put('job.closed', { pr: 21 });
  assert.deepEqual(['notices' in m.s.jobs['21'], m.s.notice_carried['7:dates:report'].job], [false, 21]);
  // a carry with no count folds exactly as before: indexed (an ended job too), the row untouched
  m.put('notice.carried', { job: 21, module: 'report', notices: [{ from: 'dates', merged: 11 }] });
  m.put('job.opened', { pr: 22, module: 'late' });
  m.put('notice.carried', { job: 22, module: 'late', notices: [{ from: 'dates', merged: 11 }] });
  assert.deepEqual([m.s.notice_carried['11:dates:report'].job, 'notices' in m.s.jobs['22'], 'notice_seq' in m.s.jobs['22']], [21, false, false]);
  m.put('job.merged', { pr: 22 });
  assert.equal('carried' in endedJob(m.s, 22), false);
  // a counted carry naming a job the store does not hold: indexed, as before
  m.put('notice.carried', { job: 99, module: 'late', notices: [{ from: 'dates', merged: 12 }], seq: 1 });
  assert.equal(m.s.notice_carried['12:dates:late'].job, 99);
});

test('build-states names each module\'s open job where asked (open_job), and is the very answer it was where not', () => {
  const m = mem();
  declare(m);
  const plainBefore = plain(buildStates(m.s));
  m.put('job.opened', { pr: 30, module: 'orders' });
  m.put('job.opened', { pr: 31, module: 'report' });
  m.put('job.merged', { pr: 31 });
  const bs = buildStates(m.s, { openJob: true });
  assert.deepEqual(Object.fromEntries(Object.entries(bs).map(([k, v]) => [k, v.open_job])), { dates: null, orders: 30, report: null, late: null });
  assert.equal(Object.values(buildStates(m.s)).some((v) => 'open_job' in v), false);
  assert.deepEqual(Object.keys(plainBefore.orders), Object.keys(buildStates(m.s).orders));
});

test('the caps say the store answers notices and takes no reasons sets; a reasons set of before folds to nothing', () => {
  assert.equal(USES_CAPS.notice_answered, 2);
  assert.equal(usesIndex(initial()).caps.notice_answered, 2);
  assert.equal('notice_reasons' in usesIndex(initial()).caps, false);
  const m = mem();
  declare(m);
  const was = plain(m.s);
  m.put('notice.reasons', { pr: 7, provider: 'dates', module: 'orders', digest: 'd'.repeat(64), part: 1, of: 1, count: 1, bytes: 2, text: '[]' });
  m.put('notice.cleared', { module: 'orders', notices: [{ from: 'dates', merged: 7 }] });
  const { seq: _a, last_at: _b, ...now } = plain(m.s);
  const { seq: _c, last_at: _d, ...then } = was;
  assert.deepEqual(now, then);
});

test('on workerd: an answer is taken and read back in told; build-states names open jobs where asked; a job\'s notices are read back', async () => {
  const c = w('nans');
  assert.equal((await r('nans').uses()).caps.notice_answered, 2);
  await c.append('module.declared', { modules: ['dates', 'orders', 'report'].map((name, i) => ({ name, order: i + 1, converted: true, uses: i ? ['dates'] : [] })) });
  await c.append('job.opened', { pr: 7, module: 'dates' });
  await c.append('job.merged', { pr: 7 });
  await c.append('job.opened', { pr: 60, module: 'report' });
  const told60 = { from: 'dates', merged: 7, items: ['parseDay'], line: 'dates parseDay: removed' };
  await c.append('notice.carried', { job: 60, module: 'report', notices: [told60], seq: 1 });
  const key = 'notice.answered:7:dates:orders';
  assert.equal((await c.append('notice.answered', answer(), { key })).duplicate, false);
  assert.equal((await c.append('notice.answered', answer(), { key })).duplicate, true);
  await assert.rejects(c.append('notice.answered', answer({ passed: false }), { key: 'notice.answered:7:dates:bad' }), (e) => e.status === 400);
  const t = await r('nans').told(7);
  assert.equal(t.told.find((u) => u.module === 'orders').answered.by, 'notice-answered');
  const bs = await r('nans').buildStates({ open_job: true });
  assert.deepEqual([bs.report.open_job, bs.orders.open_job], [60, null]);
  assert.equal('open_job' in (await r('nans').buildStates()).report, false);
  // one job's notices as the store counts them: the open job's count and notices, each with its items and line
  const jn = await r('nans').jobNotices({ pr: 60 });
  assert.deepEqual(jn, { pr: 60, module: 'report', state: 'open', merged_at: null, notice_seq: 1, notices: [told60] });
  assert.deepEqual(await r('nans').jobNotices({ pr: 7 }), { none: true }, 'an ended job, its row gone, counts none');
  assert.deepEqual(await r('nans').jobNotices({ pr: 99 }), { none: true });
  await assert.rejects(r('nans').jobNotices({}), (e) => e.status === 400);
  const state = async () => { const s = await (await fetch(`${svc.url}/p/nans/state`, { headers: { authorization: `Bearer ${svc.keys.reader}` } })).json(); return [s.notice_carried, s.jobs['60']]; };
  const was = await state();
  assert.equal(was[1].notice_seq, 1);
});

test('a merge whose notice is not yet written holds its users\' ready jobs, is owed by its merger, and keeps its row until notice.written', () => {
  const m = mem();
  declare(m);
  m.put('session.created', { session: 'ARCH1', role: 'arch' });
  m.put('job.opened', { pr: 7, module: 'dates' });
  m.put('job.opened', { pr: 8, module: 'orders' });
  m.put('job.tests', { pr: 8, passed: true });
  const now = '2026-12-13T00:00:00Z';
  const verdict = () => mergeQueue(m.s, { now }).ready.find((r) => r.pr === 8)?.verdict;
  // the merge command sends its own fact before the merge (state import and reconcile send job.merged alone, which owes none)
  m.put('job.mergedby', { pr: 7, by: 'ARCH1' });
  m.put('job.merged', { pr: 7 });
  assert.equal(m.s.jobs['7'].notice, 'unwritten');
  assert.equal(verdict(), 'waits');
  assert.deepEqual(owed(m.s, { session: 'ARCH1', now }).owed.filter((x) => x.act === 'notice').map((x) => [x.pr, x.why]), [[7, 'its notice is not written: run p4 merge 7 again']]);
  m.put('notice.written', { pr: 7 });
  assert.equal(verdict(), 'merges');
  assert.equal(m.s.jobs['7'], undefined, 'owed nothing more: its row is released');
  assert.deepEqual(owed(m.s, { session: 'ARCH1', now }).owed.filter((x) => x.act === 'notice'), []);
  // a conversion's merge writes no notice
  m.put('job.opened', { pr: 9, module: 'report' });
  m.put('job.kind', { pr: 9, kind: 'conversion' });
  m.put('job.mergedby', { pr: 9, by: 'ARCH1' });
  m.put('job.merged', { pr: 9 });
  assert.equal(m.s.jobs['9']?.notice, undefined);
  m.put('job.merged', { pr: 8 });
  assert.equal(m.s.jobs['8'], undefined, 'a merge with no job.mergedby (an import) owes no notice');
});
