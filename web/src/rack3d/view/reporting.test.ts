import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createReporting, type ScreenPlaces } from './reporting.ts';

Object.assign(globalThis, { window: { setTimeout: () => 1, clearTimeout: () => {} } });

/** What the page is told about the desk's handles, with a thing chosen and the + beside it. */
function told(flow: boolean): ScreenPlaces {
  const camera = new THREE.PerspectiveCamera(40, 1, 1, 10_000);
  camera.position.set(0, 0, 1000);
  camera.updateMatrixWorld();
  let places!: ScreenPlaces;
  createReporting(
    {
      host: { clientWidth: 800, clientHeight: 800 } as HTMLElement,
      camera,
      picker: {} as never,
      cables: { line: () => null } as never,
      holderBounds: () => new THREE.Box3(),
      rows: () => null,
      props: () => ({ project: { instances: [], patch: { connections: [] } } }) as never,
      panel: () => undefined,
      patching: { anchors: new Map(), seats: () => ({ plugs: new Map() }) as never, panelOfJack: () => undefined },
      cabinet: () => undefined,
      stands: () => new THREE.Matrix4(),
      hovered: () => null,
      besideFocus: () => null,
      elsewhere: () => flow,
      desk: () => ({
        thingId: 'thing',
        thing: new THREE.Box3(new THREE.Vector3(-50, -50, 0), new THREE.Vector3(50, 50, 0)),
        plus: new THREE.Vector3(100, 0, 0),
        cable: null,
      }),
      risenJack: () => null,
      answers: () => undefined,
      flow: () => flow,
    },
    { onPlacesMoved: next => (places = next), onHolderSeen: () => {}, onRackInView: () => {} },
  ).report();
  return places;
}

test('the signal flow shows no handle of the desk or of a rack on it', () => {
  assert.ok(told(false).thing && told(false).plus);
  assert.deepEqual([told(true).thing, told(true).plus], [null, null]);
});
