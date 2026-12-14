// Stage C supporting records — the direction and facts kept in the store, which the reports and the binding views read:
// the tranche charter (A1) and the owner's words (A4), the scope widening ARCH logs (feeds the scope_vs_charter anomaly),
// and the session facts a role passes in from a listing (session.created/archived, which feed open_no_session,
// merged_not_archived and the owed-archive query). All are store concepts (not among the eight GitHub records), so these
// commands need the service backend and fail plainly against GitHub, as the reports do. A write the store does not record
// fails the command (build-plan redesign decision 6; this replaces the outage spool): run it again once the store answers. The
// charter, words and scope keys are content hashes, so an identical re-send collapses to a duplicate while a change makes a
// fresh event; a session fact's key is natural (session.created/archived:<id>), so the same fact collapses. Every service
// call goes through the injectable transport (ctx.serviceCall).
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadConfig } from './config.mjs';
import { base, notRecorded, serviceSend, serviceView } from './stateservice.mjs';
import { dropNote, recordStore } from './recordstore.mjs';
import { JOB } from './round.mjs';
import { jobKey } from './jobevents.mjs';
import { fail, git } from './util.mjs';

// A job session's standard name is `<product> <module> #<n>` (design part 4 §11); the module is lowercase (JOB's grammar) and
// the number is the job's. This takes the module and number from the end of a title, so a role session (`<product> ARCH #n`,
// uppercase), a walking session (`<product> walk #n`, no job branch) or PROCESS (`PROCESS #n`) does not resolve to a job.
const TITLE_JOB = / ([a-z0-9-]+) #(\d+)$/;

const sha256hex = (text) => createHash('sha256').update(text).digest('hex');
const KINDS = ['first-n', 'conversions-only', 'ordinary'];

function serviceCfg(ctx) {
  const cfg = loadConfig(ctx.root) || {};
  const b = base(cfg);
  if (!b.url || !b.product) fail('no state service is configured: name state.url and state.product in process.json, or set P4_STATE_URL and P4_PRODUCT');
  return cfg;
}

// One write; not recorded, the command fails with the fact named (decision 6). `raw` leaves a refusal as the service said it
// (sessions reads a 409).
const send = (ctx, cfg, event, what, { raw = false } = {}) => {
  try { return serviceSend(cfg, event, { call: ctx.serviceCall }); } catch (e) { if (raw && !e?.unreachable) throw e; throw notRecorded(what, e); }
};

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
  send(ctx, cfg, { key: `charter.set:${sha256hex(JSON.stringify(body))}`, kind: 'charter.set', body }, 'the charter');
  ctx.log(`recorded the charter (${a.kind}${n != null ? ` ${n}` : ''})`);
  return 0;
}

// plan: print the build plan of purposes the store holds (from the folded state's s.plan), or that none is recorded. The build
// plan is an ordered list of purposes; the purpose at `current` is active and drives the charter (so gating is unchanged). As
// charterCmd reads s.charter, this reads s.plan from the `state` view; reads only.
export function planCmd(ctx) {
  const cfg = serviceCfg(ctx);
  const s = serviceView(cfg, 'state', {}, { call: ctx.serviceCall });
  ctx.log(s.plan ? JSON.stringify(s.plan, null, 2) : 'no plan recorded');
  return 0;
}

// plan set --from <file>: records the build plan of purposes (A2; design part 2 §3, option B). The file is a JSON array of
// purposes, or { purposes: [...], current? }; each purpose needs a name and a gating kind (first-n|conversions-only|ordinary),
// with an optional focus, condition and n, and `notices: "none"` for a purpose whose merges tell no module. The current purpose
// drives the charter. The content-hash key makes an identical re-send collapse; a write not recorded fails the command
// (decision 6).
export function planSetCmd(ctx, a) {
  const cfg = serviceCfg(ctx);
  if (typeof a.from !== 'string' || !existsSync(a.from)) fail('say --from <file> (a JSON build plan: an array of purposes, or { "purposes": [...], "current"? })');
  let raw;
  try { raw = JSON.parse(readFileSync(a.from, 'utf8')); } catch (e) { return fail(`the plan is not valid JSON: ${e.message}`); }
  const purposes = Array.isArray(raw) ? raw : Array.isArray(raw?.purposes) ? raw.purposes : null;
  if (!purposes) fail('the plan must be a JSON array of purposes, or an object with a "purposes" array');
  if (!purposes.every((p) => p && typeof p.name === 'string' && p.name && KINDS.includes(p.kind))) fail(`each purpose needs a name and a kind (one of ${KINDS.join('|')})`);
  const current = Number.isInteger(raw?.current) ? raw.current : 0;
  const body = { purposes, current };
  send(ctx, cfg, { key: `plan.set:${sha256hex(JSON.stringify(body))}`, kind: 'plan.set', body }, 'the build plan');
  const none = purposes.filter((p) => p.notices === 'none').map((p) => p.name);
  ctx.log(`recorded the build plan (${purposes.length} purposes)${none.length ? `; sending no notices: ${none.join(', ')}` : ''}`);
  return 0;
}

// The owner's scheduled stop at the end of the current purpose (a `stop-after-purpose` standing note; design part 4 §10, the
// owner's word 3 Dec). A purpose completing is ARCH advancing the plan; when a `stop-after-purpose` note stands the tool arms
// the owner's stop — it writes the `stop` record with the note's words and drops the note — and does NOT advance, so the
// purpose finishes and the next does not start, exactly like the round-stop at a round boundary (lift the stop to advance). It
// is the owner's own stop at a boundary, not a new gate. Returns the fired note, or null when none stands.
function armPurposeStop(store, issue, records, nowIso, actor) {
  const nd = records['standing-notes']?.data;
  const list = Array.isArray(nd?.notes) ? nd.notes : Array.isArray(nd) ? nd : [];
  const fired = list.find((n) => n && n.kind === 'stop-after-purpose');
  if (!fired) return null;
  store.writeRecord(issue, records, 'stop', { stopped: true, words: fired.words || `stop at the end of the ${fired.purpose ? `"${fired.purpose}" ` : ''}purpose`, since: nowIso, by: actor || 'the owner' });
  dropNote(store, fired);
  return fired;
}

// plan advance [--to <n>]: moves the build plan's current purpose on (to the next, or to --to <n>), which re-derives the charter
// from the new current purpose — or sets the default purpose once the plan is exhausted (the reducer clamps the index). Each
// advance gets a FRESH per-call key (a UUID), NOT a content hash of the body: a bare advance's body is {}, so a content-hash key
// was constant and a 2nd+ advance silently collapsed into the first (finding (c)) — so successive advances never took. With a
// fresh key every separate advance folds (the reducer recomputes current := current+1, or --to); an advance the store does
// not record fails the command (decision 6). The store decides, part 3: the key names the act. Where the store did not answer
// (it may have taken the advance), the advance's key and body stay in the checkout's git directory (owedAdvance), and the
// re-run sends that same advance again — taken once, or a duplicate — and makes no new one, so a re-run never advances twice.
// A refusal (the store answered no) keeps nothing. First arms the owner's scheduled stop at the end of the current purpose, if
// one stands, instead of advancing (design part 4 §10); a re-run owed an advance has passed that already.
function owedAdvance(ctx) {
  const d = git(['rev-parse', '--absolute-git-dir'], { cwd: ctx.root, allowFail: true });
  return d.code === 0 && d.stdout.trim() ? join(d.stdout.trim(), 'p4-owed-plan-advance.json') : null;
}
export function planAdvanceCmd(ctx, a) {
  const cfg = serviceCfg(ctx);
  const to = a.to != null ? Number(a.to) : undefined;
  if (to !== undefined && !Number.isInteger(to)) fail('say --to <n> as a whole number');
  const file = owedAdvance(ctx);
  let owed = null;
  try { owed = file && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null; } catch { owed = null; }
  const again = owed && typeof owed.key === 'string' && owed.key.startsWith('plan.advance:') ? { key: owed.key, kind: 'plan.advance', body: owed.body || {} } : null;
  if (!again) {
    const store = recordStore(ctx);
    const { issue, records } = store.readRecords();
    const fired = armPurposeStop(store, issue, records, new Date(ctx.nowMs()).toISOString(), 'the owner');
    if (fired) {
      ctx.log("the owner's scheduled stop at the end of the current purpose has come; development is stopped (lift the stop to advance the plan).");
      return 0;
    }
  }
  const ev = again || { key: `plan.advance:${randomUUID()}`, kind: 'plan.advance', body: to !== undefined ? { to } : {} };
  if (file && !again) writeFileSync(file, JSON.stringify({ key: ev.key, body: ev.body }));
  try {
    serviceSend(cfg, ev, { call: ctx.serviceCall });
  } catch (e) {
    if (!e?.unreachable && file) rmSync(file, { force: true }); // refused: the store holds no such advance; nothing is owed
    throw notRecorded('the advance of the build plan', e);
  }
  if (file) rmSync(file, { force: true });
  const said = ev.body.to !== undefined ? ` (to ${ev.body.to})` : '';
  if (again) ctx.log(`the advance of the build plan${said} that an earlier run could not confirm is recorded, once; no other advance was made (run plan advance again to advance further)`);
  else ctx.log(`advanced the build plan${said}`);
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
  send(ctx, cfg, { key: `owner.words:${sha256hex(JSON.stringify(body))}`, kind: 'owner.words', body }, "the owner's words");
  const marked = /^(Decision|Instruction):/.test(text);
  ctx.log(`recorded the owner's words (${marked ? 'marked' : 'conversation'})`);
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
  send(ctx, cfg, { key: `scope.widen:${sha256hex(JSON.stringify(body))}`, kind: 'scope.widen', body }, 'the scope widening');
  ctx.log(`recorded the scope widening${modules ? ` (${modules.join(', ')})` : ''}`);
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
    // the listing says the session ended (not archived): an explicit live:false, an ended/ended_at, or an `ended` status
    ended: e.live === false || !!(e.ended || e.ended_at) || /\bended\b/i.test(status),
  };
}

// The open job pull requests, mapped `<module>/<n>` -> pull request number, from the branches of the open pull requests into
// the tranche branch (the job branch's own module and number). Used to link a live job session to its pull request by name
// (design B3 option c, process/research/admin-tool-27nov/b-work-pipeline.md): the tool joins, writing nothing to GitHub.
function openJobPRs(ctx, cfg) {
  const map = new Map();
  const base = cfg?.tranche_branch;
  if (!base) return map;
  for (const p of ctx.gh.allPRs(ctx.slug, base)) {
    const m = (p.head?.ref || '').match(JOB);
    if (m && p.state === 'open') map.set(`${m[1]}/${m[2]}`, p.number);
  }
  return map;
}

// sessions --from <file>: records the session facts a role passes in — a JSON listing it got from the harness (an array, or
// { "sessions": [...] }), each entry carrying at least a session id. For each it sends session.created (and session.archived
// where the entry shows the session archived), under natural keys so an unchanged re-run collapses. This is the authoritative
// session feed the design names (part 2 §2: "a listing the session passes in, plus reconcile"); the facts feed the
// open_no_session and merged_not_archived anomalies and the owed-archive query. For a LIVE session whose standard name is a
// job's (`<product> <module> #<n>`), it also links the job to its open pull request — a job.session event joining by name
// (design B3 option c): no extra GitHub write, the listing ARCH already passes in carries it. A replaced job's new session
// supersedes the old (the key carries the session, the reducer takes the latest), and only live sessions are linked, so the
// link follows the running session. No act on a session is taken here — the tool only records what the listing reports. An
// entry whose created fact conflicts with one already recorded (a changed body under the same natural key, 409) is counted
// and, for a live entry, skipped, not fatal, so one odd row never loses the rest; an archived entry's archived fact is sent
// all the same.
// An entry the listing shows ENDED (not archived: live:false, ended/ended_at, or an `ended` status) also sends
// session.liveness {live:false}, so its job's slot is freed (finding (e); build-plan redesign PR 5 ruling (2), PR 7).
export function sessionsCmd(ctx, a) {
  const cfg = serviceCfg(ctx);
  if (typeof a.from !== 'string' || !existsSync(a.from)) fail('say --from <file> (a JSON session listing: an array, or { "sessions": [...] })');
  let raw;
  try { raw = JSON.parse(readFileSync(a.from, 'utf8')); } catch (e) { return fail(`the listing is not valid JSON: ${e.message}`); }
  const list = Array.isArray(raw) ? raw : Array.isArray(raw?.sessions) ? raw.sessions : null;
  if (!list) fail('the listing must be a JSON array of sessions, or an object with a "sessions" array');
  const jobPRs = openJobPRs(ctx, cfg);
  const tally = { created: 0, archived: 0, ended: 0, linked: 0, refused: 0, skipped: 0 };
  for (const e of list) {
    const f = e && typeof e === 'object' ? sessionFacts(e) : null;
    if (!f) { tally.skipped++; continue; }
    try {
      const body = { session: f.id, ...(f.role ? { role: f.role } : {}), ...(f.title ? { title: f.title } : {}), ...(f.by ? { by: f.by } : {}) };
      // The created fact first; a conflicting one already recorded (409) does not stop the entry's archived fact, so a
      // known-dead session is retired by its id alone, without reproducing the body it was first recorded with (civicsmith
      // ARCH #47, 4 Dec 2026: old-account sessions it could not match stayed live in `statuses`).
      try {
        send(ctx, cfg, { key: `session.created:${f.id}`, kind: 'session.created', body }, `session ${f.id}`, { raw: true });
        tally.created++;
      } catch (err) {
        if (!(/\b409\b/.test(err.message) && (f.archived || f.ended))) throw err;
        tally.refused++;
      }
      if (f.archived) {
        send(ctx, cfg, { key: `session.archived:${f.id}`, kind: 'session.archived', body: { session: f.id } }, `the archive of session ${f.id}`, { raw: true });
        tally.archived++;
      } else if (f.ended) {
        // An ended session (not archived) frees its job's slot: the reconciled liveness the slot count reads (finding (e); PR 5
        // ruling (2)). Natural key, so an unchanged re-run collapses. Only `ended` is sent: a live session is already known by
        // its created fact, and a natural `live` key could not be re-sent after an end (it would collapse to the first one).
        send(ctx, cfg, { key: `session.liveness:${f.id}:ended`, kind: 'session.liveness', body: { session: f.id, live: false } }, `the end of session ${f.id}`, { raw: true });
        tally.ended++;
      } else {
        // A live job session: link it to its open pull request by name (job.session), where one is open for its module/number.
        const tm = f.title.match(TITLE_JOB);
        const pr = tm ? jobPRs.get(`${tm[1]}/${tm[2]}`) : undefined;
        if (pr != null) {
          send(ctx, cfg, { key: jobKey('session', pr, f.id), kind: 'job.session', body: { pr, session: f.id } }, `the link of session ${f.id} to pull request ${pr}`, { raw: true });
          tally.linked++;
        }
      }
    } catch (err) {
      if (/\b409\b/.test(err.message)) { tally.refused++; continue; }
      throw err;
    }
  }
  const parts = [`${tally.created} created`, `${tally.archived} archived`, `${tally.linked} linked to a job`];
  if (tally.ended) parts.push(`${tally.ended} ended (its slot freed)`);
  if (tally.refused) parts.push(`${tally.refused} refused (a conflicting fact is already recorded)`);
  if (tally.skipped) parts.push(`${tally.skipped} skipped (no session id)`);
  ctx.log(`sessions: ${parts.join(', ')}`);
  return 0;
}
