// Interface records in the store (design part 2 §10, rule 6; notice/iface.mjs for what a record is; service/src/iface.mjs for
// how the store keeps them). A record is named by its module and `digest`, the content of the module's own files it was made
// from, and by the version that made it (`means_version` and the reader); the store answers one only where all three are the
// ones asked for. A record is a cache the tool can always work out again (PROCESS's ruling (3), 9 Dec 2026): one the store
// does not take, or cannot be asked for, is a printed note, never a failure of the command (decision 6 covers build facts).
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { loadConfig } from './config.mjs';
import { owner } from './notice/model.mjs';
import { decodeRecord, encodeRecord, meansVersion, recordReader } from './notice/iface.mjs';
import { base, serviceSend, serviceView } from './stateservice.mjs';
import { git, NO_TOKENS } from './util.mjs';

/** A record larger than this (its JSON) is not sent: one event takes at most 256 KB. */
export const IFACE_MAX = 200 * 1024;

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
 * The store's record of `module` made from `digest` by this tool's means version and reader, as items (decodeRecord), or
 * null where it holds none; { error } where the store could not be asked.
 */
export function readRecord(ctx, cfg, module, digest) {
  if (!base(cfg).url || !digest) return null;
  try {
    const r = serviceView(cfg, 'iface', { module, digest, means_version: meansVersion(), reader: recordReader() }, call(ctx));
    return r?.record ? decodeRecord(r.record) : null;
  } catch (e) {
    return { error: String(e?.message || e).slice(0, 200) };
  }
}

/**
 * Sends a record (items, as interfaceRecord made them, or `record` already written by encodeRecord) of `module` at `commit`,
 * its files' `digest`, to the store, where one is configured. Answers { sent, bytes } or { skipped: why }; prints a note where the store does not take it.
 */
export function sendRecord(ctx, cfg, { module, digest, commit, items = null, record: given = null }) {
  if (!base(cfg).url || !digest) return { skipped: 'no store' };
  const record = given ?? encodeRecord(items);
  const bytes = JSON.stringify(record).length;
  if (bytes > IFACE_MAX) {
    ctx.log(`note: the interface record of ${module} is ${bytes} bytes, more than the store keeps (${IFACE_MAX}); it is worked out from the code where it is needed`);
    return { skipped: 'too large', bytes };
  }
  const body = { module, digest, means_version: meansVersion(), reader: recordReader(), commit, bytes, record };
  const key = `iface.record:${module}:${sha(JSON.stringify([module, digest, body.means_version, body.reader, commit])).slice(0, 32)}`;
  try {
    serviceSend(cfg, { key, kind: 'iface.record', body }, call(ctx));
    return { sent: true, bytes };
  } catch (e) {
    ctx.log(`note: the store did not take the interface record of ${module} at ${commit.slice(0, 10)} (${String(e?.message || e).slice(0, 200)}); it is a cache, worked out again from the code where it is needed`);
    return { skipped: 'not taken', bytes };
  }
}
