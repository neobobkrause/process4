// What the roles and the owner read, on the product's store (the store and notice design of 14 December 2026,
// process/research/to-the-rule-14dec/design-iteration-3.md, "the design": section 2, "Calculated when read"; requirements
// 42-46 of process/build-management-design.md). Each answer is calculated by the store from its rows when asked and kept
// nowhere; these commands reshape reads and bind nothing. The panel is given only what the store feeds.
import { renderPanel } from '../panel.mjs';
import { loadConfig } from '../config.mjs';
import { storeFor, storeOf } from '../store.mjs';
import { fail } from '../util.mjs';
import { blockWords } from './jobcommon.mjs';

const yes = (v) => v === true || ['on', 'true', '1'].includes(v);
const json = (ctx, v) => { ctx.log(JSON.stringify(v, null, 2)); return 0; };
const CONVERSION_KINDS = new Set(['conversions-only', 'first-n']);

/**
 * How far a conversion purpose has got (process/decisions/panel-plan.md, on main: "the figure is ... every ordered module for
 * a conversions-only [purpose], the first n for a first-n [purpose]"): of the modules in order (GET /modules), all, or the
 * first n the purpose's focus names, how many are converted, and of the rest how many have an open conversion job working or
 * blocked, and how many have none. Null for any other kind of purpose, or with no module in scope.
 */
function planProgress(st, d) {
  if (!CONVERSION_KINDS.has(d.purpose.kind)) return null;
  const n = d.purpose.kind === 'first-n' && Number.isInteger(d.purpose.focus?.n) ? d.purpose.focus.n : null;
  const mods = st.get('/modules').modules;
  const scope = n == null ? mods : mods.slice(0, n);
  if (!scope.length) return null;
  const jobs = new Map(d.jobs.list.filter((j) => j.kind === 'conversion').map((j) => [j.module, j]));
  const open = scope.filter((m) => !m.converted && jobs.has(m.name));
  const blocked = open.filter((m) => blockWords(jobs.get(m.name))).length;
  const converted = scope.filter((m) => m.converted).length;
  return { total: scope.length, converted, in_progress: open.length - blocked, blocked, not_started: Math.max(0, scope.length - converted - open.length) };
}

/**
 * The panel's data (tool/lib/panel.mjs renderPanel) from the store's reads: GET /dashboard, /settings (the purposes, the
 * scheduled stop), /merge-order (what holds each ready job), /modules (a conversion purpose's progress).
 */
export function panelData(st) {
  const d = st.get('/dashboard');
  const s = st.get('/settings');
  const order = st.get('/merge-order').ready;
  const waiting = order.filter((r) => !r.may);
  const purposes = s.purposes.map((p) => ({ name: p.name, focus: p.focus ? JSON.stringify(p.focus) : null, condition: p.condition, notices: p.notices, current: p.current }));
  const at = purposes.findIndex((p) => p.current);
  const pp = planProgress(st, d);
  return {
    dashboard: {
      now: d.now, running: d.running, stop: d.stop, tranche: d.tranche, round: d.round, slots: d.slots,
      jobs: {
        open: d.jobs.open, ready: d.jobs.ready - waiting.length, waiting: waiting.length, blocked: d.jobs.blocked,
        merged: d.jobs.merged, window: 'round', next: d.next[0] ?? null,
        next_why: d.next.length ? null : d.check.length ? `${d.check.length} module(s) wait for a check session` : 'none ready',
      },
      plan: at >= 0 ? { current: purposes[at], next: purposes.slice(at + 1) } : null,
      focus: at < 0 ? { kind: d.purpose.kind, words: 'the default purpose: all work' } : null,
      plan_progress: pp,
      round_stop: s.scheduled?.at === 'round' ? { round: d.round, words: s.scheduled.words } : null,
      purpose_stop: s.scheduled?.at === 'purpose' ? { purpose: s.scheduled.purpose ?? d.purpose.name ?? d.purpose.kind } : null,
      roles: Object.fromEntries(Object.entries(d.roles || {}).map(([k, v]) => [k, { session: v.session }])),
    },
    mergeQueue: {
      ready: order.map((r) => ({ module: r.module, pr: r.pr, verdict: r.may ? 'merges' : 'waits', held_by: [r.stop ? 'the stop' : null, r.notices ? `${r.notices} notice row(s)` : null, ...r.waits.map((w) => w.module)].filter(Boolean) })),
      not_ready: d.jobs.list.filter((j) => !j.ready || blockWords(j)).map((j) => ({ module: j.module, pr: j.pr, why: blockWords(j) ? `blocked: ${blockWords(j)}` : 'working' })),
    },
  };
}

/** dashboard [--html]: what governs and the progress (requirements 42-44), from GET /dashboard; with --html, the panel page. */
export function dashboardCmd(ctx, a = {}) {
  const st = storeFor(ctx);
  if (!yes(a.html)) return json(ctx, st.get('/dashboard'));
  const { dashboard, mergeQueue } = panelData(st);
  ctx.log(renderPanel({ dashboard, mergeQueue, product: storeOf(loadConfig(ctx.root) || {}).product }));
  return 0;
}

/** statuses: the roles, the slots and the session counts (GET /statuses; requirement 43). */
export const statusesCmd = (ctx) => json(ctx, storeFor(ctx).get('/statuses'));

// ---- ask: short, already-reasoned answers (requirement 45) ----

const ASK_MAX = 8000;
const bytes = (t) => Buffer.byteLength(t, 'utf8');
/** Fits the lines into max bytes: the last lines go first, and the cut is marked. */
function fit(lines, max) {
  const out = [...lines];
  const mark = '(cut to fit the byte cap)';
  if (bytes(out.join('\n')) <= max) return out.join('\n');
  while (out.length > 1 && bytes([...out, mark].join('\n')) > max) out.pop();
  const text = [...out, mark].join('\n');
  return bytes(text) <= max ? text : Buffer.from(text, 'utf8').subarray(0, max).toString('utf8').replace(/�$/, '');
}
const rowWords = (n) => (n.provider === '' ? 'the whole module' : `${n.provider} ${n.item}${n.part ? ` ${n.part}` : ''}`);
// the modules that handed a flaw back in this round wait for the next (process/decisions/round.md point 4)
const FINISHED = 'finished for the round (a job of it handed a flaw back in this round): offered again when the next round opens';

function askNext(st) {
  const p = st.get('/plan');
  const order = st.get('/merge-order').ready;
  const o = st.get('/owed');
  const lines = [];
  if (p.stopped) lines.push("the owner's stop stands: nothing of the build is handed out, opened or merged");
  const next = [...p.at_once, ...p.hand_out];
  lines.push(`next start: ${next[0] ? `${next[0]}${p.at_once.includes(next[0]) ? ' (told and earlier than the latest running job: it starts at once, above the slots)' : ''}` : p.check.length && p.slots.free ? 'a check session' : 'none'}`);
  if (next.length > 1) lines.push(`then: ${next.slice(1).join(', ')}`);
  if (p.check.length) lines.push(`to check (notices their only work): ${p.check.join(', ')}`);
  if (p.finished?.length) lines.push(`${FINISHED}: ${p.finished.join(', ')}`);
  lines.push('merges, earliest in the order first:');
  for (const r of order) lines.push(`  ${r.pr} ${r.module}: ${r.may ? 'may merge' : `waits for ${[r.stop ? 'the stop' : null, r.notices ? `${r.notices} notice row(s)` : null, ...r.waits.map((w) => `${w.module} (${w.pr})`)].filter(Boolean).join(', ')}`}`);
  if (!order.length) lines.push('  none ready');
  for (const q of o.questions) lines.push(`design question with ARCH: ${q.module}`);
  lines.push(slotsLine(p.slots));
  return lines;
}

/**
 * The slots in words (requirement 8): in use of the number, and, where it is what binds, the cap of 1.5 times the number on
 * running plus finished-and-waiting.
 */
export function slotsLine(sl) {
  const capBinds = sl.free === 0 && sl.running < sl.number && sl.cap != null;
  return `slots: ${sl.in_use} of ${sl.number} in use, ${sl.free} free${capBinds ? `; running plus finished-and-waiting ${sl.running + sl.jobs_ready} of ${sl.cap} (1.5 times the slots) binds` : ''}`;
}

function askDepends(st, module) {
  const m = st.get('/module', { name: module });
  const providers = new Set();
  let after = '';
  for (;;) {
    const page = st.get('/uses', { module, after });
    for (const e of page.entries) for (const r of e.rows) if (r.n === 0 && r.provider) providers.add(r.provider);
    if (!page.next) break;
    after = page.next;
  }
  const lines = [`${module}: ${m.state}${m.job ? `, its job ${m.job}` : ''}${m.frozen ? ', frozen this round' : ''}`];
  lines.push(`uses: ${[...providers].sort().join(', ') || 'none'}`);
  for (const pv of [...providers].sort()) {
    try { const x = st.get('/module', { name: pv }); lines.push(`  ${pv}: ${x.state}${x.job ? `, its job ${x.job}` : ''}`); } catch (e) { if (e.status !== 404) throw e; lines.push(`  ${pv}: not in the module list`); }
  }
  const users = st.get('/users', { module }).users;
  lines.push(`used by: ${users.map((u) => u.module).join(', ') || 'none'}`);
  return lines;
}

function askHappened(st, round) {
  const h = st.get('/happened');
  if (round != null) return roundAccount(st, h, Number(round));
  const lines = ['merges of this tranche, in order:'];
  for (const g of h.merges) lines.push(`  ${g.count}. ${g.kind}${g.module ? ` ${g.module}` : ''}${g.pr ? ` (${g.pr})` : ''}, round ${g.round ?? '-'}, ${String(g.commit).slice(0, 10)}`);
  if (!h.merges.length) lines.push('  none');
  lines.push('flaws of this tranche:');
  for (const f of h.flaws) lines.push(`  ${f.id} ${f.module}: ${f.state}${f.fixed_by ? ` by ${String(f.fixed_by).slice(0, 10)}` : ''}${f.handed ? `, handed back ${f.handed}` : ''}: ${f.words}`);
  if (!h.flaws.length) lines.push('  none');
  return lines;
}

/**
 * The account of a round (requirement 46, "an account after each round"): its merges in order, the flaws they fixed, the
 * flaws set aside, and the jobs blocked now (a blocked module's work carries to the next round, design/02 l.44), from the
 * rows while they exist.
 */
function roundAccount(st, h, r) {
  const merges = h.merges.filter((g) => g.round === r);
  const commits = new Set(merges.map((g) => g.commit));
  const lines = [`the account of round ${r}: ${merges.length} merge(s)`];
  for (const g of merges) lines.push(`  ${g.count}. ${g.kind}${g.module ? ` ${g.module}` : ''}${g.pr ? ` (${g.pr})` : ''}, ${String(g.commit).slice(0, 10)}`);
  const fixed = h.flaws.filter((f) => f.state === 'fixed' && commits.has(f.fixed_by));
  lines.push(`flaws fixed: ${fixed.length ? fixed.map((f) => `${f.id} ${f.module}: ${f.words}`).join('; ') : 'none'}`);
  const aside = h.flaws.filter((f) => f.state === 'aside');
  lines.push(`flaws set aside: ${aside.length ? aside.map((f) => `${f.id} ${f.module}: ${f.words}`).join('; ') : 'none'}`);
  const blocked = st.get('/dashboard').jobs.list.filter((j) => blockWords(j));
  lines.push(`blocked: ${blocked.length ? blocked.map((j) => `${j.module} (${j.pr}): ${blockWords(j)}`).join('; ') : 'none'}`);
  return lines;
}

function askAhead(st) {
  const p = st.get('/plan');
  const lines = [];
  if (p.stopped) lines.push("the owner's stop stands");
  lines.push(`purpose: ${p.purpose.kind}${p.purpose.notices ? '' : ' (sends no notices)'}; round ${p.round ?? '-'}; frozen up to place ${p.frontier ?? 'none'}`);
  lines.push('the plan, in module order:');
  for (const w of p.waiting) {
    const work = [w.work.conversion ? 'conversion' : null, w.work.requirements.length ? `${w.work.requirements.length} requirement(s)` : null, w.work.flaws.length ? `${w.work.flaws.length} flaw(s)` : null, w.work.notices ? `${w.work.notices} notice row(s)` : null].filter(Boolean).join(', ');
    lines.push(`  ${w.module}: ${work}; ${w.for === 'check' ? 'for a check session' : 'for a job'}${w.frozen ? ', frozen' : ''}${w.held ? `, held by ${w.held}` : ''}${w.question ? ', a design question' : ''}`);
  }
  if (!p.waiting.length) lines.push('  none: every module is settled, or has its job');
  if (p.finished?.length) lines.push(`${FINISHED}: ${p.finished.join(', ')}`);
  return lines;
}

function askWhy(st, module) {
  const h = st.get('/happened', { module });
  const lines = [`${module}: ${h.state}`];
  if (!h.why.converted) lines.push('  not converted');
  if (h.why.requirements.length) lines.push(`  unmet requirements in scope: ${h.why.requirements.join(', ')}`);
  const r = h.state === 'finished for the round' ? st.get('/settings').round : null;
  let told = false;
  for (const f of h.why.flaws) {
    const now = r && f.handed_in && f.handed_in.tranche === r.tranche && f.handed_in.number === r.number;
    told ||= now;
    lines.push(`  open flaw ${f.id}: ${f.words}${now ? `; handed back in this round, so ${module} is ${FINISHED}` : ''}`);
  }
  // the flaw handed back may since have been set aside or placed on another module: the module is finished all the same
  if (r && !told) lines.push(`  a flaw of it was handed back in this round, so ${module} is ${FINISHED}`);
  for (const n of h.why.notices) lines.push(`  told of ${rowWords(n)} by ${n.merge ? `merge ${n.merge.count} (${n.merge.kind}${n.merge.module ? ` ${n.merge.module}` : ''})` : `merge count ${n.count}`}${n.failed ? ', its check failed' : ''}: ${n.what}`);
  if (lines.length === 1) lines.push('  nothing brings it back');
  return lines;
}

function askMoved(st, round) {
  const r = round != null ? Number(round) : st.get('/settings').round.number;
  const h = st.get('/happened');
  const merges = h.merges.filter((g) => g.round === r);
  return [`round ${r ?? '-'}: ${merges.length} merge(s)`, ...merges.map((g) => `  ${g.count}. ${g.kind}${g.module ? ` ${g.module}` : ''}${g.pr ? ` (${g.pr})` : ''}`)];
}

function askTold(st, pr) {
  try {
    const p = st.get('/preflight', { pr });
    const lines = [`pull request ${pr} (${p.module}) is open: a merge of it now would tell (a warning, worked out from its branch rows):`];
    for (const t of p.told) lines.push(`  ${t.module}: ${t.provider} ${t.item}${t.part ? ` ${t.part}` : ''}`);
    if (!p.told.length) lines.push('  no one');
    return lines;
  } catch (e) { if (e.status !== 404) throw e; }
  const g = st.get('/happened').merges.find((x) => String(x.pr) === String(pr));
  if (!g) return [`pull request ${pr}: no open job and no merge of this tranche holds it`];
  const told = st.get('/modules').modules.flatMap((m) => m.notices.filter((n) => n.count === g.count).map((n) => `  ${m.name}: ${rowWords(n)}${n.failed ? ' (its check failed)' : ''}`));
  return [`merge ${g.count} of pull request ${pr} told, of what still waits (a notice dealt with is deleted):`, ...(told.length ? told : ['  no one now'])];
}

/** ask <next | depends <m> | happened [--round <n>] | ahead | why <m> | moved [--round <n>] | told <pr>> [--max <n>]. */
export function askCmd(ctx, a = {}) {
  const [q, arg] = a._ || [];
  const st = storeFor(ctx);
  const need = (what) => arg || fail(`say ask ${q} <${what}>`);
  const answers = {
    next: () => askNext(st),
    depends: () => askDepends(st, need('module')),
    happened: () => askHappened(st, a.round),
    ahead: () => askAhead(st),
    why: () => askWhy(st, need('module')),
    moved: () => askMoved(st, a.round),
    told: () => askTold(st, need('pr')),
  };
  if (!answers[q]) fail('say ask next | depends <module> | happened [--round <n>] | ahead | why <module> | moved [--round <n>] | told <pr>');
  ctx.log(fit(answers[q](), Number(a.max) > 0 ? Number(a.max) : ASK_MAX));
  return 0;
}

export const commands = {
  dashboard: (ctx, a) => dashboardCmd(ctx, a),
  statuses: (ctx) => statusesCmd(ctx),
  ask: (ctx, a) => askCmd(ctx, a),
};
