// The facts that give a module work reach the store as they happen (the build-plan redesign, decision 3, item 5: every fact
// that changes the build state flows in through the tool as it happens, not re-derived-and-compared; decision 6: a command
// fails if its fact is not recorded). A merge into the tranche branch that gives a module a requirement not yet met tells the
// store requirement.changed; ARCH placing a flaw (state write waiting-work) tells it walk.flaw; a round record whose scope takes
// requirements in tells it requirement.changed. next-job and round open derive none (nextjob-service.test.mjs). The store here
// folds through the service's own reducer (usesservice.mjs), so the machine's routing is the real one.
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { merge, roundOpenCmd, stateWrite } from '../lib/commands.mjs';
import { git } from '../lib/util.mjs';
import { commit, config, ctxFor, fakeGitHub, makeRepo, productFiles } from './helpers.mjs';
import { memoryStore } from './usesservice.mjs';

const STATE = { state: { url: 'https://svc.example', product: 'proddy' } };
const REQS = (...lines) => `Length: ${lines.length + 5} lines.\n\n# m\n\nNext number: ${lines.length + 1}\n\n${lines.map((l, i) => `- **R${i + 1}** [${l}] requirement ${i + 1}`).join('\n')}\n`;

// The product on the state service's path, its tranche branch on origin, checked out at the tranche branch.
function product() {
  const root = makeRepo({ ...productFiles(), 'process.json': config(STATE), 'process/modules/dates.md': REQS('met') });
  git(['checkout', '-q', '-b', 'tranche'], { cwd: root });
  git(['push', '-q', 'origin', 'tranche'], { cwd: root });
  return root;
}
// A pull request of `branch` with `files`, merged into the tranche branch with --no-ff and pushed; GitHub answers the merge.
function mergeIn(root, gh, branch, files) {
  git(['checkout', '-q', '-b', branch, 'tranche'], { cwd: root });
  commit(root, files, branch);
  git(['push', '-q', 'origin', branch], { cwd: root });
  git(['checkout', '-q', 'tranche'], { cwd: root });
  git(['merge', '-q', '--no-ff', '-m', `Merge ${branch}`, branch], { cwd: root });
  git(['push', '-q', 'origin', 'tranche'], { cwd: root });
  const sha = git(['rev-parse', 'HEAD'], { cwd: root });
  const pr = gh.createPR('o/product', { head: branch, base: 'tranche', title: branch, draft: false });
  gh.mergePR = (slug, n) => { Object.assign(gh.getPR(slug, n), { state: 'closed', merged_at: '2026-11-20T10:00:00Z', merge_commit_sha: sha }); return { merged: true, sha }; };
  return { pr, sha };
}
// The store: both modules declared converted, and the round record (t1, round 1) settling dates (its verdict `finished`).
function store({ scope = null } = {}) {
  const svc = memoryStore({ product: 'proddy' });
  const send = (key, kind, body) => svc.call(null, '/p/proddy/events', { method: 'POST', body: { key, kind, body } });
  send('m', 'module.declared', { modules: [{ name: 'dates', order: 1, uses: [], converted: true }, { name: 'orders', order: 2, uses: ['dates'], converted: true }] });
  send('r', 'record.put', { key: 'round', data: { data: { tranche: 't1', round: 1, ...(scope ? { scope } : {}), modules: [{ module: 'dates', state: 'finished' }, { module: 'orders', state: 'has work' }] }, words: '' } });
  send('w', 'record.put', { key: 'waiting-work', data: { data: { work: [] }, words: '' } });
  svc.posted.length = 0;
  return svc;
}
const told = (svc, kind) => svc.posted.filter((e) => e.kind === kind);
const fileOf = (data) => { const f = join(mkdtempSync(join(tmpdir(), 'p4-sig-')), 'r.json'); writeFileSync(f, JSON.stringify(data)); return f; };

test('a merge into the tranche branch that gives a module a requirement not yet met tells the store requirement.changed; the settled module re-enters; a re-run moves nothing more', () => {
  const root = product();
  const gh = fakeGitHub();
  const svc = store();
  assert.equal(svc.s.modules.dates.build_state, 'settled');
  const { pr, sha } = mergeIn(root, gh, 'work/dates-r2', { 'process/modules/dates.md': REQS('met', 'not yet met') });
  const { ctx, out } = ctxFor(root, gh, { serviceCall: svc.call });
  assert.equal(merge(ctx, pr.number), 0);
  const ev = told(svc, 'requirement.changed');
  assert.deepEqual(ev.map((e) => e.body), [{ module: 'dates', req: 'R2', work: ['R2'] }]);
  assert.match(ev[0].key, new RegExp(`^requirement\\.changed:dates:${sha}:[0-9a-f]{16}$`));
  assert.ok(out.includes('told the store: requirement.changed for dates (R2)'), out.join('\n'));
  assert.equal(svc.s.modules.dates.build_state, 'needs-work', 'the machine re-enters it, as the storeSignals path did');
  // merge run again on the merged pull request sends its facts again, under the same key: taken again, they move nothing
  const keys = told(svc, 'requirement.changed').map((e) => e.key);
  assert.equal(merge(ctx, pr.number), 0);
  assert.deepEqual([...new Set(told(svc, 'requirement.changed').map((e) => e.key))], [...new Set(keys)]);
  assert.equal(svc.s.modules.dates.build_state, 'needs-work');
  // a merge that only marks a requirement met (a job's own change) tells nothing: the work shrinks
  const met = mergeIn(root, gh, 'work/dates-met', { 'process/modules/dates.md': REQS('met', 'met') });
  svc.posted.length = 0;
  assert.equal(merge(ctx, met.pr.number), 0);
  assert.deepEqual(told(svc, 'requirement.changed'), []);
});

test('the merge\'s requirement change follows the round\'s scope: one the scope leaves for later tells nothing until a round record takes it in', () => {
  const root = product();
  const gh = fakeGitHub();
  const svc = store({ scope: { tranche: 't1', holds: ['orders'] } });
  const { pr } = mergeIn(root, gh, 'work/dates-r2', { 'process/modules/dates.md': REQS('met', 'not yet met') });
  const { ctx, out } = ctxFor(root, gh, { serviceCall: svc.call });
  assert.equal(merge(ctx, pr.number), 0);
  assert.deepEqual(told(svc, 'requirement.changed'), []);
  assert.equal(svc.s.modules.dates.build_state, 'settled');
  // ARCH widens the scope (state write round): the requirement it takes in is told, before the record is written
  const rec = { tranche: 't1', round: 1, scope: { tranche: 't1', holds: ['orders', 'dates R2'] }, modules: [] };
  assert.equal(stateWrite(ctx, 'round', { _: [], from: fileOf(rec) }), 0);
  const ev = told(svc, 'requirement.changed');
  assert.deepEqual(ev.map((e) => e.body), [{ module: 'dates', req: 'R2', work: ['R2'] }]);
  assert.match(ev[0].key, /^requirement\.changed:dates:scope:t1:/);
  assert.ok(svc.posted.findIndex((e) => e.kind === 'record.put') > svc.posted.indexOf(ev[0]), 'told before the record');
  assert.equal(svc.s.modules.dates.build_state, 'needs-work');
  // narrowing it again tells nothing (the work shrinks)
  svc.posted.length = 0;
  assert.equal(stateWrite(ctx, 'round', { _: [], from: fileOf({ ...rec, scope: { tranche: 't1', holds: ['orders'] } }) }), 0);
  assert.deepEqual(told(svc, 'requirement.changed'), []);
  // a new tranche holds every requirement until ARCH writes its scope: round open --tranche tells what that takes in
  svc.posted.length = 0;
  out.length = 0;
  assert.equal(roundOpenCmd(ctx, { tranche: 't2' }), 0);
  assert.deepEqual(told(svc, 'requirement.changed').map((e) => e.body.module), ['dates']);
  assert.match(told(svc, 'requirement.changed')[0].key, /^requirement\.changed:dates:scope:t2:/);
});

test('a requirement change the store does not record fails merge after GitHub merged, naming it; merge run again records it (decision 6)', () => {
  const root = product();
  const gh = fakeGitHub();
  const svc = store();
  const { pr } = mergeIn(root, gh, 'work/dates-r2', { 'process/modules/dates.md': REQS('met', 'not yet met') });
  let down = true;
  const call = (cfg, path, o = {}) => {
    if (down && o.method === 'POST' && o.body?.kind === 'requirement.changed') { const e = new Error('the state service did not answer'); e.unreachable = true; throw e; }
    return svc.call(cfg, path, o);
  };
  const { ctx } = ctxFor(root, gh, { serviceCall: call });
  assert.throws(() => merge(ctx, pr.number), (e) => e.notRecorded
    && /^merged pull request \d+ on GitHub, but the store did not record requirement\.changed for dates \(R2\) .*run the same command again once the store answers$/.test(e.message));
  assert.equal(svc.s.modules.dates.build_state, 'settled');
  down = false;
  assert.equal(merge(ctx, pr.number), 0);
  assert.equal(told(svc, 'requirement.changed').length, 1);
  assert.equal(svc.s.modules.dates.build_state, 'needs-work');
});

test('ARCH placing a flaw (state write waiting-work) tells the store walk.flaw before the record; not recorded, nothing is written; written back unchanged, nothing is told', () => {
  const root = product();
  const svc = store();
  let down = true;
  const call = (cfg, path, o = {}) => {
    if (down && o.method === 'POST' && o.body?.kind === 'walk.flaw') { const e = new Error('the state service did not answer'); e.unreachable = true; throw e; }
    return svc.call(cfg, path, o);
  };
  const { ctx, out } = ctxFor(root, fakeGitHub(), { serviceCall: call });
  const flaw = { module: 'dates', kind: 'walk-flaw', flaw: 't1-1-I-1-1', link: 'https://github.com/o/product/issues/9#c1' };
  const file = fileOf({ work: [flaw] });
  assert.throws(() => stateWrite(ctx, 'waiting-work', { _: [], from: file }), (e) => e.notRecorded && /did not record walk\.flaw for dates/.test(e.message));
  assert.deepEqual(svc.call(null, '/p/proddy/records')['waiting-work'].data, { work: [] }, 'the record is not written');
  down = false;
  assert.equal(stateWrite(ctx, 'waiting-work', { _: [], from: file }), 0);
  const ev = told(svc, 'walk.flaw');
  assert.deepEqual(ev.map((e) => e.body), [{ module: 'dates', flaw: 't1-1-I-1-1', link: flaw.link, work: [`walk flaw t1-1-I-1-1 ${flaw.link}`] }]);
  assert.match(ev[0].key, /^walk\.flaw:dates:t1:1:[0-9a-f]{16}$/);
  assert.ok(svc.posted.findIndex((e) => e.kind === 'record.put') > svc.posted.indexOf(ev[0]), 'told before the record');
  assert.ok(out.some((l) => /^told the store: walk\.flaw for dates/.test(l)));
  assert.equal(svc.s.modules.dates.build_state, 'needs-work', 'the machine re-enters it, as the storeSignals path did');
  // written back unchanged (ARCH rewrites the record for another reason): nothing more is told
  svc.posted.length = 0;
  assert.equal(stateWrite(ctx, 'waiting-work', { _: [], from: fileOf({ work: [flaw, { module: 'orders', kind: 'notice', from: 'dates', merged: 4 }] }) }), 0);
  assert.deepEqual(svc.posted.map((e) => e.kind), ['record.put']);
});
