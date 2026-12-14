// A state service in memory for the uses tests: events folded by the service's own reducer, kept in an events table, and the
// targeted uses index kept by the service's own table code (service/src/usestable.mjs) over node:sqlite, so the follow-up the
// object makes to a uses event (a change set checked and made current by its own `uses.current`, the sets no longer kept
// retired to stubs) and the bounded rebuild of the tables run the very code the worker runs. /records, /uses, /uses/rows, /uses/module,
// /uses/retire, /uses/drop-unnamed, /iface and /notice/reasons are answered as the worker answers them, so the tool is tested against the real store semantics.
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { initial, apply, validate, keptUsesSets, usesTouched } from '../../service/src/reducer.mjs';
import { USES_CAPS, buildStates, usesIndex } from '../../service/src/views.mjs';
import {
  USES_FORM_VERSION, retirePlan, usesFollow, usesMeta, usesMetaAt, usesMetaSet, usesModuleQuery, usesRebuildStart, usesRebuildStep,
  usesRetireAll, usesRowsQuery, usesTableApply, usesTableReset, usesUnnamedStep,
} from '../../service/src/usestable.mjs';
import { ifaceQuery, ifaceRetire, ifaceSeqs } from '../../service/src/iface.mjs';
import { jobNoticesQuery, reasonsFollow, reasonsQuery, reasonsTouched } from '../../service/src/noticereasons.mjs';

const AT = '2026-12-06T00:00:00Z';
const hash = (kind, text) => createHash('sha256').update(JSON.stringify([kind, text, null])).digest('hex');

export function memoryStore({ product = 'proddy' } = {}) {
  const db = new DatabaseSync(':memory:');
  const q = (text, ...params) => db.prepare(text).all(...params);
  q(`CREATE TABLE events (seq INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT NOT NULL UNIQUE, at TEXT NOT NULL DEFAULT '${AT}', kind TEXT NOT NULL, actor TEXT, body TEXT NOT NULL, hash TEXT NOT NULL)`);
  usesTableReset(q);
  usesMetaSet(q, { form: USES_FORM_VERSION, seq: 0, rebuilding: false });
  const st = { s: initial(), rebuilding: false };
  const posted = []; const reads = []; const calls = [];
  // `answered`: the store says caps.notice_answered (it counts an open job's notices; GET /build-states, /job-notices): off by
  // default, so a test of the store form before it reads the store as civicsmith's runs today
  const o = { down: false, noUses: false, refuse: false, noCaps: false, noNarrow: false, answered: false };
  const fail = (status, msg) => { const e = new Error(`the state service answered ${status}: ${msg}`); e.status = status; throw e; };
  // as the worker's take/own: the fold, the tables (unless rebuilding), then a uses event's follow-up for each module it touches
  // (a set's part its own; a branch's merge or close, or a notify.done, every module with a set it changes)
  const take = (ev, plan = null) => {
    const touched = usesTouched(st.s, ev);
    const before = Object.fromEntries(touched.map((m) => [m, keptUsesSets(st.s, m)]));
    const records = ev.kind === 'iface.record' ? ifaceSeqs(st.s, ev.body.module) : null;
    const reasons = reasonsTouched(st.s, ev);
    apply(st.s, ev);
    if (records) ifaceRetire(q, st.s, ev.body.module, records);
    if (reasons) reasonsFollow(q, st.s, reasons);
    if (!st.rebuilding) { usesTableApply(q, st.s, ev, plan, touched); usesMetaAt(q, ev.seq); }
    if (ev.kind !== 'uses.current') for (const m of touched) usesFollow(q, st.s, m, before[m], { rebuilding: st.rebuilding, append: own });
  };
  function own(e, plan) {
    if (q('SELECT 1 AS x FROM events WHERE key = ?', e.key).length) return;
    const seq = q('INSERT INTO events (key, kind, actor, body, hash) VALUES (?, ?, ?, ?, ?) RETURNING seq', e.key, e.kind, e.actor, JSON.stringify(e.body), e.hash)[0].seq;
    take({ seq, at: AT, kind: e.kind, actor: e.actor, body: e.body }, plan);
  }
  // each record with its version, as the worker answers GET /records?versions=on
  const versions = () => { const out = {}; for (const e of events().filter((x) => x.kind === 'record.put')) { const b = JSON.parse(e.body); out[b.key] = { data: b.data, seq: e.seq, at: AT, by: null }; } return out; };
  const call = (_cfg, path, { method = 'GET', body } = {}) => {
    calls.push(`${method} ${path}`);
    if (o.down) { const e = new Error('the state service did not answer'); e.unreachable = true; throw e; }
    const url = new URL(`https://x${path}`);
    const route = url.pathname.replace(`/p/${product}`, '');
    const p = Object.fromEntries(url.searchParams);
    if (method === 'POST' && route === '/events') {
      if (o.refuse || o.refuseKinds?.includes(body.kind)) fail(400, `unknown kind ${body.kind}`);
      validate(body.kind, body.body);
      if (body.kind === 'uses.current') fail(403, 'uses.current is written by the object itself');
      const text = JSON.stringify(body.body);
      const h = hash(body.kind, text);
      const had = q('SELECT seq, hash FROM events WHERE key = ?', body.key)[0];
      if (had) {
        if (had.hash !== h) fail(409, `key ${body.key} was used for a different event`);
        return { seq: had.seq, duplicate: true };
      }
      // a record write naming the version it was made from (worker.js append): refused, nothing written, where it moved on
      if (body.kind === 'record.put' && body.base != null) {
        const cur = versions()[body.body.key]?.seq ?? 0;
        if (cur !== body.base) { const e = new Error(`the state service answered 409: the ${body.body.key} record changed since it was read`); e.status = 409; e.body = { conflict: true, record: body.body.key, base: body.base, seq: cur, at: cur ? AT : null, by: null }; throw e; }
      }
      const seq = q('INSERT INTO events (key, kind, actor, body, hash) VALUES (?, ?, NULL, ?, ?) RETURNING seq', body.key, body.kind, text, h)[0].seq;
      posted.push(body);
      take({ seq, at: AT, kind: body.kind, actor: null, body: body.body });
      return { seq, at: AT, duplicate: false };
    }
    // the records, as the worker keeps them: each record.put's value under its key, the newest standing
    if (method === 'GET' && route === '/records') {
      if (p.versions === 'on' && !o.noVersions) return { versions: 1, records: versions() };
      const out = {};
      for (const e of events().filter((x) => x.kind === 'record.put')) { const b = JSON.parse(e.body); out[b.key] = b.data; }
      return out;
    }
    // an interface record (service/src/iface.mjs), as the worker answers it
    if (method === 'GET' && route === '/iface') { reads.push(`${method} ${route}${url.search}`); if (o.noIface) fail(404, 'no GET /iface'); return ifaceQuery(q, st.s, p); }
    // a notice's full reasons (service/src/noticereasons.mjs), as the worker answers them
    if (method === 'GET' && route === '/notice/reasons') {
      reads.push(`${method} ${route}${url.search}`);
      if (o.noCaps || o.noReasons) fail(404, `no ${method} ${route}`);
      try { return reasonsQuery(q, st.s, p); } catch (e) { fail(e.status || 500, e.message); }
    }
    // the store's count of a job's notices and the build states with each module's open job, as the worker answers them
    // (only where `answered`: otherwise the store answers neither, as before)
    if (method === 'GET' && route === '/job-notices' && o.answered) { reads.push(`${method} ${route}${url.search}`); try { return jobNoticesQuery(st.s, p); } catch (e) { fail(e.status || 500, e.message); } }
    if (method === 'GET' && route === '/build-states' && o.answered) { reads.push(`${method} ${route}${url.search}`); return buildStates(st.s, { openJob: p.open_job === 'on' }); }
    if (route.startsWith('/uses')) {
      reads.push(`${method} ${route}${url.search}`);
      if (o.noUses) fail(404, `no ${method} ${route}`);
      // `noCaps`: a store from before a branch's sets (its index says no caps)
      if (method === 'GET' && route === '/uses') {
        const idx = st.rebuilding ? { seq: st.s.seq, modules: {}, pending: {}, migrated: st.s.uses_migrated ?? null, caps: { ...USES_CAPS }, rebuilding: { at: usesMeta(q).seq } } : usesIndex(st.s);
        if (o.noCaps) { const { caps, branch, past, stale, ...old } = idx; return old; }
        if (!o.answered) { const { notice_answered: _a, ...caps } = idx.caps; idx.caps = caps; }
        // `noReasons`: a store from before a notice's reasons (its caps do not say notice_reasons): notify writes them on GitHub
        if (o.noReasons) { const { notice_reasons: _n, ...caps } = idx.caps; return { ...idx, caps }; }
        // `noNarrow`: a store from before the narrow rows question (its caps do not say narrow_rows; it reads no `under`, `hands` or `cap`)
        if (o.noNarrow) { const { narrow_rows: _r, ...caps } = idx.caps; return { ...idx, caps }; }
        return idx;
      }
      if (method === 'GET' && st.rebuilding) fail(503, 'the uses index is rebuilding; read the uses files');
      if (method === 'GET' && route === '/uses/rows') {
        if (o.noNarrow) { const { under: _u, hands: _h, cap: _c, ...old } = p; return usesRowsQuery(q, st.s, old); }
        try { return usesRowsQuery(q, st.s, p); } catch (e) { if (e.status) fail(e.status, e.message); throw e; }
      }
      if (method === 'GET' && route === '/uses/module') return usesModuleQuery(q, st.s, { ...p, whole: p.whole === 'on', ids: p.ids === 'on' });
      if (method === 'POST' && route === '/uses/retire') {
        const plan = retirePlan(st.s, q("SELECT seq, body FROM events WHERE kind = 'uses.projected' ORDER BY seq"), body.modules);
        if (plan.refused.length === body.modules.length) fail(409, 'no complete set of uses rows is held');
        for (const u of plan.updates) q('UPDATE events SET body = ? WHERE seq = ?', u.body, u.seq);
        const sets = { retired: 0, bytes: 0 };
        for (const m of body.modules) { const r = usesRetireAll(q, st.s, m); sets.retired += r.retired; sets.bytes += r.bytes; }
        const { updates, ...answer } = plan;
        return { ...answer, sets };
      }
      // (the worker takes a step a request and the rest by its alarm; here, a step a request)
      if (method === 'POST' && route === '/uses/drop-unnamed') { const r = usesUnnamedStep(q, st.s); return { dropping: !r.done, ...r }; }
    }
    throw new Error(`fake service: no ${method} ${path}`);
  };
  const events = () => q('SELECT seq, key, kind, actor, body FROM events ORDER BY seq');
  // the fold and the tables rebuilt from the log in one go, as the v15 worker's refold did
  const refold = () => {
    st.s = initial(); usesTableReset(q);
    for (const e of events()) { const ev = { seq: e.seq, at: AT, kind: e.kind, actor: e.actor, body: JSON.parse(e.body) }; const touched = usesTouched(st.s, ev); apply(st.s, ev); usesTableApply(q, st.s, ev, null, touched); }
  };
  // a reducer version change: the fold alone, the tables left as they stand
  const refoldFold = () => { st.s = initial(); for (const e of events()) apply(st.s, { seq: e.seq, at: AT, kind: e.kind, actor: e.actor, body: JSON.parse(e.body) }); };
  // a form change (or /admin/rebuild): the tables rebuilt in bounded steps; `step()` takes one, as a request or alarm does
  const rebuild = () => { usesRebuildStart(q, events().at(-1)?.seq ?? 0); st.rebuilding = true; };
  const step = (budget) => {
    const r = usesRebuildStep(q, budget);
    if (r.done && st.rebuilding) {
      st.rebuilding = false;
      for (const m of new Set(Object.values(st.s.uses_pending || {}).filter((x) => x.ready).map((x) => x.module))) usesFollow(q, st.s, m, keptUsesSets(st.s, m), { append: own });
    }
    return r;
  };
  const tables = () => ({
    rows: q('SELECT module, sid, slice, kind, data FROM uses_rows ORDER BY id'),
    names: q('SELECT n.module, n.sid, n.name, n.item, r.data FROM uses_names n JOIN uses_rows r ON r.id = n.row ORDER BY n.row, n.name'),
    heads: q('SELECT module, sid, head FROM uses_heads ORDER BY module, sid'),
    current: q('SELECT module, sid FROM uses_current ORDER BY module'),
    gone: q('SELECT module, sid, slice, rid FROM uses_gone ORDER BY rowid'),
  });
  return { call, posted, reads, calls, o, q, refold, refoldFold, rebuild, step, tables, get log() { return events(); }, get s() { return st.s; }, get rebuilding() { return st.rebuilding; } };
}
