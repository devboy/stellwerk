import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { HP_MM, type Gear } from '../generated/contracts.ts';
import { gearFace, gearSides } from './gearFace.ts';

const octatrack = JSON.parse(
  readFileSync(new URL('../../../data/gear/elektron/octatrack-mkii/gear.json', import.meta.url), 'utf8'),
) as Gear;

test('a side is as large as the body makes it, along the slope of the top', () => {
  const sloped: Gear = {
    ...octatrack,
    front: { finish: '', ports: [], controls: [] },
    left: { finish: '', ports: [], controls: [] },
    body: { ...octatrack.body, depthMm: 40, heightMm: 50, frontHeightMm: 20 },
  };
  assert.deepEqual(gearSides(sloped), ['back', 'top', 'front', 'left', 'raised']);
  const height = (side: 'top' | 'front' | 'back' | 'left') => gearFace(sloped, side).panelHeightMm;
  assert.deepEqual([height('top'), height('front'), height('back'), height('left')], [50, 20, 50, 50]);
  assert.equal(Math.round(gearFace(sloped, 'top').hp * HP_MM), 340);
  assert.equal(Math.round(gearFace(sloped, 'left').hp * HP_MM), 40);
  assert.deepEqual(gearSides(octatrack), ['back', 'top', 'raised']);
});

test('the raised back runs from the headphones to the power switch, which then travels the other way', () => {
  const { ports, controls } = gearFace(octatrack, 'raised');
  const fromLeft = [...ports].sort((a, b) => a.xMm - b.xMm).map(({ id }) => id);
  assert.equal(fromLeft[0], 'headphones');
  assert.equal(fromLeft.at(-1), 'usb');
  const power = controls.find(({ id }) => id === 'power')!;
  assert.equal(power.axis, undefined);
  assert.equal(power.angleDeg, -90);
});
