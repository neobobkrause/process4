// The store's part of PROCESS's rulings on the third audit of the store build (15 Dec 2026), each test named after the
// requirement of process/build-management-design.md ("R<n>"), the sentence of the design
// (process/research/to-the-rule-14dec/design-iteration-3.md) or the design text it encodes, with the audit's finding
// (round-3-open.txt, N<n>). On workerd's SQLite through Miniflare.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startStore } from './store-local.mjs';
import { fillSmall } from './small-product.mjs';

let s;
before(async () => { s = await startStore(); });
after(() => s.stop());

let n = 0;
const fresh = async (over = {}, o) => { const p = `w${++n}`; await fillSmall(s, p, over, o); return p; };
const refused = async (fn, status) => { try { await fn(); } catch (e) { assert.equal(e.status, status, e.message); return e.body; } assert.fail('not refused'); };
const job = (p, pr) => s.get(p, '/job', { pr });
const QUOTE = { module: 'a', files: false, items: [{ item: 'quote', parts: [{ part: '', text: 'narrowed' }] }] };
const reqs = (...mods) => ({ scope: null, requirements: mods.map((module) => ({ module, number: 'R1' })) });
const fail3 = async (p, pr) => { for (const c of ['h1', 'h2', 'h3']) await s.post(p, '/run', { pr, commit: `${c}-${pr}`, pass: false, rows: [] }); };

test('N2, N24, N50, R7 ("A module\'s third failed run ... becomes a design question for ARCH"; "kept until its job merges or ARCH settles the design question"), design/04 l.41 ("its slot is freed"): the question lives with the module\'s count: a close and a reopen keep it; the reopened job is blocked and uses no slot; the plan hands the module out to none; question settle ends it', async () => {
  const p = await fresh();
  await s.post(p, '/scope', reqs('b'));
  await s.post(p, '/job/open', { pr: '1', module: 'b', kind: 'ordinary' });
  await fail3(p, '1');
  assert.equal((await job(p, '1')).question, true);
  await s.post(p, '/close', { pr: '1' });
  const m = await s.get(p, '/module', { name: 'b' });
  assert.deepEqual([m.fails, m.question, m.state], [3, true, 'blocked'], 'the close keeps the count, and the module waits on ARCH');
  assert.deepEqual((await s.get(p, '/plan')).hand_out, [], 'the plan does not hand it out');
  assert.equal((await s.post(p, '/job/open', { pr: '2', module: 'b', kind: 'ordinary' })).opened, '2');
  assert.equal((await job(p, '2')).question, true, 'the job opened after the close is blocked by the question');
  let sl = await s.get(p, '/slots');
  assert.deepEqual([sl.jobs_blocked, sl.running], [1, 0], 'and uses no slot');
  assert.equal((await s.get(p, '/module', { name: 'b' })).state, 'blocked');
  const settled = await s.post(p, '/question/settle', { module: 'b' });
  assert.equal(settled.unblocked, '2');
  assert.equal((await job(p, '2')).question, false);
  sl = await s.get(p, '/slots');
  assert.deepEqual([sl.jobs_blocked, sl.jobs_working], [0, 1]);
  assert.equal((await s.post(p, '/question/settle', { module: 'b' })).already, 'none');
});

test('N2, N22, R7 ("A failure that a provider caused is not counted"): a run taken off as a provider\'s that brings the count under three ends the question, and the answer says whether it stands; /unblock answers whether it stands', async () => {
  const p = await fresh();
  await s.post(p, '/scope', reqs('b'));
  await s.post(p, '/job/open', { pr: '1', module: 'b', kind: 'ordinary' });
  await fail3(p, '1');
  const u = await s.post(p, '/unblock', { pr: '1' });
  assert.deepEqual([u.already, u.question], ['unblocked', true], 'no block on a provider, but the question stands');
  await s.post(p, '/run', { pr: '1', commit: 'h4', pass: false, rows: [] });
  const off = await s.post(p, '/run/provider', { pr: '1', commit: 'h4' });
  assert.deepEqual([off.fails, off.question], [3, true], 'four failed, one taken off: the question stands');
  assert.equal((await job(p, '1')).question, true);
  const p2 = await fresh();
  await s.post(p2, '/scope', reqs('b'));
  await s.post(p2, '/job/open', { pr: '1', module: 'b', kind: 'ordinary' });
  await fail3(p2, '1');
  const off2 = await s.post(p2, '/run/provider', { pr: '1', commit: 'h3-1' });
  assert.deepEqual([off2.fails, off2.question], [2, false], 'the count falls under three: the question ends');
  assert.equal((await job(p2, '1')).question, false);
  assert.equal((await s.get(p2, '/slots')).jobs_working, 1);
});

test('N1, N23, design/02 section 4 ("A flaw handed back twice is not placed again; ARCH decides it as a design question"): a flaw handed back twice is no module\'s work: the plan does not hand it out, /job/open refuses it, ARCH owes it as a question', async () => {
  const p = await fresh();
  const id = (await s.post(p, '/flaw', { module: 'b', words: 'the total is wrong' })).id;
  for (const pr of ['1', '2']) {
    assert.deepEqual((await s.post(p, '/job/open', { pr, module: 'b', kind: 'ordinary' })).work.flaws, [id]);
    await s.post(p, '/close', { pr });
    // the module that handed it back is finished for the round (round.md point 4): handed out again in the next round
    await s.post(p, '/round', { tranche: 't1', number: 1 + Number(pr) });
  }
  const m = await s.get(p, '/module', { name: 'b' });
  assert.deepEqual([m.flaws[0].handed, m.work_for, m.state, m.question], [2, null, 'blocked', true]);
  assert.ok(!(await s.get(p, '/plan')).waiting.some((w) => w.module === 'b'), 'not placed again');
  assert.match((await refused(() => s.post(p, '/job/open', { pr: '3', module: 'b', kind: 'ordinary' }), 409)).error, /no work/);
  assert.deepEqual((await s.get(p, '/owed')).questions, [{ module: 'b', fails: 0, flaws: [id] }]);
});

test('N5, design Told ("Its notice rows put it in the plan at its place in the order"; only the other work is "that the current purpose allows"): under a purpose that sends notices, notice rows are work whatever its focus', async () => {
  const p = await fresh();
  await s.post(p, '/purposes', { purposes: [{ name: 'a only', kind: 'ordinary', focus: { modules: ['a'], work: ['requirement'] }, notices: true }] });
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [QUOTE] });
  const b = await s.get(p, '/module', { name: 'b' });
  assert.deepEqual([b.work_for, b.state], ['check', 'waiting'], 'b is outside the focus, yet its notice is work');
  assert.deepEqual((await s.get(p, '/plan')).check, ['b']);
  await s.post(p, '/session', { id: 'k', role: 'check' });
  assert.equal((await s.post(p, '/check/take', { session: 'k' })).module, 'b');
});

test('N6, design section 3 step 2 ("its whole-module row is replaced at the new count"), section 2 (a notice row has "one line saying what changed"): a whole-module notice told again takes the new merge\'s line', async () => {
  const p = await fresh();
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [{ module: 'b', files: true, items: [] }] });
  const [w1] = (await s.get(p, '/module', { name: 'b' })).notices;
  assert.match(w1.what, /at m1/);
  await s.post(p, '/merge', { commit: 'm2', compared: 'm1', kind: 'other', changed: [QUOTE] });
  const ns = (await s.get(p, '/module', { name: 'b' })).notices;
  assert.equal(ns.length, 1, 'still the one whole-module row');
  assert.deepEqual([ns[0].provider, ns[0].count], ['', 2]);
  assert.notEqual(ns[0].what, w1.what, 'its line is the new merge\'s');
  assert.doesNotMatch(ns[0].what, /at m1/);
});

test('N19, R25 ("its earlier pass no longer counts"), design section 4 (a run is a repeat where "the job\'s last run holds that commit"): a run at the same commit naming a row the last pass did not cover is a new run; one naming only covered rows, or after a fail, is a repeat', async () => {
  const p = await fresh();
  await s.post(p, '/scope', reqs('b'));
  await s.post(p, '/job/open', { pr: '1', module: 'b', kind: 'ordinary' });
  assert.equal((await s.post(p, '/run', { pr: '1', commit: 'h1', pass: true, rows: [] })).result, 'pass');
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [QUOTE] });
  const row = { provider: 'a', item: 'quote', part: '', count: 1 };
  const again = await s.post(p, '/run', { pr: '1', commit: 'h1', pass: true, rows: [row] });
  assert.deepEqual([again.already, again.deleted], [undefined, 1], 'a new run: it covers the new row');
  assert.deepEqual((await job(p, '1')).run.rows, [row]);
  assert.equal((await s.post(p, '/run', { pr: '1', commit: 'h1', pass: true, rows: [row] })).already, 'recorded', 'the same message again is a repeat');
  await s.post(p, '/run', { pr: '1', commit: 'h2', pass: false, rows: [] });
  await s.post(p, '/merge', { commit: 'm2', compared: 'm1', kind: 'other', changed: [QUOTE] });
  assert.equal((await s.post(p, '/run', { pr: '1', commit: 'h2', pass: true, rows: [{ ...row, count: 2 }] })).already, 'recorded', 'a fail at that commit is never run over');
});

// ---- his answers of 15 December 2026 to PROCESS's recommendations (process/research/store-build-15dec.md, "His answers to the nine points") ----

const notesOf = async (p) => (await s.get(p, '/records', { key: 'standing-notes' })).data.data.notes;
const first = (module) => ({ kind: 'module-first', module, words: `Instruction: ${module} first` });

test('his answer to point 9 ("9. as recommended": PROCESS\'s recommendation, that the store ends the note in the step that records the merge), design section 2 records (deleted "a standing note when what ends it happens"), N7, N13, N38: the merge step of c\'s job takes c\'s module-first note out of the record and raises its version; the plan no longer puts c first; a coordinator\'s write from the copy read before is refused; a merge sent again, or one that is not a job\'s, writes nothing', async () => {
  const p = await fresh({}, { settle: false });
  await s.post(p, '/scope', reqs('a', 'b', 'c', 'd'));
  await s.post(p, '/slots', { number: 2 });
  await s.post(p, '/records', { key: 'standing-notes', data: { data: { notes: [first('c'), first('d')], other: 'kept' }, words: 'his words' } });
  const before = (await s.get(p, '/records', { key: 'standing-notes' })).seq;
  assert.deepEqual((await s.get(p, '/plan')).hand_out, ['c', 'd']);
  await s.post(p, '/job/open', { pr: '9', module: 'c', kind: 'ordinary' });
  // a merge that is not a job's ends no note
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [] });
  assert.deepEqual(await notesOf(p), [first('c'), first('d')]);
  await s.post(p, '/merge', { commit: 'm2', compared: 'm1', pr: '9', changed: [] });
  const rec = await s.get(p, '/records', { key: 'standing-notes' });
  assert.deepEqual(rec.data, { data: { notes: [first('d')], other: 'kept' }, words: 'his words' }, 'only c\'s note is gone; the rest of the record as written');
  assert.equal(rec.seq, before + 1, 'the step raised the record\'s version');
  // c keeps its work (R1 in scope) and is no longer put first
  await s.post(p, '/round', { tranche: 't1', number: 2 });
  await s.post(p, '/scope', reqs('a', 'b', 'c', 'd'));
  assert.deepEqual((await s.get(p, '/plan')).hand_out, ['d', 'a'], 'the plan no longer puts c first');
  // the coordinator's write made from the copy read before the merge is refused
  const b = await refused(() => s.post(p, '/records', { key: 'standing-notes', data: { data: { notes: [first('c'), first('d')] }, words: '' }, base: before }), 409);
  assert.equal(b.conflict, true);
  // the merge sent again: already recorded, nothing written
  assert.equal((await s.post(p, '/merge', { commit: 'm2', compared: 'm1', pr: '9', changed: [] })).already, 'recorded');
  assert.equal((await s.get(p, '/records', { key: 'standing-notes' })).seq, before + 1);
});

test('audit round 4, store new 3, design section 2 (records: a standing note deleted "when what ends it happens"; everything of a module goes "when the module leaves the list"): the merge step that takes d off the list takes d\'s module-first note out of the record and raises its version; c\'s stays; a merge that changes no list ends none', async () => {
  const p = await fresh({}, { settle: false });
  await s.post(p, '/records', { key: 'standing-notes', data: { data: { notes: [first('c'), first('d')], other: 'kept' }, words: 'his words' } });
  const before = (await s.get(p, '/records', { key: 'standing-notes' })).seq;
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [] });
  assert.equal((await s.get(p, '/records', { key: 'standing-notes' })).seq, before, 'no module left the list: nothing written');
  await s.post(p, '/merge', { commit: 'm2', compared: 'm1', kind: 'other', changed: [], modules: { put: [{ name: 'a', place: 0, converted: true }, { name: 'b', place: 1, converted: true }, { name: 'c', place: 2, converted: true }], gone: ['d'] }, requirements: [] });
  const rec = await s.get(p, '/records', { key: 'standing-notes' });
  assert.deepEqual(rec.data, { data: { notes: [first('c')], other: 'kept' }, words: 'his words' }, 'd\'s note is gone with d; the rest as written');
  assert.equal(rec.seq, before + 1);
  assert.ok(!(await s.get(p, '/modules')).modules.some((m) => m.name === 'd'));
});

test('audit round 5, store new 1 (texts new 2), design section 2 ("A change replaces the row"; records: "the rest replaced"): records written before the fill are replaced where the fill carries their key, kept where it does not; sessions written before it stay, untouched (the fill carries none: design section 6 step 3); the fill does not fail on them; a write from a copy read before the fill is refused; a second fill is refused', async () => {
  const p = 'beforefill';
  // ROOT records itself before ARCH exists: roles, wakes and a session, on a store that holds no rows yet
  await s.post(p, '/records', { key: 'roles', data: { root: 'session-root' } });
  await s.post(p, '/records', { key: 'wakes', data: { at: 'mon' } });
  await s.post(p, '/records', { key: 'handover-root', data: 'mine' });
  await s.post(p, '/session', { id: 'session-root', role: 'root', by: 'owner' });
  await s.post(p, '/session', { id: 'session-x', role: 'check', by: 'root' });
  const out = await s.post(p, '/fill', {
    commit: 'c0', modules: [{ name: 'a', place: 0, converted: true }], round: { tranche: 't1', number: 1 },
    records: { roles: { data: { root: 'session-root', arch: 'session-arch' } }, wakes: { at: 'mon' }, lanes: { data: { lanes: [] } } },
  });
  assert.equal(out.filled, 'c0');
  const r = (await s.get(p, '/records', { versions: 'on' })).records;
  assert.deepEqual(r.roles, { data: { data: { root: 'session-root', arch: 'session-arch' } }, seq: 2 }, 'the carried roles replace the one written before, its version raised');
  assert.deepEqual(r.wakes, { data: { at: 'mon' }, seq: 1 }, 'a carried record equal to the one written before is a repeat, as any write');
  assert.deepEqual(r.lanes, { data: { data: { lanes: [] } }, seq: 1 }, 'a carried record not written before is written');
  assert.deepEqual(r['handover-root'], { data: 'mine', seq: 1 }, 'one the fill does not carry stays');
  const st = await s.get(p, '/statuses');
  assert.equal(st.counts.live_sessions, 2, 'the sessions written before the fill stay');
  assert.deepEqual([st.roles.root.by, st.roles.arch.live], ['owner', false], 'a session written before the fill is untouched by it');
  // a write from the copy of roles read before the fill (seq 1) is refused
  const c = await refused(() => s.post(p, '/records', { key: 'roles', data: { root: 'session-root', x: 1 }, base: 1 }), 409);
  assert.deepEqual([c.conflict, c.seq], [true, 2]);
  await refused(() => s.post(p, '/fill', { commit: 'c1', modules: [{ name: 'a', place: 0, converted: true }] }), 409);
});

test('audit round 5, store new 2, process/decisions/build-plan-redesign.md point 7 ("the system does not run on a store not yet filled"): /merge on a store not yet filled is refused, saying the fill comes first; nothing is recorded and the fill then succeeds', async () => {
  const p = 'mergeunfilled';
  const body = await refused(() => s.post(p, '/merge', { commit: 'm1', compared: null, kind: 'other', changed: [], rows: [] }), 409);
  assert.equal(body.unfilled, true);
  assert.match(body.error, /the fill comes first/);
  const st = await s.get(p, '/settings');
  assert.deepEqual([st.commit, st.merges], [null, 0], 'nothing recorded');
  assert.equal((await s.post(p, '/fill', { commit: 'c0', modules: [{ name: 'a', place: 0, converted: true }] })).filled, 'c0');
  assert.equal((await s.post(p, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [], rows: [] })).recorded, 'm1', 'after the fill a merge records');
});
