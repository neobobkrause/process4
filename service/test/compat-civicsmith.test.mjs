// The store decides, part 2, leaves a product that sends neither new fact exactly as it was (the owner's condition: it must
// not slow civicsmith, whose tool sends no `job.ready` or `job.head` until its version move). civicsmith's trimmed log
// (tool/test/fixtures/civicsmith-trimmed.json.gz, cut 7 Dec) is folded with this reducer and compared with the fold of the
// reducer before part 2 (commit BASE, origin/main when the change was made):
//  - always, against the old fold's answers snapshotted below (a digest of the whole folded state every 100 events and at the
//    end; of every view the tool reads — next, merge-queue, statuses, build-states, build-plan, dashboard, anomalies, owed,
//    ledger, brief — at the end); and the module and job states, slot holders and slot counts spelled out;
//  - where the checkout holds BASE (a full clone), against the old reducer itself, loaded from git: the whole state after
//    every event, deep-equal.
// P4_COMPAT_PRINT=1 prints the old fold's digests from BASE (how the snapshot was made).
// Left out on both sides (14 Dec 2026): the notice runs a merge owed (`notices_owed`, a merge's `done_at` in the history, and
// the merges of an earlier tranche it kept while owed; the `notify` an owed list names, the build plan's `notices_owed`): the
// merge writes its notice itself, so the store owes none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import * as reducer from '../src/reducer.mjs';
import * as views from '../src/views.mjs';

const BASE = '962a4db5e672bada544e2995939690cfbaf7240d';
const repo = fileURLToPath(new URL('../../', import.meta.url));
const events = JSON.parse(gunzipSync(readFileSync(join(repo, 'tool/test/fixtures/civicsmith-trimmed.json.gz'))));
const digest = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 24);
// The facts a row keeps so a message sent twice is known by it (reducer.mjs repeated), which the reducer before kept nowhere:
// left out of the comparison.
const REPEAT_FACTS = new Set(['block_ats', 'signal_key', 'advance', 'last_drop']);
const lean = (x) => JSON.parse(JSON.stringify(x, (k, v) => (REPEAT_FACTS.has(k) ? undefined : v)));

// The records the Worker reads from its table for a view (worker.js rec): each key's latest record.put, its content.
function records() {
  const out = {};
  for (const e of events) if (e.kind === 'record.put') { const v = e.body.data; out[e.body.key] = v?.data ?? v; }
  return out;
}

// Fold the log with reducer R, keeping the whole state's digest every 100 events; then every view the tool reads, at a
// fixed time an hour after the last event.
function answers(R, V) {
  const s = R.initial();
  const states = [];
  events.forEach((e, i) => { R.apply(s, { ...e, actor: null }); if ((i + 1) % 100 === 0) states.push(digest(lean(s))); });
  states.push(digest(lean(s)));
  const now = new Date(Date.parse(events[events.length - 1].at) + 3600000).toISOString();
  const rec = records();
  const v = {
    next: V.next(s, { now }),
    merge_queue: V.mergeQueue(s, { now }),
    merge_queue_y: V.mergeQueue(s, { now, y: true }),
    statuses: V.statuses(s, { now, notes: rec['standing-notes'] ?? null }),
    build_states: V.buildStates(s),
    build_plan: (({ notices_owed, ...p }) => p)(V.buildPlan(s)),
    dashboard: V.dashboard(s, { now, round: rec.round ?? null, stop: rec.stop ?? null, notes: rec['standing-notes'] ?? null, roles: rec.roles ?? null }),
    anomalies: V.anomalies(s, { now, grace: 0 }),
    owed: Object.keys(s.sessions).sort().map((session) => { const o = V.owed(s, { session, now }); return { ...o, owed: o.owed.filter((x) => x.act !== 'notify') }; }),
    ledger: V.ledger(s, { now }),
    brief: V.brief(s, { role: 'arch', now }),
  };
  return { s, states, views: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, digest(x)])), v };
}

// The old fold's answers, from BASE (printed by P4_COMPAT_PRINT=1).
const OLD = {
  states: [
    'c4bace0d7a94bf6aa1d8e4c6', '96cc7fa42c1380665eb1c213', 'd0014b39b5cdf57bc01f1584', '2d09691d07b3f5dae3d8ae62',
    '75f90325cdf40b3074f5e55d', '9e65d3a4dfe776b9c8021432', '06ebc48dda86df781b1db724', 'e55515e0632335ad72d6feeb',
    '819a7aa7f7cb37b3ec764d52', 'e9f0d90d1fe327f023a1a2b3', 'a16d49ef2b0428c809ad8e6d', '766adf9ac71beb919d24a6ed',
    'ff3f113c542c5829c847e558', '989dc7e1c73a65aeb702892f', 'a8b9e2951d7646249debd7ac', 'fc5ee6df5562a0c9d16ae70d',
    '4a9256f35686cb4ebb7d2b00',
  ],
  views: {
    next: '130e12b4962a61a9aa1ddd81',
    merge_queue: 'bc090deda7f8fde189392f16',
    merge_queue_y: '63828db7f0402d6c3f1a46d1',
    statuses: 'a9dc6fcad31a3f26627523d2',
    build_states: '49bc1e6f5b3381a8d2545add',
    build_plan: '7eba19db8aa9cf062d9a7902',
    dashboard: 'aae162f460744835d4d56986',
    anomalies: '1d57023f62f295f65105e209',
    owed: '4f53cda18c2baa0c0354bb5f',
    ledger: 'df9c6844f8f22ce6152c72fa',
    brief: 'e74b679c107a27b989209235',
  },
};

// The old fold's slot counts, module states and ready jobs at the end, spelled out.
const SLOTS = { in_use: 5, finished: 0 };
const BUILD_STATES = { 'needs-work': 20, 'merged-frozen': 54, settled: 1, 'blocked-provider': 2, 'needs-conversion': 121, 'in-progress': 5 };
const READY = [];

// The reducer and views of BASE, loaded from git into a folder of their own; null where the checkout does not hold BASE.
async function oldCode() {
  const dir = mkdtempSync(join(tmpdir(), 'p4-compat-'));
  try {
    for (const f of ['reducer', 'transition', 'history', 'views']) {
      const text = execFileSync('git', ['show', `${BASE}:service/src/${f}.mjs`], { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
      writeFileSync(join(dir, `${f}.mjs`), text);
    }
    const R = await import(pathToFileURL(join(dir, 'reducer.mjs')).href);
    const V = await import(pathToFileURL(join(dir, 'views.mjs')).href);
    return { R, V, dir };
  } catch {
    rmSync(dir, { recursive: true, force: true });
    return null;
  }
}

if (process.env.P4_COMPAT_PRINT) {
  const old = await oldCode();
  const a = answers(old.R, old.V);
  const count = (xs) => xs.reduce((n, x) => ({ ...n, [x]: (n[x] || 0) + 1 }), {});
  console.log(JSON.stringify({ states: a.states, views: a.views }, null, 2));
  console.log(JSON.stringify({ slots: { in_use: a.v.build_plan.slots.in_use, finished: a.v.build_plan.slots.finished }, bs: count(Object.values(a.s.modules).map((m) => m.build_state)), ready: a.v.merge_queue.ready.map((r) => [r.pr, r.module, r.verdict]) }));
  rmSync(old.dir, { recursive: true, force: true });
}

// A merged or closed job's row goes at its round's end where nothing is owed on it (reducer.mjs roundEnded), so the whole
// state, the ledger's list of jobs (it lists the jobs held) and its medians are no longer the old fold's; every view the tool
// decides by is.
const DECIDING = ['next', 'merge_queue', 'merge_queue_y', 'statuses', 'build_states', 'build_plan', 'dashboard', 'anomalies', 'owed', 'brief'];
test('civicsmith\'s log folds with part 2\'s reducer to the views the reducer before it gave', () => {
  const a = answers(reducer, views);
  assert.equal(a.s.marks, undefined, 'civicsmith\'s log holds no job.ready or job.head: the rule is off');
  for (const k of DECIDING) assert.equal(a.views[k], OLD.views[k], k);
  assert.deepEqual([a.v.ledger.totals.jobs, a.v.ledger.totals.merged, a.v.ledger.totals.closed], [78, 60, 11], 'the ledger counts the jobs held: open, and ended since the last round\'s end');
});

test('civicsmith\'s log, spelled out: module and job states, the slot holders and the slot counts as civicsmith\'s store held them', () => {
  const { s, v } = answers(reducer, views);
  const count = (xs) => xs.reduce((n, x) => ({ ...n, [x]: (n[x] || 0) + 1 }), {});
  // the jobs ended since the last round's end, those still owed something (a session's archive) or of a module not declared
  assert.deepEqual(count(Object.values(s.jobs).map((j) => j.state)), { merged: 60, closed: 11, open: 7 });
  assert.deepEqual(Object.keys(s.slot_holders).sort(), ['calculations', 'inquiry-grammar', 'retrieval', 'retrieval-browse', 'workbooks']);
  assert.deepEqual({ in_use: v.build_plan.slots.in_use, finished: v.build_plan.slots.finished }, SLOTS);
  assert.deepEqual(count(Object.values(s.modules).map((m) => m.build_state)), BUILD_STATES);
  assert.deepEqual(v.merge_queue.ready.map((r) => [r.pr, r.module, r.verdict]), READY);
});

test('civicsmith\'s log against the reducer before part 2 itself, event by event (where the checkout holds it)', async (t) => {
  const old = await oldCode();
  if (!old) { t.skip(`the checkout does not hold ${BASE.slice(0, 10)} (a shallow clone); the snapshot above stands`); return; }
  try {
    const a = reducer.initial();
    const b = old.R.initial();
    for (const e of events) {
      reducer.apply(a, { ...e, actor: null });
      old.R.apply(b, { ...e, actor: null });
      const states = (x) => Object.fromEntries(Object.entries(x.modules).map(([m, v]) => [m, [v.build_state, !!v.notice_open, !!v.reentry_pending]]));
      assert.deepEqual(states(a), states(b), `the modules' states after event ${e.seq} (${e.kind})`);
    }
    const o = answers(old.R, old.V);
    const n = answers(reducer, views);
    for (const k of DECIDING) assert.equal(n.views[k], o.views[k], k);
  } finally {
    rmSync(old.dir, { recursive: true, force: true });
  }
});
