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

test('design section 7: the waiting-work record has no home; its writer is told what to use instead', async () => {
  const p = await product(s);
  assert.match(failure(() => stateWrite(p.ctx, 'waiting-work', { from: file({ work: [] }) })), /p4 flaw[\s\S]*--meaning/);
  assert.match(failure(() => stateRead(p.ctx, ['waiting-work'], {})), /waiting-work record is gone/);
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
