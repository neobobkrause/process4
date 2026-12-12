// The control panel's HTML face (D1): a pure renderer from the dashboard and anomalies views to the one self-contained page
// the coordinator shows the owner — the owner-approved control-panel design, live from the records store, not a sample. It
// binds nothing and reads nothing; `p4 dashboard --html` (tool/lib/reports.mjs) fetches the two views and calls this. The big
// CSS and JS are template constants; only the dynamic data is interpolated, and every interpolated text value is HTML-escaped
// (the data is ours, but escape for correctness and to never break the page). The configure controls are prominent one-click
// tiles (the owner's 3 Dec "Decision: yes"), in two cards: Quick controls — direct tiles for the slot max and the
// stop-after-a-round; and the Purpose plan — the ordered phases that aim the work (add / reorder / revise). A purpose is a
// phase, not a round (the owner does not add or order rounds; ARCH runs those), so the two are kept apart. Adding or revising a
// purpose goes by intent: the owner describes what he wants and the coordinator drafts the precise wording and proposes it.
// Each control keeps the surface-and-type fallback and the owner-gated one-click (the configure-half): a click shows the exact
// words to type, and for the signed-in owner a button sends them as his own authenticated comment to the coordinator, who
// records it — nothing acts on its own. Everything degrades to a calm empty state when a field is null or empty, so it never
// crashes on a thin store.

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

// A render older than this many minutes, while development runs, marks the page out of date (the owner's 4 Dec decision).
export const STALE_MIN = 15;

// The human label and severity for an anomaly kind, and the detail-row text builders.
const SEV = { ready_waiting: 'warn', open_no_session: 'bad', merged_not_archived: 'warn', over_slots: 'bad', outside_charter: 'bad', scope_vs_charter: 'warn', stale_slots: 'warn' };
const NOTE = {
  ready_waiting: 'ready but waiting',
  open_no_session: 'open with no session',
  merged_not_archived: 'merged, not archived',
  over_slots: 'over the slot limit',
  outside_charter: 'work outside the charter',
  scope_vs_charter: 'scope widened past the charter',
  stale_slots: 'session unknown to the store',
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
  // the fed-condition flag (build-plan redesign PR 5): a session the store does not know (stale-slot). A store with no charter
  // is no anomaly: the default purpose stands there (X1 of the 9 Dec review).
  for (const x of a.stale_slots || []) {
    rows.push(anomRow('warn', 'Session unknown to the store.',
      `<b>${esc(x.module)}</b>${x.pr != null ? ` (${esc(x.pr)})` : ''}: ${esc(x.why)}.`));
  }
  if (!rows.length) return `<div class="allclear"><span class="sev"></span>All clear — the records show nothing off.</div>`;
  return rows.join('\n        ');
}

// The standing-roles block, in a stable display order with any extra roles after. The dashboard resolves the roles from the
// roles RECORD (roles_source 'record'; the owner's 4 Dec decision): one holder per role, its title and generation where a
// session fact names it, else its session id. An older dashboard (roles_source absent or 'sessions') sends the roles inferred
// from the session facts, conflicts included, and they are shown as sent.
const ROLE_ORDER = ['root', 'watcher', 'arch', 'coordinator', 'process'];
const ROLE_LABEL = { root: 'ROOT', watcher: 'Watcher', arch: 'ARCH', coordinator: 'Coordinator', process: 'PROCESS' };
function rolesHtml(roles, feeds, source) {
  const r = roles || {};
  const keys = [...ROLE_ORDER.filter((k) => k in r), ...Object.keys(r).filter((k) => !ROLE_ORDER.includes(k))];
  // R4.3: no roles AND the store has events but the roles are not fed → "not fed yet", not "none", naming what feeds them: the
  // roles record (ROOT writes it), or, on an older dashboard, the session facts ARCH feeds with `sessions --from`.
  if (!keys.length && feeds?.any && !feeds?.roles) {
    return source === 'record'
      ? `<span class="r" style="grid-column:1 / -1;color:var(--muted)">Not fed yet — no roles record is written; ROOT writes it as it starts the standing sessions.</span>`
      : `<span class="r" style="grid-column:1 / -1;color:var(--muted)">Not fed yet — ARCH runs <code>sessions --from</code> to populate the roles from the session listing.</span>`;
  }
  if (!keys.length) return `<span class="r" style="grid-column:1 / -1;color:var(--muted)">No standing roles recorded.</span>`;
  return keys.map((k) => {
    const v = r[k] || {};
    const label = ROLE_LABEL[k] || (k.charAt(0).toUpperCase() + k.slice(1));
    if (!v.title && !v.session) return `<span class="r">${esc(label)}</span><span class="s" style="color:var(--muted);font-weight:400">none recorded</span>`;
    const who = v.title || v.session;
    const gen = v.generation != null ? ` <span class="gen">#${esc(v.generation)}</span>` : '';
    const conflict = v.conflict ? ` <span class="gen" style="color:var(--bad)">conflict: ${esc(v.conflict.length)} claims</span>` : '';
    return `<span class="r">${esc(label)}</span><span class="s">${esc(who)}${gen}${conflict}</span>`;
  }).join('\n        ');
}

// The build-plan progress line (null when not measurable): for a conversion purpose, how many of the charter's modules are
// converted, with the remainder broken down. It answers "how many of the plan's jobs are done" — the readout the owner asked
// for (his 3 Dec "Decision: 1, A"). A meter makes the share legible; the breakdown parts are shown only when non-zero.
function planProgressHtml(pp) {
  if (!pp || !pp.total) return '';
  const pct = Math.round((pp.converted / pp.total) * 100);
  const parts = [];
  if (pp.in_progress) parts.push(`${esc(pp.in_progress)} in progress`);
  if (pp.blocked) parts.push(`${esc(pp.blocked)} blocked`);
  if (pp.not_started) parts.push(`${esc(pp.not_started)} to start`);
  const tail = parts.length ? ` · ${parts.join(' · ')}` : '';
  return `<div class="fline"><span class="fl">Progress</span> ${esc(pp.converted)} of ${esc(pp.total)} modules converted (${pct}%)${tail}</div>
        <div class="meter"><i style="width:${pct}%"></i></div>`;
}

// The monitor focus box (This tranche & round): the current purpose, or the charter as a fallback, or a calm empty state.
function focusBoxHtml(d) {
  const cur = d.plan?.current || null;
  const prog = planProgressHtml(d.plan_progress);
  if (cur) {
    return `<div class="focus">
        <div class="kind"><span class="pill">Purpose</span> ${esc(cur.name)}</div>
        <div class="fline"><span class="fl">Focus</span> ${cur.focus ? esc(cur.focus) : 'not set'}</div>
        <div class="fline"><span class="fl">Completion</span> ${cur.condition ? esc(cur.condition) : 'not set'}</div>
        ${prog}
      </div>`;
  }
  if (d.focus) {
    return `<div class="focus">
        <div class="kind"><span class="pill">Purpose</span> ${esc(d.focus.words || d.focus.kind)}</div>
        <div class="fline"><span class="fl">Focus</span> charter kind: ${esc(d.focus.kind)}${d.focus.n != null ? ` (n=${esc(d.focus.n)})` : ''}</div>
        ${prog}
      </div>`;
  }
  // R4.3: no plan and no charter AND the store has events but the plan/charter feed has not run → "not fed yet", not "none".
  // The build plan and charter are store-only (import does not carry them); ARCH sets the plan after a bring-up.
  if (d.feeds?.any && !d.feeds?.plan && !d.feeds?.charter) {
    return `<div class="focus"><div class="kind"><span class="pill">Purpose</span> Not fed yet</div>
        <div class="fline">The store is imported but no build plan or charter has been set, so the default purpose stands: unmet requirements, flaws and notices. ARCH sets the plan (<code>plan set</code>) to aim the work otherwise.</div></div>`;
  }
  return `<div class="focus"><div class="kind"><span class="pill">Purpose</span> No purpose set</div>
        <div class="fline">No build plan or charter is recorded, so the default purpose stands: unmet requirements, flaws and notices. Set one at the coordinator to aim the work otherwise.</div></div>`;
}

// A row in the Open-jobs drill-down: module, pull request, a status word and a short detail. Built from the merge-queue view.
function jobRow(module, pr, status, detail) {
  const cls = { working: 'working', ready: 'ready', waiting: 'waiting', blocked: 'blocked' }[status] || 'working';
  return `<div class="jobrow"><span class="jdot seg-${cls}"></span><div class="jtxt"><b>${esc(module)}</b>${pr != null && !String(pr).includes('@') ? ` <span class="jpr">${esc(pr)}</span>` : ''} <span class="jstat">${esc(status)}</span>${detail ? `<div class="jwhy">${esc(detail)}</div>` : ''}</div></div>`;
}

// The Open-jobs drill-down list from the merge-queue view: `ready` holds jobs ready-to-merge (verdict 'merges') or waiting on a
// provider; `not_ready` holds working jobs and blocked ones (its `why` says which). Empty → a calm line.
// What holds a ready job, as the merge queue says it: a list of holders, or one word (`halt`, the owner's stop holds it).
const heldBy = (h) => (Array.isArray(h) ? h.join(', ') : typeof h === 'string' ? h : '');
function openJobsListHtml(mq) {
  const q = mq || {};
  const rows = [];
  for (const r of q.ready || []) {
    if (r.verdict === 'merges') rows.push(jobRow(r.module, r.pr, 'ready', r.waited_min != null ? `ready ${r.waited_min} min${r.free_min != null && r.free_min < r.waited_min ? `, free ${r.free_min} min` : ''}; nothing holds it` : 'ready to merge'));
    else rows.push(jobRow(r.module, r.pr, 'waiting', heldBy(r.held_by) ? `held by ${heldBy(r.held_by)}` : r.verdict));
  }
  for (const r of q.not_ready || []) {
    const blocked = typeof r.why === 'string' && /^blocked/i.test(r.why);
    rows.push(jobRow(r.module, r.pr, blocked ? 'blocked' : 'working', r.why || null));
  }
  if (!rows.length) return `<div class="jobnone">No open jobs right now.</div>`;
  return rows.join('\n        ');
}

// The full page. `dashboard` is the dashboard view, `anomalies` the anomalies view, `mergeQueue` the open jobs with status, and
// `product` the product name.
export function renderPanel({ dashboard, anomalies, mergeQueue, product } = {}) {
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

  // The scheduled stop — the owner's own stop at a boundary — as a compact control by the run status, not a tile. Two boundaries
  // (the owner's 3 Dec calls): the end of THIS round, and the end of THIS purpose (the arbitrary round-N input is dropped). Each
  // is a checkbox that reveals the composed instruction, sent as his authenticated comment or copy-and-type; when one is already
  // scheduled it shows instead, and a single Clear removes any scheduled stop. Shown only while running.
  const curRound = d.round != null ? d.round : 1;
  const rstop = d.round_stop || null;
  const pstop = d.purpose_stop || null;
  const curPurposeName = d.plan?.current?.name || null;
  const slotDefault = slots.number ?? 8;
  const schedCmd = `Instruction: stop ${prod} development at the end of round ${esc(curRound)}.`;
  const schedPurposeCmd = `Instruction: stop ${prod} development at the end of the current purpose.`;
  const clearCmd = `Instruction: clear the scheduled stop on ${prod} development.`;
  const stopRows = [];
  if (rstop) stopRows.push(`<div class="sl-sched"><span class="rs-pill">Scheduled</span> Stops at the end of <b>round ${esc(rstop.round)}</b>${rstop.words ? ` — &ldquo;${esc(rstop.words)}&rdquo;` : ''}.</div>`);
  else stopRows.push(`<div class="sl-opt"><label class="sl-check"><input type="checkbox" id="rsCheck"> at the end of <b>this round</b> (round ${esc(curRound)})</label>
      <div class="sl-cmd" id="rsCmdWrap" hidden><code id="rsCmd">${esc(schedCmd)}</code><div class="oneclick" hidden><button class="btn mini" data-cmd="rsCmd">Schedule — send as my instruction</button><span class="oc-status"></span></div><button class="btn mini" id="rsCopy">Copy</button></div></div>`);
  if (pstop) stopRows.push(`<div class="sl-sched"><span class="rs-pill">Scheduled</span> Stops at the end of <b>${pstop.purpose ? `the &ldquo;${esc(pstop.purpose)}&rdquo; purpose` : 'the current purpose'}</b>.</div>`);
  else if (curPurposeName) stopRows.push(`<div class="sl-opt"><label class="sl-check"><input type="checkbox" id="rspCheck"> at the end of <b>this purpose</b> (${esc(curPurposeName)})</label>
      <div class="sl-cmd" id="rspCmdWrap" hidden><code id="rspCmd">${esc(schedPurposeCmd)}</code><div class="oneclick" hidden><button class="btn mini" data-cmd="rspCmd">Schedule — send as my instruction</button><span class="oc-status"></span></div><button class="btn mini" id="rspCopy">Copy</button></div></div>`);
  if (rstop || pstop) stopRows.push(`<div class="sl-cmd sl-clear"><code id="rsClearCmd">${esc(clearCmd)}</code><div class="oneclick" hidden><button class="btn go mini" data-cmd="rsClearCmd">Clear the scheduled stop — send as my instruction</button><span class="oc-status"></span></div><button class="btn mini" id="rsClearCopy">Copy</button></div>`);
  const stopLineHtml = d.running === false ? '' : `
  <div class="stopline${(rstop || pstop) ? ' scheduled' : ''}" id="stopLine">
    <div class="sl-head">Stop development at the end of…</div>
    ${stopRows.join('\n    ')}
  </div>`;

  // The drill-down dialogs, opened by clicking the Job slots, Open jobs and Anomalies tiles.
  const slotModalHtml = `
  <div class="modal" id="slotModal" hidden>
    <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="slotDlgTitle">
      <h3 id="slotDlgTitle">Change job slots</h3>
      <div class="dsub">How many jobs may run at once, across the account. Nothing changes until your word is recorded.</div>
      <label>Job slots<input id="slotIn" type="number" min="1" max="64" value="${esc(slotDefault)}" data-prod="${esc(prod)}"></label>
      <div class="dlg-surface">
        <div class="dlg-h" data-oc-h="Send it to the coordinator with one click — or copy it to type yourself:">Type this in the coordinator's session:</div>
        <code id="slotCmd">Instruction: set ${esc(prod)} job slots to ${esc(slotDefault)}.</code>
        <div class="oneclick" hidden><button class="btn mini" data-cmd="slotCmd">Send as my instruction</button><span class="oc-status"></span></div>
        <button class="btn mini" id="copySlot">Copy words</button>
      </div>
      <div class="dlg-actions"><button class="btn" id="slotDlgCancel">Close</button></div>
    </div>
  </div>`;
  const jobsModalHtml = `
  <div class="modal" id="jobsModal" hidden>
    <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="jobsDlgTitle">
      <h3 id="jobsDlgTitle">Open jobs</h3>
      <div class="dsub">${esc(open)} open · ${esc(merged)} merged, ${esc(closed)} closed (nothing to change) ${roundScoped ? 'this round' : 'to date'}.</div>
      <div class="joblegend">
        <span class="jk"><span class="jdot seg-ready"></span>ready to merge</span>
        <span class="jk"><span class="jdot seg-waiting"></span>waiting on a provider</span>
        <span class="jk"><span class="jdot seg-working"></span>working</span>
        <span class="jk"><span class="jdot seg-blocked"></span>blocked</span>
      </div>
      <div class="joblist">
        ${openJobsListHtml(mergeQueue)}
      </div>
      <div class="dlg-actions"><button class="btn" id="jobsDlgCancel">Close</button></div>
    </div>
  </div>`;
  const anomModalHtml = `
  <div class="modal" id="anomModal" hidden>
    <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="anomDlgTitle">
      <h3 id="anomDlgTitle">What the records show is off</h3>
      <div id="anomDlgList">
        ${anomaliesHtml(anomalies)}
      </div>
      <div class="dlg-actions"><button class="btn" id="anomDlgCancel">Close</button></div>
    </div>
  </div>`;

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
    purposesHtml = `<p class="defn" style="margin:0">No purposes set. Add the first one to aim the work.</p>`;
  }

  // The purpose plan (configure): the ordered list of purposes that aim the work — the current one and the ones queued next —
  // with reorder, add and revise. A purpose is a phase (focus + completion condition) that governs the current round and
  // continues across rounds and tranches until ARCH judges its condition met; it is not a round (the owner does not add or
  // order rounds — ARCH runs those). Add and revise go by INTENT: the owner describes what he wants in plain words and the
  // coordinator drafts the precise, unambiguous wording and proposes it; reorder is the one deterministic list instruction.
  const purposePlanHtml = `
  <!-- PURPOSE PLAN: the phases that aim the work (add / reorder / revise, by intent) -->
  <section class="card span configure" id="purposePlan">
    <h2>Purpose plan — the phases that aim the work</h2>
    <p class="defn">The ordered <b>purposes</b> that aim the work: the current phase and the ones queued next. Add one, reorder what's next with the arrows, or click a card to revise — you give the intent, the coordinator drafts the wording and proposes it for your approval.
      <details class="howto"><summary>How this works</summary><div>A <b>purpose</b> is a phase of the build — a <b>focus</b> and a <b>completion condition</b> (e.g. &ldquo;convert every module&rdquo;, then &ldquo;refactor the store seam&rdquo;). It governs the current round and keeps running across as many rounds and tranches as it takes, until ARCH judges its condition met. You shape these phases; ARCH runs the rounds under them — you don't add or order rounds. A control never changes development on its own: signed in as the owner, adding or revising a purpose sends your intent for the coordinator to draft the precise wording and propose it; otherwise a click shows the exact words to type. Nothing is written until your word is recorded.</div></details>
    </p>
    <div class="addrow">
      <button class="btn" id="addBtn">+ Add a purpose…</button>
    </div>
    <div id="purposes">
      ${purposesHtml}
    </div>
    <div class="applyline" id="applyLine" hidden>
      <span>To apply this order, send it to the coordinator:</span>
      <code id="applyCmd"></code>
      <button class="btn mini" id="copyApply">Copy words</button>
    </div>
  </section>`;

  // Latest words.
  const wordsHtml = (d.latest_words && d.latest_words.length)
    ? d.latest_words.map((w) => `<dd class="words">&ldquo;${esc(w.text)}&rdquo;${w.at ? ` <span style="color:var(--muted);font-style:normal"> — ${esc(w.at)}</span>` : ''}</dd>`).join('\n        ')
    : `<dd class="words" style="font-style:normal;color:var(--muted)">No words recorded yet.</dd>`;

  // The render's age (the owner's "Decision: as recommended", 4 Dec 2026; process/research/panel-staleness-04dec.md). The page
  // is a static render, so the status line states when it was rendered and, ticking in the page, how long ago that was —
  // counted from the render's own time (the dashboard's `now`), never from the page load, which made an old render read
  // fresh. While development runs, a render older than STALE_MIN marks the page out of date and points at Refresh. All of it
  // is client-side and display-only: it gates nothing. With no render time, the line says so and does not tick.
  const renderedAt = now != null && Number.isFinite(Date.parse(now)) ? String(now) : '';
  const renderedLine = now != null ? `rendered ${esc(now)}` : 'render time not recorded';
  const running = d.running !== false;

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
      <div class="sub">What the coordinator renders for you, live from the records store — the tiles and the <b>Purpose plan</b> let you steer with one click; click a tile to drill in. The rest shows state.</div>
    </div>
    <div class="hgroup">
      <span class="prodchip"><span class="d"></span>${esc(prod)}</span>
      <span class="live" id="liveChip"><span class="dot"></span><span id="liveTxt">Live</span></span>
      <button class="refresh" id="refreshBtn" type="button" title="Refresh now — re-render with the current state">↻ Refresh</button>
      <div class="synced" id="syncLine" data-rendered-at="${esc(renderedAt)}" data-running="${running ? '1' : '0'}" data-stale-min="${STALE_MIN}">${renderedLine}</div>
    </div>
  </header>

  <!-- OUT OF DATE (shown by the page's script when the render is older than ${STALE_MIN} minutes while development runs) -->
  <div class="stalebar" id="staleBar" role="status" hidden>
    <span class="stale-ic">!</span>
    <div class="stale-txt"><b>This page is out of date.</b> <span id="staleMsg">It was rendered more than ${STALE_MIN} minutes ago while development is running, so its figures may no longer be current.</span> Refresh to have the coordinator re-render it.</div>
    <button class="refresh" id="staleRefresh" type="button">↻ Refresh</button>
  </div>

  <!-- RUNNING / HALTED -->${statusHtml}

  <!-- SCHEDULED STOP (compact, by the run status) -->${stopLineHtml}

  <!-- KPI TILES (clickable: slots → change; open jobs / anomalies → drill-down) -->
  <div class="tiles">
    <button type="button" class="tile act" id="tileSlots" title="Change the slot limit">
      <div class="k">Job slots <span class="tilecue">change ›</span></div>
      <div class="v">${slotsV}</div>
      <div class="meter"><i style="width:${slotPct}%"></i></div>
      <div class="note">${slotsNote}</div>
    </button>
    <div class="tile" id="tileRound">
      <div class="k">${roundTitle}</div>
      <div class="v">${roundV}</div>
      ${roundMeter}
      <div class="note">${roundNote}</div>
    </div>
    <button type="button" class="tile act" id="tileOpen" title="List the open jobs">
      <div class="k">Open jobs <span class="tilecue">list ›</span></div>
      <div class="v">${esc(open)}</div>
      <div class="note">${openNote}</div>
    </button>
    <button type="button" class="tile act" id="tileAnom" title="Show what the records flag"${anomTotal > 0 ? '' : ' disabled'}>
      <div class="k">Anomalies${anomTotal > 0 ? ' <span class="tilecue">show ›</span>' : ''}</div>
      <div class="v"${anomTotal > 0 ? ' style="color:var(--warn)"' : ''}>${esc(anomTotal)}</div>
      <div class="note">${anomNote}</div>
    </button>
  </div>
${purposePlanHtml}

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

    <!-- ROLES (monitor) -->
    <section class="card">
      <h2>Standing roles</h2>
      <div class="roles">
        ${rolesHtml(d.roles, d.feeds, d.roles_source)}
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
    <b>It updates on its own.</b> The coordinator refreshes this page from the store as development changes — a job merges, a slot frees, a purpose advances, an anomaly appears. The line under <b>Refresh</b> says how long ago this copy was rendered; if it falls more than ${STALE_MIN} minutes behind while development runs, the page says it is out of date, and <b>Refresh</b> asks the coordinator to re-render it.
    <br><br>
    <b>Monitor vs configure.</b> Everything here is read from the records store, so it is always what the system actually holds, never a session's memory. The <b>Halt</b> button, the <b>Job slots</b> tile, the <b>scheduled stop</b> and the <b>Purpose plan</b> are <b>controls</b>; <span id="ocFootnote" data-oc="because you are signed in as the owner, each binary control (halt, lift, the slot max, the scheduled stop) sends with one click — the panel posts it as your own authenticated comment to the coordinator, who records it — and adding or revising a purpose sends your intent for the coordinator to draft the precise wording and propose it. Nothing is written until the coordinator records your word.">by your choice they are surface-and-type — a click shows you the exact words to type to the coordinator, and the panel updates only once your word is recorded, so nothing here changes development on its own.</span> The rest only shows state.
  </div>

</div>

<!-- revise-a-purpose dialog (intent, not final field text) -->
<div class="modal" id="editModal" hidden>
  <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="dlgTitle">
    <h3 id="dlgTitle">Revise this purpose</h3>
    <div class="dsub">Describe what you want the purpose to achieve, in your own words. The coordinator drafts the precise name, focus and completion condition from your intent — unambiguous, and a condition ARCH can judge met — and proposes them for your approval. You don't type the final field text, and nothing changes until your word is recorded.</div>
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
${slotModalHtml}${jobsModalHtml}${anomModalHtml}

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

header{display:flex;flex-wrap:wrap;gap:10px 16px;align-items:flex-start;justify-content:space-between;margin-bottom:8px}
.title{flex:1 1 320px;min-width:0}
.title h1{font-size:1.7rem;font-weight:700;letter-spacing:-.01em}
.title .sub{color:var(--muted);font-size:13.5px;margin-top:4px}
.hgroup{display:flex;flex-direction:row;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:7px 9px}
.prodchip{display:inline-flex;align-items:center;gap:7px;font-family:var(--display);font-weight:600;
  font-size:13px;background:var(--card);border:1px solid var(--line);border-radius:999px;padding:4px 11px}
.prodchip .d{width:8px;height:8px;border-radius:2px;background:var(--accent)}
.live{display:inline-flex;align-items:center;gap:6px;font-family:var(--display);font-weight:600;font-size:12px;
  color:var(--good);background:var(--good-soft);border-radius:999px;padding:3px 10px}
.live .dot{width:7px;height:7px;border-radius:50%;background:var(--good);animation:pulse 1.8s ease-in-out infinite}
@keyframes pulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.35;transform:scale(.75)}}
.synced{color:var(--muted);font-size:12px;text-align:right;flex-basis:100%;margin:0}
.synced.stale{color:var(--warn);font-weight:600}
.live.stale{color:var(--warn);background:var(--warn-soft)}
.live.stale .dot{background:var(--warn);animation:none}
.stalebar{display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px;margin:18px 0 0;padding:12px 16px;
  border:1px solid var(--warn);border-left:4px solid var(--warn);border-radius:12px;background:var(--warn-soft);font-size:13.5px}
.stalebar[hidden]{display:none}
.stalebar .stale-ic{flex:none;display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;
  border-radius:50%;background:var(--warn);color:#fff;font-weight:700;font-size:13px}
.stalebar .stale-txt{flex:1 1 260px}
.refresh{display:inline-flex;align-items:center;gap:6px;font-family:var(--display);font-weight:600;font-size:12px;
  color:var(--fg);background:var(--card);border:1px solid var(--line);border-radius:999px;padding:4px 11px;cursor:pointer;
  transition:border-color .15s,color .15s}
.refresh:hover{border-color:var(--accent);color:var(--accent)}
.refresh[aria-busy="true"]{opacity:.6;pointer-events:none}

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

/* the compact scheduled-stop control, by the run status */
.stopline{display:grid;gap:9px;border:1px solid var(--line);border-radius:10px;
  background:var(--card);padding:11px 14px;margin:-10px 0 24px;font-size:13.5px}
.stopline.scheduled{border-left:3px solid var(--warn)}
.sl-head{font-weight:600;color:var(--muted);font-size:12px;letter-spacing:.04em;text-transform:uppercase}
.sl-opt{display:grid;gap:7px}
.sl-check{display:flex;align-items:center;gap:9px;cursor:pointer}
.sl-check input{width:16px;height:16px;accent-color:var(--accent)}
.sl-sched{color:var(--fg)}
.sl-cmd{display:flex;flex-wrap:wrap;gap:8px 10px;align-items:center}
.sl-clear{margin-top:2px}
.stopline code{background:var(--card2);border:1px solid var(--line);border-radius:7px;padding:6px 9px;font-size:12px;overflow-wrap:anywhere}

/* the Open-jobs drill-down list */
.joblegend{display:flex;flex-wrap:wrap;gap:6px 14px;margin:2px 0 10px;font-size:12px;color:var(--muted)}
.joblegend .jk{display:flex;align-items:center;gap:6px}
.joblegend .jdot{margin-top:0}
.joblist{display:grid;gap:2px;max-height:48vh;overflow:auto}
.jobrow{display:flex;align-items:flex-start;gap:10px;padding:9px 2px;border-bottom:1px solid var(--line)}
.jobrow:last-child{border-bottom:0}
.jdot{flex:none;width:9px;height:9px;border-radius:3px;margin-top:5px}
.jtxt{font-size:13.5px}
.jtxt b{font-family:var(--display);font-weight:600}
.jpr{color:var(--muted);font-size:12.5px}
.jstat{font-size:10.5px;letter-spacing:.05em;text-transform:uppercase;color:var(--muted);font-weight:600;margin-left:4px}
.jwhy{color:var(--muted);font-size:12.5px;margin-top:2px}
.jobnone{color:var(--muted);font-size:13.5px;padding:8px 0}

/* the collapsible "How this works" disclosure */
.howto{margin-top:6px}
.howto summary{cursor:pointer;color:var(--accent);font-weight:600;font-size:12.5px;list-style:none}
.howto summary::-webkit-details-marker{display:none}
.howto summary::before{content:"\\25B8 "}
.howto[open] summary::before{content:"\\25BE "}
.howto > div{margin-top:8px;color:var(--muted);font-size:12.5px;line-height:1.55}

.tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin-bottom:24px}
.tile{border:1px solid var(--line);border-radius:12px;background:var(--card);padding:15px 16px}
button.tile{margin:0;text-align:left;font:inherit;color:inherit;width:100%;display:block}
.tile.act{cursor:pointer;transition:border-color .15s,box-shadow .15s}
.tile.act:hover{border-color:var(--accent)}
.tile.act:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.tile.act[disabled]{cursor:default}
.tile .k{font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);font-weight:600;
  display:flex;justify-content:space-between;align-items:baseline;gap:8px}
.tilecue{color:var(--accent);font-size:11px;letter-spacing:0;text-transform:none;font-weight:600;opacity:0;transition:opacity .15s}
.tile.act:hover .tilecue,.tile.act:focus-visible .tilecue{opacity:1}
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

/* the open-jobs status colours, used by the drill-down list's dots */
.seg-working{background:var(--info)} .seg-ready{background:var(--good)}
.seg-waiting{background:var(--warn)} .seg-blocked{background:var(--bad)} .seg-held{background:var(--muted)}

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
  .grid{grid-template-columns:1fr}
  .hgroup{justify-content:flex-start}
  .synced{text-align:left}
}
@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}`;

// The page's interactions — surface-and-type, the reorder apply line, the edit dialog, and the render-age ticker (counted
// from the render's own time, with the out-of-date mark). Static; it writes nothing real and reads nothing but the DOM. Guarded so the halt controls, absent when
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

  // A reusable modal: a trigger opens it; a Close button, a backdrop click or Escape closes it.
  function wireModal(modalId,openId,cancelId,onOpen){
    var m=$(modalId),open=$(openId),cancel=$(cancelId);
    function close(){if(m)m.hidden=true;}
    if(open&&m)open.addEventListener('click',function(){m.hidden=false;if(onOpen)onOpen();});
    if(cancel)cancel.addEventListener('click',close);
    if(m)m.addEventListener('click',function(e){if(e.target===m)close();});
  }
  document.addEventListener('keydown',function(e){if(e.key==='Escape'){[].forEach.call(document.querySelectorAll('.modal'),function(m){if(!m.hidden)m.hidden=true;});}});

  // Job slots — click the tile to open the change dialog; the number composes the instruction, sent with one click or copied.
  var slotIn=$('slotIn'),slotCmd=$('slotCmd');
  function composeSlot(){if(!slotIn||!slotCmd)return;var p=slotIn.getAttribute('data-prod')||'the product';var n=slotIn.value||'…';slotCmd.textContent='Instruction: set '+p+' job slots to '+n+'.';}
  if(slotIn)slotIn.addEventListener('input',composeSlot);
  var copySlot=$('copySlot'); if(copySlot)copySlot.addEventListener('click',function(){copy(slotCmd.textContent,this);});
  wireModal('slotModal','tileSlots','slotDlgCancel',function(){if(slotIn){slotIn.focus();slotIn.select&&slotIn.select();}});

  // Open jobs and Anomalies — click the tile to open the read-only drill-down dialog.
  wireModal('jobsModal','tileOpen','jobsDlgCancel');
  wireModal('anomModal','tileAnom','anomDlgCancel');

  // Scheduled stop — each boundary checkbox (this round, this purpose) reveals its composed instruction (fixed to the current
  // round / current purpose, no arbitrary number); send with one click or copy. A single Clear shows when either is scheduled.
  [['rsCheck','rsCmdWrap'],['rspCheck','rspCmdWrap']].forEach(function(pair){
    var c=$(pair[0]),w=$(pair[1]);
    if(c&&w)c.addEventListener('change',function(){w.hidden=!c.checked;});
  });
  var rsCopy=$('rsCopy'); if(rsCopy)rsCopy.addEventListener('click',function(){copy($('rsCmd').textContent,this);});
  var rspCopy=$('rspCopy'); if(rspCopy)rspCopy.addEventListener('click',function(){copy($('rspCmd').textContent,this);});
  var rsClearCopy=$('rsClearCopy'); if(rsClearCopy)rsClearCopy.addEventListener('click',function(){copy($('rsClearCmd').textContent,this);});

  // Preview the halted view (only offered while running).
  var bar=$('statusbar'),lbl=$('stateLbl'),meta=$('stateMeta'),previewHalt=$('previewHalt'),ph=false;
  if(previewHalt&&bar&&lbl&&meta)previewHalt.addEventListener('click',function(){
    ph=!ph;bar.classList.toggle('halted',ph);
    lbl.textContent=ph?'Halted':'Running';
    meta.textContent=ph?'A stop stands. next-job, open, merge and walks decline.':'No stop stands. Jobs and merges proceed.';
    this.textContent=ph?'Back to running view':'Preview the halted view';
  });

  // Add / revise a purpose dialog — opened by "+ Add a purpose" or by clicking a purpose card. The owner describes his INTENT
  // in plain words; the composed instruction asks the coordinator to draft the precise wording and propose it. He never types
  // the final field text here. "add" drafts the next purpose; "revise" names the purpose being changed.
  var modal=$('editModal');
  var fIntent=$('fIntent'),dlgCur=$('dlgCur'),dlgCmd=$('dlgCmd'),dlgTitle=$('dlgTitle'),mode='revise',curName='';
  function composeDlg(){
    var v=(fIntent.value||'').trim();
    dlgCmd.textContent=(mode==='add')
      ? 'Instruction: draft the next purpose — intent: '+(v||'…')+'.'
      : "Instruction: revise the purpose '"+curName+"' — intent: "+(v||'…')+'.';
  }
  function openAdd(){
    mode='add';if(dlgTitle)dlgTitle.textContent='Add a purpose';
    if(dlgCur)dlgCur.textContent='New purpose — added at the end of the plan';
    fIntent.value='';
    composeDlg();modal.hidden=false;fIntent.focus();
  }
  function openEdit(card){
    mode='revise';if(dlgTitle)dlgTitle.textContent='Revise this purpose';
    curName=card.getAttribute('data-name')||'';
    if(dlgCur)dlgCur.textContent='Purpose: '+(curName||'(unnamed)');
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
  var addBtn=$('addBtn'); if(addBtn)addBtn.addEventListener('click',openAdd);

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

  // The render's age, ticking: counted from the render's own time (data-rendered-at, the dashboard's now), never from the page
  // load. While development runs (data-running) a render older than data-stale-min minutes marks the page out of date: the
  // line turns to the warning style, the Live chip reads "Out of date", and the banner points at Refresh. A missing or
  // unreadable render time leaves the line as rendered; a clock behind the render's reads 0s, never a negative age.
  var sync=$('syncLine');
  if(sync){
    var at=Date.parse(sync.getAttribute('data-rendered-at')||''),base=sync.textContent;
    var running=sync.getAttribute('data-running')==='1';
    var staleMin=Number(sync.getAttribute('data-stale-min'))||15;
    var bar=$('staleBar'),msg=$('staleMsg'),live=$('liveChip'),liveTxt=$('liveTxt');
    var ago=function(ms){var s=Math.max(0,Math.floor(ms/1000));if(s<60)return s+'s';var m=Math.floor(s/60);if(m<60)return m+' min';
      var h=Math.floor(m/60);if(h<48)return h+' h'+(m%60?' '+(m%60)+' min':'');var dd=Math.floor(h/24);return dd+' d'+(h%24?' '+(h%24)+' h':'');};
    var tick=function(){
      if(!isFinite(at))return;
      var age=Date.now()-at,stale=running&&age>staleMin*60000;
      sync.textContent=base+' · '+ago(age)+' ago';
      sync.classList.toggle('stale',stale);
      if(live)live.classList.toggle('stale',stale);
      if(liveTxt)liveTxt.textContent=stale?'Out of date':'Live';
      if(bar){
        if(stale&&msg)msg.textContent='It was rendered '+ago(age)+' ago while development is running, so its figures may no longer be current.';
        bar.hidden=!stale;
      }
    };
    tick();setInterval(tick,1000);
  }
  var sr=$('staleRefresh'),rbx=$('refreshBtn');
  if(sr&&rbx)sr.addEventListener('click',function(){rbx.click();});

  // Refresh: the panel is a static render, so a click re-fetches it. When the owner can reach the coordinator (sendToClaude),
  // it first wakes the coordinator to re-render with the current state, then reloads to show it; otherwise it reloads the
  // latest publish. Harmless for any viewer (a reload); the wake path is editor-only and falls back to a plain reload.
  var rb=$('refreshBtn');
  if(rb)rb.addEventListener('click',function(){
    if(rb.getAttribute('aria-busy')==='true')return;
    rb.setAttribute('aria-busy','true');rb.textContent='↻ Refreshing…';
    var reload=function(){location.reload();};
    var c=window.__ocComments;
    if(c&&typeof c.sendToClaude==='function'&&typeof c.canSendToClaude==='function'){
      Promise.resolve().then(function(){return c.canSendToClaude();}).then(function(can){
        if(can==='available'){
          return Promise.resolve().then(function(){return c.anchorFor(rb);})
            .then(function(a){return c.sendToClaude({anchor:a,text:'Refresh the control panel: re-render it with the current state.'});})
            .then(function(){rb.textContent='↻ Re-rendering… reloading';setTimeout(reload,7000);});
        }
        setTimeout(reload,300);
      }).catch(function(){setTimeout(reload,300);});
    } else { setTimeout(reload,300); }
  });

  // Configure-half (the owner's Decision: B, authenticate, 3 Dec). Each binary control can be SENT with one click as the
  // owner's own authenticated comment to the coordinator, who then records it — never the page writing on its own say-so.
  // Purely additive over surface-and-type and null-safe: it turns on only after the page confirms, on load, that the artifact
  // runtime is present, the signed-in viewer is the OWNER (user.isOwner()), and the comments capability is available. Absent
  // any of these — a plain HTML file, a non-owner, a view where the capability resolves null — the copy-and-type step stands
  // alone. claude.ai attributes the comment to the signed-in viewer, so the page cannot forge the owner's word; the coordinator
  // still verifies the owner authored it before writing. INSTANT-WAKE (the owner's Decision: build the instant-wake
  // (sendToClaude) fix, 3 Dec): when the artifact can reach a Claude session (canSendToClaude 'available'), the send goes
  // through sendToClaude, which posts the SAME owner-attributed comment AND wakes the coordinator at once — so a control acts
  // immediately, above all "Lift the stop" while development is stopped, when the coordinator holds no poll. Where Claude
  // cannot be reached (no session, not an editor, the verb absent, or the runtime older), it falls back to create(), a plain
  // comment the coordinator reads on its next refresh; claude_unavailable guarantees nothing was posted, so that fall-back
  // never double-posts. Both verbs post only from this deliberate click, never on load. Every other outcome keeps the words to type.
  function ocStatus(el,cls,msg){if(!el)return;el.className='oc-status'+(cls?(' '+cls):'');el.textContent=msg;}
  function ocSend(comments,btn,status){
    var src=$(btn.getAttribute('data-cmd'));var text=src?(src.textContent||'').trim():'';
    if(!text){ocStatus(status,'err','Nothing to send.');return;}
    btn.disabled=true;ocStatus(status,'','Sending as your instruction…');
    var done=btn.getAttribute('data-oc-done')||'Sent as your instruction. The coordinator records it next; this panel updates when it does.';
    var woke=btn.getAttribute('data-oc-woke')||'Sent as your instruction — the coordinator is notified now and acts on it.';
    var reachP=(typeof comments.canSendToClaude==='function')
      ?Promise.resolve().then(function(){return comments.canSendToClaude();}).catch(function(){return 'off';})
      :Promise.resolve('off');
    Promise.all([Promise.resolve().then(function(){return comments.anchorFor(btn);}),reachP]).then(function(a){
      var anchor=a[0],reach=a[1];
      if(reach==='available'&&typeof comments.sendToClaude==='function'){
        return comments.sendToClaude({anchor:anchor,text:text}).then(function(){ocStatus(status,'ok',woke);},function(e){
          if(e&&e.code==='claude_unavailable')return comments.create({anchor:anchor,text:text}).then(function(){ocStatus(status,'ok',done);});
          throw e;
        });
      }
      return comments.create({anchor:anchor,text:text}).then(function(){ocStatus(status,'ok',done);});
    }).catch(function(e){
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
      if(comments)window.__ocComments=comments;
      if(!comments||typeof comments.create!=='function'||typeof comments.anchorFor!=='function')return;
      return Promise.resolve().then(function(){
        try{return user&&typeof user.isOwner==='function'?user.isOwner():false;}catch(e){return false;}
      }).then(function(owner){if(owner)ocEnable(comments);},function(){});
    }).catch(function(){});
  }
})();`;
