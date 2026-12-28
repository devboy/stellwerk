import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { createCableStand } from '../cableStand.ts';
import { deskUnder } from '../pickOrder.ts';
import type { DeskThings } from './deskThings.ts';
import { createThingBodies } from './thingBodies.ts';

test('a thing of the studio is met on what is seen of it, not on the room it takes', () => {
  // Two leaves with a gap between them.
  const shape = new THREE.Group();
  for (const x of [-60, 60]) {
    const leaf = new THREE.Mesh(new THREE.PlaneGeometry(40, 40));
    leaf.position.set(x, 100, 0);
    shape.add(leaf);
  }
  shape.updateMatrixWorld(true);
  const things = { standing: () => [], hand: () => null } as unknown as DeskThings,
    box = new THREE.Box3(new THREE.Vector3(-90, 0, -90), new THREE.Vector3(90, 260, 90)),
    bodies = createThingBodies(things, () => [{ thing: 'studio:plant', box, body: shape }]),
    towards = (x: number) => new THREE.Ray(new THREE.Vector3(x, 100, 500), new THREE.Vector3(0, 0, -1)),
    none = () => 0;
  assert.equal(bodies.hit(towards(60), none)?.distance, 500);
  assert.equal(bodies.hit(towards(0), none), null);
});

test('the cable holder is chosen by its steel, and what hangs in it is still taken as a cable', () => {
  const colors = ['#75e1ba', '#fd985f', '#83bbff'],
    stand = createCableStand(colors);
  stand.object.updateMatrixWorld(true);
  const behind = new THREE.Mesh(new THREE.PlaneGeometry(800, 800));
  behind.rotation.x = -Math.PI / 2;
  behind.position.y = -600;
  behind.updateMatrixWorld(true);
  const things = { standing: () => [], hand: () => null } as unknown as DeskThings,
    steel = stand.frame(),
    bodies = createThingBodies(things, () => [
      { thing: 'studio:holder', box: steel, body: steel },
      { thing: 'studio:plant', box: new THREE.Box3(), body: behind },
    ]),
    under = (ray: THREE.Ray) =>
      deskUnder({
        holding: false,
        ownJack: null,
        own: Infinity,
        holder: stand.pick(ray, Infinity)?.distance ?? null,
        panel: null,
        cable: null,
        body() {
          const near = bodies.hit(ray, () => 0);
          return near && { target: { on: 'thing', thing: near.thing }, distance: near.distance };
        },
        blocker: () => Infinity,
      });
  // Straight down onto the end of the steel, where no cable hangs: the plant far below loses.
  const onSteel = new THREE.Ray(
    new THREE.Vector3(steel.max.x - 1.5, 500, steel.max.z / 2),
    new THREE.Vector3(0, -1, 0),
  );
  assert.deepEqual(under(onSteel)?.target, { on: 'thing', thing: 'studio:holder' });
  // At a cable from the front, through the room of the steel or below it.
  const plug = stand.plug(colors[1]!, 'patch')!.position;
  for (const down of [2, 45]) {
    const at = plug.clone().add(new THREE.Vector3(0, -down, 0)),
      ray = new THREE.Ray(new THREE.Vector3(at.x, at.y, at.z + 400), new THREE.Vector3(0, 0, -1));
    assert.ok(stand.pick(ray, Infinity), `a cable ${down} below its plug`);
    assert.equal(under(ray), null);
  }
});
