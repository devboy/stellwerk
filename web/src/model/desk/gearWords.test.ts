import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Gear } from '../../generated/contracts.ts';
import { byMaker, soughtGear } from './gearWords.ts';

const device = (manufacturer: string, model: string, kind: Gear['kind'] = []) =>
  ({ id: model, manufacturer, model, description: 'A box', kind }) as unknown as Gear;
const gear = [
  device('Roland', 'TR-8S', ['drum-machine']),
  device('Elektron', 'Syntakt', ['drum-machine', 'synth']),
  device('Elektron', 'Digitakt II', ['sampler']),
];

test('gear is found by maker, name and kind, every word of it', () => {
  const found = (sought: string) => soughtGear(gear, sought).map(({ model }) => model);
  assert.deepEqual(found('drum machine'), ['TR-8S', 'Syntakt']);
  assert.deepEqual(found('elektron drum'), ['Syntakt']);
  assert.deepEqual(found('digi'), ['Digitakt II']);
  assert.deepEqual(found('tr8'), ['TR-8S']);
});

test('makers and their devices stand in the order of the alphabet', () => {
  assert.deepEqual(
    byMaker(gear).map(([maker, devices]) => [maker, devices.map(({ model }) => model)]),
    [
      ['Elektron', ['Digitakt II', 'Syntakt']],
      ['Roland', ['TR-8S']],
    ],
  );
});
