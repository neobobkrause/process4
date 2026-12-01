// Stage C supporting records (tool/lib/charter.mjs): the tranche charter (A1) and the owner's words (A4), written to the
// state service through the spool-aware live path, with an injected transport (no network, no child). A content-hash key
// makes an identical re-send collapse; a service outage spools the write rather than losing it.
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { charterCmd, charterSetCmd, wordsCmd } from '../lib/charter.mjs';
import { clearSpool, readSpool } from '../lib/spool.mjs';
import { config, ctxFor, fakeGitHub, makeRepo, productFiles } from './helpers.mjs';

process.env.P4_SPOOL_DIR = mkdtempSync(join(tmpdir(), 'p4-charter-spool-'));

// A fake service: accepts POST /events (returns a fresh seq, or a duplicate), answers GET /state, and records what it got.
// Set `down` to make POST throw an unreachable error, so the spool catches it (as syncCall's own unreachable does).
function fakeService({ state = {}, down = false } = {}) {
  const posted = [];
  const call = (_cfg, path, { method = 'GET', body } = {}) => {
    if (method === 'POST' && /\/events$/.test(path)) {
      if (down) { const e = new Error('the state service did not answer'); e.unreachable = true; throw e; }
      posted.push(body);
      return { seq: posted.length, at: '2026-12-01T00:00:00Z', duplicate: false };
    }
    if (method === 'GET' && /\/state$/.test(path)) return state;
    throw new Error(`fake service: no ${method} ${path}`);
  };
  return { call, posted };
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

test('a service outage spools the write rather than losing it', () => {
  clearSpool('proddy');
  const svc = fakeService({ down: true });
  const { ctx, out } = ctxFor(serviceRepo(), fakeGitHub(), { serviceCall: svc.call });
  assert.equal(charterSetCmd(ctx, { kind: 'ordinary', words: 'held through an outage', _: [] }), 0);
  assert.ok(out.some((l) => l.includes('spooled')));
  const spooled = readSpool('proddy');
  assert.equal(spooled.length, 1);
  assert.equal(spooled[0].kind, 'charter.set');
  clearSpool('proddy');
});

test('a report/write fails plainly when no state service is configured', () => {
  clearSpool('proddy');
  const svc = fakeService();
  const { ctx } = ctxFor(makeRepo(productFiles()), fakeGitHub(), { serviceCall: svc.call });
  assert.throws(() => charterSetCmd(ctx, { kind: 'ordinary', words: 'x', _: [] }), /no state service is configured/);
  assert.throws(() => wordsCmd(ctx, { _: ['x'] }), /no state service is configured/);
});
