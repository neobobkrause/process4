// notice migrate, notice verify, notice export: moving the waiting notices' reasons from the notice comments on GitHub into
// the store, checking the move both ways, and the way back (the owner's decision of 10 Dec 2026; noticestore.mjs for the
// store form). ARCH's, run while no `notify` and no `open --module` runs. They touch waiting-work entries only: an open
// job's block in the earlier form is left as it is and read as it always was until the job ends. The notice comments are
// never emptied: they are the check's other side and the way back.
import { parseBlock } from './github.mjs';
import { NOTICE_MARK, noticeReasons, writeNotice } from './noticecomments.mjs';
import { pointer, readReasons, sendCleared, sendReasons, takesReasons } from './noticestore.mjs';
import { base, serviceView } from './stateservice.mjs';
import { loadConfig } from './config.mjs';
import { recordStore } from './recordstore.mjs';
import { fail } from './util.mjs';

const MODULE = /^[a-z0-9-]+$/;
const isNotice = (w) => w && w.kind === 'notice';
const name = (w) => `the notice from ${w.from} to ${w.module} (pull request ${w.merged})`;

/** --modules a,b as a set, or null where it is not given. */
function chosen(a) {
  if (a.modules === undefined) return null;
  const list = String(a.modules === true ? '' : a.modules).split(/[,\s]+/).filter(Boolean);
  if (!list.length || !list.every((m) => MODULE.test(m))) fail('say --modules <a,b>');
  return new Set(list);
}

function waitingWork(ctx) {
  const store = recordStore(ctx);
  const first = store.readRecords();
  const had = first.records['waiting-work']?.data || {};
  return { store, first, work: Array.isArray(had.work) ? had.work : [] };
}

function needStore(ctx, cfg, what) {
  let takes;
  try { takes = takesReasons(ctx, cfg); } catch (e) { fail(`the store could not be asked (${String(e.message).slice(0, 200)}); ${what}`); }
  if (!takes) fail(`this product's store does not take a notice's reasons (no state service, or one from before them); ${what}`);
}

/**
 * notice migrate [--modules <a,b>]: each waiting notice whose reasons are on GitHub (its entry carries no `store`) has its
 * reasons read as the notice comments hold them (or its entry, in the oldest form), cut or collapsed as they are there, sent
 * to the store as its set, read back and compared; then the waiting-work record is rewritten once, each such entry naming
 * its set. Run again, it sends nothing the store holds and rewrites nothing that is moved.
 */
export function noticeMigrate(ctx, a = {}) {
  const cfg = loadConfig(ctx.root) || {};
  needStore(ctx, cfg, 'nothing is moved');
  const only = chosen(a);
  const { store, first, work } = waitingWork(ctx);
  const mine = work.filter((w) => isNotice(w) && w.store !== true && (!only || only.has(w.module)));
  if (!mine.length) { ctx.log(`notice migrate: no waiting notice${only ? ' of the modules named' : ''} has its reasons on GitHub; nothing to move`); return 0; }
  const comments = new Map();
  const moved = new Map();
  for (const n of [...new Set(mine.map((w) => Number(w.merged)))]) {
    const entries = mine.filter((w) => Number(w.merged) === n);
    const told = entries.map((w) => ({ module: w.module, from: w.from, uses: noticeReasons(ctx.gh, ctx.slug, w, comments) }));
    const sent = sendReasons(ctx, n, told);
    if (!sent.sets) fail(`the store took no set for pull request ${n} (it does not say it takes a notice's reasons); nothing is marked, and the waiting work is as it was`);
    entries.forEach((w, i) => {
      const back = readReasons(ctx, cfg, n, w.from, w.module);
      if (!back.reasons || JSON.stringify(back.reasons) !== JSON.stringify(told[i].uses)) fail(`${name(w)}: the store's set, read back, is not the reasons on GitHub; nothing is marked, and the waiting work is as it was`);
      moved.set(w, pointer(w.from, n, sent.sets.get(`${w.from}:${w.module}`)));
    });
    ctx.log(`pull request ${n}: ${entries.length} waiting notice(s) in the store (${sent.sent.length} set(s) sent now, ${sent.held.length} held already)`);
  }
  // each moved entry rewritten in the record as it stands when it is written (recordstore.mjs update): the others stay
  const to = new Map([...moved].map(([w, p]) => [JSON.stringify(w), { module: w.module, kind: 'notice', ...p }]));
  store.update('waiting-work', (now) => ({ ...now, work: (now.work || []).map((w) => to.get(JSON.stringify(w)) || w) }), { first, did: `sent the reasons of ${moved.size} waiting notice(s) to the store` });
  ctx.log(`notice migrate: ${moved.size} waiting notice(s) now name their reasons in the store; the notice comments are left as they are. Run notice verify.`);
  return 0;
}

/** The notice comments' reasons for an entry; null where the comments hold none for it; { error } where they could not be read. */
function onGitHub(ctx, w, comments) {
  try { return noticeReasons(ctx.gh, ctx.slug, { module: w.module, from: w.from, merged: w.merged }, comments); } catch (e) {
    return /has no reasons for /.test(String(e?.message)) ? null : { error: String(e?.message || e).slice(0, 200) };
  }
}

/**
 * notice verify [--modules <a,b>]: the move's two-way check. Every waiting notice that names its set in the store has a
 * whole set there with the digest its entry names, equal to the notice comments' reasons where the comments hold any for it;
 * and every waiting notice is in the store (one whose reasons are on GitHub only is a difference). Prints each difference;
 * exit 1 on any. With --modules it checks those alone and says the check was partial.
 */
export function noticeVerify(ctx, a = {}) {
  const cfg = loadConfig(ctx.root) || {};
  needStore(ctx, cfg, 'nothing is checked');
  const only = chosen(a);
  const { work } = waitingWork(ctx);
  const mine = work.filter((w) => isNotice(w) && (!only || only.has(w.module)));
  const diffs = [];
  const comments = new Map();
  let same = 0;
  let alone = 0;
  for (const w of mine) {
    if (w.store !== true) { diffs.push(`${name(w)}: its reasons are on GitHub only; run notice migrate`); continue; }
    let back;
    try { back = readReasons(ctx, cfg, w.merged, w.from, w.module); } catch (e) { diffs.push(`${name(w)}: ${String(e.message).slice(0, 200)}`); continue; }
    if (!back.reasons) { diffs.push(`${name(w)}: the store holds no whole set (${back.none ? 'none' : back.retired ? 'retired' : 'not every piece has come'})`); continue; }
    if (back.digest !== w.digest || back.count !== w.reasons) { diffs.push(`${name(w)}: the store's set (${back.count} reason(s), ${back.digest.slice(0, 12)}) is not the one its entry names (${w.reasons}, ${String(w.digest).slice(0, 12)})`); continue; }
    const gh = onGitHub(ctx, w, comments);
    if (gh === null) { alone += 1; continue; }
    if (!Array.isArray(gh)) { diffs.push(`${name(w)}: the comments could not be read (${gh.error})`); continue; }
    if (JSON.stringify(gh) !== JSON.stringify(back.reasons)) { diffs.push(`${name(w)}: the store's ${back.count} reason(s) are not the ${gh.length} its notice comments hold`); continue; }
    same += 1;
  }
  ctx.log(`notice verify: ${mine.length} waiting notice(s)${only ? ` of ${[...only].join(', ')}` : ''}; ${same} the same in the store and on GitHub, ${alone} in the store alone (no notice comment holds them)`);
  for (const d of diffs) ctx.log(`  differs: ${d}`);
  if (only) ctx.log('a check of the modules named alone: only a check of every waiting notice is the clean check');
  if (diffs.length) { ctx.log(`${diffs.length} difference(s)`); return 1; }
  ctx.log('no difference');
  return 0;
}

/**
 * notice export <pr>: the way back for one merged pull request. Each waiting notice of that merge whose reasons are in the
 * store is written back as notice comments on the merged pull request, by the writer notify uses (cut to fit a comment as it
 * cuts), beside the reasons its comments hold for other modules; then the waiting-work record is rewritten once, those
 * entries naming the notice alone, as before the move, and the store retires the sets written back. It covers waiting
 * entries only: an open job's block that names a set in the store is not changed, and where the store form is withdrawn
 * such a block's notice reads as the whole module's tests.
 */
export function noticeExport(ctx, n) {
  const cfg = loadConfig(ctx.root) || {};
  const { store, first, work } = waitingWork(ctx);
  const mine = work.filter((w) => isNotice(w) && w.store === true && Number(w.merged) === n);
  if (!mine.length) { ctx.log(`notice export: no waiting notice of pull request ${n} has its reasons in the store; nothing to write back`); return 0; }
  const sets = new Map();
  for (const w of mine) {
    const back = readReasons(ctx, cfg, n, w.from, w.module);
    if (!back.reasons) fail(`${name(w)}: the store holds no whole set (${back.none ? 'none' : back.retired ? 'retired' : 'not every piece has come'}); nothing is written back`);
    if (back.digest !== w.digest) fail(`${name(w)}: the store's set (${back.count} reason(s), ${back.digest.slice(0, 12)}) is not the one its entry names (${w.reasons}, ${String(w.digest).slice(0, 12)}); nothing is written back; run notify ${n} again`);
    sets.set(w, back.reasons);
  }
  const held = ctx.gh.comments(ctx.slug, n).map((c) => parseBlock(c.body, NOTICE_MARK)?.data).filter(Boolean);
  for (const from of [...new Set(mine.map((w) => w.from))]) {
    // the reasons the notice's comments hold already, each user's in part order, then those written back in their place
    const users = new Map();
    for (const d of held.filter((x) => x.from === from && Number(x.merged) === n).sort((x, y) => x.part - y.part)) {
      for (const [m, rs] of Object.entries(d.users || {})) users.set(m, [...(users.get(m) || []), ...rs]);
    }
    for (const w of mine.filter((x) => x.from === from)) users.set(w.module, sets.get(w));
    const { parts } = writeNotice(ctx.gh, ctx.slug, n, from, [...users]);
    ctx.log(`the notice from ${from} is written on pull request ${n} (${parts} comment(s))`);
  }
  // each entry written back rewritten in the record as it stands when it is written (recordstore.mjs update)
  const back = new Map(mine.map((w) => [JSON.stringify(w), { module: w.module, kind: 'notice', from: w.from, merged: w.merged }]));
  store.update('waiting-work', (now) => ({ ...now, work: (now.work || []).map((w) => back.get(JSON.stringify(w)) || w) }), { first, did: `wrote the notices of pull request ${n} on GitHub` });
  // the sets written back are the store's to keep no longer: it retires those no job carries (a job's are kept until it ends)
  let at = 0;
  try { at = base(cfg).url ? serviceView(cfg, 'notice/reasons', { pr: n }, { call: ctx.serviceCall })?.at_seq ?? 0 : 0; } catch { at = 0; }
  for (const m of [...new Set(mine.map((w) => w.module))]) sendCleared(ctx, m, mine.filter((w) => w.module === m), { by: `export-${n}-${at}`, did: `wrote the notices of pull request ${n} back on GitHub` });
  ctx.log(`notice export: ${mine.length} waiting notice(s) of pull request ${n} name their notice comments again; an open job's block that names a set in the store is not changed`);
  return 0;
}

/**
 * notice orphans [--clear]: the one-off pass of the move to answering notices in the store (process/research/notice-answer-
 * design-12dec.md §3, §6). Lists each reasons set the store holds whole or in part, not retired, that nothing names: no
 * waiting-work entry, no open job carrying it, not answered (GET notice/reasons?all=on, page by page). With --clear, sends
 * `notice.cleared` for each, by module, and the store retires them. Run, as migrate is, while no notify and no open runs.
 */
export function noticeOrphans(ctx, a = {}) {
  const cfg = loadConfig(ctx.root) || {};
  needStore(ctx, cfg, 'nothing is listed');
  const { work } = waitingWork(ctx);
  const named = new Set(work.filter((w) => isNotice(w) && w.store === true).map((w) => `${Number(w.merged)}:${w.from}:${w.module}`));
  const orphans = [];
  let all = 0;
  for (let after; ;) {
    const page = serviceView(cfg, 'notice/reasons', { all: true, after, limit: 2000 }, ctx.serviceCall ? { call: ctx.serviceCall } : {}) || {};
    for (const x of page.sets || []) {
      all += 1;
      if (!x.retired && !x.answered && x.carrier !== 'open' && !named.has(x.key)) orphans.push(x);
    }
    if (!page.next) break;
    after = page.next;
  }
  ctx.log(`notice orphans: ${all} set(s) in the store's index; ${orphans.length} named by nothing (no waiting entry, no open job carrying it, not answered)`);
  for (const x of orphans) ctx.log(`  the reasons from ${x.provider} to ${x.module} (pull request ${x.pr}): ${x.count} reason(s)${x.complete ? '' : ', not every piece come'}${x.carrier !== 'none' ? `, its job ${x.carrier_job} ${x.carrier}` : ''}`);
  if (!a.clear || !orphans.length) return 0;
  for (const m of [...new Set(orphans.map((x) => x.module))]) {
    sendCleared(ctx, m, orphans.filter((x) => x.module === m).map((x) => ({ store: true, from: x.provider, merged: x.pr })), { by: 'orphans', did: 'listed the orphan sets' });
  }
  ctx.log(`notice orphans: the store was told the ${orphans.length} set(s) are cleared; it retires them`);
  return 0;
}
