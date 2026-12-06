// A state service in memory for the uses tests: events folded by the service's own reducer, the targeted uses index kept by the
// service's own table code (service/src/usestable.mjs) over node:sqlite, and /uses, /uses/rows, /uses/module and
// /uses/retire answered as the worker answers them, so the tool is tested against the real store semantics.
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { initial, apply, validate } from '../../service/src/reducer.mjs';
import { usesIndex } from '../../service/src/views.mjs';
import { retirePlan, usesModuleQuery, usesRowsQuery, usesTableApply, usesTableReset } from '../../service/src/usestable.mjs';

const AT = '2026-12-06T00:00:00Z';
const hash = (kind, text) => createHash('sha256').update(JSON.stringify([kind, text, null])).digest('hex');

export function memoryStore({ product = 'proddy' } = {}) {
  const db = new DatabaseSync(':memory:');
  const q = (text, ...params) => db.prepare(text).all(...params);
  usesTableReset(q);
  const st = { s: initial() };
  const log = []; // { seq, key, kind, body (text), hash }
  const keys = new Map();
  const posted = []; const reads = []; const calls = [];
  const o = { down: false, noUses: false, refuse: false };
  const fail = (status, msg) => { const e = new Error(`the state service answered ${status}: ${msg}`); e.status = status; throw e; };
  const call = (_cfg, path, { method = 'GET', body } = {}) => {
    calls.push(`${method} ${path}`);
    if (o.down) { const e = new Error('the state service did not answer'); e.unreachable = true; throw e; }
    const url = new URL(`https://x${path}`);
    const route = url.pathname.replace(`/p/${product}`, '');
    const p = Object.fromEntries(url.searchParams);
    if (method === 'POST' && route === '/events') {
      if (o.refuse) fail(400, `unknown kind ${body.kind}`);
      validate(body.kind, body.body);
      const text = JSON.stringify(body.body);
      const h = hash(body.kind, text);
      if (keys.has(body.key)) {
        const had = keys.get(body.key);
        if (had.hash !== h) fail(409, `key ${body.key} was used for a different event`);
        return { seq: had.seq, duplicate: true };
      }
      const seq = log.length + 1;
      const e = { seq, key: body.key, kind: body.kind, body: text, hash: h };
      log.push(e); keys.set(body.key, e); posted.push(body);
      const ev = { seq, at: AT, kind: body.kind, actor: null, body: body.body };
      apply(st.s, ev); usesTableApply(q, st.s, ev);
      return { seq, at: AT, duplicate: false };
    }
    if (route.startsWith('/uses')) {
      reads.push(`${method} ${route}${url.search}`);
      if (o.noUses) fail(404, `no ${method} ${route}`);
      if (method === 'GET' && route === '/uses') return usesIndex(st.s);
      if (method === 'GET' && route === '/uses/rows') return usesRowsQuery(q, st.s, p);
      if (method === 'GET' && route === '/uses/module') return usesModuleQuery(q, st.s, { ...p, whole: p.whole === 'on' });
      if (method === 'POST' && route === '/uses/retire') {
        const plan = retirePlan(st.s, log.filter((e) => e.kind === 'uses.projected'), body.modules);
        if (plan.refused.length === body.modules.length) fail(409, 'no complete set of uses rows is held');
        for (const u of plan.updates) log[u.seq - 1].body = u.body;
        const { updates, ...answer } = plan;
        return answer;
      }
    }
    throw new Error(`fake service: no ${method} ${path}`);
  };
  // the fold and the tables rebuilt from the log, as the worker's refold does
  const refold = () => {
    st.s = initial(); usesTableReset(q);
    for (const e of log) { const ev = { seq: e.seq, at: AT, kind: e.kind, actor: null, body: JSON.parse(e.body) }; apply(st.s, ev); usesTableApply(q, st.s, ev); }
  };
  const tables = () => ({
    rows: q('SELECT module, sid, slice, kind, data FROM uses_rows ORDER BY id'),
    names: q('SELECT n.module, n.sid, n.name, n.item, r.data FROM uses_names n JOIN uses_rows r ON r.id = n.row ORDER BY n.row, n.name'),
    heads: q('SELECT module, sid, head FROM uses_heads ORDER BY module, sid'),
    current: q('SELECT module, sid FROM uses_current ORDER BY module'),
  });
  return { call, posted, reads, calls, log, o, q, refold, tables, get s() { return st.s; } };
}
