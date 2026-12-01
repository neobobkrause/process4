// The outage spool (design part 3 §3, "Coexistence"): when the state service cannot be reached, an event bound for it is
// written to a per-product file on this machine instead of being lost, and flushed to the service on the next contact. So
// work goes on during an outage ("GitHub acts go on, events spool to $HOME/.p4-spool-<product>.jsonl, flushed on return").
// It covers the live write path (records now, operational events later); the deliberate migration commands (import,
// reconcile) send directly and fail loudly instead, so they can simply be re-run. The spool is this machine's own, one
// file per product, and its order is the order events were spooled — which the service's idempotency keys make safe to
// replay (an event the service already took is a harmless duplicate).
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

// Sends each spooled event, oldest first, through `send(event)`; stops at the first that will not go through (an outage, or
// any error), leaving it and the rest in the spool for the next try. Returns how many were flushed. Never throws.
export function flushSpool(product, send) {
  const events = readSpool(product);
  if (!events.length) return 0;
  let i = 0;
  for (; i < events.length; i++) {
    try { send(events[i]); } catch { break; }
  }
  keepFrom(product, events, i);
  return i;
}
