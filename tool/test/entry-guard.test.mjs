import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, symlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// The tool is invoked through a symlinked copy path (the fetch line links /root/process4/current -> the real
// copy, and job.md/the role texts run `node /root/process4/current/tool/p4.mjs ...`). Regression: the module
// entry guard must still run main() under that symlink. Before the realpath fix it silently no-opped (exit 0,
// no output) because Node realpaths import.meta.url but keeps argv[1]'s symlink spelling, so the href compare
// was false and main() never ran — a dangerous silent failure (reads look empty; writes look to have succeeded).

const repoTool = join(dirname(fileURLToPath(import.meta.url)), '..'); // <repo>/tool
const p4Real = join(repoTool, 'p4.mjs');

// An unknown command makes main() print the command list and exit 1, with no network — a clean "main ran" signal.
const run = (script) => spawnSync(process.execPath, [script, '__nosuchcommand__'], { encoding: 'utf8' });

test('entry guard runs main() when the tool is invoked via a symlinked copy path', () => {
  const dir = mkdtempSync(join(tmpdir(), 'p4-symlink-'));
  try {
    const link = join(dir, 'current'); // mimics /root/process4/current -> the copy
    symlinkSync(repoTool, link, 'dir');
    const viaSymlink = run(join(link, 'p4.mjs'));
    const direct = run(p4Real);
    // main() actually ran under the symlink (not a silent exit-0 / empty-output no-op):
    assert.match(viaSymlink.stdout, /commands:/, 'main() did not run under the symlink (silent no-op regression)');
    assert.equal(viaSymlink.status, 1);
    // ...and the symlinked invocation behaves identically to the direct one:
    assert.equal(viaSymlink.stdout, direct.stdout);
    assert.equal(viaSymlink.status, direct.status);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('importing p4.mjs as a module does not run main()', async () => {
  // When imported, argv[1] is the test runner (not p4.mjs), so the guard stays false and no command runs.
  const mod = await import(p4Real);
  assert.equal(typeof mod.main, 'function');
});
