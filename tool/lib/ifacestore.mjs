// Interface records in the store (the owner's design: worked out from the code, a branch's at each push, the module's current
// one at its merge; service/src/iface.mjs): read and put by module and line. And the digest of a module's own files at a
// commit, read from git alone (the push's preflight: whether a branch changes a module's files at all).
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { loadConfig } from './config.mjs';
import { owner } from './notice/model.mjs';
import { decodeRecord, encodeRecord } from './notice/iface.mjs';
import { base, notRecorded, serviceView, syncCall } from './stateservice.mjs';
import { git, NO_TOKENS } from './util.mjs';


const sha = (x) => createHash('sha256').update(x).digest('hex');

/** The blobs a commit holds, by path (git ls-tree), and the text of some of them (one git cat-file for all). */
function treeOf(root, commit) {
  const r = git(['ls-tree', '-r', '-z', '--full-tree', commit], { cwd: root, allowFail: true });
  if (r.code !== 0) return null;
  const out = new Map();
  for (const rec of r.stdout.split('\0')) {
    const m = /^\d+ blob ([0-9a-f]+)\t(.+)$/s.exec(rec);
    if (m) out.set(m[2], m[1]);
  }
  return out;
}
function blobsText(root, oids) {
  if (!oids.length) return [];
  const env = { ...process.env };
  for (const k of NO_TOKENS) delete env[k];
  const r = spawnSync('git', ['cat-file', '--batch'], { cwd: root, env, input: `${oids.join('\n')}\n`, maxBuffer: 256 * 1024 * 1024 });
  const buf = r.stdout ?? Buffer.alloc(0);
  const out = [];
  let at = 0;
  for (let i = 0; i < oids.length; i++) {
    const nl = buf.indexOf(10, at);
    const head = buf.subarray(at, nl).toString('utf8').split(' ');
    if (head[1] === 'missing' || nl < 0) { out.push(null); at = nl + 1; continue; }
    const size = Number(head[2]);
    out.push(buf.subarray(nl + 1, nl + 1 + size).toString('utf8'));
    at = nl + 1 + size + 1;
  }
  return out;
}

/**
 * The digest of each named module's own files at a commit: its entry (files, tests, interface files), the reader's settings
 * in process.json, and the path and blob of every file it owns (model.mjs owner: the longest matching path of any entry),
 * its tests too where `tests`. Read from git alone (ls-tree and one cat-file), so no product is written out for it. A module
 * not in the commit's module list has none (null).
 */
export function moduleDigests(root, commit, modules, { tests = false } = {}) {
  const out = new Map(modules.map((m) => [m, null]));
  const cfg = loadConfig(root, commit);
  const files = cfg && treeOf(root, commit);
  if (!files) return out;
  const dir = `${cfg.process_folder.replace(/\/?$/, '/')}modules/`;
  const order = files.get(`${dir}order.txt`);
  if (!order) return out;
  const names = (blobsText(root, [order])[0] ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
  const texts = blobsText(root, names.map((n) => files.get(`${dir}${n}.json`) ?? '0'.repeat(40)));
  const entries = names.map((name, i) => { let e = {}; try { e = JSON.parse(texts[i] ?? '{}'); } catch { e = {}; } return { name, files: [], tests: [], ...e }; });
  const owned = new Map(modules.map((m) => [m, []]));
  for (const [p, oid] of files) {
    if (/(^|\/)(node_modules|\.git)\//.test(p)) continue;
    const o = owner(entries, p);
    if (o && owned.has(o.name) && (tests || !o.isTest)) owned.get(o.name).push([p, oid]);
  }
  for (const m of modules) {
    const e = entries.find((x) => x.name === m);
    if (!e) continue;
    out.set(m, sha(JSON.stringify([e.files, e.tests, e.public ?? null, cfg.language_reader ?? null, tests, owned.get(m).sort((a, b) => (a[0] < b[0] ? -1 : 1))])));
  }
  return out;
}
export const moduleDigest = (root, commit, module, o) => moduleDigests(root, commit, [module], o).get(module);

const call = (ctx) => ({ call: ctx.serviceCall });

/**
 * The store's interface record of `module` on `line` ('' its current one, made at its last merge; a job's branch, its last
 * push's), as items (decodeRecord), or null where it holds none; { error } where the store could not be asked.
 */
export function readRecord(ctx, cfg, module, line = '') {
  if (!base(cfg).url) return null;
  try {
    const r = serviceView(cfg, 'iface', { module, ...(line ? { line } : {}) }, call(ctx));
    return r?.record ? decodeRecord(r.record) : null;
  } catch (e) {
    return { error: String(e?.message || e).slice(0, 200) };
  }
}

/**
 * Puts the interface record of `module` (items, as interfaceRecord made them) on `line` in the store (POST /iface/put): a job's
 * branch at its push, with what its merge changes (`changed`: notify.mjs pushChanges; it becomes the module's current record
 * at its merge), or the current one where the store held none. Not recorded, the command fails.
 */
export function putRecord(ctx, cfg, { module, line = '', items, changed = null }) {
  const { url, product } = base(cfg);
  if (!url) return null;
  try {
    return (ctx.serviceCall || syncCall)(cfg, `/p/${product}/iface/put`, { method: 'POST', body: { module, line, record: encodeRecord(items), ...(changed ? { changed } : {}) } });
  } catch (e) {
    throw notRecorded(`the interface record of ${module}${line ? ` on ${line}` : ''}`, e);
  }
}
