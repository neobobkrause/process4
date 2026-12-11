// The records-store selector (design part 3 §3, "Coexistence with today's GitHub shared state"). The shared-state records
// live either in today's GitHub issue comments (state.mjs, the default) or in the Cloudflare state service
// (stateservice.mjs), chosen by the product's config. Both backends are synchronous and keep the same return shapes, so
// the call sites in commands.mjs are unchanged in behaviour whichever is in force.
import { loadConfig } from './config.mjs';
import { create, findIssue, readAll, readRecords, writeRecord } from './state.mjs';
import { base as serviceBase, serviceCreate, serviceReadRecords, serviceWriteRecord, versionsTold } from './stateservice.mjs';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fail } from './util.mjs';
import { roleFor } from './pace.mjs';

/** How many times a command makes its change to a record that other writers keep moving, before it fails. */
export const RECORD_TRIES = 5;

// The version of each record last read with `state read`, in a small file beside the pacer's (pace.mjs PACE_FILE), keyed by
// the store, the product, the role, the checkout the command runs in and the record: two sessions sharing one machine (two
// worktrees, or two roles) each keep their own, so one's read never stands for the other's copy. `state write` sends it as the
// write's base, so a hand write made from a copy that is no longer the record is refused, where before it replaced the record
// whole and what others had written since was gone with no sign (civicsmith, 10 Dec). A file that cannot be read or written
// is no memory: no base, as before.
export const READS_FILE = join(tmpdir(), 'p4-record-reads.json');
const readsOf = (file) => { try { const v = JSON.parse(readFileSync(file, 'utf8')); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
const slotOf = (ctx, cfg, key) => { const { url, product } = serviceBase(cfg); return JSON.stringify([url, product, ctx.role ?? roleFor(ctx.root), ctx.root ?? null, key]); };
function noteVersions(ctx, cfg, versions) {
  const file = ctx.readsFile || READS_FILE;
  const all = readsOf(file);
  for (const [key, v] of Object.entries(versions)) all[slotOf(ctx, cfg, key)] = v;
  try { const tmp = `${file}.${process.pid}.tmp`; writeFileSync(tmp, JSON.stringify(all)); renameSync(tmp, file); } catch { /* no memory */ }
}
const versionRead = (ctx, cfg, key) => readsOf(ctx.readsFile || READS_FILE)[slotOf(ctx, cfg, key)] ?? null;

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
      // A change made to one record: read, changed, written, as each command did it here before (no version to check).
      update(key, change, { did, first } = {}) {
        const { issue, records } = first || readRecords(ctx.gh, ctx.slug);
        const data = change(records[key]?.data || {});
        if (data != null) writeRecord(ctx.gh, ctx.slug, issue, records, key, data);
        return { issue, records, data };
      },
      remember() {},
      lastRead: () => null,
      versioned: () => false,
    };
  }
  // The service backend. A test may inject the transport as ctx.serviceCall; production leaves it undefined and the
  // client runs its default child process.
  const opt = { call: ctx.serviceCall };
  return {
    readRecords: () => ({ issue: SERVICE_ISSUE, records: serviceReadRecords(cfg, opt).records }),
    readAll: () => serviceReadRecords(cfg, opt).records,
    writeRecord: (issue, records, key, data, words, { did, base, took } = {}) => serviceWriteRecord(cfg, key, data, words, { ...opt, prev: records?.[key], did, base, took }),
    findIssue: () => SERVICE_ISSUE,
    create: (keys) => ({ issue: SERVICE_ISSUE, records: serviceCreate(cfg, keys, opt) }),
    // A change made to one record that other writers also write (a tool command at the same time, a hand write): `change` is
    // given the record's data and returns the new data (null: nothing to write). It is written with the version read as its
    // base; where the store answers that the record moved on, the record is read again and the same change made to that copy,
    // so no writer's entries are dropped. `change` must therefore be the change itself (add these, take out these), never a
    // copy of the record as the command first read it. `first` is a read the command already made (readRecords' answer), used for the
    // first try. After RECORD_TRIES refusals it fails plainly. Returns the records read last and the data written (or null).
    update(key, change, { did, first } = {}) {
      for (let i = 0; ; i += 1) {
        const { records } = i === 0 && first ? first : serviceReadRecords(cfg, opt);
        const versioned = versionsTold(records);
        const data = change(records[key]?.data || {});
        if (data == null) return { issue: SERVICE_ISSUE, records, data: null };
        try {
          serviceWriteRecord(cfg, key, data, undefined, { ...opt, prev: records[key], did, base: versioned ? records[key]?.seq ?? 0 : null });
          return { issue: SERVICE_ISSUE, records, data };
        } catch (e) {
          if (!e?.conflict) throw e;
          if (i + 1 >= RECORD_TRIES) fail(`${did ? `${did}, but ` : ''}the ${key} record was changed by another writer at each of ${RECORD_TRIES} tries to write it; this command's change to it is not written; run the same command again`);
        }
      }
    },
    // What `state read` printed (each record's version), and what `state write` then names as its base.
    remember: (versions) => noteVersions(ctx, cfg, versions),
    lastRead: (key) => versionRead(ctx, cfg, key),
    versioned: versionsTold,
  };
}

// A scheduled-stop note that has fired, taken out of the standing notes as they stand when they are written (update): a note
// the coordinator wrote since the command read the record stays.
export function dropNote(store, fired) {
  const same = JSON.stringify(fired);
  const keep = (list) => list.filter((n) => JSON.stringify(n) !== same);
  store.update('standing-notes', (nd) => (Array.isArray(nd?.notes) ? { ...nd, notes: keep(nd.notes) } : Array.isArray(nd) ? keep(nd) : null));
}
