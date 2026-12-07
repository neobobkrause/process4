// The live job-event mirror (admin-tool-design-30nov §2, §9 C; records-store unit 2). As the job commands run, they also
// send the job's lifecycle facts to the state service, so the store stays current between the one-off `state import` (at
// ROOT start) and `reconcile` (after an outage) — today only those two populate the job events. The send is best-effort and
// fail-safe: it NEVER breaks the GitHub flow, which stays the source of truth. Where no state service is configured
// (process4's own repository, or a product still on the GitHub backend) it is a no-op; a service outage spools the event
// (serviceSend) rather than losing it; any other service error is reported and swallowed, for `reconcile` to repair.
import { createHash } from 'node:crypto';
import { loadConfig } from './config.mjs';
import { base, serviceSend, serviceView } from './stateservice.mjs';
import { isUsesPath, readUses } from './usesfile.mjs';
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
export const testsInstance = (rec) => (rec?.written ? `${rec.commit}:${rec.written}:${rec.result}:${Number(rec.fails_total) || 0}` : rec?.commit);
export const testsBody = (pr, rec) => ({ pr, passed: rec.result === 'pass', count: rec.passed ?? null, cause: rec.cause || 'unknown', ...(rec.written ? { ran_at: rec.written } : {}) });

// The session acting now, from the harness (null where it is not set), recorded as the event's actor so the store knows who
// opened or merged a job (feeds the owed-act and anomaly views).
export const actingSession = (env = process.env) => env.CLAUDE_CODE_REMOTE_SESSION_ID || null;

// Sends one job lifecycle event to the state service when one is configured; a no-op otherwise. `kind` is the bare
// lifecycle word (opened|merged|closed|...); `body` is the event body the reducer reads. Returns a small tag for the caller
// to log if it wishes. It catches every service error: the command must go through whether or not the mirror took the event.
export function sendJobEvent(ctx, kind, pr, body, { extra } = {}) {
  const cfg = loadConfig(ctx.root) || {};
  const { url, product } = base(cfg);
  if (!url || !product) return { skipped: true };
  try {
    const r = serviceSend(cfg, { key: jobKey(kind, pr, extra), kind: `job.${kind}`, body }, { call: ctx.serviceCall });
    return r?.spooled ? { spooled: true } : { sent: true };
  } catch (e) {
    ctx.log(`note: the job.${kind} event for pull request ${pr} did not reach the state service (${e.message}); reconcile will repair it`);
    return { error: e.message };
  }
}

// The live drop mirror (records store; register R7.1): when a drop pull request merges, tell the state service, so the store
// reverts the dropped tranche's converted-state at once rather than carrying it wrong until the next reconcile/import. The
// reducer uses the event's stamped time to keep only conversions merged since the drop (mirrors the GitHub path's hasConverted).
// Keyed by the tranche name so a re-send collapses (a tranche's drop branch cannot be remade). Fail-safe like sendJobEvent: a
// no-op where no service is configured; an outage spools; any other error is reported and swallowed (reconcile also repairs,
// since import/reconcile fold the post-drop converted-state from GitHub).
export function sendTrancheDropped(ctx, tranche) {
  const cfg = loadConfig(ctx.root) || {};
  const { url, product } = base(cfg);
  if (!url || !product || !tranche) return { skipped: true };
  try {
    const r = serviceSend(cfg, { key: `tranche.dropped:${tranche}`, kind: 'tranche.dropped', body: { tranche } }, { call: ctx.serviceCall });
    return r?.spooled ? { spooled: true } : { sent: true };
  } catch (e) {
    ctx.log(`note: the tranche.dropped event for ${tranche} did not reach the state service (${e.message}); reconcile will repair it`);
    return { error: e.message };
  }
}

// The live uses refresh (records store; the module.declared freshness the handover names): when a push rewrites a module's
// uses file, send a partial module.declared carrying only that module's name and its direct providers (from the uses file at
// HEAD, just committed), so the merge gate reads the job's head providers before the merge — not only the tranche tip that
// `state import`/`reconcile` captured (design part 2 §8). The reducer merges, so this never resets the module's order or
// converted state. Keyed by the module and a content hash of its providers, so an unchanged refresh collapses to a duplicate.
// Fail-safe like sendJobEvent: a no-op where no service is configured; an outage spools; any other error is reported and
// swallowed (reconcile repairs). It takes modules whose uses file changed (writeUsesFiles' return).
export function sendModuleUses(ctx, modules) {
  const cfg = loadConfig(ctx.root) || {};
  const { url, product } = base(cfg);
  if (!url || !product || !modules || !modules.length) return { skipped: true };
  const sent = [];
  for (const module of modules) {
    const uf = readUses(ctx.root, module, { cfg, ref: 'HEAD' });
    if (!uf) continue; // no uses file at HEAD: import/reconcile cover a module's imports-based providers
    const uses = uf.providers || [];
    const key = `module.uses:${module}:${createHash('sha256').update(JSON.stringify(uses)).digest('hex')}`;
    try {
      serviceSend(cfg, { key, kind: 'module.declared', body: { modules: [{ name: module, uses }] } }, { call: ctx.serviceCall });
      sent.push(module);
    } catch (e) {
      ctx.log(`note: the live uses refresh for ${module} did not reach the state service (${e.message}); reconcile will repair it`);
    }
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
// where the index cannot be read, or the set is held already, whole or not at all. Fail-safe like sendJobEvent: a no-op where
// no service is configured; an outage spools (the set is complete in the store once every part has arrived; until then its
// readers read the file); any other error is reported and swallowed.
export function sendUsesProjections(ctx, commit) {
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
      sent.push(module);
    } catch (e) {
      ctx.log(`note: the uses of ${module} at ${commit.slice(0, 10)} did not all reach the state service (${e.message}); notify reads its uses file`);
    }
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
// hash, so a re-run of notify for the same merge collapses; a re-run that tells differently adds its notice. Fail-safe like
// sendJobEvent: a no-op with no service; an outage spools; any other error is reported and swallowed (notify.done is then
// not sent, so the store keeps the fan-out owed).
const NOTICE_LIST_CAP = 50;
export function noticeBody(pr, t) {
  const reasons = Array.isArray(t.uses) ? t.uses : [];
  const items = [...new Set(reasons.flatMap((r) => (typeof r?.item === 'string' ? [r.item] : Array.isArray(r?.items) ? r.items : [])).filter((x) => typeof x === 'string'))];
  const places = [...new Set(reasons.flatMap((r) => (Array.isArray(r?.places) ? r.places : []))
    .map((x) => (typeof x === 'string' ? x : x && x.file ? `${x.file}${x.line != null && x.line !== '' ? `:${x.line}` : ''}` : null)).filter(Boolean))];
  return { module: t.module, provider: t.from ?? null, pr, items: items.slice(0, NOTICE_LIST_CAP), places: places.slice(0, NOTICE_LIST_CAP) };
}

export function sendNotices(ctx, pr, told) {
  const cfg = loadConfig(ctx.root) || {};
  const { url, product } = base(cfg);
  if (!url || !product) return { skipped: true };
  const sent = [];
  let failed = false;
  for (const t of told || []) {
    const body = noticeBody(pr, t);
    const key = `notice.arrived:${pr}:${body.provider}:${body.module}:${createHash('sha256').update(JSON.stringify(body)).digest('hex').slice(0, 16)}`;
    try {
      serviceSend(cfg, { key, kind: 'notice.arrived', body }, { call: ctx.serviceCall });
      sent.push(body.module);
    } catch (e) {
      failed = true;
      ctx.log(`note: the notice from ${body.provider} to ${body.module} (pull request ${pr}) did not reach the state service (${e.message})`);
    }
  }
  if (failed) return { sent, done: false };
  try {
    serviceSend(cfg, { key: `notify.done:${pr}`, kind: 'notify.done', body: { pr } }, { call: ctx.serviceCall });
  } catch (e) {
    ctx.log(`note: notify.done for pull request ${pr} did not reach the state service (${e.message})`);
    return { sent, done: false };
  }
  return { sent, done: true };
}
