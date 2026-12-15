// The store (design process/research/to-the-rule-14dec/design-iteration-3.md, sections 2 to 5): a Worker that checks a
// bearer key and hands each request to the product's own Durable Object, P4Store, one SQLite object per product. The object
// is its tables (store/schema.mjs): no state is held in memory between requests, no log, no history. Each write route is one
// transactionSync; each read is calculated from the rows and stores nothing. The routes are listed in service/STORE-API.md.
import { DurableObject } from 'cloudflare:workers';
import { init } from './store/schema.mjs';
import { mergeStep } from './store/merge.mjs';
import * as W from './store/writes.mjs';
import * as R from './store/reads.mjs';
import { fill, fillRows, reread } from './store/fill.mjs';
import { pushLease, setReserve, writeLease, writePool } from './store/leases.mjs';

const json = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } });
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (text) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const m = url.pathname.match(/^\/p\/([a-z0-9][a-z0-9-]{0,63})(\/[a-z/-]*)$/);
    if (!m) return json({ error: 'no such path; use /p/<product>/<route>' }, 404);
    const presented = (req.headers.get('authorization') || '').match(/^Bearer (.{16,200})$/)?.[1];
    const keys = JSON.parse(env.KEYS || '{}'); // sha-256 of each key -> role; the keys themselves are never stored
    const role = presented ? keys[await sha256(presented)] : undefined;
    if (role !== 'reader' && role !== 'writer') return json({ error: 'unauthorized' }, 401);
    if (req.method !== 'GET' && role === 'reader') return json({ error: 'this key reads only' }, 403);
    const body = req.method === 'GET' ? undefined : await req.text();
    const stub = env.P4STORE.get(env.P4STORE.idFromName(m[1]));
    return stub.fetch(new Request(`https://object${m[2]}${url.search}`, { method: req.method, body }));
  },
};

// Each write route: its step, run in one transactionSync.
const WRITES = {
  '/merge': mergeStep,
  '/job/open': W.openJob,
  '/job/session': W.jobSession,
  '/job/correction': W.jobCorrection,
  '/push': W.push,
  '/run': W.run,
  '/run/provider': W.providerFault,
  '/ready': W.ready,
  '/block': W.block,
  '/unblock': W.unblock,
  '/declare': W.declare,
  '/nothing': W.nothingToChange,
  '/close': W.close,
  '/pr-run': W.prRun,
  '/check/take': W.checkTake,
  '/check/result': W.checkResult,
  '/flaw': W.flaw,
  '/flaw/aside': W.flawAside,
  '/question/settle': W.settleQuestion,
  '/purposes': W.setPurposes,
  '/purposes/advance': W.advance,
  '/stop': W.stop,
  '/stop/scheduled': W.scheduledStop,
  '/slots': W.setSlots,
  '/round': W.setRound,
  '/round/walk': W.setWalk,
  '/scope': W.setScope,
  '/records': W.putRecord,
  '/records/delete': W.deleteRecord,
  '/session': W.putSession,
  '/session/archive': W.archiveSession,
  '/report': W.putReport,
  '/report/take': W.takeReport,
  '/write-lease': (q, b) => writeLease(q, b),
  '/push-lease': (q, b) => pushLease(q, b),
  '/write-pool/reserve': setReserve,
  '/fill/rows': fillRows,
  '/fill': fill,
  '/rows': reread,
};
// Each read route: calculated from the rows, storing nothing.
const READS = {
  '/module': R.module,
  '/modules': R.modules,
  '/plan': R.plan,
  '/slots': R.slotsRead,
  '/merge-order': R.mergeOrder,
  '/merge-check': R.mergeCheck,
  '/job': R.job,
  '/pr-run': R.prRun,
  '/preflight': R.preflight,
  '/owed': R.owed,
  '/happened': R.happened,
  '/settings': R.settings,
  '/statuses': R.statuses,
  '/dashboard': R.dashboard,
  '/rows': R.rows,
  '/uses': R.uses,
  '/users': R.users,
  '/records': R.records,
  '/reports': R.reports,
  '/write-pool': (q) => writePool(q),
};

export class P4Store extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.q = (text, ...params) => ctx.storage.sql.exec(text, ...params).toArray();
    ctx.blockConcurrencyWhile(async () => { init(this.q); });
  }

  async fetch(req) {
    const url = new URL(req.url);
    const query = Object.fromEntries(url.searchParams);
    try {
      if (req.method === 'GET') {
        const read = READS[url.pathname];
        if (!read) return json({ error: `no GET ${url.pathname}` }, 404);
        return json(read(this.q, query));
      }
      const write = req.method === 'POST' ? WRITES[url.pathname] : null;
      if (!write) return json({ error: `no ${req.method} ${url.pathname}` }, 404);
      let body;
      try { body = JSON.parse((await req.text()) || '{}'); } catch { return json({ error: 'the body is not JSON' }, 400); }
      // From here nothing awaits: the step is one transaction, which the object runs alone.
      return json(this.ctx.storage.transactionSync(() => write(this.q, body)));
    } catch (e) {
      return json({ error: e.message, ...(e.extra || {}) }, e.status || 500);
    }
  }
}

/**
 * The old store's class, kept exported and nothing else. This Worker is deployed under the old store's name, `p4-state` (the
 * owner's answer of 15 December 2026 on point 1: "yes, deploy the new store under p4-state"), whose migration `v1` made the class
 * `P4StateProduct`; its objects keep the old store's data until the deploy that deletes the class, after civicsmith's move, on
 * the owner's instruction. Cloudflare's documentation does not say whether a deploy may stop exporting a class that still has
 * stored objects without a `deleted_classes` migration, so the class stays exported until then. It holds no routes and reads
 * and writes nothing; no binding names it and nothing routes to it. It and its `v1` entry in wrangler.toml go in that later
 * change (a `deleted_classes` migration).
 */
export class P4StateProduct extends DurableObject {}
