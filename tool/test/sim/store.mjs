// The simulator's state store: the routes the tool calls (stateservice.mjs: `ctx.serviceCall(cfg, path, {method, body})`)
// answered as the Worker answers them (service/src/worker.js), over node:sqlite, with the service's own fold (reducer.mjs
// initial, apply, validate) and its own views (views.mjs, history.mjs, usestable.mjs). Two things the Worker has that a test
// needs to steer: the clock the store stamps each event's `at` from (the Worker's own clock, design part 3 section 3), and an
// outage switch — unreachable, a 5xx or a 429 — answered as syncCall turns each into what the tool sees: an "unreachable"
// failure for all three (the second audit of 7 Dec, finding 8), a plain failure for any other refusal. Built on the pattern of
// usesservice.mjs's memoryStore (an events table keyed by key and hash; 409 on the same key with a different body).
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { initial, apply, validate } from '../../../service/src/reducer.mjs';
import {
  anomalies, brief, buildPlan, buildStates, dashboard, depends, happened, ledger, mergeQueue, next, owed, rolesFromRecord, statuses, usesIndex,
} from '../../../service/src/views.mjs';
import { moved, told, why } from '../../../service/src/history.mjs';
import { USES_KINDS, usesFollow, usesModuleQuery, usesRowsQuery, usesTableApply, usesTableInit } from '../../../service/src/usestable.mjs';
import { NOTICE_TEXT, jobNoticesQuery, reasonsFollow, reasonsQuery, reasonsTake, reasonsTouched } from '../../../service/src/noticereasons.mjs';
import { Fail } from '../../lib/util.mjs';

const sha256 = (t) => createHash('sha256').update(t).digest('hex');

// What syncCall makes of each answer (stateservice.mjs): "did not answer", a 5xx and a 429 are unreachable (the command's fact
// is not recorded, and it fails: decision 6); any other 4xx is a plain failure.
function answered(status, error, more = {}) {
  const e = new Fail(`the state service answered ${status}${error ? `: ${error}` : ''}${status >= 500 || status === 429 ? '; try again later' : ''}`);
  if (status >= 500 || status === 429) e.unreachable = true;
  e.status = status;
  e.body = { error, ...more };
  return e;
}
function noAnswer() {
  const e = new Fail('the state service did not answer: simulated outage');
  e.unreachable = true;
  return e;
}

/**
 * A store for one product. `clock` is the simulator's (makeClock); `o.outage` is null (up), 'down' (no answer), '5xx',
 * '429', or 'write5xx' (reads answered, every write a 500: the Worker's "not recorded"). `calls` counts the requests (a check of the read cost); `refold()` folds the log afresh, as a reducer change does.
 */
export function simStore({ clock, product }) {
  const db = new DatabaseSync(':memory:');
  const q = (text, ...params) => db.prepare(text).all(...params);
  q('CREATE TABLE events (seq INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT NOT NULL UNIQUE, at TEXT NOT NULL, kind TEXT NOT NULL, actor TEXT, body TEXT NOT NULL, hash TEXT NOT NULL)');
  q('CREATE TABLE records (key TEXT PRIMARY KEY, data TEXT, seq INTEGER, at TEXT)');
  usesTableInit(q); q(NOTICE_TEXT);
  const st = { s: initial() };
  const o = { outage: null, calls: 0, refused: [] };

  // The Worker's take/own (worker.js): the fold, the uses tables, then a uses event's follow-up.
  const take = (ev, plan = null) => {
    const m = USES_KINDS.has(ev.kind) ? ev.body.module : null;
    const reasons = reasonsTouched(st.s, ev);
    apply(st.s, ev);
    if (ev.kind === 'notice.reasons') reasonsTake(q, st.s, ev.body);
    if (reasons) reasonsFollow(q, st.s, reasons);
    usesTableApply(q, st.s, ev, plan);
    if (m && ev.kind !== 'uses.current') usesFollow(q, st.s, m, { rebuilding: false, append: own });
  };
  function own(e, plan) {
    if (q('SELECT 1 AS x FROM events WHERE key = ?', e.key).length) return;
    const at = clock.iso();
    const seq = q('INSERT INTO events (key, at, kind, actor, body, hash) VALUES (?, ?, ?, ?, ?, ?) RETURNING seq', e.key, at, e.kind, e.actor ?? null, JSON.stringify(e.body), e.hash ?? '')[0].seq;
    take({ seq, key: e.key, at, kind: e.kind, actor: e.actor ?? null, body: e.body }, plan);
  }

  // A record's version, as worker.js recordVersion gives it.
  const version = (key) => { const r = q('SELECT r.seq, r.at, e.actor FROM records r LEFT JOIN events e ON e.seq = r.seq WHERE r.key = ?', key)[0]; return { seq: r?.seq ?? 0, at: r?.at ?? null, by: r?.actor ?? null }; };

  // POST /events (worker.js append): a writer key (the simulator runs none other) may not give an event its time.
  function append(input) {
    const { key, kind, body = {}, actor = null } = input || {};
    if (typeof key !== 'string' || key.length < 8 || key.length > 200) throw answered(400, 'an idempotency key of 8 to 200 characters is needed');
    try { validate(kind, body); } catch (e) { throw answered(400, e.message); }
    if (kind === 'uses.current') throw answered(403, 'uses.current is written by the object itself, once it has checked the set');
    if (input.at) throw answered(403, 'only an import key may give an event its time; the object stamps it');
    const text = JSON.stringify(body);
    const hash = sha256(JSON.stringify([kind, text, actor]));
    const had = q('SELECT seq, at, hash FROM events WHERE key = ?', key)[0];
    if (had) {
      if (had.hash === hash) return { seq: had.seq, at: had.at, duplicate: true };
      o.refused.push({ key, kind, at: clock.iso() });
      throw answered(409, `key ${key} was used for a different event (seq ${had.seq})`);
    }
    // a record write naming the version it was made from (worker.js append): refused, nothing written, where the record moved on
    if (kind === 'record.put' && input.base != null) {
      if (!Number.isInteger(input.base) || input.base < 0) throw answered(400, 'a record write\'s base is the seq of the record as it was read (0 where it was not written)');
      const cur = version(body.key);
      if (cur.seq !== input.base) throw answered(409, `the ${body.key} record changed since it was read (seq ${input.base}): it is at seq ${cur.seq}${cur.at ? `, written at ${cur.at}${cur.by ? ` by ${cur.by}` : ''}` : ''}; nothing is written`, { conflict: true, record: body.key, base: input.base, seq: cur.seq, at: cur.at, by: cur.by });
    }
    const at = clock.iso();
    const seq = q('INSERT INTO events (key, at, kind, actor, body, hash) VALUES (?, ?, ?, ?, ?, ?) RETURNING seq', key, at, kind, actor, text, hash)[0].seq;
    take({ seq, key, at, kind, actor, body });
    if (kind === 'record.put') q('INSERT INTO records (key, data, seq, at) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET data = excluded.data, seq = excluded.seq, at = excluded.at', body.key, JSON.stringify(body.data ?? null), seq, at);
    return { seq, at, duplicate: false };
  }

  // A record's content, as worker.js rec() reads it.
  const rec = (key) => { const r = q('SELECT data FROM records WHERE key = ?', key)[0]; if (!r) return null; const v = JSON.parse(r.data); return v?.data ?? v; };

  // One request, as the Worker answers it; a view that throws is a 500, as the Worker's catch makes it.
  function call(_cfg, path, { method = 'GET', body } = {}) {
    o.calls += 1;
    if (o.outage === 'down') throw noAnswer();
    if (o.outage === '5xx') throw answered(503, 'simulated server error');
    if (o.outage === 'write5xx' && method !== 'GET') throw answered(500, 'not recorded: simulated write failure');
    if (o.outage === '429') throw answered(429, 'simulated too many requests');
    const url = new URL(`https://object${path}`);
    const m = url.pathname.match(/^\/p\/([a-z0-9][a-z0-9-]{0,63})(\/[a-z/-]*)$/);
    if (!m || m[1] !== product) throw answered(404, 'no such path; use /p/<product>/<view>');
    const qp = Object.fromEntries(url.searchParams);
    const s = st.s;
    const now = qp.now || clock.iso();
    const y = ['on', '1', 'true'].includes(qp.y);
    const route = `${method} ${m[2]}`;
    try {
      switch (route) {
        case 'POST /events': return append(body);
        case 'GET /records':
          if (['on', '1', 'true'].includes(qp.versions)) return { versions: 1, records: Object.fromEntries(q('SELECT r.key, r.data, r.seq, r.at, e.actor FROM records r LEFT JOIN events e ON e.seq = r.seq').map((r) => [r.key, { data: JSON.parse(r.data), seq: r.seq, at: r.at, by: r.actor ?? null }])) };
          return Object.fromEntries(q('SELECT key, data FROM records').map((r) => [r.key, JSON.parse(r.data)]));
        case 'GET /merge-queue': return mergeQueue(s, { now, y });
        case 'GET /build-states': return buildStates(s, { openJob: ['on', '1', 'true'].includes(qp.open_job) });
        case 'GET /job-notices': try { return jobNoticesQuery(s, { pr: qp.pr }); } catch (e) { throw answered(e.status || 500, e.message); }
        case 'GET /build-plan': return buildPlan(s);
        case 'GET /next': return next(s, { now });
        case 'GET /owed': return owed(s, { session: qp.session, now, y });
        case 'GET /anomalies': return anomalies(s, { now, y, grace: Number(qp.grace ?? 10) });
        case 'GET /brief': return brief(s, { role: qp.role || 'arch', session: qp.session || null, now, y, max: Number(qp.max || 8000) });
        case 'GET /ledger': return ledger(s, { now });
        case 'GET /depends': return depends(s, { module: qp.module || null, now });
        case 'GET /happened': return happened(s, { since: qp.since || null, limit: Number(qp.limit || 100) });
        case 'GET /why': return why(s, { module: qp.module || null });
        case 'GET /moved': return moved(s, { round: qp.round != null && qp.round !== '' ? Number(qp.round) : null, tranche: qp.tranche || null, limit: Number(qp.limit || 200) });
        case 'GET /told': return told(s, { pr: qp.pr || null });
        case 'GET /statuses': { const out = statuses(s, { now, notes: rec('standing-notes') }); const roles = rec('roles'); if (roles) out.roles = rolesFromRecord(s, roles); return out; }
        case 'GET /dashboard': return dashboard(s, { now, y, round: rec('round'), stop: rec('stop'), notes: rec('standing-notes'), roles: rec('roles') });
        case 'GET /state': return s;
        case 'GET /uses': return usesIndex(s);
        case 'GET /uses/rows': return usesRowsQuery(q, s, { names: qp.names, items: qp.items, kinds: qp.kinds, after: qp.after, limit: qp.limit });
        case 'GET /uses/module': return usesModuleQuery(q, s, { modules: qp.modules, after: qp.after, limit: qp.limit, whole: ['on', '1', 'true'].includes(qp.whole) });
        case 'GET /notice/reasons': return reasonsQuery(q, s, { pr: qp.pr, provider: qp.provider, module: qp.module, after: qp.after, cap: qp.cap, head: qp.head });
        case 'GET /events': return q('SELECT seq, key, at, kind, actor, body FROM events WHERE seq > ? ORDER BY seq LIMIT ?', Number(qp.after || 0), Math.min(Number(qp.limit || 500), 5000)).map((r) => ({ ...r, body: JSON.parse(r.body) }));
        default: throw answered(404, `no ${method} ${m[2]}`);
      }
    } catch (e) {
      if (e instanceof Fail && e.status) throw e;
      throw answered(500, e.message);
    }
  }

  const events = () => q('SELECT seq, key, at, kind, actor, body FROM events ORDER BY seq').map((e) => ({ ...e, body: JSON.parse(e.body) }));
  // The fold afresh from the log (guarantee 8): every event in sequence order through the same `apply`, with its key and time.
  const refold = () => { const s = initial(); for (const e of events()) apply(s, e); return s; };
  return { call, o, q, events, refold, rec, get s() { return st.s; } };
}
