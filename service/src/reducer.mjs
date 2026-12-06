// The state a product's object derives from its event log. Pure: (state, event) -> state, no clock, no I/O.
// The object keeps the folded state in memory and in one snapshot row; a change to this file's meaning bumps
// REDUCER_VERSION, and the object then refolds the whole log on its next start (the schema migration).
// v6: the dead work-selection event parallel is removed (the owner's "reuse the proven picker over the store records", 3 Dec;
// R10.1). The next job is picked by the tool's records-reading selector (tool/lib/round.mjs chooseNext/workOf over the stored
// records, with repo access), so the store no longer folds a second, unfed work list: the never-produced kinds work.waiting/
// work.offered/work.taken/merge.refused and the state they fed (waiting/offered/refusals) are gone. notice.arrived and
// notify.done stay — they feed a job's notice_at and notify_done, which the owed and merge-queue views read (tracking). A bump
// refolds the whole log on the object's next start; the removed kinds were never produced, so the refold's meaning is unchanged.
// v7: a job's block ends when a job of each module it names merges after the block was recorded — the rule the GitHub path
// keeps (tool/lib/round.mjs blockOf; build text 5 §5). Before v7 a block ended only on job.unblocked, so a job whose blocker
// had merged stayed blocked in the store and its merge was refused (civicsmith, 4 Dec: 12 conversions frozen). The refold
// applies the rule to the whole log, so blocks whose blockers have already merged end at once.
// v8: the shared job lifecycle facts (job.opened, job.merged, job.closed) carry only their canonical body — job.opened {pr,
// module}, job.merged/closed {pr} — so the live mirror and import/reconcile send a byte-identical body under the shared key
// and the fact collapses to one event instead of 409ing on a divergent body ("Decision: B", 4 Dec 2026; civicsmith had 105
// such conflicts). The divergent, live-only metadata now rides its own separate kinds: job.kind {pr, kind}, job.starter {pr,
// started_by}, job.mergedby {pr, by}. The existing cases keep their defensive reads of the old fields so events already in the
// log still fold to the same state; the refold is clean and deterministic.
export const REDUCER_VERSION = 8;

export const KINDS = new Set([
  'module.declared', 'charter.set', 'stop.set', 'stop.lift', 'scope.widen', 'slots.set', 'owner.words',
  'plan.set', 'plan.advance',
  'job.opened', 'job.kind', 'job.starter', 'job.mergedby', 'job.session', 'job.tests', 'job.blocked', 'job.unblocked', 'job.merged', 'job.closed',
  'tranche.dropped',
  'notice.arrived', 'notify.done',
  'session.created', 'session.archived', 'record.put', 'hook.post_tool_use',
]);

export const initial = () => ({
  v: REDUCER_VERSION, seq: 0, last_at: null,
  modules: {}, jobs: {}, sessions: {},
  charter: null, charter_log: [], scope_log: [], stop: null, slots: null, words: [], records: {},
  plan: null,
  hooks: { seen: 0, unknown: 0 },
});

// A job's block holds until a job of each module it names merges after the block was recorded (build text 5 §5; the GitHub
// path's blockOf). Called on each merge: the merged module is struck from every open job's block recorded before it, and a
// block with nothing left to wait for ends.
function endBlocks(s, module, at) {
  for (const o of Object.values(s.jobs)) {
    if (o.state !== 'open' || !o.blocked || !(Date.parse(at) > Date.parse(o.blocked.at))) continue;
    const by = [].concat(o.blocked.by);
    if (!by.includes(module)) continue;
    const done = new Set([...(o.blocked.ended || []), module]);
    if (by.every((m) => done.has(m))) o.blocked = null;
    else o.blocked.ended = [...done];
  }
}

// The gating kinds a charter and a purpose share (no new gating kind is added; a human purpose maps onto one of these).
const CHARTER_KINDS = ['first-n', 'conversions-only', 'ordinary'];

const req = (cond, msg) => { if (!cond) throw new Error(msg); };

// Validation that does not need the state; the object answers 400 on a throw, before anything is written.
export function validate(kind, b) {
  req(KINDS.has(kind), `no event kind ${kind}`);
  req(b && typeof b === 'object' && !Array.isArray(b), 'the body must be a JSON object');
  switch (kind) {
    case 'module.declared': req(Array.isArray(b.modules) && b.modules.every((m) => typeof m.name === 'string'), 'modules: [{name, order, uses}]'); break;
    case 'charter.set': req(typeof b.words === 'string' && CHARTER_KINDS.includes(b.kind), 'charter: {words, kind: first-n|conversions-only|ordinary}'); break;
    case 'plan.set': req(Array.isArray(b.purposes) && b.purposes.every((p) => p && typeof p.name === 'string' && CHARTER_KINDS.includes(p.kind)), 'plan.set: {purposes: [{kind, name, focus?, condition?, n?}], current?}'); break;
    case 'plan.advance': break; // no required fields; an optional `to` (a whole number) names the index to move to
    case 'tranche.dropped': req(typeof b.tranche === 'string' && b.tranche, 'tranche.dropped: {tranche}'); break;
    case 'job.opened': req(b.pr != null && typeof b.module === 'string', 'job.opened: {pr, module}'); break;
    case 'job.kind': req(b.pr != null && typeof b.kind === 'string', 'job.kind: {pr, kind}'); break;
    case 'job.starter': req(b.pr != null, 'job.starter: {pr, started_by}'); break;
    case 'job.mergedby': req(b.pr != null, 'job.mergedby: {pr, by}'); break;
    case 'job.tests': req(b.pr != null && typeof b.passed === 'boolean', 'job.tests: {pr, passed}'); req(b.cause == null || ['own-instability', 'provider', 'held-flaw', 'unknown'].includes(b.cause), 'job.tests cause: own-instability|provider|held-flaw|unknown'); break;
    case 'record.put': req(typeof b.key === 'string', 'record.put: {key, data}'); break;
    case 'owner.words': req(typeof b.text === 'string', 'owner.words: {text}'); break;
    default:
  }
}

const job = (s, pr) => s.jobs[String(pr)];

// A job's opening time as known: exact, or only an upper bound ("no later than") with an optional lower bound.
const openedOf = (b, at) => ({ at, bound: b.bound === 'no-later-than' ? 'no-later-than' : 'exact', after: b.opened_after || null });

// Derive the gating charter from a purpose and log it. The build plan drives the charter — gating (next, the merge gate) reads
// the charter unchanged — so a purpose's name is the charter's words and its kind/n the charter's. The default purpose (plan
// exhausted) is an ordinary purpose named "default".
const charterFromPurpose = (s, p, { at, by, notices = 'hold', source = null }) => {
  s.charter = { words: p.name, kind: p.kind, n: p.n ?? null, notices, by, at, source };
  s.charter_log.push({ at, kind: p.kind, words: p.name, by });
};

export function apply(s, ev) {
  const { kind, at, body: b } = ev;
  s.seq = ev.seq;
  s.last_at = at;
  switch (kind) {
    case 'module.declared':
      // Merge, not replace: a full declaration (import/reconcile) carries order, uses and converted; a partial one — a push's
      // live uses refresh — carries only name and uses, and must not reset the order or converted state already known.
      for (const m of b.modules) {
        const prev = s.modules[m.name] || {};
        s.modules[m.name] = {
          order: 'order' in m ? (m.order ?? null) : (prev.order ?? null),
          uses: 'uses' in m ? (m.uses || []) : (prev.uses ?? []),
          converted: 'converted' in m ? !!m.converted : !!prev.converted,
          ...(prev.converted_at ? { converted_at: prev.converted_at } : {}),
        };
      }
      break;
    case 'charter.set':
      s.charter = { words: b.words, kind: b.kind, n: b.n ?? null, notices: b.notices || 'hold', by: b.by || ev.actor, at, source: b.source || null };
      s.charter_log.push({ at, kind: b.kind, words: b.words, by: s.charter.by });
      break;
    case 'stop.set': s.stop = { words: b.words || '', at, by: b.by || ev.actor }; break;
    case 'stop.lift': s.stop = null; break;
    case 'scope.widen': s.scope_log.push({ at, by: b.by || ev.actor, words: b.words || '', modules: b.modules || null, what: b.what || '' }); break;
    case 'slots.set': s.slots = { number: Number(b.number), words: b.words || '', at }; break;
    case 'owner.words': s.words.push({ at, text: b.text, marked: /^(Decision|Instruction):/.test(b.text), where: b.where || '' }); break;
    case 'plan.set': {
      s.plan = { purposes: b.purposes, current: Number.isInteger(b.current) ? b.current : 0, at, by: b.by || ev.actor };
      const p = s.plan.purposes[s.plan.current];
      if (p) charterFromPurpose(s, p, { at, by: s.plan.by, notices: b.notices || 'hold' });
      break;
    }
    case 'plan.advance': {
      if (s.plan) {
        const len = s.plan.purposes.length;
        // Recompute current := f(current), NOT a latest-wins fold: a bare advance moves current ON BY ONE from where it stands,
        // so two SEPARATE advance events step 0->1->2 rather than collapsing to one (finding (c)). Each advance now folds — the
        // tool gives it a fresh per-call key (charter.mjs), so a 2nd+ advance is no longer deduped away before it reaches here.
        // A named --to is an absolute recompute (idempotent: the same `to` twice leaves current where it is). Clamp to
        // [0, length] (length means the plan is exhausted).
        s.plan.current = Math.max(0, Math.min(Number.isInteger(b.to) ? b.to : s.plan.current + 1, len));
        const p = s.plan.current < len ? s.plan.purposes[s.plan.current] : { name: 'default', kind: 'ordinary', n: null };
        charterFromPurpose(s, p, { at, by: b.by || ev.actor, notices: b.notices || 'hold' });
      }
      break;
    }
    case 'job.opened': {
      s.jobs[String(b.pr)] = {
        pr: b.pr, module: b.module, kind: b.kind || 'ordinary', state: 'open', session: b.session || null,
        started_by: b.started_by || null, opened: openedOf(b, at), tests: [], notice_at: null, blocked: null,
        merged_at: null, closed_at: null, merged_by: null, notify_done: false, label: b.label || null,
      };
      break;
    }
    // The live-only metadata that rides its own keys (v8): kind, the starting session and the merging session. The job.opened
    // case above still defaults these from an old-shape body, so an old log folds unchanged; a new job.opened {pr, module}
    // leaves them at their defaults until these events set them, in any order.
    case 'job.kind': { const j = job(s, b.pr); if (j) j.kind = b.kind; break; }
    case 'job.starter': { const j = job(s, b.pr); if (j) j.started_by = b.started_by || null; break; }
    case 'job.mergedby': { const j = job(s, b.pr); if (j) j.merged_by = b.by || null; break; }
    case 'job.session': { const j = job(s, b.pr); if (j) j.session = b.session; break; }
    case 'job.tests': { const j = job(s, b.pr); if (j) j.tests.push({ at, passed: b.passed, count: b.count || null, cause: b.cause || 'unknown' }); break; }
    case 'job.blocked': { const j = job(s, b.pr); if (j) j.blocked = { by: b.by, why: b.why || '', at }; break; }
    case 'job.unblocked': { const j = job(s, b.pr); if (j) j.blocked = null; break; }
    case 'job.merged': {
      const j = job(s, b.pr);
      // merged_by is order-independent (v8): a new job.merged {pr} carries no `by`, so it falls back to a merged_by a
      // job.mergedby already set, else the event's actor — and it never overwrites an already-set value with null. An old
      // job.merged {pr, by} still folds by its own `by`.
      if (j) { j.state = 'merged'; j.merged_at = at; j.merged_by = b.by || j.merged_by || ev.actor; j.merge_bound = b.bound || 'exact'; }
      if (j && j.kind === 'conversion' && s.modules[j.module]) { s.modules[j.module].converted = true; s.modules[j.module].converted_at = at; }
      if (j) endBlocks(s, j.module, at);
      break;
    }
    case 'job.closed': { const j = job(s, b.pr); if (j) { j.state = 'closed'; j.closed_at = at; j.close_bound = b.bound || 'exact'; } break; }
    case 'tranche.dropped': {
      // A dropped tranche reverts its modules' code to main's, so a conversion merged in that tranche no longer stands. Mirror
      // the GitHub path (drop/converted fix #44, round.mjs hasConverted): after a drop, a module is converted only where its
      // conversion merged SINCE the drop. converted_at is the merge time the reducer recorded (the object stamps live events in
      // time order), so comparing it to this event's `at` is a time compare; a module converted at or before the drop reverts to
      // not-converted until a later job.merged re-sets it. The drop never held on the service path before (the live mirror sent
      // no drop event), leaving the store wrong until a reconcile/import — this closes that (register R7.1).
      for (const m of Object.values(s.modules)) {
        if (!(m.converted_at && m.converted_at > at)) { m.converted = false; delete m.converted_at; }
      }
      break;
    }
    case 'notice.arrived': {
      // A notice reaching an open job makes it run its tests again (standing()/owed "test again"). A notice for a module with no
      // open job is carried by the waiting-work RECORD the tool reads at next-job (round.mjs), not folded into store state.
      for (const j of Object.values(s.jobs).filter((j) => j.state === 'open' && j.module === b.module)) j.notice_at = at;
      break;
    }
    case 'notify.done': { const j = job(s, b.pr); if (j) j.notify_done = true; break; }
    case 'session.created': s.sessions[b.session] = { role: b.role || null, created: at, by: b.by || ev.actor, archived: null, title: b.title || '' }; break;
    case 'session.archived': (s.sessions[b.session] ||= { role: null, created: null, by: null, archived: null }).archived = at; break;
    case 'record.put': s.records[b.key] = { seq: ev.seq, at }; break; // the data itself lives in its own table
    case 'hook.post_tool_use': fromHook(s, ev); break;
    default:
  }
  return s;
}

// A PostToolUse hook's report, read for the harness's own answer. The answer's exact shape for these MCP tools is not in
// the hooks docs (U); this reads the first session id the answer names and treats an answer that says "error" as a refusal.
const SESSION = /session_[A-Za-z0-9]{16,40}/;
function fromHook(s, ev) {
  const b = ev.body;
  s.hooks.seen++;
  const name = String(b.tool_name || '');
  const answer = typeof b.tool_response === 'string' ? b.tool_response : JSON.stringify(b.tool_response ?? '');
  const failed = /"is_error"\s*:\s*true|\berror\b/i.test(answer) && !SESSION.test(answer);
  if (name.endsWith('__create_session')) {
    const id = answer.match(SESSION)?.[0];
    if (id && !failed) s.sessions[id] = { role: b.tool_input?.role || null, created: ev.at, by: b.session_id || null, archived: null, title: b.tool_input?.title || '' };
  } else if (name.endsWith('__archive_session')) {
    const id = b.tool_input?.session_id;
    if (id && !/\b(error|refused|not found)\b/i.test(answer)) (s.sessions[id] ||= { role: null, created: null, by: b.session_id || null, archived: null }).archived = ev.at;
  } else if (!name.endsWith('__send_message')) s.hooks.unknown++;
}

export function fold(events) {
  const s = initial();
  for (const e of events) apply(s, e);
  return s;
}
