// The fill (tool/lib/build/fill.mjs; design section 6, step 3; requirement 37): step 1's files as the present tool writes
// them, GitHub's open job pull requests and the open tranche's conversions as the present tool left them, real git, and the
// store on workerd. Each test is named after the requirement or the audit finding it encodes.
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fill, oldRecords } from '../lib/build/fill.mjs';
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
  // a second fill: the store says it is not empty
  assert.throws(() => fill(w.ctx, { _: [], uses: one.uses, records: one.records, from: one.from }), /the store is not empty/);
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
  assert.match(w.out.join('\n'), /reading every module's uses and interface/);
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
