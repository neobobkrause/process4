// A state service in memory for the uses tests: messages taken by the service's own reducer (a message the state holds
// already is a duplicate: reducer.mjs repeated), and the uses rows kept by the service's own table code (service/src/
// useskeys.mjs) over node:sqlite, so a push's rows, a merge and a close run the very code the worker runs. /records, /uses,
// /uses/of, /uses/users, /uses/put, /uses/merge, /uses/close and /iface are answered as the worker answers them, so the tool is
// tested against the real store semantics. `log` is the messages taken, kept for the tests' eyes (the object keeps none).
import { DatabaseSync } from 'node:sqlite';
import { initial, apply, repeated, validate } from '../../service/src/reducer.mjs';
import { USES_CAPS, buildStates } from '../../service/src/views.mjs';
import { useTablesInit, usesClose, usesHeld, usesMerge, usesOf, usesPut, usesUsers } from '../../service/src/useskeys.mjs';
import { IFACE_RECORDS, ifaceQuery, ifaceTake } from '../../service/src/iface.mjs';
import { jobNoticesQuery } from '../../service/src/noticereasons.mjs';

const AT = '2026-12-06T00:00:00Z';

export function memoryStore({ product = 'proddy' } = {}) {
  const db = new DatabaseSync(':memory:');
  const q = (text, ...params) => db.prepare(text).all(...params);
  useTablesInit(q); q(IFACE_RECORDS);
  q('CREATE TABLE records (key TEXT PRIMARY KEY, data TEXT, seq INTEGER)');
  const st = { s: initial() };
  const taken = [];
  const posted = []; const reads = []; const calls = []; const sent = [];
  // `answered`: the store says caps.notice_answered (it counts an open job's notices; GET /build-states, /job-notices): off by
  // default, so a test of the store form before it reads the store as civicsmith's runs today
  const o = { down: false, noUses: false, refuse: false, answered: false };
  const fail = (status, msg) => { const e = new Error(`the state service answered ${status}: ${msg}`); e.status = status; throw e; };
  // as the worker's take: the fold, and an interface record into its table
  const take = (ev) => {
    apply(st.s, ev);
    taken.push({ seq: ev.seq, key: ev.key, kind: ev.kind, actor: ev.actor, body: JSON.stringify(ev.body) });
    if (ev.kind === 'iface.record') ifaceTake(q, st.s, ev.body);
  };
  // each record with its version, as the worker answers GET /records?versions=on
  const versions = () => Object.fromEntries(q('SELECT key, data, seq FROM records').map((r) => [r.key, { data: JSON.parse(r.data), seq: r.seq, at: AT, by: null }]));
  const call = (_cfg, path, { method = 'GET', body } = {}) => {
    calls.push(`${method} ${path}`);
    if (o.down) { const e = new Error('the state service did not answer'); e.unreachable = true; throw e; }
    const url = new URL(`https://x${path}`);
    const route = url.pathname.replace(`/p/${product}`, '');
    const p = Object.fromEntries(url.searchParams);
    if (method === 'POST' && route === '/events') {
      if (o.refuse || o.refuseKinds?.includes(body.kind)) fail(400, `unknown kind ${body.kind}`);
      validate(body.kind, body.body);
      sent.push(body);
      const rec = body.kind === 'record.put' ? q('SELECT data, seq FROM records WHERE key = ?', body.body.key)[0] : null;
      if (repeated(st.s, { key: body.key, kind: body.kind, actor: null, body: body.body }, { record: rec?.data })) {
        if (body.kind === 'iface.record') ifaceTake(q, st.s, body.body);
        return { seq: rec ? rec.seq : st.s.seq, duplicate: true };
      }
      // a record write naming the version it was made from (worker.js append): refused, nothing written, where it moved on
      if (body.kind === 'record.put' && body.base != null) {
        const cur = versions()[body.body.key]?.seq ?? 0;
        if (cur !== body.base) { const e = new Error(`the state service answered 409: the ${body.body.key} record changed since it was read`); e.status = 409; e.body = { conflict: true, record: body.body.key, base: body.base, seq: cur, at: cur ? AT : null, by: null }; throw e; }
      }
      const seq = st.s.seq + 1;
      posted.push(body);
      take({ seq, key: body.key, at: AT, kind: body.kind, actor: null, body: body.body });
      if (body.kind === 'record.put') q('INSERT INTO records (key, data, seq) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET data = excluded.data, seq = excluded.seq', body.body.key, JSON.stringify(body.body.data ?? null), seq);
      return { seq, at: AT, duplicate: false };
    }
    // the records, as the worker keeps them: each record.put's value under its key, the newest standing
    if (method === 'GET' && route === '/records') {
      if (p.versions === 'on' && !o.noVersions) return { versions: 1, records: versions() };
      return Object.fromEntries(q('SELECT key, data FROM records').map((r) => [r.key, JSON.parse(r.data)]));
    }
    // an interface record (service/src/iface.mjs), as the worker answers it
    if (method === 'GET' && route === '/iface') { reads.push(`${method} ${route}${url.search}`); if (o.noIface) fail(404, 'no GET /iface'); return ifaceQuery(q, st.s, p); }
    // the store's count of a job's notices and the build states with each module's open job, as the worker answers them
    // (only where `answered`: otherwise the store answers neither, as before)
    if (method === 'GET' && route === '/job-notices' && o.answered) { reads.push(`${method} ${route}${url.search}`); try { return jobNoticesQuery(st.s, p); } catch (e) { fail(e.status || 500, e.message); } }
    if (method === 'GET' && route === '/build-states' && o.answered) { reads.push(`${method} ${route}${url.search}`); return buildStates(st.s, { openJob: p.open_job === 'on' }); }
    if (route.startsWith('/uses')) {
      reads.push(`${method} ${route}${url.search}`);
      if (o.noUses) fail(404, `no ${method} ${route}`);
      const answer = (fn) => { try { return fn(); } catch (e) { if (e.status) fail(e.status, e.message); throw e; } };
      if (method === 'GET' && route === '/uses') {
        const h = usesHeld(q);
        const caps = { ...USES_CAPS };
        if (!o.answered) delete caps.notice_answered;
        // `noCaps`: a store from before store mode (its index says no caps)
        if (o.noCaps) return { seq: st.s.seq, modules: {}, migrated: st.s.uses_migrated ?? null };
        return { seq: st.s.seq, form: 'rows', modules: Object.fromEntries(Object.entries(h.modules).map(([m, n]) => [m, { set: 'rows', complete: true, rows: n }])), lines: h.lines, migrated: st.s.uses_migrated ?? null, caps };
      }
      if (method === 'GET' && route === '/uses/of') return answer(() => usesOf(q, { ...p, keys: p.keys === 'on' }));
      if (method === 'GET' && route === '/uses/users') return answer(() => usesUsers(q, p));
      if (method === 'POST' && route === '/uses/put') { posted.push({ route, body }); return answer(() => usesPut(q, body)); }
      if (method === 'POST' && route === '/uses/merge') { posted.push({ route, body }); return answer(() => usesMerge(q, body)); }
      if (method === 'POST' && route === '/uses/close') { posted.push({ route, body }); return answer(() => usesClose(q, body)); }
    }
    throw new Error(`fake service: no ${method} ${path}`);
  };
  const tables = () => ({
    rows: q('SELECT module, line, key, kind, data FROM use_rows ORDER BY module, line, key').map((r) => ({ ...r, data: r.data == null ? null : JSON.parse(r.data) })),
    names: q('SELECT name, item, module, key FROM use_names ORDER BY name, item, module, key'),
    held: q('SELECT line, module, n FROM use_held ORDER BY line, module'),
  });
  return { call, posted, sent, reads, calls, o, q, tables, get log() { return taken; }, get s() { return st.s; } };
}
