import * as THREE from 'three';
import { hullOf, type BackReach, type ScreenPoint } from '../../model/desk/backHold.ts';
import { yawOf } from '../../model/desk/place.ts';
import type { ThingView } from '../../views/desk.ts';
import { standOf } from '../gear/body.ts';

/** The corners of a device's back once it is folded up, in the desk's millimetres. */
export function backCorners({ gear: { body, size }, place }: ThingView & { kind: 'gear' }): THREE.Vector3[] {
  const { topY, backZ } = standOf(body, size.depthMm),
    turned = new THREE.Matrix4().makeRotationY(yawOf(place.turn)).setPosition(place.x, 0, place.z);
  return [-1, 1].flatMap(side =>
    [topY, topY + body.heightMm].map(y => new THREE.Vector3((side * body.widthMm) / 2, y, backZ).applyMatrix4(turned)),
  );
}

/** From the desk's millimetres to the pixel of the screen. */
export type ToScreen = (point: THREE.Vector3) => ScreenPoint;

/** What a device and its back, however far it is folded up, take of the screen from where the camera is. */
export function backReach(thing: ThingView & { kind: 'gear' }, toScreen: ToScreen): BackReach {
  const { widthMm, heightMm, depthMm } = thing.gear.size,
    { x, z, turn } = thing.place,
    turned = new THREE.Matrix4().makeRotationY(yawOf(turn)).setPosition(x, 0, z);
  const body = [-1, 1].flatMap(right =>
    [0, heightMm].flatMap(y =>
      [-1, 1].map(front =>
        toScreen(new THREE.Vector3((right * widthMm) / 2, y, (front * depthMm) / 2).applyMatrix4(turned)),
      ),
    ),
  );
  // Left bottom, left top, right bottom, right top.
  const [a, b, c, d] = backCorners(thing).map(toScreen) as [ScreenPoint, ScreenPoint, ScreenPoint, ScreenPoint];
  return {
    thing: thing.id,
    body: hullOf(body),
    plate: hullOf([a, b, c, d]),
    full: hullOf([...body, a, b, c, d]),
    edge: [a, c],
  };
}
