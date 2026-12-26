import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { RINGS, SIDES } from './cableBody.ts';
import type { CableAnchor } from './cableRoute.ts';
import { createCableFactory } from './cables.ts';
import { extrudedSolid, tabletop } from './obstacles.ts';

function renderSpan(
  start: CableAnchor,
  end: CableAnchor,
  routeIndex = 0,
  obstacles: Parameters<
    ReturnType<ReturnType<ReturnType<typeof createCableFactory>['createSet']>['create']>['route']
  >[3] = [],
) {
  const factory = createCableFactory();
  const render = factory.createSet().create();
  render.route(start, end, routeIndex, obstacles);
  render.style('#d94f68', true);
  const mesh = render.object.getObjectByName('cable-span') as THREE.Mesh;
  const geometry = mesh.geometry as THREE.BufferGeometry;
  return {
    render,
    geometry,
    positions: geometry.getAttribute('position') as THREE.BufferAttribute,
    dispose() {
      render.dispose();
      factory.dispose();
    },
  };
}

function ringCenter(positions: THREE.BufferAttribute, ring: number) {
  const center = new THREE.Vector3();
  for (let side = 0; side < SIDES; side++)
    center.add(new THREE.Vector3().fromBufferAttribute(positions, ring * (SIDES + 1) + side));
  return center.multiplyScalar(1 / SIDES);
}

function assertFiniteGeometry(attribute: THREE.BufferAttribute) {
  for (let i = 0; i < attribute.count; i++) {
    assert.ok(Number.isFinite(attribute.getX(i)));
    assert.ok(Number.isFinite(attribute.getY(i)));
    assert.ok(Number.isFinite(attribute.getZ(i)));
  }
}

const facing = (x: number, y: number, z: number, normal = new THREE.Vector3(0, 0, 1)): CableAnchor => ({
  position: new THREE.Vector3(x, y, z),
  normal,
});

test('hangs below its ends, leaves the plug along its axis and reuses its buffers', () => {
  const start = facing(-80, -30, 12),
    end = facing(110, -95, 48, new THREE.Vector3(0, 0.7, 0.7));
  const { render, geometry, positions, dispose } = renderSpan(start, end, 2);
  assertFiniteGeometry(positions);
  assert.ok(ringCenter(positions, RINGS / 2).y < start.position.y);
  const version = positions.version;
  render.route({ ...start, position: new THREE.Vector3(-50, -20, 25) }, end, 2);
  assert.equal((render.object.getObjectByName('cable-span') as THREE.Mesh).geometry, geometry);
  assert.equal(positions.version, version + 1);
  assertFiniteGeometry(positions);
  assert.ok(ringCenter(positions, 1).sub(ringCenter(positions, 0)).normalize().dot(start.normal) > 0.99);
  dispose();
});

test('handles coincident endpoints, and steps back by becoming see-through without losing its shape', () => {
  const { render, positions, dispose } = renderSpan(facing(0, 0, 0), facing(0, 0, 0, new THREE.Vector3(0, 1, 0)), 5);
  assertFiniteGeometry(positions);
  const before = Array.from(positions.array);
  render.style('#ffffff');
  render.emphasis(0);
  const material = (render.object.getObjectByName('cable-span') as THREE.Mesh).material as THREE.MeshPhysicalMaterial;
  assert.ok(material.opacity > 0 && material.opacity < 0.5);
  assert.equal(material.depthWrite, false);
  assert.deepEqual(Array.from(positions.array), before);
  dispose();
});

test('sways after a move, then settles on exactly the routed shape', () => {
  const start = facing(-80, -30, 12),
    end = facing(110, -95, 48);
  const { render, positions, dispose } = renderSpan(start, end);
  const settled = Array.from(positions.array);
  render.route({ ...start, position: new THREE.Vector3(-20, -30, 12) }, end, 0);
  const moved = Array.from(positions.array);
  assert.equal(render.settle(75), true);
  assert.ok(Array.from(positions.array).some((value, index) => Math.abs(value - moved[index]!) > 0.1));
  assert.equal(render.settle(150, { sways: false, arrives: true }), false, 'reduced motion skips the sway');
  assert.deepEqual(Array.from(positions.array), moved);
  render.route(start, end, 0);
  render.settle(75);
  assert.equal(render.settle(300), false);
  assert.deepEqual(Array.from(positions.array), settled);
  dispose();
});

test('stays outside the case and above the desk on its way to parked gear', () => {
  const desk = { minX: -1000, maxX: 1000, minZ: -200, maxZ: 700 };
  const profile = [
    { y: 400, z: 0 },
    { y: 130, z: 0 },
    { y: 40, z: 95 },
    { y: 40, z: 360 },
    { y: -50, z: 360 },
    { y: -50, z: -60 },
    { y: 400, z: -60 },
  ];
  const { positions, dispose } = renderSpan(facing(250, 200, 5), facing(500, -10, 300, new THREE.Vector3(0, 1, 0)), 1, [
    extrudedSolid(profile, -334, 334),
    tabletop(desk, -50),
  ]);
  for (let ring = 0; ring <= RINGS; ring++) {
    const { x, y, z } = ringCenter(positions, ring);
    assert.ok(y > -50, `ring ${ring} sinks into the desk`);
    const insideCase =
      Math.abs(x) < 333 && ((y < 39 && z < 359) || (z < -1 && y < 399) || (y < 129 && z < (95 * (129 - y)) / 90 - 1));
    assert.ok(!insideCase, `ring ${ring} cuts through the case at ${x}, ${y}, ${z}`);
  }
  dispose();
});

test('seats plugs exactly in rotated, angled sockets', () => {
  const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.31, -0.54, 0.22));
  const start = {
    position: new THREE.Vector3(-42, 17, 11).applyQuaternion(rotation),
    normal: new THREE.Vector3(0.2, 0.3, 0.93).normalize().applyQuaternion(rotation).normalize(),
  };
  const { render, dispose } = renderSpan(
    start,
    facing(132, -80, 27, new THREE.Vector3(-0.28, 0.83, 0.48).normalize()),
    3,
  );
  const plug = render.object.getObjectByName('cable-plug:start')!;
  assert.ok(plug.position.distanceTo(start.position.clone().addScaledVector(start.normal, -1.2)) < 1e-9);
  assert.ok(new THREE.Vector3(0, 1, 0).applyQuaternion(plug.quaternion).distanceTo(start.normal) < 1e-9);
  dispose();
});

test('a stretched cable keeps both plugs seated and hangs as usual once routed', () => {
  const start = facing(-60, 0, 10),
    end = facing(90, 20, 10),
    moved = facing(-20, -30, 12);
  const { render, positions, dispose } = renderSpan(moved, end);
  const expected = Array.from(positions.array);
  render.route(start, end, 0);
  render.stretch(moved, end);
  const plug = render.object.getObjectByName('cable-plug:start')!;
  assert.ok(plug.position.distanceTo(new THREE.Vector3(-20, -30, 12 - 1.2)) < 1e-9);
  assert.ok(
    Math.hypot(
      ...['x', 'y'].map(axis => ringCenter(positions, 0)[axis as 'x' | 'y'] - moved.position[axis as 'x' | 'y']),
    ) < 0.01,
    'the jacket leaves the moved plug',
  );
  render.route(moved, end, 0);
  render.settle(1000);
  assert.deepEqual(Array.from(positions.array), expected);
  dispose();
});
