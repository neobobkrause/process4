import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { HELP, heapFlag, main, relaunch } from '../p4.mjs';
import { requiredCheck } from '../lib/config.mjs';
import { block } from '../lib/github.mjs';
import { TEST_MARK } from '../lib/testrecord.mjs';
import { git } from '../lib/util.mjs';
import { fakeGitHub, isolated, makeRepo, productFiles, write } from './helpers.mjs';

// Any reach to GitHub, git's checkout or the clock fails the test: --help must only print.
// A pass recorded for a pull request's head, so that ready marks it.
const passFor = (gh, pr) => gh.addComment('o/product', pr.number, block(TEST_MARK, { commit: pr.head.sha, notice_seq: 0, scope: 'whole module', result: 'pass', passed: 1, failed: 0 }));

const untouchable = new Proxy({}, { get: (_, k) => () => { throw new Error(`--help reached ${String(k)}`); } });

test('every command\'s --help only prints its help, and acts on nothing', () => {
  for (const name of Object.keys(HELP)) {
    for (const flag of ['--help', '-h']) {
      const out = [];
      const code = main([...name.split(' '), 'x', flag], { root: '/nonexistent', slug: 'o/p', gh: untouchable, wait: untouchable.wait, log: (l) => out.push(l) });
      assert.equal(code, 0, name);
      assert.deepEqual(out, [HELP[name]], name);
    }
  }
  const out = [];
  assert.equal(main(['--help'], { log: (l) => out.push(l) }), 0);
  assert.equal(out.length, Object.keys(HELP).length);
});

// Tests once, in the job (24 Nov 2026): the required run is one job, still named module-tests, that runs no test,
// installs none of the product's dependencies, and only reads the test record.
test('the required run is one short job named module-tests that runs no test, only the verdict', () => {
  const wf = readFileSync(new URL('../../shims/module-tests.yml', import.meta.url), 'utf8');
  assert.match(wf, /\njobs:\n {2}module-tests:\n {4}runs-on: ubuntu-latest\n {4}timeout-minutes: 10\n/);
  assert.equal(wf.match(/^ {2}[\w-]+:\n {4}runs-on:/gm).length, 1);
  assert.match(wf, /p4\.mjs" run verdict --base "\$BASE" --base-ref "\$BASE_REF" --branch "\$HEAD_REF" --draft "\$DRAFT" --head "\$HEAD_SHA"/);
  assert.doesNotMatch(wf, /run tests|lock_files|needs:/);
  assert.match(wf, /concurrency:\n {2}group: module-tests-\$\{\{ github\.event\.pull_request\.number \}\}\n {2}cancel-in-progress: true/);
  assert.match(wf, /types: \[opened, synchronize, reopened, edited, ready_for_review, converted_to_draft\]/);
});

// Fault A: the required check's name is tool-tests on the process repo (which holds the tool),
// module-tests on a product (which does not).
test('the required check is tool-tests on the process repo, module-tests on a product', () => {
  const root = makeRepo();
  assert.equal(requiredCheck(root), 'module-tests');
  write(root, { 'tool/p4.mjs': '// tool\n' });
  assert.equal(requiredCheck(root), 'tool-tests');
});

// Fault C: ready/results/close with no number use the current branch's one open pull request.
test('ready with no number uses the current branch\'s open pull request', () => {
  const root = makeRepo(productFiles());
  git(['checkout', '-q', '-b', 'job/dates/1'], { cwd: root });
  const gh = fakeGitHub();
  const pr = gh.createPR('o/product', { head: 'job/dates/1', base: 'tranche', draft: true, title: 'x' });
  passFor(gh, pr);
  const out = [];
  const code = main(['ready'], { root, slug: 'o/product', gh, ...isolated(), log: (l) => out.push(String(l)), wait: () => {} });
  assert.equal(code, 0);
  assert.equal(gh.getPR('o/product', pr.number).draft, false);
  assert.match(out.join('\n'), new RegExp(`pull request ${pr.number} is open and ready`));
});

test('close --nothing-to-change with no number uses the current branch\'s pull request', () => {
  const root = makeRepo(productFiles());
  git(['checkout', '-q', '-b', 'job/orders/1'], { cwd: root });
  const gh = fakeGitHub();
  const pr = gh.createPR('o/product', { head: 'job/orders/1', base: 'tranche', draft: true, title: 'x' });
  const code = main(['close', '--nothing-to-change', 'nothing here'], { root, slug: 'o/product', gh, ...isolated(), log: () => {}, wait: () => {} });
  assert.equal(code, 0);
  assert.equal(gh.getPR('o/product', pr.number).state, 'closed');
});

// A job starts on a detached checkout of the tranche branch, so a told job that finds nothing
// to change names --branch (close ignored it before; the trial's invoice job hit this, 19 Nov).
test('close/ready resolve the pull request from --branch on a detached checkout', () => {
  const root = makeRepo(productFiles());
  git(['checkout', '-q', '--detach'], { cwd: root });
  assert.equal(git(['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: root }), 'HEAD');
  const gh = fakeGitHub();
  const pr = gh.createPR('o/product', { head: 'job/invoice/8', base: 'tranche', draft: true, title: 'x' });
  const code = main(['close', '--branch', 'job/invoice/8', '--nothing-to-change', 'nothing here'],
    { root, slug: 'o/product', gh, ...isolated(), log: () => {}, wait: () => {} });
  assert.equal(code, 0);
  assert.equal(gh.getPR('o/product', pr.number).state, 'closed');
  // ready resolves --branch the same way.
  const pr2 = gh.createPR('o/product', { head: 'job/dates/3', base: 'tranche', draft: true, title: 'y' });
  passFor(gh, pr2);
  assert.equal(main(['ready', '--branch', 'job/dates/3'], { root, slug: 'o/product', gh, ...isolated(), log: () => {}, wait: () => {} }), 0);
  assert.equal(gh.getPR('o/product', pr2.number).draft, false);
});

test('close with neither a number nor --branch on a detached checkout fails and closes nothing', () => {
  const root = makeRepo(productFiles());
  git(['checkout', '-q', '--detach'], { cwd: root });
  const gh = fakeGitHub();
  const pr = gh.createPR('o/product', { head: 'job/invoice/8', base: 'tranche', draft: true, title: 'x' });
  const code = main(['close', '--nothing-to-change', 'x'], { root, slug: 'o/product', gh, ...isolated(), log: () => {}, wait: () => {} });
  assert.equal(code, 1);
  assert.equal(gh.getPR('o/product', pr.number).state, 'open');
});

test('the commands that read code run with most of the machine\'s memory; others, and a run that has it, do not', () => {
  const GB = 1024 ** 3;
  assert.equal(heapFlag('notify', { total: 16 * GB, limit: 8 * GB, env: {} }), '--max-old-space-size=12288');
  assert.equal(heapFlag('check', { total: 16 * GB, limit: 8 * GB, env: {} }), '--max-old-space-size=12288');
  assert.equal(heapFlag('listing', { total: 16 * GB, limit: 13 * GB, env: {} }), null);
  assert.equal(heapFlag('notify', { total: 16 * GB, limit: 8 * GB, env: { P4_HEAP: '1' } }), null);
  assert.equal(heapFlag('merge', { total: 16 * GB, limit: 1 * GB, env: {} }), null);
});

// A product's jobs, 10 Dec 2026: the run with the larger heap was killed by the kernel for the machine's memory limit, and
// p4 exited 1 with no output at all.
test('a run ended by a signal says so on stderr, with the signal, and exits non-zero; an exit code passes through', () => {
  const dir = mkdtempSync(join(tmpdir(), 'p4-relaunch-'));
  try {
    const killed = join(dir, 'killed.mjs');
    writeFileSync(killed, "if (process.env.P4_HEAP !== '1') process.exit(9);\nprocess.kill(process.pid, 'SIGKILL');\n");
    const said = [];
    // a real process, really killed: spawnSync gives status null and signal SIGKILL
    assert.equal(relaunch('--max-old-space-size=64', 'push', [killed], { say: (l) => said.push(l) }), 137);
    assert.equal(said.length, 1);
    assert.match(said[0], /^p4 push: the run was ended by the signal SIGKILL before it finished, and may have printed nothing: most likely the machine's memory limit/);
    assert.match(said[0], /running it again is safe.*when no other p4 command is running$/);
    // a command whose re-run is not known to repeat nothing is not called safe
    said.length = 0;
    assert.equal(relaunch('--max-old-space-size=64', 'notify', [killed], { say: (l) => said.push(l) }), 137);
    assert.doesNotMatch(said[0], /is safe/);
    assert.match(said[0], /run it again when no other p4 command is running$/);
    // another signal is named, and not put down to memory
    said.length = 0;
    assert.equal(relaunch('-x', 'uses', [], { spawn: () => ({ status: null, signal: 'SIGTERM' }), say: (l) => said.push(l) }), 143);
    assert.match(said[0], /the signal SIGTERM/);
    assert.doesNotMatch(said[0], /memory/);
    // an exit code, 0 among them, passes through and nothing is said
    said.length = 0;
    const exits = join(dir, 'exits.mjs');
    writeFileSync(exits, 'process.exit(Number(process.argv[2]));\n');
    assert.equal(relaunch('--max-old-space-size=64', 'uses', [exits, '0'], { say: (l) => said.push(l) }), 0);
    assert.equal(relaunch('--max-old-space-size=64', 'uses', [exits, '3'], { say: (l) => said.push(l) }), 3);
    assert.deepEqual(said, []);
    // a process that could not be started at all is said too
    assert.equal(relaunch('-x', 'uses', [], { spawn: () => ({ status: null, signal: null, error: new Error('spawn ENOMEM') }), say: (l) => said.push(l) }), 1);
    assert.match(said[0], /could not be started \(spawn ENOMEM\)/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// The owner's "Decision: as recommended" (4 Dec 2026, A and B): a leading P4_ROLE=<role> keeps an allow rule from matching
// the line, so the role travels in the command as --as <role>; the old variable is still read where --as is not given.
test('p4 --as <role> sets the role the command is paced by, and is not taken as a command word', async () => {
  const { currentRole } = await import('../lib/pace.mjs');
  const was = process.env.P4_ROLE;
  try {
    const root = makeRepo(productFiles());
    const out = [];
    assert.equal(main(['--as', 'arch', 'doc', 'check'], { root, log: (l) => out.push(l) }), 0);
    assert.equal(currentRole(), 'arch');
    assert.equal(process.env.P4_ROLE, 'arch');
    assert.equal(main(['doc', 'check', '--as', 'coordinator'], { root, log: (l) => out.push(l) }), 0);
    assert.equal(currentRole(), 'coordinator');
    assert.equal(heapFlag('push', { total: 64 * 2 ** 30, limit: 2 ** 30, env: {} }) !== null, true);
  } finally {
    if (was === undefined) delete process.env.P4_ROLE; else process.env.P4_ROLE = was;
  }
});
