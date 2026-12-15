// The fill (tool/lib/build/fill.mjs; design section 6, step 3; requirement 37): step 1's files as the present tool writes
// them, GitHub's open job pull requests and the open tranche's conversions as the present tool left them, real git, and the
// store on workerd. Each test is named after the requirement or the audit finding it encodes.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fill, oldRecords, send } from '../lib/build/fill.mjs';
import { planSetCmd, roundOpenCmd, scopeWidenCmd } from '../lib/build/controls.mjs';
import { stateWrite } from '../lib/build/records.mjs';
import { git } from '../lib/util.mjs';
import { block } from '../lib/github.mjs';
import { REQS, branchWith, mergeOnOrigin, openPR, stopStore, world } from './build-merge-world.test.mjs';

after(stopStore);

const tipOf = (w, b) => git(['ls-remote', '--heads', 'origin', `refs/heads/${b}`], { cwd: w.root }).split(/\s/)[0];

// step 1's files, as the present tool writes them: `state export --uses --out <dir>` and `state read > <file>`
function stepOne(w, { purposes = [{ name: 'convert every module', kind: 'conversions-only', notices: false }] } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'p4-step1-'));
  const uses = join(dir, 'uses');
  git(['init', '-q', uses], { cwd: dir });
  writeFileSync(join(uses, 'dates.uses.json'), `${JSON.stringify({ module: 'dates', uses: [], outside: [] })}\n`);
  writeFileSync(join(uses, 'orders.uses.json'), `${JSON.stringify({
    module: 'orders',
    uses: [{ provider: 'dates', item: 'parseDay', type: 'call', where: ['src/orders/index.mjs:4'] }],
    // a place that names no module ('*'): not recorded, tells no one (requirement 23)
    outside: [{ rule: 'S5', file: 'src/orders/index.mjs', line: 6, mayRefer: ['dates'], where: ['src/orders/index.mjs:6'] }, { rule: 'S6', file: 'src/orders/x.mjs', line: 1, mayRefer: ['*'], where: ['src/orders/x.mjs:1'] }],
    packages: ['node:fs'],
  })}\n`);
  const records = join(dir, 'records.txt');
  const work = [
    { kind: 'walk-flaw', module: 'orders', flaw: 3, link: 'https://gh/issues/9#3' },
    { kind: 'notice', module: 'report', from: 'dates', merged: 12 },
    { kind: 'meaning', module: 'dates', item: 'parseDay', line: 'was; is now' },
    { kind: 'flaw', module: 'dates', from: 'orders', words: 'off by one' },
  ];
  writeFileSync(records, [
    `the state service for ${w.ctx.slug}`,
    `== roles\n${JSON.stringify({ arch: 'session_a', coordinator: 'session_c' }, null, 2)}`,
    `== waiting-work\n${JSON.stringify({ work }, null, 2)}\n\nwhat waits`,
    `== round\n${JSON.stringify({ tranche: 't1', round: 2, since: '2026-11-20T08:30:00Z' }, null, 2)}`,
    `== handover-arch\n${JSON.stringify({ next: 'merge 7' }, null, 2)}\n\nmy words`,
    'ok',
  ].join('\n'));
  const from = join(dir, 'arch.json');
  writeFileSync(from, JSON.stringify({ round: { tranche: 't1', number: 3 }, purposes, current: 0, slots: 6, stop: { stopped: true, words: 'Instruction: stop for the move' } }));
  return { uses, records, from };
}

test('the records printout of today\'s state read is read back whole', () => {
  const r = oldRecords('issue 4 of o/p\n== stop\n{\n  "stopped": false\n}\n== round\n{}\n== handover-arch\n{\n  "a": [\n    1\n  ]\n}\n\nwords here\nok\n');
  assert.deepEqual(r, { stop: { data: { stopped: false }, words: '' }, round: { data: {}, words: '' }, 'handover-arch': { data: { a: [1] }, words: 'words here' } });
});

test('37, design section 6 (audit: the fill carries flaws and open jobs, the open tranche\'s conversions with their rounds, and keeps no copy): one fill of an empty store, then none', async () => {
  const w = await world({ fill: false, files: { 'process/modules/orders.md': REQS('met', 'not yet met') } });
  // the open tranche: report's conversion merged (in round 1, before round 2's start); dates' conversion merged into main
  // with the last tranche, so not the open tranche's
  const dsha = branchWith(w.root, 'job/dates.1', { 'src/dates/extra.mjs': 'export const e = 1;\n' });
  const dm = mergeOnOrigin(w.root, 'tranche', dsha, 'Merge pull request #1 from o/job/dates.1');
  mergeOnOrigin(w.root, 'main', tipOf(w, 'tranche'), 'Merge pull request #2 from o/tranche');
  mergeOnOrigin(w.root, 'tranche', tipOf(w, 'main'), 'Merge pull request #3 from o/main');
  const rsha = branchWith(w.root, 'job/report.1', { 'src/report/extra.mjs': 'export const e = 1;\n' });
  const rm = mergeOnOrigin(w.root, 'tranche', rsha, 'Merge pull request #4 from o/job/report.1');
  const conv = (n, m, sha, at) => ({ number: n, state: 'closed', merged_at: at, merge_commit_sha: sha, head: { ref: `job/${m}.1` }, base: { ref: 'tranche' }, comments: [{ id: 9000 + n, body: block('process4-job', { module: m, kind: 'conversion', work: ['conversion: bring the module into the coding standard'] }) }] });
  w.gh.s.earlier.push(conv(1, 'dates', dm, '2026-11-10T00:00:00Z'), conv(4, 'report', rm, '2026-11-20T08:00:00Z'));
  // an open job of orders: its block, its record of a block, its test record (a fail traced to a provider)
  branchWith(w.root, 'job/orders.2', { 'src/orders/index.mjs': 'export const o = 1;\n' });
  w.gh.s.next = 10;
  const pr = openPR(w, { head: 'job/orders.2' });
  pr.draft = true;
  for (const body of [
    block('process4-job', { module: 'orders', kind: 'ordinary', work: ['R2', 'walk flaw 3 https://gh/issues/9#3'] }),
    block('process4-job-record', { blocked: { by: ['dates'], why: 'waits for parseDay' } }),
    block('process4-test-record', { commit: pr.head.sha, result: 'fail', cause: 'provider' }),
  ]) w.gh.addComment(w.ctx.slug, pr.number, body);
  const one = stepOne(w);

  assert.equal(fill(w.ctx, { _: [], uses: one.uses, records: one.records, from: one.from }), 0);
  const s = w.st.get('/settings');
  assert.equal(s.commit, tipOf(w, 'tranche'));
  assert.equal(s.stop.stopped, true);
  assert.deepEqual([s.round.tranche, s.round.number, s.slots, s.current.kind], ['t1', 3, 6, 'conversions-only']);
  // converted: the modules whose uses set the old store held, and the open tranche's conversion
  assert.deepEqual(w.st.get('/modules').modules.map((m) => [m.name, m.place, m.converted]), [['dates', 0, true], ['orders', 1, true], ['report', 2, true]]);
  // one merge row: report's conversion, in the round it merged in (round 1, before round 2's start)
  assert.deepEqual(w.st.get('/happened').merges.map((g) => [g.commit, g.kind, g.module, g.round]), [[rm, 'conversion', 'report', 1]]);
  // the open job: its kind, the work handed out, its block and its last run, read from GitHub this once
  const job = w.st.get('/job', { pr: pr.number });
  assert.deepEqual([job.kind, job.ready, job.work, job.block, job.run.result], ['ordinary', false, { requirements: ['R2'], flaws: [1], notices: [] }, { words: 'waits for parseDay', cause: ['dates'] }, 'provider']);
  // its branch rows, from its head (its interface; its ended uses wait on the route: the test below)
  assert.ok(w.st.get('/rows', { module: 'orders', line: String(pr.number) }).interface.length > 0);
  // the uses rows from step 1, the line that names no module left out
  const u = w.st.get('/uses', { module: 'orders' }).entries.flatMap((e) => e.rows);
  assert.deepEqual([...new Set(u.map((r) => r.provider))], ['dates']);
  // the interface rows from the code at the tip
  assert.ok(w.st.get('/rows', { module: 'dates' }).interface.length > 0);
  // the flaws of the waiting-work record; the requirement rows from the files at the tip
  assert.deepEqual(w.st.get('/happened').flaws.map((f) => [f.id, f.module, f.words, f.state]), [[1, 'orders', 'walk flaw 3 https://gh/issues/9#3', 'open'], [2, 'dates', 'flaw from orders: off by one', 'open']]);
  assert.deepEqual(w.st.get('/module', { name: 'orders' }).requirements, ['R2']);
  // the records kept in the new store; no waiting work, no round record, no stop record
  assert.deepEqual(Object.keys(w.st.get('/records')).sort(), ['handover-arch', 'roles']);
  assert.deepEqual(w.st.get('/records', { key: 'handover-arch' }).data, { data: { next: 'merge 7' }, words: 'my words' });
  // no notice is carried; a purpose that sends none begins no full round
  assert.ok(w.st.get('/modules').modules.every((m) => !m.notices.length));
  // a second fill: the store already holds rows
  assert.throws(() => fill(w.ctx, { _: [], uses: one.uses, records: one.records, from: one.from }), /the store already holds rows/);
});

test('37, design "A full round" (it begins however the purpose becomes current, the fill among them): a fill entering a purpose that sends notices tells every converted module of its whole module, naming the open jobs told', async () => {
  const w = await world({ fill: false });
  branchWith(w.root, 'job/orders.2', { 'src/orders/more.mjs': 'export const m = 1;\n' });
  const pr = openPR(w, { head: 'job/orders.2' });
  w.gh.addComment(w.ctx.slug, pr.number, block('process4-job', { module: 'orders', kind: 'ordinary', work: [] }));
  const one = stepOne(w, { purposes: [] });
  assert.equal(fill(w.ctx, { _: [], uses: one.uses, records: one.records, from: one.from }), 0);
  assert.match(w.said(), new RegExp(`told: pull request ${pr.number} \\(orders\\)`));
  assert.deepEqual(w.st.get('/modules').modules.filter((m) => m.notices.length).map((m) => m.name), ['dates', 'orders']);
  // design section 6, step 4, as he answered on point 1 (15 Dec 2026, "yes, deploy the new store under p4-state"): the tool deletes nothing of the old store
  assert.match(w.said(), /step 4: the tool does not delete the old store; its data is dropped by PROCESS's later deploy of p4-state, on the owner's instruction, once the move is confirmed/);
});

test('design section 8 (audit: an open job carried through the fill has its branch rows): the branch\'s rows are held whole on its line, a use it ended absent there', async () => {
  const w = await world({ fill: false });
  branchWith(w.root, 'job/orders.2', { 'src/orders/index.mjs': 'export const o = 1;\n' });
  const pr = openPR(w, { head: 'job/orders.2' });
  w.gh.addComment(w.ctx.slug, pr.number, block('process4-job', { module: 'orders', kind: 'ordinary', work: [] }));
  const one = stepOne(w);
  assert.equal(fill(w.ctx, { _: [], uses: one.uses, records: one.records, from: one.from }), 0);
  const line = w.st.get('/rows', { module: 'orders', line: String(pr.number) });
  const current = w.st.get('/rows', { module: 'orders', line: '' });
  assert.deepEqual(line.uses, [], 'the branch uses nothing: no use is held on its line');
  assert.deepEqual(line.interface.map(([item]) => item), ['o'], 'its whole interface is held on its line');
  assert.ok(current.uses.length > 0, 'the current rows keep the module\'s uses from the old store');
});

test('37 ("at bring-up the data store is filled before anyone reads it"): a product with no old store is filled from ARCH\'s file alone, every module\'s rows read from the code at the tip', async () => {
  const w = await world({ fill: false });
  const dir = mkdtempSync(join(tmpdir(), 'p4-new-'));
  const from = join(dir, 'arch.json');
  writeFileSync(from, JSON.stringify({ round: { tranche: 't1', number: 1 }, purposes: [{ name: 'convert every module', kind: 'conversions-only', notices: false }], stop: { stopped: true, words: 'Instruction: stop for the bring-up' } }));
  w.gh.pages = () => { throw new Error('GitHub is not read for a product with no old store'); };
  assert.equal(fill(w.ctx, { _: [], from }), 0);
  const s = w.st.get('/settings');
  assert.equal(s.commit, tipOf(w, 'tranche'));
  assert.deepEqual(s.purposes.map((p) => p.name), ['convert every module']);
  const mods = w.st.get('/modules').modules;
  assert.deepEqual(mods.map((m) => [m.name, m.converted]), [['dates', false], ['orders', false], ['report', false]]);
  const orders = w.st.get('/uses', { module: 'orders' }).entries.flatMap((e) => e.rows.map((r) => [r.provider, r.item]));
  assert.ok(orders.some(([p, i]) => p === 'dates' && i === 'parseDay'), JSON.stringify(orders));
  assert.match(w.out.join('\n'), /one module at a time/);
  assert.match(w.out.join('\n'), /report: written \(3 of 3\)/);
});

test('the fill at civicsmith\'s size (15 Dec 2026: a whole module in one request got no answer; the owner: "only a few records before writing them, then going to get more"): a module\'s rows go a few at a time, an entry whole, the first request marked', () => {
  const sent = [];
  const st = { post: (route, body) => { sent.push([route, body]); return { written: body.uses.put.length + body.interface.put.length }; } };
  const big = 'x'.repeat(100 * 1024);
  // 450 one-row entries, then one entry of three rows whose data is large, then 5 interface rows
  const uses = [...Array.from({ length: 450 }, (_, i) => ({ key: `k${i}`, n: 0, data: '{}' })), { key: 'big', n: 0, data: big }, { key: 'big', n: 1, data: null }, { key: 'big', n: 2, data: null },
    { key: 'big2', n: 0, data: big }, { key: 'big3', n: 0, data: big }];
  const iface = Array.from({ length: 5 }, (_, i) => ({ item: `i${i}`, part: '', data: 'd' }));
  assert.equal(send(st, { module: 'm', line: '7' }, uses, iface), uses.length + iface.length);
  assert.ok(sent.length >= 4, String(sent.length));
  assert.ok(sent.every(([route, b]) => route === '/fill/rows' && b.module === 'm' && b.line === '7' && b.uses.put.length + b.interface.put.length <= 200));
  assert.deepEqual(sent.map(([, b]) => b.first === true), [true, ...sent.slice(1).map(() => false)]);
  assert.deepEqual(sent.flatMap(([, b]) => b.uses.put), uses); // every row once, in order
  assert.deepEqual(sent.flatMap(([, b]) => b.interface.put), iface);
  assert.equal(sent.filter(([, b]) => b.uses.put.some((r) => r.key === 'big')).length, 1); // an entry's rows in one request
  // a module with no rows still sends its one, first, request, so what an earlier pass left on its line is dropped
  sent.length = 0;
  send(st, { module: 'empty' }, [], []);
  assert.deepEqual(sent.map(([, b]) => [b.first, b.uses.put.length]), [[true, 0]]);
});

test('the owner, 15 Dec 2026 ("an incremental fill can continue from where it left off"): a fill that stops goes on from the modules already written, reads those no more, and leaves nothing of its progress once filled', async () => {
  const w = await world({ fill: false });
  const dir = mkdtempSync(join(tmpdir(), 'p4-go-on-'));
  const from = join(dir, 'arch.json');
  writeFileSync(from, JSON.stringify({ round: { tranche: 't1', number: 1 }, stop: { stopped: true, words: 'Instruction: stop for the move.' } }));
  const progress = join(w.root, '.git', 'p4-fill-progress.json');
  // first run: written by hand as a fill that stopped after `dates` (its rows in the store, its name in the progress file)
  assert.equal(existsSync(progress), false);
  writeFileSync(progress, JSON.stringify({ commit: tipOf(w, 'tranche'), done: ['m:dates'] }));
  assert.equal(fill(w.ctx, { _: [], from }), 0);
  const out = w.out.join('\n');
  assert.match(out, /1 of 3 done by an earlier run and not read again/);
  assert.doesNotMatch(out, /dates: written/);
  assert.match(out, /orders: written \(2 of 3\)/);
  assert.equal(existsSync(progress), false); // deleted by the fill's end
  // dates was not read: the store holds no interface row the fill would have sent for it; the others' are there
  assert.equal(w.st.get('/rows', { module: 'dates' }).interface.length, 0);
  assert.ok(w.st.get('/rows', { module: 'orders' }).interface.length > 0);
  // a progress file of another commit whose difference is more than process.json: every module is read again
  const w2 = await world({ fill: false });
  writeFileSync(join(w2.root, '.git', 'p4-fill-progress.json'), JSON.stringify({ commit: '0'.repeat(40), done: ['m:dates'] }));
  assert.equal(fill(w2.ctx, { _: [], from }), 0);
  assert.match(w2.out.join('\n'), /dates: written \(1 of 3\)/);
});

test('audit 32, design section 6 (the fill carries the open jobs, read from GitHub this once): an open job\'s declared meanings and "same" items are carried, so they tell at its merge', async () => {
  const w = await world({ fill: false });
  branchWith(w.root, 'job/dates.2', { 'src/dates/extra.mjs': 'export const e = 1;\n' });
  w.gh.s.next = 20;
  const pr = openPR(w, { head: 'job/dates.2' });
  w.gh.addComment(w.ctx.slug, pr.number, block('process4-job', { module: 'dates', kind: 'ordinary', work: [] }));
  w.gh.addComment(w.ctx.slug, pr.number, block('process4-meaning', { meaning: [{ item: 'formatDay', line: 'year first; day first' }], same: [{ item: 'parseDay', why: 'the same days' }] }));
  const one = stepOne(w);
  assert.equal(fill(w.ctx, { _: [], uses: one.uses, records: one.records, from: one.from }), 0);
  assert.deepEqual(w.st.get('/job', { pr: pr.number }).declared, { meanings: { formatDay: 'year first; day first' }, same: ['parseDay'] });
});

test('audit 31 (one input form): the records are read from the present tool\'s state read printout alone', () => {
  // a JSON file of the records is no form step 1 writes: nothing is read from it
  assert.deepEqual(oldRecords('{ "stop": { "data": { "stopped": false }, "words": "" } }'), {});
});

test('process/decisions/build-plan-redesign.md point 7 ("the system does not run on a store not yet filled"), R37, design section 6 step 3: before the fill, round open (with and without --tranche), scope widen, state write round and plan set refuse, saying the fill comes first, with nothing written to the store or opened on GitHub; records, the stop and sessions stay writable; the fill then succeeds, and no round row written before it can make it fail', async () => {
  const w = await world({ fill: false });
  const dir = mkdtempSync(join(tmpdir(), 'p4-unfilled-'));
  const f = (name, text) => { const p = join(dir, name); writeFileSync(p, text); return p; };
  const FIRST = /the store's rows describe no commit yet: the fill comes first \(p4 fill\)/;
  assert.throws(() => roundOpenCmd(w.ctx, { tranche: 't1' }), FIRST);
  assert.throws(() => roundOpenCmd(w.ctx, {}), FIRST);
  assert.throws(() => scopeWidenCmd(w.ctx, { modules: 'orders' }), FIRST);
  assert.throws(() => stateWrite(w.ctx, 'round', { from: f('round.json', JSON.stringify({ tranche: 't1', round: 1 })) }), FIRST);
  assert.throws(() => planSetCmd(w.ctx, { from: f('plan.json', JSON.stringify([{ name: 'convert', kind: 'conversions-only', notices: 'none' }])) }), FIRST);
  assert.equal(w.gh.s.prs.length, 0, 'nothing opened on GitHub');
  const s0 = w.st.get('/settings');
  assert.deepEqual([s0.commit, s0.round.tranche, s0.purposes], [null, null, []], 'nothing written to the store');
  // the store's own routes refuse the same way
  for (const [route, body] of [['/round', { tranche: 't1', number: 1, walks: [] }], ['/scope', { scope: null, requirements: [] }], ['/purposes', { purposes: [{ name: 'convert', kind: 'conversions-only', notices: false }] }], ['/purposes/advance', { leaves: 0 }]]) {
    assert.throws(() => w.st.post(route, body), (e) => e.status === 409 && FIRST.test(e.message), route);
  }
  // what ROOT needs before the fill stays writable: records, the stop, sessions
  assert.equal(stateWrite(w.ctx, 'roles', { from: f('roles.json', JSON.stringify({ root: 'session-root', arch: 'session-arch' })) }), 0);
  assert.equal(stateWrite(w.ctx, 'stop', { from: f('stop.json', JSON.stringify({ stopped: true, words: 'Instruction: stop for the fill' })) }), 0);
  assert.equal(w.st.post('/session', { id: 'session-arch', role: 'arch' }).id, 'session-arch');
  // the fill then succeeds, and the round, purposes and stop are its own
  const got = w.st.post('/fill', { commit: w.c0, modules: [{ name: 'dates', place: 0, converted: true }], round: { tranche: 't1', number: 1 }, stop: { stopped: false } });
  assert.equal(got.filled, w.c0);
  assert.equal(w.st.get('/settings').round.tranche, 't1');
  assert.equal(w.st.get('/records', { key: 'roles' }).seq, 1, 'the record written before the fill is kept');
  assert.equal(w.st.post('/round', { tranche: 't1', number: 2, walks: [] }).number, 2, 'after the fill the round is writable');
});
