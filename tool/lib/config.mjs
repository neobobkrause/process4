// The process config and the module list (build text 2, sections 2, 3 and 7).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { RUN_MAX, fail, git, underPath } from './util.mjs';

export const CONFIG_FILE = 'process.json';

// Reads a file from the working tree, or with a commit, from that commit. Null when absent. A file at a commit larger than
// git's output is read (util.mjs RUN_MAX; `maxBuffer` to change it) is a failure naming it and its size, never "no file".
export function readAt(root, path, ref, { maxBuffer } = {}) {
  if (!ref) return existsSync(join(root, path)) ? readFileSync(join(root, path), 'utf8') : null;
  const r = git(['show', `${ref}:${path}`], { cwd: root, allowFail: true, maxBuffer });
  if (r.overflow) {
    const size = git(['cat-file', '-s', `${ref}:${path}`], { cwd: root, allowFail: true });
    fail(`${path} at ${String(ref).slice(0, 10)} is ${size.code === 0 ? `${size.stdout.trim()} bytes` : 'too large'}, more than the ${maxBuffer ?? RUN_MAX} bytes this tool reads of a file from git, so it could not be read`);
  }
  return r.code === 0 ? r.stdout : null;
}

const parse = (text, what) => {
  try { return JSON.parse(text); } catch (e) { return fail(`${what} is not JSON: ${e.message}`); }
};

// process.json, or null where the repository has none yet (a product's first pull request).
export function loadConfig(root, ref) {
  const text = readAt(root, CONFIG_FILE, ref);
  if (text === null) return null;
  const c = parse(text, `${CONFIG_FILE}${ref ? ` at ${ref.slice(0, 10)}` : ''}`);
  return { process_folder: 'process/', tranche_branch: 'tranche', test_command: 'node --test', lock_files: [], node: '22', ...c };
}

export function needConfig(root, ref) {
  return loadConfig(root, ref) || fail(`this repository has no ${CONFIG_FILE}`);
}

// The required check's name for the repository at `root`: the process repo holds the tool
// (tool/p4.mjs) and runs `tool-tests`; a product repo does not and runs `module-tests`.
export const requiredCheck = (root) => (existsSync(join(root, 'tool', 'p4.mjs')) ? 'tool-tests' : 'module-tests');

const modulesDir = (cfg) => `${cfg.process_folder.replace(/\/?$/, '/')}modules/`;

// The order file and each module's entry, in order. Empty when there is no order file.
export function loadModules(root, cfg, ref) {
  const dir = modulesDir(cfg);
  const order = readAt(root, `${dir}order.txt`, ref);
  if (order === null) return [];
  return order.split('\n').map((l) => l.trim()).filter(Boolean).map((name, i) => {
    const text = readAt(root, `${dir}${name}.json`, ref);
    if (text === null) fail(`module ${name} is in the order file but has no ${dir}${name}.json`);
    const e = parse(text, `${dir}${name}.json`);
    return { name, files: [], tests: [], ...e, order: i + 1 };
  });
}

export const requirementsFile = (cfg, name) => `${modulesDir(cfg)}${name}.md`;

// The module that owns a file: the longest matching path among files and tests.
export function ownerOf(modules, file) {
  let best = null;
  let len = -1;
  for (const m of modules) {
    for (const p of [...m.files, ...m.tests]) {
      if (underPath(file, p) && p.length > len) { best = m; len = p.length; }
    }
  }
  return best;
}

// Requirement lines marked not yet met, as `R<n>`.
export function notYetMet(text) {
  return [...(text || '').matchAll(/^- \*\*(R\d+)\*\* \[not yet met\]/gm)].map((m) => m[1]);
}

// The fetch line (build text 1, section 2): one standalone command, `node <process folder>p4-fetch.mjs`, so one exact allow
// rule accepts it (the owner's "Decision on Item 19: A, as recommended", 4 Dec 2026). The script, copied from shims/ at a
// version move, reads the commit from the process config, makes the copy and links the fixed folder COPY to it, so every
// text names the copy and each repository's allow rule names the tool by one literal path with no commit in it (on Claude
// Code's cloud $HOME is /root).
export const COPY = '/root/process4/current';
export const FETCH_SCRIPT = 'p4-fetch.mjs';
export function fetchLine(cfg) {
  const { repository, commit } = cfg.process || {};
  if (!repository || !/^[0-9a-f]{40}$/.test(commit || '')) fail(`${CONFIG_FILE} must name process.repository and a 40-character process.commit`);
  return `node ${(cfg.process_folder || 'process/').replace(/\/?$/, '/')}${FETCH_SCRIPT}`;
}

// The version a product names against the copy that runs (the owner's "Decision: As recommended", 3 December 2026, on
// the fault of a job left on an older tool after a version move). A print, not a gate (rule 2): the command still runs.
// Null where nothing is to be said: no process config (the process's own repository), no 40-character commit on either
// side (a copy that is not a git checkout), the two the same, or GitHub's machines, where the required run deliberately
// fetches the tool at the commit the BASE names (build text 1, section 5), so a version move's own pull request differs.
export function versionWarning(cfg, running, env = process.env, where = CONFIG_FILE) {
  const named = cfg?.process?.commit;
  const sha = /^[0-9a-f]{40}$/;
  if (env.GITHUB_ACTIONS === 'true' || !sha.test(named || '') || !sha.test(running || '') || named === running) return null;
  return `warning: this copy of the tool is ${running.slice(0, 10)}, but ${where} names ${named.slice(0, 10)}. `
    + 'At a version move ARCH brings every open session onto that version by restarting it (ARCH rule 6; design part 6, '
    + 'section 7); if this session was not restarted on it, tell ARCH. Never move your copy to another version yourself.';
}

// The process config the version warning compares with: the tranche branch's, as this machine last fetched it (a version move
// lands there). A job's own branch can name an older version until the tranche is merged into it, so its working tree is not
// the version to compare with: following it moved restarted civicsmith jobs back onto a broken older tool (4 Dec 2026). Null
// where the tranche branch cannot be read, so the warning says nothing rather than compare with the wrong version.
export function trancheConfig(root, cfg) {
  if (!cfg?.tranche_branch) return null;
  try { return loadConfig(root, `origin/${cfg.tranche_branch}`); } catch { return null; }
}
