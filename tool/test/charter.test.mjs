// Stage C supporting records (tool/lib/charter.mjs): the tranche charter (A1) and the owner's words (A4), written to the
// state service on the live path, with an injected transport (no network, no child). A content-hash key makes an identical
// re-send collapse; a write the store does not record fails the command (build-plan redesign decision 6: no spool).
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { charterCmd, charterSetCmd, wordsCmd, scopeWidenCmd, sessionsCmd, planCmd, planSetCmd, planAdvanceCmd } from '../lib/charter.mjs';
import { clearSpool, readSpool } from '../lib/spool.mjs';
import { config, ctxFor, fakeGitHub, makeRepo, productFiles } from './helpers.mjs';

process.env.P4_SPOOL_DIR = mkdtempSync(join(tmpdir(), 'p4-charter-spool-'));

// A fake service: accepts POST /events (returns a fresh seq, or a duplicate), answers GET /state, and records what it got.
// Set `down` to make POST throw an unreachable error (as syncCall's own unreachable does).
function fakeService({ state = {}, records = {}, down = false, conflictKey = null } = {}) {
  const posted = [];
  const call = (_cfg, path, { method = 'GET', body } = {}) => {
    if (method === 'POST' && /\/events$/.test(path)) {
      if (down) { const e = new Error('the state service did not answer'); e.unreachable = true; throw e; }
      if (conflictKey && body?.key === conflictKey) throw new Error('the state service answered 409: that key is already recorded for a different body');
      posted.push(body);
      return { seq: posted.length, at: '2026-12-01T00:00:00Z', duplicate: false };
    }
    if (method === 'GET' && /\/state$/.test(path)) return state;
    if (method === 'GET' && /\/records(\?|$)/.test(path)) return records;
    throw new Error(`fake service: no ${method} ${path}`);
  };
  return { call, posted };
}

// A temp file holding a JSON session listing, for `sessions --from`.
function listingFile(data) {
  const f = join(mkdtempSync(join(tmpdir(), 'p4-sessions-')), 'listing.json');
  writeFileSync(f, JSON.stringify(data));
  return f;
}

const STATE = { state: { url: 'https://svc.example', product: 'proddy' } };
const serviceRepo = () => makeRepo({ ...productFiles(), 'process.json': config(STATE) });

test('charter set sends a charter.set event with the words exactly and a content-hash key', () => {
  clearSpool('proddy');
  const svc = fakeService();
  const { ctx, out } = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: svc.call });
  assert.equal(charterSetCmd(ctx, { kind: 'conversions-only', words: 'Decision: convert everything', _: [] }), 0);
  assert.equal(svc.posted.length, 1);
  const ev = svc.posted[0];
  assert.equal(ev.kind, 'charter.set');
  assert.deepEqual(ev.body, { kind: 'conversions-only', words: 'Decision: convert everything' });
  assert.ok(ev.key.startsWith('charter.set:'));
  assert.ok(out.some((l) => l.includes('recorded the charter (conversions-only)')));
});

test('charter set first-n needs --n and carries it in the body', () => {
  clearSpool('proddy');
  const svc = fakeService();
  const { ctx } = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: svc.call });
  assert.throws(() => charterSetCmd(ctx, { kind: 'first-n', words: 'first eight', _: [] }), /first-n needs --n/);
  assert.equal(svc.posted.length, 0);
  assert.equal(charterSetCmd(ctx, { kind: 'first-n', words: 'first eight', n: '8', _: [] }), 0);
  assert.deepEqual(svc.posted[0].body, { kind: 'first-n', words: 'first eight', n: 8 });
});

test('charter set refuses an unknown kind and sends nothing', () => {
  clearSpool('proddy');
  const svc = fakeService();
  const { ctx } = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: svc.call });
  assert.throws(() => charterSetCmd(ctx, { kind: 'whatever', words: 'x', _: [] }), /--kind/);
  assert.throws(() => charterSetCmd(ctx, { kind: 'ordinary', _: [] }), /--words/);
  assert.equal(svc.posted.length, 0);
});

test('the same charter re-sent uses the same key (an identical re-send collapses)', () => {
  clearSpool('proddy');
  const svc = fakeService();
  const { ctx } = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: svc.call });
  const a = { kind: 'ordinary', words: 'the default', _: [] };
  charterSetCmd(ctx, { ...a });
  charterSetCmd(ctx, { ...a });
  assert.equal(svc.posted[0].key, svc.posted[1].key);
});

test('charter prints the stored charter, or that none is recorded', () => {
  clearSpool('proddy');
  const withCharter = fakeService({ state: { charter: { kind: 'first-n', n: 8, words: 'first eight', at: 't' } } });
  const r1 = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: withCharter.call });
  assert.equal(charterCmd(r1.ctx), 0);
  assert.ok(r1.out.join('\n').includes('"kind": "first-n"'));
  const none = fakeService({ state: { charter: null } });
  const r2 = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: none.call });
  assert.equal(charterCmd(r2.ctx), 0);
  assert.ok(r2.out.includes('no charter recorded'));
});

test('plan set records a plan.set event with the purposes and a content-hash key', () => {
  clearSpool('proddy');
  const svc = fakeService();
  const { ctx, out } = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: svc.call });
  const f = listingFile({ purposes: [
    { kind: 'conversions-only', name: 'Convert every module', condition: 'every module converted' },
    { kind: 'ordinary', name: 'Refactor' },
  ], current: 0 });
  assert.equal(planSetCmd(ctx, { from: f, _: [] }), 0);
  assert.equal(svc.posted.length, 1);
  assert.equal(svc.posted[0].kind, 'plan.set');
  assert.equal(svc.posted[0].body.purposes.length, 2);
  assert.equal(svc.posted[0].body.current, 0);
  assert.ok(svc.posted[0].key.startsWith('plan.set:'));
  assert.ok(out.some((l) => l.includes('recorded the build plan (2 purposes)')));
});

test('plan set takes a purpose set to send no notices as it is, and names it', () => {
  clearSpool('proddy');
  const svc = fakeService();
  const { ctx, out } = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: svc.call });
  const purposes = [{ kind: 'ordinary', name: 'Refactor', notices: 'none' }, { kind: 'ordinary', name: 'Build' }];
  assert.equal(planSetCmd(ctx, { from: listingFile(purposes), _: [] }), 0);
  assert.deepEqual(svc.posted[0].body.purposes, purposes);
  assert.deepEqual(out, ['recorded the build plan (2 purposes); sending no notices: Refactor']);
});

test('plan set accepts a bare array of purposes and defaults current to 0', () => {
  clearSpool('proddy');
  const svc = fakeService();
  const { ctx } = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: svc.call });
  const f = listingFile([{ kind: 'ordinary', name: 'Default' }]);
  assert.equal(planSetCmd(ctx, { from: f, _: [] }), 0);
  assert.deepEqual(svc.posted[0].body, { purposes: [{ kind: 'ordinary', name: 'Default' }], current: 0 });
});

test('plan set refuses a purpose with no name or a bad kind, and no --from, sending nothing', () => {
  clearSpool('proddy');
  const svc = fakeService();
  const { ctx } = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: svc.call });
  assert.throws(() => planSetCmd(ctx, { from: listingFile([{ kind: 'nope', name: 'x' }]), _: [] }), /each purpose needs a name and a kind/);
  assert.throws(() => planSetCmd(ctx, { from: listingFile([{ kind: 'ordinary' }]), _: [] }), /each purpose needs a name/);
  assert.throws(() => planSetCmd(ctx, { _: [] }), /--from/);
  assert.equal(svc.posted.length, 0);
});

test('plan prints the stored build plan, or that none is recorded', () => {
  clearSpool('proddy');
  const withPlan = fakeService({ state: { plan: { purposes: [{ kind: 'ordinary', name: 'Default' }], current: 0 } } });
  const r1 = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: withPlan.call });
  assert.equal(planCmd(r1.ctx), 0);
  assert.ok(r1.out.join('\n').includes('"name": "Default"'));
  const none = fakeService({ state: { plan: null } });
  const r2 = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: none.call });
  assert.equal(planCmd(r2.ctx), 0);
  assert.ok(r2.out.includes('no plan recorded'));
});

test('plan advance sends a plan.advance event with a fresh per-call key; two successive advances each take (neither deduped); --to carries the index', () => {
  clearSpool('proddy');
  const svc = fakeService();
  const { ctx, out } = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: svc.call });
  assert.equal(planAdvanceCmd(ctx, { _: [] }), 0);
  assert.deepEqual(svc.posted[0].body, {});
  assert.equal(svc.posted[0].kind, 'plan.advance');
  assert.ok(svc.posted[0].key.startsWith('plan.advance:'));
  assert.ok(out.some((l) => l.includes('advanced the build plan')));
  // a 2nd bare advance must NOT collapse into the first (finding (c)): it carries a distinct key, so it folds separately
  assert.equal(planAdvanceCmd(ctx, { _: [] }), 0);
  assert.equal(svc.posted.length, 2);
  assert.deepEqual(svc.posted[1].body, {});
  assert.notEqual(svc.posted[0].key, svc.posted[1].key, 'two separate advances must not share a key');
  // --to carries the index and likewise gets its own key
  assert.equal(planAdvanceCmd(ctx, { to: '2', _: [] }), 0);
  assert.deepEqual(svc.posted[2].body, { to: 2 });
  assert.notEqual(svc.posted[1].key, svc.posted[2].key);
  assert.ok(out.some((l) => l.includes('advanced the build plan (to 2)')));
});

test('an advance the store does not record fails the command, nothing spooled; a re-run sends it (decision 6)', () => {
  clearSpool('proddy');
  const down = fakeService({ down: true });
  const { ctx } = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: down.call });
  assert.throws(() => planAdvanceCmd(ctx, { _: [] }), (e) => e.notRecorded && /did not record the advance of the build plan .*run the same command again once the store answers/.test(e.message));
  assert.deepEqual(readSpool('proddy'), []);
  const up = fakeService();
  const { ctx: ctx2 } = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: up.call });
  assert.equal(planAdvanceCmd(ctx2, { _: [] }), 0);
  assert.equal(up.posted.length, 1);
  assert.equal(up.posted[0].kind, 'plan.advance');
});

test('a re-run of an advance the store may have taken sends that same advance, under its key, and makes no second one (part 3)', () => {
  clearSpool('proddy');
  const root = serviceRepo();
  // the store takes the advance but its answer is lost: the command cannot tell, so it fails as not recorded
  const taken = [];
  const lost = (_cfg, path, { method = 'GET', body } = {}) => {
    if (method === 'POST' && /\/events$/.test(path)) { taken.push(body); const e = new Error('the state service did not answer'); e.unreachable = true; throw e; }
    if (method === 'GET' && /\/records(\?|$)/.test(path)) return {};
    throw new Error(`no ${method} ${path}`);
  };
  const r1 = ctxFor(root, fakeGitHub(), { serviceCall: lost });
  assert.throws(() => planAdvanceCmd(r1.ctx, { _: [] }), (e) => e.notRecorded);
  assert.equal(taken.length, 1);
  const up = fakeService();
  const r2 = ctxFor(root, fakeGitHub(), { serviceCall: up.call });
  assert.equal(planAdvanceCmd(r2.ctx, { _: [] }), 0);
  assert.equal(up.posted.length, 1);
  assert.equal(up.posted[0].key, taken[0].key, 'the re-run sends the same advance, so the store folds it once');
  assert.ok(r2.out.some((l) => /could not confirm is recorded, once; no other advance was made/.test(l)));
  // the advance after it is a new act, with a key of its own
  assert.equal(planAdvanceCmd(r2.ctx, { to: '1', _: [] }), 0);
  assert.equal(up.posted.length, 2);
  assert.notEqual(up.posted[1].key, taken[0].key);
  assert.deepEqual(up.posted[1].body, { to: 1 });
  // a refusal (the store answered no) leaves nothing owed: the next run makes a new advance
  const refuse = fakeService({ conflictKey: 'never' });
  const no = (cfg, path, o = {}) => { if (o.method === 'POST') throw new Error('the state service answered 400: bad'); return refuse.call(cfg, path, o); };
  assert.throws(() => planAdvanceCmd(ctxFor(root, fakeGitHub(), { serviceCall: no }).ctx, { _: [] }), /refused the advance/);
  const after = fakeService();
  assert.equal(planAdvanceCmd(ctxFor(root, fakeGitHub(), { serviceCall: after.call }).ctx, { _: [] }), 0);
  assert.ok(after.posted[0].key !== taken[0].key && after.posted[0].key !== up.posted[1].key);
});

test('plan advance arms the owner\'s stop-after-purpose instead of advancing, and drops the note', () => {
  clearSpool('proddy');
  const records = {
    round: { data: { tranche: 't3', round: 1, modules: [] }, words: '' },
    'standing-notes': { data: { notes: [{ kind: 'stop-after-purpose', purpose: 'Convert everything', words: 'stop at the end of the convert purpose', written: '2026-12-03T09:00Z' }] }, words: '' },
  };
  const svc = fakeService({ records });
  const { ctx, out } = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: svc.call });
  assert.equal(planAdvanceCmd(ctx, { _: [] }), 0);
  // the advance is held — no plan.advance event is sent
  assert.ok(!svc.posted.some((e) => e.kind === 'plan.advance'), 'the advance is not sent');
  // the owner's stop was armed
  const stopPut = svc.posted.find((e) => e.kind === 'record.put' && e.body.key === 'stop');
  assert.ok(stopPut && stopPut.body.data.data.stopped === true, 'the stop record was armed');
  assert.equal(stopPut.body.data.data.words, 'stop at the end of the convert purpose', 'with the note\'s words');
  // the fired note was dropped
  const notesPut = svc.posted.find((e) => e.kind === 'record.put' && e.body.key === 'standing-notes');
  assert.ok(notesPut && (notesPut.body.data.data.notes || []).every((n) => n.kind !== 'stop-after-purpose'), 'the fired note was dropped');
  assert.ok(out.some((l) => l.includes('scheduled stop at the end of the current purpose')));
});

test('plan advance proceeds normally when no stop-after-purpose stands', () => {
  clearSpool('proddy');
  const svc = fakeService({ records: { 'standing-notes': { data: { notes: [] }, words: '' } } });
  const { ctx } = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: svc.call });
  assert.equal(planAdvanceCmd(ctx, { _: [] }), 0);
  assert.ok(svc.posted.some((e) => e.kind === 'plan.advance'), 'the advance is sent');
});

test('plan set and plan advance fail plainly with no state service', () => {
  clearSpool('proddy');
  const svc = fakeService();
  const { ctx } = ctxFor(makeRepo(productFiles()), fakeGitHub(), { serviceCall: svc.call });
  assert.throws(() => planSetCmd(ctx, { from: listingFile([{ kind: 'ordinary', name: 'x' }]), _: [] }), /no state service is configured/);
  assert.throws(() => planAdvanceCmd(ctx, { _: [] }), /no state service is configured/);
});

test('words records the owner\'s words, marked or conversation', () => {
  clearSpool('proddy');
  const svc = fakeService();
  const { ctx, out } = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: svc.call });
  assert.equal(wordsCmd(ctx, { where: 'process-session', _: ['Decision: A5, yes; C3, yes'] }), 0);
  assert.deepEqual(svc.posted[0].body, { text: 'Decision: A5, yes; C3, yes', where: 'process-session' });
  assert.equal(svc.posted[0].kind, 'owner.words');
  assert.ok(out.some((l) => l.includes("recorded the owner's words (marked)")));
  assert.equal(wordsCmd(ctx, { _: ['just thinking out loud'] }), 0);
  assert.ok(out.some((l) => l.includes("recorded the owner's words (conversation)")));
});

test('words with no text fails and sends nothing', () => {
  clearSpool('proddy');
  const svc = fakeService();
  const { ctx } = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: svc.call });
  assert.throws(() => wordsCmd(ctx, { _: [] }), /say the words/);
  assert.equal(svc.posted.length, 0);
});

test('a charter the store does not record fails the command, naming it; nothing is spooled (decision 6)', () => {
  clearSpool('proddy');
  const svc = fakeService({ down: true });
  const { ctx } = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: svc.call });
  assert.throws(() => charterSetCmd(ctx, { kind: 'ordinary', words: 'held through an outage', _: [] }), /did not record the charter/);
  assert.deepEqual(readSpool('proddy'), []);
});

test('a report/write fails plainly when no state service is configured', () => {
  clearSpool('proddy');
  const svc = fakeService();
  const { ctx } = ctxFor(makeRepo(productFiles()), fakeGitHub(), { serviceCall: svc.call });
  assert.throws(() => charterSetCmd(ctx, { kind: 'ordinary', words: 'x', _: [] }), /no state service is configured/);
  assert.throws(() => wordsCmd(ctx, { _: ['x'] }), /no state service is configured/);
});

test('scope widen sends a scope.widen event with what and modules, content-hash key', () => {
  clearSpool('proddy');
  const svc = fakeService();
  const { ctx, out } = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: svc.call });
  assert.equal(scopeWidenCmd(ctx, { what: 'add the pdf-pixels fix', modules: 'pdf,pixels', _: [] }), 0);
  assert.equal(svc.posted.length, 1);
  assert.equal(svc.posted[0].kind, 'scope.widen');
  assert.deepEqual(svc.posted[0].body, { what: 'add the pdf-pixels fix', modules: ['pdf', 'pixels'] });
  assert.ok(svc.posted[0].key.startsWith('scope.widen:'));
  assert.ok(out.some((l) => l.includes('recorded the scope widening (pdf, pixels)')));
});

test('scope widen requires --what and sends nothing without it', () => {
  clearSpool('proddy');
  const svc = fakeService();
  const { ctx } = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: svc.call });
  assert.throws(() => scopeWidenCmd(ctx, { modules: 'a', _: [] }), /--what/);
  assert.equal(svc.posted.length, 0);
});

test('sessions --from sends created for each and archived for archived ones, natural keys', () => {
  clearSpool('proddy');
  const svc = fakeService();
  const { ctx, out } = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: svc.call });
  const f = listingFile([
    { session: 'session_aaaaaaaaaaaaaaaa', role: 'arch', title: 'proddy ARCH #1' },
    { session: 'session_bbbbbbbbbbbbbbbb', archived: '2026-12-01T00:00:00Z' },
    { nope: 'no id here' },
  ]);
  assert.equal(sessionsCmd(ctx, { from: f, _: [] }), 0);
  const created = svc.posted.filter((e) => e.kind === 'session.created');
  const archived = svc.posted.filter((e) => e.kind === 'session.archived');
  assert.equal(created.length, 2);
  assert.equal(archived.length, 1);
  assert.equal(created[0].key, 'session.created:session_aaaaaaaaaaaaaaaa');
  assert.deepEqual(created[0].body, { session: 'session_aaaaaaaaaaaaaaaa', role: 'arch', title: 'proddy ARCH #1' });
  assert.equal(archived[0].key, 'session.archived:session_bbbbbbbbbbbbbbbb');
  assert.deepEqual(archived[0].body, { session: 'session_bbbbbbbbbbbbbbbb' });
  assert.ok(out.some((l) => l.includes('2 created, 1 archived') && l.includes('1 skipped')));
});

test('sessions --from accepts {sessions:[...]} and maps field names (session_id, status archived, parent)', () => {
  clearSpool('proddy');
  const svc = fakeService();
  const { ctx } = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: svc.call });
  const f = listingFile({ sessions: [
    { session_id: 'session_cccccccccccccccc', status_bucket: 'SESSION_STATUS_ARCHIVED' },
    { id: 'session_dddddddddddddddd', parent_session_id: 'session_aaaaaaaaaaaaaaaa' },
  ] });
  assert.equal(sessionsCmd(ctx, { from: f, _: [] }), 0);
  const created = svc.posted.filter((e) => e.kind === 'session.created');
  const archived = svc.posted.filter((e) => e.kind === 'session.archived');
  assert.equal(created.length, 2);
  assert.equal(archived.length, 1);
  assert.equal(archived[0].key, 'session.archived:session_cccccccccccccccc');
  assert.deepEqual(created[1].body, { session: 'session_dddddddddddddddd', by: 'session_aaaaaaaaaaaaaaaa' });
});

test('sessions --from links a live job session to its open pull request (job.session) by name, and not a role, walk or archived one', () => {
  clearSpool('proddy');
  const svc = fakeService();
  const gh = fakeGitHub();
  const pr = gh.createPR('o/product', { head: 'job/orders.3', base: 'tranche', draft: true });
  const { ctx, out } = ctxFor(serviceRepo(), gh, { serviceCall: svc.call });
  const f = listingFile([
    { session: 'session_11111111jobsess', title: 'proddy orders #3' },                                  // live job -> linked
    { session: 'session_2222222222walkk', title: 'proddy walk #1' },                                     // a walk: no job pull request -> not linked
    { session: 'session_3333333333archh', role: 'arch', title: 'proddy ARCH #1' },                       // a role (uppercase) -> not linked
    { session: 'session_44444444oldjobb', title: 'proddy orders #3', archived: '2026-12-01T00:00:00Z' }, // archived -> not linked
  ]);
  assert.equal(sessionsCmd(ctx, { from: f, _: [] }), 0);
  const linked = svc.posted.filter((e) => e.kind === 'job.session');
  assert.equal(linked.length, 1);
  assert.equal(linked[0].key, `import:job.session:${pr.number}:session_11111111jobsess`);
  assert.deepEqual(linked[0].body, { pr: pr.number, session: 'session_11111111jobsess' });
  assert.ok(out.some((l) => l.includes('1 linked to a job')));
});

test('sessions --from counts a 409 as refused, not fatal', () => {
  clearSpool('proddy');
  const svc = fakeService({ conflictKey: 'session.created:session_eeeeeeeeeeeeeeee' });
  const { ctx, out } = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: svc.call });
  const f = listingFile([
    { session: 'session_eeeeeeeeeeeeeeee', role: 'arch' },
    { session: 'session_ffffffffffffffff', role: 'coordinator' },
  ]);
  assert.equal(sessionsCmd(ctx, { from: f, _: [] }), 0);
  assert.ok(out.some((l) => l.includes('1 created') && l.includes('1 refused')));
});

test('sessions --from retires an archived session by id even when its created fact conflicts (409)', () => {
  clearSpool('proddy');
  const svc = fakeService({ conflictKey: 'session.created:session_eeeeeeeeeeeeeeee' });
  const { ctx, out } = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: svc.call });
  const f = listingFile([{ session: 'session_eeeeeeeeeeeeeeee', archived: true }]);
  assert.equal(sessionsCmd(ctx, { from: f, _: [] }), 0);
  const archived = svc.posted.filter((e) => e.kind === 'session.archived');
  assert.equal(archived.length, 1);
  assert.equal(archived[0].key, 'session.archived:session_eeeeeeeeeeeeeeee');
  assert.ok(out.some((l) => l.includes('1 archived') && l.includes('1 refused')));
});

test('sessions --from sends session.liveness ended for an entry the listing shows ended (not archived), so its slot frees', () => {
  clearSpool('proddy');
  const svc = fakeService();
  const gh = fakeGitHub();
  gh.createPR('o/product', { head: 'job/orders.3', base: 'tranche', draft: true });
  const { ctx, out } = ctxFor(serviceRepo(), gh, { serviceCall: svc.call });
  const f = listingFile([
    { session: 'session_endedaaaaaaaaaa', title: 'proddy orders #3', status: 'ended' }, // ended: liveness, not linked
    { session: 'session_endedbbbbbbbbbb', live: false },
    { session: 'session_endedcccccccccc', ended_at: '2026-12-01T00:00:00Z' },
    { session: 'session_liveddddddddddd', status: 'running' },                         // live: no liveness fact
    { session: 'session_archeeeeeeeeeee', archived: true, ended: true },               // archived: the archive, no liveness
  ]);
  assert.equal(sessionsCmd(ctx, { from: f, _: [] }), 0);
  const live = svc.posted.filter((e) => e.kind === 'session.liveness');
  assert.deepEqual(live.map((e) => [e.key, e.body]), ['aaaaaaaaaa', 'bbbbbbbbbb', 'cccccccccc'].map((x) => [`session.liveness:session_ended${x}:ended`, { session: `session_ended${x}`, live: false }]));
  assert.equal(svc.posted.filter((e) => e.kind === 'job.session').length, 0, 'an ended session is not linked to a job');
  assert.ok(out.some((l) => l.includes('1 archived') && l.includes('3 ended (its slot freed)')));
});

test('sessions --from fails without a readable file', () => {
  clearSpool('proddy');
  const svc = fakeService();
  const { ctx } = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: svc.call });
  assert.throws(() => sessionsCmd(ctx, { _: [] }), /--from/);
});

test('scope widen and sessions fail plainly with no state service', () => {
  clearSpool('proddy');
  const svc = fakeService();
  const { ctx } = ctxFor(makeRepo(productFiles()), fakeGitHub(), { serviceCall: svc.call });
  assert.throws(() => scopeWidenCmd(ctx, { what: 'x', _: [] }), /no state service is configured/);
  const f = listingFile([{ session: 'session_gggggggggggggggg' }]);
  assert.throws(() => sessionsCmd(ctx, { from: f, _: [] }), /no state service is configured/);
});

test('a scope widening the store does not record fails the command; nothing is spooled (decision 6)', () => {
  clearSpool('proddy');
  const svc = fakeService({ down: true });
  const { ctx } = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: svc.call });
  assert.throws(() => scopeWidenCmd(ctx, { what: 'held through an outage', _: [] }), /did not record the scope widening/);
  assert.deepEqual(readSpool('proddy'), []);
});
