// A job's own commands on a product's store (the design of 14 December 2026, section 3 "Hand-out", "Push", "Told", the end
// of "Merge"; section 4 for repeats; section 5; requirements 12-16, 19, 25, 33, 36, 41, 44 of
// process/build-management-design.md): open, push, ready, results, close, failed-runs. `test` is in jobtest.mjs. Each reads
// and writes the store (service/STORE-API.md) and, on GitHub, only the pull request itself and its one verdict comment
// (verdict.mjs). Process4's own repository has no store and keeps today's commands.
import { loadConfig, needConfig, requirementsFile } from '../config.mjs';
import { ORDER, Fail, fail, git } from '../util.mjs';
import { loadTree } from '../notice/model.mjs';
import { usesOf, writeOut } from '../mergeread.mjs';
import { storeFor } from '../store.mjs';
import { pushHead } from '../branch.mjs';
import { askRun, writeVerdict } from './verdict.mjs';
import { relatedCmd, testCmd, testArgs } from './jobtest.mjs';
import {
  JOB, WORKING, advanceOntoBase, blockWords, isWholeRow, jobRow, jobText, moduleOfBranch, noticeLine,
  covers, filledAt, ownScope, paceFor, prNamed, pushRows, roleOf, rowKey, short, tipOf, versionOnly,
} from './jobcommon.mjs';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// ---- shared by the commands below ----

/**
 * Requirement 15: a push that changes only the process version carries the pass to the new commit. Where the job's last run
 * is a pass at a commit from which `head` differs only in the version process.json names, the pass is recorded at `head`
 * (POST /run, naming no notice row) and the verdict written for it. Answers whether it carried.
 */
function carryPass(ctx, st, n, job, head) {
  const run = job?.run;
  if (!run || run.result !== 'pass' || run.commit === head || !versionOnly(ctx.root, run.commit, head)) return false;
  st.post('/run', { pr: String(n), commit: head, pass: true, rows: [] });
  writeVerdict(ctx, n, { commit: head, result: 'pass' });
  ctx.log(`${short(head)} differs from ${short(run.commit)} only in the process version: its pass is carried to ${short(head)}`);
  askRun(ctx, n);
  return true;
}

/** The job's work and its module's notice rows, as `open` prints them (design "Hand-out"; requirement 44). */
function printJob(ctx, cfg, st, pr) {
  ctx.log(`pull request ${pr.number}: ${pr.html_url}`);
  const job = jobRow(st, pr.number);
  if (!job) { ctx.log(`the store holds no open job of pull request ${pr.number}`); return; }
  const m = st.get('/module', { name: job.module });
  const words = new Map((m.flaws || []).map((f) => [f.id, f.words]));
  ctx.log(`${job.module}'s ${job.kind} job${job.session ? `, session ${job.session}` : ''}${job.ready ? ', ready' : ''}${blockWords(job) ? `, blocked: ${blockWords(job)}` : ''}`);
  ctx.log('work handed out:');
  if (job.kind === 'conversion') ctx.log('  the conversion: bring the module into the coding standard');
  for (const c of job.work.corrections ?? []) ctx.log(`  the correction ARCH names, of a test of ${job.module}'s own that already fails: ${c}`);
  if (job.work.requirements.length) ctx.log(`  requirements ${job.work.requirements.join(', ')} (their words are in ${requirementsFile(cfg, job.module)})`);
  for (const id of job.work.flaws) ctx.log(`  flaw ${id}: ${words.get(id) ?? '(no longer open)'}`);
  const meanings = Object.entries(job.declared?.meanings ?? {});
  for (const [item, line] of meanings) ctx.log(`  ${item} changes meaning: ${line}`);
  if (job.notices.length) {
    ctx.log(`notices waiting for ${job.module} (n is the merge's count; push --notice-nothing "<why>" --notice <n> answers those up to n):`);
    for (const r of job.notices) ctx.log(`  ${noticeLine(r)}`);
  }
  if (!job.work.requirements.length && !job.work.flaws.length && !job.notices.length && job.kind !== 'conversion') ctx.log('  none');
  ctx.log('starting instructions:');
  ctx.log(jobText(ctx, cfg, { module: job.module, branch: pr.head.ref, url: pr.html_url }));
}

/**
 * The store's refusals of an opening, read before GitHub is asked, as /job/open makes them (requirements 2, 3, 25): a module
 * frozen until the round ends, one that handed a flaw back in this round (finished for the round, process/decisions/round.md
 * point 4), one with no work the purpose and scope allow, and one whose only work is notices no check has failed, which is a
 * check session's. The owner's `module-first` note puts a module first in the plan and passes none of these (requirement 9).
 */
function openable(m, module) {
  if (m.frozen) fail(`${module} is frozen until the round ends (requirement 3): it is handed out in the next round`);
  if (m.finished) fail(`${module} handed a flaw back in this round: it is finished for the round (process/decisions/round.md point 4) and is offered again when the next round opens`);
  if (!m.work_for) fail(`${module} has no work the current purpose and scope allow (requirement 2)`);
  if (m.work_for === 'check') fail(`${module}'s only work is notices no check has failed: it is given to a check session, and only a failure makes a told job (requirement 25)`);
}

/**
 * The job's kind from the work the store hands out now (GET /plan, the module's work as the purpose allows it): conversion;
 * told where notices are its only work (their check failed).
 */
function kindNow(st, module) {
  const w = (st.get('/plan').waiting || []).find((x) => x.module === module)?.work ?? fail(`${module} has no work a job is given now`);
  if (w.conversion) return 'conversion';
  return !w.requirements.length && !w.flaws.length && w.notices ? 'told' : 'ordinary';
}

// The newest remote job branch of a module.
function newestJobBranch(ctx, module) {
  const refs = git(['ls-remote', '--heads', 'origin', 'refs/heads/job/*'], { cwd: ctx.root });
  const jobs = refs.split('\n').map((l) => l.split(/\s/)[1]?.replace('refs/heads/', '').match(JOB)).filter((m) => m && m[1] === module);
  const top = jobs.sort((a, b) => Number(b[2]) - Number(a[2]))[0];
  return top ? top[0] : fail(`no branch job/${module}.<n>; make it with branch first`);
}

const str1 = (v, say) => (typeof v === 'string' && v.trim() && !Array.isArray(v) ? v.trim() : fail(say));

// ---- open ----

/**
 * open --module <name> [--session <id>] [--branch <b>] | --title "<t>" [--into-main | --into <branch>] [--branch <b>]:
 * ARCH's act. For a job (into the tranche's branch; --into-main and --into are refused with --module): opens the branch's
 * draft pull request on GitHub and records the job in the store (POST /job/open)
 * with the work the store hands out, then prints it and the job's starting text. With the pull request open already (a
 * restart): records what the store lacks of the opening, brings a version move onto the branch (carrying its pass,
 * requirement 15), and, with --session, writes the new session on the job's row (a dead job replaced from its branch,
 * requirement 41: POST /job/session). Refused while the stop stands (requirement 26: the store says so).
 */
export function open(ctx, a) {
  const module = typeof a.module === 'string' ? a.module : null;
  // a job's pull request goes into the tranche's branch, where its merge is recorded; --into-main and --into go with --title
  // only (p4 --help), and are refused with --module before anything is opened (audit round 4, jobs new 2)
  if (module && (a['into-main'] !== undefined || a.into !== undefined)) fail('say --into-main or --into <branch> only with --title: a job\'s pull request goes into the tranche\'s branch');
  const here = git(['branch', '--show-current'], { cwd: ctx.root }) || null;
  const name = typeof a.branch === 'string' ? a.branch
    // `branch` leaves ARCH's checkout on the branch it made last, which may be another module's job: only this module's counts
    : module && moduleOfBranch(here) !== module ? newestJobBranch(ctx, module)
      : here || fail('the checkout is detached; name the branch with --branch <b>');
  if (module && moduleOfBranch(name) !== module) fail(`${name} is not a job branch of ${module}`);
  const correction = a.correction === undefined ? null : str1(a.correction, 'say --correction "<the correction, in ARCH\'s words>"');
  if (correction && !module) fail('say --correction with --module <name>: it is named in a conversion\'s work');
  const session = a.session === undefined ? null : str1(a.session, 'say --session <the job session\'s id>');
  const had = ctx.gh.prForBranch(ctx.slug, name);
  if (!module) {
    if (had) { ctx.log(`pull request ${had.number}: ${had.html_url}`); return 0; }
    if (typeof a.title !== 'string') fail('say --module <name> or --title "<title>"');
    const cfg = loadConfig(ctx.root);
    const base = a['into-main'] ? 'main' : typeof a.into === 'string' ? a.into : cfg?.tranche_branch ?? ctx.gh.repo(ctx.slug).default_branch;
    const pr = ctx.gh.createPR(ctx.slug, { head: name, base, title: a.title, body: `Opened by the Process4 tool from ${name}.`, draft: true });
    ctx.log(`pull request ${pr.number}: ${pr.html_url}`);
    return 0;
  }
  const cfg = needConfig(ctx.root);
  const st = storeFor(ctx);
  if (had) {
    let job = jobRow(st, had.number);
    if (!job) {
      openable(st.get('/module', { name: module }), module);
      const r = st.post('/job/open', { pr: String(had.number), module, kind: kindNow(st, module), ...(session ? { session } : {}), ...(correction ? { correction } : {}) });
      if (r.already === 'merged') fail(`pull request ${had.number} is merged: the store holds its merge`);
      ctx.log(`recorded the job of pull request ${had.number} in the store`);
      job = jobRow(st, had.number);
    } else if (session) {
      const r = st.post('/job/session', { pr: String(had.number), session });
      ctx.log(r.already ? `the job's row names session ${session} already` : `the job's row now names session ${session}`);
    }
    if (job && correction) {
      if (job.kind !== 'conversion') fail(`pull request ${had.number} is ${module}'s ${job.kind} job: a correction is named only in a conversion's work`);
      const r = st.post('/job/correction', { pr: String(had.number), correction });
      ctx.log(r.already ? 'the conversion\'s work names that correction already' : `added to the conversion's work: ${correction}`);
    }
    const made = advanceOntoBase(ctx, had);
    if (made) carryPass(ctx, st, had.number, job, made);
    printJob(ctx, cfg, st, had);
    return 0;
  }
  // the store's refusals, read before GitHub is asked, so no pull request is opened that the store would not record
  const stop = st.get('/settings').stop;
  if (stop?.stopped) fail(`the owner's stop stands${stop.words ? `: "${stop.words}"` : ''}; nothing is opened until it is lifted`);
  const m = st.get('/module', { name: module });
  if (m.job) fail(`${module} has an open job: pull request ${m.job}`);
  if (m.held) fail(`${module} is held by check session ${m.held}`);
  openable(m, module);
  const kind = kindNow(st, module);
  if (correction && kind !== 'conversion') fail(`${module}'s job is ${kind}: a correction is named only in a conversion's work`);
  if (roleOf(ctx) === 'arch') paceFor(ctx, 'charge');
  const base = cfg.tranche_branch;
  const k = Number(name.match(JOB)[2]);
  const pr = ctx.gh.createPR(ctx.slug, { head: name, base, title: `${module}: job ${k}`, body: `The job for ${module}. Its work is in the product's store: p4 open --module ${module} prints it.`, draft: true });
  try {
    st.post('/job/open', { pr: String(pr.number), module, kind, ...(session ? { session } : {}), ...(correction ? { correction } : {}) });
  } catch (e) {
    if (e instanceof Fail) e.message = `opened pull request ${pr.number}, but ${e.message}; run open --module ${module} again once the store answers`;
    throw e;
  }
  printJob(ctx, cfg, st, pr);
  return 0;
}

// ---- push ----

// The modules named by --blocked: repeated (--blocked a --blocked b) or with commas (a,b).
function blockers(v) {
  const names = [].concat(v).filter((x) => typeof x === 'string').flatMap((x) => x.split(',')).map((x) => x.trim()).filter(Boolean);
  if (!names.length || [].concat(v).some((x) => x === true)) fail('say --blocked <module> "<why>"');
  for (const n of names) if (!/^[a-z0-9-]+$/.test(n)) fail(`${n} is not a module's name`);
  return [...new Set(names)];
}

// The words given with push's flags, each paired with its flag, in the order given.
function pushLines(a, by, meanings, sames) {
  const order = a[ORDER];
  if (!order) {
    const rest = a._.slice(by ? 1 : 0);
    return { reason: by ? a._[0] : undefined, meaning: rest.slice(0, meanings.length), same: rest.slice(meanings.length, meanings.length + sames.length), extra: rest.length - meanings.length - sames.length };
  }
  const out = { reason: undefined, meaning: [], same: [], extra: 0 };
  const pending = [];
  let blockedSeen = false;
  let word = 0;
  let skip = order.filter((k) => k === '_').length - a._.length;
  for (const k of order) {
    if (k === '_' && skip > 0) { skip--; continue; }
    if (k === 'blocked') { if (!blockedSeen) pending.push('blocked'); blockedSeen = true; } else if (k === 'meaning' || k === 'same') pending.push(k);
    else if (k === '_') {
      const line = a._[word++];
      const to = pending.shift();
      if (to === 'blocked') out.reason = line; else if (to) out[to].push(line); else out.extra++;
    }
  }
  return out;
}

/** The merge count a job names with --notice <n> (the last notice row it read), or null where it names none. */
function noticeNamed(v) {
  if (v === undefined) return null;
  const k = Number(v);
  return Number.isInteger(k) && k >= 0 && !Array.isArray(v) ? k : fail('say --notice <n>, the merge count of the last notice you read (p4 open prints it)');
}

/**
 * "Nothing to change" (design "Told"; requirement 25): the job's module's notice rows, up to the merge count `upTo` where
 * given, deleted with no test (POST /nothing), naming each at its count. A whole-module notice and one whose check failed (a
 * check session's fail) cannot be answered so: they are left, and said. Answers the rows named.
 */
function nothingToChange(ctx, st, n, job, why, upTo = null) {
  const mine = job.notices.filter((r) => upTo == null || r.count <= upTo);
  const may = mine.filter((r) => !isWholeRow(r) && !r.failed);
  for (const r of mine.filter((x) => !may.includes(x))) ctx.log(`not answered: ${noticeLine(r)}; it needs a run (p4 test)`);
  if (!may.length) return [];
  const r = st.post('/nothing', { pr: String(n), rows: may.map(rowKey) });
  ctx.log(`recorded for pull request ${n} that ${may.length} notice(s) need no change (${why})${r.already ? '; they were answered already' : `; ${r.deleted} deleted`}:`);
  for (const x of may) ctx.log(`  ${noticeLine(x)}`);
  return may;
}

/** Preflight (design "Push"): what a merge of this branch would change and whom it would tell. A warning; nothing is sent. */
function preflight(ctx, st, n) {
  const p = st.get('/preflight', { pr: String(n) });
  if (!p.changes.length) { ctx.log('preflight: a merge of this branch changes no part of an item the module already offers, as its rows read'); return; }
  ctx.log(`preflight (a warning; nothing is sent; a part only written differently shows here too): a merge of this branch would change ${p.changes.length} part(s) of ${p.module}'s items:`);
  for (const c of p.changes) ctx.log(`  ${c.item}${c.part ? ` ${c.part}` : ''}: ${c.now == null ? 'removed' : c.was == null ? 'added' : 'changed'}`);
  if (!p.told.length) ctx.log('  and would tell no module');
  else {
    ctx.log(`  and would tell ${[...new Set(p.told.map((t) => t.module))].join(', ')}:`);
    for (const t of p.told) ctx.log(`    ${t.module}${t.line ? ` (job ${t.line})` : ''}: ${t.item || '(its files)'}${t.part ? ` ${t.part}` : ''}${t.text ? `: ${t.text}` : ''}`);
  }
  if (p.told_jobs.length) ctx.log(`  open jobs it would tell: ${p.told_jobs.map((j) => `${j.module} (pull request ${j.pr})`).join(', ')}`);
}

/**
 * push [--blocked <module>[,<module>] "<why>" | --unblocked "<why>"] [--meaning <item> "<was; is now>"]...
 * [--same <item> "<why>"]... [--notice-nothing "<why>" [--notice <n>]]: pushes the current working branch through the pace,
 * never forced (as today). For a job's branch with an open job: works out its module's uses and interface rows from the
 * branch's code and sends the ones that differ from the branch's rows the store holds (POST /push, requirement 36);
 * carries a pass across a change of the process version alone (requirement 15); shows preflight (a warning). The flags are
 * the job's own facts on its row: --blocked (POST /block, the modules named its cause: it ends as each merges), --unblocked (POST /unblock),
 * --meaning and --same (POST /declare), --notice-nothing (POST /nothing: the notice rows up to merge count n, or all).
 */
export function push(ctx, a) {
  const name = git(['branch', '--show-current'], { cwd: ctx.root }) || fail('the checkout is on no branch');
  const cfg = loadConfig(ctx.root);
  if (!WORKING.test(name) || name === 'main' || name === cfg?.tranche_branch) fail(`${name} is not a working branch; push only job/, work/ and drop/ branches`);
  const by = a.blocked === undefined ? null : blockers(a.blocked);
  if (a.unblocked !== undefined && (by || typeof a.unblocked !== 'string' || !a.unblocked)) fail('say --unblocked "<why>", without --blocked');
  const nothing = a['notice-nothing'];
  if (nothing !== undefined && (typeof nothing !== 'string' || !nothing.trim() || Array.isArray(nothing))) fail('say --notice-nothing "<why>"');
  if (a.notice !== undefined && nothing === undefined) fail('say --notice <n> only with --notice-nothing "<why>"');
  const upTo = noticeNamed(a.notice);
  const items = a.meaning === undefined ? [] : [].concat(a.meaning);
  const sames = a.same === undefined ? [] : [].concat(a.same);
  const words = pushLines(a, by, items, sames);
  if (by && !words.reason) fail('say --blocked <module> "<why>"');
  const bad = (list, lines) => list.some((x) => x === true || !String(x)) || lines.length !== list.length || lines.some((l) => !String(l ?? '').trim());
  if (bad(items, words.meaning)) fail('say --meaning <item> "<what it was; what it is now>", once for each item');
  if (bad(sames, words.same)) fail('say --same <item> "<why its domain and range are the same>", once for each item');
  if (words.extra > 0) fail('a word is given that no flag takes; say each line with its flag');
  const module = moduleOfBranch(name);
  const flags = by || a.unblocked !== undefined || items.length || sames.length || nothing !== undefined;
  const head = pushHead(ctx, name);
  if (!module) {
    // ARCH's own work branch has no job row to hold a meaning: ARCH names it at the merge (arch.md rule 3)
    if (items.length) fail(`${name} is not a job's branch: it has no job row to hold a meaning; name it at the merge: p4 merge <pr> --meaning <item> "<was; is now>"`);
    if (flags) fail(`${name} is not a job's branch: only a job records a block or an answer`);
    return 0;
  }
  const pr = ctx.gh.prForBranch(ctx.slug, name);
  if (!pr) {
    if (flags) fail(`${name} has no open pull request to record on`);
    ctx.log(`${name} has no open pull request yet: its rows are sent at its first push once it is open`);
    return 0;
  }
  const st = storeFor(ctx);
  const job = jobRow(st, pr.number) || fail(`the store holds no open job of pull request ${pr.number}: the job has ended (or ARCH has not yet recorded its opening: open --module ${module})`);
  // the branch's rows, held whole on its line; a push mid-work names no shared commit and is not compared (design "Push")
  const out = pushRows(ctx, st, { pr: pr.number, module, head });
  ctx.log(out.written ? `sent ${module}'s rows that differ (${out.written} written)` : `${module}'s rows in the store are those of ${short(head)} already`);
  carryPass(ctx, st, pr.number, job, head);
  preflight(ctx, st, pr.number);
  if (by) {
    const w = `${by.join(', ')}: ${words.reason}`;
    const out = st.post('/block', { pr: String(pr.number), block: w, cause: by });
    ctx.log(out.already ? `the job's row records that block already` : `recorded on the job of pull request ${pr.number}: blocked by ${by.join(' and ')} (${words.reason})`);
  }
  if (a.unblocked !== undefined) {
    const out = st.post('/unblock', { pr: String(pr.number) });
    ctx.log(out.already ? `the job of pull request ${pr.number} has no block on a provider` : `recorded on the job of pull request ${pr.number}: it goes on (${a.unblocked})`);
    // the design question of its module's third failed run is not a block it ends (design/04 l.41; requirement 7)
    if (out.question) ctx.log(`the job of pull request ${pr.number} is still blocked by ${module}'s third failed run: a design question for ARCH; it ends with question settle ${module}, with the merge of ${module}'s job, or where a run recorded as a provider's takes the count under three`);
  }
  if (items.length || sames.length) {
    const meanings = Object.fromEntries(items.map((item, i) => [String(item), String(words.meaning[i]).trim()]));
    st.post('/declare', { pr: String(pr.number), meanings, same: sames.map(String) });
    for (const [item, line] of Object.entries(meanings)) ctx.log(`declared on the job of pull request ${pr.number}: a change of meaning of ${item} (${line})`);
    if (job.kind === 'conversion' && items.length) ctx.log(`note: pull request ${pr.number} is ${module}'s conversion, and a conversion's merge tells no one: no user is told of the change of meaning declared of ${Object.keys(meanings).join(', ')}. Report it to ARCH, who places it.`);
    sames.forEach((item, i) => ctx.log(`recorded on the job of pull request ${pr.number}: ${item} keeps its domain and range (${String(words.same[i]).trim()}); it tells no one`));
  }
  if (nothing !== undefined) {
    const now = jobRow(st, pr.number) || job;
    const done = nothingToChange(ctx, st, pr.number, now, nothing.trim(), upTo);
    if (!done.length && !now.notices.length) fail(`no notice waits for ${module}; there is nothing to record`);
  }
  return 0;
}

// ---- ready ----

/**
 * The conversion's report, for ARCH (design section 2, "conversion reports": "what a conversion changed"; POST /report): the
 * places outside the standard gone, by rule; the copies; the places still outside, with what each waits on. Read from the
 * module's code at its base and its head (mergeread.mjs usesOf).
 */
function conversionReport(ctx, st, pr, module) {
  const at = (sha) => {
    const top = mkdtempSync(join(tmpdir(), 'p4-conversion-'));
    try { const tree = loadTree(writeOut(ctx.root, sha, top)); return tree.byId.has(module) ? usesOf(tree, module) : null; } finally { rmSync(top, { recursive: true, force: true }); }
  };
  const head = at(pr.head.sha);
  const base = at(tipOf(ctx, pr.base.ref));
  const count = (u) => { const c = {}; for (const o of u?.outside ?? []) c[o.rule ?? '?'] = (c[o.rule ?? '?'] ?? 0) + 1; return c; };
  const was = count(base); const now = count(head);
  const converted = {};
  for (const [rule, k] of Object.entries(was)) if (k > (now[rule] ?? 0)) converted[rule] = k - (now[rule] ?? 0);
  const data = {
    converted: base ? converted : 'unknown: the base could not be read',
    copies: (head?.copies ?? []).map((c) => `${c.file}${c.line ? `:${c.line}` : ''}${c.pointer ? ` ${c.pointer}` : ''} ${c.provider ? `${c.provider} ` : ''}${c.item ?? ''}`.trim()),
    waits: (head?.outside ?? []).map((o) => `${o.rule ?? '?'} ${o.file}:${o.line ?? ''}: ${o.waitsOn ?? 'nothing named'}`),
  };
  st.post('/report', { module, text: JSON.stringify(data, null, 2) });
  ctx.log(`the conversion's report is in the store for ARCH: ${Object.entries(converted).map(([r, k]) => `${r} ${k}`).join(', ') || 'no place converted'}; ${data.waits.length} place(s) still outside`);
}

/**
 * ready [<pr>] [--branch <b>]: marks the pull request ready on GitHub. A job's: only where the store's last run is a pass at
 * the head, or where nothing needs a run (no running code under a module changed and no notice waits for the module), when
 * `none` is recorded on the job's row (POST /run) and the verdict the store then holds is written for the head; never where
 * the store's run at the head is a fail. The store records it ready (POST /ready); a conversion's report goes to the store. A
 * pull request that is not a job's, in a product: as for a job, from the last run the store keeps of it (GET /pr-run; his
 * "10. as recommended" of 15 December 2026): marked only on a pass or none at the head; never on a fail at the head; where no
 * run is at the head and today's scope says no tests are needed (into main, a drop whose files are all main's, no file under a
 * module, comments or layout alone), `none` is recorded (POST /pr-run, which never writes it over a fail at that commit) and
 * the verdict written for the head before it is marked; otherwise ARCH's p4 test comes first. With no process.json (Process4's
 * own repository, which has no store): the verdict `none` is written where no tests are needed, as today.
 */
export function ready(ctx, n) {
  const pr = ctx.gh.getPR(ctx.slug, n) || fail(`there is no pull request ${n}`);
  if (pr.merged_at) { ctx.log(`pull request ${n} is merged; there is nothing to mark ready`); return 0; }
  if (pr.state === 'closed') { ctx.log(`pull request ${n} is closed; there is nothing to mark ready`); return 0; }
  const module = moduleOfBranch(pr.head.ref);
  const head = pr.head.sha;
  if (module) {
    const st = storeFor(ctx);
    const job = jobRow(st, n) || fail(`the store holds no open job of pull request ${n}: the job has ended`);
    // a fail the store recorded at the head is never overwritten: the job makes the change and runs p4 test again (a new head)
    const failed = (r) => r === 'fail' || r === 'provider';
    const failSaid = (r) => `not marked ready: the store's run at the head ${short(head)} is a ${r === 'provider' ? 'fail traced to a provider' : 'fail'}; make the change, commit, and run p4 test again`;
    if (job.run?.commit === head && failed(job.run.result)) fail(failSaid(job.run.result));
    // requirement 25: "An open job gets a notice at once and its earlier pass no longer counts": a notice row the run at the
    // head did not cover (one that reached the module after it) voids its pass
    const later = job.run?.commit === head ? job.notices.filter((r) => !covers(job.run, r)) : [];
    if (later.length) fail(`not marked ready: ${later.length} notice(s) reached ${module} after the run at the head ${short(head)}, which did not cover them; run p4 test`);
    const stands = job.run?.commit === head && (job.run.result === 'pass' || job.run.result === 'none');
    if (!stands) {
      const why = !job.run ? 'no run is recorded' : `the last run is at ${short(job.run.commit)}, not the head ${short(head)}`;
      if (job.notices.length) fail(`not marked ready: ${why}, and ${job.notices.length} notice(s) wait for ${module}; run p4 test`);
      const own = ownScope(ctx, { baseRef: pr.base.ref, branch: pr.head.ref, head });
      if (own.scope !== 'nothing') fail(`not marked ready: ${why}; run p4 test (scope ${own.scope}, because ${own.why})`);
      // recorded on the job's row first (design section 5: the same command writes both); the verdict is what the store holds
      const r = st.post('/run', { pr: String(n), commit: head, pass: true, none: true, rows: [] });
      if (failed(r.result)) fail(failSaid(r.result));
      ctx.log(`no run needed: ${own.why}`);
      writeVerdict(ctx, n, { commit: head, result: r.result });
    } else ctx.log(`${job.run.result === 'none' ? 'no tests needed' : 'pass'} recorded at ${short(head)}`);
    // a ready pull request: GitHub is asked for a run, also where the pass or none at the head stands (a failing check left
    // at this head needs no new commit)
    if (pr.draft !== false) ctx.gh.markReady(ctx.slug, n);
    else askRun(ctx, n);
    const r = st.post('/ready', { pr: String(n), ready: true });
    ctx.log(r.already ? `pull request ${n} is ready already` : `pull request ${n} is ready; GitHub's module-tests reads its verdict`);
    if (job.kind === 'conversion' && !r.already) conversionReport(ctx, st, pr, module);
    return 0;
  }
  const own = ownScope(ctx, { baseRef: pr.base.ref, branch: pr.head.ref, head });
  if (loadConfig(ctx.root)) return readyOther(ctx, n, pr, own);
  if (own.scope === 'nothing') {
    ctx.log(`no tests needed: ${own.why}`);
    writeVerdict(ctx, n, { commit: head, result: 'none' });
    if (pr.draft === false) askRun(ctx, n);
  } else ctx.log(`scope ${own.scope}, because ${own.why}: GitHub's module-tests passes on the verdict p4 test ${n} writes for ${short(head)}`);
  if (pr.draft !== false) ctx.gh.markReady(ctx.slug, n);
  ctx.log(`pull request ${n} is ready`);
  return 0;
}

/**
 * `ready` of a pull request that is not a job's, in a product (above): from the store's last run of it (GET /pr-run), as for a
 * job: a fail at the head is never overwritten; a pass or none at the head stands; with none at the head, `none` is recorded
 * where no tests are needed, else p4 test comes first.
 */
function readyOther(ctx, n, pr, own) {
  const st = storeFor(ctx);
  // the store keeps no run before the fill
  filledAt(st);
  const head = pr.head.sha;
  const failSaid = `not marked ready: the store's run of pull request ${n} at the head ${short(head)} is a fail; make the change, commit, and run p4 test ${n} again`;
  const run = st.get('/pr-run', { pr: String(n) }).run;
  const at = run?.commit === head ? run.result : null;
  if (at === 'fail') fail(failSaid);
  if (!at) {
    const why = !run ? 'no run is recorded' : `the last run is at ${short(run.commit)}, not the head ${short(head)}`;
    if (own.scope !== 'nothing') fail(`not marked ready: ${why}; run p4 test ${n} (scope ${own.scope}, because ${own.why})`);
    // recorded first (design section 5: the same command writes both); the verdict is what the store then holds
    const r = st.post('/pr-run', { pr: String(n), commit: head, result: 'none' });
    if (r.result === 'fail') fail(failSaid);
    ctx.log(`no tests needed: ${own.why}`);
    writeVerdict(ctx, n, { commit: head, result: r.result });
  } else ctx.log(`${at === 'none' ? 'no tests needed' : 'pass'} recorded at ${short(head)}`);
  // a ready pull request: GitHub is asked for a run, also where the pass or none at the head stands
  if (pr.draft !== false) ctx.gh.markReady(ctx.slug, n);
  else askRun(ctx, n);
  ctx.log(`pull request ${n} is ready`);
  return 0;
}

// ---- results ----

/** results [<pr>] [--branch <b>]: what the store holds of the job's last run, and of its row (requirement 44). No check run is read. */
export function results(ctx, n) {
  const pr = ctx.gh.getPR(ctx.slug, n) || fail(`there is no pull request ${n}`);
  const st = storeFor(ctx);
  const job = jobRow(st, n);
  if (!job) { ctx.log(`the store holds no open job of pull request ${n} (it has ended, or is not a job's)`); return 0; }
  const head = pr.head.sha;
  if (!job.run) ctx.log(`no run recorded; the head is ${short(head)}: run p4 test`);
  else {
    const at = job.run.commit === head ? 'at the head' : `not at the head ${short(head)}`;
    ctx.log(`last run: ${job.run.result === 'provider' ? 'fail, traced to a provider and not counted' : job.run.result} at ${short(job.run.commit)} (${at}), covering ${job.run.rows.length} notice row(s)`);
  }
  const m = st.get('/module', { name: job.module });
  ctx.log(`${job.module}: ${m.fails} failed run(s) counted${m.question ? ', a design question for ARCH' : ''}; ${job.ready ? 'ready' : 'not ready'}${job.block ? `; blocked: ${job.block.words}${job.block.cause.length ? ` (waits for ${job.block.cause.join(', ')} to merge)` : ''}` : ''}${job.question ? `; blocked by its module's third failed run: it ends with question settle, with the merge of the module's job, or where a run recorded as a provider's takes the count under three` : ''}`);
  for (const c of job.work.corrections ?? []) ctx.log(`  the correction ARCH named: ${c}`);
  for (const r of job.notices) ctx.log(`  waiting: ${noticeLine(r)}`);
  return 0;
}

// ---- close ----

/**
 * close [<pr>] [--branch <b>] [--nothing-to-change "<why>"]: closes the job's pull request unmerged and records it (POST
 * /close). A pull request found closed outside the tool is recorded the same way (design section 3, end of "Merge"), and so
 * is a job's pull request merged on GitHub into a base that is not the tranche's branch, whose merge is never recorded. A pull
 * request that is not a job's is closed on GitHub alone: the store's last run of it stays until the tranche ends (his "C: build
 * as you're now recommending" of 15 December 2026). With the
 * flag: first the job's answer that its notice rows need no change (POST /nothing, as push --notice-nothing); where the job
 * declared an item of its own changed with its provider's (push --meaning), the pull request is marked ready instead (ready,
 * with the verdict `none`), so its merge tells the declared item's users.
 */
export function close(ctx, n, a = {}) {
  const why = a['nothing-to-change'];
  if (why !== undefined && (typeof why !== 'string' || !why.trim())) fail('say --nothing-to-change "<why>"');
  const pr = ctx.gh.getPR(ctx.slug, n) || fail(`there is no pull request ${n}`);
  const module = moduleOfBranch(pr.head.ref);
  // a job's pull request merged on GitHub into a base that is not the tranche's branch: its merge is never recorded; its job
  // is recorded ended as one closed outside the tool (requirement 11: nothing is stranded)
  const elsewhere = pr.merged_at && module && pr.base?.ref !== needConfig(ctx.root).tranche_branch;
  if (pr.merged_at && !elsewhere) fail(`pull request ${n} is merged: ARCH records it with p4 merge ${n}`);
  // a pull request that is not a job's: its close changes nothing in the store; its last run stays, so a reopen finds a fail
  // still there (his "C: build as you're now recommending" of 15 December 2026), until the tranche ends
  const store = module ? storeFor(ctx) : null;
  if (elsewhere) {
    const r = store.post('/close', { pr: String(n) });
    ctx.log(r.already
      ? `pull request ${n} was merged on GitHub into ${pr.base.ref}, and the store holds no open job of it`
      : `pull request ${n} was merged on GitHub into ${pr.base.ref}, not the tranche's branch: the store records its job of ${module} ended, as a close (its row and branch rows go; each flaw it was handed goes back to ARCH); nothing is recorded as a merge, and no module is told of it`);
    return 0;
  }
  if (pr.state !== 'open') {
    if (!store) { ctx.log(`pull request ${n} is closed already`); return 0; }
    const r = store.post('/close', { pr: String(n) });
    ctx.log(r.already ? `pull request ${n} is closed, and the store holds no open job of it` : `pull request ${n} was closed on GitHub; its close is recorded in the store`);
    return 0;
  }
  if (why !== undefined) {
    if (!module) fail(`pull request ${n} is not a job's: only a job records nothing to change`);
    const job = jobRow(store, n) || fail(`the store holds no open job of pull request ${n}: the job has ended`);
    nothingToChange(ctx, store, n, job, why.trim());
    const declared = Object.keys(job.declared?.meanings ?? {});
    if (declared.length) {
      ctx.log(`pull request ${n} declares ${declared.join(', ')} of ${module} changed with its provider: it merges, and its merge tells their users`);
      return ready(ctx, n);
    }
  }
  ctx.gh.closePR(ctx.slug, n);
  ctx.log(`closed pull request ${n} unmerged`);
  if (store) {
    const r = store.post('/close', { pr: String(n) });
    if (!r.already) ctx.log('its close is recorded in the store; each flaw it was handed goes back to ARCH');
  }
  return 0;
}

// ---- failed-runs ----

/**
 * failed-runs <pr>: the module's count of failed runs (requirement 7), from the store (GET /module): kept until its job
 * merges or ARCH settles the design question; a run traced to a provider is not counted. At three or more the job is blocked
 * by its module's third failed run, its slot freed (design/04 l.41), whichever job of the module failed: the line for ARCH
 * says so.
 */
export function failedRuns(ctx, n) {
  const st = storeFor(ctx);
  const job = jobRow(st, n) || fail(`the store holds no open job of pull request ${n}`);
  const m = st.get('/module', { name: job.module });
  ctx.log(`${m.fails} failed test run(s) of ${job.module} counted since its last job merged (a run traced to a provider is not counted)${job.run ? `; the job's last run: ${job.run.result} at ${short(job.run.commit)}` : ''}`);
  if (job.question) ctx.log(`for ARCH: ${job.module} has failed three runs; the store records its job blocked by its module's third failed run, its slot freed${job.block ? ` (it is also blocked: ${job.block.words})` : ''}: take it as a design question; that block ends with question settle ${job.module}, with the merge of ${job.module}'s job, or where a run recorded as a provider's takes the count under three`);
  return 0;
}

const prOf = (a) => { const n = Number(a._[0]); return Number.isInteger(n) && n > 0 ? n : fail('name the pull request by its number'); };

/** The commands of this file, in tool/p4.mjs's table's form. */
export const commands = {
  open: (ctx, a) => open(ctx, a),
  push: (ctx, a) => push(ctx, a),
  test: (ctx, a) => { const { rest, provider } = testArgs(a); return testCmd(ctx, prNamed(ctx, { ...a, _: rest }), { provider }); },
  ready: (ctx, a) => ready(ctx, prNamed(ctx, a)),
  results: (ctx, a) => results(ctx, prNamed(ctx, a)),
  close: (ctx, a) => close(ctx, prNamed(ctx, a), a),
  'failed-runs': (ctx, a) => failedRuns(ctx, prOf(a)),
  related: (ctx, a) => relatedCmd(ctx, prOf(a)),
};
