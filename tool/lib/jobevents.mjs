// The live job-event record (admin-tool-30nov §2, §9 C; records-store unit 2). As the job commands run, they send the job's
// lifecycle facts to the state service, so the store holds each as it happens. A command fails if its fact is not recorded
// (build-plan redesign decision 6): every send here throws a failure that names what the command did on GitHub, the fact the
// store did not take, and that the same command is to be run again once the store answers — a re-run sends the same fact
// under the same key, so the store takes it or answers duplicate. Where no state service is configured (process4's own
// repository, or a product still on the GitHub backend) each is a no-op.
import { createHash } from 'node:crypto';
import { loadConfig } from './config.mjs';
import { base, notRecorded, serviceSend, serviceView } from './stateservice.mjs';
import { isUsesPath } from './usesfile.mjs';
import { usesFor } from './usesread.mjs';
import { usesSet } from './usesstore.mjs';
import { git } from './util.mjs';

// The canonical natural key for a job fact, shared by the live sends, `state import` and `reconcile`, so the same fact
// collapses to one event whoever sends it (a live send and a later reconcile of the same fact are one event, not two). The
// `import:` prefix is the historical name of this key space; it marks the key scheme, not the sender.
export const jobKey = (kind, pr, extra) => `import:job.${kind}:${pr}${extra != null && extra !== '' ? `:${extra}` : ''}`;

// Which block a job.blocked or job.unblocked fact is: the time the job's record comment was written with that block (its
// `updated_at`), which the live send (push --blocked) and `state import`/`reconcile` both read from GitHub. A job can be
// blocked, unblocked and blocked again; without this each block shared one key, and the service refused the second (409,
// the same key for a different body), so a re-block never reached the store (civicsmith capture, 7 Dec). Null where the
// comment carries no time; the key then has no extra, as before.
// A block written since the second audit carries its own time (`blocked.at`), kept when the record is rewritten for another
// reason (a notice answered), so the instance, and the tool's reading of when the block began, never move with the comment.
export const blockInstance = (comment, blocked = null) => blocked?.at || comment?.updated_at || comment?.created_at || null;

// One test run's fact, from its test record, the same for the live send (`p4 test`) and `state import`/`reconcile`: its key's
// extra names the run (commit, the minute it was written, its result and the failed-run count), so a re-run at the same head
// is a fact of its own — keyed by the commit alone, a re-run was dropped as a duplicate or refused (409), and the store held
// a job whose newest run it never saw (the second audit of 7 Dec, finding 2). A record without `written` keeps the commit
// alone, as before. `ran_at` lets the store know a run it already holds under that older key.
// The store decides, part 3: two passing runs at one head within one minute had one key, so the store kept one. A run now
// carries an id `p4 test` makes (`run`, RUN_ID) and writes in its test record, so its key names the act: the commit and the
// id. `state import`/`reconcile` read the id from the record and give the same key; a record without one keeps the key above.
export const RUN_ID = /^[0-9a-z-]{4,64}$/i;
const runId = (rec) => (typeof rec?.run === 'string' && RUN_ID.test(rec.run) ? rec.run : null);
export const testsInstance = (rec) => (runId(rec) ? `${rec.commit}:run-${rec.run}`
  : rec?.written ? `${rec.commit}:${rec.written}:${rec.result}:${Number(rec.fails_total) || 0}` : rec?.commit);
// A fail the job traced to a provider's change (`test --provider`) carries cause `provider`, which the store holds as no strike,
// with the provider and why.
export const testsBody = (pr, rec) => ({ pr, passed: rec.result === 'pass', count: rec.passed ?? null, cause: rec.cause || 'unknown',
  ...(rec.cause === 'provider' && rec.provider?.module ? { provider: rec.provider.module, why: rec.provider.why || '' } : {}),
  ...(rec.written ? { ran_at: rec.written } : {}), ...(runId(rec) ? { run: rec.run } : {}) });

// The session acting now, from the harness (null where it is not set), recorded as the event's actor so the store knows who
// opened or merged a job (feeds the owed-act and anomaly views).
export const actingSession = (env = process.env) => env.CLAUDE_CODE_REMOTE_SESSION_ID || null;

// Sends one job lifecycle event to the state service when one is configured; a no-op otherwise. `kind` is the bare
// lifecycle word (opened|merged|closed|...); `body` is the event body the reducer reads; `did` what the command did on
// GitHub, for the failure's line. A fact not recorded fails the command (decision 6). With `held`, a 409 (the store holds a
// fact under this key already, from another session: who opened or merged a job) counts as recorded.
export function sendJobEvent(ctx, kind, pr, body, { extra, did = null, held = false } = {}) {
  const cfg = loadConfig(ctx.root) || {};
  const { url, product } = base(cfg);
  if (!url || !product) return { skipped: true };
  try {
    const r = serviceSend(cfg, { key: jobKey(kind, pr, extra), kind: `job.${kind}`, body }, { call: ctx.serviceCall });
    return { sent: true, duplicate: !!r?.duplicate };
  } catch (e) {
    if (held && /\b409\b/.test(e?.message || '')) return { held: true };
    throw notRecorded(`job.${kind} of pull request ${pr}`, e, did);
  }
}

// The store decides, part 2 (7 Dec): a job pull request's head, sent wherever the tool gives it one or reads it to act — an
// opening, a push, a test's merge of its base, a restart's advance, a mark — so a pass at an older head no longer stands in
// the store; and its ready mark, sent by `ready`. Keyed by the commit (a head) and by the pull request alone (a pull request
// leaves draft once), the same for `state import`/`reconcile` (migrate.mjs jobFactEvents), so the live send and a repair
// collapse to one event. Not recorded, the command fails (decision 6); a re-run sends the same fact under the same key.
export const headBody = (pr, sha) => ({ pr, head: sha });
export function sendHead(ctx, pr, sha, { did = null } = {}) {
  if (!/^[0-9a-f]{40,64}$/.test(sha || '')) return { skipped: true };
  return sendJobEvent(ctx, 'head', pr, headBody(pr, sha), { extra: sha, did });
}
export const sendReady = (ctx, pr, { did = null } = {}) => sendJobEvent(ctx, 'ready', pr, { pr }, { did });

// A job's own facts as GitHub's records hold them (migrate.mjs jobOwnFacts), each under its live key, before its pull request
// closes (the store decides, part 3): a fact the job's command owed a re-run of is recorded here, or is a duplicate. A key the
// store holds for another body (409) is held already, as reconcile counts it; not recorded, the command fails (decision 6).
export function sendJobFacts(ctx, events, { did = null } = {}) {
  const cfg = loadConfig(ctx.root) || {};
  const { url, product } = base(cfg);
  if (!url || !product) return { skipped: true };
  let sent = 0;
  for (const e of events) {
    try {
      const r = serviceSend(cfg, { key: e.key, kind: e.kind, body: e.body }, { call: ctx.serviceCall });
      if (!r?.duplicate) sent += 1;
    } catch (err) {
      if (/\b409\b/.test(err?.message || '')) continue;
      throw notRecorded(`${e.kind} of pull request ${e.body?.pr}`, err, did);
    }
  }
  return { sent };
}

// The live drop record (records store; register R7.1): when a drop pull request merges, tell the state service, so the store
// reverts the dropped tranche's converted-state at once. Keyed by the tranche name, so a re-send collapses (a tranche's drop
// branch cannot be remade). A no-op where no service is configured; not recorded, the command fails (decision 6).
export function sendTrancheDropped(ctx, tranche, { did = null } = {}) {
  const cfg = loadConfig(ctx.root) || {};
  const { url, product } = base(cfg);
  if (!url || !product || !tranche) return { skipped: true };
  try {
    serviceSend(cfg, { key: `tranche.dropped:${tranche}`, kind: 'tranche.dropped', body: { tranche } }, { call: ctx.serviceCall });
  } catch (e) {
    throw notRecorded(`the drop of tranche ${tranche}`, e, did);
  }
  return { sent: true };
}

// The live uses refresh (records store; the module.declared freshness the handover names): when a push rewrites a module's
// uses file, send a partial module.declared carrying only that module's name and its direct providers (from the uses file at
// HEAD, just committed), so the merge gate reads the job's head providers before the merge — not only the tranche tip that
// `state import`/`reconcile` captured (design part 2 §8). The reducer merges, so this never resets the module's order or
// converted state. Keyed by the module and a content hash of its providers, so an unchanged refresh collapses to a duplicate
// (which is how a re-run of push records a refresh its first run could not: decision 6). A no-op where no service is
// configured; not recorded, the command fails. It takes the modules to refresh (writeUsesFiles' return, and a job's own),
// and the branch pushed (`branch`), whose set at HEAD it reads (usesread.mjs).
export function sendModuleUses(ctx, modules, { did = null, branch = null } = {}) {
  const cfg = loadConfig(ctx.root) || {};
  const { url, product } = base(cfg);
  if (!url || !product || !modules || !modules.length) return { skipped: true };
  const sent = [];
  const at = usesFor(ctx, modules, { branch, head: 'HEAD', commit: 'HEAD', cfg });
  for (const module of modules) {
    const uf = at.get(module);
    if (!uf) continue; // no uses file at HEAD: import/reconcile cover a module's imports-based providers
    const uses = uf.providers || [];
    const key = `module.uses:${module}:${createHash('sha256').update(JSON.stringify(uses)).digest('hex')}`;
    try {
      serviceSend(cfg, { key, kind: 'module.declared', body: { modules: [{ name: module, uses }] } }, { call: ctx.serviceCall });
    } catch (e) {
      throw notRecorded(`the uses of ${module}`, e, did);
    }
    sent.push(module);
  }
  return { sent };
}

// The uses index at a merge (build-plan redesign PR 9; its row form, the owner's Decision C): when code merges into the tranche
// branch, each module whose uses file the merge changed (against the merge's first parent) has that file sent to the store
// once, as its uses set at the merge commit — bounded slices of rows and a header (usesstore.mjs usesSet), however large the
// file — which notify and related then read in its place where it is the file their commit holds. A file the merge removed
// sends nothing (its readers find no file). Each event is keyed by the set (module, commit, reader version, content), so a
// re-send collapses. The merge commit is fetched where the checkout lacks it; where it cannot be had, nothing is sent (the
// readers read the uses files, as before). Where the store's index (read once) holds a complete current set for the module,
// the set goes as a change against it (usesstore.mjs usesSet: the owner's correction (3)), formed and checked by the store;
// where the index cannot be read, or the set is held already, whole or not at all. A no-op where no service is configured; a
// set not recorded fails the command (decision 6): the set is complete in the store once every part has arrived, and a
// re-run's parts collapse on their keys.
export function sendUsesProjections(ctx, commit, { did = null } = {}) {
  const cfg = loadConfig(ctx.root) || {};
  const { url, product } = base(cfg);
  if (!url || !product || !/^[0-9a-f]{40,64}$/.test(commit || '')) return { skipped: true };
  const has = () => git(['cat-file', '-e', `${commit}^{commit}`], { cwd: ctx.root, allowFail: true }).code === 0;
  if (!has()) git(['fetch', '-q', 'origin', commit], { cwd: ctx.root, allowFail: true });
  if (!has()) return { skipped: true };
  const parent = git(['rev-parse', '-q', '--verify', `${commit}^1`], { cwd: ctx.root, allowFail: true });
  const changed = parent.code === 0
    ? git(['diff', '--name-only', '--no-renames', parent.stdout.trim(), commit], { cwd: ctx.root, allowFail: true })
    : git(['ls-tree', '-r', '--name-only', commit], { cwd: ctx.root, allowFail: true });
  const atCfg = loadConfig(ctx.root, commit) || cfg;
  const modules = (changed.code === 0 ? changed.stdout.split('\n') : []).filter((f) => isUsesPath(atCfg, f))
    .map((f) => f.slice(f.lastIndexOf('/') + 1, -'.uses.json'.length)).filter((m) => /^[a-z0-9-]+$/.test(m));
  const sent = [];
  let idx = { modules: {}, pending: {} };
  if (modules.length) try { idx = serviceView(cfg, 'uses', {}, { call: ctx.serviceCall }) || idx; } catch { /* unreadable: each set is sent whole */ }
  for (const module of modules) {
    const set = usesSet(ctx.root, atCfg, commit, module, { held: idx.modules?.[module], pending: idx.pending?.[module] });
    if (!set) continue;
    if (set.held) { sent.push(module); continue; }
    try {
      for (const ev of set.events) serviceSend(cfg, ev, { call: ctx.serviceCall });
    } catch (e) {
      throw notRecorded(`the uses set of ${module} at ${commit.slice(0, 10)}`, e, did);
    }
    sent.push(module);
  }
  return { sent };
}

// The notice→users fan-out mirror (build-plan redesign PR 4): `notify` is where a NON-conversion merge's notice reaches its
// users (it alone knows which items changed and who names them), so it tells the state service too — one
// notice.arrived {module, provider, pr, items[], places[]} for each told user module, then notify.done {pr}, which closes the
// merge's owed fan-out in the store. The store's merge queue then reads the notice on an open job (its tests run again) and
// the per-module machine takes it (in-progress: notice_open; settled: re-entry, or reentry_pending where the module is
// frozen). A conversion's merge tells no one, and notify sends nothing for it (the reducer also refuses one). The items and
// places are the told reasons' (bounded, so an event stays small). Keyed by the merge, the provider, the user and a content
// hash, so a re-run of notify for the same merge collapses; a re-run that tells differently adds its notice. A no-op with
// no service; a notice or notify.done not recorded fails the command before it writes anything on GitHub (decision 6), and a
// re-run sends them again.
const NOTICE_LIST_CAP = 50;
export function noticeBody(pr, t) {
  const reasons = Array.isArray(t.uses) ? t.uses : [];
  const items = [...new Set(reasons.flatMap((r) => (typeof r?.item === 'string' ? [r.item] : Array.isArray(r?.items) ? r.items : [])).filter((x) => typeof x === 'string'))];
  const places = [...new Set(reasons.flatMap((r) => (Array.isArray(r?.places) ? r.places : []))
    .map((x) => (typeof x === 'string' ? x : x && x.file ? `${x.file}${x.line != null && x.line !== '' ? `:${x.line}` : ''}` : null)).filter(Boolean))];
  return { module: t.module, provider: t.from ?? null, pr, items: items.slice(0, NOTICE_LIST_CAP), places: places.slice(0, NOTICE_LIST_CAP) };
}

export function sendNotices(ctx, pr, told, { did = null } = {}) {
  const cfg = loadConfig(ctx.root) || {};
  const { url, product } = base(cfg);
  if (!url || !product) return { skipped: true };
  const sent = [];
  for (const t of told || []) {
    const body = noticeBody(pr, t);
    const key = `notice.arrived:${pr}:${body.provider}:${body.module}:${createHash('sha256').update(JSON.stringify(body)).digest('hex').slice(0, 16)}`;
    try {
      serviceSend(cfg, { key, kind: 'notice.arrived', body }, { call: ctx.serviceCall });
    } catch (e) {
      throw notRecorded(`the notice from ${body.provider} to ${body.module} (pull request ${pr})`, e, did);
    }
    sent.push(body.module);
  }
  try {
    serviceSend(cfg, { key: `notify.done:${pr}`, kind: 'notify.done', body: { pr } }, { call: ctx.serviceCall });
  } catch (e) {
    throw notRecorded(`notify.done of pull request ${pr}`, e, did);
  }
  return { sent, done: true };
}
