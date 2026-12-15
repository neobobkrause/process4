// Handing out work, on the product's store (the store and notice design of 14 December 2026,
// process/research/to-the-rule-14dec/design-iteration-3.md, "the design": section 3, "Hand-out" and "Told"; requirements
// 2-11, 18, 20, 26 of process/build-management-design.md). The plan is calculated by the store from its rows when asked (GET
// /plan) and stored nowhere; nothing is read from pull requests. Work is handed out after a merge, when a check session ends,
// and whenever nothing is running: these commands only answer; ARCH acts (opens the job, starts the check session).
import { storeFor } from '../store.mjs';
import { slotsLine } from './views.mjs';
import { blockWords } from './jobcommon.mjs';

const workLine = (w) => [
  w.work.conversion ? 'conversion: bring the module into the coding standard' : null,
  w.work.requirements.length ? `requirements ${w.work.requirements.join(', ')}` : null,
  w.work.flaws.length ? `flaws ${w.work.flaws.join(', ')}` : null,
  w.work.notices ? `${w.work.notices} notice row(s)` : null,
].filter(Boolean).join('; ');
// The job's kind, as `open` names it: a conversion where the module is not converted; told where its only work is notices
// (one whose check failed); else ordinary.
const kindOf = (w) => (w.work.conversion ? 'conversion' : !w.work.requirements.length && !w.work.flaws.length ? 'told' : 'ordinary');

/**
 * next-job: from GET /plan alone. The owner's stop: none. Else the earliest module a job can be given now within the free slots
 * (requirements 8, 9); else, where a module whose only work is notices waits and a slot is free, a check session to start
 * (design "Told"). A told module earlier than the latest running job starts at once unless frozen, above the limits
 * (requirement 9; design part 2 section 5): the store's plan names it in `at_once`.
 */
export function nextJobCmd(ctx) {
  const p = storeFor(ctx).get('/plan');
  if (p.stopped) { ctx.log("the owner's stop stands: none handed out"); return 0; }
  const at = (m) => p.waiting.find((w) => w.module === m);
  // requirement 8: in use of the number, naming the cap of 1.5 times it where that is what binds
  const capBinds = p.slots.free === 0 && p.slots.running < p.slots.number;
  const slots = `slots in use ${p.slots.in_use} of ${p.slots.number}${capBinds ? `; running plus finished-and-waiting ${p.slots.running + p.slots.jobs_ready} of ${p.slots.cap} (1.5 times the slots) binds` : ''}`;
  const now = p.at_once[0] ?? p.hand_out[0] ?? null;
  if (now) {
    const w = at(now);
    ctx.log(`module: ${now}`);
    ctx.log(`work: ${workLine(w)}`);
    ctx.log(`kind: ${kindOf(w)}`);
    ctx.log(`then: open --module ${now} opens its job and prints its starting instructions`);
    if (p.at_once.includes(now)) ctx.log(`${now} is told and earlier than the latest running job: it starts at once, above the slots`);
    ctx.log(slots);
    return 0;
  }
  const free = p.slots.free;
  if (p.check.length && free > 0) {
    ctx.log(`check: ${p.check.length} module(s) wait whose only work is notices (${p.check.slice(0, 10).join(', ')}${p.check.length > 10 ? ', ...' : ''}); start a check session (p4 check-text <n>)`);
    ctx.log(slots);
    return 0;
  }
  const frozen = p.waiting.filter((w) => w.for === 'job' && w.frozen).map((w) => w.module);
  const held = p.waiting.filter((w) => w.for === 'job' && w.held).map((w) => w.module);
  ctx.log(free > 0 ? 'none ready' : `no free slot: ${slots}`);
  if (frozen.length) ctx.log(`waiting for the next round (frozen this round): ${frozen.join(', ')}`);
  if (held.length) ctx.log(`held by a check session: ${held.join(', ')}`);
  if (free > 0) ctx.log(slots);
  return 0;
}

/** next-work: the plan as the store calculates it (GET /plan), printed whole. */
export function nextWorkCmd(ctx) {
  ctx.log(JSON.stringify(storeFor(ctx).get('/plan'), null, 2));
  return 0;
}

/** owed: what ARCH owes (GET /owed): open jobs told (to message), ready jobs that may merge, design questions, conversion reports. */
export function owedCmd(ctx) {
  const o = storeFor(ctx).get('/owed');
  for (const m of o.message) ctx.log(`message: pull request ${m.pr} (${m.module}): ${m.notices} notice row(s)`);
  for (const m of o.merge) ctx.log(`merge: pull request ${m.pr} (${m.module})`);
  for (const q of o.questions) ctx.log(`design question: ${q.module} (${q.fails} failed run(s)${q.flaws.length ? `; flaw(s) handed back twice: ${q.flaws.join(', ')}` : ''})`);
  for (const r of o.reports) ctx.log(`conversion report: ${r} (p4 report take ${r})`);
  if (!o.message.length && !o.merge.length && !o.questions.length && !o.reports.length) ctx.log('nothing owed');
  return 0;
}

/** merge-queue: the ready jobs, earliest in the order first, each with what it waits for (GET /merge-order; requirements 18, 20). */
export function mergeQueueCmd(ctx) {
  const r = storeFor(ctx).get('/merge-order').ready;
  if (!r.length) { ctx.log('no job is ready'); return 0; }
  for (const j of r) {
    const waits = [
      j.stop ? "the owner's stop" : null,
      j.notices ? `${j.notices} notice row(s) of its module` : null,
      ...j.waits.map((w) => `the open job of ${w.module} (pull request ${w.pr}), which it uses`),
    ].filter(Boolean);
    ctx.log(`${j.pr} (${j.module}): ${j.may ? 'may merge' : `waits for ${waits.join('; ')}`}`);
  }
  return 0;
}

/**
 * brief [--max <n>]: a role's short brief, as one bounded block of text, from the store's reads (GET /dashboard, /owed): the stop,
 * the round and purpose, the slots, the next work, the open jobs and what is owed. The starting texts still read it.
 */
export function briefCmd(ctx, a = {}) {
  const st = storeFor(ctx);
  const d = st.get('/dashboard');
  const o = st.get('/owed');
  const max = Number(a.max) > 0 ? Number(a.max) : 8000;
  const lines = [
    d.running ? 'development runs' : `the owner's stop stands: "${d.stop?.words ?? ''}"`,
    `${d.tranche ?? 'no tranche'}, round ${d.round ?? '-'}; purpose ${d.purpose.kind}${d.purpose.notices ? '' : ' (sends no notices)'}`,
    slotsLine(st.get('/slots')),
    `next: ${d.next.join(', ') || 'none'}; to check: ${d.check.join(', ') || 'none'}`,
    `jobs: ${d.jobs.open} open, ${d.jobs.ready} ready, ${d.jobs.blocked} blocked, ${d.jobs.merged} merged this round`,
    ...d.jobs.list.map((j) => `  ${j.pr} ${j.module} ${j.kind}${j.ready ? ' ready' : ''}${blockWords(j) ? ` blocked: ${blockWords(j)}` : ''}${j.run ? ` last run ${j.run.result}` : ''}`),
    `owed: ${o.message.length} to message, ${o.merge.length} to merge, ${o.questions.length} design question(s), ${o.reports.length} report(s)`,
  ];
  // over the cap, the open jobs' lines go first, from the last, then the text is cut and marked
  let text = lines.join('\n');
  while (Buffer.byteLength(text) > max && lines.length > 6) { lines.splice(lines.length - 2, 1); text = `${lines.join('\n')}\n(cut to fit)`; }
  if (Buffer.byteLength(text) > max) text = Buffer.from(text).subarray(0, max).toString('utf8').replace(/�$/, '');
  ctx.log(text);
  return 0;
}

export const commands = {
  'next-job': (ctx) => nextJobCmd(ctx),
  'next-work': (ctx) => nextWorkCmd(ctx),
  owed: (ctx) => owedCmd(ctx),
  'merge-queue': (ctx) => mergeQueueCmd(ctx),
  brief: (ctx, a) => briefCmd(ctx, a),
};
