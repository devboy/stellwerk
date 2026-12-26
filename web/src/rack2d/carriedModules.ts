import type { Project } from '../generated/contracts.ts';
import { NOWHERE, offsetsInHand, type Aim, type DropPlan, type ModulesInHand } from '../model/moduleInHand.ts';
import { HP_MM } from '../generated/contracts.ts';
import { indexProject } from '../model/projectIndex.ts';
import type { Bounds, Point } from './camera.ts';
import {
  contains,
  deskLayout,
  moduleSize,
  placedBounds,
  rowReach,
  TITLE_STRIP_MM,
  type RackLayout,
} from './rackLayout.ts';
import { takes } from '../model/rowFormat.ts';

/** `project` has the hand in it, `layout` shows the rack without a module that is only in the hand. */
export type Carrying = { project: Project; layout: RackLayout; hand: ModulesInHand; drop: DropPlan };

const definitionOf = (project: Project, id: string) => indexProject(project).definitionOf(id);

function gripOf({ project, hand }: Pick<Carrying, 'project' | 'hand'>): Point {
  const definition = definitionOf(project, hand.leader),
    size = definition ? moduleSize(definition) : { width: 0, height: 0 };
  return hand.grip ?? { x: size.width / 2, y: size.height / 2 };
}

/** What the hand points at when the pointer is here. */
export function aimAt({ project, layout, hand }: Omit<Carrying, 'drop'>, at: Point): Aim {
  if (contains(layout.deskBounds, at)) return { on: 'desk' };
  const width = definitionOf(project, hand.leader)?.hp ?? 1,
    reach = width * HP_MM;
  const row = layout.rows.find(item => {
    const bounds = rowReach(item);
    return contains({ ...bounds, x: bounds.x - reach, width: bounds.width + reach * 2 }, at);
  });
  if (!row) return NOWHERE;
  return {
    on: 'row',
    rowId: row.row.id,
    xHp: Math.max(0, Math.min(row.row.capacityHp - width, Math.round((at.x - gripOf({ project, hand }).x) / HP_MM))),
  };
}

/** The panels as they are shown while something is carried: in the hand, or where they would go. */
export function carriedPlaces({ project, layout, hand, drop }: Carrying, pointer: Point): ReadonlyMap<string, Bounds> {
  const places = new Map(layout.modules);
  if (drop.aim.on === 'desk' && !drop.error) {
    const { order, items } = deskWith({ project, layout, hand, drop });
    order.forEach((id, index) => places.set(id, items[index]!));
    return places;
  }
  if (drop.aim.on === 'row')
    for (const { instanceId, rowId, xHp } of drop.placements) {
      const row = layout.rowById.get(rowId),
        definition = definitionOf(project, instanceId);
      if (row && definition) places.set(instanceId, placedBounds(row, definition, xHp));
    }
  // From one row that takes the leader to the next, as if they were neighbours.
  const leader = definitionOf(project, hand.leader),
    own = layout.rows.find(({ row }) => leader && takes(row, leader)),
    pitch = own ? own.bounds.height + TITLE_STRIP_MM : 0;
  /** Shows the block, or those of it that are wanted, around the place of its leader. */
  const around = ({ x, y }: Point, wanted: (id: string) => boolean) => {
    for (const [id, { rows, hp }] of offsetsInHand(project, hand)) {
      const definition = definitionOf(project, id);
      if (definition && wanted(id))
        places.set(id, { ...moduleSize(definition), x: x + hp * HP_MM, y: y + rows * pitch });
    }
    return places;
  };
  // A new module that would reach past the rack has no place in it, and is shown where it would be.
  if (drop.aim.on === 'row' && drop.placements.length) return around(places.get(hand.leader)!, id => !places.has(id));
  const grip = gripOf({ project, hand });
  return around({ x: pointer.x - grip.x, y: pointer.y - grip.y }, () => true);
}

/** New modules go last on the desk, so nothing already there moves. */
function deskWith({ project, layout, hand }: Carrying) {
  const lying = layout.deskItems.map(({ id }) => id),
    order = [...lying, ...hand.ids.filter(id => !lying.includes(id))];
  return {
    order,
    ...deskLayout(
      order.map(id => definitionOf(project, id)!),
      layout.caseBounds,
      layout.rows,
    ),
  };
}

export const deskBoundsWith = (carrying: Carrying | null, layout: RackLayout): Bounds =>
  carrying?.drop.aim.on === 'desk' && !carrying.drop.error ? deskWith(carrying).bounds : layout.deskBounds;

/** The stretches of rows a frame can be drawn around. */
export function rowBounds(
  layout: RackLayout,
  { rowId, xHp, hp }: { rowId: string; xHp: number; hp: number },
): Bounds | null {
  const row = layout.rowById.get(rowId);
  return row ? { x: xHp * HP_MM, y: row.bounds.y + 2, width: hp * HP_MM, height: row.bounds.height - 4 } : null;
}
