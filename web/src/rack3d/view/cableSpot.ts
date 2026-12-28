import * as THREE from 'three';
import { endReach, RUN_POINTS, type CableSpot, type ScreenBox } from '../../overlays/placement.ts';
import type { CableAnchor } from '../cableRoute.ts';
import { pointBox } from '../highlights.ts';
import { pixelsPerMm, type Viewport } from './screenSpace.ts';

/** How far a plug stands out of its jack. */
const PLUG_MM = 17;

/** One end of a cable: where it is now, and where it will be once what it is plugged into has come to rest. */
export type SettlingEnd = { now: CableAnchor; settled: CableAnchor };

/** What of the picture a plug takes with what is written beside its jack. Null while it is out of sight. */
function plugInPicture(
  { position, normal }: CableAnchor,
  camera: THREE.PerspectiveCamera,
  view: Viewport,
): ScreenBox | null {
  const reach = endReach(pixelsPerMm(position, camera, view)),
    boxes = [position, position.clone().addScaledVector(normal, PLUG_MM)].flatMap(
      point => pointBox(point, camera, view, reach) ?? [],
    );
  return boxes.length
    ? {
        left: Math.min(...boxes.map(({ left }) => left)),
        top: Math.min(...boxes.map(({ top }) => top)),
        right: Math.max(...boxes.map(({ right }) => right)),
        bottom: Math.max(...boxes.map(({ bottom }) => bottom)),
      }
    : null;
}

/**
 * Where the menu of a cable opens. A device's back that has just begun to come up takes ends of the cable along: they
 * count where they will be. How the cable will hang then takes a while to work out, so its line is only moved with them.
 */
export function cableSpot(
  {
    cable,
    taken,
    line,
    ends,
  }: { cable: string; taken: THREE.Vector3; line: readonly THREE.Vector3[]; ends: readonly SettlingEnd[] },
  jacks: Iterable<CableAnchor>,
  camera: THREE.PerspectiveCamera,
  view: Viewport,
): CableSpot | null {
  const at = pointBox(taken, camera, view, 10);
  if (!at) return null;
  const shifts = [ends[0], ends.at(-1)].map(end =>
    end ? end.settled.position.clone().sub(end.now.position) : new THREE.Vector3(),
  );
  const run = Array.from({ length: RUN_POINTS }, (_, index) => {
    const part = index / (RUN_POINTS - 1);
    return line[Math.round(part * (line.length - 1))]!.clone()
      .addScaledVector(shifts[0]!, 1 - part)
      .addScaledVector(shifts[1]!, part);
  });
  const inPicture = (points: Iterable<THREE.Vector3>) =>
    [...points].flatMap(point => pointBox(point, camera, view, 0) ?? []);
  return {
    cable,
    at,
    ends: ends.flatMap(({ settled }) => plugInPicture(settled, camera, view) ?? []),
    run: inPicture(run),
    jacks: inPicture([...jacks].map(({ position }) => position)),
  };
}
