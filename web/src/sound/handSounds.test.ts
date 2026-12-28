import assert from 'node:assert/strict';
import test from 'node:test';
import type { DropPlan, ModulesInHand } from '../model/moduleInHand.ts';
import type { Hand } from '../workbench/api.ts';
import { soundBetween, type Audible } from './handSounds.ts';

const patched = [1],
  repatched = [1, 2],
  mounted = [1],
  remounted = [1, 2];
const deskCables: unknown[] = [];
const at = (hand: Hand, connections = patched, placements = mounted, cables = deskCables): Audible => ({
  hand,
  connections,
  deskCables: cables,
  placements,
  pulledOfDesk: false,
});
const empty: Hand = { kind: 'empty' };
const cable = (kind: string) => ({ kind: 'cable', cable: { kind } }) as Hand;
const modules = (...added: unknown[]) =>
  ({ kind: 'modules', modules: { added } as unknown as ModulesInHand, drop: {} as DropPlan }) as Hand;

test('every deliberate step with the hand has its own sound', () => {
  assert.equal(soundBetween(at(empty), at(cable('new'))), 'take');
  assert.equal(soundBetween(at(empty), at(cable('replug'))), 'unplug');
  assert.equal(soundBetween(at(cable('new')), at(empty, repatched)), 'plug');
  assert.equal(soundBetween(at(cable('replug')), at(empty)), 'plug', 'a plug that goes back into its jack');
  assert.equal(
    soundBetween(at(cable('new')), at(cable('new'), repatched)),
    'plug',
    'plugged in with the next cable in the hand',
  );
  assert.equal(
    soundBetween(at(cable('new')), at(empty, patched, mounted, [1])),
    'plug',
    'plugged in between two devices beside a rack',
  );
  const out = { ...at(cable('loose')), pulledOfDesk: true };
  assert.equal(soundBetween(at(empty), out), 'unplug', 'a cable between devices comes out of its jack');
  assert.equal(soundBetween(out, at(empty)), 'plug', 'and goes back into it');
  assert.equal(soundBetween(at(empty), at(modules())), 'lift');
  assert.equal(soundBetween(at(modules()), at(empty, patched, remounted)), 'place');
});

test('nothing sounds without the hand: undo, loading, and aiming are silent', () => {
  assert.equal(soundBetween(at(empty), at(empty, repatched, remounted)), null);
  assert.equal(soundBetween(at(modules()), at(modules())), null);
  assert.equal(soundBetween(at(modules({})), at(empty)), null, 'a module from the library that was never put down');
});
