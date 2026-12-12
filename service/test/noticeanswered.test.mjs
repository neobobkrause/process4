// Answering a notice in the store (process/research/notice-answer-design-12dec.md, PR 1, the store side): `notice.answered`
// is validated, indexed, recorded answered in the told history, steps no machine and retires its set unless a live job
// carries it; `notice.carried` with a count (`seq`) is kept on the open job's row and not taken by an ended one, and at the
// job's end its notices stop counting; GET /build-states?open_job=on names each module's open job; the reasons heads say
// whether a notice is answered and what its carrier's state is; GET /notice/reasons?all=on lists the whole index in pages;
// the uses index says caps.notice_answered. A log with neither new form folds as before (and compat-civicsmith.test.mjs).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { startService } from '../lib/local.mjs';
import { connect } from '../lib/client.mjs';
import { answeredValid, carriedValid, reasonsFollow, reasonsQuery, reasonsTouched, REASONS_LIST_MAX } from '../src/noticereasons.mjs';
import { apply, initial, validate, KINDS, REDUCER_VERSION } from '../src/reducer.mjs';
import { told } from '../src/history.mjs';
import { buildStates, usesIndex, USES_CAPS } from '../src/views.mjs';
import { MAPS, STATE_FORM } from '../src/staterows.mjs';

let svc; let w; let r;
before(async () => {
  svc = await startService();
  w = (product) => connect({ url: svc.url, key: svc.keys.writer, product, timeoutMs: 30000 });
  r = (product) => connect({ url: svc.url, key: svc.keys.reader, product, timeoutMs: 30000 });
});
after(() => svc.stop());

const sha = (x) => createHash('sha256').update(x).digest('hex');
const T = 'a'.repeat(40);
function setOf(reasons, { pr = 7, provider = 'dates', module = 'orders', size = 40 } = {}) {
  const text = JSON.stringify(reasons);
  const digest = sha(text);
  const of = Math.max(1, Math.ceil(text.length / size));
  return Array.from({ length: of }, (_, i) => ({
    key: `notice.reasons:${pr}:${provider}:${module}:${digest.slice(0, 16)}:${i + 1}-${of}`,
    body: { pr, provider, module, digest, part: i + 1, of, count: reasons.length, bytes: text.length, text: text.slice(i * size, (i + 1) * size) },
  }));
}
const A = [{ item: 'parseDay', places: [{ file: 'src/orders/index.mjs', line: 6 }], before: 'whole number, 1 to 31', after: 'whole number, 1 to 30' }];
const answer = (o = {}) => ({ pr: 7, provider: 'dates', module: 'orders', commit: T, files: ['test/orders/day.test.mjs'], passed: true, count: 3, ...o });

/** A store in memory as the object keeps it: an events table, the fold, and (as the object takes an event) the follow-up. */
function mem() {
  const db = new DatabaseSync(':memory:');
  const q = (text, ...params) => db.prepare(text).all(...params);
  q('CREATE TABLE events (seq INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT NOT NULL UNIQUE, kind TEXT NOT NULL, body TEXT NOT NULL, at TEXT NOT NULL)');
  const st = { s: initial(), n: 0 };
  const put = (kind, body, key = `k:${Math.random()}`) => {
    validate(kind, body);
    const at = new Date(Date.parse('2026-12-12T00:00:00Z') + 60000 * ++st.n).toISOString();
    const seq = q('INSERT INTO events (key, kind, body, at) VALUES (?, ?, ?, ?) RETURNING seq', key, kind, JSON.stringify(body), at)[0].seq;
    const touched = reasonsTouched(st.s, { kind, body });
    apply(st.s, { seq, key, at, kind, body });
    if (touched) reasonsFollow(q, st.s, touched);
    return { seq, at };
  };
  const send = (events) => events.map((e) => put('notice.reasons', e.body, e.key));
  const refold = () => {
    const s = initial();
    for (const e of q("SELECT seq, key, kind, at, CASE kind WHEN 'notice.reasons' THEN json_remove(body, '$.text') ELSE body END AS body FROM events ORDER BY seq")) apply(s, { seq: e.seq, key: e.key, at: e.at, kind: e.kind, body: JSON.parse(e.body) });
    return s;
  };
  return { q, put, send, refold, get s() { return st.s; } };
}
const plain = (x) => JSON.parse(JSON.stringify(x));
const texts = (m) => m.q("SELECT COUNT(*) AS n FROM events WHERE kind = 'notice.reasons' AND json_extract(body, '$.text') IS NOT NULL")[0].n;
const declare = (m) => m.put('module.declared', { modules: ['dates', 'orders', 'report', 'late'].map((name, i) => ({ name, order: i + 1, converted: true, uses: i ? ['dates'] : [] })) });

test('validation: notice.answered names its notice, told module, commit, test files, a pass and its count; notice.carried may name a count', () => {
  assert.ok(KINDS.has('notice.answered'));
  assert.doesNotThrow(() => validate('notice.answered', answer()));
  assert.doesNotThrow(() => validate('notice.answered', answer({ files: [], count: 0 })), 'an empty list passes at once');
  for (const bad of [{ pr: 0 }, { pr: '7' }, { provider: 'Bad' }, { module: '' }, { commit: 'abc' }, { commit: undefined }, { files: 'x' }, { files: [''] }, { files: [5] },
    { files: ['x'.repeat(1001)] }, { files: Array(5001).fill('t') }, { passed: false }, { passed: 'yes' }, { count: -1 }, { count: 1.5 }, { count: undefined }]) {
    assert.throws(() => answeredValid(answer(bad)), /notice\.answered: \{pr, provider, module, commit, files/, JSON.stringify(bad).slice(0, 80));
  }
  const c = { job: 12, module: 'orders', notices: [{ from: 'dates', merged: 7 }] };
  assert.doesNotThrow(() => validate('notice.carried', { ...c, seq: 2 }));
  for (const seq of [0, -1, 1.5, '2', null]) assert.throws(() => carriedValid({ ...c, seq }), /notice\.carried: \{job, module, notices: \[\{from, merged\}\], seq\?\}/);
});

test('notice.answered is indexed, recorded answered in the told history, and moves no machine: notice_open and build_state stand', () => {
  const m = mem();
  declare(m);
  m.put('job.opened', { pr: 7, module: 'dates' });
  m.put('job.merged', { pr: 7 });
  // one told module that waited (notice.arrived before), one answered at once (no notice.arrived)
  m.put('notice.arrived', { module: 'report', provider: 'dates', pr: 7, items: ['parseDay'], places: [] });
  const before = plain(m.s.modules);
  const effects = m.s.effects_log.length;
  assert.equal('notice_answered' in m.s, false, 'made only when the first answer comes');
  const one = m.put('notice.answered', answer(), 'notice.answered:7:dates:orders');
  const two = m.put('notice.answered', answer({ module: 'report', commit: 'b'.repeat(40), count: 0, files: [] }), 'notice.answered:7:dates:report');
  assert.deepEqual(plain(m.s.notice_answered), { '7:dates:orders': { commit: T, at: one.at, seq: one.seq }, '7:dates:report': { commit: 'b'.repeat(40), at: two.at, seq: two.seq } });
  assert.deepEqual(plain(m.s.modules), before, 'no build_state, notice_open or signal moved');
  assert.equal(m.s.effects_log.length, effects, 'no machine step');
  const t = told(m.s, { pr: 7 });
  const by = Object.fromEntries(t.told.map((u) => [u.module, u]));
  assert.deepEqual(by.orders.answered, { at: one.at, by: 'notice-answered', commit: T, tests: 3 });
  assert.deepEqual([by.orders.items, by.orders.state], [[], m.s.modules.orders.build_state], 'told, with no items, in its state then');
  assert.deepEqual(by.report.answered, { at: two.at, by: 'notice-answered', commit: 'b'.repeat(40), tests: 0 }, 'the told entry that waited is answered');
  assert.deepEqual(by.report.items, ['parseDay'], 'its notice is kept');
  assert.equal(t.answered, 2);
  // an answer already standing is not replaced; the newest answer stands in the index
  const three = m.put('notice.answered', answer({ commit: 'c'.repeat(40) }));
  assert.equal(told(m.s, { pr: 7 }).told.find((u) => u.module === 'orders').answered.commit, T);
  assert.deepEqual(m.s.notice_answered['7:dates:orders'], { commit: 'c'.repeat(40), at: three.at, seq: three.seq });
  // notify.done still closes the owed fan-out
  assert.ok(m.s.notices_owed['7']);
  m.put('notify.done', { pr: 7 });
  assert.equal(m.s.notices_owed['7'], undefined);
  // a conversion merge tells no module: the answer is indexed, the history names no told module for it
  m.put('job.opened', { pr: 8, module: 'late', kind: 'conversion' });
  m.put('job.merged', { pr: 8 });
  m.put('notice.answered', answer({ pr: 8, provider: 'late' }));
  assert.ok(m.s.notice_answered['8:late:orders']);
  assert.deepEqual(told(m.s, { pr: 8 }).told, []);
  assert.deepEqual(plain(m.refold()), plain(m.s), 'a refold gives the same state');
});

test('an answer retires its set unless a live job carries it; the set leaves the index; a refold folds the same', () => {
  const m = mem();
  declare(m);
  m.send(setOf(A));
  m.send(setOf(A, { module: 'report' }));
  m.put('job.opened', { pr: 20, module: 'report' });
  m.put('notice.carried', { job: 20, module: 'report', notices: [{ from: 'dates', merged: 7 }], seq: 1 });
  const n = setOf(A).length;
  assert.equal(texts(m), 2 * n);
  m.put('notice.answered', answer());
  assert.equal(m.s.notice_reasons['7:dates:orders'], undefined, 'answered, carried by no job: retired, and its entry gone');
  assert.equal(texts(m), n);
  m.put('notice.answered', answer({ module: 'report' }));
  assert.equal(m.s.notice_reasons['7:dates:report'].complete, true, 'a set an open job carries is kept');
  assert.equal(texts(m), n);
  // an answer for a merge with no set changes no set
  m.put('notice.answered', answer({ pr: 9 }));
  assert.deepEqual(Object.keys(m.s.notice_reasons), ['7:dates:report']);
  assert.deepEqual(plain(m.refold()), plain(m.s));
});

test('notice.carried with a count: kept on the open job\'s row, not taken by an ended job; at the job\'s end its notices stop counting', () => {
  const m = mem();
  declare(m);
  m.put('job.opened', { pr: 20, module: 'orders' });
  m.put('notice.carried', { job: 20, module: 'orders', notices: [{ from: 'dates', merged: 7 }], seq: 2 });
  m.put('notice.carried', { job: 20, module: 'orders', notices: [{ from: 'dates', merged: 7 }, { from: 'report', merged: 8 }], seq: 1 });
  let j = m.s.jobs['20'];
  assert.deepEqual([j.notice_seq, plain(j.notices)], [2, [{ from: 'dates', merged: 7 }, { from: 'report', merged: 8 }]], 'the largest count, the union of notices');
  m.put('notice.carried', { job: 20, module: 'orders', notices: [{ from: 'late', merged: 9 }], seq: 3 });
  assert.deepEqual([j.notice_seq, j.notices.length], [3, 3]);
  m.put('job.merged', { pr: 20 });
  j = m.s.jobs['20'];
  assert.deepEqual(['notices' in j, 'notice_seq' in j, j.carried.length], [false, false, 3], 'ended: what it carried stays as `carried`, and counts no more');
  assert.deepEqual(Object.keys(m.s.notice_carried), [], 'its merge took the index entries away (carriedEnded)');
  // a counted carry to an ended job is not taken: neither the index nor the row
  const was = plain(m.s);
  m.put('notice.carried', { job: 20, module: 'orders', notices: [{ from: 'dates', merged: 10 }], seq: 4 });
  const { seq: _a, last_at: _b, ...now } = plain(m.s);
  const { seq: _c, last_at: _d, ...then } = was;
  assert.deepEqual(now, then);
  // a plain close: its notices stop counting too, its index entries stay (a closed job carries nothing: liveCarrier)
  m.put('job.opened', { pr: 21, module: 'report' });
  m.put('notice.carried', { job: 21, module: 'report', notices: [{ from: 'dates', merged: 7 }], seq: 1 });
  m.put('job.closed', { pr: 21 });
  assert.deepEqual(['notices' in m.s.jobs['21'], m.s.jobs['21'].carried.length, m.s.notice_carried['7:dates:report'].job], [false, 1, 21]);
  // a carry with no count folds exactly as before: indexed (an ended job too), the row untouched
  m.put('notice.carried', { job: 21, module: 'report', notices: [{ from: 'dates', merged: 11 }] });
  m.put('job.opened', { pr: 22, module: 'late' });
  m.put('notice.carried', { job: 22, module: 'late', notices: [{ from: 'dates', merged: 11 }] });
  assert.deepEqual([m.s.notice_carried['11:dates:report'].job, 'notices' in m.s.jobs['22'], 'notice_seq' in m.s.jobs['22']], [21, false, false]);
  m.put('job.merged', { pr: 22 });
  assert.equal('carried' in m.s.jobs['22'], false);
  // a counted carry naming a job the store does not hold: indexed, as before
  m.put('notice.carried', { job: 99, module: 'late', notices: [{ from: 'dates', merged: 12 }], seq: 1 });
  assert.equal(m.s.notice_carried['12:dates:late'].job, 99);
  assert.deepEqual(plain(m.refold()), plain(m.s));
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

test('the heads say whether a notice is answered and its carrier\'s state; told modules held with no set are named', () => {
  const m = mem();
  declare(m);
  m.send(setOf(A, { module: 'orders' }));
  m.send(setOf(A, { module: 'report' }));
  m.send(setOf(A, { module: 'late' }));
  const head = (module) => { const x = reasonsQuery(m.q, m.s, { pr: '7', provider: 'dates', module, head: 'on' }); return [x.none ?? false, x.answered, x.carrier, x.carrier_job, x.carrier_nothing_to_change ?? false]; };
  assert.deepEqual(head('orders'), [false, false, 'none', null, false]);
  m.put('job.opened', { pr: 40, module: 'orders' });
  m.put('notice.carried', { job: 40, module: 'orders', notices: [{ from: 'dates', merged: 7 }], seq: 1 });
  assert.deepEqual(head('orders'), [false, false, 'open', 40, false]);
  m.put('job.merged', { pr: 40 });
  assert.deepEqual(head('orders'), [true, false, 'merged', 40, false], 'its set left the index at the merge; the row names the carrier');
  m.put('job.opened', { pr: 41, module: 'report' });
  m.put('notice.carried', { job: 41, module: 'report', notices: [{ from: 'dates', merged: 7 }], seq: 1 });
  m.put('job.closed', { pr: 41 });
  assert.deepEqual(head('report'), [false, false, 'closed', 41, false], 'closed unmerged: the set waits again');
  m.put('job.opened', { pr: 42, module: 'report' });
  m.put('notice.carried', { job: 42, module: 'report', notices: [{ from: 'dates', merged: 7 }], seq: 1 });
  m.put('job.closed', { pr: 42, nothing_to_change: true });
  assert.deepEqual(head('report'), [true, false, 'closed', 42, true], 'a close that found nothing to change answered it');
  m.put('notice.answered', answer({ module: 'late' }));
  assert.deepEqual(head('late'), [true, true, 'none', null, false]);
  m.put('notice.answered', answer({ module: 'dates', provider: 'report' }));
  // the merge's heads: the sets held, then the told modules held answered or carried with no set
  m.send(setOf(A, { module: 'fresh' }));
  const heads = reasonsQuery(m.q, m.s, { pr: '7' });
  assert.deepEqual(heads.sets.map((x) => [x.provider, x.module, x.none ?? false, x.answered, x.carrier]), [
    ['dates', 'fresh', false, false, 'none'],
    ['dates', 'late', true, true, 'none'],
    ['report', 'dates', true, true, 'none'],
    ['dates', 'orders', true, false, 'merged'],
    ['dates', 'report', true, false, 'closed'],
  ]);
  assert.equal(heads.sets.find((x) => x.module === 'report').carrier_nothing_to_change, true);
  assert.equal('digest' in heads.sets[1], false, 'an entry with no set carries no digest: a sender that reads only sets sends it, as before');
});

test('the whole index, across merges, in pages ordered by key (GET notice/reasons?all=on)', () => {
  const m = mem();
  declare(m);
  for (const pr of [7, 12, 3]) for (const module of ['orders', 'report']) m.send(setOf(A, { pr, module }));
  m.put('job.opened', { pr: 50, module: 'orders' });
  m.put('notice.carried', { job: 50, module: 'orders', notices: [{ from: 'dates', merged: 12 }], seq: 1 });
  const all = reasonsQuery(m.q, m.s, { all: 'on' });
  assert.deepEqual(all.sets.map((x) => x.key), ['12:dates:orders', '12:dates:report', '3:dates:orders', '3:dates:report', '7:dates:orders', '7:dates:report']);
  assert.deepEqual([all.at_seq, all.next], [m.s.seq, null]);
  const e = all.sets[0];
  assert.deepEqual([e.pr, e.provider, e.module, e.complete, e.retired, e.job, e.answered, e.carrier, 'parts' in e], [12, 'dates', 'orders', true, false, 50, false, 'open', false]);
  const keys = [];
  let after; let pages = 0;
  for (;;) {
    const a = reasonsQuery(m.q, m.s, { all: 'on', limit: '4', after });
    keys.push(...a.sets.map((x) => x.key)); pages += 1;
    if (a.next == null) break;
    after = a.next;
  }
  assert.deepEqual([keys, pages], [all.sets.map((x) => x.key), 2]);
  assert.equal(reasonsQuery(m.q, m.s, { all: 'on', limit: '99999' }).sets.length, 6);
  assert.ok(REASONS_LIST_MAX >= 500);
  assert.deepEqual(reasonsQuery(m.q, initial(), { all: 'on' }), { at_seq: 0, sets: [], next: null });
});

test('no version change: reducer 19, state form 1; the answers are a row map; the caps say the store takes answers', () => {
  assert.deepEqual([REDUCER_VERSION, STATE_FORM], [19, 1]);
  assert.ok(MAPS.includes('notice_answered'));
  assert.equal(USES_CAPS.notice_answered, 2);
  assert.equal(usesIndex(initial()).caps.notice_answered, 2);
  assert.equal('notice_answered' in initial(), false);
});

test('on workerd: an answer is taken and read back in the heads, the listing and told; build-states names open jobs where asked; a rebuild folds the same', async () => {
  const c = w('nans');
  assert.equal((await r('nans').uses()).caps.notice_answered, 2);
  await c.append('module.declared', { modules: ['dates', 'orders', 'report'].map((name, i) => ({ name, order: i + 1, converted: true, uses: i ? ['dates'] : [] })) });
  await c.append('job.opened', { pr: 7, module: 'dates' });
  await c.append('job.merged', { pr: 7 });
  for (const e of setOf(A)) await c.append('notice.reasons', e.body, { key: e.key });
  for (const e of setOf(A, { module: 'report' })) await c.append('notice.reasons', e.body, { key: e.key });
  await c.append('job.opened', { pr: 60, module: 'report' });
  await c.append('notice.carried', { job: 60, module: 'report', notices: [{ from: 'dates', merged: 7 }], seq: 1 });
  const key = 'notice.answered:7:dates:orders';
  assert.equal((await c.append('notice.answered', answer(), { key })).duplicate, false);
  assert.equal((await c.append('notice.answered', answer(), { key })).duplicate, true);
  await assert.rejects(c.append('notice.answered', answer({ passed: false }), { key: 'notice.answered:7:dates:bad' }), (e) => e.status === 400);
  const heads = await r('nans').noticeReasons({ pr: 7 });
  assert.deepEqual(heads.sets.map((x) => [x.module, x.none ?? false, x.answered, x.carrier]), [['report', false, false, 'open'], ['orders', true, true, 'none']]);
  const all = await r('nans').noticeReasons({ all: true, limit: 1 });
  assert.deepEqual([all.sets.map((x) => x.key), all.next], [['7:dates:report'], null]);
  const t = await r('nans').told(7);
  assert.equal(t.told.find((u) => u.module === 'orders').answered.by, 'notice-answered');
  const bs = await r('nans').buildStates({ open_job: true });
  assert.deepEqual([bs.report.open_job, bs.orders.open_job], [60, null]);
  assert.equal('open_job' in (await r('nans').buildStates()).report, false);
  // one job's notices as the store counts them: the open job's count and notices, each with its standing set's count and digest
  const jn = await r('nans').jobNotices({ pr: 60 });
  assert.deepEqual(jn, { pr: 60, module: 'report', state: 'open', merged_at: null, notice_seq: 1, notices: [{ from: 'dates', merged: 7, reasons: A.length, digest: setOf(A, { module: 'report' })[0].body.digest }] });
  assert.deepEqual((await r('nans').jobNotices({ pr: 7 })).notices, [], 'an ended job counts none');
  assert.deepEqual(await r('nans').jobNotices({ pr: 99 }), { none: true });
  await assert.rejects(r('nans').jobNotices({}), (e) => e.status === 400);
  const state = async () => { const s = await (await fetch(`${svc.url}/p/nans/state`, { headers: { authorization: `Bearer ${svc.keys.reader}` } })).json(); return [s.notice_answered, s.notice_reasons, s.notice_carried, s.jobs['60']]; };
  const was = await state();
  assert.equal(was[0]['7:dates:orders'].commit, T);
  assert.equal(was[3].notice_seq, 1);
  const rb = await (await fetch(`${svc.url}/p/nans/admin/rebuild`, { method: 'POST', headers: { authorization: `Bearer ${svc.keys.import}` } })).json();
  assert.equal(rb.rebuilt, true);
  assert.deepEqual(await state(), was);
});
