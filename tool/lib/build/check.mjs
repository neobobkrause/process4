// The check session (the store and notice design of 14 December 2026, process/research/to-the-rule-14dec/
// design-iteration-3.md, "the design": section 3, "Told", the module with no open job; requirement 25 of
// process/build-management-design.md). A light session, with the product installed, that reads one short starting text: it
// asks the tool for a module whose only work is notices, takes in the newest shared code, runs the related tests once (the
// whole module's for a whole-module notice), and sends the result. A pass deletes the rows it covered, at their counts;
// nothing is recorded and nothing is written in GitHub. A fail marks them "check failed"; the module then needs a job. It asks
// again; when the store answers that none waits, the store deletes its session row and the session ends.
//
// One command for each module (`check-next`), which the session runs again until it says none waits: each run is one
// module's tests, within the time a session can run one thing; a run that stops part-way is taken up again by the next (the
// store gives a session the module it already holds). ARCH's side: `check-text` records the session (POST /session, role
// `check`) and prints its starting text; a dead one is archived with `sessions --archive` (requirement 41), and the rows it
// held wait again.
//
// The take-in and the related tests are takein.mjs's, shared with `p4 test`: a check session has no branch, so it takes the
// shared tip in by reading the commit the store's rows describe and checking the tip out detached.
import { existsSync, readFileSync } from 'node:fs';
import { fetchLine, needConfig } from '../config.mjs';
import { runModules } from '../scope.mjs';
import { storeFor } from '../store.mjs';
import { fail, git } from '../util.mjs';
import { short } from './jobcommon.mjs';
import { relatedScope, takeIn } from './takein.mjs';

const named = (rows) => rows.map(({ provider, item, part, count }) => ({ provider, item, part, count }));

/**
 * check-next --session <name>: one module's check. Asks the store for a module (POST /check/take); none: the session ends.
 * Takes in the newest shared code; runs the related tests once; sends the result (POST /check/result) naming the rows it
 * covered at their counts. Exit 1 where the take-in cannot be made (a merge not yet recorded: tell ARCH, then run again).
 */
export function checkNextCmd(ctx, a = {}) {
  const session = typeof a.session === 'string' && a.session ? a.session : fail('say --session <your name in the store>, as your starting text gives it');
  const st = storeFor(ctx);
  const t = st.post('/check/take', { session });
  if (t.stop) {
    ctx.log(`the owner's stop stands: no module is given; end this session and tell ARCH (the store has deleted its row${t.freed ? `, and the ${t.freed} notice row(s) it held wait again` : ''})`);
    return 0;
  }
  if (!t.module) {
    ctx.log(`none waits${t.yields_to ? ` (${t.yields_to}, earlier in the order, waits for a job: the slot goes to it)` : ''}: end this session, and tell ARCH`);
    return 0;
  }
  const rows = named(t.rows);
  ctx.log(`module: ${t.module}${t.already ? ' (held by this session already)' : ''}, ${rows.length} notice row(s)`);
  const cfg = needConfig(ctx.root);
  const cwd = ctx.root;
  const commit = takeIn(ctx, {
    base: cfg.tranche_branch,
    into: () => {},
    compare: (tip) => { const at = st.get('/settings').commit || fail('the store describes no commit of the shared code yet: it is not filled'); return at === tip ? null : at; },
  });
  if (git(['status', '--porcelain', '--untracked-files=no'], { cwd })) fail('the checkout has changes; a check session changes no code: put it back (git checkout -- .) and run again');
  git(['checkout', '-q', '--detach', commit], { cwd });
  const scope = relatedScope(ctx, st, { module: t.module, rows, at: commit });
  ctx.log(`at ${short(commit)}: ${scope.scope}, because ${scope.why}`);
  const results = runModules(ctx.root, scope, {
    onEnd: (r) => ctx.log(`${r.name}: ${r.ok ? 'passed' : 'FAILED'}${r.check.code !== 0 ? ', check found a disagreement' : ''}; ${r.code === null ? 'no test files' : `${r.passed ?? '?'} passed, ${r.failed ?? '?'} failed`}`),
  });
  const pass = results.every((r) => r.ok);
  const got = st.post('/check/result', { session, module: t.module, pass, rows });
  ctx.log(pass
    ? `passed: ${got.changed} notice row(s) of ${t.module} deleted${got.already ? ' (they were gone already, or told again since)' : ''}`
    : `failed: ${t.module}'s notice row(s) are marked "check failed"; it needs a job, which ARCH hands out`);
  if (!pass) for (const r of results.filter((x) => !x.ok)) ctx.log(`== ${r.name}: the last lines of its output\n${r.check.code !== 0 ? r.check.out : ''}${r.out}`);
  ctx.log('then: run check-next again');
  return 0;
}

const TEXT = new URL('../../../starting_texts/check-session.md', import.meta.url);

/**
 * check-text <n> [--by <ARCH's session>]: ARCH starts check session n. Refused while the owner's stop stands (requirement 26:
 * nothing is handed out). Records it in the store (POST /session, role `check`: it counts within the slots, requirement 8)
 * under the name `check-<n>`, and prints its starting text filled with names and addresses only, as `walk text` fills a
 * walker's.
 */
export function checkTextCmd(ctx, n, a = {}) {
  const k = Number(n);
  if (!Number.isInteger(k) || k < 1) fail('say check-text <n>: the check session\'s number');
  if (!existsSync(TEXT)) fail('starting_texts/check-session.md is not written yet');
  const cfg = needConfig(ctx.root);
  const name = `check-${k}`;
  const st = storeFor(ctx);
  const stop = st.get('/settings').stop;
  if (stop?.stopped) fail(`the owner's stop stands${stop.words ? `: "${stop.words}"` : ''}; no check session is started until it is lifted`);
  st.post('/session', { id: name, role: 'check', ...(typeof a.by === 'string' && a.by ? { by: a.by } : {}) });
  const fill = { '<number>': String(k), '<product>': ctx.slug ?? '', '<name>': name, '<fetch line>': fetchLine(cfg) };
  ctx.log(Object.entries(fill).reduce((t, [x, v]) => t.split(x).join(v), readFileSync(TEXT, 'utf8')));
  return 0;
}

export const commands = {
  'check-next': (ctx, a) => checkNextCmd(ctx, a),
  'check-text': (ctx, a) => checkTextCmd(ctx, a._[0], a),
};
