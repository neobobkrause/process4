// Stage C supporting records — the direction and facts kept in the store, which the reports and the binding views read:
// the tranche charter (A1) and the owner's words (A4), the scope widening ARCH logs (feeds the scope_vs_charter anomaly),
// and the session facts a role passes in from a listing (session.created/archived, which feed open_no_session,
// merged_not_archived and the owed-archive query). All are store concepts (not among the eight GitHub records), so these
// commands need the service backend and fail plainly against GitHub, as the reports do. Each write goes through the
// spool-aware serviceSend, so a service outage holds the write (flushed on the next contact) rather than losing it. The
// charter, words and scope keys are content hashes, so an identical re-send collapses to a duplicate while a change makes a
// fresh event; a session fact's key is natural (session.created/archived:<id>), so the same fact collapses. Every service
// call goes through the injectable transport (ctx.serviceCall).
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { loadConfig } from './config.mjs';
import { base, serviceSend, serviceView } from './stateservice.mjs';
import { fail } from './util.mjs';

const sha256hex = (text) => createHash('sha256').update(text).digest('hex');
const KINDS = ['first-n', 'conversions-only', 'ordinary'];

function serviceCfg(ctx) {
  const cfg = loadConfig(ctx.root) || {};
  const b = base(cfg);
  if (!b.url || !b.product) fail('no state service is configured: name state.url and state.product in process.json, or set P4_STATE_URL and P4_PRODUCT');
  return cfg;
}

const send = (ctx, cfg, event) => serviceSend(cfg, event, { call: ctx.serviceCall });

// charter: print the charter the store holds exactly (from the folded state, which is null when none is set — the /next view
// instead fills a default, so it is not used here), or that none is recorded.
export function charterCmd(ctx) {
  const cfg = serviceCfg(ctx);
  const s = serviceView(cfg, 'state', {}, { call: ctx.serviceCall });
  ctx.log(s.charter ? JSON.stringify(s.charter, null, 2) : 'no charter recorded');
  return 0;
}

// charter set --kind <first-n|conversions-only|ordinary> --words "<...>" [--n <n>]: records the tranche charter (A1). The
// words are the owner's, kept exactly; first-n needs --n (the count the view reads).
export function charterSetCmd(ctx, a) {
  const cfg = serviceCfg(ctx);
  if (!KINDS.includes(a.kind)) fail(`say --kind <${KINDS.join('|')}>`);
  if (typeof a.words !== 'string' || !a.words.trim()) fail('say --words "<the owner\'s words>"');
  const n = a.n != null ? Number(a.n) : undefined;
  if (a.kind === 'first-n' && !(Number.isInteger(n) && n > 0)) fail('charter kind first-n needs --n <count>');
  const body = { kind: a.kind, words: a.words, ...(n != null ? { n } : {}) };
  const r = send(ctx, cfg, { key: `charter.set:${sha256hex(JSON.stringify(body))}`, kind: 'charter.set', body });
  ctx.log(r?.spooled ? 'the service was unreachable; the charter is spooled and will be sent on the next contact'
    : `recorded the charter (${a.kind}${n != null ? ` ${n}` : ''})`);
  return 0;
}

// words "<text>" [--where <x>]: records the owner's words exactly (A4). The service marks them marked (Decision:/Instruction:)
// or conversation. This does not replace the decision record, which stays the authoritative, committed capture; it lets the
// brief show his latest words without a reread.
export function wordsCmd(ctx, a) {
  const cfg = serviceCfg(ctx);
  const text = a._[0];
  if (typeof text !== 'string' || !text.trim()) fail('say the words: p4 words "<text>"');
  const body = { text, ...(typeof a.where === 'string' && a.where ? { where: a.where } : {}) };
  const r = send(ctx, cfg, { key: `owner.words:${sha256hex(JSON.stringify(body))}`, kind: 'owner.words', body });
  const marked = /^(Decision|Instruction):/.test(text);
  ctx.log(r?.spooled ? 'the service was unreachable; the words are spooled and will be sent on the next contact'
    : `recorded the owner's words (${marked ? 'marked' : 'conversation'})`);
  return 0;
}

// The modules named by --modules: repeated (--modules a --modules b) or comma-joined (a,b). Empty -> null.
function moduleList(v) {
  if (v == null) return null;
  const names = [].concat(v).filter((x) => typeof x === 'string').flatMap((x) => x.split(',')).map((x) => x.trim()).filter(Boolean);
  return names.length ? [...new Set(names)] : null;
}

// scope widen --what "<what the scope now covers>" [--modules a,b] [--words "<the owner's words>"]: records ARCH's widening
// of the tranche's scope beyond the charter (design part 3 §1; part 2 §3). The choice to widen stays ARCH's judgment; this
// only makes the drift visible — the anomalies view raises scope_vs_charter for each widening logged after the charter was
// set, and the dashboard shows it beside the plan. The widener (by) is the acting session, which the service stamps.
export function scopeWidenCmd(ctx, a) {
  const cfg = serviceCfg(ctx);
  if (typeof a.what !== 'string' || !a.what.trim()) fail('say --what "<what the scope now covers>"');
  const modules = moduleList(a.modules);
  const body = {
    what: a.what.trim(),
    ...(modules ? { modules } : {}),
    ...(typeof a.words === 'string' && a.words.trim() ? { words: a.words.trim() } : {}),
  };
  const r = send(ctx, cfg, { key: `scope.widen:${sha256hex(JSON.stringify(body))}`, kind: 'scope.widen', body });
  ctx.log(r?.spooled ? 'the service was unreachable; the scope widening is spooled and will be sent on the next contact'
    : `recorded the scope widening${modules ? ` (${modules.join(', ')})` : ''}`);
  return 0;
}

// The session id and facts of one listing entry, mapped from the field names a harness listing or a hand-written file may
// use. Returns null where no id is found.
function sessionFacts(e) {
  const id = e.session || e.id || e.session_id || e?.ccr?.id;
  if (typeof id !== 'string' || !id) return null;
  const status = String(e.status || e.session_status || e.status_bucket || e?.ccr?.session_status || '');
  return {
    id,
    role: e.role || null,
    title: e.title || e?.ccr?.title || '',
    by: e.by || e.started_by || e.parent_session_id || e.parent || null,
    archived: !!(e.archived || e.archived_at) || /archiv/i.test(status),
  };
}

// sessions --from <file>: records the session facts a role passes in — a JSON listing it got from the harness (an array, or
// { "sessions": [...] }), each entry carrying at least a session id. For each it sends session.created (and session.archived
// where the entry shows the session archived), under natural keys so an unchanged re-run collapses. This is the authoritative
// session feed the design names (part 2 §2: "a listing the session passes in, plus reconcile"); the facts feed the
// open_no_session and merged_not_archived anomalies and the owed-archive query. No act on a session is taken here — the tool
// only records what the listing reports. An entry whose created fact conflicts with one already recorded (a changed body
// under the same natural key, 409) is counted and skipped, not fatal, so one odd row never loses the rest.
export function sessionsCmd(ctx, a) {
  const cfg = serviceCfg(ctx);
  if (typeof a.from !== 'string' || !existsSync(a.from)) fail('say --from <file> (a JSON session listing: an array, or { "sessions": [...] })');
  let raw;
  try { raw = JSON.parse(readFileSync(a.from, 'utf8')); } catch (e) { return fail(`the listing is not valid JSON: ${e.message}`); }
  const list = Array.isArray(raw) ? raw : Array.isArray(raw?.sessions) ? raw.sessions : null;
  if (!list) fail('the listing must be a JSON array of sessions, or an object with a "sessions" array');
  const tally = { created: 0, archived: 0, spooled: 0, refused: 0, skipped: 0 };
  for (const e of list) {
    const f = e && typeof e === 'object' ? sessionFacts(e) : null;
    if (!f) { tally.skipped++; continue; }
    try {
      const body = { session: f.id, ...(f.role ? { role: f.role } : {}), ...(f.title ? { title: f.title } : {}), ...(f.by ? { by: f.by } : {}) };
      const r = send(ctx, cfg, { key: `session.created:${f.id}`, kind: 'session.created', body });
      if (r?.spooled) tally.spooled++; else tally.created++;
      if (f.archived) {
        const ar = send(ctx, cfg, { key: `session.archived:${f.id}`, kind: 'session.archived', body: { session: f.id } });
        if (ar?.spooled) tally.spooled++; else tally.archived++;
      }
    } catch (err) {
      if (/\b409\b/.test(err.message)) { tally.refused++; continue; }
      throw err;
    }
  }
  const parts = [`${tally.created} created`, `${tally.archived} archived`];
  if (tally.spooled) parts.push(`${tally.spooled} spooled (service unreachable)`);
  if (tally.refused) parts.push(`${tally.refused} refused (a conflicting fact is already recorded)`);
  if (tally.skipped) parts.push(`${tally.skipped} skipped (no session id)`);
  ctx.log(`sessions: ${parts.join(', ')}`);
  return 0;
}
