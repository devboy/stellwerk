import type { Definition, Instance, Project } from '../generated/contracts.ts';
import { HP_MM } from '../generated/contracts.ts';
import { indexProject } from '../model/projectIndex.ts';
import type { Bounds, Point } from './camera.ts';
import { rowFills, type RowFill } from '../model/rows.ts';
import { isReal } from '../model/placement.ts';

/** Free height above each row that carries the module names. */
export const TITLE_STRIP_MM = 16;
export const CASE_WALL_MM = 8;
const DESK_GAP_MM = 30;
const DESK_PADDING_MM = 9;
const DESK_ITEM_GAP_MM = 12;
const DESK_MIN_WIDTH_MM = 110;
/** Room for the name and state of a module on the desk, which may be far narrower than they are. */
const DESK_CAPTION_MM = 84;

export type RowLayout = RowFill & { bounds: Bounds };
export type RackLayout = {
  /** The whole case, from wall to wall. */
  caseBounds: Bounds;
  rows: readonly RowLayout[];
  rowById: ReadonlyMap<string, RowLayout>;
  /** Modules that are not installed, in the order they lie on the desk. */
  deskItems: readonly Instance[];
  deskBounds: Bounds;
  /** Case and desk together: everything there is to see. */
  content: Bounds;
  /** The rack itself with its desk: what the camera is put around first, also where there is more to see. */
  home: Bounds;
  /** On a desk, where each thing is. */
  things?: ReadonlyMap<string, Bounds>;
  /** Where every shown module's panel is. */
  modules: ReadonlyMap<string, Bounds>;
};

export function moduleSize(definition: Definition) {
  return { width: definition.hp * HP_MM, height: definition.panelHeightMm };
}

export function contains(bounds: Bounds, point: Point) {
  return (
    point.x >= bounds.x &&
    point.x <= bounds.x + bounds.width &&
    point.y >= bounds.y &&
    point.y <= bounds.y + bounds.height
  );
}

export function union(a: Bounds, b: Bounds): Bounds {
  const x = Math.min(a.x, b.x),
    y = Math.min(a.y, b.y);
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  };
}

/** The picture of a desk without a rack: no case, no row and nothing of a rack's own, only where the things are. */
export function caseless(content: Bounds, things: ReadonlyMap<string, Bounds>): RackLayout {
  const nothing = { x: content.x, y: content.y, width: 0, height: 0 };
  return {
    caseBounds: nothing,
    rows: [],
    rowById: new Map(),
    deskItems: [],
    deskBounds: nothing,
    content,
    home: content,
    things,
    modules: new Map(),
  };
}

/** The panel's place in a row, centred between the rails. */
export function placedBounds(row: RowLayout, definition: Definition, xHp: number): Bounds {
  const size = moduleSize(definition);
  return { x: xHp * HP_MM, y: row.bounds.y + Math.max(0, (row.bounds.height - size.height) / 2), ...size };
}

/** Lays gear out on the desk in columns beside the case, one shelf per rack row. */
export function deskLayout(
  definitions: readonly Definition[],
  caseBounds: Bounds,
  rows: readonly RowLayout[],
): { bounds: Bounds; items: Bounds[] } {
  const left = caseBounds.x + caseBounds.width + DESK_GAP_MM;
  const shelves = Math.max(1, rows.length);
  const shelfTop = (index: number) => rows[index]?.bounds.y ?? caseBounds.y + CASE_WALL_MM + TITLE_STRIP_MM;
  const items: Bounds[] = [];
  let x = left + DESK_PADDING_MM;
  for (let first = 0; first < definitions.length; first += shelves) {
    const column = definitions.slice(first, first + shelves);
    column.forEach((definition, shelf) => items.push({ x, y: shelfTop(shelf), ...moduleSize(definition) }));
    x += Math.max(DESK_CAPTION_MM, ...column.map(definition => moduleSize(definition).width)) + DESK_ITEM_GAP_MM;
  }
  const width = Math.max(DESK_MIN_WIDTH_MM, x - DESK_ITEM_GAP_MM + DESK_PADDING_MM - left);
  return { bounds: { x: left, y: caseBounds.y, width, height: caseBounds.height }, items };
}

/** The flat picture of the project in millimetres. HP 0 of every row lies at x = 0. */
export function layoutRack(project: Project): RackLayout {
  const { definitionOf, drawn, placements } = indexProject(project);
  let y = CASE_WALL_MM;
  const rows = rowFills(project).map((fill): RowLayout => {
    const bounds = { x: 0, y: y + TITLE_STRIP_MM, width: fill.row.capacityHp * HP_MM, height: fill.row.pitchMm };
    y = bounds.y + bounds.height;
    return { ...fill, bounds };
  });
  const rowById = new Map(rows.map(item => [item.row.id, item]));
  const caseBounds = {
    x: -CASE_WALL_MM,
    y: 0,
    width: Math.max(0, ...rows.map(item => item.bounds.width)) + CASE_WALL_MM * 2,
    height: y + CASE_WALL_MM,
  };

  const modules = new Map<string, Bounds>();
  for (const placement of project.case.placements) {
    const definition = definitionOf(placement.instanceId),
      row = rowById.get(placement.rowId);
    if (definition && row) modules.set(placement.instanceId, placedBounds(row, definition, placement.xHp));
  }
  const deskItems = project.instances.filter(
    instance => isReal(instance) && !placements.has(instance.id) && !!drawn(instance),
  );
  // Beside whatever sticks out of the case, such as modules that would not fit a narrower one.
  const reach = Math.max(caseBounds.x + caseBounds.width, ...[...modules.values()].map(({ x, width }) => x + width));
  const desk = deskLayout(
    deskItems.map(instance => drawn(instance)!),
    { ...caseBounds, width: reach - caseBounds.x },
    rows,
  );
  deskItems.forEach((instance, index) => modules.set(instance.id, desk.items[index]));
  const content = union(caseBounds, desk.bounds);
  return {
    caseBounds,
    rows,
    rowById,
    deskItems,
    deskBounds: desk.bounds,
    content,
    home: content,
    modules,
  };
}

/** A row for the pointer: its panels and the names above them, so that rows leave no dead strip between them. */
export function rowReach({ bounds }: RowLayout): Bounds {
  return { ...bounds, y: bounds.y - TITLE_STRIP_MM, height: bounds.height + TITLE_STRIP_MM };
}
