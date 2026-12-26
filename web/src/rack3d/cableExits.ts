import * as THREE from 'three';
import { STACKABLE } from './plugShapes.ts';

/** Something that stands above a panel, round about the line from `from` to `to`: a plug, a knob, the start of a cable. */
export type Solid = { from: THREE.Vector3; to: THREE.Vector3; radius: number };

/** A stackable plug with another one on it, whose cable has to leave sideways. */
export type CoveredPlug = {
  key: string;
  /** Its jack, which its own column of plugs stands in. */
  jack: string;
  seat: THREE.Vector3;
  normal: THREE.Vector3;
  /** Where its cable goes. */
  toward: THREE.Vector3 | null;
};

/** How much of a cable, out of its relief, has to be free. */
const ROOT_MM = 15;
const CABLE_RADIUS = 1.75,
  RELIEF_RADIUS = 2.2;
/** The relief is stiff, the cable gives way; two cables of one stack had better not lie over each other. */
const COST = { relief: 1e5, root: 100, beside: 50, away: 1 };
const APART = THREE.MathUtils.degToRad(60);
const TURNS = 16;

const along = new THREE.Vector3(),
  other = new THREE.Vector3(),
  between = new THREE.Vector3(),
  onFirst = new THREE.Vector3(),
  onSecond = new THREE.Vector3();

/** How far apart two stretches of line are where they come closest. */
function distance(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3): number {
  along.subVectors(b, a);
  other.subVectors(d, c);
  between.subVectors(a, c);
  const aa = along.lengthSq() || 1e-9,
    ee = other.lengthSq() || 1e-9,
    ab = along.dot(other),
    ar = along.dot(between),
    er = other.dot(between),
    denominator = aa * ee - ab * ab;
  let s = denominator > 1e-9 ? THREE.MathUtils.clamp((ab * er - ar * ee) / denominator, 0, 1) : 0;
  let t = (ab * s + er) / ee;
  if (t < 0 || t > 1) {
    t = THREE.MathUtils.clamp(t, 0, 1);
    s = THREE.MathUtils.clamp((ab * t - ar) / aa, 0, 1);
  }
  return onFirst.copy(a).addScaledVector(along, s).distanceTo(onSecond.copy(c).addScaledVector(other, t));
}

/** How deep a stretch of this thickness reaches into those solids, in millimetres. */
export function overlap(from: THREE.Vector3, to: THREE.Vector3, radius: number, solids: readonly Solid[]): number {
  let sum = 0;
  for (const solid of solids) sum += Math.max(0, radius + solid.radius - distance(from, to, solid.from, solid.to));
  return sum;
}

/** The relief and the first of the cable of a plug that lets it out this way. */
export function exitSolids({ seat, normal }: Pick<CoveredPlug, 'seat' | 'normal'>, exit: THREE.Vector3) {
  const at = (out: number) =>
    seat
      .clone()
      .addScaledVector(normal, STACKABLE.height - 1.2)
      .addScaledVector(exit, out);
  const relief = { from: at(STACKABLE.radius), to: at(STACKABLE.reach - 1), radius: RELIEF_RADIUS };
  return { relief, root: { from: relief.to, to: at(STACKABLE.reach - 1 + ROOT_MM), radius: CABLE_RADIUS } };
}

/** Down the panel, or towards the player on a flat one. */
function downOn(normal: THREE.Vector3): THREE.Vector3 {
  const down = new THREE.Vector3(0, -1, 0).addScaledVector(normal, normal.y);
  if (down.lengthSq() < 0.05) down.set(0, 0, 1).addScaledVector(normal, -normal.z);
  return down.normalize();
}

/**
 * Which way each covered plug turns its relief: where there is room among the plugs and knobs around, away from the
 * others of its stack, and otherwise towards where its cable goes. Where nothing is free, the least in the way wins.
 * They choose one after the other in the order given, so that one more cable turns none that was there unless it is in
 * its way; the same plugs always turn the same way.
 */
export function chooseExits(
  plugs: readonly CoveredPlug[],
  columns: ReadonlyMap<string, Solid>,
  knobs: readonly Solid[] = [],
): Map<string, THREE.Vector3> {
  const exits = new Map<string, THREE.Vector3>();
  const chosen: { jack: string; exit: THREE.Vector3; root: Solid }[] = [];
  const reach = STACKABLE.reach + ROOT_MM + 12;
  for (const plug of plugs) {
    const near = (solid: Solid) => distance(plug.seat, plug.seat, solid.from, solid.to) < reach + solid.radius;
    const solids = [
      ...[...columns].flatMap(([jack, column]) => (jack !== plug.jack && near(column) ? [column] : [])),
      ...knobs.filter(near),
    ];
    const roots = chosen.flatMap(({ jack, root }) => (jack !== plug.jack && near(root) ? [root] : []));
    const own = chosen.filter(({ jack }) => jack === plug.jack);
    const down = downOn(plug.normal),
      wanted = plug.toward && plug.toward.clone().sub(plug.seat).projectOnPlane(plug.normal);
    let best: THREE.Vector3 | null = null,
      least = Infinity,
      bestRoot: Solid | null = null;
    for (let turn = 0; turn < TURNS; turn += 1) {
      const exit = down.clone().applyAxisAngle(plug.normal, (turn / TURNS) * Math.PI * 2),
        { relief, root } = exitSolids(plug, exit);
      const cost =
        COST.relief * overlap(relief.from, relief.to, relief.radius, solids) +
        COST.root * overlap(root.from, root.to, root.radius, [...solids, ...roots]) +
        COST.beside * own.filter(item => item.exit.angleTo(exit) < APART).length +
        COST.away * (wanted && wanted.lengthSq() > 1 ? wanted.angleTo(exit) : exit.angleTo(down));
      if (cost < least - 1e-6) {
        least = cost;
        best = exit;
        bestRoot = root;
      }
    }
    exits.set(plug.key, best!);
    chosen.push({ jack: plug.jack, exit: best!, root: bestRoot! });
  }
  return exits;
}
