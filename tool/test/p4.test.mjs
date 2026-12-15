import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { OWN, OWN_HELP, PRODUCT, PRODUCT_HELP, READS_CODE, heapFlag, main, relaunch } from '../p4.mjs';
import { requiredCheck } from '../lib/config.mjs';
import { git } from '../lib/util.mjs';
import { fakeGitHub, isolated, makeRepo, productFiles, write } from './helpers.mjs';

// Process4's own repository: no process.json.
const ownFiles = () => ({ 'README.md': 'Process4\n' });
// Any reach to GitHub, git's checkout or the clock fails the test: --help must only print.

const untouchable = new Proxy({}, { get: (_, k) => () => { throw new Error(`--help reached ${String(k)}`); } });

// The exact lines --help prints for a command: its one help line; where a product's and Process4's own differ, each, named.
const helpLines = (name) => {
  const p = PRODUCT_HELP[name]; const o = OWN_HELP[name];
  if (p && o && p !== o) return [`in a product: ${p}`, `in Process4's own repository: ${o}`];
  return [p ?? o];
};

test('the help covers exactly the commands that exist, in a product and in Process4\'s own repository; each command\'s --help prints exactly its help line, acting on nothing (audit round 3 N29, as on main)', () => {
  assert.deepEqual(Object.keys(PRODUCT_HELP).sort(), Object.keys(PRODUCT).sort());
  assert.deepEqual(Object.keys(OWN_HELP).sort(), Object.keys(OWN).sort());
  for (const name of new Set([...Object.keys(PRODUCT), ...Object.keys(OWN)])) {
    for (const flag of ['--help', '-h']) {
      const out = [];
      const code = main([...name.split(' '), 'x', flag], { root: '/nonexistent', slug: 'o/p', gh: untouchable, wait: untouchable.wait, log: (l) => out.push(l) });
      assert.equal(code, 0, name);
      assert.deepEqual(out, helpLines(name), name);
      assert.ok(out.every((l) => typeof l === 'string' && l.length > 0), name);
    }
  }
  const out = [];
  assert.equal(main(['--help'], { log: (l) => out.push(l) }), 0);
  assert.equal(out.length, Object.keys(PRODUCT).length + Object.keys(OWN).length + 2);
});

test('a product\'s command where no store is configured fails plainly saying so; one of Process4\'s own in a product says whose it is', () => {
  const own = makeRepo(ownFiles());
  const said = [];
  const log = console.log;
  console.log = (l) => said.push(String(l));
  try {
    assert.equal(main(['next-job'], { root: own, slug: 'o/process4', gh: untouchable, log: () => {} }), 1);
    assert.match(said.at(-1), /no store is configured: this repository has no process\.json, and next-job is a product's command/);
    const product = makeRepo(productFiles());
    assert.equal(main(['plan'], { root: product, slug: 'o/product', gh: untouchable, log: () => {} }), 1);
    assert.match(said.at(-1), /no store is configured: name state\.url and state\.product in process\.json/);
    assert.equal(main(['self-test'], { root: product, slug: 'o/product', gh: untouchable, log: () => {} }), 1);
    assert.match(said.at(-1), /self-test is a command of Process4's own repository/);
  } finally { console.log = log; }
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
test('in Process4\'s own repository, ready with no number uses the current branch\'s open pull request', () => {
  const root = makeRepo(ownFiles());
  git(['checkout', '-q', '-b', 'work/dates'], { cwd: root });
  const gh = fakeGitHub();
  const pr = gh.createPR('o/product', { head: 'work/dates', base: 'main', draft: true, title: 'x' });
  const out = [];
  const code = main(['ready'], { root, slug: 'o/product', gh, ...isolated(), log: (l) => out.push(String(l)), wait: () => {} });
  assert.equal(code, 0);
  assert.equal(gh.getPR('o/product', pr.number).draft, false);
  assert.match(out.join('\n'), new RegExp(`pull request ${pr.number} is open and ready`));
});

test('in Process4\'s own repository, close with no number uses the current branch\'s pull request', () => {
  const root = makeRepo(ownFiles());
  git(['checkout', '-q', '-b', 'work/orders'], { cwd: root });
  const gh = fakeGitHub();
  const pr = gh.createPR('o/product', { head: 'work/orders', base: 'main', draft: true, title: 'x' });
  const code = main(['close'], { root, slug: 'o/product', gh, ...isolated(), log: () => {}, wait: () => {} });
  assert.equal(code, 0);
  assert.equal(gh.getPR('o/product', pr.number).state, 'closed');
});

// A job starts on a detached checkout of the tranche branch, so a told job that finds nothing
// to change names --branch (close ignored it before; the trial's invoice job hit this, 19 Nov).
test('close/ready resolve the pull request from --branch on a detached checkout', () => {
  const root = makeRepo(ownFiles());
  git(['checkout', '-q', '--detach'], { cwd: root });
  assert.equal(git(['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: root }), 'HEAD');
  const gh = fakeGitHub();
  const pr = gh.createPR('o/product', { head: 'work/invoice', base: 'main', draft: true, title: 'x' });
  const code = main(['close', '--branch', 'work/invoice'],
    { root, slug: 'o/product', gh, ...isolated(), log: () => {}, wait: () => {} });
  assert.equal(code, 0);
  assert.equal(gh.getPR('o/product', pr.number).state, 'closed');
  // ready resolves --branch the same way.
  const pr2 = gh.createPR('o/product', { head: 'work/dates', base: 'main', draft: true, title: 'y' });
  assert.equal(main(['ready', '--branch', 'work/dates'], { root, slug: 'o/product', gh, ...isolated(), log: () => {}, wait: () => {} }), 0);
  assert.equal(gh.getPR('o/product', pr2.number).draft, false);
});

test('close with neither a number nor --branch on a detached checkout fails and closes nothing', () => {
  const root = makeRepo(ownFiles());
  git(['checkout', '-q', '--detach'], { cwd: root });
  const gh = fakeGitHub();
  const pr = gh.createPR('o/product', { head: 'work/invoice', base: 'main', draft: true, title: 'x' });
  const code = main(['close'], { root, slug: 'o/product', gh, ...isolated(), log: () => {}, wait: () => {} });
  assert.equal(code, 1);
  assert.equal(gh.getPR('o/product', pr.number).state, 'open');
});

test('the commands that read code run with most of the machine\'s memory; others, and a run that has it, do not', () => {
  const GB = 1024 ** 3;
  // exactly the commands that call the language reader (notice/*: the reading of code), and no other
  assert.deepEqual([...READS_CODE].sort(), ['check', 'check-next', 'close', 'fill', 'listing', 'merge', 'plan advance', 'plan set', 'push', 'ready', 'related', 'rows reread', 'test', 'uses']);
  for (const name of READS_CODE) assert.ok(PRODUCT[name], name);
  assert.equal(heapFlag('merge', { total: 16 * GB, limit: 8 * GB, env: {} }), '--max-old-space-size=12288');
  assert.equal(heapFlag('check', { total: 16 * GB, limit: 8 * GB, env: {} }), '--max-old-space-size=12288');
  assert.equal(heapFlag('listing', { total: 16 * GB, limit: 13 * GB, env: {} }), null);
  assert.equal(heapFlag('merge', { total: 16 * GB, limit: 8 * GB, env: { P4_HEAP: '1' } }), null);
  assert.equal(heapFlag('plan', { total: 16 * GB, limit: 1 * GB, env: {} }), null);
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
    assert.equal(relaunch('--max-old-space-size=64', 'merge', [killed], { say: (l) => said.push(l) }), 137);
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
