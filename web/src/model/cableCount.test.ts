import assert from 'node:assert/strict';
import { test } from 'node:test';
import desked from '../../../data/examples/vile-tensor/desk.json' with { type: 'json' };
import begun from '../../../data/examples/vile-tensor/rack.json' with { type: 'json' };
import type { DeskCable, Project } from '../generated/contracts.ts';
import {
  allCablesWords,
  countCables,
  countEverywhere,
  shownCablesWords,
  stepWords,
  TO_THE_DESK,
  heldWords,
} from './cableCount.ts';
import { cablesAt } from './desk/around.ts';
import { deskConnections } from './desk/wiring.ts';

const cables = (...ids: string[]) => ids.map(id => ({ id }));
const rack = { patch: { connections: cables('a', 'b', 'c'), paths: [] } } as unknown as Project;
const desk = cables('x', 'y');

test('the cables of the rack and of the desk are counted apart and named', () => {
  assert.deepEqual(countCables(rack, desk), { rack: 3, desk: 2 });
  assert.equal(allCablesWords(countCables(rack, desk)), '3 in the rack · 2 on the desk');
  assert.equal(allCablesWords(countCables(rack, [])), '3 cables');
});

test('what is shown is counted against the same cables', () => {
  const words = (ids: string[], between = desk) =>
    shownCablesWords(countCables(rack, between, new Set(ids)), countCables(rack, between));
  assert.equal(words(['a', 'b']), '2 of 3 rack cables');
  assert.equal(words(['a', 'b'], []), '2 of 3 cables');
  // A kind of signal reaches onto the desk, and into other racks, which are not counted here.
  assert.equal(words(['a', 'x', 'elsewhere']), '1 of 3 rack cables · 1 of 2 on the desk');
  assert.equal(words([]), 'No cables');
});

test('the patch panel, the patch guide and the saved patches agree on the project a visitor begins with', () => {
  const project = begun as unknown as Project,
    between = desked.cables as unknown as DeskCable[];
  const panel = countCables(project, between);
  const steps = deskConnections(project, {
    atHand: 'rack',
    things: [],
    cables: between.map(cable => ({ ...cable, loose: { from: false, to: false } })),
  });
  const guide = countEverywhere(project, between, new Set(steps.map(({ id }) => id)));
  const saved = countCables(project, cablesAt({ thing: 'rack', cables: between } as never));
  assert.equal(allCablesWords(panel), '129 in the rack · 7 on the desk');
  assert.equal(allCablesWords(guide), allCablesWords(panel));
  // Only the desk's cables with an end in the rack are kept with its patches.
  assert.equal(allCablesWords(saved, TO_THE_DESK), '129 in the rack · 3 to the desk');
});

test('a rack that is to go and a step of the guide are said with their cables', () => {
  assert.equal(`It has ${heldWords(53, { rack: 129, desk: 0 })}.`, 'It has 53 modules and 129 cables.');
  assert.equal(heldWords(53, { rack: 129, desk: 3 }), '53 modules, 129 cables and 3 cables to the desk');
  assert.equal(
    stepWords(0, 136, { rack: 129, desk: 7, others: 0 }),
    'step 1 of 136 cables: 129 in the rack · 7 on the desk',
  );
  assert.equal(stepWords(1, 129, { rack: 129, desk: 0 }), 'step 2 of 129 cables');
});
