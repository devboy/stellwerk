import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { Gear } from '../../generated/contracts.ts';
import { gearFace } from '../../hardware/gearFace.ts';
import { backJacks, jackAt } from './backJacks.ts';

const gear: Gear = JSON.parse(
  readFileSync(new URL('../../../../data/gear/elektron/octatrack-mkii/gear.json', import.meta.url), 'utf8'),
);
const width = gear.body.widthMm,
  face = gearFace(gear, 'raised');

test('every jack of a folded-up back stands straight above its real place', () => {
  const jacks = backJacks(face, width, 'a', [], null);
  // Seen from the listener, the back is turned away: what is left on it is on the right.
  for (const { port, x } of jacks) {
    const real = gear.back.ports.find(({ id }) => id === port.id)!;
    assert.ok(Math.abs(x - (width / 2 - real.xMm)) < 1e-9, port.id);
  }
});

test('a plug that is in shows in its jack, but not the one in the hand', () => {
  const [first] = gear.back.ports,
    cable = {
      id: 'c',
      from: { thing: 'a', port: first!.id },
      to: { thing: 'b', port: 'x' },
      color: '#ff0000',
      loose: { from: false, to: false },
      words: null,
      hint: null,
      joint: '→' as const,
    };
  const at = backJacks(face, width, 'a', [cable], null).find(({ port }) => port.id === first!.id)!;
  assert.deepEqual(at.plug, { cable: 'c', side: 'from', color: '#ff0000' });
  assert.equal(jackAt(backJacks(face, width, 'a', [cable], null), at.x + 1, at.y)!.port.id, first!.id);
  assert.ok(backJacks(face, width, 'a', [cable], 'c').every(({ plug }) => !plug));
  assert.equal(jackAt([at], at.x, at.y + 30), null);
});
