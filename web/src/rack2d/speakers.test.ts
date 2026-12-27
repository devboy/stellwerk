import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SPEAKERS } from '../generated/contracts.ts';
import type { DeskScene } from '../views/desk.ts';
import { speakersShown } from './speakers.ts';

const desk = (into: string, held: boolean, invited: boolean) =>
  ({
    cables: [{ from: { thing: 'rack' }, to: { thing: into } }],
    cableInHand: held ? {} : null,
    invites: ({ thing }: { thing: string }) => invited && thing === SPEAKERS,
  }) as unknown as DeskScene;

test('the flat view shows the speakers while a cable is in one of them', () => {
  assert.ok(speakersShown(desk(SPEAKERS, false, false)));
  assert.ok(!speakersShown(desk('boum', false, false)));
});

test('and while the cable in the hand could go there', () => {
  assert.ok(speakersShown(desk('boum', true, true)));
  assert.ok(!speakersShown(desk('boum', true, false)));
});
