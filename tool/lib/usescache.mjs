// A cache on this machine of what notify reads of the store's uses sets on every run whatever the merge (process/research/
// notify-algorithm-12dec.md, change B): of each module's set, its places outside the standard that name no one module (`*`,
// `^`, or no mayRefer) — on civicsmith 81 MB over 39 requests a run, though a merge replaces one module's set.
// What makes it safe:
// - an entry is kept under its module and its set's id, and a set's id names one content for ever (usesstore.mjs: the id is a
//   hash of the module, the commit, the reader, the header and every slice's hash; a change against a base names the base and
//   the digest of the rows it must come to), so an entry can be out of date in no way but by naming a set that is no longer
//   current: which set is current is read from the store on every run (GET /uses), never from here;
// - an entry is the store's own rows of that set ({ k, i, v, … } as it answers them), kept whole or not at all: it is written
//   under a name of its own and renamed into place, and read back only where its text has the digest written with it, so a
//   file cut short, changed or half written is no entry (a miss: the store is asked, and the entry written again);
// - two commands on one machine (a notify and a `notify --sweep`) write under different names and rename; whichever is last
//   leaves the same content, as both hold the same set's rows.
// It stands beside the tool's other files of this machine (the pacer's: pace.mjs PACE_FILE), one folder a product, bounded:
// a module's entries of other sets go when a new one is written, and beyond USES_CACHE_MAX bytes the entries read longest ago.
// `P4_USES_CACHE=off` reads and writes none. A command whose store is a transport handed to it (a test's) keeps none unless it
// names a folder (ctx.usesCacheDir): what such a store holds is not the product's.
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { PACE_FILE } from './pace.mjs';
import { base } from './stateservice.mjs';
import { rowNames } from '../../service/src/usesrows.mjs';

/** The most bytes a product's entries take on this machine (P4_USES_CACHE_MB to change it). */
export const USES_CACHE_MAX = 512 * 1024 * 1024;
const FORM = 1;
const NAME = /^[a-z0-9][a-z0-9-]*$/;
const SET = /^[0-9a-f]{8,64}$/;
const STRAY_MS = 3600000; // a name of its own left by a command that died: gone after an hour

const sha = (text) => createHash('sha256').update(text).digest('hex');

/** Whether a row is a place outside the standard that names no one module (`*`, `^`, or no mayRefer): what an entry holds. */
export const anyPlace = (row) => row?.k === 'outside' && rowNames(row).some((n) => n.name === '*' || n.name === '^');

/**
 * The cache of one product's sets on this machine, or null where none is kept (see above). `get(module, set)`: the entry's
 * rows, or null (a miss: none, or one that does not read back as written, which is taken away). `put(module, set, rows)`:
 * written whole, the module's entries of other sets taken away, then the bound kept; a write that fails is nothing. `said`
 * counts what happened ({ hits, misses, written }).
 */
export function usesCache(ctx, cfg) {
  if (process.env.P4_USES_CACHE === 'off' || ctx.usesCache === false) return null;
  if (ctx.serviceCall && !ctx.usesCacheDir) return null;
  let product;
  try { product = base(cfg).product; } catch { return null; }
  if (!ctx.usesCacheDir && (!product || !NAME.test(String(product)))) return null;
  const dir = ctx.usesCacheDir || join(dirname(ctx.paceFile || PACE_FILE), 'p4-uses-cache', String(product));
  const most = Number(process.env.P4_USES_CACHE_MB) > 0 ? Number(process.env.P4_USES_CACHE_MB) * 1024 * 1024 : (ctx.usesCacheMax ?? USES_CACHE_MAX);
  const ok = (module, set) => NAME.test(String(module)) && SET.test(String(set));
  const file = (module, set) => join(dir, `${module}.${set}.json`);
  const said = { hits: 0, misses: 0, written: 0 };

  function get(module, set) {
    if (!ok(module, set)) { said.misses += 1; return null; }
    const f = file(module, set);
    let rows = null;
    try {
      const text = readFileSync(f, 'utf8');
      const nl = text.indexOf('\n');
      const head = JSON.parse(text.slice(0, nl));
      const body = text.slice(nl + 1);
      if (nl > 0 && head.form === FORM && head.module === module && head.set === set && head.sha256 === sha(body)) {
        const got = JSON.parse(body);
        if (Array.isArray(got) && got.length === head.rows) rows = got;
      }
      // (a file that is there and does not read back as written: taken away, so the next write stands alone)
      if (!rows) rmSync(f, { force: true });
    } catch (e) {
      if (e?.code !== 'ENOENT') { try { rmSync(f, { force: true }); } catch { /* left: it reads as a miss again */ } }
    }
    if (!rows) { said.misses += 1; return null; }
    said.hits += 1;
    try { const now = new Date(); utimesSync(f, now, now); } catch { /* only the order of leaving */ }
    return rows;
  }

  function put(module, set, rows) {
    if (!ok(module, set)) return;
    try {
      mkdirSync(dir, { recursive: true });
      const body = JSON.stringify(rows);
      const own = join(dir, `${module}.${set}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`);
      writeFileSync(own, `${JSON.stringify({ form: FORM, module, set, rows: rows.length, sha256: sha(body) })}\n${body}`);
      renameSync(own, file(module, set));
      said.written += 1;
      bound(module, set);
    } catch { /* nothing kept: the store is asked again next time */ }
  }

  // the module's entries of other sets taken away (a set once replaced is not current again), strays, then the oldest read
  function bound(module, set) {
    const now = Date.now();
    const kept = [];
    for (const name of readdirSync(dir)) {
      const f = join(dir, name);
      let st;
      try { st = statSync(f); } catch { continue; }
      if (name.endsWith('.tmp')) { if (now - st.mtimeMs > STRAY_MS) rmSync(f, { force: true }); continue; }
      if (name.startsWith(`${module}.`) && name.endsWith('.json') && name !== `${module}.${set}.json` && name.split('.').length === 3) { rmSync(f, { force: true }); continue; }
      kept.push({ f, size: st.size, at: st.mtimeMs });
    }
    let total = kept.reduce((n, x) => n + x.size, 0);
    for (const x of kept.sort((a, b) => a.at - b.at)) {
      if (total <= most) break;
      rmSync(x.f, { force: true });
      total -= x.size;
    }
  }

  return { dir, get, put, said };
}
