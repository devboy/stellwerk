import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SPEAKERS } from '../generated/contracts.ts';
import { patched } from '../model/testProject.ts';
import type { DeskScene } from '../views/desk.ts';
import { speakersShown } from './speakers.ts';

/** `plugged` is the jack the cable in hand hangs from, `loose` for one with no end in a jack, none for an empty hand. */
const desk = (into: string, plugged?: 'out1' | 'in1' | 'loose') =>
  ({
    atHand: 'rack',
    things: [{ id: 'rack', name: 'Rack', kind: 'rack', project: patched() }],
    cables: into ? [{ id: 'c', from: { thing: 'rack' }, to: { thing: into }, loose: {} }] : [],
    cableInHand: plugged
      ? { plugged: plugged === 'loose' ? null : { thing: 'rack', instance: 'a', port: plugged }, cable: null }
      : null,
  }) as unknown as DeskScene;

test('the flat view shows the speakers while a cable is in one of them', () => {
  assert.ok(speakersShown(desk(SPEAKERS)));
  assert.ok(!speakersShown(desk('')));
});

test('and while the cable in the hand could go there', () => {
  assert.ok(speakersShown(desk('', 'out1')));
  assert.ok(speakersShown(desk('', 'loose')));
  assert.ok(!speakersShown(desk('', 'in1')));
});
