// Migration between the two records-store backends (design part 3 §3, "Coexistence with today's GitHub shared state"):
// `state export` moves the state service's records (and, as a backup, its event log) back out to the GitHub issue, so the
// GitHub backend can resume. The GitHub→service direction (`state import`) and `reconcile` build on this in their own units.
// Both are the REBUILD path (build-plan redesign PR 8; decision item 5): GitHub is the ground truth for the store's inputs,
// and they re-derive those inputs from it (hasConverted, allDirectUsesAt, the pull-request facts) — the store's first fill
// (import) and its disaster recovery (reconcile after an outage, or a wiped store). The normal path reads the store: the
// live sends keep it in step as each fact happens, and the round's commands read its build_state (commands.mjs storeView).
// Every service call goes through an injectable transport (ctx.serviceCall) so tests drive it with no network or child.
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { loadConfig, readAt } from './config.mjs';
import { checkKey, create, readRecords, writeRecord } from './state.mjs';
import { JOB, jobBlockOf, jobRecordOf, readView, workOf } from './round.mjs';
import { testRecordOf } from './testrecord.mjs';
import { base, notRecorded, sendPatiently, serviceAppend, serviceEvents, serviceReadRecords, serviceSend, serviceView, syncCall } from './stateservice.mjs';
import { authoredCopies, copiesPath, handCopies, readUses, usesPath, usesText } from './usesfile.mjs';
import { blobId, readerPin, usesSet } from './usesstore.mjs';
import { storeUses } from './usesread.mjs';
import { blockInstance, closedFact, headBody, jobKey, testsBody, testsInstance } from './jobevents.mjs';
import { setBulk } from './pace.mjs';
import { allDirectUsesAt } from './uses.mjs';
import { fail, git, now, sleep } from './util.mjs';

// Each module's store `uses` is its real direct providers (its uses file where it has one, else its imports) — the same
// reading the merge wait uses (design part 2 §8), read from the product tree at the tranche's newest commit (FETCH_HEAD,
// which readView has just fetched). This is what the service merge gate reads to find a job's open providers; reading it
// from the module entry's `uses` field would be empty (build text 2 §3: nothing reads that field), which would let the
// gate merge a job before its providers. The tree is built once for the whole list.
function moduleList(ctx, view) {
  const tip = git(['rev-parse', 'FETCH_HEAD'], { cwd: ctx.root });
  const direct = allDirectUsesAt(ctx, tip);
  return view.modules.map((mm) => ({ name: mm.name, order: mm.order ?? null, uses: direct.get(mm.name) || [], converted: view.converted(mm.name) }));
}

const sha256hex = (text) => createHash('sha256').update(text).digest('hex');

// The state service this command acts on, or a plain failure where none is configured (process.json's state, or the
// environment). base() fails on a url with no product; this also fails on no url at all.
export function serviceCfg(ctx) {
  const cfg = loadConfig(ctx.root) || {};
  const b = base(cfg);
  if (!b.url || !b.product) fail('no state service is configured: name state.url and state.product in process.json, or set P4_STATE_URL and P4_PRODUCT');
  return { cfg, product: b.product };
}

// state export [--to-issue] [--out <file>]
// Reads the current product's state service (named by process.json's state.url / state.product, or the environment). With
// --to-issue it writes each of the service's records into this repository's GitHub shared-state issue (making the issue and
// the records where they are missing, as `state write --create` does), rewritten in place, so a product can move its config
// back to the GitHub backend and resume with no loss. Without it, it writes a backup of the records and the whole event log
// as JSON to --out <file>, or prints it. It reads the service; it never writes to the service.
export function exportState(ctx, a) {
  if (a.uses) return exportUses(ctx, a);
  const { cfg, product } = serviceCfg(ctx);
  const opt = { call: ctx.serviceCall };
  const { records } = serviceReadRecords(cfg, opt);
  const keys = Object.keys(records);
  if (a['to-issue']) {
    if (!keys.length) fail('the state service holds no records to write to the issue');
    keys.forEach(checkKey);
    const { issue, records: have } = create(ctx.gh, ctx.slug, keys, ctx.log);
    for (const [key, rec] of Object.entries(records)) writeRecord(ctx.gh, ctx.slug, issue, have, key, rec.data, rec.words);
    ctx.log(`wrote ${keys.length} record(s) from the ${product} state service into issue ${issue.number} of ${ctx.slug}`);
    return 0;
  }
  const events = serviceEvents(cfg, opt);
  const dump = JSON.stringify({
    product,
    records: Object.fromEntries(keys.map((k) => [k, { data: records[k].data, words: records[k].words }])),
    events,
  }, null, 2);
  if (typeof a.out === 'string') {
    writeFileSync(a.out, `${dump}\n`);
    ctx.log(`wrote ${events.length} event(s) and ${keys.length} record(s) of ${product} to ${a.out}`);
  } else {
    ctx.log(dump);
  }
  return 0;
}

// The events that mirror a product's job pull requests in the store: opened, each recorded test result, a block, and the
// terminal merge or close. Each carries its GitHub time (`at`) and a natural idempotency key, shared by import and
// reconcile so a fact already in the store collapses to a duplicate — the service's dedup hash is of kind+body+actor, not
// the time, so the same fact sent with a time (import) or without one (reconcile) is the same event. `view` is readView's.
// The shared keyed facts are CANONICAL ("Decision: B", 4 Dec 2026): a `job.opened` body is exactly `{ pr, module }` and a
// `job.merged`/`job.closed` body `{ pr }`, so the body import/reconcile sends is byte-identical to the one the live mirror
// (commands.mjs) sends under the same key — the fact collapses to one event instead of 409ing on a divergent body. The
// live-only metadata (a job's kind, the session that started it, the session that merged it) rides its OWN separate keys
// (`job.kind`, `job.starter`, `job.mergedby`), so it never collides with the shared facts. Import/reconcile emit `job.kind`
// for an open PR (from its job block, or the default), but NOT `job.starter`/`job.mergedby`: GitHub carries no session
// info, so an imported job gets started_by/merged_by null (which routes its archive/notify to ARCH, the fallback — fine).
// A terminal (merged or closed) job PR's lifecycle facts are all on the PR object itself (created_at, merged_at,
// closed_at, state) — its `job.opened` and `job.merged`/`job.closed` need no comments-read. Only an OPEN job PR's
// per-PR detail is read from its comments: the job block (its kind, emitted as `job.kind`), the test record and the
// blocked record, which belong to the round's live, open jobs and are not shown for historical PRs on the dashboard. This
// matters at scale: a product with a long tranche has hundreds of terminal job PRs, and one comments-read each — serial,
// paced at ~22 REST points/min — makes `state import`/`reconcile` crawl; open jobs are a handful. (One exception, bounded by
// the modules: the newest merged job of a converted module with no work, whose test record is its standing pass, and the
// record of each told job closed after it; standingPassReads below.) A terminal PR emits no
// `job.kind` (its kind is deemed irrelevant; the live-sent `job.kind` from when it was open persists, or it defaults), and
// the module's converted state is unaffected: it is carried by the `module.declared` event (moduleList's `view.converted`,
// read from the job blocks of merged PRs) and never depends on a job's kind. Every emitted event keeps the same natural
// idempotency key it had, so re-runs still dedupe.
// The facts an open job's own commands send (its head, its newest test run, its ready mark, its block or the block's end), as
// GitHub's records hold them, under the keys the live sends use: shared by `state import`/`reconcile` (jobFactEvents) and by
// `close`, which records them before it closes the pull request (the store decides, part 3), so a fact the job owed a re-run
// of is not lost with the pull request. `jobRecord` is jobRecordOf's answer, `testRecord` the test record's data.
export function jobOwnFacts(pr, { opened = null, jobRecord: jr = null, testRecord: tr = null } = {}) {
  const events = [];
  // its head and, once it has left draft, its ready mark (the store decides, part 2), as push, test and ready send them
  const sha = pr.head?.sha;
  if (/^[0-9a-f]{40,64}$/.test(sha || '')) events.push({ at: opened, key: jobKey('head', pr.number, sha), kind: 'job.head', body: headBody(pr.number, sha) });
  if (tr && tr.commit) events.push({ at: tr.written || opened, key: jobKey('tests', pr.number, testsInstance(tr)), kind: 'job.tests', body: testsBody(pr.number, tr) });
  if (pr.draft === false) events.push({ at: tr?.written || opened, key: jobKey('ready', pr.number), kind: 'job.ready', body: { pr: pr.number } });
  if (jr?.data?.blocked) events.push({ at: blockInstance(jr.comment, jr.data.blocked) || opened, key: jobKey('blocked', pr.number, blockInstance(jr.comment, jr.data.blocked)), kind: 'job.blocked', body: { pr: pr.number, by: jr.data.blocked.by, why: jr.data.blocked.why || '' } });
  // A block ARCH ended (the record now says `unblocked`): sent too, so an unblock the live send lost is repaired (the
  // second audit of 7 Dec, finding 4). Keyed by the record's own time; `from_record` lets the store ignore it where the
  // job is not blocked there (a provider-cause hold is not a block this ends).
  else if (jr?.data?.unblocked) events.push({ at: blockInstance(jr.comment) || opened, key: jobKey('unblocked', pr.number, `rec:${blockInstance(jr.comment)}`), kind: 'job.unblocked', body: { pr: pr.number, from_record: true } });
  return events;
}

// A module's standing pass (simulator G6 (b); decision 2, Done clause 3: "its own module tests pass — a recorded standing pass
// at the current tip"). The store proves a module's own tests by its newest job having merged on a pass (reducer.mjs doneOf),
// and a terminal pull request's comments are not read above, so a module converted before the store held its runs stayed
// needs-work in the store and in the build plan, which next-job never offered, and never settled. For each module converted,
// with no work now (workOf: its requirements met, nothing waiting for it) and no job open, whose newest job pull request
// merged, that pull request's test record is read once and sent as its run, under the key the live send uses (a run the store
// holds collapses to a duplicate). The store keeps it on the ended job (reducer.mjs job.tests) and the round boundary settles
// the module where DONE holds; a later signal or an unmet requirement keeps it in the plan, as doneOf reads them. The cost:
// one comments read per such module, at an import or a reconcile only (none where this run's converted check read that
// pull request's comments already: readView's memo), paced as every GitHub read is; on civicsmith at most its converted
// modules with no job open whose newest job merged (73 of its 75 converted in its log of 7 Dec), fewer those with work.
// (reconcile reads no records, so a notice waiting for a module is not work here; the store holds it as a signal, which
// doneOf reads.)
// Its newest job may have closed unmerged instead: a told job that found nothing to change, which doneOf passes over to the
// merged job before it, where the store knows the close found nothing (reducer.mjs job.closed; an older tool's close, and the
// plain close import and reconcile send, do not say so). So, newest first, each job closed unmerged has its job record read once
// (readView's jobRecord, the same comments memo); where it says nothing_to_change, the close is sent so (jobevents.mjs
// closedFact, its own key) and the walk goes on to the job before it; where it does not, the walk stops (doneOf's proof is
// that close: unproven). The merged job it reaches has its pass read as above. The cost on civicsmith's log of 7 Dec: two
// modules end so, each with one such close before a merged job, so at most four reads more (77 in all, at most).
// Returns { passes, nothing }: the pull requests whose pass is read, and those whose close is sent as finding nothing.
function standingPassReads(view) {
  const passes = new Set();
  const nothing = new Set();
  const out = { passes, nothing };
  if (!Array.isArray(view.modules) || typeof view.converted !== 'function' || typeof view.testRecord !== 'function' || typeof view.jobRecord !== 'function') return out;
  const at = (p) => Date.parse(p.created_at || p.merged_at || p.closed_at || 0) || 0;
  for (const m of view.modules) {
    if (!view.converted(m.name) || workOf(view, m.name).any) continue;
    // the module's job pull requests, newest first, as doneOf orders a module's jobs (opening time, then number)
    const jobs = view.prs.filter((p) => (p.head?.ref || '').match(JOB)?.[1] === m.name).sort((a, b) => (at(b) - at(a)) || (b.number - a.number));
    if (jobs.some((p) => p.state === 'open')) continue;
    let i = 0;
    const told = [];
    while (jobs[i] && !jobs[i].merged_at && jobs[i].state === 'closed' && view.jobRecord(jobs[i].number)?.nothing_to_change) told.push(jobs[i++].number);
    for (const n of told) nothing.add(n);
    if (jobs[i]?.merged_at) passes.add(jobs[i].number);
  }
  return out;
}

export function jobFactEvents(ctx, view) {
  const events = [];
  const { passes, nothing } = standingPassReads(view);
  for (const pr of view.prs) {
    const m = (pr.head?.ref || '').match(JOB);
    if (!m) continue;
    const module = m[1];
    const opened = pr.created_at || pr.merged_at || pr.closed_at || now();
    if (pr.state === 'open') {
      const comments = ctx.gh.comments(ctx.slug, pr.number);
      const jb = jobBlockOf(comments)?.data || null;
      const jr = jobRecordOf(comments);
      const tr = testRecordOf(comments)?.data || null;
      events.push({ at: opened, key: jobKey('opened', pr.number), kind: 'job.opened', body: { pr: pr.number, module } });
      events.push({ at: opened, key: jobKey('kind', pr.number), kind: 'job.kind', body: { pr: pr.number, kind: jb?.kind || 'ordinary' } });
      events.push(...jobOwnFacts(pr, { opened, jobRecord: jr, testRecord: tr }));
    } else {
      events.push({ at: opened, key: jobKey('opened', pr.number), kind: 'job.opened', body: { pr: pr.number, module } });
      if (pr.merged_at) {
        events.push({ at: pr.merged_at, key: jobKey('merged', pr.number), kind: 'job.merged', body: { pr: pr.number } });
        // the module's standing pass, after its merge (the store keeps a run of an ended job at the run's own time)
        const tr = passes.has(pr.number) ? view.testRecord(pr.number) : null;
        if (tr && tr.commit) events.push({ at: pr.merged_at, key: jobKey('tests', pr.number, testsInstance(tr)), kind: 'job.tests', body: testsBody(pr.number, tr) });
      } else if (pr.state === 'closed') {
        events.push({ at: pr.closed_at || opened, key: jobKey('closed', pr.number), kind: 'job.closed', body: { pr: pr.number } });
        // a told job's close that found nothing to change, said so (after the plain close, which the store keeps as one)
        if (nothing.has(pr.number)) { const f = closedFact(pr.number, true); events.push({ at: pr.closed_at || opened, key: jobKey('closed', pr.number, f.extra), kind: 'job.closed', body: f.body }); }
      }
    }
  }
  return events;
}

// state import
// ROOT runs this once (re-runnable) to populate the product's state service from the current GitHub state: the
// shared-state records, the module list (with each module's converted state), and every job pull request's GitHub facts
// (opened, tests, blocked, merged or closed). Every event carries a natural idempotency key, so a re-run of unchanged
// facts collapses to duplicates; a fact that changed since an earlier import is a 409 (run `reconcile`). The service folds
// events in sequence order, which must be time order, so the whole batch is sent in ascending time order: the module list
// first, the records last. With an import key each event carries its own time; with an ordinary writer key the service
// refuses the time (403) and the loop lets the service stamp each (the order, and so the fold, is still preserved). The AI's judgment is untouched —
// this copies facts GitHub already holds.
export function importState(ctx, a) {
  // A bulk operation: its many serial GitHub reads yield POINTS_WRITE_RESERVE points of headroom to the role's own writes
  // while it runs, so an essential write never starves behind the import (pace.mjs setBulk; the measured write-starvation fix).
  setBulk(true);
  try { return doImportState(ctx, a); } finally { setBulk(false); }
}
function doImportState(ctx, a) {
  const { cfg, product } = serviceCfg(ctx);
  const opt = { call: ctx.serviceCall, key: process.env.P4_STATE_IMPORT_KEY || process.env.P4_STATE_KEY };
  const { records } = readRecords(ctx.gh, ctx.slug);
  const view = readView(ctx, { records });
  const events = jobFactEvents(ctx, view);
  const times = events.map((e) => e.at).filter(Boolean).sort();
  const earliest = times[0] || now();
  const latest = times[times.length - 1] || now();
  const modules = moduleList(ctx, view);
  events.push({ at: earliest, first: true, key: `import:modules:${sha256hex(JSON.stringify(modules))}`, kind: 'module.declared', body: { modules } });
  for (const [name, rec] of Object.entries(records)) {
    const value = { data: rec.data, words: rec.words || '' };
    events.push({ at: latest, key: `record.put:${name}:${sha256hex(JSON.stringify(value))}`, kind: 'record.put', body: { key: name, data: value } });
  }
  // Sequence order must be time order; the module list sorts before equal-time job events, the records after.
  events.sort((x, y) => (x.at < y.at ? -1 : x.at > y.at ? 1 : x.first ? -1 : y.first ? 1 : 0));
  let created = 0;
  let dup = 0;
  // The service honours an event's own `at` only for an import key. Where the configured key is an ordinary writer key it
  // answers 403 "only an import key may give an event its time"; fall back to letting the service stamp each event's time
  // (now), for this event and the rest. The events are still SENT in time order (sorted above), so the fold order is
  // preserved; only pre-existing facts' recorded times become approximate, which the fail-safe views already tolerate (an
  // uncertain time reads as unknown, never a wrong forced merge — build text 5 §8). The ledger view's historical timings
  // are the only approximate part; current-state views, counts and converted-state are unaffected. An env with an import
  // key keeps the stamped path. reconcile already omits `at` for the same reason.
  let stampable = true;
  const stopped = (e, err, n) => fail(`import stopped at ${e.kind} (${e.key}): ${err.message}. ${n} event(s) were sent; if a GitHub fact changed since an earlier import, run reconcile, else re-run import`);
  for (const e of events) {
    let r;
    try {
      r = serviceAppend(cfg, { key: e.key, kind: e.kind, body: e.body, ...(stampable ? { at: e.at } : {}) }, opt);
    } catch (err) {
      if (!stampable || !/only an import key may give an event its time/.test(err.message || '')) stopped(e, err, created + dup);
      stampable = false;
      ctx.log("the state key may not set an event's time; letting the service stamp each — pre-existing job timings become approximate (the ledger view only)");
      try {
        r = serviceAppend(cfg, { key: e.key, kind: e.kind, body: e.body }, opt);
      } catch (err2) {
        stopped(e, err2, created + dup);
      }
    }
    if (r?.duplicate) dup++; else created++;
  }
  ctx.log(`imported ${view.prs.length} job pull request(s) and ${Object.keys(records).length} record(s) into the ${product} state service: ${created} new event(s), ${dup} already present`);
  return 0;
}

// reconcile
// GitHub wins on PR facts (design part 3 §3); disaster recovery, not the normal path (PR 8). After an outage, the store may be
// missing job events that happened while it was unreachable. reconcile is a read-only check plus explicit corrections (the
// build-plan redesign, item 6): it reads every job pull request's facts as import does (jobFactEvents) and the store's folded
// state once (GET /state), and sends only a fact the store's job does not show; one it shows is matched and not sent again,
// whatever form its event was sent in. (Before the v8 split job.opened carried the job's kind and session and job.merged its
// merger, now facts of their own, and a test run had no cause: re-sent under the same key, each such fact — some 680 on
// civicsmith — was refused as a different event, so every run failed and a real difference was lost among them: X6 of the
// 9 Dec review.) A correction goes under the same natural key import uses, so a fact already in the store is a duplicate. It
// sends no time, so the service stamps each with its own clock and the "older than the newest" constraint never bites — a
// correction after an outage can never be forced into the past; the precise historical time of a late-written fact is not
// guaranteed, which the fail-safe views already tolerate (an uncertain time reads as unknown, never a wrong forced merge). It
// also re-sends the module list (each module's real direct providers, order and converted state) under the shared
// content-hash key, repairing a module's providers the store lacks (the live path is each push's uses refresh, jobevents.mjs
// sendModuleUses) — unchanged, it collapses to a duplicate. It touches no shared-state record (those are not PR facts).
// A fact the store does not show and holds another event under its key for (409) is a conflict: never overwritten, told once,
// plainly, with GitHub's fact and what the store shows; the run goes on, and exits 1 where there was one. Where the store
// cannot be reached nothing more can be recorded, and it fails (decision 6); it is run again once the store answers.
export function reconcileState(ctx) {
  // A bulk operation, like import: its reads yield write-headroom so a role's own writes never starve behind it (pace.mjs).
  setBulk(true);
  try { return doReconcileState(ctx); } finally { setBulk(false); }
}

// What the store's folded job (service/src/reducer.mjs) shows of a fact, by its kind: where it shows it, the fact is held. A
// kind not here (a block, its end, the module list) is sent, and the store answers duplicate or takes it.
const SHOWS = {
  'job.opened': (j, b) => j.module === b.module,
  'job.merged': (j) => j.state === 'merged',
  'job.closed': (j) => j.state === 'closed',
  'job.kind': (j, b) => j.kind === b.kind,
  'job.head': (j, b) => j.head === b.head,
  'job.ready': (j) => !!j.ready_at,
  // a run by its id, else by its written minute, else (an older record) by its result and count
  'job.tests': (j, b) => (j.tests || []).some((t) => t.passed === b.passed
    && (b.run ? t.run === b.run : b.ran_at ? t.ran_at === b.ran_at : (t.count ?? null) === (b.count ?? null))),
};
const jobOf = (s, e) => (e.body?.pr != null ? s?.jobs?.[String(e.body.pr)] : null) || null;
export const storeShows = (s, e) => { const j = jobOf(s, e); return !!(j && SHOWS[e.kind]?.(j, e.body)); };
const storeSays = (s, e) => {
  const j = jobOf(s, e);
  return j ? `the job of ${j.module}, ${j.state}${j.kind ? `, ${j.kind}` : ''}${j.head ? `, at ${String(j.head).slice(0, 10)}` : ''}${j.tests?.length ? `, ${j.tests.length} run(s)` : ''}` : 'no such job';
};

function doReconcileState(ctx) {
  const { cfg, product } = serviceCfg(ctx);
  const opt = { call: ctx.serviceCall }; // the writer key; no `at`, so the import key is not needed
  const view = readView(ctx);
  const events = jobFactEvents(ctx, view);
  const modules = moduleList(ctx, view);
  events.push({ key: `import:modules:${sha256hex(JSON.stringify(modules))}`, kind: 'module.declared', body: { modules } });
  // The check: the store's folded state, read once (an outage fails here, before anything is sent).
  const s = serviceView(cfg, 'state', {}, { call: ctx.serviceCall }) || {};
  let sent = 0;
  let matched = 0;
  let conflicts = 0;
  for (const e of events) {
    if (storeShows(s, e)) { matched += 1; continue; }
    let r;
    try {
      r = serviceAppend(cfg, { key: e.key, kind: e.kind, body: e.body }, opt); // no `at`: the service stamps it now
    } catch (err) {
      if (err?.unreachable) throw notRecorded(`${e.kind} (${e.key})`, err, `reconcile sent ${sent} correction(s)`);
      conflicts += 1;
      ctx.log(`conflict: ${e.kind} of pull request ${e.body?.pr ?? '-'}: GitHub gives ${JSON.stringify(e.body)}; the store shows ${storeSays(s, e)} and keeps its own (${err.message})`);
      continue;
    }
    if (r?.duplicate) matched += 1; else sent += 1;
  }
  ctx.log(`reconciled ${view.prs.length} job pull request(s) against the ${product} state service: ${sent} correction(s) sent, ${matched} already matched${conflicts ? `, ${conflicts} conflict(s) (a fact the store holds differently; each told above)` : ''}`);
  return conflicts ? 1 : 0;
}

/**
 * uses drop-unnamed: ARCH runs this once on a store that holds the rows an earlier tool sent for places outside the standard
 * that name no module, which tell no one (the owner's ruling, 14 Dec 2026). The store drops them set by set, a bounded step a
 * request and the rest in its alarm (POST /uses/drop-unnamed; usestable.mjs usesUnnamedStep); this asks again until it is
 * done, then says what went. A set still arriving, or the base of one, is left: run it again later. Re-runnable.
 */
export function usesDropUnnamed(ctx) {
  const { cfg, product } = serviceCfg(ctx);
  const call = ctx.serviceCall || syncCall;
  let r = {};
  for (let first = true; first || !r.done; first = false) {
    if (!first) (ctx.wait || sleep)(5000);
    r = call(cfg, `/p/${product}/uses/drop-unnamed`, { method: 'POST', body: {} }) || {};
  }
  ctx.log(`uses drop-unnamed (${product}): ${r.rows ?? 0} row(s) of places that name no module dropped from ${r.sets ?? 0} set(s)${r.waiting ? `; ${r.waiting} set(s) still arriving, or the base of one, left: run this again once they are made` : ''}`);
  return 0;
}

// uses migrate [--write-copies] [--dry-run]
// The one-shot, re-runnable bulk move of a product's already-converted modules' uses data into the store (build-plan
// redesign PR 11; the owner's 6 Dec directive: one worker, not a Process4 job per module). ROOT or ARCH runs it once on the
// service backend. At the tranche branch's tip (main where there is none) it reads every module's uses file and:
// (1) sends each as its uses set at the tip — bounded slices of rows and a header, however large the file (the owner's
// Decision C; usesstore.mjs usesSet, as the merge path jobevents.mjs sendUsesProjections sends it), each under its natural
// key. A module the store already holds as a complete set of the very same uses-file object (blob) and reader is not sent
// again — what its readers match on is the blob — so a re-run collapses to duplicates, and a module whose uses file changed is
// sent as new. Once the service cannot be reached, the run stops there and fails, to be run again once it answers (build-plan
// redesign decision 6: a fact not recorded fails the command; no spool). Then (unless it stopped) it retires the superseded
// whole-block projections (PR 9's
// uses.projected) of every module the store now holds as rows: a tombstone in place of each block's body, its key kept, so
// a re-run retires nothing more (the service's POST /uses/retire; usestable.mjs retirePlan).
// (2) with --write-copies, writes `<module>.copies.json` (the authored home of its `copies`, PR 9) into this checkout for
// each module whose uses file holds hand-written copies and that has no copies file yet, from those copies exactly as the uses
// file holds them; so each uses file, rewritten from the code and that home, is byte for byte the one it is now (asserted:
// the copies the writer reads are the same before and after; a file for which they are not is taken back, as a failure).
// The checkout's files must be the tip's (a p4 branch work branch); the role commits and pushes the files by the ordinary flow (branch, push, open, merge).
// --dry-run sends and writes nothing and says what a run would do. Prints a bounded summary; exit 1 on any failure.
// A bulk mechanical move: no gate, stop or review; it reads GitHub not at all, and its git reads are local.
export function usesMigrate(ctx, a) {
  if (a.mark && a.unmark) fail('say --mark or --unmark, not both');
  if (a.mark) return markMigrated(ctx);
  if (a.unmark) return unmarkMigrated(ctx);
  setBulk(true);
  try { return doUsesMigrate(ctx, a); } finally { setBulk(false); }
}

const NOTES = 10;
const named = (list) => `${list.slice(0, 20).join(', ')}${list.length > 20 ? ` and ${list.length - 20} more` : ''}`;
export const copiesText = (list) => `[\n${list.map((c) => `  ${JSON.stringify(c)}`).join(',\n')}\n]\n`;

/** A branch's newest commit on origin (fetched), or null where origin has no such branch. */
export function branchTip(ctx, b) {
  const f = git(['fetch', '-q', 'origin', `refs/heads/${b}`], { cwd: ctx.root, allowFail: true });
  return f.code === 0 ? git(['rev-parse', 'FETCH_HEAD'], { cwd: ctx.root }) : null;
}

/** The branch the migration reads and its tip: the tranche branch on origin, else main. */
export function migrationTip(ctx, cfg) {
  const at = (b) => { const tip = branchTip(ctx, b); return tip ? { branch: b, tip } : null; };
  const t = cfg.tranche_branch;
  return (t && t !== 'main' && at(t)) || at('main') || fail('neither the tranche branch nor main could be fetched from origin');
}

/** Every module with a uses file at a commit, by name (its file named as usesPath names it, its name one the store takes). */
export function modulesWithUses(root, cfg, commit) {
  const dir = `${dirname(usesPath(cfg, 'x'))}/`;
  const r = git(['ls-tree', '-r', '--name-only', commit, '--', dir], { cwd: root, allowFail: true });
  if (r.code !== 0) return [];
  return r.stdout.split('\n').map((f) => usesFileModule(cfg, f)).filter(Boolean).sort();
}

// The module whose uses file a path is (named as usesPath names it, a name the store takes), or null.
function usesFileModule(cfg, f) {
  if (!f.endsWith('.uses.json')) return null;
  const m = f.slice(f.lastIndexOf('/') + 1, -'.uses.json'.length);
  return /^[a-z0-9-]{1,100}$/.test(m) && usesPath(cfg, m) === f ? m : null;
}

/**
 * Each module's uses data on one line of the store (`line`: 'current', the sets as merged into the tranche branch; 'main',
 * main's sets), as the store puts it together again from its rows (usesread.mjs storeUses): module -> data, or null where it
 * has none there. The modules asked are those the store's index (`idx`, its GET /uses) holds on the line, those it holds as
 * current (main's line answers a module with no set of its own there with its current set), and `extra`. Shared by `uses
 * verify`, which compares them with git's files, and `state export --uses`, which writes them back as files. With `each`,
 * each module's data is handed to `each(module, data)` as its question's sets arrive and none is kept (storeUses `each`): a
 * product's every set held at once runs a machine out of memory.
 */
export function storeLine(ctx, idx, line, extra = [], { each = null } = {}) {
  const onMain = line === 'main' ? Object.keys(idx.branch?.main || {}) : [];
  const modules = [...new Set([...extra, ...Object.keys(idx.modules || {}), ...onMain])].sort();
  if (!modules.length) return each ? [] : new Map();
  return storeUses(ctx, modules, line === 'main' ? { branch: 'main' } : { current: true }, { each });
}

/** The store's uses index (GET /uses), or a plain failure naming why it could not be read and `what` follows. */
export function usesIndexOrFail(ctx, cfg, what) {
  try { return serviceView(cfg, 'uses', {}, { call: ctx.serviceCall }) || {}; } catch (e) { return fail(`the store's uses index could not be read (${String(e.message).slice(0, 200)}); ${what}`); }
}

// state export --uses [--out <dir>] [--main <dir>]
// The way back from store mode (the uses data in the store only, U3; G8): every module's current set written as its uses
// file, put together again from the store's rows exactly as the file it was sent from (usesText), into the checkout's modules
// folder, or into <dir>; with --main <dir>, main's sets into <dir> likewise. It reads the store and writes files; it sends
// nothing. The files are then committed by the ordinary flow, and `uses migrate --unmark` takes the store's mark away, so the
// tool reads them again.
export function exportUses(ctx, a) {
  const { cfg: svcCfg, product } = serviceCfg(ctx);
  for (const k of ['out', 'main']) if (a[k] !== undefined && (typeof a[k] !== 'string' || !a[k])) fail(`say --${k} <dir>`);
  const idx = usesIndexOrFail(ctx, svcCfg, 'nothing is written');
  const cfg = loadConfig(ctx.root) || svcCfg;
  // each line's sets written as their question's sets arrive, none held after (storeLine `each`)
  const put = (line, dir) => {
    let n = 0;
    storeLine(ctx, idx, line, [], {
      each: (m, data) => {
        if (!data) return;
        const file = dir ? join(dir, `${m}.uses.json`) : join(ctx.root, usesPath(cfg, m));
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, usesText(data));
        n += 1;
      },
    });
    return n;
  };
  const cur = put('current', a.out ?? null);
  ctx.log(`wrote ${cur} uses file(s) of ${product}'s current sets into ${a.out ?? dirname(usesPath(cfg, 'x'))}`);
  if (a.main) ctx.log(`wrote ${put('main', a.main)} uses file(s) of main's sets into ${a.main}`);
  return 0;
}

// A uses send that recovers from a timeout: stateservice.mjs sendPatiently, waits injectable (ctx.wait).
const sendPatientlyCtx = (ctx, svcCfg, event) => sendPatiently(svcCfg, event, { call: ctx.serviceCall || syncCall, ...(ctx.wait ? { wait: ctx.wait } : {}) });

// Whether the store has made `set` the module's set on its line (current, or main's) once its parts are sent: asked until it
// says so, for up to a minute, so that a module's set is confirmed whole before the next module's is sent. False where it
// never does (the run then says so and fails, to be run again; nothing later is held back by it).
function confirmed(ctx, svcCfg, module, set, line = null) {
  for (const wait of [0, 2000, 5000, 10000, 20000, 30000]) {
    if (wait) (ctx.wait || sleep)(wait);
    let u;
    try { u = serviceView(svcCfg, 'uses', {}, { call: ctx.serviceCall }) || {}; } catch { continue; }
    const e = line === 'main' ? u.branch?.main?.[module] : u.modules?.[module];
    if (e?.set === set && (e.complete || line === 'main')) return true;
  }
  return false;
}

/**
 * `--modules a,b`: the modules a run is limited to (the owner's decision of 9 Dec: the migration's copy step and check can run
 * on chosen modules, to work on a failure), or null for every module. A name not in `known` stops the run, naming it.
 */
export function chosenModules(a, known) {
  if (a.modules === undefined) return null;
  const only = String(a.modules === true ? '' : a.modules).split(',').map((m) => m.trim()).filter(Boolean);
  if (!only.length) fail('say --modules <module>[,<module>...]');
  const unknown = only.filter((m) => !known.has(m));
  if (unknown.length) fail(`--modules names ${unknown.join(', ')}, which the tip, main and the store hold no uses data of`);
  return new Set(only);
}

// Whether the set the store holds for a module (`at`, as storeUses names it) is not git's file `blob` when put together again:
// true or false, or null where it could not be read back.
function damaged(ctx, module, at, blob) {
  let data;
  try { data = storeUses(ctx, [module], at).get(module); } catch { return null; }
  return !data || blobId(usesText(data), blob) !== blob;
}

function doUsesMigrate(ctx, a) {
  const { cfg: svcCfg, product } = serviceCfg(ctx);
  const dry = !!a['dry-run'];
  const writeCopies = !!a['write-copies'];
  const { branch, tip } = migrationTip(ctx, svcCfg);
  const cfg = loadConfig(ctx.root, tip) || svcCfg;
  // the checkout's TREE must be the tip's (a `p4 branch` work branch adds only an empty first commit, so its tree is the tip's)
  if (writeCopies && !dry && git(['rev-parse', 'HEAD^{tree}'], { cwd: ctx.root }) !== git(['rev-parse', `${tip}^{tree}`], { cwd: ctx.root })) {
    fail(`--write-copies writes into this checkout, whose files must be ${branch}'s tip ${tip.slice(0, 10)}: make a working branch from it first (p4 branch work/<name>) and check it out`);
  }
  const call = { call: ctx.serviceCall };
  // the store's index (module -> its complete set's commit, reader_version, blob): what it already holds, read once
  let idx = {}; let pend = {}; let onMain = {};
  try { const u = serviceView(svcCfg, 'uses', {}, call) || {}; idx = u.modules || {}; pend = u.pending || {}; onMain = u.branch?.main || {}; } catch (e) { ctx.log(`note: the store's uses index could not be read (${e.message}); every uses set is sent`); }
  const atTip = modulesWithUses(ctx.root, cfg, tip);
  const only = chosenModules(a, new Set([...atTip, ...Object.keys(idx), ...Object.keys(onMain)]));
  const modules = only ? atTip.filter((m) => only.has(m)) : atTip;

  const copies = { written: [], toWrite: [], present: 0, none: 0, failed: [] };
  const proj = { sent: 0, duplicate: 0, unsent: 0, failed: 0, unread: 0, slices: 0, toSend: [], changes: 0, bytes: 0, whole: 0, resent: [], unconfirmed: [] };
  const notes = [];
  const note = (x) => { if (notes.length < NOTES) notes.push(x); };
  let outage = false;

  for (const module of modules) {
    // (1) the authored home of the module's copies
    const hand = handCopies(readUses(ctx.root, module, { cfg, ref: tip }));
    const rel = copiesPath(cfg, module);
    if (!hand.length) copies.none += 1;
    else if (readAt(ctx.root, rel, tip) !== null || existsSync(join(ctx.root, rel))) copies.present += 1;
    else if (dry || !writeCopies) copies.toWrite.push(module);
    else {
      const before = JSON.stringify(authoredCopies(ctx.root, module, { cfg }));
      mkdirSync(dirname(join(ctx.root, rel)), { recursive: true });
      writeFileSync(join(ctx.root, rel), copiesText(hand));
      if (JSON.stringify(authoredCopies(ctx.root, module, { cfg })) === before) copies.written.push(module);
      else { rmSync(join(ctx.root, rel)); copies.failed.push(module); note(`${module}: the copies file would change what its uses file says (is the checkout's uses file the tip's?); not written`); }
    }
    // (2) the uses set
    // (a module the store holds at another uses file goes as a change against its set where it can: usesstore.mjs usesSet)
    const held = idx[module];
    const set = usesSet(ctx.root, cfg, tip, module, { held, pending: pend[module] });
    if (!set) { proj.unread += 1; note(`${module}: its uses file does not read as an object; not sent (its readers read the file)`); continue; }
    let send = set;
    if (set.held || (held && held.complete && held.blob === set.blob && held.reader_version === readerPin())) {
      // held: read back whole and compared with git's file, so a set the store holds damaged is sent again (9 Dec: five
      // sets held with characters lost in transit; process/research/uses-whole-timeout-09dec.md)
      const bad = damaged(ctx, module, { current: true }, set.blob);
      if (bad === false) { proj.duplicate += 1; continue; }
      if (bad === null) { proj.unread += 1; note(`${module}: its set in the store could not be read back to check it; not sent again (run again once it can be)`); continue; }
      proj.resent.push(module);
      send = usesSet(ctx.root, cfg, tip, module, { resend: held.set });
    }
    if (dry) { proj.toSend.push(module); continue; }
    if (outage) { proj.unsent += 1; continue; }
    let dup = 0;
    try {
      for (const event of send.events) {
        const r = sendPatientlyCtx(ctx, svcCfg, event);
        if (r?.duplicate) dup += 1;
      }
      if (dup !== send.events.length && !confirmed(ctx, svcCfg, module, send.set)) { proj.unconfirmed.push(module); continue; }
      if (dup === send.events.length) proj.duplicate += 1; else proj.sent += 1;
      proj.slices += send.events.length - 1;
      if (send.delta && dup !== send.events.length) { proj.changes += 1; proj.bytes += send.bytes; proj.whole += send.delta.whole; }
    } catch (e) {
      if (e?.unreachable) { outage = e; proj.unsent += 1; continue; }
      proj.failed += 1;
      note(`${module}: its uses set was refused (${e.message})`);
    }
  }

  // (2b) main's line (the uses data in the store only, U3; the decided safe shape, step 2): every module's uses file at main
  // as its set on the branch `main`, whole with its blob, so a drop restores main's sets from the store once git holds none; a
  // module with a set at the tip and no uses file at main has none there (uses.none), so main's line never reads its current
  // set in its place. A set the store holds there already is skipped, as on the tip's line.
  const line = { main: null, sent: 0, duplicate: 0, none: 0, unsent: 0, failed: 0, unread: 0, toSend: [], resent: [], unconfirmed: [] };
  const mainTip = branchTip(ctx, 'main');
  if (!mainTip) { line.failed += 1; note('main could not be fetched from origin: main\'s sets are not sent; run again once it can be'); }
  else {
    line.main = mainTip;
    const mainCfg = loadConfig(ctx.root, mainTip) || svcCfg;
    const onMainMods = modulesWithUses(ctx.root, mainCfg, mainTip).filter((m) => !only || only.has(m));
    const send = (events, module) => {
      if (dry) { line.toSend.push(module); return; }
      if (outage) { line.unsent += 1; return; }
      try {
        let dup = 0;
        for (const event of events) if (sendPatientlyCtx(ctx, svcCfg, event)?.duplicate) dup += 1;
        const set = events.find((e) => e.kind === 'uses.set')?.body.set;
        if (set && dup !== events.length && !confirmed(ctx, svcCfg, module, set, 'main')) { line.unconfirmed.push(module); return; }
        if (dup === events.length) line.duplicate += 1; else if (events[0].kind === 'uses.none') line.none += 1; else line.sent += 1;
      } catch (e) {
        if (e?.unreachable) { outage = e; line.unsent += 1; return; }
        line.failed += 1;
        note(`${module}: its set on main was refused (${e.message})`);
      }
    };
    for (const module of onMainMods) {
      const set = usesSet(ctx.root, mainCfg, mainTip, module, { branch: 'main', held: onMain[module] });
      if (!set) { line.unread += 1; note(`${module}: its uses file at main does not read as an object; not sent`); continue; }
      if (set.held) {
        const bad = damaged(ctx, module, { branch: 'main' }, set.blob);
        if (bad === false) { line.duplicate += 1; continue; }
        if (bad === null) { line.unread += 1; note(`${module}: its set on main could not be read back to check it; not sent again (run again once it can be)`); continue; }
        line.resent.push(module);
        send(usesSet(ctx.root, mainCfg, mainTip, module, { branch: 'main', resend: onMain[module].set }).events, module);
        continue;
      }
      send(set.events, module);
    }
    for (const module of modules.filter((m) => !onMainMods.includes(m))) {
      if (onMain[module]?.none) { line.duplicate += 1; continue; }
      send([{ key: `uses.none:${module}:main:${mainTip}`, kind: 'uses.none', body: { module, branch: 'main' } }], module);
    }
  }

  // (3) the superseded whole-block projections of the modules now held as rows, retired (tombstones; keys kept)
  const retired = { blocks: 0, bytes: 0, done: false, sets: 0, setBytes: 0 };
  if (!dry && !outage && modules.length) {
    try {
      const now = serviceView(svcCfg, 'uses', {}, call)?.modules || {};
      const complete = modules.filter((m) => now[m]?.complete);
      for (let i = 0; i < complete.length; i += 500) {
        const r = (ctx.serviceCall || syncCall)(svcCfg, `/p/${product}/uses/retire`, { method: 'POST', body: { modules: complete.slice(i, i + 500) } }) || {};
        retired.blocks += r.retired || 0; retired.bytes += r.bytes || 0;
        retired.sets += r.sets?.retired || 0; retired.setBytes += r.sets?.bytes || 0;
      }
      retired.done = complete.length > 0;
    } catch (e) {
      note(`the superseded uses blocks could not be retired (${e.message}); re-run to retire them`);
    }
  }

  for (const n of notes) ctx.log(n);
  const failed = proj.failed + copies.failed.length + line.failed + proj.unconfirmed.length + line.unconfirmed.length;
  if (failed > NOTES) ctx.log(`(${failed - notes.length} more failure(s) not listed)`);
  const head = `uses migrate at ${branch} ${tip.slice(0, 10)} (${product}): ${modules.length} module(s) with a uses file${only ? ` (only those named: ${[...only].join(', ')})` : ''}`;
  const skipped = `${copies.present + copies.none} skipped (${copies.present} already have one, ${copies.none} hold no hand-written copies)`;
  if (dry) {
    ctx.log(`${head}; dry run, nothing sent or written`);
    ctx.log(`copies files: ${copies.toWrite.length} to write${copies.toWrite.length ? ` (${named(copies.toWrite)})` : ''}, ${skipped}`);
    ctx.log(`uses sets: ${proj.toSend.length} to send, ${proj.duplicate} already held${proj.resent.length ? ` (${proj.resent.length} of those to send held damaged: ${proj.resent.join(', ')})` : ''}`);
    if (line.main) ctx.log(`main's sets (main ${line.main.slice(0, 10)}): ${line.toSend.length} to send, ${line.duplicate} already held`);
    return 0;
  }
  ctx.log(head);
  ctx.log(`copies files: ${copies.written.length} written${copies.written.length ? ` (${named(copies.written)})` : ''}, ${skipped}${copies.toWrite.length ? `, ${copies.toWrite.length} to write with --write-copies (${named(copies.toWrite)})` : ''}${copies.failed.length ? `, ${copies.failed.length} failed` : ''}`);
  ctx.log(`uses sets: ${proj.sent} sent (${proj.slices} slice(s)), ${proj.duplicate} duplicate, ${proj.unsent} not sent, ${proj.failed} failed${proj.unread ? `, ${proj.unread} not read` : ''}`);
  for (const [what, l] of [['', proj.resent], [' on main', line.resent]]) if (l.length) ctx.log(`held damaged${what}, sent again whole: ${l.join(', ')}`);
  for (const [what, l] of [['', proj.unconfirmed], [' on main', line.unconfirmed]]) if (l.length) ctx.log(`sent, but not confirmed whole in the store within a minute${what} (run again): ${l.join(', ')}`);
  if (line.main) ctx.log(`main's sets (main ${line.main.slice(0, 10)}): ${line.sent} sent, ${line.none} none, ${line.duplicate} duplicate, ${line.unsent} not sent, ${line.failed} failed${line.unread ? `, ${line.unread} not read` : ''}`);
  if (proj.changes) ctx.log(`${proj.changes} of them sent as changes against the store's sets (${proj.bytes} bytes; whole, ${proj.whole})`);
  if (retired.done) ctx.log(`${retired.blocks} superseded block(s) retired (${retired.bytes} bytes freed)`);
  if (retired.sets) ctx.log(`${retired.sets} part(s) of superseded uses sets retired (${retired.setBytes} bytes freed)`);
  if (copies.written.length) ctx.log(`commit the copies files by the ordinary flow (push rewrites no uses file: each is unchanged), and merge them into ${branch}`);
  if (outage) throw notRecorded(`${proj.unsent} uses set(s)${line.unsent ? ` and ${line.unsent} of main's` : ''}`, outage, copies.written.length ? `wrote ${copies.written.length} copies file(s)` : null);
  return failed ? 1 : 0;
}

// uses migrate --mark
// The last step of the decided safe shape (step 4): `uses.migrated {tip, main, modules}` sent only where the migration's
// two-way check holds still. (a) The store records a passed `uses verify` (the uses-verify record); (b) the checkout's HEAD
// differs from the verified tip only by deleted uses files (ARCH's pull request, development stopped meanwhile) and holds no
// uses file; (c) the store's current sets and main's are still the ones checked; (d) main is still the main checked. Each
// that does not hold is named, and nothing is sent. `tip` is HEAD: the tranche's commit after the deletion.
function markMigrated(ctx) {
  const { cfg: svcCfg } = serviceCfg(ctx);
  const call = { call: ctx.serviceCall };
  const rec = serviceReadRecords(svcCfg, call).records['uses-verify']?.data;
  if (!rec?.passed || !/^[0-9a-f]{40,64}$/.test(rec.tip || '')) fail('--mark refused: the store records no passed uses verify (the uses-verify record); run uses verify first');
  const head = git(['rev-parse', 'HEAD'], { cwd: ctx.root });
  const cfg = loadConfig(ctx.root, head) || svcCfg;
  const differs = [];
  const some = (list) => `${list.slice(0, 5).join(', ')}${list.length > 5 ? ` and ${list.length - 5} more` : ''}`;
  // (b) only uses files deleted since the verified tip, and none left
  const d = git(['diff', '--name-status', '--no-renames', rec.tip, head], { cwd: ctx.root, allowFail: true });
  if (d.code !== 0) differs.push(`the verified tip ${rec.tip.slice(0, 10)} is not a commit here (fetch the tranche branch)`);
  else {
    const other = d.stdout.split('\n').filter(Boolean).filter((l) => { const [st, f] = l.split('\t'); return !(st === 'D' && usesFileModule(cfg, f)); });
    if (other.length) differs.push(`HEAD ${head.slice(0, 10)} differs from the verified tip ${rec.tip.slice(0, 10)} by more than deleted uses files (${some(other.map((l) => l.replace('\t', ' ')))})`);
  }
  const left = modulesWithUses(ctx.root, cfg, head);
  if (left.length) differs.push(`HEAD ${head.slice(0, 10)} still holds the uses file of ${some(left)}`);
  // (c) the store's sets, current and main's, as checked
  const idx = usesIndexOrFail(ctx, svcCfg, 'nothing is sent');
  const changed = (now, then) => [...new Set([...Object.keys(now), ...Object.keys(then || {})])].filter((m) => (now[m] ?? null) !== ((then || {})[m] ?? null)).sort();
  const cur = changed(Object.fromEntries(Object.entries(idx.modules || {}).map(([m, e]) => [m, e.set])), rec.sets);
  if (cur.length) differs.push(`the store's current sets differ from those checked for ${some(cur)}`);
  const onMain = changed(Object.fromEntries(Object.entries(idx.branch?.main || {}).map(([m, e]) => [m, e.none ? null : e.set])), rec.mainSets);
  if (onMain.length) differs.push(`the store's sets on main differ from those checked for ${some(onMain)}`);
  // (d) main as checked
  const main = branchTip(ctx, 'main');
  if (main !== rec.main) differs.push(`main is ${main ? main.slice(0, 10) : 'not to be fetched'}, not the main checked (${String(rec.main).slice(0, 10)})`);
  if (differs.length) fail(`--mark refused: ${differs.join('; ')}`);
  const modules = Object.keys(rec.sets || {}).length;
  try {
    serviceSend(svcCfg, { key: `uses.migrated:${head}:${rec.at}`, kind: 'uses.migrated', body: { tip: head, main: rec.main, modules } }, call);
  } catch (e) {
    throw notRecorded('the mark that the uses data is held in the store alone (uses.migrated)', e);
  }
  ctx.log(`the store records the migration at ${head.slice(0, 10)} (main ${rec.main.slice(0, 10)}, ${modules} module(s)): it is the uses data's one home from here on`);
  return 0;
}

// uses migrate --unmark
// The way back's last step: once `state export --uses` has written every set back as files and those are committed, the
// store's mark is taken away (`uses.unmigrated {tip}`, `tip` HEAD), so the tool reads the uses files again. Keyed by the mark
// it takes away, so a re-run collapses and a later mark can be taken away in its turn.
function unmarkMigrated(ctx) {
  const { cfg: svcCfg } = serviceCfg(ctx);
  const idx = usesIndexOrFail(ctx, svcCfg, 'nothing is sent');
  if (!idx.migrated) { ctx.log('the store records no migration: there is no mark to take away'); return 0; }
  const head = git(['rev-parse', 'HEAD'], { cwd: ctx.root });
  try {
    serviceSend(svcCfg, { key: `uses.unmigrated:${idx.migrated.seq ?? idx.migrated.tip}`, kind: 'uses.unmigrated', body: { tip: head } }, { call: ctx.serviceCall });
  } catch (e) {
    throw notRecorded('that the uses data is held in the uses files again (uses.unmigrated)', e);
  }
  ctx.log(`the store no longer records the migration: the tool reads the uses files committed at ${head.slice(0, 10)}`);
  return 0;
}
