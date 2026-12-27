import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import type { Definition, Gear, Project } from '../../generated/contracts.ts';
import { scoped } from '../../model/desk/ends.ts';
import { layoutRack } from '../../rack2d/rackLayout.ts';
import type { DeskScene, ThingView } from '../../views/desk.ts';
import { planFlat } from './flatPlan.ts';
import { flatStage } from './flatStage.ts';

const data = (path: string) => JSON.parse(readFileSync(new URL(`../../../../data/${path}`, import.meta.url), 'utf8'));
const stored: Project = data('examples/night-shift/rack.json');
const project: Project = {
  ...stored,
  definitions: [...new Set(stored.instances.map(({ definitionId }) => definitionId))].map(
    id => data(`library/${id}/module.json`) as Definition,
  ),
};
const boum: Gear = data('gear/oto/boum/gear.json');
const view = { camera: { x: 0, y: 0, scale: 1 }, size: { width: 1440, height: 900 } };

const thing = (id: string, x: number, width: number, depth: number) => ({
  id,
  name: id,
  place: { x, z: 0 },
  footprint: { size: { width, depth }, beside: [] },
});
const things: ThingView[] = [
  { ...thing('rack', 0, 540, 300), kind: 'rack', rack: 'rack', project },
  { ...thing('second', -700, 540, 300), kind: 'rack', rack: 'second', project },
  { ...thing('boum', 500, boum.body.widthMm, boum.body.depthMm), kind: 'gear', gear: boum, values: {} },
];
const desk = {
  things,
  atHand: 'rack',
  cables: [
    {
      id: 'between',
      color: '#fff',
      from: { thing: 'rack', instance: 'pam', port: 'out1' },
      to: { thing: 'second', instance: 'metro', port: 'clockIn' },
      loose: { from: false, to: false },
    },
  ],
  cableInHand: null,
} as unknown as DeskScene;

test('a rack without a desk is drawn as its own layout has it', () => {
  const plan = planFlat(project, view);
  assert.deepEqual(plan.modules, layoutRack(project).modules);
  assert.equal(plan.cables.size, project.patch.connections.length);
});

test('everything the flat view draws of a desk has its place, under the ids the room knows it by', () => {
  const plan = planFlat(project, view, desk),
    alone = layoutRack(project);
  for (const id of alone.modules.keys()) {
    assert.ok(plan.modules.has(id), id);
    assert.ok(plan.modules.has(scoped('second', id)), scoped('second', id));
  }
  const device = plan.modules.get('boum')!;
  assert.equal(device.width, boum.body.widthMm);
  assert.equal([...plan.modules.keys()].filter(id => id.startsWith('boum')).length, 1);
  assert.ok(plan.cables.has('between'));
  assert.ok(plan.cables.has(scoped('second', project.patch.connections[0]!.id)));
  // The top rows of both racks set off together.
  assert.ok(plan.rows[0]!.some(id => id.startsWith('second/')) && plan.rows[0]!.some(id => !id.includes('/')));
  assert.ok(plan.rows.at(-1)!.includes('boum'));
});

test('the speakers stay in the room, and their cables go out with it', () => {
  const toSpeakers = {
    id: 'monitors',
    color: '#fff',
    from: { thing: 'rack', instance: 'pam', port: 'out2' },
    to: { thing: 'speakers', port: 'left' },
    loose: { from: false, to: false },
  };
  const plan = planFlat(project, view, { ...desk, cables: [...desk.cables, toSpeakers] } as unknown as DeskScene);
  assert.ok(!plan.modules.has('speakers'));
  assert.ok(plan.fading.has('monitors') && !plan.cables.has('monitors'));
});

test('the flat picture stands in front of all of it, above the desk and over its middle', () => {
  const world = new THREE.Box3(new THREE.Vector3(-800, 10, -200), new THREE.Vector3(400, 600, 150)),
    extent = { x: -100, y: -50, width: 1000, height: 500 },
    onPlan = flatStage(world, extent);
  assert.deepEqual(onPlan(400, 450).toArray(), [-200, 50, 220]);
  assert.deepEqual(onPlan(400, -50, 5).toArray(), [-200, 550, 225]);
});
