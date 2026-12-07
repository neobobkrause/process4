// The outage spool, now only drained (build-plan redesign decision 6: a command fails if its fact is not recorded, so in a
// store outage work pauses rather than goes on unrecorded; this replaces the spool). Older tool versions wrote an event the
// state service could not take to a per-product file on the machine ($HOME/.p4-spool-<product>.jsonl) and flushed it on the
// next contact. Nothing new is spooled; each live send (stateservice.mjs serviceSend) first flushes what such a version left
// here, best-effort and oldest first, so no fact already spooled on a machine is lost. An event the service refuses is set
// aside beside it, as before. The service's idempotency keys make the replay safe (an event already taken is a duplicate).
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

// $HOME/.p4-spool-<product>.jsonl, or under P4_SPOOL_DIR where set (the test seam; production uses the home directory, as
// the design names it).
export function spoolPath(product) {
  const dir = process.env.P4_SPOOL_DIR || homedir();
  return join(dir, `.p4-spool-${product}.jsonl`);
}

export function spoolEvent(product, event) {
  const f = spoolPath(product);
  if (process.env.P4_SPOOL_DIR) mkdirSync(process.env.P4_SPOOL_DIR, { recursive: true });
  appendFileSync(f, `${JSON.stringify(event)}\n`);
}

export function readSpool(product) {
  const f = spoolPath(product);
  if (!existsSync(f)) return [];
  return readFileSync(f, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));
}

export function clearSpool(product) {
  const f = spoolPath(product);
  if (existsSync(f)) rmSync(f);
}

// Rewrites the spool to hold only the events from index i onward (those not yet sent); clears it when all were sent.
function keepFrom(product, events, i) {
  if (i >= events.length) { clearSpool(product); return; }
  writeFileSync(spoolPath(product), events.slice(i).map((e) => `${JSON.stringify(e)}\n`).join(''));
}

// Where an event the service refused (it answered, and said no) is kept: beside the spool, with the service's words, for
// reconcile and PROCESS to see. Never sent again on its own.
export const refusedPath = (product) => spoolPath(product).replace(/\.jsonl$/, '.refused.jsonl');

// Sends each spooled event, oldest first, through `send(event)`. An outage stops it, leaving that event and the rest in the
// spool for the next try; an event the service refuses is moved to the refused file, said on stderr, and the flush goes on
// — one refused event at the head used to hold every later one, the stop and round records among them, for good (the second
// audit of 7 Dec, finding 6). Returns how many were flushed. Never throws.
export function flushSpool(product, send) {
  const events = readSpool(product);
  if (!events.length) return 0;
  let i = 0;
  let sent = 0;
  for (; i < events.length; i++) {
    try { send(events[i]); sent += 1; } catch (e) {
      if (e && e.unreachable) break;
      appendFileSync(refusedPath(product), `${JSON.stringify({ event: events[i], refused: String(e?.message || e) })}\n`);
      process.stderr.write(`note: the state service refused a spooled ${events[i]?.kind || 'event'} (${events[i]?.key || ''}): ${String(e?.message || e)}; kept in ${refusedPath(product)}\n`);
    }
  }
  keepFrom(product, events, i);
  return sent;
}
