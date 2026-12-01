// Live records-store migration trial (records store, facet 1 — design part 3 §3).
//
// This is NOT part of `npm test`: it reaches the real deployed Cloudflare Worker over the network, so it is a standalone
// script run by hand to prove, end to end on real Cloudflare, the exact path civicsmith-copy will take onto the store:
//   import (GitHub state -> store)  ->  read the store's records and views back  ->  export --to-issue (store -> GitHub)
//   ->  reconcile (idempotent)  ->  an outage-recovery reconcile (one late merge fills in).
//
// The GitHub side is entirely in-memory/local (helpers.mjs: a temp repo with a bare origin, and a fake GitHub), as in the
// unit tests. Only the state-service calls hit the network, and only the live Worker's host is proxy-authed from a session.
// Each run uses a fresh throwaway product (its own Durable Object), so it never touches civicsmith, verify38 or any real
// product, and runs leave only a tiny, inert extra DO behind.
//
// Run:  node tool/test/trial/live-migration.mjs
// Override the host/product:  P4_STATE_URL=... P4_TRIAL_PRODUCT=... node tool/test/trial/live-migration.mjs

import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { exportState, importState, reconcileState } from '../../lib/migrate.mjs';
import { serviceReadRecords, serviceView, serviceEvents, serviceWriteRecord } from '../../lib/stateservice.mjs';
import { PRODUCT_RECORDS, create, readRecords, writeRecord } from '../../lib/state.mjs';
import { block } from '../../lib/github.mjs';
import { JOB_MARK } from '../../lib/round.mjs';
import { TEST_MARK } from '../../lib/testrecord.mjs';
import { loadConfig } from '../../lib/config.mjs';
import { git } from '../../lib/util.mjs';
import { config, converted, ctxFor, fakeGitHub, makeRepo } from '../helpers.mjs';

const URL = process.env.P4_STATE_URL || 'https://p4-state.believeinoakland.workers.dev';
const PRODUCT = process.env.P4_TRIAL_PRODUCT || `trial-${Date.now()}`;
const SLUG = 'o/product';

let pass = 0;
let failed = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass += 1; console.log(`  PASS  ${name}${detail ? ` — ${detail}` : ''}`); }
  else { failed += 1; console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`); }
};
const section = (t) => console.log(`\n== ${t} ==`);

// A civicsmith-shaped GitHub shared state: two converted modules, one merged job (with a passing test record), one open
// job, and realistic shared-state records (roles, round at t3 round 2, waiting-work, standing-notes, an arch handover).
function fixture() {
  const root = makeRepo({
    'process.json': config({ state: { url: URL, product: PRODUCT }, slots: { default: 8, share: 8 } }),
    'process/modules/order.txt': 'dates\norders\n',
    'process/modules/dates.json': { name: 'dates', files: ['src/dates/'], tests: ['test/dates/'], uses: [] },
    'process/modules/orders.json': { name: 'orders', files: ['src/orders/'], tests: ['test/orders/'], uses: ['dates'] },
    'process/modules/dates.md': '- **R1** [met] one\n',
    'process/modules/orders.md': '- **R1** [met] one\n- **R2** [not yet met] two\n',
    'src/dates/index.mjs': 'export const d = 1;\n',
    'src/orders/index.mjs': "import { d } from '../dates/index.mjs';\nexport const o = d;\n",
  });
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  const gh = fakeGitHub();
  converted(gh, ['dates', 'orders']); // merged conversion PRs
  const { issue, records } = create(gh, SLUG, PRODUCT_RECORDS, () => {});
  const src = {
    roles: { data: { process: 'session_p39', arch: 'session_arch', coordinator: 'session_coord', root: 'session_root', watcher: 'session_watch' }, words: '' },
    round: { data: { tranche: 't3', round: 2, areas: ['dates'], modules: [{ name: 'dates', finished: true }, { name: 'orders', finished: false }] }, words: '' },
    'waiting-work': { data: { work: [{ module: 'orders', kind: 'notice', uses: ['dates'] }] }, words: '' },
    'standing-notes': { data: { notes: [] }, words: '' },
    'handover-arch': { data: { role: 'arch', generation: 4 }, words: 'Round 2 open; orders has a notice waiting.' },
  };
  for (const [k, v] of Object.entries(src)) writeRecord(gh, SLUG, issue, records, k, v.data, v.words);
  // a merged ordinary job for dates with a passing test record
  const d2 = gh.createPR(SLUG, { head: 'job/dates.2', base: 'tranche', title: 'dates 2', draft: false });
  Object.assign(d2, { created_at: '2026-11-10T00:00:00Z', state: 'closed', merged_at: '2026-11-10T01:00:00Z' });
  gh.addComment(SLUG, d2.number, block(JOB_MARK, { module: 'dates', kind: 'ordinary', work: ['R1'] }));
  gh.addComment(SLUG, d2.number, block(TEST_MARK, { commit: 'h'.repeat(40), scope: 'whole module', modules: ['dates'], passed: 3, failed: 0, result: 'pass', written: '2026-11-10T00:30Z' }));
  // an open job for orders
  const o2 = gh.createPR(SLUG, { head: 'job/orders.2', base: 'tranche', title: 'orders 2', draft: false });
  Object.assign(o2, { created_at: '2026-11-12T00:00:00Z' });
  return { root, gh, src };
}

console.log(`Live records-store migration trial\n  host:    ${URL}\n  product: ${PRODUCT}`);

const { root, gh, src } = fixture();
const { ctx } = ctxFor(root, gh); // no serviceCall injected -> the real syncCall -> the live Worker
const cfg = loadConfig(root);

section('1a. `state import` is correctly refused without an import-role key (role separation live)');
try {
  importState(ctx, {});
  check('import without an import key is refused', false, 'it was accepted — role separation is NOT enforced');
} catch (e) {
  check('import without an import key is refused (403)', /only an import key may give an event its time/.test(e.message), e.message.slice(0, 120));
}

section('1b. populate the live store by the writer path (record writes + reconcile — no historical times)');
try {
  for (const [key, v] of Object.entries(src)) serviceWriteRecord(cfg, key, v.data, v.words);
  check('all records written to the store', true);
} catch (e) { check('write records to the store', false, e.message); }
try {
  const out = [];
  const { ctx: ctxR } = ctxFor(root, gh, { log: (x) => out.push(String(x)) });
  const rc = reconcileState(ctxR); // job facts + module list, writer role, no `at`
  const line = out.find((l) => /correction\(s\) sent/.test(l)) || '';
  check('reconcile populated job facts + module list', rc === 0, line);
} catch (e) { check('reconcile populate', false, e.message); }

section('2. read the store back (records + views)');
let storeRecords = {};
try {
  storeRecords = serviceReadRecords(cfg).records;
  check('every written record present in the store', Object.keys(src).every((k) => storeRecords[k]), `have ${Object.keys(storeRecords).join(', ')}`);
  check('roles record matches source', JSON.stringify(storeRecords.roles?.data) === JSON.stringify(src.roles.data));
  check('round record matches source', JSON.stringify(storeRecords.round?.data) === JSON.stringify(src.round.data));
  check('handover-arch words preserved', storeRecords['handover-arch']?.words === src['handover-arch'].words);
} catch (e) { check('read records back', false, e.message); }
try {
  const events = serviceEvents(cfg);
  const kinds = events.reduce((m, e) => (m[e.kind] = (m[e.kind] || 0) + 1, m), {});
  check('event log holds the module list', (kinds['module.declared'] || 0) >= 1, JSON.stringify(kinds));
  check('event log holds job facts', (kinds['job.opened'] || 0) >= 1);
} catch (e) { check('read event log', false, e.message); }
for (const view of ['dashboard', 'merge-queue', 'brief', 'statuses', 'ledger']) {
  try { const v = serviceView(cfg, view); check(`view "${view}" returns`, v != null && typeof v === 'object'); }
  catch (e) { check(`view "${view}" returns`, false, e.message); }
}

section('3. export --to-issue: live store -> GitHub (reverse migration / fallback)');
try {
  const gh2 = fakeGitHub();
  const { ctx: ctx2 } = ctxFor(root, gh2);
  const rc = exportState(ctx2, { 'to-issue': true });
  check('export returned 0', rc === 0);
  const back = readRecords(gh2, SLUG).records;
  check('roles round-tripped GitHub->store->GitHub', JSON.stringify(back.roles?.data) === JSON.stringify(src.roles.data));
  check('round round-tripped', JSON.stringify(back.round?.data) === JSON.stringify(src.round.data));
  check('handover-arch words round-tripped', back['handover-arch']?.words === src['handover-arch'].words);
} catch (e) { check('export --to-issue', false, e.message); }

section('4. reconcile is idempotent after the writer-path populate (0 corrections)');
try {
  const out = [];
  const { ctx: ctx3 } = ctxFor(root, gh, { log: (x) => out.push(String(x)) });
  const rc = reconcileState(ctx3);
  const line = out.find((l) => /correction\(s\) sent/.test(l)) || '';
  check('reconcile returned 0 (no conflicts)', rc === 0, line);
  check('reconcile sent 0 corrections', /\b0 correction\(s\) sent/.test(line), line);
} catch (e) { check('reconcile idempotent', false, e.message); }

section('5. outage recovery: a late merge, then reconcile fills exactly it');
try {
  const o2 = gh.s.prs.find((p) => p.head.ref === 'job/orders.2');
  Object.assign(o2, { state: 'closed', merged_at: '2026-11-15T00:00:00Z' });
  const out = [];
  const { ctx: ctx4 } = ctxFor(root, gh, { log: (x) => out.push(String(x)) });
  const rc = reconcileState(ctx4);
  const line = out.find((l) => /correction\(s\) sent/.test(l)) || '';
  check('reconcile returned 0', rc === 0, line);
  check('exactly 1 correction sent (the late merge)', /\b1 correction\(s\) sent/.test(line), line);
} catch (e) { check('outage recovery', false, e.message); }

console.log(`\nResult: ${pass} passed, ${failed} failed. (product ${PRODUCT})`);
process.exit(failed ? 1 : 0);
