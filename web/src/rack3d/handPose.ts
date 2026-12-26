import * as THREE from 'three';
import type { CableAnchor } from './cableRoute.ts';
import type { HandPose } from './heldCable.ts';
import type { Picker } from './picker.ts';
import { CONTACT_LENGTH } from './plugShapes.ts';

/** How far beside its own other end a loose plug is held up at least, and how much nearer to the eye. */
const BESIDE_MM = 34,
  HELD_UP_MM = 22;
/** Up and to the left: the cable hangs below, and the name of the jack stands on the right. */
const BESIDE = new THREE.Vector3(-0.8, 0.6, 0);

/** How far the tip of the contact stays off a panel and the parts on it, and off a jack it is about to go into. */
const FLOAT_MM = { panel: 9, part: 4 },
  READY_MM = 2;
/** Over a jack that is taken, the plug waits behind the one already there. */
const BEHIND_PLUG_MM = 16;
/** From here on a plug turns towards a jack. */
const TURN_MM = { from: 30, until: 6 };
/** Where the pointer is over nothing, the plug stays about as far away as the jack it belongs to. */
const OPEN_AIR_MM = 90;

/** Where a plug is held for a pointer ray: its tip right under the pointer, in front of what the ray meets, turning towards the nearest jack. */
export function handPose(
  ray: THREE.Ray,
  picker: Picker,
  plugged: CableAnchor,
  reached: { anchor: CableAnchor; taken: boolean } | null,
): HandPose {
  if (reached && beside(reached.anchor.position, plugged).length() > 1)
    return { ...reached.anchor, lift: CONTACT_LENGTH + READY_MM + (reached.taken ? BEHIND_PLUG_MM : 0) };
  const toward = ray.direction.clone().negate(),
    near = picker.approach(ray, FLOAT_MM);
  const solid = Math.min(
    picker.blockerDistance(ray),
    Math.max(100, plugged.position.clone().sub(ray.origin).dot(ray.direction) + OPEN_AIR_MM),
  );
  if (!near || solid < near.distance - 1) {
    const normal = toward
      .clone()
      .add(new THREE.Vector3(0, 0.35, 0))
      .normalize();
    return { position: ray.at(solid, new THREE.Vector3()).addScaledVector(toward, 20), normal, lift: CONTACT_LENGTH };
  }
  const { panel, distance } = near,
    point = ray.at(distance, new THREE.Vector3()),
    normal = new THREE.Vector3(0, 0, 1).transformDirection(panel.object.matrixWorld);
  const local = panel.object.worldToLocal(point.clone());
  let nearest = Infinity;
  for (const site of panel.sites)
    if (site.kind === 'port') nearest = Math.min(nearest, Math.hypot(site.x - local.x, site.y - local.y));
  const turned = 1 - THREE.MathUtils.smoothstep(nearest, TURN_MM.until, TURN_MM.from);
  const loose = normal
    .clone()
    .addScaledVector(toward, 0.5)
    .add(new THREE.Vector3(0, 0.3, 0))
    .normalize();
  const pose = { position: point, normal: loose.lerp(normal, turned).normalize(), lift: CONTACT_LENGTH };
  holdBeside(pose, plugged, panel.object.matrixWorld);
  return pose;
}

/** How far a point is beside a plug, however far in front of it. */
const beside = (point: THREE.Vector3, { position, normal }: CableAnchor) =>
  point.clone().sub(position).projectOnPlane(normal);

/** Right over the jack a cable comes from, its two plugs would be one lump: the loose one is held up beside the other. */
function holdBeside(pose: HandPose, plugged: CableAnchor, panel: THREE.Matrix4) {
  const away = beside(pose.position, plugged),
    distance = away.length();
  if (distance >= BESIDE_MM) return;
  const part = distance / BESIDE_MM;
  away
    .multiplyScalar(1 / Math.max(distance, 1e-6))
    .lerp(BESIDE.clone().transformDirection(panel), 1 - part)
    .normalize();
  pose.position.addScaledVector(away, BESIDE_MM * (1 - part)).addScaledVector(plugged.normal, HELD_UP_MM * (1 - part));
}
