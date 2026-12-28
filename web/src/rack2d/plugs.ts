import type { Connection, Definition, Endpoint } from '../generated/contracts.ts';
import type { Patched } from '../model/patched.ts';
import { heldCable, otherSide, type CableInHand, type CableSide } from '../model/cableInHand.ts';
import { equalEndpoints, indexProject } from '../model/projectIndex.ts';
import { panelPoint } from '../hardware/panelPoint.ts';
import { jackStack } from '../model/stacks.ts';
import type { Bounds, Point } from './camera.ts';
import { outlinesOf } from './outlines.ts';

/** A plug as seen from above. Plugs in one jack are drawn a little apart, so that each can be seen and picked. */
export type PlugPlace = {
  cable: Connection;
  side: CableSide;
  endpoint: Endpoint;
  at: Point;
  radius: number;
  /** 0 is the plug in the jack itself. */
  level: number;
  /** How many plugs there are in this jack. */
  count: number;
  /** Turns the cable away from the others that leave the same stack, in radians. */
  fan: number;
};

const LARGEST_PLUG_MM = 3.1;
const LEVEL_OFFSET_MM = { x: 1.7, y: -1.9 };
/** Higher stacks stop growing here and show their number instead. */
const DRAWN_LEVELS = 4;
const FAN = [0, 0.7, -0.7, 1.35, -1.35];

/** How large a panel is drawn: 1 in the rack, less beside a module in focus. */
export function shownScale(shown: Bounds, { panelHeightMm }: Definition): number {
  const scale = shown.height / panelHeightMm;
  return Math.abs(scale - 1) < 1e-6 ? 1 : scale;
}

/** Looks up where a jack is on the rack, with the modules where they are drawn right now. */
export function jackFinder(project: Patched, modules: ReadonlyMap<string, Bounds>) {
  const { instances, definitionOf } = indexProject(project);
  return ({
    instanceId,
    portId,
  }: Endpoint): { at: Point; radius: number; /** How large its panel is drawn. */ scale: number } | null => {
    const instance = instances.get(instanceId),
      definition = definitionOf(instanceId);
    const port = definition?.ports.find(item => item.id === portId),
      panel = modules.get(instanceId);
    if (!instance || !definition || !port || !panel) return null;
    const { xMm, yMm } = panelPoint(instance, definition, port),
      body = outlinesOf(definition).ports.get(portId)?.body;
    const scale = shownScale(panel, definition);
    return {
      scale,
      at: { x: panel.x + xMm * scale, y: panel.y + yMm * scale },
      radius: scale * Math.min(LARGEST_PLUG_MM, body?.shape === 'circle' ? body.radiusMm : LARGEST_PLUG_MM),
    };
  };
}

/** Where a plug at this level of a stack is drawn. */
export function onStack(jack: Point, level: number): Point {
  const drawn = Math.min(level, DRAWN_LEVELS - 1);
  return { x: jack.x + LEVEL_OFFSET_MM.x * drawn, y: jack.y + LEVEL_OFFSET_MM.y * drawn };
}

export type PluggedCable = { cable: Connection; from: PlugPlace; to: PlugPlace };

function plugFinder(project: Patched, modules: ReadonlyMap<string, Bounds>, hand: CableInHand | null) {
  const find = jackFinder(project, modules);
  // A plug in the user's hand has left its stack, and the ones above it have moved down.
  const isHeld = (cable: Connection, side: CableSide) =>
    hand?.kind === 'replug' && hand.cableId === cable.id && hand.side === side;
  return (cable: Connection, side: CableSide): PlugPlace | null => {
    const endpoint = cable[side],
      jack = find(endpoint);
    if (!jack) return null;
    const stack = jackStack(project, endpoint).filter(
        item => !isHeld(item, equalEndpoints(item.from, endpoint) ? 'from' : 'to'),
      ),
      level = stack.indexOf(cable);
    return {
      cable,
      side,
      endpoint,
      at: onStack(jack.at, level),
      radius: jack.radius,
      level,
      count: stack.length,
      fan: FAN[level % FAN.length],
    };
  };
}

/** All cables with both ends plugged in, in project order: that is also the order of the plugs in each stack. */
export function pluggedCables(
  project: Patched,
  modules: ReadonlyMap<string, Bounds>,
  hand: CableInHand | null = null,
): PluggedCable[] {
  const plug = plugFinder(project, modules, hand);
  return project.patch.connections.flatMap(cable => {
    if (hand?.kind === 'replug' && hand.cableId === cable.id) return [];
    const from = plug(cable, 'from'),
      to = plug(cable, 'to');
    return from && to ? [{ cable, from, to }] : [];
  });
}

/** The end of the cable in hand that stays plugged in. A new cable starts on top of what is in the jack already. */
export function stationaryPlug(
  project: Patched,
  modules: ReadonlyMap<string, Bounds>,
  hand: CableInHand,
): Pick<PlugPlace, 'at' | 'radius' | 'level' | 'count'> | null {
  const held = heldCable(project, hand);
  if (!held?.plugged) return null;
  if (hand.kind === 'replug') return plugFinder(project, modules, hand)(held.cable!, otherSide(hand.side));
  const jack = jackFinder(project, modules)(held.plugged),
    level = jackStack(project, held.plugged).length;
  return jack && { at: onStack(jack.at, level), radius: jack.radius, level, count: level + 1 };
}

type CableEnd = { at: Point; fan: number };

/** A cable hangs: the further apart its ends, the deeper. These are the points that pull it down on either side. */
function hangingPoints(from: CableEnd, to: CableEnd): [Point, Point] {
  const dx = to.at.x - from.at.x,
    sag = Math.min(70, 8 + Math.hypot(dx, to.at.y - from.at.y) * 0.16);
  const leave = ({ at, fan }: CableEnd, x: number) => ({
    x: at.x + x * Math.cos(fan) - sag * Math.sin(fan),
    y: at.y + x * Math.sin(fan) + sag * Math.cos(fan),
  });
  return [leave(from, dx * 0.2), leave(to, -dx * 0.2)];
}

/** The curve a cable is drawn along: its ends with the two points that shape it in between. */
export const hangingCurve = (from: CableEnd, to: CableEnd): [Point, Point, Point, Point] => [
  from.at,
  ...hangingPoints(from, to),
  to.at,
];

export function hangingPath(from: CableEnd, to: CableEnd) {
  const [start, a, b, end] = hangingCurve(from, to);
  return `M${start.x} ${start.y} C${a.x} ${a.y},${b.x} ${b.y},${end.x} ${end.y}`;
}

/** Points along the curve of a cable. */
export function alongCable(from: CableEnd, to: CableEnd, count: number): Point[] {
  const [start, a, b, end] = hangingCurve(from, to);
  return Array.from({ length: count }, (_, index) => {
    const t = index / (count - 1),
      u = 1 - t,
      on = (axis: 'x' | 'y') =>
        u ** 3 * start[axis] + 3 * u * u * t * a[axis] + 3 * u * t * t * b[axis] + t ** 3 * end[axis];
    return { x: on('x'), y: on('y') };
  });
}

export function middleOfCable(from: CableEnd, to: CableEnd): Point {
  const [a, b] = hangingPoints(from, to),
    middle = (axis: 'x' | 'y') => (from.at[axis] + 3 * a[axis] + 3 * b[axis] + to.at[axis]) / 8;
  return { x: middle('x'), y: middle('y') };
}
