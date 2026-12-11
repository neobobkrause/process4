// Stage B of the records store: read-only reports over the state service's derived views (service/src/views.mjs). Each is a
// thin, pure read — it binds nothing and changes nothing ("pure value, nothing binds"). The views fold the service's event
// log, so these commands need the service backend; against the GitHub backend, where no service is configured, they fail
// plainly. The dashboard (D1) composes these. Every service call goes through the injectable transport (ctx.serviceCall),
// so tests drive it with no network or child. A boolean --y turns on rule Y; --now and --asof pass through to the view
// (--asof folds the log as it stood at that time), as the service defines them.
import { loadConfig } from './config.mjs';
import { base, serviceSetWriteReserve, serviceView, serviceWritePool } from './stateservice.mjs';
import { actingSession } from './jobevents.mjs';
import { renderPanel } from './panel.mjs';
import { nextPick } from './commands.mjs';
import { fail } from './util.mjs';

// The configured state service, or a plain failure where none is set (process.json's state, or the environment). base()
// fails on a url with no product; this also fails on no url at all, so a report never silently reads nothing.
export function serviceCfg(ctx) {
  const cfg = loadConfig(ctx.root) || {};
  const b = base(cfg);
  if (!b.url || !b.product) fail('no state service is configured: name state.url and state.product in process.json, or set P4_STATE_URL and P4_PRODUCT');
  return cfg;
}

// The next start the panel and `ask next` show: next-job's own pick (commands.mjs nextPick), the one derivation — never the
// store's /next view, which names conversions only (G6c). Where the pick cannot be worked out (the tranche branch or GitHub
// cannot be read), "cannot say" and why; a store that does not answer fails the read, as every report's does.
export function shownPick(ctx) {
  try {
    return nextPick(ctx);
  } catch (e) {
    if (e?.unreachable) throw e;
    return { next: null, why: `cannot say: next-job's pick could not be worked out (${String(e?.message || e).split('\n')[0].slice(0, 200)})` };
  }
}

const yes = (v) => v === true || ['on', 'true', '1'].includes(v);
const view = (ctx, cfg, name, params) => serviceView(cfg, name, params, { call: ctx.serviceCall });
const printJSON = (ctx, v) => { ctx.log(JSON.stringify(v, null, 2)); return 0; };

// brief [--role <r>] [--session <s>] [--y] [--max <n>] [--now <t>] [--asof <t>]: a role's brief as one bounded block of
// text, already rendered by the view (its lists cut to fit --max bytes). Prints the text alone.
export function briefCmd(ctx, a) {
  const cfg = serviceCfg(ctx);
  const v = view(ctx, cfg, 'brief', { role: a.role, session: a.session, y: yes(a.y), max: a.max, now: a.now, asof: a.asof });
  ctx.log(v.text);
  return 0;
}

// plan [--now <t>] [--asof <t>]: the next work the charter allows, from the module order, the conversions, the open jobs,
// the waiting work and the slots (the service's /next view); "cannot say" where the order or a conversion is not recorded.
export function planCmd(ctx, a) {
  const cfg = serviceCfg(ctx);
  return printJSON(ctx, view(ctx, cfg, 'next', { now: a.now, asof: a.asof }));
}

// owed --session <s> [--y] [--now <t>] [--asof <t>]: what a session still owes (archives of sessions it started whose jobs
// ended, notify after its merges, merges no longer waiting for ARCH, a test run after a notice for a job).
export function owedCmd(ctx, a) {
  const cfg = serviceCfg(ctx);
  if (typeof a.session !== 'string' || !a.session) fail('say --session <session>');
  return printJSON(ctx, view(ctx, cfg, 'owed', { session: a.session, y: yes(a.y), now: a.now, asof: a.asof }));
}

// anomalies [--y] [--grace <n>] [--now <t>] [--asof <t>]: what the records show is off — merged-not-archived, ready-but-
// waiting, open-with-no-session, over-slots, work outside the charter — each only after `grace` minutes (default 10).
export function anomaliesCmd(ctx, a) {
  const cfg = serviceCfg(ctx);
  return printJSON(ctx, view(ctx, cfg, 'anomalies', { y: yes(a.y), grace: a.grace, now: a.now, asof: a.asof }));
}

// merge-queue [--y] [--now <t>] [--asof <t>]: the open jobs ready to merge, each with what (if anything) holds it, and the
// ones not ready with why. With --y the queue applies rule Y (a provider opened after a ready job's tests passed does not
// hold it), which can leave a verdict "unknown".
export function mergeQueueCmd(ctx, a) {
  const cfg = serviceCfg(ctx);
  return printJSON(ctx, view(ctx, cfg, 'merge-queue', { y: yes(a.y), now: a.now, asof: a.asof }));
}

// ledger [--now <t>] [--asof <t>]: the job ledger from the state service — each job's stage times (opening to first test,
// to ready, ready to end, and the total), its test-run and pass/fail counts, and any current block, with medians across
// the jobs. A pure read/report; binds nothing. --asof reads the log as it stood at that time. Reads the service only.
export function ledgerCmd(ctx, a) {
  const cfg = serviceCfg(ctx);
  return printJSON(ctx, view(ctx, cfg, 'ledger', { now: a.now, asof: a.asof }));
}

// statuses [--now <t>] [--asof <t>]: the statuses the tool derives from the session facts it holds (C4) — each standing role
// resolved to its live session with its generation (a conflict flagged where more than one claims a role), and the slot and
// session counts (slots in use: open jobs not blocked plus live walking sessions). A pure read; binds nothing, takes no act
// on any session, and reads only the store — never a session's memory. --asof reads the log as it stood then. Service only.
export function statusesCmd(ctx, a) {
  const cfg = serviceCfg(ctx);
  return printJSON(ctx, view(ctx, cfg, 'statuses', { now: a.now, asof: a.asof }));
}

// dashboard [--y] [--now <t>] [--html]: the control panel's display half (D1), one object composed from the store's views —
// running or halted, the tranche and round, the focus (charter), the slots, the job counts and the next work, the roles, the
// anomaly counts and the owner's latest words. The coordinator renders it to the owner's page; this prints it as JSON, or, with
// --html, the full self-contained control-panel page (the owner-approved design, rendered from the live views — the dashboard
// and the anomalies detail). A pure read; binds nothing. The tranche/round identifiers are the store's current round record
// (not folded to --asof). The next job is next-job's own pick (shownPick), the one derivation; else the views alone.
export function dashboardCmd(ctx, a) {
  const cfg = serviceCfg(ctx);
  const dash = view(ctx, cfg, 'dashboard', { y: yes(a.y), now: a.now });
  // the next job is next-job's own pick, not the view's conversions-only one (shownPick)
  if (dash && typeof dash === 'object' && dash.jobs && typeof dash.jobs === 'object') {
    const n = shownPick(ctx);
    dash.jobs = { ...dash.jobs, next: n.next, next_why: n.next ? null : n.why };
  }
  if (!yes(a.html)) return printJSON(ctx, dash);
  const an = view(ctx, cfg, 'anomalies', { y: yes(a.y), now: a.now });
  // The per-job detail for the Open-jobs drill-down: the merge queue lists every open job — `ready` (ready to merge or waiting
  // on a provider) and `not_ready` (working, or blocked) — so the panel can show each job and its status without a store change.
  const mq = view(ctx, cfg, 'merge-queue', { y: yes(a.y), now: a.now });
  ctx.log(renderPanel({ dashboard: dash, anomalies: an, mergeQueue: mq, product: base(cfg).product }));
  return 0;
}

// pool [--json]: the product's write pool, as the state service counts it (pace.mjs, the write lease): GitHub's 500 content
// writes an hour and 80 a minute at 95%, less PROCESS's own share (447 and 71), used and left in the sliding hour and minute, what of the hour is left
// to roles other than ARCH while ARCH holds a reserve, and the hour's writes by role and by session. A pure read.
export function poolCmd(ctx, a) {
  const cfg = serviceCfg(ctx);
  const p = serviceWritePool(cfg, { call: ctx.serviceCall });
  if (yes(a.json)) return printJSON(ctx, p);
  const list = (m) => Object.entries(m || {}).sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1)).map(([k, n]) => `${k} ${n}`).join(', ') || 'none';
  const h = p?.hour || {};
  const m = p?.minute || {};
  const r = p?.reserve?.count || 0;
  ctx.log(`the product's write pool (GitHub's 500 content writes an hour and 80 a minute, 95%: ${h.cap} and ${m.cap}), at ${new Date(p?.at ?? ctx.nowMs()).toISOString().replace(/\.\d+Z$/, 'Z')}`);
  ctx.log(`the hour: ${h.used} used, ${h.left} left${r ? ` (${h.left_to_others} to roles other than ${p.reserve.for}, whose reserve is ${r})` : ''}`);
  ctx.log(`the minute: ${m.used} used, ${m.left} left`);
  ctx.log(`the hour by role: ${list(p?.by_role)}`);
  ctx.log(`the hour by session: ${list(p?.by_session)}`);
  return 0;
}

// pool reserve <count>: ARCH holds back <count> of the hour's writes for its own (merges, opening jobs), so the other roles
// wait first as the pool nears its limit; 0 lifts it. ARCH only. Pacing, not a fact of development: no event is written.
export function poolReserveCmd(ctx, a) {
  const cfg = serviceCfg(ctx);
  if (ctx.role !== 'arch') fail('only ARCH sets the write pool\'s reserve (p4 --as arch)');
  const n = Number(a._[0]);
  if (a._[0] == null || !Number.isInteger(n) || n < 0) fail('say pool reserve <count>, a whole number (0 lifts it)');
  const got = serviceSetWriteReserve(cfg, n, ctx.role, { call: ctx.serviceCall, session: actingSession() });
  ctx.log(`the write pool's reserve for ${got?.reserve?.for ?? 'arch'}: ${got?.reserve?.count ?? n} of the hour`);
  return 0;
}
