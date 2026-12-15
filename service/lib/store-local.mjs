// Starts the store (src/store-worker.js) locally on workerd through Miniflare: no Cloudflare account, no network beyond
// localhost. `extra`: files written beside a copy of src/ (path relative to src -> text), for a test that stands in for a
// module another builder has not yet written; without it src/ runs as it is.
import { Miniflare } from 'miniflare';
import { createHash, randomBytes } from 'node:crypto';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const hash = (k) => createHash('sha256').update(k).digest('hex');

export async function startStore({ persist = false, port = 0, extra = null } = {}) {
  const keys = { writer: `w-${randomBytes(16).toString('hex')}`, reader: `r-${randomBytes(16).toString('hex')}` };
  let dir = here('../src');
  let tmp = null;
  if (extra) {
    tmp = mkdtempSync(join(tmpdir(), 'p4-store-'));
    cpSync(dir, tmp, { recursive: true });
    for (const [p, text] of Object.entries(extra)) writeFileSync(join(tmp, p), text);
    dir = tmp;
  }
  const mf = new Miniflare({
    modules: true,
    scriptPath: `${dir}/store-worker.js`,
    modulesRoot: dir,
    modulesRules: [{ type: 'ESModule', include: ['**/*.mjs', '**/*.js'] }],
    compatibilityDate: '2025-09-01',
    durableObjects: { P4STORE: { className: 'P4Store', useSQLite: true } },
    durableObjectsPersist: persist || false,
    bindings: { KEYS: JSON.stringify(Object.fromEntries(Object.entries(keys).map(([role, k]) => [hash(k), role]))) },
    port,
  });
  const url = (await mf.ready).toString().replace(/\/$/, '');
  const call = async (method, product, path, body, key = keys.writer) => {
    const r = await fetch(`${url}/p/${product}${path}`, { method, headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  return {
    mf, url, keys,
    /** POST a write: the answer's body, or a thrown error carrying status and body where refused. */
    post: async (product, path, body) => { const r = await call('POST', product, path, body); if (r.status >= 400) { const e = new Error(r.body.error); e.status = r.status; e.body = r.body; throw e; } return r.body; },
    /** GET a read with a query object. */
    get: async (product, path, query = {}) => { const qs = new URLSearchParams(Object.entries(query).filter(([, v]) => v != null)); const r = await call('GET', product, `${path}${qs.size ? `?${qs}` : ''}`, undefined, keys.reader); if (r.status >= 400) { const e = new Error(r.body.error); e.status = r.status; e.body = r.body; throw e; } return r.body; },
    call,
    stop: async () => { await mf.dispose(); if (tmp) rmSync(tmp, { recursive: true, force: true }); },
  };
}

// ---- a small product for tests: modules a, b, c, d in that order; b calls a's `quote`; c reads member `find` of a's kind
// `Rooms`; d reads a's files by path. Rows made by the shared row form (src/store/rows.mjs). ----
import { ifaceRows, useRows } from '../src/store/rows.mjs';

export const USES = {
  a: { uses: [] },
  b: { uses: [{ provider: 'a', item: 'quote', type: 'call', where: ['b/x.ts:1'] }] },
  c: { uses: [{ provider: 'a', item: 'Rooms', type: 'type named', value: 'member', member: 'find', itemKind: 'kind', where: ['c/x.ts:2'] }] },
  d: { uses: [], outside: [{ rule: 'S5', mayRefer: ['a'], where: ['d/x.ts:3'] }] },
};
export const IFACE_A = {
  quote: { kind: 'function', accepts: { k: 'str' }, handsBack: { k: 'num' } },
  Rooms: { kind: 'kind', handsBack: { k: 'obj', props: { find: { k: 'fn' }, size: { k: 'num' } } } },
};
export const usesOf = (m, data = USES[m]) => useRows(m, data);
export const ifaceOf = (m, rec) => ifaceRows(m, rec);

/**
 * Fills `product` (POST /fill/rows then POST /fill) with the four modules, converted, the commit 'c0', and `over` merged
 * into the last request; then settles every module (the full round's notices checked and passed by one check session) unless
 * `settle` is false.
 */
export async function fillSmall(s, product, over = {}, { settle = true } = {}) {
  for (const m of ['a', 'b', 'c', 'd']) {
    await s.post(product, '/fill/rows', { module: m, uses: { put: usesOf(m) }, interface: { put: m === 'a' ? ifaceOf('a', IFACE_A) : [] } });
  }
  const out = await s.post(product, '/fill', { commit: 'c0', modules: ['a', 'b', 'c', 'd'].map((name, place) => ({ name, place, converted: true })), round: { tranche: 't1', number: 1 }, ...over });
  if (settle) await settleAll(s, product);
  return out;
}

/** One check session takes and passes every module whose only work is notices, until the store answers none. */
export async function settleAll(s, product, session = 'settler') {
  await s.post(product, '/session', { id: session, role: 'check' });
  for (let i = 0; i < 100; i++) {
    const t = await s.post(product, '/check/take', { session });
    if (!t.module) return;
    await s.post(product, '/check/result', { session, module: t.module, pass: true, rows: t.rows.map(({ provider, item, part, count }) => ({ provider, item, part, count })) });
  }
  throw new Error('settleAll did not end');
}
