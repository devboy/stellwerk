import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { Gear, Project } from '../generated/contracts.ts';
import type { ThingView } from '../views/desk.ts';
import { layBoard } from './board.ts';
import { frame, toScreen } from './camera.ts';
import { PLUS_ROOM_PX, plusAside } from './plusBeside.ts';
import { layoutRack } from './rackLayout.ts';

const gear: Gear = JSON.parse(
  readFileSync(new URL('../../../data/gear/roland/tr-8s/gear.json', import.meta.url), 'utf8'),
);
const project = {
  format: 1,
  name: 'One row',
  case: {
    banks: [{ id: 'bank' }],
    rows: [{ id: 'row', bankId: 'bank', label: 'Row', capacityHp: 84, pitchMm: 133, offsetMm: 0 }],
    placements: [],
  },
  instances: [],
  definitions: [],
  patch: { paths: [], connections: [] },
} as unknown as Project;
/** Half the button, as it is drawn. */
const HALF_PX = 17;

test('with a rack the + stands beside everything, also in a narrow window where the desk is small', () => {
  const place = (x: number) => ({ x, z: 0, turn: 0 }),
    footprint = { size: { width: 400, depth: 300 } };
  // The rack is the rightmost thing, where the + used to land on its case.
  const standing = [
    { kind: 'gear', id: 'drums', gear, place: place(-600), footprint, values: {} },
    { kind: 'rack', id: 'rack', project, place: place(200), footprint },
  ] as unknown as ThingView[];
  const { layout, plus } = layBoard(standing, 'rack', false, layoutRack(project));
  for (const width of [1440, 390]) {
    const view = { width, height: 800 },
      camera = frame(layout.content, view, { left: 0, right: PLUS_ROOM_PX, top: 0, bottom: 0 }),
      middle = toScreen(camera, plus).x + plusAside(plus);
    for (const thing of layout.things!.values())
      assert.ok(middle - HALF_PX > toScreen(camera, { x: thing.x + thing.width, y: 0 }).x, 'the + is over a thing');
    assert.ok(middle + HALF_PX <= width, 'a view of the whole cuts the + off');
  }
});
