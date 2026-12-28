import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { Gear, Project, Thing } from '../generated/contracts.ts';
import { layBoard } from '../rack2d/board.ts';
import { layoutRack } from '../rack2d/rackLayout.ts';
import { standingOf } from '../model/desk/layout.ts';
import { thingViews } from './sceneViews.ts';

const device: Gear = JSON.parse(
  readFileSync(new URL('../../../data/gear/roland/tr-8s/gear.json', import.meta.url), 'utf8'),
);
const project: Project = {
  format: 1,
  name: 'One row',
  case: { banks: [], rows: [], placements: [] },
  instances: [],
  definitions: [],
  patch: { paths: [], connections: [] },
} as unknown as Project;
const things: Thing[] = [
  { id: 'rack', rack: 'rack', place: { x: 0, z: 0 } },
  { id: 'drums', gear: device.id, place: { x: 30, z: 0 } },
];

test('a device that is there before the rack is measured leaves the desk unframed until then', () => {
  const gear = new Map([[device.id, device]]),
    racks = new Map([['rack', project]]);
  const views = (footprints: Parameters<typeof standingOf>[2]) =>
    thingViews({
      atHand: 'rack',
      standing: standingOf(things, gear, footprints, () => 'One row'),
      gear,
      racks,
      aimed: null,
      valuesOf: (_, kept) => kept,
    });

  assert.equal(views(new Map()), null);
  const measured = views(new Map([['rack', { size: { width: 450, depth: 300 }, beside: [] }]]))!;
  const { layout } = layBoard(measured, 'rack', false, layoutRack(project));
  assert.ok(layout.content.width > layout.caseBounds.width);
});
