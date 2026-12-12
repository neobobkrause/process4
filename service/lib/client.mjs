// The tool's side of the state service. Two forms: `connect` (async, fetch) and `connectSync` (the tool's commands are
// synchronous, as tool/lib/state.mjs and github.mjs are: each call runs a short child process). Both offer the views,
// `append` for events, and readRecords/writeRecord shaped like tool/lib/state.mjs's, so a command could keep its logic.
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const qs = (p) => { const e = Object.entries(p || {}).filter(([, v]) => v != null && v !== false); return e.length ? `?${new URLSearchParams(e.map(([k, v]) => [k, v === true ? 'on' : String(v)]))}` : ''; };
const lists = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Array.isArray(v) ? v.join(',') : v]));
const need = (o) => { for (const k of ['url', 'key', 'product']) if (!o[k]) throw new Error(`the state service needs ${k}`); return o; };

function api(call, product) {
  const views = {
    brief: (role, o = {}) => call('GET', `/p/${product}/brief${qs({ role, ...o })}`),
    next: (o = {}) => call('GET', `/p/${product}/next${qs(o)}`),
    owed: (session, o = {}) => call('GET', `/p/${product}/owed${qs({ session, ...o })}`),
    anomalies: (o = {}) => call('GET', `/p/${product}/anomalies${qs(o)}`),
    mergeQueue: (o = {}) => call('GET', `/p/${product}/merge-queue${qs(o)}`),
    buildStates: (o = {}) => call('GET', `/p/${product}/build-states${qs(o)}`),
    buildPlan: (o = {}) => call('GET', `/p/${product}/build-plan${qs(o)}`),
    ledger: (o = {}) => call('GET', `/p/${product}/ledger${qs(o)}`),
    depends: (module, o = {}) => call('GET', `/p/${product}/depends${qs({ module, ...o })}`),
    happened: (o = {}) => call('GET', `/p/${product}/happened${qs(o)}`),
    // PR 10: the versioning window's change-questions
    why: (module, o = {}) => call('GET', `/p/${product}/why${qs({ module, ...o })}`),
    moved: (o = {}) => call('GET', `/p/${product}/moved${qs(o)}`),
    told: (pr, o = {}) => call('GET', `/p/${product}/told${qs({ pr, ...o })}`),
    // Decision C: the targeted uses index — what is held; the rows naming providers ({ names, items?, kinds?, after? });
    // named modules' own rows ({ modules, after? }) or their uses files put together again ({ modules, whole: true })
    uses: () => call('GET', `/p/${product}/uses`),
    usesRows: (o = {}) => call('GET', `/p/${product}/uses/rows${qs(lists(o))}`),
    usesModule: (o = {}) => call('GET', `/p/${product}/uses/module${qs(lists(o))}`),
    // a notice's full reasons for one told module ({ pr, provider, module, after?, cap?, head? }), a merge's heads ({ pr }), or
    // the whole index in pages ({ all: true, after?, limit? }): noticereasons.mjs
    noticeReasons: (o = {}) => call('GET', `/p/${product}/notice/reasons${qs(o)}`),
    // one job's notices as the store counts them ({ pr }): noticereasons.mjs jobNoticesQuery
    jobNotices: (o = {}) => call('GET', `/p/${product}/job-notices${qs(o)}`),
    statuses: (o = {}) => call('GET', `/p/${product}/statuses${qs(o)}`),
    dashboard: (o = {}) => call('GET', `/p/${product}/dashboard${qs(o)}`),
    stats: ({ bytes = false } = {}) => call('GET', `/p/${product}/stats${bytes ? '?bytes=on' : ''}`),
    events: (o = {}) => call('GET', `/p/${product}/events${qs(o)}`),
  };
  return views;
}

const unwrap = (r) => { if (r.status >= 400) { const e = new Error(r.body?.error || `status ${r.status}`); e.status = r.status; e.body = r.body; throw e; } return r.body; };

export function connect(opts) {
  const { url, key, product, timeoutMs = 3000, fetchImpl = fetch, retries = 2 } = need(opts);
  const call = async (method, path, body) => {
    let last;
    for (let i = 0; i <= retries; i++) {
      try {
        const r = await fetchImpl(url + path, { method, headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(timeoutMs) });
        return unwrap({ status: r.status, body: await r.json() });
      } catch (e) { if (e.status) throw e; last = e; } // a refusal is final; a lost connection is tried again with the same key
    }
    throw last;
  };
  const views = api(call, product);
  const append = (kind, body, o = {}) => call('POST', `/p/${product}/events`, { key: o.key || `${product}:${randomUUID()}`, kind, body, actor: o.actor ?? null, ...(o.at ? { at: o.at } : {}), ...(o.base != null ? { base: o.base } : {}) });
  return {
    ...views, append,
    retireUses: (modules) => call('POST', `/p/${product}/uses/retire`, { modules }),
    readRecordVersions: async () => (await call('GET', `/p/${product}/records?versions=on`)).records,
    readRecords: async () => ({ records: Object.fromEntries(Object.entries(await call('GET', `/p/${product}/records`)).map(([k, data]) => [k, { data }])) }),
    // o.base: the record's seq as read (readRecordVersions); the write is refused (409, e.body.conflict) where it has moved on
    writeRecord: (k, data, words = '', o = {}) => append('record.put', { key: k, data, words }, o),
  };
}

const CHILD = fileURLToPath(new URL('./sync-call.mjs', import.meta.url));
export function connectSync(opts) {
  const { url, key, product, timeoutMs = 3000 } = need(opts);
  const call = (method, path, body) => {
    const p = spawnSync(process.execPath, [CHILD], { input: JSON.stringify({ url: url + path, key, method, body, timeoutMs }), encoding: 'utf8', timeout: timeoutMs + 2000 });
    if (p.status !== 0) throw new Error(`the state service did not answer: ${(p.stderr || p.error?.message || '').trim().slice(0, 300)}`);
    return unwrap(JSON.parse(p.stdout));
  };
  const views = api(call, product);
  const append = (kind, body, o = {}) => call('POST', `/p/${product}/events`, { key: o.key || `${product}:${randomUUID()}`, kind, body, actor: o.actor ?? null, ...(o.at ? { at: o.at } : {}), ...(o.base != null ? { base: o.base } : {}) });
  return {
    ...views, append,
    retireUses: (modules) => call('POST', `/p/${product}/uses/retire`, { modules }),
    readRecordVersions: () => call('GET', `/p/${product}/records?versions=on`).records,
    readRecords: () => ({ records: Object.fromEntries(Object.entries(call('GET', `/p/${product}/records`)).map(([k, data]) => [k, { data }])) }),
    // o.base: the record's seq as read (readRecordVersions); the write is refused (409, e.body.conflict) where it has moved on
    writeRecord: (k, data, words = '', o = {}) => append('record.put', { key: k, data, words }, o),
  };
}

export const fromEnv = (env = process.env) => connect({ url: env.P4_STATE_URL, key: env.P4_STATE_KEY, product: env.P4_PRODUCT });
