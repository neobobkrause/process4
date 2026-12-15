// The fill (the design of 14 December 2026, process/research/to-the-rule-14dec/design-iteration-3.md, section 6, step 3;
// requirement 37 of process/build-management-design.md): ARCH's one session loads the new store, which holds no rows yet,
// once, the stop standing and no session of the product working. The records and sessions may be written before it (ROOT
// records itself before ARCH exists): a record the fill carries replaces the one of the same key, one it does not carry is
// kept. So may the owner's stop, a scheduled stop and the slot number: one the store holds is kept, and the --from file's is
// entered only where the store holds none (requirement 26: "Only you set and lift it").
//
// Step 1 was done with the PRESENT tool before the move: `p4 state export --uses --out <dir>` wrote every module's current
// uses set as <dir>/<module>.uses.json (its migrate.mjs exportUses), and `p4 state read > <file>` printed
// every record of the old store, the waiting-work record among them. Step 2 moved the product to this version, and PROCESS
// deployed the new store under the old store's name, `p4-state`: the product's process.json keeps its `state.url` (the
// `p4-state` Worker's address) and `state.product`, which the tool reads (store.mjs storeOf), and they now reach the new
// store's object for that product, empty until this step. This is step 3:
//   p4 fill --uses <dir> --records <file> --from <file>
// A product with no old store (brought up new, requirement 37) is filled with `p4 fill --from <file>` alone: every module's
// uses and interface rows are read from the code at the tip, nothing is read from GitHub, and no module is converted.
// `--from` is ARCH's own file: { "round": { "tranche", "number", "scope"?, "walks"? }, "purposes"?: [as plan set takes them],
// "current"?: <place of the current purpose, or null for the default>, "slots"?: <n>, "stop": { "stopped", "words" },
// "scheduled"?: { at, words } }.
// It reads the module list at the tranche branch's tip; every module's interface rows from the code there (readAll), its
// uses rows from step 1's files (the lines that name no module left out, rows.mjs useRows); the open job pull requests,
// with their kind, the work handed out, ready or not, a block, their declared meanings and "same" items and their last
// run, and the conversions the open tranche
// merged (a merge row each, with the round it merged in), from GitHub this once; each open job's branch rows from its head
// (readBranch); the unmet in-scope requirements from the files at the tip; the flaws in the waiting-work record and the
// records kept in the new store, from step 1. It sends each module's rows (POST /fill/rows, its current rows, then each
// open job's branch rows), then the rest in one last request (POST /fill), which sets the commit the rows describe to the
// tip read and so ends the fill. A store that already holds rows is refused (the store says). No notice is carried: the fill
// begins the full round where the purpose it enters sends notices.
//
// Step 4, the old store's data dropped, is not the tool's: the new store is deployed under the old store's name, `p4-state`
// (his answer of 15 December 2026 on point 1: "yes, deploy the new store under p4-state"), and the old store's data is dropped by PROCESS's later deploy of
// `p4-state` (a `deleted_classes` migration of the old class), on the owner's instruction, after the move is confirmed.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadModules, needConfig, notYetMet, readAt, requirementsFile } from '../config.mjs';
import { parseBlock } from '../github.mjs';
import { readAll, readBranch } from '../mergeread.mjs';
import { Fail, fail, git } from '../util.mjs';
import { useRows } from '../../../service/src/store/rows.mjs';
import { storeFor } from '../store.mjs';
import { JOB, holds, inScope, scopeHolds, tipOf } from './jobcommon.mjs';
import { purposeRow } from './controls.mjs';

/** The records the new store keeps (design section 2, "records"): roles, lanes, wakes, standing notes, a handover. */
const KEPT = /^(roles|lanes|wakes|standing-notes|handover-[a-z0-9-]+)$/;

// ======================================================================================================================
// THE OLD FORM: read once, for civicsmith's fill, and deleted from the tool afterwards (design section 6, "The loader of
// the old form is used this once and deleted"; section 7, "its reads of the old store and of GitHub are used once, then
// deleted from the tool"). Everything between this line and the matching END line goes, with the one call of oldStore in
// fill below.
// ======================================================================================================================

/**
 * The records step 1 printed: the present tool's `state read` printout ("== <key>" then the record's JSON, then its words).
 * Answers key -> { data, words }.
 */
export function oldRecords(text) {
  const out = {};
  const parts = text.split(/^== ([a-z0-9-]+)$/m);
  for (let i = 1; i < parts.length; i += 2) {
    const key = parts[i];
    let body = parts[i + 1].replace(/^\n/, '');
    if (i + 2 >= parts.length) body = body.replace(/\nok\n?$/, '\n');
    const lines = body.split('\n');
    let got = null;
    for (let e = 0; e < lines.length && !got; e += 1) {
      if (e > 0 && lines[e] !== '}' && lines[e] !== ']') continue;
      try { got = { data: JSON.parse(lines.slice(0, e + 1).join('\n')), words: lines.slice(e + 1).join('\n').trim() }; } catch { /* longer */ }
    }
    if (!got) fail(`the record ${key} in the records file is not the printout of state read`);
    out[key] = got;
  }
  return out;
}

/** Each module's uses set step 1 wrote (<dir>/<module>.uses.json): module -> its data. */
function oldUses(dir) {
  if (!existsSync(dir)) fail(`${dir} does not exist: write it first with the present tool, p4 state export --uses --out ${dir}`);
  const out = {};
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.uses.json')).sort()) {
    try { out[f.slice(0, -'.uses.json'.length)] = JSON.parse(readFileSync(join(dir, f), 'utf8')); } catch (e) { fail(`${f} is not JSON: ${e.message}`); }
  }
  return out;
}

/** A waiting-work entry in words, as the present tool wrote it in a job block's work (round.mjs describe). */
const describe = (w) => (w.kind === 'notice' ? `notice from ${w.from} (pull request ${w.merged})`
  : w.kind === 'walk-flaw' ? `walk flaw ${w.flaw} ${w.link}` : w.kind === 'meaning' ? `change of meaning of ${w.item}: ${w.line}` : `flaw from ${w.from}: ${w.words}`);

/** The flaws in the waiting-work record: each entry that is not a notice nor a change of meaning, { module, words }. */
function oldFlaws(records, modules) {
  const work = records['waiting-work']?.data?.work;
  const seen = new Set();
  const out = [];
  for (const w of Array.isArray(work) ? work : []) {
    if (!w || typeof w.module !== 'string' || w.kind === 'notice' || w.kind === 'meaning' || !modules.has(w.module)) continue;
    const words = describe(w);
    if (seen.has(`${w.module}\u0000${words}`)) continue;
    seen.add(`${w.module}\u0000${words}`);
    out.push({ module: w.module, words });
  }
  return out;
}

const blockOf = (comments, mark) => { for (const c of comments || []) { const b = parseBlock(c.body, mark); if (b) return b.data; } return null; };

/**
 * An open job pull request as the present tool wrote it on GitHub: its job block (process4-job: module, kind, work lines), its
 * job record (process4-job-record: a block), its test record (process4-test-record: the last run), its declaration
 * (process4-meaning: `meaning` [{ item, line }] and `same` [{ item }], the job's push --meaning and --same). `flawIds`:
 * module -> words -> the flaw's id in the fill.
 */
function oldJob(ctx, pr, flawIds) {
  const module = pr.head.ref.match(JOB)[1];
  const comments = ctx.gh.comments(ctx.slug, pr.number);
  const job = blockOf(comments, 'process4-job') ?? {};
  const rec = blockOf(comments, 'process4-job-record') ?? {};
  const test = blockOf(comments, 'process4-test-record');
  const said = blockOf(comments, 'process4-meaning') ?? {};
  const lines = Array.isArray(job.work) ? job.work.map(String) : [];
  const mine = flawIds.get(module) ?? new Map();
  const by = rec.blocked ? [].concat(rec.blocked.by).filter((x) => typeof x === 'string' && x) : [];
  const items = (list) => (Array.isArray(list) ? list : []).filter((x) => x && typeof x.item === 'string' && x.item);
  return {
    pr: String(pr.number), module, session: null, kind: typeof job.kind === 'string' && job.kind ? job.kind : 'ordinary',
    work: { requirements: lines.filter((l) => /^R\d+$/.test(l)), flaws: lines.filter((l) => mine.has(l)).map((l) => mine.get(l)), notices: [] },
    ready: pr.draft === false,
    block: rec.blocked ? String(rec.blocked.why || 'blocked') : null, cause: by,
    declared: { meanings: Object.fromEntries(items(said.meaning).map((x) => [x.item, String(x.line ?? '')])), same: items(said.same).map((x) => x.item) },
    run: test?.commit ? { commit: test.commit, result: test.result === 'fail' && test.cause === 'provider' ? 'provider' : test.result === 'pass' ? 'pass' : 'fail', rows: [] } : null,
  };
}

/**
 * The conversions the open tranche merged: each merged job pull request into the tranche branch whose merge is not on main
 * (the tranche has not merged into main since) and is after the tranche's last drop, whose job block says conversion. Each
 * with the round it merged in, by the old round record's number and start: at or after the start, that round; before it, the
 * one before.
 */
function oldConversions(ctx, prs, round) {
  const main = tipOf(ctx, 'main');
  const merged = prs.filter((p) => p.merged_at && p.merge_commit_sha);
  const drops = merged.filter((p) => /^drop\//.test(p.head?.ref ?? '')).map((p) => p.merged_at).sort();
  const lastDrop = drops[drops.length - 1] ?? null;
  const out = [];
  for (const p of merged.filter((x) => JOB.test(x.head?.ref ?? '')).sort((a, b) => String(a.merged_at).localeCompare(String(b.merged_at)))) {
    if (lastDrop && p.merged_at <= lastDrop) continue;
    if (git(['cat-file', '-e', `${p.merge_commit_sha}^{commit}`], { cwd: ctx.root, allowFail: true }).code === 0 && holds(ctx, p.merge_commit_sha, main)) continue;
    if (blockOf(ctx.gh.comments(ctx.slug, p.number), 'process4-job')?.kind !== 'conversion') continue;
    const n = Number.isInteger(round?.round) ? round.round : null;
    const r = n == null ? null : round.since && p.merged_at < round.since ? Math.max(n - 1, 0) : n;
    out.push({ commit: p.merge_commit_sha, pr: String(p.number), module: p.head.ref.match(JOB)[1], kind: 'conversion', round: r });
  }
  return out;
}

/** Every pull request into a branch, open and closed, newest first (GitHub's REST list, every page). */
const allPRs = (ctx, base) => ctx.gh.pages(`repos/${ctx.slug}/pulls?state=all&base=${encodeURIComponent(base)}&sort=created&direction=desc&per_page=100`);

/**
 * What the fill takes from the old store and GitHub, this once: from step 1's files (`--uses <dir>`, `--records <file>`) the
 * records, each module's uses rows (the lines that name no module left out, rows.mjs useRows) and the flaws in the
 * waiting-work record; from GitHub the open job pull requests of the modules on the list and the open tranche's conversions.
 * Answers { records, uses: module -> rows, converted: Set, flaws, jobs: [[job, its pull request]], merges }.
 */
function oldStore(ctx, a, { tranche, names }) {
  if (typeof a.uses !== 'string' || !a.uses) fail('say --uses <dir>: the uses sets step 1 wrote (p4 state export --uses --out <dir>, with the present tool)');
  if (typeof a.records !== 'string' || !existsSync(a.records)) fail('say --records <file>: the records step 1 printed (p4 state read > <file>, with the present tool)');
  const records = oldRecords(readFileSync(a.records, 'utf8'));
  const sets = oldUses(a.uses);
  // flaws, numbered as the empty store numbers them in the order sent (its first row is 1)
  const flaws = oldFlaws(records, names).map((f) => ({ ...f, handed: 0, state: 'open' }));
  const flawIds = new Map();
  flaws.forEach((f, i) => { if (!flawIds.has(f.module)) flawIds.set(f.module, new Map()); flawIds.get(f.module).set(f.words, i + 1); });
  const prs = allPRs(ctx, tranche);
  const open = prs.filter((p) => p.state === 'open' && JOB.test(p.head?.ref ?? '') && names.has(p.head.ref.match(JOB)[1]));
  const merges = oldConversions(ctx, prs, records.round?.data).filter((g) => names.has(g.module));
  return {
    records,
    uses: Object.fromEntries([...names].map((m) => [m, useRows(m, sets[m] ?? {})])),
    // converted: a module whose uses set the old store held (written at its conversion, taken away by a drop), or whose
    // conversion the open tranche merged
    converted: new Set([...Object.keys(sets), ...merges.map((g) => g.module)].filter((m) => names.has(m))),
    flaws,
    jobs: open.map((p) => [oldJob(ctx, p, flawIds), p]),
    merges,
  };
}

// ======================================================================================================================
// END OF THE OLD FORM.
// ======================================================================================================================

const readJson = (file, what) => {
  if (typeof file !== 'string' || !existsSync(file)) fail(`say --${what} <file>`);
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch (e) { return fail(`${file} is not JSON: ${e.message}`); }
};

/** fill --uses <dir> --records <file> --from <file> (above). */
export function fill(ctx, a) {
  const cfg = needConfig(ctx.root);
  const st = storeFor(ctx);
  const arch = readJson(a.from, 'from');
  if (!arch.round || typeof arch.round !== 'object') fail('the --from file names the round: { "round": { "tranche", "number" }, ... }');
  if (!arch.stop || typeof arch.stop.stopped !== 'boolean') fail('the --from file names the stop: { "stop": { "stopped": true, "words": "<his words>" }, ... }');
  // the store says whether it holds rows: one filled answers with the commit its rows describe
  const had = st.get('/settings');
  if (had.commit) fail(`the store already holds rows: they describe ${had.commit}; the fill loads a store that holds no rows yet`);

  const tranche = cfg.tranche_branch;
  const tip = tipOf(ctx, tranche);
  const list = loadModules(ctx.root, cfg, tip);
  const names = new Set(list.map((m) => m.name));
  // the old store and GitHub, read this once (the block above); a product brought up new (requirement 37) has neither --uses
  // nor --records: every module's rows are read from the code at the tip and the rest from ARCH's file
  const old = a.uses !== undefined || a.records !== undefined ? oldStore(ctx, a, { tranche, names }) : null;
  const records = old?.records ?? {};
  const flaws = old?.flaws ?? [];
  const jobs = old?.jobs ?? [];
  const merges = old?.merges ?? [];
  const modules = list.map((m, place) => ({ name: m.name, place, converted: !!old?.converted.has(m.name) }));
  const round = { tranche: arch.round.tranche ?? null, number: arch.round.number ?? null, scope: arch.round.scope ?? null, walks: arch.round.walks ?? [] };
  const holdsNow = scopeHolds(round.scope, round.tranche);
  const requirements = list.flatMap((m) => notYetMet(readAt(ctx.root, requirementsFile(cfg, m.name), tip)).filter((n) => inScope(holdsNow, m.name, n)).map((number) => ({ module: m.name, number })));

  // the rows: each module's uses from step 1 (with no old store, from the code), its interface from the code at the tip;
  // then each open job's branch rows
  ctx.log(`reading every module's ${old ? 'interface' : 'uses and interface'} at ${tip.slice(0, 10)}`);
  const all = readAll({ repoDir: ctx.root, commit: tip, uses: !old });
  let n = 0;
  try {
    for (const m of list) {
      const uses = old ? old.uses[m.name] : all.rows[m.name].uses;
      const r = st.post('/fill/rows', { module: m.name, uses: { put: uses }, interface: { put: all.rows[m.name].interface } });
      n += r.written ?? 0;
    }
    for (const [j, pr] of jobs) {
      if (git(['cat-file', '-e', `${pr.head.sha}^{commit}`], { cwd: ctx.root, allowFail: true }).code !== 0) tipOf(ctx, pr.head.ref);
      // the branch's rows, held whole on its line (service/STORE-API.md): its whole uses and interface at its head
      const b = readBranch({ repoDir: ctx.root, head: pr.head.sha, module: j.module });
      const r = st.post('/fill/rows', { module: j.module, line: j.pr, uses: { put: b.uses }, interface: { put: b.interface } });
      n += r.written ?? 0;
    }
  } catch (e) {
    if (e instanceof Fail && e.status === 409) fail(e.body?.error ?? e.message);
    throw e;
  }
  const records2 = Object.fromEntries(Object.entries(records).filter(([k]) => KEPT.test(k)).map(([k, v]) => [k, { data: v.data, words: v.words }]));
  const body = {
    commit: tip, modules, merges, merges_count: merges.length, jobs: jobs.map(([j]) => j), requirements, flaws, records: records2, round,
    ...(Array.isArray(arch.purposes) ? { purposes: arch.purposes.map(purposeRow), current: 'current' in arch ? arch.current : (arch.purposes.length ? 0 : null) } : {}),
    stop: { stopped: arch.stop.stopped, words: arch.stop.words ?? null },
    ...(arch.scheduled ? { scheduled: arch.scheduled } : {}),
    ...(Number.isInteger(arch.slots) ? { slots: arch.slots } : {}),
  };
  const got = st.post('/fill', body);
  ctx.log(`filled the store at ${tip.slice(0, 10)}: ${got.modules} module(s) (${modules.filter((m) => m.converted).length} converted), ${n} row change(s), ${jobs.length} open job(s), ${merges.length} conversion merge(s) of the open tranche, ${requirements.length} unmet requirement(s) in scope, ${flaws.length} flaw(s), ${Object.keys(records2).length} record(s)`);
  if (got.full_round) {
    ctx.log('the purpose entered sends notices: the full round begins (every converted module has a whole-module notice)');
    for (const t of got.told ?? []) ctx.log(`told: pull request ${t.pr} (${t.module}): message it`);
  }
  // Step 4 (design section 6): the old store's data is dropped by PROCESS's later deploy of p4-state, not by the tool
  ctx.log("step 4: the tool does not delete the old store; its data is dropped by PROCESS's later deploy of p4-state, on the owner's instruction, once the move is confirmed");
  return 0;
}

export const commands = {
  fill: (ctx, a) => fill(ctx, a),
};
