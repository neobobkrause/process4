// The live job-event mirror (admin-tool-design-30nov §2, §9 C; records-store unit 2). As the job commands run, they also
// send the job's lifecycle facts to the state service, so the store stays current between the one-off `state import` (at
// ROOT start) and `reconcile` (after an outage) — today only those two populate the job events. The send is best-effort and
// fail-safe: it NEVER breaks the GitHub flow, which stays the source of truth. Where no state service is configured
// (process4's own repository, or a product still on the GitHub backend) it is a no-op; a service outage spools the event
// (serviceSend) rather than losing it; any other service error is reported and swallowed, for `reconcile` to repair.
import { loadConfig } from './config.mjs';
import { base, serviceSend } from './stateservice.mjs';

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
