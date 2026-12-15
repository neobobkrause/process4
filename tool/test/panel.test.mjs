// The control panel's HTML renderer (tool/lib/panel.mjs): a pure function from the dashboard and anomalies views to the one
// self-contained page. The tests assert the data reaches the page (values, not exact markup), that it is a whole document,
// and that a near-empty store renders calm empty states without throwing.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderPanel, STALE_MIN } from '../lib/panel.mjs';

// A fully-populated dashboard view, as the panel takes it (tool/lib/build/views.mjs panelData).
const fullDashboard = {
  now: '2026-12-01T12:00:00Z',
  running: true,
  stop: null,
  tranche: 't4',
  round: 1,
  focus: { kind: 'conversions-only', n: null, words: 'convert only' },
  plan: {
    current: { index: 0, kind: 'conversions-only', name: 'Convert every module', focus: 'conversion only — to the standard', condition: 'ends when ARCH judges every module converted', n: null },
    next: [
      { kind: 'ordinary', name: 'Refactor', focus: 'the structural changes you set', condition: 'ends when ARCH judges refactoring complete', n: null },
      { kind: 'ordinary', name: 'Default — flaws & notices', focus: 'unmet requirements and flaws', condition: 'no set end', n: null },
    ],
    done: [],
  },
  plan_progress: { purpose: 'Convert every module', kind: 'conversions-only', total: 61, converted: 42, in_progress: 6, blocked: 4, not_started: 9 },
  slots: { number: 8, in_use: 6, free: 2 },
  jobs: { open: 6, ready: 2, waiting: 1, blocked: 1, merged: 11, closed: 1, next: { module: 'office-readers', kind: 'conversion' }, next_why: null },
  roles: {
    root: { session: 'civicsmith ROOT', title: 'civicsmith ROOT #17', generation: 17, conflict: null },
    arch: { session: 'civicsmith ARCH', title: 'civicsmith ARCH #5', generation: 5, conflict: null },
    coordinator: { session: 'civicsmith coordinator', title: 'civicsmith coordinator #4', generation: 4, conflict: ['s1', 's2'] },
  },
  anomaly_counts: { merged_not_archived: 0, ready_waiting: 1, open_no_session: 0, over_slots: 0, outside_charter: 0, scope_vs_charter: 0 },
  words_recorded: 3,
  latest_words: [
    { at: '2026-12-01T10:00:00Z', marked: true, text: 'Instruction: set a conversions-only purpose, start a fresh tranche.' },
    { at: '2026-11-30T10:00:00Z', marked: true, text: 'Decision: the build plan of purposes, option B.' },
    { at: '2026-11-29T10:00:00Z', marked: false, text: 'just a thought' },
  ],
};

const fullAnomalies = {
  merged_not_archived: [],
  ready_waiting: [{ pr: 231, module: 'office-journeys', ready_since: '2026-12-01T11:46:00Z', waited_min: 14, verdict: 'waits', held_by: ['maps-core (233)'] }],
  open_no_session: [],
  over_slots: null,
  outside_charter: [],
  scope_vs_charter: [],
};

test('renderPanel is a whole, self-contained document with the title', () => {
  const html = renderPanel({ dashboard: fullDashboard, anomalies: fullAnomalies, product: 'civicsmith' });
  assert.ok(html.startsWith('<!doctype html>'), 'starts with a doctype');
  assert.ok(html.includes('<title>Development Control Panel</title>'), 'has the title');
  assert.ok(html.trim().endsWith('</html>'), 'ends with </html>');
  assert.ok(html.includes('<style>') && html.includes('<script>'), 'carries the CSS and JS');
});

test('renderPanel puts the live data onto the page', () => {
  const html = renderPanel({ dashboard: fullDashboard, anomalies: fullAnomalies, product: 'civicsmith' });
  assert.ok(html.includes('civicsmith'), 'the product name');
  assert.ok(html.includes('Convert every module'), 'the current purpose name');
  assert.ok(html.includes('Refactor'), 'a next purpose name');
  assert.ok(html.includes('civicsmith ARCH #5'), 'a role title with generation');
  assert.ok(html.includes('office-readers'), 'the next job module');
  assert.ok(html.includes('42 of 61 modules converted'), 'the build-plan progress readout (Decision: 1, A)');
  assert.ok(html.includes('Instruction: set a conversions-only purpose'), 'a latest word');
  assert.ok(html.includes('rendered 2026-12-01T12:00:00Z'), 'the rendered-now line');
  assert.ok(html.includes('Instruction: stop civicsmith development.'), 'the halt command composed from the product');
  assert.ok(html.includes('office-journeys'), 'an anomaly detail');
  assert.ok(html.includes('conflict'), 'the coordinator role conflict is flagged');
});

test('renderPanel renders the halted state with the stop words, a resume control, and an honest working bar', () => {
  const halted = { ...fullDashboard, running: false, stop: { words: 'stop now please', at: '2026-12-01T09:00:00Z' } };
  const html = renderPanel({ dashboard: halted, anomalies: fullAnomalies, product: 'civicsmith' });
  assert.ok(html.includes('statusbar halted'), 'the strip is halted');
  assert.ok(html.includes('stop now please'), 'the stop words show');
  assert.ok(!html.includes('id="haltBtn"'), 'no halt button while halted');
  // R5.1: a resume/lift control is offered while halted (surface-and-type).
  assert.ok(html.includes('id="resumeBtn"'), 'a lift-the-stop control is offered while halted');
  assert.ok(html.includes('Instruction: lift the stop on civicsmith development.'), 'the lift command is composed from the product');
  // R4.5: under a stop no job is "working" — the bar reads "held (stopped)", not an active working segment.
  assert.ok(html.includes('held (stopped)'), 'the open-jobs bar reads held while halted');
  assert.ok(html.includes('seg-held'), 'the held segment colour is used while halted');
});

test('renderPanel offers a slot-limit control composed from the product and the current number (R5.3)', () => {
  const html = renderPanel({ dashboard: fullDashboard, anomalies: fullAnomalies, product: 'civicsmith' });
  // The Job slots tile is clickable and opens the slot-change dialog, which carries the composed instruction.
  assert.ok(html.includes('class="tile act" id="tileSlots"'), 'the Job slots tile is clickable');
  assert.ok(html.includes('id="slotModal"'), 'a slot-change dialog is offered');
  assert.ok(html.includes('id="slotCmd"'), 'the dialog carries the composed-instruction element');
  assert.ok(html.includes('Instruction: set civicsmith job slots to 8.'), 'the slot command is composed from the product and the current number');
  // While running the open-jobs note reads "working", not held.
  assert.ok(html.includes('working') && !html.includes('held (stopped)'), 'the working label shows while running');
});

test('renderPanel degrades to calm empty states on a near-empty store, without throwing', () => {
  const empty = {
    now: null, running: true, stop: null, tranche: null, round: null, focus: null, plan: null,
    slots: { number: null, in_use: 0, free: null },
    jobs: { open: 0, ready: 0, waiting: 0, blocked: 0, merged: 0, closed: 0, next: null, next_why: 'nothing the charter allows is waiting' },
    roles: {},
    anomaly_counts: { merged_not_archived: 0, ready_waiting: 0, open_no_session: 0, over_slots: 0, outside_charter: 0, scope_vs_charter: 0 },
    words_recorded: 0, latest_words: [],
  };
  const emptyAnom = { merged_not_archived: [], ready_waiting: [], open_no_session: [], over_slots: null, outside_charter: [], scope_vs_charter: [] };
  let html;
  assert.doesNotThrow(() => { html = renderPanel({ dashboard: empty, anomalies: emptyAnom, product: 'thinco' }); });
  assert.ok(html.includes('<title>Development Control Panel</title>'));
  assert.ok(html.trim().endsWith('</html>'));
  assert.ok(html.includes('No purposes set'), 'calm empty plan');
  assert.ok(html.includes('No purpose set'), 'calm empty focus');
  assert.ok(html.includes('No standing roles recorded'), 'calm empty roles');
  assert.ok(html.includes('All clear'), 'all-clear anomalies line');
  assert.ok(html.includes('No words recorded yet'), 'calm empty words');
  assert.ok(html.includes('nothing the charter allows is waiting'), 'the next-why shows when there is no next job');
});

test('renderPanel labels the round tile honestly: "This round" with a round window, else "Overall / to date" (R4.4)', () => {
  const scoped = { ...fullDashboard, jobs: { ...fullDashboard.jobs, window: 'round' } };
  const h1 = renderPanel({ dashboard: scoped, anomalies: fullAnomalies, product: 'civicsmith' });
  assert.ok(h1.includes('>This round<'), 'the round tile reads "This round" when the counts are scoped to the round');
  assert.ok(h1.includes('finished this round'), 'the note says this round');
  // no window (lifetime data) -> honest "Overall / to date", never a "This round" claim over whole-log totals
  const overall = { ...fullDashboard, jobs: { ...fullDashboard.jobs, window: 'overall' } };
  const h2 = renderPanel({ dashboard: overall, anomalies: fullAnomalies, product: 'civicsmith' });
  assert.ok(h2.includes('>Overall<'), 'the round tile reads "Overall" without a round boundary');
  assert.ok(h2.includes('to date'), 'the note says to date');
  assert.ok(!h2.includes('>This round<'), 'it never claims "This round" over to-date totals');
});

test('renderPanel shows "not fed yet" for plan/charter and roles when the store has events but the feeds have not run (R4.3)', () => {
  const notFed = {
    ...fullDashboard, plan: null, focus: null, roles: {},
    feeds: { any: true, plan: false, charter: false, roles: false },
  };
  const html = renderPanel({ dashboard: notFed, anomalies: fullAnomalies, product: 'civicsmith' });
  assert.ok(html.includes('Not fed yet'), 'the focus box says not fed yet');
  assert.ok(html.includes('plan set'), 'it names the plan set command');
  assert.ok(html.includes('the default purpose stands'), 'with no plan or charter the default purpose stands (X1), not a hold');
  assert.ok(html.includes('sessions --from'), 'the roles block names the sessions feed');
  assert.ok(!html.includes('No build plan or charter is recorded'), 'not the bare "none recorded" empty state');
  // a genuinely fresh store (no events) keeps the calm empty states, not "not fed yet"
  const fresh = { ...notFed, feeds: { any: false, plan: false, charter: false, roles: false } };
  const h2 = renderPanel({ dashboard: fresh, anomalies: fullAnomalies, product: 'civicsmith' });
  assert.ok(!h2.includes('Not fed yet'), 'a fresh store does not say not fed yet');
  assert.ok(h2.includes('No standing roles recorded'), 'a fresh store keeps the calm empty roles state');
  assert.ok(h2.includes('the default purpose stands'), 'and says the default purpose stands');
});

test('renderPanel offers a compact stop-at-end-of-this-round checkbox, and a clear control when one is pending', () => {
  // none pending: the compact stop line is a checkbox fixed to THIS round (no arbitrary round-N input), composing the instruction
  const d = { ...fullDashboard, round: 3, round_stop: null };
  const h = renderPanel({ dashboard: d, anomalies: fullAnomalies, product: 'civicsmith' });
  assert.ok(h.includes('id="stopLine"'), 'the compact scheduled-stop line is offered');
  assert.ok(h.includes('id="rsCheck"'), 'it has a this-round checkbox');
  assert.ok(h.includes('id="rspCheck"'), 'it has a this-purpose checkbox');
  assert.ok(!h.includes('id="rsIn"'), 'the arbitrary round-number input is dropped');
  assert.ok(h.includes('id="rsCmd"'), 'it carries the round schedule-instruction element');
  assert.ok(h.includes('Instruction: stop civicsmith development at the end of round 3.'), 'the round command is composed from the current round');
  assert.ok(h.includes('id="rspCmd"'), 'it carries the purpose schedule-instruction element');
  assert.ok(h.includes('Instruction: stop civicsmith development at the end of the current purpose.'), 'the purpose command is composed');
  // pending round-stop: shows the scheduled round and a clear control
  const d2 = { ...fullDashboard, round: 3, round_stop: { round: 5, words: 'stop after round 5' } };
  const h2 = renderPanel({ dashboard: d2, anomalies: fullAnomalies, product: 'civicsmith' });
  assert.ok(h2.includes('round 5'), 'the scheduled round shows');
  assert.ok(h2.includes('id="rsClearCmd"'), 'a clear control is offered while one is pending');
  assert.ok(h2.includes('Instruction: clear the scheduled stop on civicsmith development.'), 'the clear command is composed');
  // pending purpose-stop: shows the scheduled purpose and a clear control
  const d4 = { ...fullDashboard, round: 3, purpose_stop: { purpose: 'Convert every module', words: 'stop after convert' } };
  const h4 = renderPanel({ dashboard: d4, anomalies: fullAnomalies, product: 'civicsmith' });
  assert.ok(h4.includes('Convert every module') && h4.includes('purpose'), 'the scheduled purpose shows');
  assert.ok(h4.includes('id="rsClearCmd"'), 'a clear control is offered for a pending purpose-stop');
  // while halted, the compact schedule line is not shown (the stop already stands)
  const d3 = { ...fullDashboard, running: false, stop: { words: 'stop', at: 'x' }, round_stop: null };
  const h3 = renderPanel({ dashboard: d3, anomalies: fullAnomalies, product: 'civicsmith' });
  assert.ok(!h3.includes('id="rsCheck"'), 'no schedule checkbox while halted');
});

test('renderPanel makes the Open-jobs and Anomalies tiles drill down, listing jobs with status', () => {
  const mq = { ready: [{ pr: 41, module: 'orders', verdict: 'merges', waited_min: 3, held_by: [] }], not_ready: [{ pr: 42, module: 'dates', why: 'blocked by pricing' }] };
  const h = renderPanel({ dashboard: fullDashboard, anomalies: fullAnomalies, mergeQueue: mq, product: 'civicsmith' });
  assert.ok(h.includes('class="tile act" id="tileOpen"'), 'the Open jobs tile is clickable');
  assert.ok(h.includes('id="jobsModal"'), 'the open-jobs drill-down dialog is present');
  assert.ok(h.includes('class="joblegend"') && h.includes('ready to merge') && h.includes('blocked'), 'a colour key is shown at the top');
  assert.ok(h.includes('>orders<') && h.includes('>dates<'), 'each open job is listed by module');
  assert.ok(h.includes('>ready<') && h.includes('>blocked<'), 'each job shows its status');
  assert.ok(h.includes('id="anomModal"'), 'the anomalies drill-down dialog is present');
  // a ready job nothing holds: how long ready; and, where the store says a hold ended later than its pass, how long free
  assert.ok(h.includes('ready 3 min; nothing holds it'), 'no free_min from the store: the words as before');
  const row = (r) => renderPanel({ dashboard: fullDashboard, anomalies: fullAnomalies, mergeQueue: { ready: [{ pr: 41, module: 'orders', verdict: 'merges', held_by: [], ...r }], not_ready: [] }, product: 'civicsmith' });
  assert.ok(row({ waited_min: 28, free_min: 2, free_since: '2026-12-12T10:26:00Z', held_until: { module: 'dates', pr: 40 } }).includes('ready 28 min, free 2 min; nothing holds it'));
  assert.ok(row({ waited_min: 28, free_min: 28 }).includes('ready 28 min; nothing holds it'), 'free as long as ready: said once');
  assert.ok(row({ waited_min: 28, free_min: null }).includes('ready 28 min; nothing holds it'));
});

test('renderPanel handles a wholly missing argument without throwing', () => {
  let html;
  assert.doesNotThrow(() => { html = renderPanel(); });
  assert.ok(html.includes('<title>Development Control Panel</title>'));
  assert.ok(html.trim().endsWith('</html>'));
});

test('renderPanel escapes interpolated text', () => {
  const d = {
    ...fullDashboard,
    plan: { current: { index: 0, kind: 'ordinary', name: '<script>alert(1)</script>', focus: 'a & b', condition: '"quoted"', n: null }, next: [], done: [] },
    latest_words: [{ at: '2026-12-01T10:00:00Z', marked: true, text: 'tom & jerry <b>' }],
  };
  const html = renderPanel({ dashboard: d, anomalies: fullAnomalies, product: 'a<b>c' });
  assert.ok(!html.includes('<script>alert(1)</script>'), 'the raw script tag is escaped');
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'), 'it appears escaped');
  assert.ok(html.includes('tom &amp; jerry &lt;b&gt;'), 'the word is escaped');
});

// The owner's "Decision: as recommended" (4 Dec 2026; process/research/panel-staleness-04dec.md): the status line states the
// render's own time for the page's script to count the age from — never "synced Ns ago" counted from the page load — and the
// page carries a hidden out-of-date banner pointing at Refresh, which the script reveals (panel-oneclick.test.mjs drives it).
test('renderPanel carries the render time for a true age, and a hidden out-of-date banner pointing at Refresh', () => {
  assert.equal(STALE_MIN, 15);
  const html = renderPanel({ dashboard: fullDashboard, anomalies: fullAnomalies, product: 'civicsmith' });
  assert.ok(!/synced (just now|'|\d)/.test(html), 'no "synced Ns ago" counted from the page load');
  assert.match(html, /id="syncLine" data-rendered-at="2026-12-01T12:00:00Z" data-running="1" data-stale-min="15">rendered 2026-12-01T12:00:00Z</);
  assert.match(html, /<div class="stalebar" id="staleBar" role="status" hidden>/, 'the banner is in the page, hidden until the script finds the render old');
  assert.ok(html.includes('id="staleRefresh"'), 'the banner points at Refresh');
  // the script counts from the render time, not from a page-load counter
  assert.ok(html.includes("getAttribute('data-rendered-at')"), 'the ticker reads the render time');
  // halted: the page says so, and the script does not mark it out of date (data-running 0)
  const halted = renderPanel({ dashboard: { ...fullDashboard, running: false, stop: { words: 'stop', at: null } }, product: 'civicsmith' });
  assert.match(halted, /data-running="0"/);
  // no render time: said plainly, with nothing to count from
  const bare = renderPanel({ dashboard: { ...fullDashboard, now: null }, product: 'civicsmith' });
  assert.match(bare, /data-rendered-at="" data-running="1" data-stale-min="15">render time not recorded</);
  const garbled = renderPanel({ dashboard: { ...fullDashboard, now: 'not a time' }, product: 'civicsmith' });
  assert.match(garbled, /data-rendered-at=""/);
});

test('renderPanel shows the roles as the roles record names them: no conflict, the session id where no title is known', () => {
  const fromRecord = {
    ...fullDashboard,
    roles_source: 'record',
    roles: {
      root: { session: 'session_root21', title: null, generation: null, conflict: null, source: 'record' },
      coordinator: { session: 'C29', title: 'civicsmith coordinator #29', generation: 29, conflict: null, source: 'record' },
      process: { session: null, title: null, generation: null, conflict: null, source: 'record' },
    },
  };
  const html = renderPanel({ dashboard: fromRecord, anomalies: fullAnomalies, product: 'civicsmith' });
  assert.ok(html.includes('session_root21'), 'the session id where no session fact names it');
  assert.ok(html.includes('civicsmith coordinator #29'), 'the title where a session fact names it');
  assert.ok(!html.includes('conflict:'), 'no conflict the record does not have');
  assert.match(html, /PROCESS<\/span><span class="s"[^>]*>none recorded</, 'an empty holder reads none recorded');
  // not fed with a record source: names the roles record, not the sessions feed
  const notFed = { ...fromRecord, roles: {}, feeds: { any: true, plan: true, charter: true, roles: false } };
  const h2 = renderPanel({ dashboard: notFed, anomalies: fullAnomalies, product: 'civicsmith' });
  assert.ok(h2.includes('no roles record is written'));
  assert.ok(!h2.includes('sessions --from'));
});

test('renderPanel lists the fed-condition flag (stale-slot) the anomaly tile counts (PR 5); no charter is no anomaly (X1)', () => {
  const anomalies = {
    ready_waiting: [], open_no_session: [], merged_not_archived: [], over_slots: null, outside_charter: [], scope_vs_charter: [],
    stale_slots: [{ pr: 7, module: 'dates', session: 'S9', why: 'the merge owes an archive of S9, which the store does not know; held' }],
    gating_unknown: null,
  };
  const dashboard = { ...fullDashboard, anomaly_counts: { stale_slots: 1, gating_unknown: 0 } };
  const html = renderPanel({ dashboard, anomalies, product: 'civicsmith' });
  assert.match(html, /Session unknown to the store\./);
  assert.match(html, /the merge owes an archive of S9/);
  assert.doesNotMatch(html, /Charter not fed/);
  assert.doesNotMatch(html, /All clear/);
});

// civicsmith 12 Dec (coordinator #58): with the owner's stop standing, the merge queue names a held job's holder as one word
// (`held_by: 'halt'`), not a list; the panel rendered by `dashboard --html` threw on it.
test('the open-jobs list takes a held job whose holder is one word (the owner\'s stop), as well as a list', () => {
  const mq = { ready: [{ pr: 51, module: 'orders', verdict: 'held', waited_min: 3, held_by: 'halt' }, { pr: 52, module: 'dates', verdict: 'waits', held_by: ['pricing (50)'] }], not_ready: [] };
  let h;
  assert.doesNotThrow(() => { h = renderPanel({ dashboard: fullDashboard, anomalies: fullAnomalies, mergeQueue: mq, product: 'civicsmith' }); });
  assert.match(h, /held by halt/);
  assert.match(h, /held by pricing \(50\)/);
});
