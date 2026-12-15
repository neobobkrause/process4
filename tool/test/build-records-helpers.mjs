// For the tests of tool/lib/build/{handout,check,controls,records,views}.mjs: a product in a real git repository (a bare
// origin with its tranche branch), its process.json naming the new store run on workerd through Miniflare
// (service/test/store-local.mjs), and the store filled from the repository's tip as the fill fills it (POST /fill/rows, /fill).
// The tool's own store client (tool/lib/store.mjs) is used unchanged: one synchronous child per call, to the local store.
import { startStore } from '../../service/test/store-local.mjs';
import { openJob } from '../../service/test/small-product.mjs';
import { useRows } from '../../service/src/store/rows.mjs';
import { commit, ctxFor, fakeGitHub, makeRepo, productFiles } from './helpers.mjs';
import { git } from '../lib/util.mjs';

export { startStore, openJob };
let n = 0;

/** A GitHub that fails at any call: the commands tested here read and write the store only. */
export const noGitHub = () => new Proxy({}, { get: (_, k) => (k === 's' ? { calls: [] } : () => { throw new Error(`GitHub was called: ${String(k)}`); }) });

/**
 * A product: `files` (default helpers.mjs productFiles, modules dates then orders), its tranche branch pushed, its store filled
 * at the tranche's tip with `fill` merged into the fill's request, and each module's uses rows from `uses` ({ module: uses
 * set }). `settle`: one check session passes every module the fill's full round told, so the product starts settled.
 */
export async function product(s, { files = productFiles(), fill = {}, uses = {}, settle = true, gh = noGitHub() } = {}) {
  process.env.P4_STATE_KEY = s.keys.writer;
  const name = `p${process.pid % 1000}-${++n}`;
  const root = makeRepo({ ...files, 'process.json': { ...files['process.json'], state: { url: s.url, product: name } } });
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  const tip = git(['rev-parse', 'HEAD'], { cwd: root });
  const modules = ['dates', 'orders'];
  for (const m of modules) await s.post(name, '/fill/rows', { module: m, uses: { put: useRows(m, uses[m] ?? { uses: [] }) }, interface: { put: [] } });
  await s.post(name, '/fill', { commit: tip, modules: modules.map((m, place) => ({ name: m, place, converted: true })), round: { tranche: 't1', number: 1 }, ...fill });
  if (settle) await settleAll(s, name);
  const { ctx, out } = ctxFor(root, gh, { role: 'arch' });
  return { name, root, tip, ctx, out };
}

/** One check session takes and passes every module whose only work is notices, straight on the store, until none. */
export async function settleAll(s, name, session = 'settler') {
  await s.post(name, '/session', { id: session, role: 'check' });
  for (let i = 0; i < 50; i++) {
    const t = await s.post(name, '/check/take', { session });
    if (!t.module) return;
    await s.post(name, '/check/result', { session, module: t.module, pass: true, rows: t.rows.map(({ provider, item, part, count }) => ({ provider, item, part, count })) });
  }
  throw new Error('settleAll did not end');
}

/** A commit pushed to the tranche branch: the shared code moves (a merge the store has not recorded, until it is). */
export function pushShared(root, files, msg = 'shared change') {
  git(['checkout', '-q', '-B', 'tranche', 'origin/tranche'], { cwd: root });
  const sha = commit(root, files, msg);
  git(['push', '-q', 'origin', 'tranche'], { cwd: root });
  git(['checkout', '-q', 'main'], { cwd: root });
  return sha;
}

/** A command's failure message, or a test failure where it did not fail. */
export function failure(fn) {
  try { fn(); } catch (e) { return e.message; }
  throw new Error('the command did not fail');
}

export { fakeGitHub };
