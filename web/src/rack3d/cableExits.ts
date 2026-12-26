import * as THREE from 'three';
import { STACK_LEAD_MM, STACKABLE } from './plugShapes.ts';

/** Something that stands above a panel, round about the line from `from` to `to`: a plug, its flare, a knob, a cable. */
export type Solid = { from: THREE.Vector3; to: THREE.Vector3; radius: number };

/** A stackable plug with another one on it, whose cable has to come out beside that one. */
export type CoveredPlug = {
  key: string;
  /** Its jack, which its own column of plugs stands in. */
  jack: string;
  seat: THREE.Vector3;
  normal: THREE.Vector3;
  /** Where its cable goes. */
  toward: THREE.Vector3 | null;
  /** Where its thing stands. Angles are chosen as the thing sees them, so that moving it changes none. */
  stand?: THREE.Matrix4 | null;
};

const CABLE_RADIUS = 1.75,
  FLARE_RADIUS = 2.15;
/** The flare is stiff, the cable gives way; two cables of one stack had better not rise beside each other. */
const COST = { flare: 1e5, root: 100, beside: 50, away: 1 };
const APART = THREE.MathUtils.degToRad(60);
const TURNS = 16;

/** How far apart two stretches of line are where they come closest. Written out, as it is asked many thousand times. */
function distance(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3): number {
  const ux = b.x - a.x,
    uy = b.y - a.y,
    uz = b.z - a.z,
    vx = d.x - c.x,
    vy = d.y - c.y,
    vz = d.z - c.z,
    wx = a.x - c.x,
    wy = a.y - c.y,
    wz = a.z - c.z;
  const uu = ux * ux + uy * uy + uz * uz || 1e-9,
    vv = vx * vx + vy * vy + vz * vz || 1e-9,
    uv = ux * vx + uy * vy + uz * vz,
    uw = ux * wx + uy * wy + uz * wz,
    vw = vx * wx + vy * wy + vz * wz,
    denominator = uu * vv - uv * uv;
  let s = denominator > 1e-9 ? clamp((uv * vw - uw * vv) / denominator) : 0;
  let t = (uv * s + vw) / vv;
  if (t < 0 || t > 1) {
    t = clamp(t);
    s = clamp((uv * t - uw) / uu);
  }
  const x = wx + ux * s - vx * t,
    y = wy + uy * s - vy * t,
    z = wz + uz * s - vz * t;
  return Math.sqrt(x * x + y * y + z * z);
}
const clamp = (value: number) => (value < 0 ? 0 : value > 1 ? 1 : value);

/** How deep a stretch of this thickness reaches into those solids, in millimetres. */
export function overlap(from: THREE.Vector3, to: THREE.Vector3, radius: number, solids: readonly Solid[]): number {
  let sum = 0;
  for (const solid of solids) {
    const depth = radius + solid.radius - distance(from, to, solid.from, solid.to);
    if (depth > 0) sum += depth;
  }
  return sum;
}

/** The flare and the first of the cable of a plug turned this way. */
export function exitSolids({ seat, normal }: Pick<CoveredPlug, 'seat' | 'normal'>, exit: THREE.Vector3) {
  const at = (out: number, up: number) => seat.clone().addScaledVector(normal, up).addScaledVector(exit, out);
  const side = STACKABLE.flare - FLARE_RADIUS,
    { offset, top } = STACKABLE;
  return {
    flare: { from: at(side, 7), to: at(side, top - 1), radius: FLARE_RADIUS },
    root: { from: at(offset, top), to: at(offset, top + STACK_LEAD_MM), radius: CABLE_RADIUS },
  };
}

/** Down the panel, or towards the front of its thing on a flat one. */
function downOn(normal: THREE.Vector3, stand?: THREE.Matrix4 | null): THREE.Vector3 {
  const down = new THREE.Vector3(0, -1, 0).addScaledVector(normal, normal.y);
  if (down.lengthSq() >= 0.05) return down.normalize();
  down.set(0, 0, 1);
  if (stand) down.transformDirection(stand);
  return down.addScaledVector(normal, -down.dot(normal)).normalize();
}

/** Jacks closer together than this stand in a block, where hands alternate the angles of what they stack. */
const BLOCK_MM = 14;
/** The pitch that makes columns and rows of such a block. */
const COLUMN_MM = 10.16,
  ROW_MM = 11.5;

/**
 * How a hand would turn it in a block of jacks: cornerwise, where there is air above the neighbours, left or right by
 * the column, and down or up by the row, so that neither two neighbours nor two of a stack meet.
 */
function byHand({ seat, normal, stand }: CoveredPlug, down: THREE.Vector3, level: number): THREE.Vector3 {
  const right = normal.clone().cross(down),
    within = seat.clone();
  if (stand) within.sub(new THREE.Vector3().setFromMatrixPosition(stand));
  // Rounded, so that a jack on the edge of a column stays in it however its thing is turned.
  const pitches = (along: THREE.Vector3, pitch: number) => Math.floor(Math.round(within.dot(along) * 10) / 10 / pitch);
  const column = pitches(right, COLUMN_MM),
    row = pitches(down, ROW_MM);
  const side = right.multiplyScalar(column % 2 ? 1 : -1);
  return side.addScaledVector(down, (row + level + Math.floor(column / 2)) % 2 ? -1 : 1).normalize();
}

/**
 * Which way each covered plug turns its flare and cable: where there is room among the plugs and knobs around, away
 * from the others of its stack. In a block of jacks it first tries the angle a hand would give it by column and row, elsewhere
 * the way to where its cable goes. Where nothing is free, the least in the way wins.
 * They choose one after the other in the order given, so that one more cable turns none that was there unless it is in
 * its way; the same plugs always turn the same way.
 */
export function chooseExits(
  plugs: readonly CoveredPlug[],
  columns: ReadonlyMap<string, Solid>,
  knobs: readonly Solid[] = [],
): Map<string, THREE.Vector3> {
  const exits = new Map<string, THREE.Vector3>();
  const chosen: { jack: string; exit: THREE.Vector3; flare: Solid; root: Solid }[] = [];
  const reach = STACKABLE.flare + STACKABLE.top + STACK_LEAD_MM;
  for (const plug of plugs) {
    const near = (solid: Solid) => distance(plug.seat, plug.seat, solid.from, solid.to) < reach + solid.radius;
    const solids = [
      ...[...columns].flatMap(([jack, column]) => (jack !== plug.jack && near(column) ? [column] : [])),
      ...knobs.filter(near),
    ];
    const others = chosen.filter(({ jack, root }) => jack !== plug.jack && near(root));
    const flares = others.map(({ flare }) => flare),
      roots = others.map(({ root }) => root);
    const own = chosen.filter(({ jack }) => jack === plug.jack);
    const down = downOn(plug.normal, plug.stand),
      wanted = plug.toward && plug.toward.clone().sub(plug.seat).projectOnPlane(plug.normal);
    const jackAt = columns.get(plug.jack)!.from,
      inBlock = [...columns].some(([jack, { from }]) => jack !== plug.jack && from.distanceTo(jackAt) < BLOCK_MM);
    const aim = inBlock ? byHand(plug, down, own.length) : wanted && wanted.lengthSq() > 1 ? wanted : down;
    // The nearest to where it wants to go comes first, so the first that is free is the one.
    const turns = Array.from({ length: TURNS }, (_, turn) => {
      const exit = down.clone().applyAxisAngle(plug.normal, (turn / TURNS) * Math.PI * 2);
      return { exit, away: aim.angleTo(exit) };
    }).sort((a, b) => a.away - b.away);
    const stiff = [...solids, ...flares],
      inTheWay = [...stiff, ...roots];
    let best: ReturnType<typeof exitSolids> & { exit: THREE.Vector3 },
      least = Infinity;
    for (const { exit, away } of turns) {
      const { flare, root } = exitSolids(plug, exit);
      const trouble =
        COST.flare * overlap(flare.from, flare.to, flare.radius, stiff) +
        COST.root * overlap(root.from, root.to, root.radius, inTheWay) +
        COST.beside * own.filter(item => item.exit.angleTo(exit) < APART).length;
      const cost = trouble + COST.away * away;
      if (cost < least - 1e-6) {
        least = cost;
        best = { exit, flare, root };
      }
      if (!trouble) break;
    }
    exits.set(plug.key, best!.exit);
    chosen.push({ jack: plug.jack, ...best! });
  }
  return exits;
}
