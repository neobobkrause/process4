// The records-store selector (design part 3 §3, "Coexistence with today's GitHub shared state"). The shared-state records
// live either in today's GitHub issue comments (state.mjs, the default) or in the Cloudflare state service
// (stateservice.mjs), chosen by the product's config. Both backends are synchronous and keep the same return shapes, so
// the call sites in commands.mjs are unchanged in behaviour whichever is in force.
import { loadConfig } from './config.mjs';
import { create, findIssue, readAll, readRecords, writeRecord } from './state.mjs';
import { serviceCreate, serviceReadRecords, serviceWriteRecord } from './stateservice.mjs';

// The service has no issue; this stands in its place so a call site's `if (!issue)` / `issue ? ...` still reads as "the
// state exists", and the issue argument that readAll/writeRecord take is ignored on the service path.
const SERVICE_ISSUE = { service: true };

export function recordStore(ctx) {
  const cfg = loadConfig(ctx.root);
  const useService = !!(cfg?.state?.url || process.env.P4_STATE_URL);
  if (!useService) {
    // The GitHub backend (today's issue comments): each method delegates to the free state.mjs function. readRecords
    // takes an optional slug so `state read --repository` keeps reading another repository's state.
    return {
      readRecords: (slug = ctx.slug) => readRecords(ctx.gh, slug),
      readAll: (issue) => readAll(ctx.gh, ctx.slug, issue),
      writeRecord: (issue, records, key, data, words) => writeRecord(ctx.gh, ctx.slug, issue, records, key, data, words),
      findIssue: () => findIssue(ctx.gh, ctx.slug),
      create: (keys) => create(ctx.gh, ctx.slug, keys, ctx.log),
    };
  }
  // The service backend. A test may inject the transport as ctx.serviceCall; production leaves it undefined and the
  // client runs its default child process.
  const opt = { call: ctx.serviceCall };
  return {
    readRecords: () => ({ issue: SERVICE_ISSUE, records: serviceReadRecords(cfg, opt).records }),
    readAll: () => serviceReadRecords(cfg, opt).records,
    writeRecord: (issue, records, key, data, words, { did } = {}) => serviceWriteRecord(cfg, key, data, words, { ...opt, prev: records?.[key], did }),
    findIssue: () => SERVICE_ISSUE,
    create: (keys) => ({ issue: SERVICE_ISSUE, records: serviceCreate(cfg, keys, opt) }),
  };
}
