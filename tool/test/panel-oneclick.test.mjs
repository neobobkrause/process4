// The control panel's configure-half client behaviour (R5.5): the owner's one-click send, layered on surface-and-type.
// The renderer (panel.test.mjs) checks the HTML; this checks the JS that runs in the page — that the one-click send turns on
// ONLY for the signed-in owner with the comments capability, that it posts the exact instruction through claude.use('comments')
// .create (acting as the viewer, never the page forging a write), and that every other case falls back to copy-and-type.
//
// It drives the real page in Chromium via Playwright, which is installed globally in the build/dev environment but NOT in the
// tool's own dependencies. So it resolves Playwright through the global require and SKIPS cleanly when the browser cannot be
// launched (CI runs node --test with only `typescript` installed) — it never breaks the required run; it proves the behaviour
// wherever a browser is available (the dogfood env, a developer machine).
import assert from 'node:assert/strict';
import { test, before, after } from 'node:test';
import { createRequire } from 'node:module';
import { renderPanel } from '../lib/panel.mjs';

let browser = null, why = '';
before(async () => {
  try {
    const require = createRequire(import.meta.url);
    const m = await import(require.resolve('playwright'));
    const chromium = m.chromium || (m.default && m.default.chromium);
    browser = await chromium.launch({ args: ['--no-sandbox'] });
  } catch (e) { browser = null; why = e && e.message ? e.message : String(e); }
});
after(async () => { if (browser) await browser.close(); });

// A dashboard with the controls present: running (halt), a slot tile, and no scheduled round-stop (the schedule control).
const dash = {
  now: '2026-12-03T00:00:00Z', running: true, stop: null, tranche: 't4', round: 3, round_stop: null,
  focus: null, plan: null, slots: { number: 8, in_use: 6, free: 2 },
  jobs: { open: 6, ready: 2, waiting: 1, blocked: 1, merged: 11, closed: 1, next: null, next_why: null },
  roles: {}, anomaly_counts: {}, latest_words: [],
};
const html = () => renderPanel({ dashboard: dash, anomalies: null, product: 'civicsmith' });

// The page-side stub of the artifact runtime. cfg: {runtime, isOwner, comments, createCode, canSend, sendCode}. It records
// every create() call on window.__posted and every sendToClaude() call on window.__sent so the test can assert which verb
// was used and what was sent, and can make either reject with a given error code. The sendToClaude/canSendToClaude verbs are
// added only when cfg.canSend is set, so the existing tests (no canSend) exercise the plain create() path unchanged.
function stub(cfg) {
  if (!cfg.runtime) { delete window.claude; return; }
  window.__posted = [];
  window.__sent = [];
  const user = { isOwner: () => Promise.resolve(!!cfg.isOwner) };
  const comments = cfg.comments ? {
    anchorFor: (el) => Promise.resolve({ path: 'p', x: 0, y: 0 }),
    create: (opts) => {
      window.__posted.push(opts && opts.text);
      if (cfg.createCode) { const e = new Error(cfg.createCode); e.code = cfg.createCode; return Promise.reject(e); }
      return Promise.resolve({ threadId: 't1', commentId: 'c1' });
    },
  } : null;
  if (comments && cfg.canSend) {
    comments.canSendToClaude = () => Promise.resolve(cfg.canSend);
    comments.sendToClaude = (opts) => {
      window.__sent.push(opts && opts.text);
      if (cfg.sendCode) { const e = new Error(cfg.sendCode); e.code = cfg.sendCode; return Promise.reject(e); }
      return Promise.resolve({ threadId: 't1', commentId: 'c1' });
    };
  }
  window.claude = { use: (name) => Promise.resolve(name === 'user' ? user : name === 'comments' ? comments : null) };
}

// Serve the page over a routed URL and navigate to it: addInitScript runs on goto (not on setContent), so the runtime stub is
// in place before the page's own scripts run.
async function page(cfg, body = html()) {
  const p = await browser.newPage();
  await p.addInitScript(stub, cfg);
  // Serve the panel; abort every other request (the Google-Fonts <link>) so no external fetch can stall the load.
  await p.route('**/*', (route) => route.request().url() === 'https://panel.test/'
    ? route.fulfill({ contentType: 'text/html', body })
    : route.abort());
  await p.goto('https://panel.test/', { waitUntil: 'domcontentloaded' });
  return p;
}

test('no artifact runtime: the one-click send stays hidden; surface-and-type stands alone', async (t) => {
  if (!browser) return t.skip('Playwright/Chromium unavailable: ' + why);
  const p = await page({ runtime: false });
  // the oneclick boxes exist in the markup but never reveal without the runtime
  const anyShown = await p.evaluate(() => [...document.querySelectorAll('.oneclick')].some((b) => !b.hidden));
  assert.equal(anyShown, false, 'no one-click box is revealed');
  // the copy-and-type step still works: open the halt step and the command is there
  await p.click('#haltBtn');
  assert.ok(await p.isVisible('#haltCmd'), 'the halt command words are shown');
  assert.equal((await p.textContent('#haltCmd')).trim(), 'Instruction: stop civicsmith development.');
  // the footnote keeps its surface-and-type wording
  assert.match(await p.textContent('#ocFootnote'), /surface-and-type/);
  await p.close();
});

test('owner + comments: the one-click send turns on, posts the exact instruction, and confirms', async (t) => {
  if (!browser) return t.skip('Playwright/Chromium unavailable: ' + why);
  const p = await page({ runtime: true, isOwner: true, comments: true });
  // the boxes reveal once the capabilities resolve
  await p.waitForFunction(() => [...document.querySelectorAll('.oneclick')].every((b) => !b.hidden) && document.querySelectorAll('.oneclick').length > 0);
  // the footnote and the step header are swapped to the one-click wording
  assert.match(await p.textContent('#ocFootnote'), /one click/);
  // open the halt step, then send
  await p.click('#haltBtn');
  await p.click('#haltStep .oneclick button[data-cmd="haltCmd"]');
  await p.waitForFunction(() => (window.__posted || []).length === 1);
  const posted = await p.evaluate(() => window.__posted);
  assert.deepEqual(posted, ['Instruction: stop civicsmith development.'], 'the exact halt instruction is posted via create()');
  assert.match(await p.textContent('#haltStep .oc-status'), /Sent as your instruction/);
  await p.close();
});

test('owner + comments + Claude reachable: the send uses sendToClaude (posts AND wakes), not a silent create', async (t) => {
  if (!browser) return t.skip('Playwright/Chromium unavailable: ' + why);
  const p = await page({ runtime: true, isOwner: true, comments: true, canSend: 'available' });
  await p.waitForFunction(() => document.querySelector('#haltStep .oneclick') && !document.querySelector('#haltStep .oneclick').hidden);
  await p.click('#haltBtn');
  await p.click('#haltStep .oneclick button[data-cmd="haltCmd"]');
  await p.waitForFunction(() => (window.__sent || []).length === 1);
  assert.deepEqual(await p.evaluate(() => window.__sent), ['Instruction: stop civicsmith development.'], 'the instruction goes through sendToClaude, which wakes the coordinator');
  assert.deepEqual(await p.evaluate(() => window.__posted), [], 'nothing is posted through the silent create() path when Claude is reachable');
  assert.match(await p.textContent('#haltStep .oc-status'), /notified now/, 'the confirmation says the coordinator is notified now');
  await p.close();
});

test('owner + comments, sendToClaude unavailable mid-send: it falls back to a plain create, no double-post', async (t) => {
  if (!browser) return t.skip('Playwright/Chromium unavailable: ' + why);
  // canSendToClaude says available, but sendToClaude then rejects claude_unavailable (nothing posted): fall back to create.
  const p = await page({ runtime: true, isOwner: true, comments: true, canSend: 'available', sendCode: 'claude_unavailable' });
  await p.waitForFunction(() => document.querySelector('#haltStep .oneclick') && !document.querySelector('#haltStep .oneclick').hidden);
  await p.click('#haltBtn');
  await p.click('#haltStep .oneclick button[data-cmd="haltCmd"]');
  await p.waitForFunction(() => (window.__posted || []).length === 1);
  assert.deepEqual(await p.evaluate(() => window.__sent), ['Instruction: stop civicsmith development.'], 'sendToClaude was attempted once');
  assert.deepEqual(await p.evaluate(() => window.__posted), ['Instruction: stop civicsmith development.'], 'the word is not lost: create() posts it exactly once');
  assert.match(await p.textContent('#haltStep .oc-status'), /records it next/, 'the confirmation falls back to the polled wording');
  await p.close();
});

test('owner + comments: the slot dialog send posts the composed instruction with the edited number', async (t) => {
  if (!browser) return t.skip('Playwright/Chromium unavailable: ' + why);
  const p = await page({ runtime: true, isOwner: true, comments: true });
  // clicking the Job slots tile opens the change dialog; its one-click box reveals for the owner
  await p.waitForFunction(() => document.querySelector('#slotModal .oneclick') && !document.querySelector('#slotModal .oneclick').hidden);
  await p.click('#tileSlots');
  assert.ok(await p.isVisible('#slotModal'), 'the slot dialog opens');
  await p.fill('#slotIn', '12');
  await p.click('#slotModal .oneclick button[data-cmd="slotCmd"]');
  await p.waitForFunction(() => (window.__posted || []).length === 1);
  const posted = await p.evaluate(() => window.__posted);
  assert.deepEqual(posted, ['Instruction: set civicsmith job slots to 12.'], 'the composed slot instruction with the edited number is posted');
  await p.close();
});

test('owner + comments: the stop checkbox send posts the stop-at-end-of-this-round instruction', async (t) => {
  if (!browser) return t.skip('Playwright/Chromium unavailable: ' + why);
  const p = await page({ runtime: true, isOwner: true, comments: true });
  // dash has round 3 and no scheduled stop: the checkbox is fixed to THIS round, no round-number input
  await p.waitForFunction(() => document.querySelector('#stopLine .oneclick') && !document.querySelector('#stopLine .oneclick').hidden);
  await p.check('#rsCheck'); // reveals the composed instruction + send/copy
  await p.click('#stopLine .oneclick button[data-cmd="rsCmd"]');
  await p.waitForFunction(() => (window.__posted || []).length === 1);
  const posted = await p.evaluate(() => window.__posted);
  assert.deepEqual(posted, ['Instruction: stop civicsmith development at the end of round 3.'], 'the composed stop-at-end-of-this-round instruction is posted');
  await p.close();
});

test('owner + comments: the stop-at-end-of-this-purpose checkbox send posts its instruction', async (t) => {
  if (!browser) return t.skip('Playwright/Chromium unavailable: ' + why);
  // a plan with a current purpose so the purpose checkbox renders
  const withPlan = { ...dash, plan: { current: { name: 'Convert everything', focus: 'f', condition: 'c' }, next: [] } };
  const p = await browser.newPage();
  await p.addInitScript(stub, { runtime: true, isOwner: true, comments: true });
  const body = renderPanel({ dashboard: withPlan, anomalies: null, mergeQueue: { ready: [], not_ready: [] }, product: 'civicsmith' });
  await p.route('**/*', (route) => route.request().url() === 'https://panel.test/'
    ? route.fulfill({ contentType: 'text/html', body }) : route.abort());
  await p.goto('https://panel.test/', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => document.querySelector('#rspCmdWrap .oneclick') && !document.querySelector('#rspCmdWrap .oneclick').hidden);
  await p.check('#rspCheck');
  await p.click('#rspCmdWrap .oneclick button[data-cmd="rspCmd"]');
  await p.waitForFunction(() => (window.__posted || []).length === 1);
  const posted = await p.evaluate(() => window.__posted);
  assert.deepEqual(posted, ['Instruction: stop civicsmith development at the end of the current purpose.'], 'the composed stop-at-end-of-this-purpose instruction is posted');
  await p.close();
});

test('owner + comments: "Add a purpose" sends the owner intent, not final field text', async (t) => {
  if (!browser) return t.skip('Playwright/Chromium unavailable: ' + why);
  const p = await page({ runtime: true, isOwner: true, comments: true });
  // the add/revise dialog's one-click reveals for the owner; "+ Add a purpose" opens it in add mode
  await p.waitForFunction(() => document.querySelector('#editModal .oneclick') && !document.querySelector('#editModal .oneclick').hidden);
  await p.click('#addBtn');
  assert.ok(await p.isVisible('#editModal'), 'the add dialog opens');
  await p.fill('#fIntent', 'tighten the completion so it finishes only once the citation journeys pass');
  await p.click('#editModal .oneclick button[data-cmd="dlgCmd"]');
  await p.waitForFunction(() => (window.__posted || []).length === 1);
  const posted = await p.evaluate(() => window.__posted);
  assert.deepEqual(posted, ['Instruction: draft the next purpose — intent: tighten the completion so it finishes only once the citation journeys pass.'],
    'the owner intent is posted for the coordinator to draft the precise fields');
  // the one-click confirmation names the coordinator-drafts-and-proposes path (the data-oc-done message)
  assert.match(await p.textContent('#editModal .oc-status'), /drafts the precise/);
  await p.close();
});

test('owner + comments: clicking a purpose card revises it by intent, naming the purpose', async (t) => {
  if (!browser) return t.skip('Playwright/Chromium unavailable: ' + why);
  // a plan with a current purpose so a card is present to click
  const withPlan = { ...dash, plan: { current: { name: 'Convert everything', focus: 'conversion', condition: 'all modules converted' }, next: [] } };
  const p = await browser.newPage();
  await p.addInitScript(stub, { runtime: true, isOwner: true, comments: true });
  const body = renderPanel({ dashboard: withPlan, anomalies: null, product: 'civicsmith' });
  await p.route('**/*', (route) => route.request().url() === 'https://panel.test/'
    ? route.fulfill({ contentType: 'text/html', body }) : route.abort());
  await p.goto('https://panel.test/', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => document.querySelector('#editModal .oneclick') && !document.querySelector('#editModal .oneclick').hidden);
  await p.click('#purposes .purpose'); // the current card
  assert.ok(await p.isVisible('#editModal'), 'the revise dialog opens');
  await p.fill('#fIntent', 'make the condition stricter');
  await p.click('#editModal .oneclick button[data-cmd="dlgCmd"]');
  await p.waitForFunction(() => (window.__posted || []).length === 1);
  const posted = await p.evaluate(() => window.__posted);
  assert.deepEqual(posted, ["Instruction: revise the purpose 'Convert everything' — intent: make the condition stricter."],
    'the revise-by-intent instruction names the purpose and carries the intent');
  await p.close();
});

test('non-owner: the one-click send stays hidden even with the comments capability', async (t) => {
  if (!browser) return t.skip('Playwright/Chromium unavailable: ' + why);
  const p = await page({ runtime: true, isOwner: false, comments: true });
  // give the page a moment to resolve capabilities, then confirm nothing revealed
  await p.waitForTimeout(150);
  const anyShown = await p.evaluate(() => [...document.querySelectorAll('.oneclick')].some((b) => !b.hidden));
  assert.equal(anyShown, false, 'a non-owner never gets the one-click send');
  assert.match(await p.textContent('#ocFootnote'), /surface-and-type/, 'the footnote keeps the surface-and-type wording for a non-owner');
  await p.close();
});

test('comments unavailable: the one-click send stays hidden for the owner', async (t) => {
  if (!browser) return t.skip('Playwright/Chromium unavailable: ' + why);
  const p = await page({ runtime: true, isOwner: true, comments: false });
  await p.waitForTimeout(150);
  const anyShown = await p.evaluate(() => [...document.querySelectorAll('.oneclick')].some((b) => !b.hidden));
  assert.equal(anyShown, false, 'without the comments capability there is no one-click send');
  await p.close();
});

test('consent declined: the send reports it was not posted and re-enables, keeping copy-and-type', async (t) => {
  if (!browser) return t.skip('Playwright/Chromium unavailable: ' + why);
  const p = await page({ runtime: true, isOwner: true, comments: true, createCode: 'consent_required' });
  await p.waitForFunction(() => document.querySelector('#haltStep .oneclick') && !document.querySelector('#haltStep .oneclick').hidden);
  await p.click('#haltBtn');
  await p.click('#haltStep .oneclick button[data-cmd="haltCmd"]');
  await p.waitForFunction(() => /Not sent/.test((document.querySelector('#haltStep .oc-status') || {}).textContent || ''));
  const btnDisabled = await p.evaluate(() => document.querySelector('#haltStep .oneclick button[data-cmd="haltCmd"]').disabled);
  assert.equal(btnDisabled, false, 'the send button is re-enabled so the owner can retry or copy');
  await p.close();
});

// The render's age (the owner's "Decision: as recommended", 4 Dec 2026): the status line counts from the render's own time,
// and a render older than 15 minutes while development runs marks the page out of date, pointing at Refresh.
const at = (minAgo) => new Date(Date.now() - minAgo * 60000).toISOString();
const agedHtml = (minAgo, extra = {}) => renderPanel({ dashboard: { ...dash, now: at(minAgo), ...extra }, anomalies: null, product: 'civicsmith' });
const staleState = (p) => p.evaluate(() => ({
  line: document.getElementById('syncLine').textContent,
  lineStale: document.getElementById('syncLine').classList.contains('stale'),
  bar: !document.getElementById('staleBar').hidden,
  live: document.getElementById('liveTxt').textContent,
}));

test('render age: an old render while running reads its true age and is marked out of date, pointing at Refresh', async (t) => {
  if (!browser) return t.skip('Playwright/Chromium unavailable: ' + why);
  const p = await page({ runtime: false }, agedHtml(125));
  await p.waitForFunction(() => /ago$/.test(document.getElementById('syncLine').textContent));
  const s = await staleState(p);
  assert.match(s.line, /^rendered \S+ · 2 h 5 min ago$/, 'the age counts from the render, not the page load');
  assert.deepEqual([s.lineStale, s.bar, s.live], [true, true, 'Out of date']);
  assert.match(await p.textContent('#staleMsg'), /rendered 2 h 5 min ago while development is running/);
  // the banner's Refresh is the page's Refresh (it starts the re-render/reload)
  await p.route('**/*', (route) => route.abort()); // keep the reload from fetching anything
  await p.click('#staleRefresh');
  assert.equal(await p.getAttribute('#refreshBtn', 'aria-busy'), 'true');
  await p.close();
});

test('render age: a fresh render ticks its age and is not marked out of date', async (t) => {
  if (!browser) return t.skip('Playwright/Chromium unavailable: ' + why);
  const p = await page({ runtime: false }, agedHtml(2));
  await p.waitForFunction(() => /ago$/.test(document.getElementById('syncLine').textContent));
  const s = await staleState(p);
  assert.match(s.line, /^rendered \S+ · 2 min ago$/);
  assert.deepEqual([s.lineStale, s.bar, s.live], [false, false, 'Live']);
  await p.close();
});

test('render age: an old render while development is stopped shows its age but is not marked out of date', async (t) => {
  if (!browser) return t.skip('Playwright/Chromium unavailable: ' + why);
  const p = await page({ runtime: false }, agedHtml(90, { running: false, stop: { words: 'Instruction: stop.', at: null } }));
  await p.waitForFunction(() => /ago$/.test(document.getElementById('syncLine').textContent));
  const s = await staleState(p);
  assert.match(s.line, /1 h 30 min ago$/);
  assert.deepEqual([s.lineStale, s.bar], [false, false]);
  await p.close();
});

test('render age: with no render time the line says so and nothing is marked or thrown', async (t) => {
  if (!browser) return t.skip('Playwright/Chromium unavailable: ' + why);
  const errors = [];
  const p = await browser.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  const body = renderPanel({ dashboard: { ...dash, now: null }, anomalies: null, product: 'civicsmith' });
  await p.route('**/*', (route) => route.request().url() === 'https://panel.test/' ? route.fulfill({ contentType: 'text/html', body }) : route.abort());
  await p.goto('https://panel.test/', { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(1200);
  const s = await staleState(p);
  assert.equal(s.line, 'render time not recorded');
  assert.deepEqual([s.lineStale, s.bar, s.live], [false, false, 'Live']);
  assert.deepEqual(errors, []);
  await p.close();
});
