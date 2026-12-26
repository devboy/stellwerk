import * as THREE from 'three';
import type { CablePuppet } from '../../rack3d/cableLayer.ts';
import { plugTail } from '../../rack3d/cableBody.ts';

/** How far a plug comes in from above its jack, in millimetres. */
const APPROACH_MM = 42;
/** Parts of the movement: the first plug goes in, the other end travels, the second plug goes in. */
const FIRST_IN = 0.2,
  TRAVELS = [0.12, 0.86] as const;
const SHORTEST = 0.03;
const NOWHERE = new THREE.Vector3();

const ease = (value: number) => THREE.MathUtils.smootherstep(value, 0, 1);

/** The first part of a line, ending exactly there and not at its next point. */
export function firstPart(line: readonly THREE.Vector3[], part: number): THREE.Vector3[] {
  const last = (line.length - 1) * THREE.MathUtils.clamp(part, 0, 1),
    whole = Math.floor(last);
  const points = line.slice(0, whole + 1);
  if (last > whole) points.push(line[whole]!.clone().lerp(line[whole + 1]!, last - whole));
  return points;
}

/** Shows a cable while it is being plugged in, from 0 for not there to 1 for hanging as it does in the rack. */
export function revealCable(cable: CablePuppet, progress: number): void {
  const {
    line,
    plugs: { from, to },
    object,
  } = cable;
  object.visible = progress > 0;
  if (progress <= 0) return;
  if (progress >= 1) {
    cable.pose(line, [from, to]);
    return;
  }
  const lift = APPROACH_MM * (1 - ease(progress / FIRST_IN)),
    travelled = ease((progress - TRAVELS[0]) / (TRAVELS[1] - TRAVELS[0]));
  const points = firstPart(line, SHORTEST + (1 - SHORTEST) * travelled).map(point => point.clone());
  const outward = from.normal,
    rise = APPROACH_MM * (1 - ease((progress - TRAVELS[1]) / (1 - TRAVELS[1]))) * travelled ** 6;
  points.forEach((point, index) => {
    point.addScaledVector(outward, lift * Math.max(0, 1 - index / 4));
    point.addScaledVector(to.normal, rise * THREE.MathUtils.smoothstep(index / (line.length - 1), 0.75, 1));
  });
  const end = points.at(-1)!,
    before = points.at(-2) ?? line[0]!;
  // The loose plug points where it is going, and turns into its jack as it gets there.
  const normal = before
    .clone()
    .sub(end)
    .normalize()
    .lerp(to.normal, travelled ** 8)
    .normalize();
  const position = end.clone().sub(plugTail({ position: NOWHERE, normal }).position);
  cable.pose(points, [from, { position, normal }], [lift, 0]);
}
