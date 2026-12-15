// The walk commands (stage 5; build text 3, and build text 1b commands 19 to 23). ARCH opens one
// issue for each walk; each walking session writes its one comment there, rewritten in place; ARCH
// reads the issue to place flaws. The tool judges nothing: it opens and closes the issue, writes and
// reads comments, lists the round's candidate areas, and fills a walking session's starting text.
// Walks are unchanged by the store and notice design of 14 December 2026 (section 10): the walk issue stays on GitHub. The
// round is read from the product's store (GET /settings), with the owner's stop (requirement 26), the modules told of a
// change and each module's users. The store's round row holds each walk as { name, clean } only, so `walk open` and `walk
// text`, which need a walk's issue number and its walking sessions, say so and do nothing (a question for PROCESS).
import fs from 'node:fs';
import path from 'node:path';
import { loadConfig, loadModules, needConfig, readAt, requirementsFile } from './config.mjs';
import { storeFor } from './store.mjs';
import { fail } from './util.mjs';

export const WALK_LABEL = 'process4-walk';
const KINDS = new Set(['internal', 'external']);
// Each walking session's comment carries this hidden mark on its first line, so it is rewritten in place.
const sessionMark = (n) => `process4-walk-session: ${n}`;
const markLine = (n) => `<!-- ${sessionMark(n)} -->`;

const posInt = (x, what) => {
  const n = Number(x);
  return Number.isInteger(n) && n > 0 ? n : fail(`name the ${what} by its number`);
};

// The current round, from the product's store (GET /settings: the round row { tranche, number, walks: [{ name, clean }] }), in
// the round record's form, or a failure (ARCH writes it before any walk).
function roundOf(ctx) {
  const r = storeFor(ctx).get('/settings').round;
  if (!r?.tranche) fail('no round yet; ARCH writes it before a walk');
  return { tranche: r.tranche, round: r.number, walks: r.walks ?? [] };
}

// What a walk needs that the store's round row does not hold (a QUESTION for PROCESS: the round row keeps each walk as
// { name, clean } only): said plainly by the commands that need it, before anything is made.
const LACKS = (what) => fail(`${what} needs the walk's issue number, areas and walking sessions (with each copy's name and address), which the store's round row does not hold ({ name, clean } for each walk); not done (a question for PROCESS)`);

// 19. walk open <internal|external>: would open the walk issue and record its number in the round.
export function walkOpen(ctx, kind) {
  if (!KINDS.has(kind)) fail('say walk open internal | external');
  const stop = storeFor(ctx).get('/settings').stop;
  if (stop?.stopped) fail(`the owner's stop stands${stop.words ? `: "${stop.words}"` : ''}; no walk is opened until it is lifted (requirement 26)`);
  roundOf(ctx);
  return LACKS('walk open');
}

// 19. walk close <issue>: closes the walk issue when ARCH has placed every entry.
export function walkClose(ctx, issueArg) {
  const n = posInt(issueArg, 'walk issue');
  ctx.gh.closeIssue(ctx.slug, n);
  ctx.log(`closed walk issue ${n}`);
  return 0;
}

// 20. walk write <issue> --session <n> --from <file>: a walking session's one comment, rewritten in place.
export function walkWrite(ctx, issueArg, a) {
  const n = posInt(issueArg, 'walk issue');
  const session = posInt(a.session, 'walking session');
  if (typeof a.from !== 'string') fail('say --from <file>');
  const text = fs.readFileSync(a.from, 'utf8').replace(/\s+$/, '');
  const body = `${markLine(session)}\n${text}\n`;
  const had = ctx.gh.comments(ctx.slug, n).find((c) => c.body.split('\n')[0].trim() === markLine(session));
  if (had) {
    const r = ctx.gh.editComment(ctx.slug, had.id, body, { allowFail: true });
    if (r !== null) { ctx.log(`rewrote walking session ${session}'s comment on walk issue ${n}`); return 0; }
  }
  ctx.gh.addComment(ctx.slug, n, body);
  ctx.log(`wrote walking session ${session}'s comment on walk issue ${n}`);
  return 0;
}

// 21. walk read <issue> [<flaw>]: prints the issue's comments, or one flaw.
export function walkRead(ctx, issueArg, flaw) {
  const n = posInt(issueArg, 'walk issue');
  const comments = ctx.gh.comments(ctx.slug, n);
  if (flaw) {
    for (const c of comments) {
      const found = flawBlock(c.body, flaw);
      if (found) { ctx.log(found); return 0; }
    }
    fail(`walk issue ${n} has no flaw ${flaw}`);
  }
  if (!comments.length) { ctx.log(`walk issue ${n} has no comments yet`); return 0; }
  ctx.log(comments.map((c) => c.body.replace(/^<!-- process4-walk-session: \d+ -->\n/, '')).join('\n\n---\n\n'));
  return 0;
}

// The lines of one flaw: from its `flaw: <id>` line to the next flaw or observation, or the end.
function flawBlock(body, id) {
  const lines = body.split('\n');
  const start = lines.findIndex((l) => l.trim() === `flaw: ${id}`);
  if (start < 0) return null;
  let end = start + 1;
  while (end < lines.length && !/^(flaw|observation):\s/.test(lines[end].trim())) end++;
  return lines.slice(start, end).join('\n').trim();
}

// 22. walk text <session>: a walking session's starting instructions, filled with names and addresses only.
export function walkText(ctx, sessionArg) {
  posInt(sessionArg, 'walking session');
  needConfig(ctx.root);
  roundOf(ctx);
  return LACKS('walk text');
}

// 23. walk areas: the round's candidate areas, for ARCH to choose from (build text 3, section 2).
export function walkAreas(ctx) {
  const cfg = loadConfig(ctx.root);
  const round = roundOf(ctx);
  const modules = loadModules(ctx.root, cfg);
  const byName = new Map(modules.map((m) => [m.name, m]));
  const st = storeFor(ctx);
  // Changed modules: those of the round's merges (GET /happened), plus those a notice is waiting for (the store's notice rows).
  const changed = new Set(st.get('/happened').merges.filter((g) => g.round === round.round && g.module).map((g) => g.module));
  for (const m of st.get('/modules').modules) if (m.notices.length) changed.add(m.name);
  // Users of a module: the modules whose current uses rows name it (GET /users).
  const users = new Map();
  const usersOf = (name) => { if (!users.has(name)) users.set(name, st.get('/users', { module: name }).users.map((u) => u.module)); return users.get(name); };

  const internal = new Map(); const external = new Map(); // page -> Set of "module (source)"
  const add = (map, page, label) => { if (!page) return; if (!map.has(page)) map.set(page, new Set()); map.get(page).add(label); };
  const areasOf = (name, seen = new Set()) => {
    if (seen.has(name)) return false; seen.add(name);
    const m = byName.get(name); if (!m) return false;
    let found = false;
    // Requirement-text endings.
    const req = readAt(ctx.root, requirementsFile(cfg, name)) || '';
    for (const mt of req.matchAll(/\(screen:\s*([^/)]+?)\s*(?:\/|\))/g)) { add(internal, mt[1].trim(), `${name} (requirement)`); found = true; }
    for (const mt of req.matchAll(/\(journey:\s*(.+?)\s+step\s+\d+\s*\)/g)) { add(external, mt[1].trim(), `${name} (requirement)`); found = true; }
    // Step headers under the module's walk/internal and walk/external folders.
    for (const line of stepHeaders(ctx.root, m)) {
      let mt = line.match(/^follows:\s*screen\s+([^/]+?)\s*\//i);
      if (mt) { add(internal, mt[1].trim(), `${name} (step header)`); found = true; continue; }
      mt = line.match(/^follows:\s*journey\s+([^/]+?)\s*\//i);
      if (mt) { add(external, mt[1].trim(), `${name} (step header)`); found = true; }
    }
    return found;
  };
  for (const name of changed) {
    if (areasOf(name)) continue;
    // Names none: take its users' areas, upward until some are found.
    const up = (n, seen = new Set()) => { for (const u of usersOf(n)) { if (seen.has(u)) continue; seen.add(u); if (!areasOf(u)) up(u, seen); } };
    up(name);
  }
  const print = (title, map) => {
    ctx.log(title);
    if (!map.size) { ctx.log('  (none)'); return; }
    for (const page of [...map.keys()].sort()) ctx.log(`  ${page} <- ${[...map.get(page)].sort().join(', ')}`);
  };
  ctx.log(`candidate areas for ${round.tranche} round ${round.round} (ARCH chooses, adds and removes):`);
  print('internal areas (screen pages):', internal);
  print('external areas (journeys):', external);
  return 0;
}

// The `follows:` header lines of a module's step files, under its tests paths in walk/internal and walk/external.
function stepHeaders(root, m) {
  const out = [];
  for (const base of m.tests || []) {
    for (const sub of ['walk/internal', 'walk/external']) {
      const dir = path.join(root, base, sub);
      let entries = [];
      try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
      for (const e of entries) {
        if (!e.isFile()) continue;
        let head = '';
        try { head = fs.readFileSync(path.join(dir, e.name), 'utf8').split('\n').slice(0, 8).join('\n'); } catch { continue; }
        for (const line of head.split('\n')) if (/^follows:/i.test(line.trim())) out.push(line.trim());
      }
    }
  }
  return out;
}
