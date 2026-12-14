// A notice's full reasons in the store (noticereasons.mjs): `notice.reasons` pieces fold into a small index without their
// text; the newest complete set of a (merge, provider, told module) wins; GET /notice/reasons answers the standing set's
// pieces in bounded pages, whose text joined has the set's digest, kept a row a piece in its own table; a piece held sent
// again is a duplicate; `notice.carried` is indexed; the object retires a set (its text deleted) when the job that carries it
// merges or closes with nothing to change, when it is cleared and no job carries it, and when a newer whole set replaces it,
// and at no other time.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { startService } from '../lib/local.mjs';
import { connect } from '../lib/client.mjs';
import { NOTICE_TEXT, applyReasons, reasonsFollow, reasonsQuery, reasonsRetire, reasonsTake, reasonsTouched, reasonsValid, carriedValid, clearedValid } from '../src/noticereasons.mjs';
import { apply, initial, repeated, validate, KINDS, REDUCER_VERSION } from '../src/reducer.mjs';
import { STATE_FORM, MAPS } from '../src/staterows.mjs';
import { USES_FORM_VERSION } from '../src/usestable.mjs';
import { USES_CAPS, usesIndex } from '../src/views.mjs';

let svc; let w; let r;
before(async () => {
  svc = await startService();
  w = (product) => connect({ url: svc.url, key: svc.keys.writer, product, timeoutMs: 30000 });
  r = (product) => connect({ url: svc.url, key: svc.keys.reader, product, timeoutMs: 30000 });
});
after(() => svc.stop());

const sha = (x) => createHash('sha256').update(x).digest('hex');
/** A set's events: the reasons' JSON cut into pieces of `size` characters. */
function setOf(reasons, { pr = 7, provider = 'dates', module = 'orders', size = 40 } = {}) {
  const text = JSON.stringify(reasons);
  const digest = sha(text);
  const of = Math.max(1, Math.ceil(text.length / size));
  return Array.from({ length: of }, (_, i) => ({
    key: `notice.reasons:${pr}:${provider}:${module}:${digest.slice(0, 16)}:${i + 1}-${of}`,
    body: { pr, provider, module, digest, part: i + 1, of, count: reasons.length, bytes: text.length, text: text.slice(i * size, (i + 1) * size) },
  }));
}
const A = [{ item: 'parseDay', places: [{ file: 'src/orders/index.mjs', line: 6 }], before: 'whole number, 1 to 31', after: 'whole number, 1 to 30' }, { item: 'formatDay', whole: 'x' }];
const B = [{ item: 'parseDay', places: [{ file: 'src/orders/index.mjs', line: 9 }], before: 'b', after: 'a "quoted" \\ line\nnext' }];

/** A store in memory as the object keeps it (worker.js append, take): the state, and the text a row a piece. */
function mem() {
  const db = new DatabaseSync(':memory:');
  const q = (text, ...params) => db.prepare(text).all(...params);
  q(NOTICE_TEXT);
  const st = { s: initial() };
  const put = (kind, body, key = `k:${Math.random()}`) => {
    validate(kind, body);
    if (repeated(st.s, { key, kind, body })) { if (kind === 'notice.reasons') reasonsTake(q, st.s, body); return { duplicate: true }; }
    const seq = st.s.seq + 1;
    const touched = reasonsTouched(st.s, { kind, body });
    apply(st.s, { seq, key, at: '2026-12-10T00:00:00Z', kind, body });
    if (kind === 'notice.reasons') reasonsTake(q, st.s, body);
    if (touched) reasonsFollow(q, st.s, touched);
    return { seq };
  };
  const send = (events) => events.map((e) => put('notice.reasons', e.body, e.key));
  const texts = () => q('SELECT COUNT(*) AS n FROM notice_text')[0].n;
  return { q, put, send, texts, get s() { return st.s; } };
}
const plain = (x) => JSON.parse(JSON.stringify(x));
const readAll = (m, o = {}) => {
  let after = 0; let text = ''; let pages = 0; let head;
  for (;;) {
    const a = reasonsQuery(m.q, m.s, { pr: '7', provider: 'dates', module: 'orders', after, ...o });
    head = a; pages += 1;
    text += a.parts.map((p) => p.text).join('');
    if (a.next == null) break;
    after = a.next;
  }
  return { head, text, pages };
};

test('validation: a piece names its notice, told module, digest, part and counts, and carries text; a carried names its job and notices', () => {
  const [one] = setOf(A);
  assert.doesNotThrow(() => validate('notice.reasons', one.body));
  for (const bad of [{ pr: 0 }, { pr: '7' }, { provider: 'Bad Name' }, { module: '' }, { digest: 'abc' }, { part: 0 }, { part: one.body.of + 1 }, { of: 0 }, { of: 20001 }, { count: -1 }, { bytes: 1.5 }, { text: undefined }, { text: 5 }, { bytes: 3 }, { retired: true }]) {
    assert.throws(() => reasonsValid({ ...one.body, ...bad }), /notice\.reasons: \{pr, provider, module, digest/, JSON.stringify(bad));
  }
  assert.doesNotThrow(() => validate('notice.carried', { job: 12, module: 'orders', notices: [{ from: 'dates', merged: 7 }] }));
  for (const bad of [{ job: 0 }, { module: 'X' }, { notices: [] }, { notices: [{ from: 'dates' }] }, { notices: [{ from: 'D', merged: 7 }] }, { notices: 'x' }]) {
    assert.throws(() => carriedValid({ job: 12, module: 'orders', notices: [{ from: 'dates', merged: 7 }], ...bad }), /notice\.carried: \{job, module, notices/);
  }
  assert.ok(KINDS.has('notice.reasons') && KINDS.has('notice.carried'));
});

test('the fold keeps a small index without the text; a set is complete once every piece has come, in any order', () => {
  const m = mem();
  assert.equal('notice_reasons' in m.s, false);
  const ev = setOf(A);
  assert.ok(ev.length > 3);
  m.send([ev[2], ev[0]]);
  const e = m.s.notice_reasons['7:dates:orders'];
  assert.deepEqual([e.complete, e.have, e.of, e.count, e.bytes, e.digest], [false, 2, ev.length, 2, JSON.stringify(A).length, sha(JSON.stringify(A))]);
  const head = reasonsQuery(m.q, m.s, { pr: '7', provider: 'dates', module: 'orders' });
  assert.deepEqual([head.complete, head.have, head.parts, head.next], [false, [1, 3], [], null], 'a set not complete gives no pieces, and says which have come');
  m.send(ev);
  assert.equal(e.complete, true);
  assert.equal(JSON.stringify(m.s.notice_reasons).includes('parseDay'), false, 'the index holds no text');
  assert.ok(JSON.stringify(e).length < 400 + 8 * ev.length, 'the index entry is small');
  assert.deepEqual(reasonsQuery(m.q, m.s, { pr: '7', provider: 'dates', module: 'report' }), { none: true, job: null, answered: false, carrier: 'none', carrier_job: null });
  assert.throws(() => reasonsQuery(m.q, m.s, { pr: '7', provider: 'dates' }), (x) => x.status === 400);
  assert.throws(() => reasonsQuery(m.q, m.s, { provider: 'dates', module: 'orders' }), (x) => x.status === 400);
  // the merge's sets alone, no piece: what a sender asks once
  m.send(setOf(B, { module: 'report' }).slice(0, 1));
  m.send(setOf(B, { pr: 71 }));
  const heads = reasonsQuery(m.q, m.s, { pr: '7' });
  assert.deepEqual([heads.pr, heads.at_seq, heads.sets.map((x) => [x.provider, x.module, x.complete, x.have, 'parts' in x])], [7, m.s.seq, [['dates', 'orders', true, ev.length, false], ['dates', 'report', false, [1], false]]]);
  assert.deepEqual(reasonsQuery(m.q, m.s, { pr: '70' }).sets, []);
});

test('the read is paged by its bytes, one piece at least; the pieces joined are the reasons, and their digest the set\'s', () => {
  const m = mem();
  const ev = setOf(A);
  m.send(ev);
  const whole = readAll(m);
  assert.equal(whole.pages, 1);
  assert.equal(whole.text, JSON.stringify(A));
  assert.equal(sha(whole.text), whole.head.digest);
  assert.deepEqual(JSON.parse(whole.text), A);
  const paged = readAll(m, { cap: 100 });
  assert.ok(paged.pages > 1 && paged.pages < ev.length);
  assert.equal(paged.text, whole.text);
  const one = readAll(m, { cap: 1 });
  assert.equal(one.pages, ev.length, 'a cap under one piece still answers one piece a page');
  assert.equal(one.text, whole.text);
  const first = reasonsQuery(m.q, m.s, { pr: '7', provider: 'dates', module: 'orders', cap: '100' });
  assert.deepEqual([first.parts.map((p) => p.part), first.next], [[1, 2], 2]);
  assert.deepEqual(reasonsQuery(m.q, m.s, { pr: '7', provider: 'dates', module: 'orders', head: 'on' }).parts, []);
  assert.deepEqual(reasonsQuery(m.q, m.s, { pr: '7', provider: 'dates', module: 'orders', after: String(ev.length) }).parts, []);
});

test('a re-run is a duplicate; a re-run that tells differently is a new set, and the newest complete set wins', () => {
  const m = mem();
  const a = setOf(A); const b = setOf(B);
  m.send(a);
  const n = m.s.seq;
  assert.ok(m.send(a).every((x) => x.duplicate));
  assert.ok(m.send(a.map((e) => ({ ...e, key: `${e.key}:other` }))).every((x) => x.duplicate), 'under any key');
  assert.equal(m.s.seq, n);
  // B arriving: A stands, and is still read whole, until B is complete
  m.send(b.slice(0, 1));
  let head = reasonsQuery(m.q, m.s, { pr: '7', provider: 'dates', module: 'orders', head: 'on' });
  assert.deepEqual([head.digest, head.complete, head.arriving.digest, head.arriving.have], [a[0].body.digest, true, b[0].body.digest, [1]]);
  assert.equal(readAll(m).text, JSON.stringify(A));
  m.send(b);
  head = reasonsQuery(m.q, m.s, { pr: '7', provider: 'dates', module: 'orders', head: 'on' });
  assert.deepEqual([head.digest, head.complete, head.arriving], [b[0].body.digest, true, undefined]);
  assert.equal(readAll(m).text, JSON.stringify(B));
  assert.equal(m.texts(), b.length, 'the replaced set\'s text is gone');
  // told as A again: a new set arriving beside B, which wins once whole
  assert.ok(m.send(a).every((x) => !x.duplicate));
  assert.equal(readAll(m).text, JSON.stringify(A));
  // where no set is complete, a different one arriving replaces the one arriving
  const k = mem();
  k.send(a.slice(0, 2));
  k.send(b);
  assert.equal(readAll(k).text, JSON.stringify(B));
  assert.equal(k.texts(), b.length);
  // a piece of the standing set sent again under another key: the first stands
  k.send([{ ...b[0], key: 'another-key-for-piece-1' }]);
  assert.equal(readAll(k).text, JSON.stringify(B));
  // sets of other told modules, providers and merges are apart
  m.send(setOf(B, { module: 'report' }));
  m.send(setOf(A, { provider: 'report' }));
  m.send(setOf(A, { pr: 8 }));
  assert.deepEqual(Object.keys(m.s.notice_reasons), ['7:dates:orders', '7:dates:report', '7:report:orders', '8:dates:orders']);
});

test('the retire function deletes the standing set\'s text, its counts and digest kept; the set sent again is held again', () => {
  const m = mem();
  const b = setOf(B);
  m.send(b);
  assert.equal(m.texts(), b.length);
  reasonsRetire(m.q, m.s, '7:dates:orders');
  assert.equal(m.texts(), 0);
  const head = reasonsQuery(m.q, m.s, { pr: '7', provider: 'dates', module: 'orders' });
  assert.deepEqual([head.retired, head.complete, head.count, head.digest, head.parts, head.have], [true, false, 1, b[0].body.digest, [], []], 'retired: the counts and digest stay, no piece is given');
  assert.ok(m.send(b).every((x) => !x.duplicate), 'a retired set\'s pieces are not held: they are taken again');
  assert.equal(readAll(m).text, JSON.stringify(B), 'held again, whole');
  reasonsRetire(m.q, m.s, '9:dates:orders');
});

// A set the state names whose text no table holds (an older object's, before ARCH's step took it in): read as not held.
test('a set whose text is not held is read as retired; a piece sent again is kept', () => {
  const m = mem();
  const b = setOf(B);
  m.send(b);
  m.q('DELETE FROM notice_text');
  const head = reasonsQuery(m.q, m.s, { pr: '7', provider: 'dates', module: 'orders' });
  assert.deepEqual([head.retired, head.complete, head.parts], [true, false, []]);
  assert.ok(m.send(b).every((x) => x.duplicate));
  assert.equal(readAll(m).text, JSON.stringify(B));
});

test('notice.carried is indexed by the set it names, the newest standing; a log with neither kind has neither index', () => {
  const m = mem();
  m.put('owner.words', { text: 'x' });
  assert.deepEqual(['notice_reasons' in m.s, 'notice_carried' in m.s], [false, false]);
  m.put('notice.carried', { job: 12, module: 'orders', notices: [{ from: 'dates', merged: 7 }, { from: 'report', merged: 8 }] });
  assert.deepEqual(plain(m.s.notice_carried), { '7:dates:orders': { job: 12, seq: 2 }, '8:report:orders': { job: 12, seq: 2 } });
  assert.deepEqual(reasonsQuery(m.q, m.s, { pr: '7', provider: 'dates', module: 'orders' }), { none: true, job: 12, answered: false, carrier: 'open', carrier_job: 12 }, 'a carried may come before its set');
  m.send(setOf(A));
  assert.equal(reasonsQuery(m.q, m.s, { pr: '7', provider: 'dates', module: 'orders', head: 'on' }).job, 12);
  m.put('notice.carried', { job: 15, module: 'orders', notices: [{ from: 'dates', merged: 7 }] });
  assert.equal(reasonsQuery(m.q, m.s, { pr: '7', provider: 'dates', module: 'orders', head: 'on' }).job, 15);
  assert.equal(m.s.notice_carried['8:report:orders'].job, 12);
});

test('the object retires a set when its job merges or closes with nothing to change, when it is cleared uncarried, and when a newer whole set replaces it; never one a job still carries; a retired set no job carries leaves the index', () => {
  const m = mem();
  const texts = () => m.texts();
  const state = (module, pr = 7) => { const e = m.s.notice_reasons[`${pr}:dates:${module}`]; return e ? [e.complete || e.retired, e.retired] : 'gone'; };
  const a = setOf(A); const b = setOf(B);
  m.put('module.declared', { modules: ['dates', 'orders', 'report', 'late'].map((name, i) => ({ name, order: i + 1, uses: [] })) });
  // a newer whole set replaces: the older one's bodies go at once, the newer is read
  m.send(a);
  m.send(b.slice(0, 1));
  assert.equal(texts(), a.length + 1, 'the standing set is kept while the newer one arrives');
  m.send(b);
  assert.deepEqual([state('orders'), texts()], [[true, false], b.length]);
  assert.equal(readAll(m).text, JSON.stringify(B));
  // carried by job 12: kept while the job is open, and when it closes without nothing-to-change
  m.put('job.opened', { pr: 12, module: 'orders' });
  m.put('notice.carried', { job: 12, module: 'orders', notices: [{ from: 'dates', merged: 7 }] });
  m.put('notice.cleared', { module: 'orders', notices: [{ from: 'dates', merged: 7 }] });
  assert.deepEqual(state('orders'), [true, false], 'a clearing does not retire a set a job carries');
  m.put('job.closed', { pr: 12 });
  assert.deepEqual([state('orders'), m.s.notice_carried['7:dates:orders'].job], [[true, false], 12], 'closed otherwise: kept');
  // the notice goes to the next job, which closes with nothing to change: retired, and its entry goes
  m.put('job.opened', { pr: 13, module: 'orders' });
  m.put('notice.carried', { job: 13, module: 'orders', notices: [{ from: 'dates', merged: 7 }] });
  m.put('job.merged', { pr: 12 }, 'a-merge-after-the-close-of-12');
  assert.deepEqual(state('orders'), [true, false], 'another job\'s end does not retire it');
  m.put('job.closed', { pr: 13, nothing_to_change: true });
  assert.deepEqual([state('orders'), texts(), m.s.notice_carried], ['gone', 0, {}]);
  assert.deepEqual(reasonsQuery(m.q, m.s, { pr: '7', provider: 'dates', module: 'orders' }), { none: true, job: null, answered: false, carrier: 'none', carrier_job: null });
  // carried by a job that merges: retired at the merge, and gone; a set never carried is kept until cleared
  m.send(setOf(A, { module: 'report' }));
  m.send(setOf(A, { module: 'late' }));
  m.put('job.opened', { pr: 14, module: 'report' });
  m.put('notice.carried', { job: 14, module: 'report', notices: [{ from: 'dates', merged: 7 }, { from: 'dates', merged: 99 }] });
  m.put('job.merged', { pr: 14 });
  assert.deepEqual([state('report'), state('late'), texts()], ['gone', [true, false], a.length]);
  m.put('job.merged', { pr: 99 }, 'a-merge-of-a-job-the-store-never-saw-open');
  m.put('notice.cleared', { module: 'late', notices: [{ from: 'dates', merged: 7 }, { from: 'dates', merged: 98 }] });
  assert.deepEqual([state('late'), texts()], ['gone', 0]);
  // a set whose carrying job closed unmerged waits again: kept, and a later clearing retires it (the closed job carries nothing)
  m.send(setOf(A, { pr: 8 }));
  m.put('job.opened', { pr: 15, module: 'orders' });
  m.put('notice.carried', { job: 15, module: 'orders', notices: [{ from: 'dates', merged: 8 }] });
  m.put('job.closed', { pr: 15 });
  assert.deepEqual([state('orders', 8), texts()], [[true, false], a.length], 'closed unmerged: kept for the next job');
  m.put('notice.cleared', { module: 'orders', notices: [{ from: 'dates', merged: 8 }] });
  assert.deepEqual([state('orders', 8), texts(), m.s.notice_carried], ['gone', 0, {}]);
  // a set sent again after it went is held afresh
  m.send(setOf(A, { module: 'late' }));
  assert.deepEqual(state('late'), [true, false]);
  assert.throws(() => clearedValid({ module: 'late', notices: [] }), /notice\.cleared: \{module, notices/);
  assert.ok(KINDS.has('notice.cleared'));
});

test('the kinds came without a version change: reducer 19, state form 1, the uses form as it was; the caps say the store takes the reasons', () => {
  // A change of any of these makes every object refold its whole log, or rebuild its tables, on its next start (civicsmith's
  // log is about 900 MB). These kinds must not be the cause: change the numbers here only with a change that needs it.
  assert.deepEqual([REDUCER_VERSION, STATE_FORM, USES_FORM_VERSION], [19, 1, 1]);
  assert.ok(MAPS.includes('notice_reasons') && MAPS.includes('notice_carried'));
  assert.equal(USES_CAPS.notice_reasons, 1);
  assert.equal(usesIndex(initial()).caps.notice_reasons, 1);
  assert.deepEqual(Object.keys(initial()).filter((k) => /notice_(reasons|carried)/.test(k)), [], 'made only when the first such event comes');
});

test('on workerd: pieces are taken, read back in pages and are duplicates when sent again; a body over the bound is refused; the text goes with its set', async () => {
  const c = w('nrs');
  assert.equal((await r('nrs').uses()).caps.notice_reasons, 1);
  const big = Array.from({ length: 30 }, (_, i) => ({ item: `item${i}`, before: 'x'.repeat(20000), after: `after ${i}` }));
  const ev = setOf(big, { size: 200000 });
  assert.ok(ev.length >= 3);
  for (const e of ev) assert.equal((await c.append('notice.reasons', e.body, { key: e.key })).duplicate, false);
  for (const e of ev) assert.equal((await c.append('notice.reasons', e.body, { key: e.key })).duplicate, true);
  await c.append('notice.carried', { job: 12, module: 'orders', notices: [{ from: 'dates', merged: 7 }] });
  const page = await r('nrs').noticeReasons({ pr: 7, provider: 'dates', module: 'orders', cap: 300000 });
  assert.deepEqual([page.complete, page.of, page.count, page.job, page.parts.map((p) => p.part), page.next], [true, ev.length, 30, 12, [1], 1]);
  let text = ''; let after = 0;
  for (;;) {
    const a = await r('nrs').noticeReasons({ pr: 7, provider: 'dates', module: 'orders', after });
    text += a.parts.map((p) => p.text).join('');
    if (a.next == null) break;
    after = a.next;
  }
  assert.equal(sha(text), ev[0].body.digest);
  assert.deepEqual(JSON.parse(text), big);
  assert.deepEqual(await r('nrs').noticeReasons({ pr: 9, provider: 'dates', module: 'orders' }), { none: true, job: null, answered: false, carrier: 'none', carrier_job: null });
  await assert.rejects(r('nrs').noticeReasons({ pr: 9, provider: 'dates' }), (e) => e.status === 400);
  assert.deepEqual((await r('nrs').noticeReasons({ pr: 7 })).sets.map((x) => [x.module, x.complete, x.job]), [['orders', true, 12]]);
  await assert.rejects(c.append('notice.reasons', { ...ev[0].body, text: 'y'.repeat(262000), bytes: 262000 * 4 }, { key: 'too-large-a-piece' }), (e) => e.status === 413);
  await assert.rejects(c.append('notice.reasons', { ...ev[0].body, text: 5 }, { key: 'not-a-piece-of-text' }), (e) => e.status === 400);
  const state = async () => { const s = await (await fetch(`${svc.url}/p/nrs/state`, { headers: { authorization: `Bearer ${svc.keys.reader}` } })).json(); return [s.notice_reasons, s.notice_carried]; };
  const was = await state();
  assert.equal(was[0]['7:dates:orders'].complete, true);
  assert.ok(JSON.stringify(was).length < 1000);
  // the job that carries the set merges: the object deletes its text in the same step
  const bytes = async () => (await r('nrs').stats()).db_bytes;
  const full = await bytes();
  await c.append('job.opened', { pr: 12, module: 'orders' });
  await c.append('job.merged', { pr: 12 });
  const gone = await r('nrs').noticeReasons({ pr: 7, provider: 'dates', module: 'orders' });
  assert.deepEqual(gone, { none: true, job: null, answered: false, carrier: 'none', carrier_job: null }, 'retired, and its entry gone from the index');
  assert.ok(full >= await bytes(), 'the text is out of the table');
  const then = await state();
  assert.deepEqual([then[0], then[1]], [{}, {}]);
});
