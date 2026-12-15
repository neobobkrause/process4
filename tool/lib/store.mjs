// The tool's client for a product's store (service/STORE-API.md; the store and notice design of 14 December 2026,
// process/research/to-the-rule-14dec/design-iteration-3.md). The tool is the only reader and writer of the store
// (requirement 31). One synchronous request for each call, through the service's own one-call child, as the tool's
// commands are synchronous. A command whose read or write the store does not complete fails (requirement 32): when the
// store is down the failure says so and the same command is run again once it answers (a repeat is known by the row it
// would change, requirement 33); when the store refuses, the failure carries its status and its answer.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { CONFIG_FILE, loadConfig } from './config.mjs';
import { Fail, fail } from './util.mjs';

const CHILD = fileURLToPath(new URL('../../service/lib/sync-call.mjs', import.meta.url));
// The most of one answer the tool reads; a merge's request and a module's rows are far below it.
const ANSWER_MAX = 1 << 28;

/** The store's address and the product's name, from process.json (`state.url`, `state.product`) or the environment. */
export function storeOf(cfg) {
  const url = cfg?.state?.url || process.env.P4_STATE_URL || null;
  const product = cfg?.state?.product || process.env.P4_PRODUCT || null;
  if (!url || !product) fail('no store is configured: name state.url and state.product in process.json');
  return { url: url.replace(/\/$/, ''), product };
}

const query = (q) => {
  const pairs = Object.entries(q || {}).filter(([, v]) => v !== undefined && v !== null && v !== '');
  return pairs.length ? `?${pairs.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&')}` : '';
};

// The bearer key is the environment's; on a session the proxy injects the real one for the store's host, so the
// placeholder is correct. Node's fetch ignores HTTPS_PROXY unless NODE_USE_ENV_PROXY=1, so the child is given it.
function request(cfg, method, route, { q, body, timeoutMs = 30000, transport } = {}) {
  const { url, product } = storeOf(cfg);
  const path = `/p/${product}${route}${query(q)}`;
  if (transport) return transport({ method, path, body });
  const p = spawnSync(process.execPath, [CHILD], {
    input: JSON.stringify({ url: url + path, key: process.env.P4_STATE_KEY || 'x', method, body, timeoutMs }),
    encoding: 'utf8', timeout: timeoutMs + 2000, maxBuffer: ANSWER_MAX,
    env: { ...process.env, NODE_USE_ENV_PROXY: '1', NODE_NO_WARNINGS: '1' },
  });
  let out = null;
  if (p.status === 0) { try { out = JSON.parse(p.stdout); } catch { out = null; } }
  if (!out || out.status >= 500 || out.status === 429) {
    const e = new Fail(`the store did not answer ${method} ${route}${out ? ` (${out.status})` : ''}; work pauses until it is back: run the same command again then`);
    e.unreachable = true;
    throw e;
  }
  if (out.status >= 400) {
    const e = new Fail(`the store refused ${method} ${route}: ${out.body?.error || out.status}`);
    e.status = out.status;
    e.body = out.body;
    throw e;
  }
  return out.body;
}

/**
 * The store of the product `cfg` names. `get(route, query)` reads; `post(route, body)` writes. `transport`, in tests,
 * answers a request in place of the child: ({ method, path, body }) => the answer's body, or a thrown Fail.
 */
export function store(cfg, { transport } = {}) {
  return {
    get: (route, q, opts = {}) => request(cfg, 'GET', route, { q, transport, ...opts }),
    post: (route, body, opts = {}) => request(cfg, 'POST', route, { body, transport, ...opts }),
  };
}

/**
 * The store of the product a command runs in: its process.json's, through the test's transport where one is given
 * (ctx.storeTransport). Fails plainly where the repository has no process.json or names no store.
 */
export function storeFor(ctx) {
  const cfg = loadConfig(ctx.root) || fail(`no store is configured: this repository has no ${CONFIG_FILE}`);
  storeOf(cfg);
  return store(cfg, { transport: ctx.storeTransport });
}
