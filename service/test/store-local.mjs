// Starts the store (src/store-worker.js) locally on workerd through Miniflare: no Cloudflare account, no network beyond
// localhost.
import { Miniflare } from 'miniflare';
import { createHash, randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const hash = (k) => createHash('sha256').update(k).digest('hex');

export async function startStore({ persist = false, port = 0 } = {}) {
  const keys = { writer: `w-${randomBytes(16).toString('hex')}`, reader: `r-${randomBytes(16).toString('hex')}` };
  const dir = here('../src');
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
    stop: async () => { await mf.dispose(); },
  };
}
