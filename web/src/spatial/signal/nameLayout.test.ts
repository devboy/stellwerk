import assert from 'node:assert/strict';
import { test } from 'node:test';
import { layNames, type Name } from './nameLayout.ts';

/** Names of modules that all stand at one place of the picture. */
const crowd = (count: number): Name[] =>
  Array.from({ length: count }, (_, weight) => ({
    x: 500,
    y: 300,
    above: 200,
    width: 100,
    height: 20,
    weight,
  }));

test('a few names at one place all stand, none over another', () => {
  const places = layNames(crowd(3), 800, 1000);
  assert.ok(places.every(Boolean));
  const tops = places.map(place => place!.top).sort((a, b) => a - b);
  assert.ok(tops.every((top, index) => !index || top - tops[index - 1]! >= 20));
});

test('where there is no room near their modules, the least important names step out', () => {
  const places = layNames(crowd(20), 800, 1000);
  const stay = places.flatMap((place, weight) => (place ? [weight] : []));
  assert.ok(stay.length < 20 && stay.length > 2);
  assert.ok(Math.min(...stay) > 19 - stay.length - 1, `the weightiest stay, not ${stay}`);
});
