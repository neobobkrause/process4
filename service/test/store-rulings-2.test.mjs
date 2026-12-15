// The store's part of PROCESS's rulings on the second audit of the store build (15 Dec 2026), each test named after the
// requirement of process/build-management-design.md ("R<n>"), the sentence of the design
// (process/research/to-the-rule-14dec/design-iteration-3.md) or the owner's decision on main's record it encodes, with the
// audit's item. On workerd's SQLite through Miniflare.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startStore } from '../lib/store-local.mjs';
import { fillSmall, openJob } from './small-product.mjs';

let s;
before(async () => { s = await startStore(); });
after(() => s.stop());

let n = 0;
const fresh = async (over = {}, o) => { const p = `v${++n}`; await fillSmall(s, p, over, o); return p; };
const refused = async (fn, status) => { try { await fn(); } catch (e) { assert.equal(e.status, status, e.message); return e.body; } assert.fail('not refused'); };
const job = (p, pr) => s.get(p, '/job', { pr });
const QUOTE = { module: 'a', files: false, items: [{ item: 'quote', parts: [{ part: '', text: 'narrowed' }] }] };
const row = (count) => ({ provider: 'a', item: 'quote', part: '', count });
const WHOLE = (count) => ({ provider: '', item: '', part: '', count });
const reqs = (...mods) => ({ scope: null, requirements: mods.map((module) => ({ module, number: 'R1' })) });
const notes = (list) => ({ key: 'standing-notes', data: { data: { notes: list }, words: '' } });

test('audit 2 (round 2), design section 8 ("no refusal beyond the document\'s"): a module name over 100 characters and a slot number over 1000 are taken', async () => {
  const long = `m${'x'.repeat(150)}`;
  const p = await fresh({ modules: ['a', 'b', 'c', 'd', long].map((name, place) => ({ name, place, converted: true })) });
  assert.equal((await s.get(p, '/module', { name: long })).name, long);
  assert.ok((await s.post(p, '/flaw', { module: long, words: 'one' })).id);
  assert.equal((await s.post(p, '/slots', { number: 5000 })).number, 5000);
});

test('audit 34 (round 2, close and reopen), R25 ("a told job with nothing to change records that and runs no test, save for ... one whose check failed"): the job\'s own failed run marks the rows it covered "check failed"; the mark stays with the row across a close and a reopen, and the reopened job cannot answer it "nothing to change" nor with a run that needed no tests', async () => {
  const p = await fresh();
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [QUOTE] });
  await openJob(s, p, { pr: '1', module: 'b', kind: 'told' });
  await s.post(p, '/run', { pr: '1', commit: 'h1', pass: false, rows: [row(1)] });
  assert.equal((await job(p, '1')).notices[0].failed, true, 'the rows the failed run covered are marked "check failed"');
  await s.post(p, '/close', { pr: '1' });
  await s.post(p, '/job/open', { pr: '1', module: 'b', kind: 'told' });
  const reopened = await job(p, '1');
  assert.equal(reopened.run, null, 'the reopened job has no run of its own');
  assert.deepEqual(reopened.work.notices.map((r) => r.count), [1]);
  assert.match((await refused(() => s.post(p, '/nothing', { pr: '1', rows: [row(1)] }), 409)).error, /failed its check/);
  assert.match((await refused(() => s.post(p, '/run', { pr: '1', commit: 'h1', pass: true, none: true, rows: [row(1)] }), 409)).error, /failed its check/);
  assert.equal((await job(p, '1')).notices.length, 1, 'the row stays until a run covers it');
  assert.equal((await s.post(p, '/run', { pr: '1', commit: 'h2', pass: true, rows: [row(1)] })).deleted, 1, 'a pass that covers it deletes it');
});

test('audit 34 (round 2, told again), design section 3 ("replacing a row for the same part and keeping its \'check failed\'"): the same part told again at a higher count keeps the mark of the job\'s failed run, and cannot be answered "nothing to change"', async () => {
  const p = await fresh();
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [QUOTE] });
  await openJob(s, p, { pr: '1', module: 'b', kind: 'told' });
  await s.post(p, '/run', { pr: '1', commit: 'h1', pass: false, rows: [row(1)] });
  await s.post(p, '/merge', { commit: 'm2', compared: 'm1', kind: 'other', changed: [QUOTE] });
  const told = (await job(p, '1')).notices;
  assert.deepEqual(told.map((r) => [r.count, r.failed]), [[2, true]]);
  assert.match((await refused(() => s.post(p, '/nothing', { pr: '1', rows: [row(2)] }), 409)).error, /failed its check/);
  assert.equal((await s.post(p, '/run', { pr: '1', commit: 'h2', pass: true, rows: [row(2)] })).deleted, 1);
});

test('audit 46 (round 2), design Told ("A whole-module notice, and a notice whose check failed, cannot be answered that way"): a run that needed no tests deletes no whole-module row and no row whose check failed: refused, as nothing to change is', async () => {
  const p = await fresh();
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [{ module: 'b', files: true, items: [] }] });
  await openJob(s, p, { pr: '1', module: 'b', kind: 'told' });
  assert.match((await refused(() => s.post(p, '/run', { pr: '1', commit: 'h1', pass: true, none: true, rows: [WHOLE(1)] }), 409)).error, /whole-module notice/);
  assert.equal((await job(p, '1')).run, null, 'nothing is recorded');
  // a row whose check failed (a check session's fail)
  const q = await fresh();
  await s.post(q, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [QUOTE] });
  await s.post(q, '/session', { id: 'k', role: 'check' });
  const t = await s.post(q, '/check/take', { session: 'k' });
  await s.post(q, '/check/result', { session: 'k', module: t.module, pass: false, rows: [row(1)] });
  await s.post(q, '/job/open', { pr: '2', module: 'b', kind: 'told' });
  await refused(() => s.post(q, '/run', { pr: '2', commit: 'h1', pass: true, none: true, rows: [row(1)] }), 409);
  assert.equal((await job(q, '2')).notices.length, 1);
});

test('process/decisions/round.md point 2 ("A blocked job holds no one"), design/02 l.116: a ready job\'s merge does not wait for a blocked job on a module it uses, blocked on a provider or by its third failed run', async () => {
  const p = await fresh();
  await s.post(p, '/scope', reqs('a', 'b'));
  await s.post(p, '/job/open', { pr: '1', module: 'a', kind: 'ordinary' });
  await s.post(p, '/job/open', { pr: '2', module: 'b', kind: 'ordinary' });
  await s.post(p, '/run', { pr: '2', commit: 'h1', pass: true, rows: [] });
  await s.post(p, '/ready', { pr: '2', ready: true });
  assert.deepEqual((await s.get(p, '/merge-check', { pr: '2' })).providers, [{ pr: '1', module: 'a' }], 'a working job on a module it uses holds it');
  await s.post(p, '/block', { pr: '1', block: 'waits for c', cause: 'c' });
  const c = await s.get(p, '/merge-check', { pr: '2' });
  assert.deepEqual([c.providers, c.may], [[], true]);
  assert.equal((await s.get(p, '/merge-order')).ready[0].may, true);
  await s.post(p, '/unblock', { pr: '1' });
  for (const h of ['x1', 'x2', 'x3']) await s.post(p, '/run', { pr: '1', commit: h, pass: false, rows: [] });
  assert.deepEqual((await s.get(p, '/merge-check', { pr: '2' })).providers, [], 'a job blocked by its third failed run holds no one');
});

test('process/decisions/round.md point 1 ("the combined cap, ⌈1.5 × the number⌉"): the cap rounds up', async () => {
  const p = await fresh();
  await s.post(p, '/slots', { number: 3 });
  assert.equal((await s.get(p, '/slots')).cap, 5);
  await s.post(p, '/slots', { number: 1 });
  assert.equal((await s.get(p, '/slots')).cap, 2);
});

test('R9 ("only your word puts one ahead"), build text 5 section 3: the plan reads only the module-first notes in force, the notes the record holds; no merge count is read from a note', async () => {
  const p = await fresh({}, { settle: false });
  await s.post(p, '/scope', reqs('a', 'b', 'c', 'd'));
  await s.post(p, '/slots', { number: 2 });
  await s.post(p, '/records', notes([{ kind: 'module-first', module: 'c', words: 'Instruction: c first' }]));
  assert.deepEqual((await s.get(p, '/plan')).hand_out, ['c', 'a']);
  // c's job merges: a note the record holds is in force, whatever merge count it carries (the merge command takes the note
  // out of the record: tool/lib/build/records.mjs endModuleFirst); the store reads no count from a note
  await s.post(p, '/job/open', { pr: '9', module: 'c', kind: 'ordinary' });
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', pr: '9', changed: [] });
  await s.post(p, '/round', { tranche: 't1', number: 2 });
  await s.post(p, '/scope', reqs('a', 'b', 'c', 'd'));
  await s.post(p, '/records', notes([{ kind: 'module-first', module: 'c', count: 0, words: 'Instruction: c first' }]));
  assert.deepEqual((await s.get(p, '/plan')).hand_out, ['c', 'a']);
  await s.post(p, '/records', notes([]));
  assert.deepEqual((await s.get(p, '/plan')).hand_out, ['a', 'b'], 'with the note gone from the record, the order stands');
});

test('audit 75 (round 2), design/04 l.41 ("the matter goes to ARCH as a design question"): the third failed run\'s block is a state of its own (round 3: it lives with the module\'s count): push --unblocked, a block on a provider and that provider\'s merge neither end nor overwrite it; a third fail while blocked on a provider still records it; only question settle ends it', async () => {
  const p = await fresh();
  await s.post(p, '/scope', reqs('b'));
  await s.post(p, '/job/open', { pr: '1', module: 'b', kind: 'ordinary' });
  await s.post(p, '/block', { pr: '1', block: 'a: waits for a', cause: 'a' });
  for (const c of ['h1', 'h2']) assert.equal((await s.post(p, '/run', { pr: '1', commit: c, pass: false, rows: [] })).question, undefined);
  const third = await s.post(p, '/run', { pr: '1', commit: 'h3', pass: false, rows: [] });
  assert.equal(third.question, true, 'a third fail while blocked on a provider is recorded');
  let j = await job(p, '1');
  assert.deepEqual([j.question, j.block.words], [true, 'a: waits for a']);
  await s.post(p, '/unblock', { pr: '1' });
  j = await job(p, '1');
  assert.deepEqual([j.question, j.block], [true, null], 'push --unblocked ends the block on the provider, not the question');
  let sl = await s.get(p, '/slots');
  assert.deepEqual([sl.jobs_blocked, sl.running], [1, 0], 'its slot stays free');
  assert.equal((await s.get(p, '/module', { name: 'b' })).state, 'blocked');
  await s.post(p, '/block', { pr: '1', block: 'a: waits for a again', cause: 'a' });
  await s.post(p, '/scope', reqs('a', 'b'));
  await s.post(p, '/job/open', { pr: '2', module: 'a', kind: 'ordinary' });
  const m = await s.post(p, '/merge', { commit: 'm1', compared: 'c0', pr: '2', changed: [] });
  assert.deepEqual(m.unblocked, [{ pr: '1', module: 'b' }]);
  j = await job(p, '1');
  assert.deepEqual([j.question, j.block], [true, null], 'the provider\'s merge ends its block, not the question');
  assert.equal((await s.get(p, '/slots')).jobs_blocked, 1);
  const settled = await s.post(p, '/question/settle', { module: 'b' });
  assert.equal(settled.unblocked, '1');
  j = await job(p, '1');
  assert.deepEqual([j.question, j.block], [false, null]);
  sl = await s.get(p, '/slots');
  assert.deepEqual([sl.jobs_blocked, sl.jobs_working], [0, 1]);
});

test('audit 8 (round 2, "a flaw number can be reused"), design section 4 (a flaw is known by "module and words"): no row names the number of a deleted flaw when a new flaw takes that number', async () => {
  const p = await fresh();
  const one = (await s.post(p, '/flaw', { module: 'b', words: 'one' })).id;
  const two = (await s.post(p, '/flaw', { module: 'b', words: 'two' })).id;
  const opened = await s.post(p, '/job/open', { pr: '1', module: 'b', kind: 'ordinary' });
  assert.deepEqual(opened.work.flaws, [one, two]);
  await s.post(p, '/flaw/aside', { id: two });
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', kind: 'tranche', changed: [] });
  assert.deepEqual((await job(p, '1')).work.flaws, [one], 'the flaw deleted at the tranche\'s end is out of the job\'s work');
  const three = (await s.post(p, '/flaw', { module: 'b', words: 'three' })).id;
  assert.equal(three, two, 'SQLite gives the new flaw the deleted one\'s number');
  await s.post(p, '/close', { pr: '1' });
  const flaws = (await s.get(p, '/happened')).flaws;
  assert.deepEqual(flaws.map((f) => [f.words, f.handed]), [['one', 1], ['three', 0]], 'the job\'s close hands back only its own flaw');
});

test('process/decisions/write-budget.md ("ARCH sees the pool (p4 pool: used, by whom, what remains)"): a write lease keeps its role, and the pool counts the hour by role', async () => {
  const p = await fresh();
  await s.post(p, '/write-lease', { role: 'arch' });
  await s.post(p, '/write-lease', { role: 'job' });
  await s.post(p, '/write-lease', { role: 'job' });
  const pool = await s.get(p, '/write-pool');
  assert.equal(pool.hour.used, 3);
  assert.deepEqual(pool.by_role, { arch: 1, job: 2 });
});

test('audit 53, R3 ("frozen until the round ends"), R2, R9 ("only your word puts one ahead"); round 3 N3, N17: /job/open refuses a module frozen until the round ends and one with no work the purpose and scope allow, and the owner\'s module-first note does not change that: it puts a module first in the plan and nothing more', async () => {
  const p = await fresh();
  await s.post(p, '/scope', reqs('a', 'c'));
  await s.post(p, '/job/open', { pr: '1', module: 'c', kind: 'ordinary' });
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', pr: '1', changed: [] });
  assert.equal((await s.get(p, '/module', { name: 'a' })).frozen, true);
  assert.match((await refused(() => s.post(p, '/job/open', { pr: '2', module: 'a', kind: 'ordinary' }), 409)).error, /frozen until the round ends/);
  assert.match((await refused(() => s.post(p, '/job/open', { pr: '3', module: 'd', kind: 'ordinary' }), 409)).error, /no work the current purpose and scope allow/);
  assert.deepEqual((await s.get(p, '/happened')).merges.length, 1, 'nothing more is recorded');
  await s.post(p, '/records', notes([{ kind: 'module-first', module: 'a', words: 'Instruction: a now' }, { kind: 'module-first', module: 'd', words: 'Instruction: d now' }]));
  assert.match((await refused(() => s.post(p, '/job/open', { pr: '2', module: 'a', kind: 'ordinary' }), 409)).error, /frozen until the round ends/, 'R3: the note does not pass the freeze');
  assert.match((await refused(() => s.post(p, '/job/open', { pr: '3', module: 'd', kind: 'ordinary' }), 409)).error, /no work the current purpose and scope allow/, 'R2: nor open a module with no work');
  assert.deepEqual((await s.get(p, '/plan')).hand_out, [], 'the plan hands out neither');
});

test('round 3 N4, N18, R25 ("only a failure makes a told job"), design Told ("Where notices are its only work, it is given to a check session"): /job/open refuses a module whose only work is notices no check has failed, and takes it once its check failed', async () => {
  const p = await fresh();
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [QUOTE] });
  assert.equal((await s.get(p, '/module', { name: 'b' })).work_for, 'check');
  const b = await refused(() => s.post(p, '/job/open', { pr: '1', module: 'b', kind: 'told' }), 409);
  assert.match(b.error, /given to a check session/);
  await s.post(p, '/session', { id: 'k', role: 'check' });
  const t = await s.post(p, '/check/take', { session: 'k' });
  await s.post(p, '/check/result', { session: 'k', module: 'b', pass: false, rows: t.rows });
  assert.equal((await s.post(p, '/job/open', { pr: '1', module: 'b', kind: 'told' })).opened, '1');
});
