// A product's shared-state records on the new store (tool/lib/build/records.mjs), against the store on workerd: state read
// and state write with the compare-and-swap a hand write relies on, and the records the design moved to the store's cells.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { failure, product, startStore } from './build-records-helpers.mjs';
import { stateRead, stateWrite } from '../lib/build/records.mjs';

let s;
before(async () => { s = await startStore(); });
after(() => s.stop());

const file = (v) => { const f = join(mkdtempSync(join(tmpdir(), 'p4-rec-')), 'r.json'); writeFileSync(f, typeof v === 'string' ? v : JSON.stringify(v)); return f; };

test('civicsmith 10 Dec (record-cas): a write made from a copy the record has moved past is refused; read again, it is taken', async () => {
  const p = await product(s);
  stateWrite(p.ctx, 'handover-arch', { from: file('{"role":"arch","generation":1}\nfirst words') });
  stateRead(p.ctx, ['handover-arch'], {});
  assert.match(p.out.join('\n'), /"generation": 1[\s\S]*first words/);
  // another writer (another session) changes the record after this machine read it
  await s.post(p.name, '/records', { key: 'handover-arch', data: { data: { role: 'arch', generation: 2 }, words: 'theirs' } });
  const why = failure(() => stateWrite(p.ctx, 'handover-arch', { from: file({ role: 'arch', generation: 3 }) }));
  assert.match(why, /changed since you read it/);
  assert.equal((await s.get(p.name, '/records', { key: 'handover-arch' })).data.words, 'theirs', 'nothing written');
  stateRead(p.ctx, ['handover-arch'], {});
  stateWrite(p.ctx, 'handover-arch', { from: file({ role: 'arch', generation: 3 }) });
  assert.equal((await s.get(p.name, '/records', { key: 'handover-arch' })).data.data.generation, 3);
});

test('R26: the stop record is the store\'s stop: written by state write stop, read back by state read stop, lifted the same way', async () => {
  const p = await product(s);
  stateWrite(p.ctx, 'stop', { from: file({ stopped: true, words: 'Instruction: stop development.' }) });
  assert.equal((await s.get(p.name, '/settings')).stop.stopped, true);
  assert.equal((await s.get(p.name, '/plan')).hand_out.length, 0);
  stateRead(p.ctx, ['stop'], {});
  assert.match(p.out.join('\n'), /"stopped": true[\s\S]*Instruction: stop development/);
  stateWrite(p.ctx, 'stop', { from: file({ stopped: false, words: 'Instruction: lift the stop.' }) });
  assert.equal((await s.get(p.name, '/settings')).stop.stopped, false);
});

test('R27, R8: a scheduled-stop note and a slot-number note go to the store\'s cells; the scheduled stop reads back as its note and is cleared by writing the notes without it', async () => {
  const p = await product(s);
  const held = { kind: 'held-merge', pr: 5, written: '2026-12-15T10:00Z' };
  stateWrite(p.ctx, 'standing-notes', { from: file({ notes: [held, { kind: 'stop-after-round', round: 1, words: 'stop after round 1', written: '2026-12-15T10:00Z' }, { kind: 'slot-number', number: 3, written: '2026-12-15T10:00Z' }] }) });
  const st = await s.get(p.name, '/settings');
  assert.deepEqual(st.scheduled, { at: 'round', words: 'stop after round 1' });
  assert.equal(st.slots, 3);
  assert.deepEqual((await s.get(p.name, '/records', { key: 'standing-notes' })).data.data.notes, [held], 'the record keeps the other notes only');
  stateRead(p.ctx, ['standing-notes'], {});
  assert.match(p.out.join('\n'), /stop-after-round/);
  stateWrite(p.ctx, 'standing-notes', { from: file({ notes: [held] }) });
  assert.equal((await s.get(p.name, '/settings')).scheduled, null, "the owner's clear: the notes without it");
});

test('design section 7 (the waiting-work record removed), audit 51, 59: it is refused as any record of no name is, with no refusal of its own; state read --repository and state write --create get none either', async () => {
  const p = await product(s);
  assert.equal(failure(() => stateWrite(p.ctx, 'waiting-work', { from: file({ work: [] }) })), 'no record is named waiting-work');
  assert.equal(failure(() => stateRead(p.ctx, ['waiting-work'], {})), 'no record is named waiting-work');
  assert.equal(failure(() => stateWrite(p.ctx, undefined, { create: true })), 'no record is named undefined');
  assert.equal(stateRead(p.ctx, ['stop'], { repository: 'o/other' }), 0, 'the product\'s own store is read');
});

test('design part 6 section 5: a second live session for a lane is refused, on the store as on the issue', async () => {
  const p = await product(s);
  stateWrite(p.ctx, 'lanes', { from: file({ lanes: [{ name: 'ux', live: true, session: 's1' }] }) });
  stateRead(p.ctx, ['lanes'], {});
  assert.match(failure(() => stateWrite(p.ctx, 'lanes', { from: file({ lanes: [{ name: 'ux', live: true, session: 's2' }] }) })), /second live session is refused/);
});

test('build text 5: state write round sets the round row and, with a scope, the requirement rows read from the shared tip', async () => {
  const p = await product(s);
  stateWrite(p.ctx, 'round', { from: file({ tranche: 't1', round: 2, scope: { tranche: 't1', holds: ['dates'] } }) });
  const st = await s.get(p.name, '/settings');
  assert.equal(st.round.number, 2);
  assert.deepEqual((await s.get(p.name, '/module', { name: 'orders' })).requirements, [], 'orders R2 is outside the scope');
  stateWrite(p.ctx, 'round', { from: file({ tranche: 't1', round: 2, scope: null }) });
  assert.deepEqual((await s.get(p.name, '/module', { name: 'orders' })).requirements, ['R2'], 'no scope: every unmet requirement');
});

test('build text 5, section 3: a module-first note carries the count of merges it was written at, and ends when the module\'s own job merges after it', async () => {
  const { pushShared } = await import('./build-records-helpers.mjs');
  const p = await product(s);
  const note = { kind: 'module-first', module: 'orders', written: '2026-12-15T10:00Z' };
  stateWrite(p.ctx, 'standing-notes', { from: file({ notes: [note] }) });
  const kept = (await s.get(p.name, '/records', { key: 'standing-notes' })).data.data.notes;
  assert.deepEqual(kept, [{ ...note, count: 0 }], 'stamped with the store\'s count of merges');
  // another module's merge does not end it; orders' own job's merge does
  stateRead(p.ctx, ['standing-notes'], {});
  stateWrite(p.ctx, 'standing-notes', { from: file({ notes: kept }) });
  assert.equal((await s.get(p.name, '/records', { key: 'standing-notes' })).data.data.notes.length, 1);
  await s.post(p.name, '/job/open', { pr: '9', module: 'orders', kind: 'ordinary' });
  const sha = pushShared(p.root, { 'src/orders/index.mjs': 'export const o = 2;\n' }, 'Merge pull request #9 from o/job/orders.1');
  await s.post(p.name, '/merge', { commit: sha, compared: p.tip, pr: '9', changed: [], rows: [], modules: { put: [], gone: [] }, requirements: [] });
  stateRead(p.ctx, ['standing-notes'], {});
  stateWrite(p.ctx, 'standing-notes', { from: file({ notes: kept }) });
  assert.deepEqual((await s.get(p.name, '/records', { key: 'standing-notes' })).data.data.notes, [], 'ended by the merge, left out');
});

test('build text 5, section 3: a full-external-walk note ends when the store\'s round holds an external walk\'s record that is full and has its outcome; state write round keeps each walk\'s record whole', async () => {
  const p = await product(s);
  const note = { kind: 'full-external-walk', written: '2026-12-15T10:00Z' };
  stateWrite(p.ctx, 'standing-notes', { from: file({ notes: [note] }) });
  assert.equal((await s.get(p.name, '/records', { key: 'standing-notes' })).data.data.notes.length, 1);
  const walk = { kind: 'external', issue: 9, full: true, outcome: 'without flaws', areas: ['Buy a thing'], sessions: [{ number: 1, session: 'w', live: false, copy: null }] };
  stateWrite(p.ctx, 'round', { from: file({ tranche: 't1', round: 1, walks: [walk] }) });
  assert.deepEqual((await s.get(p.name, '/settings')).round.walks, [walk], 'audit 3: "without flaws" is held once, in the outcome');
  stateRead(p.ctx, ['standing-notes'], {});
  stateWrite(p.ctx, 'standing-notes', { from: file({ notes: [note] }) });
  assert.deepEqual((await s.get(p.name, '/records', { key: 'standing-notes' })).data.data.notes, []);
});

test('audit 52, 57, R33 ("ordered by counts, not times"): the newest slot-number note is the last in the record\'s list, whatever its written time says', async () => {
  const p = await product(s);
  stateWrite(p.ctx, 'standing-notes', { from: file({ notes: [{ kind: 'slot-number', number: 5, written: '2026-12-15T12:00Z' }, { kind: 'slot-number', number: 2, written: '2026-12-15T09:00Z' }] }) });
  assert.equal((await s.get(p.name, '/settings')).slots, 2);
});

test('audit 36, design section 2 records ("a lane\'s handover when the lane ends"): the write of the lanes record that marks a lane ended deletes its handover, as does one that removes the lane; a lane whose session is only not live keeps it', async () => {
  const p = await product(s);
  for (const k of ['ux', 'api', 'docs']) stateWrite(p.ctx, `handover-lane-${k}`, { from: file({ role: 'lane', generation: 1 }) });
  stateWrite(p.ctx, 'lanes', { from: file({ lanes: [{ name: 'ux', session: 's1', live: true }, { name: 'api', session: 's2', live: true }, { name: 'docs', session: 's3', live: true }] }) });
  stateRead(p.ctx, ['lanes'], {});
  stateWrite(p.ctx, 'lanes', { from: file({ lanes: [{ name: 'ux', session: 's1', live: false, ended: 'ARCH: its area needs no further design' }, { name: 'api', session: 's2', live: false }] }) });
  const keys = Object.keys(await s.get(p.name, '/records'));
  assert.ok(!keys.includes('handover-lane-ux'), 'the lane marked ended: its handover is deleted');
  assert.ok(!keys.includes('handover-lane-docs'), 'the lane removed from the record: its handover is deleted too');
  assert.ok(keys.includes('handover-lane-api'), 'a lane whose session is not live, not ended, keeps its handover');
  assert.match(p.out.join('\n'), /lane ux has ended: its handover is deleted/);
});

test('audit 92, R27, coordinator.md ("record that purpose\'s name in the note"): a stop-after-purpose note carries the purpose it names to the store\'s scheduled stop, and reads back with it', async () => {
  const p = await product(s);
  stateWrite(p.ctx, 'standing-notes', { from: file({ notes: [{ kind: 'stop-after-purpose', purpose: 'all work', words: 'Instruction: stop at the end of all work' }] }) });
  assert.deepEqual((await s.get(p.name, '/settings')).scheduled, { at: 'purpose', words: 'Instruction: stop at the end of all work', purpose: 'all work' });
  stateRead(p.ctx, ['standing-notes'], {});
  assert.match(p.out.join('\n'), /"purpose": "all work"/);
});
