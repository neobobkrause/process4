// The live job-event mirror (admin-tool-design-30nov §2, §9 C; records-store unit 2). As the job commands run, they also
// send the job's lifecycle facts to the state service, so the store stays current between the one-off `state import` (at
// ROOT start) and `reconcile` (after an outage) — today only those two populate the job events. The send is best-effort and
// fail-safe: it NEVER breaks the GitHub flow, which stays the source of truth. Where no state service is configured
// (process4's own repository, or a product still on the GitHub backend) it is a no-op; a service outage spools the event
// (serviceSend) rather than losing it; any other service error is reported and swallowed, for `reconcile` to repair.
import { createHash } from 'node:crypto';
import { loadConfig } from './config.mjs';
import { base, serviceSend } from './stateservice.mjs';
import { readUses } from './usesfile.mjs';

// The canonical natural key for a job fact, shared by the live sends, `state import` and `reconcile`, so the same fact
// collapses to one event whoever sends it (a live send and a later reconcile of the same fact are one event, not two). The
// `import:` prefix is the historical name of this key space; it marks the key scheme, not the sender.
export const jobKey = (kind, pr, extra) => `import:job.${kind}:${pr}${extra != null && extra !== '' ? `:${extra}` : ''}`;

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
