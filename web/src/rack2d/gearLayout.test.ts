import assert from 'node:assert/strict';
import { test } from 'node:test';
import octatrack from '../../../data/gear/elektron/octatrack-mkii/gear.json' with { type: 'json' };
import drumMachine from '../../../data/gear/roland/tr-1000/gear.json' with { type: 'json' };
import type { Gear } from '../generated/contracts.ts';
import { gearPorts } from '../hardware/gearFace.ts';
import { gearLayout } from './gearLayout.ts';

const sides = (gear: unknown) => gearLayout(gear as Gear).parts.map(({ side }) => side);

test('only the sides of a device that carry something are laid out flat, so every jack still is', () => {
  // The left and right of this one have nothing but vents.
  assert.deepEqual(sides(drumMachine), ['raised', 'top', 'front']);
  assert.deepEqual(sides(octatrack).slice(0, 2), ['raised', 'top']);
  for (const gear of [drumMachine, octatrack] as unknown as Gear[]) {
    const laid = gearLayout(gear).parts.flatMap(({ definition }) => definition.ports.map(({ id }) => id));
    assert.deepEqual(
      laid.sort(),
      gearPorts(gear)
        .map(({ id }) => id)
        .sort(),
    );
  }
});
