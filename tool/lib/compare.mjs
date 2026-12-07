// compare: the store against GitHub, read-only (the owner's option B, items 2 and 4, process/research/load-bearing-07dec.md:
// "Measure in use: a read-only store-against-GitHub comparison PROCESS reads; no gate, test or stop on the product"). For a
// product on the state service it derives from GitHub the facts the store should hold for each job pull request into the
// tranche branch (its opening and module, its end: merged or closed; and for an open one its kind, head, ready mark, newest
// run and block) and for each module (declared in the module list, its order, converted), as `state import`/`reconcile` and
// `close` derive them (migrate.mjs jobFactEvents, jobOwnFacts), and compares them with the store's folded state (GET /state).
// Each difference is reported once, with its kind, its pull request or module, GitHub's value and the store's, and whether
// something explains it: a command owed its re-run under write order (decision 6), a fact older than the store's log, a store
// that holds no ready marks or heads (an older tool's product), a job opened before the store took them, a module split. A
// difference that follows from another (a dependant's block or a module's conversion that a lost merge would end or make) is
// told with that one, not again. It writes nothing to the store or to GitHub and sends nothing; it reads GitHub as reconcile
// does (the pull-request list a page at a time, the comments of open job pull requests, and each merged pull request's job
// kind once through the machine's merged-kinds cache, round.mjs mergedKinds) and the store twice (its state and the first
// event of its log). It exits 0 whatever it finds: it is a measure, not a gate.
import { CONFIG_FILE, loadConfig } from './config.mjs';
import { JOB, dropMergedAt, jobBlockOf, jobRecordOf, mergedKinds } from './round.mjs';
import { testRecordOf } from './testrecord.mjs';
import { RUN_ID, blockInstance } from './jobevents.mjs';
import { base, syncCall } from './stateservice.mjs';
import { setBulk } from './pace.mjs';
import { fail } from './util.mjs';

const HEX = /^[0-9a-f]{40,64}$/;
const ms = (t) => Date.parse(t);
const short = (sha) => String(sha || '').slice(0, 10);
const slugOf = (r) => String(r).replace(/^https:\/\/github\.com\//, '').replace(/\.git$/, '').replace(/\/$/, '');

// GitHub read through a counter: each page of the pull-request list, each comments read and each file read is one read.
function counted(gh, reads) {
  return {
    allPRs: (slug, b) => { const r = gh.allPRs(slug, b) || []; reads.github += Math.max(1, Math.ceil(r.length / 100)); return r; },
    comments: (slug, n) => { reads.github += 1; return gh.comments(slug, n) || []; },
    fileAt: gh.fileAt ? (slug, path, ref) => { reads.github += 1; return gh.fileAt(slug, path, ref); } : null,
  };
}

function parseConfig(text) {
  if (text == null) return null;
  try { return { process_folder: 'process/', tranche_branch: 'tranche', ...JSON.parse(text) }; } catch { return null; }
}

/**
 * The comparison, as an object (compareCmd prints it). `repository` names the product's repository where this checkout is
 * not the product's; `branch` its tranche branch where its process.json is not to be read; `grace` (minutes) how recent a
 * GitHub fact may be and still be explained as a command owed its re-run; `owed(pr)` (the simulator's) says exactly whether
 * a command of that pull request is owed a re-run, in place of the time.
 */
export function compareProduct(ctx, { repository = null, branch = null, grace = 30, owed = null } = {}) {
  const cfg = loadConfig(ctx.root);
  const scfg = cfg || {};
  const { url, product } = base(scfg);
  if (!url || !product) fail('no state service is configured: name state.url and state.product in process.json, or set P4_STATE_URL and P4_PRODUCT');
  const named = repository ? slugOf(repository) : null;
  const slug = named || (cfg ? ctx.slug : null);
  if (!slug || !/^[^/\s]+\/[^/\s]+$/.test(slug)) fail("name the product's repository: --repository <owner/name> (this checkout is not the product's)");
  const reads = { github: 0, store: 0 };
  const notes = [];
  const gh = counted(ctx.gh, reads);
  const call = ctx.serviceCall || syncCall;
  const nowMs = ctx.nowMs ? ctx.nowMs() : Date.now();

  // the product's config: this checkout's where it is the product's, else its default branch's on GitHub
  const own = cfg && (!named || named === ctx.slug);
  let pcfg = own ? cfg : null;
  if (!pcfg) {
    pcfg = gh.fileAt ? parseConfig(gh.fileAt(slug, CONFIG_FILE)) : null;
    if (!pcfg) notes.push(`${CONFIG_FILE} could not be read from ${slug}: ${branch ? '' : 'the tranche branch is taken as "tranche" (name it with --branch), and '}the process folder as "process/"`);
  }
  pcfg ||= { process_folder: 'process/', tranche_branch: 'tranche' };
  const tranche = branch || pcfg.tranche_branch || 'tranche';

  // The store: its folded state, and when its log begins.
  const s = call(scfg, `/p/${product}/state`, { method: 'GET', timeoutMs: 30000 });
  reads.store += 1;
  if (!s || typeof s !== 'object' || !s.jobs || !s.modules) fail(`the ${product} store answered no state`);
  const first = call(scfg, `/p/${product}/events?after=0&limit=1`, { method: 'GET' });
  reads.store += 1;
  const storeFrom = (Array.isArray(first) && first[0]?.at) || null;

  // GitHub: every pull request into the tranche branch; the jobs among them; the latest drop's merge.
  const all = gh.allPRs(slug, tranche).filter((p) => !p.base?.ref || p.base.ref === tranche);
  const dropAt = dropMergedAt(all);
  const prs = all.filter((p) => JOB.test(p.head?.ref || '')).sort((a, b) => a.number - b.number);
  const moduleOf = (p) => p.head.ref.match(JOB)[1];
  const merges = prs.filter((p) => p.merged_at).map((p) => ({ pr: p.number, module: moduleOf(p), merged_at: p.merged_at }));

  const diffs = [];
  const counts = { jobs: prs.length, open: 0, modules: 0, facts: 0 };
  const lost = new Map(); // pr -> the difference of a merge GitHub holds and the store does not
  const add = (d) => { const x = { kind: d.kind, pr: d.pr ?? null, module: d.module ?? null, github: d.github, store: d.store, explained: !!d.why, why: d.why || null, also: [] }; diffs.push(x); return x; };
  const owedWhy = (list, t) => {
    if (owed && [].concat(list).some((p) => p != null && owed(p))) return 'owed: its command failed, not recorded, and runs again once the store answers (write order)';
    const age = t ? nowMs - ms(t) : NaN;
    if (grace > 0 && Number.isFinite(age) && age < grace * 60000) return `recent (${Math.max(0, Math.round(age / 60000))} min): its command may be owed a re-run once the store answers (write order); compare again later`;
    return null;
  };
  const before = (t) => !!(storeFrom && t && ms(t) < ms(storeFrom));

  // 1. Each job pull request's opening and end.
  const both = [];
  for (const pr of prs) {
    const n = pr.number;
    const module = moduleOf(pr);
    const gs = pr.merged_at ? 'merged' : pr.state === 'closed' ? 'closed' : 'open';
    if (gs === 'open') counts.open += 1;
    const j = s.jobs[String(n)];
    counts.facts += 1;
    if (!j) {
      const ended = gs === 'merged' ? pr.merged_at : gs === 'closed' ? (pr.closed_at || null) : null;
      const queued = s.pre_opened?.[String(n)]?.length || 0;
      const d = add({
        kind: 'opened', pr: n, module, github: `${gs}${ended ? ` ${ended}` : ''} (opened ${pr.created_at || 'at an unknown time'})`,
        store: queued ? `no opening (${queued} fact(s) of it queued before one)` : 'no such job',
        why: owedWhy(n, ended || pr.created_at) || (ended && before(ended) ? `it ended before the store's log begins (${storeFrom})` : null),
      });
      if (gs === 'merged') lost.set(n, d);
      continue;
    }
    if (j.module !== module) add({ kind: 'module', pr: n, module, github: module, store: j.module });
    counts.facts += 1;
    if (j.state !== gs) {
      if (j.state === 'open') {
        const t = gs === 'merged' ? pr.merged_at : pr.closed_at || null;
        const d = add({ kind: gs, pr: n, module, github: `${gs}${t ? ` ${t}` : ''}`, store: 'open', why: owedWhy(n, t) });
        if (gs === 'merged') lost.set(n, d);
      } else {
        add({ kind: 'end', pr: n, module, github: gs, store: `${j.state} ${j.merged_at || j.closed_at || ''}`.trim() });
      }
      continue;
    }
    if (gs === 'open') both.push({ pr, n, module, j });
  }

  // 2. An open job's own facts: its kind, head, ready mark, newest run and block, from its comments (read once each).
  const marksAt = s.marks?.at || null;
  for (const { pr, n, module, j } of both) {
    const cs = gh.comments(slug, n);
    const jb = jobBlockOf(cs)?.data || null;
    const jr = jobRecordOf(cs);
    const tr = testRecordOf(cs)?.data || null;
    const unmarked = !marksAt ? 'the store holds no job.ready or job.head fact (an older tool\'s product: its marks rule is off)'
      : j.opened?.at && ms(j.opened.at) < ms(marksAt) ? `the job opened before the store took heads and ready marks (${marksAt}); reconcile sends them` : null;

    counts.facts += 1;
    const kind = jb?.kind || 'ordinary';
    if (j.kind !== kind) add({ kind: 'kind', pr: n, module, github: kind, store: j.kind || 'none' });

    const sha = pr.head?.sha;
    if (HEX.test(sha || '')) {
      counts.facts += 1;
      if (j.head !== sha) add({ kind: 'head', pr: n, module, github: short(sha), store: j.head ? short(j.head) : 'none', why: owedWhy(n, pr.updated_at) || (!j.head ? unmarked : null) });
    }
    if (typeof pr.draft === 'boolean') {
      counts.facts += 1;
      const ready = pr.draft === false;
      if (ready !== !!j.ready_at) {
        add({ kind: 'ready', pr: n, module, github: ready ? 'marked ready' : 'a draft', store: j.ready_at ? `marked ready ${j.ready_at}` : 'not marked', why: ready ? owedWhy(n, pr.updated_at) || unmarked : null });
      }
    }

    if (tr && tr.commit) {
      counts.facts += 1;
      const tests = j.tests || [];
      const id = typeof tr.run === 'string' && RUN_ID.test(tr.run) ? tr.run : null;
      const held = id ? tests.find((t) => t.run === id) : tr.written ? tests.find((t) => t.ran_at === tr.written) : tests[tests.length - 1];
      const said = `${tr.result} at ${short(tr.commit)}${id ? ` (run ${id})` : tr.written ? ` (written ${tr.written})` : ''}`;
      if (!held) add({ kind: 'run', pr: n, module, github: said, store: tests.length ? `${tests.length} run(s), not this one` : 'no run', why: owedWhy(n, tr.written) });
      else if (held.passed !== (tr.result === 'pass')) add({ kind: 'run', pr: n, module, github: said, store: held.passed ? 'pass' : 'fail' });
    }

    counts.facts += 1;
    const rec = jr?.data || null;
    const gb = rec?.blocked ? { by: [].concat(rec.blocked.by), at: blockInstance(jr.comment, rec.blocked) } : null;
    const endedBy = gb ? merges.filter((m) => gb.by.includes(m.module) && ms(m.merged_at) > ms(gb.at)) : [];
    const holds = !!gb && !gb.by.every((name) => endedBy.some((m) => m.module === name));
    if (holds && !j.blocked) {
      add({ kind: 'block', pr: n, module, github: `blocked by ${gb.by.join(', ')} since ${gb.at}`, store: 'not blocked', why: owedWhy(n, gb.at) });
    } else if (!holds && j.blocked) {
      const cause = endedBy.find((m) => lost.has(m.pr));
      if (cause) lost.get(cause.pr).also.push(`the block of pull request ${n} (${module}) ends with it`);
      else {
        const github = gb ? `its block by ${gb.by.join(', ')} ended (${endedBy.map((m) => `pull request ${m.pr} merged ${m.merged_at}`).join(', ')})`
          : rec?.unblocked ? 'unblocked' : 'not blocked';
        add({ kind: 'block', pr: n, module, github, store: `blocked by ${[].concat(j.blocked.by).join(', ')} since ${j.blocked.at}`, why: owedWhy([n, ...endedBy.map((m) => m.pr)], rec?.unblocked ? jr.comment?.updated_at : null) });
      }
    }
  }

  // 3. The store's jobs that are not job pull requests into this tranche branch.
  const onGitHub = new Set(prs.map((p) => String(p.number)));
  for (const [k, j] of Object.entries(s.jobs)) {
    if (onGitHub.has(k)) continue;
    counts.facts += 1;
    add({ kind: 'opened', pr: Number(k), module: j.module, github: `no job pull request ${k} into ${tranche}`, store: j.state, why: j.state !== 'open' ? `an ended job not into ${tranche} (an earlier tranche's, or another branch's)` : null });
  }

  // 4. Each module: declared in the module list at the tranche branch's newest commit, in its order, and converted.
  const folder = String(pcfg.process_folder || 'process/').replace(/\/?$/, '/');
  const orderText = gh.fileAt ? gh.fileAt(slug, `${folder}modules/order.txt`, tranche) : null;
  const names = orderText == null ? null : orderText.split('\n').map((l) => l.trim()).filter(Boolean);
  if (!names) notes.push(`the module list (${folder}modules/order.txt) could not be read at ${tranche}: the store's modules are compared for conversion only`);
  else {
    names.forEach((m, i) => {
      counts.facts += 1;
      const sm = s.modules[m];
      if (!sm) add({ kind: 'declared', module: m, github: `in the module list (${i + 1})`, store: 'not declared' });
      else if (sm.order !== i + 1) add({ kind: 'order', module: m, github: String(i + 1), store: sm.order == null ? 'none' : String(sm.order) });
    });
    for (const [m, sm] of Object.entries(s.modules)) {
      if (names.includes(m)) continue;
      counts.facts += 1;
      add({ kind: 'declared', module: m, github: 'not in the module list', store: sm.build_state || 'declared', why: sm.build_state === 'superseded' ? 'superseded by a split' : null });
    }
  }
  const kinds = mergedKinds({ ...ctx, slug });
  const kindOf = (n) => kinds(n, (k) => jobBlockOf(gh.comments(slug, k))?.data?.kind);
  const mods = (names || Object.keys(s.modules)).filter((m) => s.modules[m]);
  counts.modules = mods.length;
  for (const m of mods) {
    counts.facts += 1;
    // the first conversion merged since the latest drop (round.mjs hasConverted), oldest first: one read for most modules
    const conv = prs.filter((p) => p.merged_at && moduleOf(p) === m && (!dropAt || p.merged_at > dropAt))
      .sort((a, b) => ms(a.merged_at) - ms(b.merged_at)).find((p) => kindOf(p.number) === 'conversion');
    const sc = !!s.modules[m].converted;
    if (!!conv === sc) continue;
    if (conv && lost.has(conv.number)) { lost.get(conv.number).also.push(`${m} is converted by it`); continue; }
    add({ kind: 'converted', module: m, github: conv ? `converted (pull request ${conv.number} merged ${conv.merged_at})` : 'not converted', store: sc ? 'converted' : 'not converted', why: conv ? owedWhy(conv.number, conv.merged_at) : null });
  }

  diffs.sort((a, b) => (a.explained - b.explained) || ((a.pr ?? Infinity) - (b.pr ?? Infinity)) || String(a.module).localeCompare(String(b.module)));
  const unexplained = diffs.filter((d) => !d.explained).length;
  return {
    product, repository: slug, branch: tranche, at: new Date(nowMs).toISOString(), store_from: storeFrom, marks_from: marksAt,
    compared: counts, differences: diffs, unexplained, explained: diffs.length - unexplained, reads, notes,
  };
}

// The report as plain lines, each list cut at `max`.
export function reportLines(r, { max = 30 } = {}) {
  const c = r.compared;
  const out = [`compare: the ${r.product} store against ${r.repository} (${r.branch}): ${c.jobs} job pull request(s) (${c.open} open) and ${c.modules} module(s), ${c.facts} fact(s) compared`];
  out.push(r.differences.length ? `${r.differences.length} difference(s): ${r.unexplained} unexplained, ${r.explained} explained` : 'no difference');
  out.push(`reads: ${r.reads.github} of GitHub, ${r.reads.store} of the store; the store's log begins ${r.store_from || '(empty)'}; ${r.marks_from ? `it holds heads and ready marks since ${r.marks_from}` : 'it holds no heads or ready marks (marks off)'}`);
  for (const n of r.notes) out.push(`note: ${n}`);
  const line = (d) => `- ${d.kind}, ${d.pr != null ? `pull request ${d.pr}${d.module ? ` (${d.module})` : ''}` : `module ${d.module}`}: GitHub ${d.github}; the store ${d.store}${d.also.length ? `; with it: ${d.also.join('; ')}` : ''}${d.why ? ` — ${d.why}` : ''}`;
  for (const [title, list] of [['unexplained:', r.differences.filter((d) => !d.explained)], ['explained:', r.differences.filter((d) => d.explained)]]) {
    if (!list.length) continue;
    out.push(title);
    for (const d of list.slice(0, max)) out.push(line(d));
    if (list.length > max) out.push(`(and ${list.length - max} more; --json lists every one)`);
  }
  return out;
}

const num = (v, d) => (v !== undefined && v !== true && Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : d);

// compare [--repository <owner/name>] [--branch <b>] [--grace <minutes>] [--max <n>] [--json]
export function compareCmd(ctx, a = {}) {
  // a bulk read: its reads yield headroom to the role's own writes while it runs (pace.mjs), as reconcile's do
  setBulk(true);
  try {
    const r = compareProduct(ctx, {
      repository: typeof a.repository === 'string' ? a.repository : null,
      branch: typeof a.branch === 'string' ? a.branch : null,
      grace: num(a.grace, 30),
    });
    if (a.json) ctx.log(JSON.stringify(r, null, 2));
    else for (const l of reportLines(r, { max: num(a.max, 30) })) ctx.log(l);
    return 0;
  } finally {
    setBulk(false);
  }
}
