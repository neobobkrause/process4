// Stage C supporting records — the owner's direction kept in the store: the tranche charter (A1) and his words captured
// exactly (A4). Both are store concepts (not among the eight GitHub records), so these commands need the service backend and
// fail plainly against GitHub, as the reports do. Each write goes through the spool-aware serviceSend, so a service outage
// holds the write (flushed on the next contact) rather than losing it. The idempotency key is a content hash, so an
// identical re-send collapses to a duplicate while a change makes a fresh event. The brief, plan and anomalies reports
// already render both. Every service call goes through the injectable transport (ctx.serviceCall).
import { createHash } from 'node:crypto';
import { loadConfig } from './config.mjs';
import { base, serviceSend, serviceView } from './stateservice.mjs';
import { fail } from './util.mjs';

const sha256hex = (text) => createHash('sha256').update(text).digest('hex');
const KINDS = ['first-n', 'conversions-only', 'ordinary'];

function serviceCfg(ctx) {
  const cfg = loadConfig(ctx.root) || {};
  const b = base(cfg);
  if (!b.url || !b.product) fail('no state service is configured: name state.url and state.product in process.json, or set P4_STATE_URL and P4_PRODUCT');
  return cfg;
}

const send = (ctx, cfg, event) => serviceSend(cfg, event, { call: ctx.serviceCall });

// charter: print the charter the store holds exactly (from the folded state, which is null when none is set — the /next view
// instead fills a default, so it is not used here), or that none is recorded.
export function charterCmd(ctx) {
  const cfg = serviceCfg(ctx);
  const s = serviceView(cfg, 'state', {}, { call: ctx.serviceCall });
  ctx.log(s.charter ? JSON.stringify(s.charter, null, 2) : 'no charter recorded');
  return 0;
}

// charter set --kind <first-n|conversions-only|ordinary> --words "<...>" [--n <n>]: records the tranche charter (A1). The
// words are the owner's, kept exactly; first-n needs --n (the count the view reads).
export function charterSetCmd(ctx, a) {
  const cfg = serviceCfg(ctx);
  if (!KINDS.includes(a.kind)) fail(`say --kind <${KINDS.join('|')}>`);
  if (typeof a.words !== 'string' || !a.words.trim()) fail('say --words "<the owner\'s words>"');
  const n = a.n != null ? Number(a.n) : undefined;
  if (a.kind === 'first-n' && !(Number.isInteger(n) && n > 0)) fail('charter kind first-n needs --n <count>');
  const body = { kind: a.kind, words: a.words, ...(n != null ? { n } : {}) };
  const r = send(ctx, cfg, { key: `charter.set:${sha256hex(JSON.stringify(body))}`, kind: 'charter.set', body });
  ctx.log(r?.spooled ? 'the service was unreachable; the charter is spooled and will be sent on the next contact'
    : `recorded the charter (${a.kind}${n != null ? ` ${n}` : ''})`);
  return 0;
}

// words "<text>" [--where <x>]: records the owner's words exactly (A4). The service marks them marked (Decision:/Instruction:)
// or conversation. This does not replace the decision record, which stays the authoritative, committed capture; it lets the
// brief show his latest words without a reread.
export function wordsCmd(ctx, a) {
  const cfg = serviceCfg(ctx);
  const text = a._[0];
  if (typeof text !== 'string' || !text.trim()) fail('say the words: p4 words "<text>"');
  const body = { text, ...(typeof a.where === 'string' && a.where ? { where: a.where } : {}) };
  const r = send(ctx, cfg, { key: `owner.words:${sha256hex(JSON.stringify(body))}`, kind: 'owner.words', body });
  const marked = /^(Decision|Instruction):/.test(text);
  ctx.log(r?.spooled ? 'the service was unreachable; the words are spooled and will be sent on the next contact'
    : `recorded the owner's words (${marked ? 'marked' : 'conversation'})`);
  return 0;
}
