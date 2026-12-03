// The control panel's HTML face (D1): a pure renderer from the dashboard and anomalies views to the one self-contained page
// the coordinator shows the owner — the owner-approved control-panel design, live from the records store, not a sample. It
// binds nothing and reads nothing; `p4 dashboard --html` (tool/lib/reports.mjs) fetches the two views and calls this. The big
// CSS and JS are template constants; only the dynamic data is interpolated, and every interpolated text value is HTML-escaped
// (the data is ours, but escape for correctness and to never break the page). The configure controls are prominent one-click
// tiles (the owner's 3 Dec "Decision: yes"): direct tiles for the slot max and the scheduled round-stop, and an intent tile for
// the round's purpose/focus/completion where the owner expresses intent and the coordinator drafts the precise wording. Each
// tile keeps the surface-and-type fallback and the owner-gated one-click (the configure-half): a click shows the exact words to
// type, and for the signed-in owner a button sends them as his own authenticated comment to the coordinator, who records it —
// nothing acts on its own. Everything degrades to a calm empty state when a field is null or empty, so it never crashes on a
// thin store.

// HTML-escape one value for text or an attribute. Null/undefined become empty.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// The purpose-card markup, shared by the monitor focus and the configure list. `role` is 'current' or 'next'; a next card
// carries its index and the up/down controls (their disabled state is fixed on load by renumber()).
function purposeCard(p, role, i) {
  const name = p?.name ?? '(unnamed purpose)';
  const focus = p?.focus ?? null;
  const cond = p?.condition ?? null;
  const attrs = `data-name="${esc(name)}" data-focus="${esc(focus ?? '')}" data-cond="${esc(cond ?? '')}"`;
  const ord = role === 'current' ? '▸' : String((i ?? 0) + 1);
  const tag = role === 'current' ? ' <span class="tag">current</span>' : '';
  const ctrls = role === 'current' ? '' :
    `<div class="ctrls"><button class="ic up" title="Move up">↑</button><button class="ic down" title="Move down">↓</button></div>`;
  return `<div class="purpose${role === 'current' ? ' current' : ''}" tabindex="0" role="button"${role === 'next' ? ` data-i="${esc(i)}"` : ''} ${attrs}>
          <div class="ord">${ord}</div>
          <div class="body">
            <div class="nm">${esc(name)}${tag}</div>
            <div class="foc"><b>Focus:</b> ${focus ? esc(focus) : '<span style="color:var(--muted)">not set</span>'}</div>
            <div class="cond"><b>Completion:</b> ${cond ? esc(cond) : '<span style="color:var(--muted)">not set</span>'}</div>
            <div class="hint">Click to edit</div>
          </div>${ctrls}
        </div>`;
}

// The human label and severity for an anomaly kind, and the detail-row text builders.
const SEV = { ready_waiting: 'warn', open_no_session: 'bad', merged_not_archived: 'warn', over_slots: 'bad', outside_charter: 'bad', scope_vs_charter: 'warn' };
const NOTE = {
  ready_waiting: 'ready but waiting',
  open_no_session: 'open with no session',
  merged_not_archived: 'merged, not archived',
  over_slots: 'over the slot limit',
  outside_charter: 'work outside the charter',
  scope_vs_charter: 'scope widened past the charter',
};

function anomRow(sev, title, sub) {
  return `<div class="anom"><span class="sev sev-${sev}"></span><div class="txt"><b>${esc(title)}</b> <span class="sub">${sub}</span></div></div>`;
}

// Render the anomalies detail lists (the `anomalies` view object). All empty → the all-clear line.
function anomaliesHtml(an) {
  const a = an || {};
  const rows = [];
  for (const x of a.ready_waiting || []) {
    rows.push(anomRow('warn', `Ready, but still waiting${x.waited_min != null ? ` — ${esc(x.waited_min)} min.` : '.'}`,
      `Job for <b>${esc(x.module)}</b>${x.pr != null ? ` (${esc(x.pr)})` : ''}: ${esc(x.verdict)}.${(x.held_by && x.held_by.length) ? ` Held by ${esc(x.held_by.join(', '))}.` : ''}`));
  }
  for (const x of a.open_no_session || []) {
    rows.push(anomRow('bad', `Open with no session${x.for_min != null ? ` — ${esc(x.for_min)} min.` : '.'}`,
      `A job is open for <b>${esc(x.module)}</b>${x.pr != null ? ` (${esc(x.pr)})` : ''} but no session is recorded${x.why ? `: ${esc(x.why)}` : ' — it should be started or recorded blocked.'}`));
  }
  for (const x of a.merged_not_archived || []) {
    rows.push(anomRow('warn', `Merged but not archived${x.for_min != null ? ` — ${esc(x.for_min)} min.` : '.'}`,
      `<b>${esc(x.module)}</b>${x.pr != null ? ` (${esc(x.pr)})` : ''}, session ${esc(x.session)}.`));
  }
  for (const x of a.outside_charter || []) {
    rows.push(anomRow('bad', 'Work outside the charter.',
      `<b>${esc(x.module)}</b>${x.pr != null ? ` (${esc(x.pr)})` : ''}: ${esc(x.kind)} work; charter is ${esc(x.charter)}.`));
  }
  for (const x of a.scope_vs_charter || []) {
    rows.push(anomRow('warn', 'Scope widened past the charter.',
      `${esc(x.widened)}${x.by ? ` by ${esc(x.by)}` : ''}${x.at ? ` at ${esc(x.at)}` : ''}.`));
  }
  if (a.over_slots) rows.push(anomRow('bad', 'Over the slot limit.', `${esc(a.over_slots.in_use)} in use of ${esc(a.over_slots.number)}.`));
  if (!rows.length) return `<div class="allclear"><span class="sev"></span>All clear — the records show nothing off.</div>`;
  return rows.join('\n        ');
}

// The standing-roles block, in a stable display order with any extra roles after.
const ROLE_ORDER = ['root', 'watcher', 'arch', 'coordinator', 'process'];
const ROLE_LABEL = { root: 'ROOT', watcher: 'Watcher', arch: 'ARCH', coordinator: 'Coordinator', process: 'PROCESS' };
function rolesHtml(roles, feeds) {
  const r = roles || {};
  const keys = [...ROLE_ORDER.filter((k) => k in r), ...Object.keys(r).filter((k) => !ROLE_ORDER.includes(k))];
  // R4.3: no roles AND the store has events but the session feed has not run → "not fed yet", not "none". The session facts
  // are store-only; ARCH feeds them with `sessions --from` after a bring-up, so name that rather than imply there are none.
  if (!keys.length && feeds?.any && !feeds?.roles) return `<span class="r" style="grid-column:1 / -1;color:var(--muted)">Not fed yet — ARCH runs <code>sessions --from</code> to populate the roles from the session listing.</span>`;
  if (!keys.length) return `<span class="r" style="grid-column:1 / -1;color:var(--muted)">No standing roles recorded.</span>`;
  return keys.map((k) => {
    const v = r[k] || {};
    const label = ROLE_LABEL[k] || (k.charAt(0).toUpperCase() + k.slice(1));
    const who = v.title || v.session || '—';
    const gen = v.generation != null ? ` <span class="gen">#${esc(v.generation)}</span>` : '';
    const conflict = v.conflict ? ` <span class="gen" style="color:var(--bad)">conflict: ${esc(v.conflict.length)} claims</span>` : '';
    return `<span class="r">${esc(label)}</span><span class="s">${esc(who)}${gen}${conflict}</span>`;
  }).join('\n        ');
}

// The monitor focus box (This tranche & round): the current purpose, or the charter as a fallback, or a calm empty state.
function focusBoxHtml(d) {
  const cur = d.plan?.current || null;
  if (cur) {
    return `<div class="focus">
        <div class="kind"><span class="pill">Purpose</span> ${esc(cur.name)}</div>
        <div class="fline"><span class="fl">Focus</span> ${cur.focus ? esc(cur.focus) : 'not set'}</div>
        <div class="fline"><span class="fl">Completion</span> ${cur.condition ? esc(cur.condition) : 'not set'}</div>
      </div>`;
  }
  if (d.focus) {
    return `<div class="focus">
        <div class="kind"><span class="pill">Purpose</span> ${esc(d.focus.words || d.focus.kind)}</div>
        <div class="fline"><span class="fl">Focus</span> charter kind: ${esc(d.focus.kind)}${d.focus.n != null ? ` (n=${esc(d.focus.n)})` : ''}</div>
      </div>`;
  }
  // R4.3: no plan and no charter AND the store has events but the plan/charter feed has not run → "not fed yet", not "none".
  // The build plan and charter are store-only (import does not carry them); ARCH sets the plan after a bring-up.
  if (d.feeds?.any && !d.feeds?.plan && !d.feeds?.charter) {
    return `<div class="focus"><div class="kind"><span class="pill">Purpose</span> Not fed yet</div>
        <div class="fline">The store is imported but no build plan or charter has been set. ARCH sets the plan (<code>plan set</code>) to aim the work; until then this reads empty, which is expected, not a fault.</div></div>`;
  }
  return `<div class="focus"><div class="kind"><span class="pill">Purpose</span> No purpose set</div>
        <div class="fline">No build plan or charter is recorded. Set one at the coordinator to aim the work.</div></div>`;
}

// The full page. `dashboard` is the dashboard view, `anomalies` the anomalies view, `product` the product name.
export function renderPanel({ dashboard, anomalies, product } = {}) {
  const d = dashboard || {};
  const j = d.jobs || {};
  const slots = d.slots || {};
  const now = d.now ?? null;
  const prod = product ?? 'product';

  // KPI: slots.
  const slotPct = slots.number ? Math.round((slots.in_use / slots.number) * 100) : 0;
  const slotsV = slots.number != null ? `${esc(slots.in_use ?? 0)}<small> / ${esc(slots.number)}</small>` : `${esc(slots.in_use ?? 0)}`;
  const slotsNote = slots.number != null ? `${esc(slots.in_use ?? 0)} in use, ${esc(slots.free ?? 0)} free` : `${esc(slots.in_use ?? 0)} in use`;

  // KPI: this round. finished = merged + closed; a round total is derivable from the jobs this round (open + merged + closed).
  // R4.4: the store attributes a job to a round only where the round record marks the round's start — the dashboard then sends
  // window 'round' and the merged/closed counts are scoped to it. Where it does not (no round boundary), the counts are to date,
  // so the tile is titled "Overall" and the note says "to date" — never "This round" over whole-log totals.
  const merged = j.merged ?? 0, closed = j.closed ?? 0, open = j.open ?? 0;
  const roundScoped = j.window === 'round';
  const roundTitle = roundScoped ? 'This round' : 'Overall';
  const finished = merged + closed;
  const roundTotal = open + merged + closed;
  const roundV = roundTotal > 0 ? `${esc(finished)}<small> / ${esc(roundTotal)}</small>` : `${esc(finished)}`;
  const roundPct = roundTotal > 0 ? Math.round((finished / roundTotal) * 100) : 0;
  const roundMeter = roundTotal > 0 ? `<div class="meter"><i style="width:${roundPct}%"></i></div>` : '';
  const span = roundScoped ? 'this round' : 'to date';
  const roundNote = roundTotal > 0 ? `jobs finished ${span} · ${esc(open)} with work left` : `${esc(finished)} finished ${span}`;

  // KPI: open jobs. working is the remainder once ready/waiting/blocked are taken out.
  const ready = j.ready ?? 0, waiting = j.waiting ?? 0, blocked = j.blocked ?? 0;
  const working = Math.max(0, open - ready - waiting - blocked);
  // R4.5: honour the stop. While the owner's stop stands no job is working — the remainder is held, not active —
  // so the bar and its legend read "held (stopped)" and use the muted colour, never a running "working" segment.
  const halted = d.running === false;
  const workLabel = halted ? `held (stopped)` : 'working';
  const workSeg = halted ? 'held' : 'working';
  const openNote = `${esc(working)} ${workLabel} · ${esc(ready)} ready · ${esc(waiting)} waiting · ${esc(blocked)} blocked`;

  // KPI: anomalies. sum of the counts; the note names the kind with the most.
  const counts = d.anomaly_counts || {};
  const anomTotal = Object.values(counts).reduce((n, v) => n + (Number(v) || 0), 0);
  let anomNote = 'none — all clear';
  if (anomTotal > 0) {
    const top = Object.entries(counts).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1])[0];
    anomNote = top ? `${esc(top[1])} ${esc(NOTE[top[0]] || top[0])}` : `${esc(anomTotal)} to look at`;
  }

  // Status strip. Running shows the Halt control and step; halted shows the stop words and the Lift (resume) control.
  const haltCmd = `Instruction: stop ${prod} development.`;
  const liftCmd = `Instruction: lift the stop on ${prod} development.`;
  const statusHtml = d.running === false && d.stop ? `
  <div class="statusbar halted" id="statusbar">
    <div class="state">
      <span class="pulse"></span>
      <div>
        <div class="lbl" id="stateLbl">Halted</div>
        <div class="meta" id="stateMeta">A stop stands: &ldquo;${esc(d.stop.words)}&rdquo;${d.stop.at ? ` (${esc(d.stop.at)})` : ''}. next-job, open, merge and walks decline.</div>
      </div>
    </div>
    <button class="btn go" id="resumeBtn">Lift the stop…</button>
  </div>
  <div class="step go" id="resumeStep" hidden>
    <div class="step-h" data-oc-h="To lift the stop and resume development, send it to the coordinator with one click — or copy it to type yourself:">To lift the stop and resume development, type this in the coordinator's session:</div>
    <div class="step-cmd"><code id="resumeCmd">${esc(liftCmd)}</code><button class="btn mini" id="copyResume">Copy</button></div>
    <div class="oneclick" hidden><button class="btn go mini" data-cmd="resumeCmd">Send as my instruction</button><span class="oc-status"></span></div>
    <div class="step-note">The panel switches to &ldquo;Running&rdquo; only once the coordinator records your lift — nothing changes until then. <button class="link" id="resumeCancel">Close</button></div>
  </div>` : `
  <div class="statusbar" id="statusbar">
    <div class="state">
      <span class="pulse"></span>
      <div>
        <div class="lbl" id="stateLbl">Running</div>
        <div class="meta" id="stateMeta">No stop stands. Jobs and merges proceed.</div>
      </div>
    </div>
    <button class="btn danger" id="haltBtn">Halt development…</button>
  </div>
  <div class="step" id="haltStep" hidden>
    <div class="step-h" data-oc-h="To halt development, send it to the coordinator with one click — or copy it to type yourself:">To halt development, type this in the coordinator's session:</div>
    <div class="step-cmd"><code id="haltCmd">${esc(haltCmd)}</code><button class="btn mini" id="copyHalt">Copy</button></div>
    <div class="oneclick" hidden><button class="btn danger mini" data-cmd="haltCmd">Send as my instruction</button><span class="oc-status"></span></div>
    <div class="step-note">The panel switches to &ldquo;Halted&rdquo; only once the coordinator records your stop — nothing changes until then. <button class="link" id="previewHalt">Preview the halted view</button> · <button class="link" id="haltCancel">Close</button></div>
  </div>`;

  // Configure — the prominent one-click tiles the owner asked for (3 Dec, "Decision: yes"): the controls to reconfigure a round
  // (the scheduled round-stop and the round's purpose/focus) and to change the slot max, shown as directly-clickable tiles
  // rather than tucked behind a link. Two kinds: DIRECT one-click tiles for the simple values (slot max, round-stop set/clear) —
  // the composed instruction is sent as the owner's authenticated comment; and an INTENT tile for the purpose/focus/completion,
  // where the owner expresses intent in plain words and the coordinator drafts the precise, unambiguous field text and proposes
  // it for his approval (he never hand-writes the final field text — "proper development results require that the text ...
  // accurately reflect the intent and be unambiguous"). Every tile keeps the surface-and-type fallback and the null-safe,
  // owner-gated reveal: the one-click button appears only for the signed-in owner with the comments capability; otherwise the
  // copy-and-type words stand alone. Nothing acts on a click but the owner's own authenticated send.
  const curRound = d.round != null ? d.round : 1;
  const rstop = d.round_stop || null;
  const slotDefault = slots.number ?? 8;
  const schedCmd = `Instruction: stop ${prod} development at the end of round ${esc(curRound)}.`;
  const clearCmd = `Instruction: clear the scheduled stop on ${prod} development.`;
  const rstopTile = rstop ? `
      <div class="cfgtile" id="cfgRoundStop">
        <div class="k">Scheduled round-stop</div>
        <div class="cfg-now"><span class="rs-pill">Scheduled</span> Stop after <b>round ${esc(rstop.round)}</b></div>
        <div class="cfg-defn">${rstop.words ? `&ldquo;${esc(rstop.words)}&rdquo; — ` : ''}the tool stops development when that round's jobs are done.</div>
        <code id="rsClearCmd">${esc(clearCmd)}</code>
        <div class="cfg-actions">
          <div class="oneclick" hidden><button class="btn go mini" data-cmd="rsClearCmd">Clear the stop — send as my instruction</button><span class="oc-status"></span></div>
          <button class="btn mini" id="rsClearCopy">Copy words</button>
        </div>
      </div>` : `
      <div class="cfgtile" id="cfgRoundStop">
        <div class="k">Stop after a round</div>
        <div class="cfg-defn">Set a round and the tool stops development when that round's jobs are done — a clean boundary, no mid-job halt.</div>
        <div class="cfg-row"><label>Stop after round <input id="rsIn" type="number" min="1" value="${esc(curRound)}" data-prod="${esc(prod)}"></label></div>
        <code id="rsCmd">${esc(schedCmd)}</code>
        <div class="cfg-actions">
          <div class="oneclick" hidden><button class="btn mini" data-cmd="rsCmd">Schedule the stop — send as my instruction</button><span class="oc-status"></span></div>
          <button class="btn mini" id="rsCopy">Copy words</button>
        </div>
      </div>`;
  const configureHtml = `
  <!-- CONFIGURE: prominent one-click tiles -->
  <section class="card span configure" id="configure">
    <h2>Reconfigure — one click</h2>
    <p class="defn">The controls to steer a round. Signed in as the owner, each sends with one click as your own authenticated comment to the coordinator, who records it; otherwise a click shows the exact words to type. Nothing changes until your word is recorded. <b>Halt</b> and <b>lift</b> are on the status bar above.</p>
    <div class="cfgtiles">
      <div class="cfgtile" id="cfgSlots">
        <div class="k">Job slots</div>
        <div class="cfg-now">Now: <b>${esc(slots.number ?? '—')}</b>${slots.number != null ? ` <span class="cfg-sub">(${esc(slots.in_use ?? 0)} in use)</span>` : ''}</div>
        <div class="cfg-defn">How many jobs may run at once, across the account.</div>
        <div class="cfg-row"><label>Set to <input id="slotIn" type="number" min="1" max="64" value="${esc(slotDefault)}" data-prod="${esc(prod)}"></label></div>
        <code id="slotCmd">Instruction: set ${esc(prod)} job slots to ${esc(slotDefault)}.</code>
        <div class="cfg-actions">
          <div class="oneclick" hidden><button class="btn go mini" data-cmd="slotCmd">Set slots — send as my instruction</button><span class="oc-status"></span></div>
          <button class="btn mini" id="copySlot">Copy words</button>
        </div>
      </div>
      ${rstopTile}
      <div class="cfgtile wide" id="cfgPurpose">
        <div class="k">Round purpose &amp; focus</div>
        <div class="cfg-defn">Describe what this round should achieve, in your own words. The coordinator drafts the precise purpose, focus and completion condition from your intent — unambiguous, and a condition ARCH can judge met — and proposes them for your approval. You don't hand-write the field text.</div>
        <textarea id="intentIn" rows="3" placeholder="e.g. Aim the next round at the citation-formatting flaws the walk found; finish when every journey's citations render correctly."></textarea>
        <code id="intentCmd">Instruction: draft the next purpose — intent: ….</code>
        <div class="cfg-actions">
          <div class="oneclick" hidden><button class="btn mini" data-cmd="intentCmd" data-oc-done="Sent. The coordinator drafts the precise purpose, focus and completion from your intent and proposes them for your approval.">Send my intent</button><span class="oc-status"></span></div>
          <button class="btn mini" id="copyIntent">Copy words</button>
        </div>
      </div>
    </div>
  </section>`;

  // Next job for the monitor.
  const nextHtml = j.next ? `<div class="nextjob">
        <span class="arrow">Next →</span>
        <span class="m">${esc(j.next.module)}</span>
        <span class="kind">${esc(j.next.kind)}</span>
      </div>` : `<div class="nextjob"><span class="arrow">Next →</span><span class="m" style="color:var(--muted);font-family:var(--body);font-weight:400">${j.next_why ? esc(j.next_why) : 'nothing queued'}</span></div>`;

  // Tranche / round line.
  const tr = d.tranche != null && d.round != null ? `${esc(d.tranche)} · round ${esc(d.round)}`
    : d.tranche != null ? esc(d.tranche)
    : d.round != null ? `round ${esc(d.round)}`
    : '<span style="color:var(--muted)">not recorded</span>';

  // "Set by you" from the latest marked word, if any.
  const marked = (d.latest_words || []).find((w) => w.marked);
  const setByYou = marked ? `<dd class="words">Set by you — &ldquo;${esc(marked.text)}&rdquo;${marked.at ? ` <span style="color:var(--muted);font-style:normal"> — ${esc(marked.at)}</span>` : ''}</dd>` : '';

  // Configure: the purpose list (current + reorderable next), or a calm empty state.
  const cur = d.plan?.current || null;
  const nexts = d.plan?.next || [];
  let purposesHtml;
  if (cur || nexts.length) {
    purposesHtml = [cur ? purposeCard(cur, 'current') : '', ...nexts.map((p, i) => purposeCard(p, 'next', i))].filter(Boolean).join('\n        ');
  } else {
    purposesHtml = `<p class="defn" style="margin:0">No build plan set. Add a first purpose to aim the work.</p>`;
  }

  // Jobs segbar legend.
  const seg = (cls, n) => `<span class="seg-${cls}" style="flex:${Math.max(0, n)}"></span>`;

  // Latest words.
  const wordsHtml = (d.latest_words && d.latest_words.length)
    ? d.latest_words.map((w) => `<dd class="words">&ldquo;${esc(w.text)}&rdquo;${w.at ? ` <span style="color:var(--muted);font-style:normal"> — ${esc(w.at)}</span>` : ''}</dd>`).join('\n        ')
    : `<dd class="words" style="font-style:normal;color:var(--muted)">No words recorded yet.</dd>`;

  const renderedLine = `rendered ${esc(now ?? 'just now')}`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Development Control Panel</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;600;700&family=Inter:wght@400;500;600&display=swap">
<style>
${CSS}
</style>
</head>
<body>

<div class="wrap">

  <header>
    <div class="title">
      <h1>Development Control Panel</h1>
      <div class="sub">What the coordinator renders for you, live from the records store — the <b>Reconfigure</b> tiles steer the work with one click; the rest shows state.</div>
    </div>
    <div class="hgroup">
      <span class="prodchip"><span class="d"></span>${esc(prod)}</span>
      <span class="live"><span class="dot"></span>Live</span>
      <div class="synced" id="syncLine" data-rendered="${esc(renderedLine)}">${esc(renderedLine)} · synced just now</div>
    </div>
  </header>

  <!-- RUNNING / HALTED -->${statusHtml}

  <!-- KPI TILES -->
  <div class="tiles">
    <div class="tile" id="tileSlots">
      <div class="k">Job slots</div>
      <div class="v">${slotsV}</div>
      <div class="meter"><i style="width:${slotPct}%"></i></div>
      <div class="note">${slotsNote}</div>
    </div>
    <div class="tile" id="tileRound">
      <div class="k">${roundTitle}</div>
      <div class="v">${roundV}</div>
      ${roundMeter}
      <div class="note">${roundNote}</div>
    </div>
    <div class="tile" id="tileOpen">
      <div class="k">Open jobs</div>
      <div class="v">${esc(open)}</div>
      <div class="note">${openNote}</div>
    </div>
    <div class="tile" id="tileAnom">
      <div class="k">Anomalies</div>
      <div class="v"${anomTotal > 0 ? ' style="color:var(--warn)"' : ''}>${esc(anomTotal)}</div>
      <div class="note">${anomNote}</div>
    </div>
  </div>
${configureHtml}

  <div class="grid">

    <!-- THIS TRANCHE (monitor) -->
    <section class="card">
      <h2>This tranche &amp; round</h2>
      ${focusBoxHtml(d)}
      <dl class="kv">
        <dt>Tranche / round</dt><dd>${tr}</dd>
        ${setByYou}
      </dl>
      <div style="height:14px"></div>
      ${nextHtml}
    </section>

    <!-- PURPOSE PLAN (monitor + reorder + revise-by-intent) -->
    <section class="card">
      <h2>The purpose plan</h2>
      <p class="defn">A <b>purpose</b> is the phase this build is in; its <b>focus</b> is what every job attends to while that purpose runs. The tool advances to the next purpose when ARCH judges the current one's completion condition met — across as many rounds and tranches as that takes. <b>Click a card to describe a change to that purpose</b> — the coordinator drafts the precise wording and proposes it. Reorder what comes next with the arrows. Add a purpose from the <b>Reconfigure</b> tiles above.</p>
      <div id="purposes">
        ${purposesHtml}
      </div>
      <div class="applyline" id="applyLine" hidden>
        <span>To apply this order, type to the coordinator:</span>
        <code id="applyCmd"></code>
        <button class="btn mini" id="copyApply">Copy</button>
      </div>
      <div class="authnote">
        <span>⚿</span>
        <div><b>How these controls work.</b> A control never changes development on its own. Signed in as the owner, a binary control (halt, lift, the slot max, the scheduled round-stop) sends with one click as your own authenticated comment; a purpose change sends your <b>intent</b> for the coordinator to draft the precise wording and propose it; otherwise a click shows the exact words to type. Either way the panel updates only once your word is recorded, so a stray click can never halt or re-aim the work.</div>
      </div>
    </section>

    <!-- JOBS (monitor) -->
    <section class="card">
      <h2>Open jobs${roundScoped ? ' · merged/closed this round' : ' · merged/closed to date'}</h2>
      <div class="segbar" role="img" aria-label="${workSeg}, ready, waiting, blocked">
        ${seg(workSeg, working)}
        ${seg('ready', ready)}
        ${seg('waiting', waiting)}
        ${seg('blocked', blocked)}
      </div>
      <div class="legend">
        <span class="it"><span class="sw seg-${workSeg}"></span><span class="n">${esc(working)}</span> <span class="mut">${workLabel}</span></span>
        <span class="it"><span class="sw seg-ready"></span><span class="n">${esc(ready)}</span> <span class="mut">ready to merge</span></span>
        <span class="it"><span class="sw seg-waiting"></span><span class="n">${esc(waiting)}</span> <span class="mut">waiting on a provider</span></span>
        <span class="it"><span class="sw seg-blocked"></span><span class="n">${esc(blocked)}</span> <span class="mut">blocked</span></span>
      </div>
      <div class="terminal">
        <div><b>${esc(merged)}</b> merged</div>
        <div><b>${esc(closed)}</b> closed (nothing to change)</div>
      </div>
    </section>

    <!-- ROLES (monitor) -->
    <section class="card">
      <h2>Standing roles</h2>
      <div class="roles">
        ${rolesHtml(d.roles, d.feeds)}
      </div>
    </section>

    <!-- ANOMALIES (monitor) -->
    <section class="card span">
      <h2>What the records show is off</h2>
      <div id="anomList">
        ${anomaliesHtml(anomalies)}
      </div>
    </section>

    <!-- OWNER'S WORDS (monitor) -->
    <section class="card span">
      <h2>Your latest words, as recorded</h2>
      <dl class="kv">
        ${wordsHtml}
      </dl>
    </section>

  </div>

  <div class="footnote">
    <b>It updates on its own.</b> The coordinator refreshes this page from the store as development changes — a job merges, a slot frees, a purpose advances, an anomaly appears — so you never reload it.
    <br><br>
    <b>Monitor vs configure.</b> Everything here is read from the records store, so it is always what the system actually holds, never a session's memory. The <b>Reconfigure</b> tiles and the <b>Halt</b> button are <b>controls</b>; <span id="ocFootnote" data-oc="because you are signed in as the owner, each binary control (halt, lift, the slot max, the scheduled round-stop) sends with one click — the panel posts it as your own authenticated comment to the coordinator, who records it — and a purpose change sends your intent for the coordinator to draft the precise wording and propose it. Nothing is written until the coordinator records your word.">by your choice they are surface-and-type — a click shows you the exact words to type to the coordinator, and the panel updates only once your word is recorded, so nothing here changes development on its own.</span> The rest only shows state.
  </div>

</div>

<!-- revise-a-purpose dialog (intent, not final field text) -->
<div class="modal" id="editModal" hidden>
  <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="dlgTitle">
    <h3 id="dlgTitle">Revise this purpose</h3>
    <div class="dsub">Describe what you want this purpose to become or achieve, in your own words. The coordinator drafts the precise name, focus and completion condition from your intent — unambiguous, and a condition ARCH can judge met — and proposes them for your approval. You don't type the final field text, and nothing changes until your word is recorded.</div>
    <div class="dlg-cur" id="dlgCur"></div>
    <label>Your intent<textarea id="fIntent" rows="3" placeholder="e.g. Keep this purpose but tighten its completion so it only finishes once the court-citation journeys pass end to end."></textarea></label>
    <div class="dlg-surface">
      <div class="dlg-h" data-oc-h="Send your intent to the coordinator with one click — or copy it to type yourself:">Type this in the coordinator's session:</div>
      <code id="dlgCmd"></code>
      <div class="oneclick" hidden><button class="btn mini" data-cmd="dlgCmd" data-oc-done="Sent. The coordinator drafts the precise wording from your intent and proposes it for your approval.">Send my intent</button><span class="oc-status"></span></div>
      <button class="btn mini" id="dlgCopy">Copy words</button>
    </div>
    <div class="dlg-actions">
      <button class="btn" id="dlgCancel">Close</button>
    </div>
  </div>
</div>

<script>
${JS}
</script>
</body>
</html>
`;
}

// The page's styles — the owner-approved design, verbatim from the mockup. Static; no data is interpolated here.
const CSS = `:root{
  --bg:#f3f6f3; --card:#ffffff; --card2:#f7faf8;
  --fg:#19211d; --muted:#5b655f; --line:#d9dfdb; --line-strong:#c4ccc6;
  --accent:#1f6f54; --accent-soft:rgba(31,111,84,.12);
  --good:#1f8a5b; --good-soft:rgba(31,138,91,.14);
  --warn:#9a6410; --warn-soft:rgba(176,111,18,.15);
  --bad:#bb3a2d; --bad-soft:rgba(187,58,45,.14);
  --info:#2f6392; --info-soft:rgba(47,99,146,.13);
  --display:"Space Grotesk",system-ui,sans-serif;
  --body:"Inter",system-ui,sans-serif;
}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){
  --bg:#12160f; --card:#1a201c; --card2:#161b18;
  --fg:#e7ece8; --muted:#98a39c; --line:#2a322d; --line-strong:#3a443e;
  --accent:#5cc49c; --accent-soft:rgba(92,196,156,.16);
  --good:#4fb783; --good-soft:rgba(79,183,131,.16);
  --warn:#e0a44a; --warn-soft:rgba(224,164,74,.16);
  --bad:#e8695b; --bad-soft:rgba(232,105,91,.16);
  --info:#7ea6d8; --info-soft:rgba(126,166,216,.16);
  color-scheme:dark;
}}
:root[data-theme="dark"]{
  --bg:#12160f; --card:#1a201c; --card2:#161b18;
  --fg:#e7ece8; --muted:#98a39c; --line:#2a322d; --line-strong:#3a443e;
  --accent:#5cc49c; --accent-soft:rgba(92,196,156,.16);
  --good:#4fb783; --good-soft:rgba(79,183,131,.16);
  --warn:#e0a44a; --warn-soft:rgba(224,164,74,.16);
  --bad:#e8695b; --bad-soft:rgba(232,105,91,.16);
  --info:#7ea6d8; --info-soft:rgba(126,166,216,.16);
  color-scheme:dark;
}
*{box-sizing:border-box}
/* The hidden attribute must win: several classes here set their own display (.modal, .step, .slotstep, .oneclick), which would
   otherwise override the user-agent [hidden] rule (author beats UA) and leave the edit overlay and every step showing, blocking
   clicks. Make [hidden] authoritative so a hidden element stays hidden until its script removes the attribute. */
[hidden]{display:none!important}
body{margin:0;background:var(--bg);color:var(--fg);font:400 15px/1.5 var(--body);
  -webkit-font-smoothing:antialiased;font-variant-numeric:tabular-nums}
.wrap{max-width:70rem;margin:0 auto;
  padding-left:max(16px,env(safe-area-inset-left,0px));
  padding-right:max(16px,env(safe-area-inset-right,0px));
  padding-block:24px 56px}
h1,h2,h3{font-family:var(--display);margin:0;text-wrap:balance}
a{color:var(--accent)}

header{display:flex;flex-wrap:wrap;gap:16px;align-items:flex-end;justify-content:space-between;margin-bottom:8px}
.title h1{font-size:1.7rem;font-weight:700;letter-spacing:-.01em}
.title .sub{color:var(--muted);font-size:13.5px;margin-top:4px}
.hgroup{display:flex;flex-direction:column;align-items:flex-end;gap:7px}
.prodchip{display:inline-flex;align-items:center;gap:7px;font-family:var(--display);font-weight:600;
  font-size:13px;background:var(--card);border:1px solid var(--line);border-radius:999px;padding:4px 11px}
.prodchip .d{width:8px;height:8px;border-radius:2px;background:var(--accent)}
.live{display:inline-flex;align-items:center;gap:6px;font-family:var(--display);font-weight:600;font-size:12px;
  color:var(--good);background:var(--good-soft);border-radius:999px;padding:3px 10px}
.live .dot{width:7px;height:7px;border-radius:50%;background:var(--good);animation:pulse 1.8s ease-in-out infinite}
@keyframes pulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.35;transform:scale(.75)}}
.synced{color:var(--muted);font-size:12px;text-align:right}

.statusbar{display:flex;flex-wrap:wrap;gap:16px;align-items:center;justify-content:space-between;
  border:1px solid var(--line);border-left:4px solid var(--good);border-radius:12px;
  background:var(--card);padding:16px 18px;margin:18px 0 24px;transition:border-color .2s}
.statusbar.halted{border-left-color:var(--bad)}
.statusbar .state{display:flex;align-items:center;gap:13px}
.pulse{width:13px;height:13px;border-radius:50%;background:var(--good);box-shadow:0 0 0 4px var(--good-soft)}
.halted .pulse{background:var(--bad);box-shadow:0 0 0 4px var(--bad-soft)}
.state .lbl{font-family:var(--display);font-weight:600;font-size:1.15rem}
.state .meta{color:var(--muted);font-size:13px}
.btn{font:600 13.5px var(--body);border-radius:9px;padding:9px 16px;cursor:pointer;
  border:1px solid var(--line-strong);background:var(--card2);color:var(--fg)}
.btn:hover{border-color:var(--accent)}
.btn.danger{color:#fff;background:var(--bad);border-color:var(--bad)}
.btn.go{color:#fff;background:var(--good);border-color:var(--good)}
.btn.mini{padding:5px 11px;font-size:12.5px}
.btn:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.link{background:none;border:0;color:var(--accent);font:inherit;cursor:pointer;padding:0;text-decoration:underline}
.link:focus-visible{outline:2px solid var(--accent);outline-offset:2px}

.step{border:1px solid var(--line);border-left:3px solid var(--bad);background:var(--card);border-radius:10px;
  padding:13px 15px;margin:-14px 0 24px;display:grid;gap:9px}
.step-h{font-weight:600;font-size:13.5px}
.step-cmd{display:flex;flex-wrap:wrap;gap:10px;align-items:center}
.step-cmd code{background:var(--card2);border:1px solid var(--line);border-radius:7px;padding:7px 10px;font-size:13px}
.step-note{color:var(--muted);font-size:12.5px;line-height:1.55}
.step.go{border-left-color:var(--good)}
.rs-pill{font-size:10.5px;letter-spacing:.05em;text-transform:uppercase;font-weight:600;color:var(--warn);
  border:1px solid var(--warn);border-radius:999px;padding:1px 8px;margin-right:7px}

/* configure — the prominent one-click tiles (slot max, round-stop, purpose intent) */
.cfgtiles{display:grid;grid-template-columns:1fr 1fr;gap:14px}
.cfgtile{border:1px solid var(--line);border-radius:11px;background:var(--card2);padding:14px 15px;display:grid;gap:8px;align-content:start}
.cfgtile.wide{grid-column:1 / -1}
.cfgtile .k{font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);font-weight:600}
.cfgtile .cfg-now{font-size:14px;font-weight:500}
.cfgtile .cfg-now b{font-family:var(--display);font-weight:700}
.cfgtile .cfg-sub{color:var(--muted);font-weight:400;font-size:12.5px}
.cfgtile .cfg-defn{color:var(--muted);font-size:12.5px;line-height:1.5}
.cfg-row{display:flex;gap:8px;align-items:center;font-size:13.5px}
.cfg-row input{width:5em;font:400 14px var(--body);color:var(--fg);background:var(--card);border:1px solid var(--line-strong);border-radius:7px;padding:5px 8px}
.cfg-row input:focus{outline:2px solid var(--accent);outline-offset:0;border-color:var(--accent)}
.cfgtile textarea{font:400 13.5px/1.45 var(--body);color:var(--fg);background:var(--card);border:1px solid var(--line-strong);
  border-radius:8px;padding:9px 11px;width:100%;resize:vertical}
.cfgtile textarea:focus{outline:2px solid var(--accent);outline-offset:0;border-color:var(--accent)}
.cfgtile code{display:block;background:var(--card);border:1px solid var(--line);border-radius:7px;padding:7px 10px;
  font-size:12px;overflow-wrap:anywhere;line-height:1.5}
.cfg-actions{display:flex;flex-wrap:wrap;gap:9px 11px;align-items:center}

.tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin-bottom:24px}
.tile{border:1px solid var(--line);border-radius:12px;background:var(--card);padding:15px 16px}
.tile .k{font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);font-weight:600}
.tile .v{font-family:var(--display);font-weight:700;font-size:2rem;line-height:1.05;margin-top:7px}
.tile .v small{font-size:1rem;color:var(--muted);font-weight:500}
.tile .note{font-size:12.5px;color:var(--muted);margin-top:4px}
.meter{height:6px;border-radius:3px;background:var(--line);overflow:hidden;margin-top:10px}
.meter > i{display:block;height:100%;background:var(--accent);border-radius:3px;transition:width .5s}

.grid{display:grid;grid-template-columns:1fr 1fr;gap:18px}
.card{border:1px solid var(--line);border-radius:12px;background:var(--card);padding:18px;min-width:0}
.card h2{font-size:12px;letter-spacing:.07em;text-transform:uppercase;color:var(--muted);font-weight:600;margin-bottom:14px}
.card.span{grid-column:1 / -1}
.configure{border-top:3px solid var(--accent)}

.kv{display:grid;grid-template-columns:auto 1fr;gap:9px 16px;align-items:baseline;font-size:14px}
.kv dt{color:var(--muted)}
.kv dd{margin:0;text-align:right;font-weight:500}
.kv dd.words{text-align:left;grid-column:1 / -1;color:var(--fg);background:var(--card2);
  border:1px solid var(--line);border-radius:8px;padding:9px 11px;font-size:13.5px;font-style:italic}

.focus{background:var(--accent-soft);border:1px solid var(--line);border-radius:10px;padding:13px 14px;margin-bottom:14px}
.focus .kind{font-family:var(--display);font-weight:600;font-size:14.5px;display:flex;align-items:center;gap:8px}
.focus .kind .pill{font-size:11px;letter-spacing:.04em;text-transform:uppercase;background:var(--accent);color:#fff;
  border-radius:999px;padding:2px 9px;font-weight:600}
.focus .fline{margin-top:9px;font-size:13px;color:var(--fg);line-height:1.5}
.focus .fl{font-family:var(--display);font-weight:600;color:var(--accent);margin-right:7px}

.defn{color:var(--muted);font-size:13px;margin:-2px 0 15px;line-height:1.55}
.defn b{color:var(--fg)}

.segbar{display:flex;height:16px;border-radius:5px;overflow:hidden;gap:2px;margin:4px 0 14px}
.segbar > span{display:block;transition:flex .5s}
.seg-working{background:var(--info)} .seg-ready{background:var(--good)}
.seg-waiting{background:var(--warn)} .seg-blocked{background:var(--bad)} .seg-held{background:var(--muted)}
.sw.seg-held{background:var(--muted)}
.legend{display:flex;flex-wrap:wrap;gap:8px 16px}
.legend .it{display:flex;align-items:center;gap:7px;font-size:13px}
.legend .sw{width:11px;height:11px;border-radius:3px;flex:none}
.legend .n{font-weight:600}
.legend .mut{color:var(--muted)}
.terminal{display:flex;gap:22px;margin-top:14px;padding-top:13px;border-top:1px solid var(--line)}
.terminal div{font-size:13px;color:var(--muted)}
.terminal b{font-family:var(--display);font-size:1.15rem;color:var(--fg);display:block}

.roles{display:grid;grid-template-columns:1fr auto;gap:10px 14px;font-size:14px}
.roles .r{color:var(--muted)}
.roles .s{text-align:right;font-weight:500}
.roles .gen{color:var(--muted);font-weight:400;font-size:12.5px}

.nextjob{display:flex;align-items:center;gap:11px;background:var(--card2);border:1px solid var(--line);
  border-radius:9px;padding:11px 13px}
.nextjob .arrow{color:var(--accent);font-weight:700}
.nextjob .m{font-family:var(--display);font-weight:600}
.nextjob .kind{margin-left:auto;font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted)}

/* configure: each purpose card is itself the edit control — click it to edit */
.purpose{display:flex;align-items:flex-start;gap:12px;border:1px solid var(--line);border-radius:10px;
  padding:12px 13px;background:var(--card2);margin-bottom:10px;cursor:pointer;transition:border-color .15s,box-shadow .15s}
.purpose:hover{border-color:var(--accent)}
.purpose:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
.purpose.current{border-color:var(--accent);background:var(--accent-soft)}
.purpose .ord{font-family:var(--display);font-weight:700;color:var(--muted);min-width:1.4em;pointer-events:none}
.purpose.current .ord{color:var(--accent)}
.purpose .body{flex:1;min-width:0;pointer-events:none}
.purpose .nm{font-family:var(--display);font-weight:600;font-size:14.5px}
.purpose .foc{color:var(--fg);font-size:13px;margin-top:5px;line-height:1.5}
.purpose .cond{color:var(--muted);font-size:13px;margin-top:4px}
.purpose .foc b,.purpose .cond b{font-family:var(--display);font-weight:600}
.purpose .tag{font-size:10.5px;letter-spacing:.05em;text-transform:uppercase;font-weight:600;
  color:var(--accent);border:1px solid var(--accent);border-radius:999px;padding:1px 8px;margin-left:8px}
.purpose .hint{font-size:11px;color:var(--accent);margin-top:7px;opacity:0;transition:opacity .15s}
.purpose:hover .hint,.purpose:focus-visible .hint{opacity:1}
.purpose .ctrls{display:flex;flex-direction:column;gap:4px}
.ic{width:28px;height:26px;display:grid;place-items:center;border:1px solid var(--line-strong);
  border-radius:7px;background:var(--card);cursor:pointer;color:var(--fg);font-size:13px;line-height:1}
.ic:hover{border-color:var(--accent)}
.ic:disabled{opacity:.35;cursor:default}
.ic:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
.addrow{display:flex;gap:10px;margin-top:4px}

.applyline{display:flex;flex-wrap:wrap;gap:8px 10px;align-items:center;background:var(--accent-soft);
  border:1px solid var(--line);border-radius:9px;padding:10px 12px;margin-bottom:12px;font-size:12.5px}
.applyline code{background:var(--card);border:1px solid var(--line);border-radius:6px;padding:6px 9px;font-size:12.5px}

.authnote{display:flex;gap:11px;background:var(--warn-soft);border:1px solid var(--line);
  border-left:3px solid var(--warn);border-radius:9px;padding:12px 14px;margin-top:4px;font-size:13px}
.authnote b{font-family:var(--display)}
.authnote.oneclick-on{background:var(--good-soft);border-left-color:var(--good)}

/* configure-half: the owner's one-click send. Hidden until the page confirms, on load, that the signed-in
   viewer is the owner and the comments capability is available; otherwise the surface-and-type step stands alone. */
.oneclick{display:flex;flex-wrap:wrap;gap:9px 11px;align-items:center;margin-top:2px}
.oc-status{font-size:12.5px;color:var(--muted);line-height:1.5;flex:1;min-width:12rem}
.oc-status.ok{color:var(--good)} .oc-status.err{color:var(--bad)}
.oc-or{font-size:12px;color:var(--muted)}

.anom{display:flex;align-items:flex-start;gap:10px;font-size:13.5px;padding:10px 0;border-bottom:1px solid var(--line)}
.anom:last-child{border-bottom:0}
.anom .sev{flex:none;width:9px;height:9px;border-radius:50%;margin-top:6px}
.sev-warn{background:var(--warn)} .sev-bad{background:var(--bad)}
.anom .txt b{font-weight:600}
.anom .txt .sub{color:var(--muted)}
.allclear{color:var(--muted);font-size:13.5px;display:flex;align-items:center;gap:8px}
.allclear .sev{width:9px;height:9px;border-radius:50%;background:var(--good);flex:none}

.footnote{color:var(--muted);font-size:12.5px;margin-top:26px;line-height:1.6;
  border-top:1px solid var(--line);padding-top:16px}
.footnote b{color:var(--fg);font-family:var(--display);font-weight:600}

/* edit dialog */
.modal{position:fixed;inset:0;background:rgba(10,16,13,.55);display:grid;place-items:center;padding:20px;z-index:50}
.dialog{background:var(--card);border:1px solid var(--line-strong);border-radius:14px;padding:20px;width:min(34rem,100%);
  max-height:90vh;overflow:auto;display:grid;gap:13px;box-shadow:0 20px 50px rgba(0,0,0,.3)}
.dialog h3{font-family:var(--display);font-size:1.2rem}
.dialog .dsub{color:var(--muted);font-size:12.5px;margin-top:-6px}
.dlg-cur{font-family:var(--display);font-weight:600;font-size:13.5px;background:var(--accent-soft);
  border:1px solid var(--line);border-radius:8px;padding:8px 11px}
.dialog label{display:grid;gap:5px;font-size:12px;letter-spacing:.04em;text-transform:uppercase;color:var(--muted);font-weight:600}
.dialog input,.dialog textarea{font:400 14px/1.45 var(--body);color:var(--fg);background:var(--card2);
  border:1px solid var(--line-strong);border-radius:8px;padding:9px 11px;width:100%;resize:vertical}
.dialog input:focus,.dialog textarea:focus{outline:2px solid var(--accent);outline-offset:0;border-color:var(--accent)}
.dlg-surface{background:var(--accent-soft);border:1px solid var(--line);border-radius:9px;padding:12px;display:grid;gap:9px}
.dlg-surface .dlg-h{font-size:12.5px;color:var(--fg);font-weight:600}
.dlg-surface code{background:var(--card);border:1px solid var(--line);border-radius:7px;padding:9px 11px;font-size:12.5px;
  display:block;overflow-wrap:anywhere;line-height:1.5}
.dlg-actions{display:flex;justify-content:flex-end;gap:10px}

@keyframes flashring{0%{box-shadow:0 0 0 2px var(--warn)}100%{box-shadow:0 0 0 0 rgba(0,0,0,0)}}
.flash{animation:flashring 1.8s ease-out}

@media (max-width:760px){
  .tiles{grid-template-columns:repeat(2,1fr)}
  .cfgtiles{grid-template-columns:1fr}
  .grid{grid-template-columns:1fr}
  .hgroup{align-items:flex-start}
  .synced{text-align:left}
}
@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}`;

// The page's interactions — surface-and-type, the reorder apply line, the edit dialog, and the synced ticker (driven by the
// page-load time). Static; it writes nothing real and reads nothing but the DOM. Guarded so the halt controls, absent when
// the store is already halted, never throw. The simulated-anomaly demo and the mockup banner/footnote are gone.
const JS = `(function(){
  function flash(btn){var t=btn.textContent;btn.textContent='Copied';setTimeout(function(){btn.textContent=t;},1200);}
  function copy(text,btn){try{var p=navigator.clipboard&&navigator.clipboard.writeText(text);
    if(p&&p.then){p.then(function(){flash(btn);},function(){});}else{flash(btn);}}catch(e){}}
  function ring(el){if(!el)return;el.classList.remove('flash');void el.offsetWidth;el.classList.add('flash');}
  function $(id){return document.getElementById(id);}

  // Halt — surface the exact words to type (surface-and-type). Present only while running.
  var step=$('haltStep'),haltBtn=$('haltBtn');
  if(haltBtn&&step)haltBtn.addEventListener('click',function(){step.hidden=!step.hidden;});
  var haltCancel=$('haltCancel'); if(haltCancel&&step)haltCancel.addEventListener('click',function(){step.hidden=true;});
  var copyHalt=$('copyHalt'); if(copyHalt)copyHalt.addEventListener('click',function(){copy($('haltCmd').textContent,this);});

  // Lift the stop — surface the exact words (surface-and-type). Present only while halted.
  var rstep=$('resumeStep'),resumeBtn=$('resumeBtn');
  if(resumeBtn&&rstep)resumeBtn.addEventListener('click',function(){rstep.hidden=!rstep.hidden;});
  var resumeCancel=$('resumeCancel'); if(resumeCancel&&rstep)resumeCancel.addEventListener('click',function(){rstep.hidden=true;});
  var copyResume=$('copyResume'); if(copyResume)copyResume.addEventListener('click',function(){copy($('resumeCmd').textContent,this);});

  // Slot max (configure tile) — the number composes the instruction; the owner sends it with one click, or copies the words.
  var slotIn=$('slotIn'),slotCmd=$('slotCmd');
  function composeSlot(){if(!slotIn||!slotCmd)return;var p=slotIn.getAttribute('data-prod')||'the product';var n=slotIn.value||'…';slotCmd.textContent='Instruction: set '+p+' job slots to '+n+'.';}
  if(slotIn)slotIn.addEventListener('input',composeSlot);
  var copySlot=$('copySlot'); if(copySlot)copySlot.addEventListener('click',function(){copy(slotCmd.textContent,this);});

  // Scheduled round-stop (configure tile) — the round number composes the set instruction; clear is fixed. Send or copy.
  var rsIn=$('rsIn'),rsCmd=$('rsCmd');
  function composeRs(){if(!rsIn||!rsCmd)return;var p=rsIn.getAttribute('data-prod')||'the product';var n=rsIn.value||'…';rsCmd.textContent='Instruction: stop '+p+' development at the end of round '+n+'.';}
  if(rsIn)rsIn.addEventListener('input',composeRs);
  var rsCopy=$('rsCopy'); if(rsCopy)rsCopy.addEventListener('click',function(){copy(rsCmd.textContent,this);});
  var rsClearCopy=$('rsClearCopy'); if(rsClearCopy)rsClearCopy.addEventListener('click',function(){copy($('rsClearCmd').textContent,this);});

  // Round purpose & focus (configure tile) — the owner's plain-words intent composes the instruction; the coordinator drafts
  // the precise field text and proposes it. Send the intent with one click, or copy it to type.
  var intentIn=$('intentIn'),intentCmd=$('intentCmd');
  function composeIntent(){if(!intentIn||!intentCmd)return;var v=(intentIn.value||'').trim();intentCmd.textContent='Instruction: draft the next purpose — intent: '+(v||'…')+'.';}
  if(intentIn)intentIn.addEventListener('input',composeIntent);
  var copyIntent=$('copyIntent'); if(copyIntent)copyIntent.addEventListener('click',function(){copy(intentCmd.textContent,this);});

  // Preview the halted view (only offered while running).
  var bar=$('statusbar'),lbl=$('stateLbl'),meta=$('stateMeta'),previewHalt=$('previewHalt'),ph=false;
  if(previewHalt&&bar&&lbl&&meta)previewHalt.addEventListener('click',function(){
    ph=!ph;bar.classList.toggle('halted',ph);
    lbl.textContent=ph?'Halted':'Running';
    meta.textContent=ph?'A stop stands. next-job, open, merge and walks decline.':'No stop stands. Jobs and merges proceed.';
    this.textContent=ph?'Back to running view':'Preview the halted view';
  });

  // Revise-a-purpose dialog — opened by clicking a purpose card. The owner describes his INTENT; the composed instruction asks
  // the coordinator to draft the precise wording and propose it. He never types the final field text here.
  var modal=$('editModal');
  var fIntent=$('fIntent'),dlgCur=$('dlgCur'),dlgCmd=$('dlgCmd'),curName='';
  function composeDlg(){
    var v=(fIntent.value||'').trim();
    dlgCmd.textContent="Instruction: revise the purpose '"+curName+"' — intent: "+(v||'…')+'.';
  }
  function openEdit(card){
    curName=card.getAttribute('data-name')||'';
    dlgCur.textContent='Purpose: '+(curName||'(unnamed)');
    fIntent.value='';
    composeDlg();modal.hidden=false;fIntent.focus();
  }
  function closeModal(){modal.hidden=true;}
  if(modal){
    fIntent.addEventListener('input',composeDlg);
    $('dlgCopy').addEventListener('click',function(){copy(dlgCmd.textContent,this);});
    $('dlgCancel').addEventListener('click',closeModal);
    modal.addEventListener('click',function(e){if(e.target===modal)closeModal();});
    document.addEventListener('keydown',function(e){if(e.key==='Escape'&&!modal.hidden)closeModal();});
  }

  // Purpose cards: click to revise (intent dialog); the up/down controls reorder and surface the apply instruction.
  var list=$('purposes'),applyLine=$('applyLine'),applyCmd=$('applyCmd'),def=null;
  function names(){return [].slice.call(list.querySelectorAll('.purpose:not(.current)')).map(function(n){return n.getAttribute('data-name');});}
  function renumber(){
    var items=[].slice.call(list.querySelectorAll('.purpose:not(.current)'));
    items.forEach(function(el,i){el.querySelector('.ord').textContent=i+1;
      el.querySelector('.up').disabled=(i===0);el.querySelector('.down').disabled=(i===items.length-1);});
    var cur=names();
    if(def&&cur.join(' || ')!==def.join(' || ')){
      applyCmd.textContent='Instruction: set the next purposes to: '+cur.join('; then ')+'.';applyLine.hidden=false;
    }else{applyLine.hidden=true;}
  }
  if(list){
    list.addEventListener('click',function(e){
      var ic=e.target.closest('.ic');
      if(ic){var row=ic.closest('.purpose');
        if(ic.classList.contains('up')){var p=row.previousElementSibling; if(p&&!p.classList.contains('current'))list.insertBefore(row,p);}
        else{var n=row.nextElementSibling; if(n)list.insertBefore(n,row);}
        renumber();return;}
      var card=e.target.closest('.purpose'); if(card)openEdit(card);
    });
    list.addEventListener('keydown',function(e){
      if((e.key==='Enter'||e.key===' ')&&e.target.classList&&e.target.classList.contains('purpose')){e.preventDefault();openEdit(e.target);}
    });
    var copyApply=$('copyApply'); if(copyApply)copyApply.addEventListener('click',function(){copy(applyCmd.textContent,this);});
    def=names();renumber();
  }

  // The "synced" line ticks from the page-load time.
  var sync=$('syncLine');
  if(sync){var rendered=sync.getAttribute('data-rendered')||'',secs=0;
    setInterval(function(){secs+=1;sync.textContent=rendered+(rendered?' · ':'')+'synced '+secs+'s ago';},1000);}

  // Configure-half (the owner's Decision: B, authenticate, 3 Dec). Each binary control can be SENT with one click as the
  // owner's own authenticated comment to the coordinator, who then records it — never the page writing on its own say-so.
  // Purely additive over surface-and-type and null-safe: it turns on only after the page confirms, on load, that the artifact
  // runtime is present, the signed-in viewer is the OWNER (user.isOwner()), and the comments capability is available. Absent
  // any of these — a plain HTML file, a non-owner, a view where the capability resolves null — the copy-and-type step stands
  // alone. claude.ai attributes the comment to the signed-in viewer, so the page cannot forge the owner's word, and create()
  // posts only from this deliberate click (never on load). The coordinator still verifies the owner authored it before writing.
  function ocStatus(el,cls,msg){if(!el)return;el.className='oc-status'+(cls?(' '+cls):'');el.textContent=msg;}
  function ocSend(comments,btn,status){
    var src=$(btn.getAttribute('data-cmd'));var text=src?(src.textContent||'').trim():'';
    if(!text){ocStatus(status,'err','Nothing to send.');return;}
    btn.disabled=true;ocStatus(status,'','Sending as your instruction…');
    var done=btn.getAttribute('data-oc-done')||'Sent as your instruction. The coordinator records it next; this panel updates when it does.';
    Promise.resolve().then(function(){return comments.anchorFor(btn);})
      .then(function(anchor){return comments.create({anchor:anchor,text:text});})
      .then(function(){ocStatus(status,'ok',done);})
      .catch(function(e){
        btn.disabled=false;var code=e&&e.code;
        if(code==='consent_required')ocStatus(status,'err','Not sent — you did not allow the panel to comment as you. Copy the words above and type them instead.');
        else if(code==='forbidden'){ocStatus(status,'err','This view cannot post as you — copy the words above and type them instead.');btn.disabled=true;}
        else if(code==='rate_limited')ocStatus(status,'err','Too many just now — wait a moment, or copy the words above and type them.');
        else ocStatus(status,'err','Could not send'+(code?(' ('+code+')'):'')+'. Copy the words above and type them instead.');
      });
  }
  function ocEnable(comments){
    var fn=$('ocFootnote');if(fn&&fn.getAttribute('data-oc'))fn.textContent=fn.getAttribute('data-oc');
    [].forEach.call(document.querySelectorAll('[data-oc-h]'),function(h){var t=h.getAttribute('data-oc-h');if(t)h.textContent=t;});
    var note=document.querySelector('.authnote');if(note)note.classList.add('oneclick-on');
    [].forEach.call(document.querySelectorAll('.oneclick'),function(box){
      box.hidden=false;
      var btn=box.querySelector('button[data-cmd]'),status=box.querySelector('.oc-status');
      if(!btn)return;
      var or=document.createElement('span');or.className='oc-or';or.textContent='or copy above to type it yourself';box.appendChild(or);
      btn.addEventListener('click',function(){ocSend(comments,btn,status);});
    });
  }
  if(window.claude&&typeof claude.use==='function'){
    Promise.resolve().then(function(){
      var pU;try{pU=claude.use('user');}catch(e){pU=null;}
      var pC;try{pC=claude.use('comments');}catch(e){pC=null;}
      return Promise.all([Promise.resolve(pU).catch(function(){return null;}),Promise.resolve(pC).catch(function(){return null;})]);
    }).then(function(r){
      var user=r[0],comments=r[1];
      if(!comments||typeof comments.create!=='function'||typeof comments.anchorFor!=='function')return;
      return Promise.resolve().then(function(){
        try{return user&&typeof user.isOwner==='function'?user.isOwner():false;}catch(e){return false;}
      }).then(function(owner){if(owner)ocEnable(comments);},function(){});
    }).catch(function(){});
  }
})();`;
