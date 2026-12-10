// A measurement, not a test (run: node test/notice-store-measure.mjs [reasons] [bytes of one large reason], or with
// `notice` a whole notice at civicsmith's size, in both forms): one told
// module's set of 20,000 reasons, and one of a single reason of megabytes, sent to the state service on workerd (Miniflare)
// by the tool's own sender through its real call (one child process a request, as a command makes it), read back by
// reasonsOf, and the cost to the store's fold: the index it keeps, the rows an event writes, a refold of the log.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { startService } from '../../service/lib/local.mjs';
import { apply, initial } from '../../service/src/reducer.mjs';
import { reasonsOf, reasonsSet, sendCarried, sendReasons, guardReason, pointer } from '../lib/noticestore.mjs';
import { jobBlockBodies, writeJobBlock, writeNotice } from '../lib/noticecomments.mjs';
import { sendNotices } from '../lib/jobevents.mjs';
import { serviceWriteRecord, syncCall } from '../lib/stateservice.mjs';
import { fakeGitHub } from './helpers.mjs';

const N = Number(process.argv[2] || 20000);
const LARGE = Number(process.argv[3] || 5 * 1024 * 1024);
// a reason as civicsmith's were on 10 Dec: 45,216 of them came to about 20 MB, some 440 characters each
const reason = (i) => ({
  module: 'filings', item: `Filing.field${i % 97}`, kind: 'use',
  places: [{ file: `src/intake/forms/section-${i % 211}/handler-${i}.ts`, line: 10 + (i % 900), in: `handleSection${i}` }],
  before: `{ id: string; status: "open" | "closed"; amount: number; filedAt: string; notes?: string[] } /* ${i} */`.padEnd(150, ' x'),
  after: `{ id: string; status: "open" | "closed" | "held"; amount: number; filedAt: string; notes?: string[] } /* ${i} */`.padEnd(150, ' y'),
});
const ms = (t) => Math.round(performance.now() - t);
const mb = (n) => `${(n / 1048576).toFixed(2)} MB`;

const svc = await startService();
const root = mkdtempSync(join(tmpdir(), 'p4-measure-'));
process.env.P4_STATE_URL = svc.url;
process.env.P4_STATE_KEY = svc.keys.writer;
const get = async (product, path) => (await fetch(`${svc.url}/p/${product}${path}`, { headers: { authorization: `Bearer ${svc.keys.import}` } })).json();
const post = async (product, path) => (await fetch(`${svc.url}/p/${product}${path}`, { method: 'POST', headers: { authorization: `Bearer ${svc.keys.import}` } })).json();

async function measure(product, name, reasons) {
  process.env.P4_PRODUCT = product;
  const ctx = { root, log: () => {} };
  const told = [{ module: 'intake', kind: 'notice', from: 'filings', merged: 4242, uses: reasons }];
  let t = performance.now();
  const set = reasonsSet(4242, 'filings', 'intake', reasons);
  const cut = ms(t);
  const bodies = set.events.reduce((n, e) => n + JSON.stringify(e.body).length, 0);
  t = performance.now();
  const sent = sendReasons(ctx, 4242, told);
  const send = ms(t);
  t = performance.now();
  const again = sendReasons(ctx, 4242, told);
  const rerun = ms(t);
  t = performance.now();
  const back = reasonsOf(ctx, [{ from: 'filings', merged: 4242 }], 'intake');
  const read = ms(t);
  const same = JSON.stringify(back) === JSON.stringify(reasons);
  const state = await get(product, '/state');
  const stats = await get(product, '/stats?bytes=on');
  // the fold alone, in this process: the events as a refold gives them to it (no text)
  const s = initial();
  t = performance.now();
  set.events.forEach((e, i) => { const { text, ...body } = e.body; apply(s, { seq: i + 1, key: e.key, at: '2026-12-10T00:00:00Z', kind: e.kind, body }); });
  const fold = performance.now() - t;
  // a refold of the whole log by the object (SQLite drops each piece's text before the fold reads it), timed from outside:
  // a Worker's own clock does not move while its code runs
  t = performance.now();
  const rb = await post(product, '/admin/rebuild');
  const refold = ms(t);
  console.log(JSON.stringify({
    set: name, reasons: reasons.length, text: mb(set.bytes), events: set.of, event_bodies: mb(bodies), largest_body: Math.max(...set.events.map((e) => JSON.stringify(e.body).length)),
    cut_ms: cut, send_ms: send, sent_events: sent.events, rerun_ms: rerun, rerun_events: again.events, read_ms: read, read_same: same,
    index_bytes: JSON.stringify(state.notice_reasons).length, log_bytes: stats.event_bytes, rows_written_last_event: stats.state.last?.rows ?? null,
    fold_ms_in_process: Number(fold.toFixed(2)), object_refold_ms: refold, refold_how: rb.loaded?.how,
  }, null, 1));
}

// One notice at civicsmith's size of 10 Dec: 45,216 reasons for 117 told modules (one of them 20,000), ten of which have an
// open job. The writes notify makes once the notice is worked out, in the store form (the sets, the job blocks' pointers,
// which job carries which set, the waiting-work record, the notice events) against the comment form's writes on GitHub for
// the same reasons (the job blocks with their spilled parts, the notice comments).
async function notice(product, modules = 117, total = 45216, open = 10) {
  process.env.P4_PRODUCT = product;
  let i = 0;
  const counts = Array.from({ length: modules }, (_, m) => (m === 0 ? 20000 : Math.floor((total - 20000) / (modules - 1)) + (m <= (total - 20000) % (modules - 1) ? 1 : 0)));
  const told = counts.map((n, m) => ({ module: `module-${m}`, kind: 'notice', from: 'filings', merged: 4242, uses: Array.from({ length: n }, () => reason(i++)) }));
  const text = told.reduce((n, t) => n + JSON.stringify(t.uses).length, 0);
  const jobs = told.slice(0, open).map((t, k) => ({ t, pr: 100 + k }));
  // the store form
  const calls = { GET: 0, POST: 0 };
  const ctx = { root, log: () => {}, serviceCall: (cfg, path, o = {}) => { calls[o.method || 'GET'] += 1; return syncCall(cfg, path, o); } };
  const gh = fakeGitHub();
  const writes = (g) => { let n = 0; for (const k of ['addComment', 'editComment']) { const was = g[k]; g[k] = (...a) => { n += 1; return was(...a); }; } return () => n; };
  const storeWrites = writes(gh);
  let t = performance.now();
  const sent = sendReasons(ctx, 4242, told);
  const send = ms(t);
  t = performance.now();
  for (const { t: u, pr } of jobs) {
    const entry = pointer(u.from, 4242, sent.sets.get(`${u.from}:${u.module}`));
    const data = { module: u.module, work: ['notice from filings (pull request 4242)'], kind: 'told', notice_seq: 1, notices: [entry] };
    writeJobBlock(gh, 'o/p', pr, jobBlockBodies((uses) => ({ ...data, uses }), '', [], [guardReason(u.from)]).bodies, []);
    sendCarried(ctx, pr, u.module, [entry]);
  }
  const waiting = told.slice(open).map(({ uses, ...w }) => ({ ...w, ...pointer(w.from, 4242, sent.sets.get(`${w.from}:${w.module}`)) }));
  serviceWriteRecord({}, 'waiting-work', { work: waiting }, '', { call: ctx.serviceCall });
  sendNotices(ctx, 4242, told);
  const rest = ms(t);
  t = performance.now();
  const again = sendReasons(ctx, 4242, told);
  const rerun = ms(t);
  t = performance.now();
  const back = reasonsOf(ctx, [{ from: 'filings', merged: 4242 }], 'module-0');
  const read = ms(t);
  const state = await get(product, '/state');
  // the comment form, on GitHub (counted on a GitHub in memory: its writes, not their time)
  const gh2 = fakeGitHub();
  const commentWrites = writes(gh2);
  let cut = 0;
  for (const { t: u, pr } of jobs) {
    const data = { module: u.module, work: ['notice from filings (pull request 4242)'], kind: 'told', notice_seq: 1, notices: [{ from: u.from, merged: 4242 }] };
    const b = jobBlockBodies((uses) => ({ ...data, uses }), '', [], u.uses);
    cut += b.cut ? 1 : 0;
    writeJobBlock(gh2, 'o/p', pr, b.bodies, []);
  }
  const blocks = commentWrites();
  writeNotice(gh2, 'o/p', 4242, 'filings', told.slice(open).map((u) => [u.module, u.uses]));
  console.log(JSON.stringify({
    notice: `${modules} told modules, ${told.reduce((n, u) => n + u.uses.length, 0)} reasons, ${open} with an open job`, text: mb(text),
    store_form: {
      sets_send_ms: send, set_events: sent.events, other_writes_ms: rest, total_ms: send + rest, store_requests: calls.GET + calls.POST, store_gets: calls.GET, store_posts: calls.POST,
      github_writes: storeWrites(), rerun_sets_ms: rerun, rerun_set_events: again.events, read_20000_reason_set_ms: read, read_same: JSON.stringify(back) === JSON.stringify(told[0].uses),
      index_bytes: JSON.stringify(state.notice_reasons).length + JSON.stringify(state.notice_carried || {}).length, reasons_whole: true,
    },
    comment_form: { github_writes: commentWrites(), job_block_comments: blocks, notice_comments: commentWrites() - blocks, job_blocks_with_reasons_cut: cut, reasons_whole: false },
  }, null, 1));
}

try {
  if (process.argv[2] === 'notice') { await notice('measure-notice'); process.exit(0); }
  await measure('measure-many', `${N} reasons`, Array.from({ length: N }, (_, i) => reason(i)));
  await measure('measure-large', 'one large reason', [{ ...reason(0), before: 'type Big = {\n  "field": string;\n};\n'.repeat(Math.ceil(LARGE / 34)) }]);
} finally {
  await svc.stop();
  rmSync(root, { recursive: true, force: true });
}
