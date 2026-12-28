import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arrowOf, edgeChips, freeStart, stacksOf, type Reachable } from './edgeChips.ts';

const camera = { x: 0, y: 0, scale: 1 },
  stage = {
    content: { x: 0, y: 0, width: 800, height: 600 },
    view: { width: 800, height: 600 },
    covered: { left: 0, right: 0, top: 60, bottom: 50 },
  };
const thing = (x: number, y: number, jack = { x: x + 10, y: y + 10 }): Reachable => ({
  id: 'd',
  name: 'Delay',
  bounds: { x, y, width: 100, height: 80 },
  jacks: [jack],
});
const arrows = (...things: Reachable[]) => edgeChips(things, camera, stage).map(({ edge }) => arrowOf(edge));

test('what is in view needs no chip', () => assert.deepEqual(arrows(thing(100, 100)), []));

test('a thing with its jack out of view is named towards where it lies', () => {
  assert.deepEqual(arrows(thing(300, -200)), ['↑']);
  assert.deepEqual(arrows(thing(900, -200)), ['↗']);
  assert.deepEqual(arrows(thing(-200, 300)), ['←']);
});

test('under the bars counts as out of view', () => assert.deepEqual(arrows(thing(300, 0)), ['↑']));

test('a large thing that is partly in view is named towards the jack that is not', () =>
  assert.deepEqual(arrows(thing(750 - 100, 300, { x: 820, y: 320 })), ['→']));

test('a thing that takes no cable of this kind has no chip', () =>
  assert.deepEqual(arrows({ ...thing(900, 0), jacks: [] }), []));

test('more than two at one edge are counted', () => {
  const chips = edgeChips([thing(300, -200), thing(310, -200), thing(320, -200), thing(900, 300)], camera, stage),
    stacks = stacksOf(chips).map(({ named, more }) => [named.length, more.length]);
  assert.deepEqual(stacks, [
    [2, 1],
    [1, 0],
  ]);
});

test('a place along an edge keeps clear of what stands there', () => {
  const bars = [
    { left: 600, right: 800 },
    { left: 0, right: 450 },
  ];
  assert.equal(freeStart(350, 100, 800, []), 350);
  assert.equal(freeStart(350, 100, 800, bars), 450);
  assert.equal(freeStart(700, 100, 800, bars), 500);
  assert.equal(freeStart(350, 200, 800, bars), null);
});
