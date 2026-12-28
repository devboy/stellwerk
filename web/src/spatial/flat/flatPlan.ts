import { SPEAKERS, type Project } from '../../generated/contracts.ts';
import { topDepthMm } from '../../hardware/gearFace.ts';
import { scoped } from '../../model/desk/ends.ts';
import { deskPatch } from '../../model/desk/wiring.ts';
import type { Patched } from '../../model/patched.ts';
import { joinedDesk, layBoard, type Board } from '../../rack2d/board.ts';
import { toWorld, type Bounds, type Point } from '../../rack2d/camera.ts';
import { hangingCurve, pluggedCables } from '../../rack2d/plugs.ts';
import { layoutRack, union, type RackLayout } from '../../rack2d/rackLayout.ts';
import { speakersShown } from '../../rack2d/speakers.ts';
import type { FlatView } from '../../rack3d/view/specialViews.ts';
import type { DeskScene } from '../../views/desk.ts';

/**
 * The flat picture, in millimetres with Y down, and the part of it that is on the screen: where everything that the flat
 * view draws belongs on it, under the ids the room knows it by.
 */
export type FlatPlan = {
  modules: ReadonlyMap<string, Bounds>;
  /** Modules in the order in which they set off: row by row from the top, what lies on the desk last. */
  rows: readonly (readonly string[])[];
  cables: ReadonlyMap<string, readonly Point[]>;
  /** Cables into the speakers, which stay in the room: they go out with it. */
  fading: ReadonlySet<string>;
  /** All that is drawn of the things. */
  extent: Bounds;
  /** What the screen shows of it. */
  seen: { middle: Point; height: number };
};

const CABLE_POINTS = 44;

export function planFlat(project: Project, { camera, size }: FlatView, desk?: DeskScene | null): FlatPlan {
  const rack = layoutRack(project),
    board = desk ? layBoard(desk.things, desk.atHand, speakersShown(desk), rack) : null,
    drawn = board ? onBoard(project, desk!, board) : alone(project, rack);
  const fading = new Set(
    (desk?.cables ?? []).filter(({ from, to }) => from.thing === SPEAKERS || to.thing === SPEAKERS).map(({ id }) => id),
  );
  return {
    ...drawn,
    fading,
    cables: new Map(
      pluggedCables(drawn.wiring, drawn.panels).flatMap(({ cable, from, to }) =>
        fading.has(cable.id) ? [] : [[cable.id, sample(hangingCurve(from, to))] as const],
      ),
    ),
    seen: { middle: toWorld(camera, { x: size.width / 2, y: size.height / 2 }), height: size.height / camera.scale },
  };
}

/** What is drawn, with what the cables are plugged into: a device moves as one piece, but its jacks are on its sides. */
type Drawn = Pick<FlatPlan, 'modules' | 'rows' | 'extent'> & { wiring: Patched; panels: ReadonlyMap<string, Bounds> };

/** The ids of a rack's modules row by row, the ones on its desk apart. */
const rowsOf = (project: Project, { rows, deskItems }: RackLayout) => ({
  rows: rows.map(({ row }) =>
    project.case.placements.filter(({ rowId }) => rowId === row.id).map(({ instanceId }) => instanceId),
  ),
  desk: deskItems.map(({ id }) => id),
});

/** What a rack draws: its case, and its own desk while something lies there. */
const drawnOf = ({ caseBounds, deskBounds, deskItems }: RackLayout) =>
  deskItems.length ? union(caseBounds, deskBounds) : caseBounds;

function alone(project: Project, layout: RackLayout): Drawn {
  const { rows, desk } = rowsOf(project, layout);
  const { modules } = layout;
  return { modules, panels: modules, rows: [...rows, desk], extent: drawnOf(layout), wiring: project };
}

/** Every rack's rows set off together, top with top; devices go with what lies loose. */
function onBoard(project: Project, desk: DeskScene, { layout, others }: Board): Drawn {
  const joined = joinedDesk(desk.atHand, project, layout.modules, others);
  const racks = [rowsOf(project, layout)],
    loose: string[] = [],
    modules = new Map(joined.modules),
    extents = [drawnOf(layout)];
  for (const other of others) {
    const { id } = other.thing;
    if (other.kind === 'rack') {
      const { rows, desk: lying } = rowsOf(other.thing.project, other.layout),
        own = (ids: readonly string[]) => ids.map(module => scoped(id, module));
      racks.push({ rows: rows.map(own), desk: own(lying) });
      extents.push(drawnOf(other.layout));
      continue;
    }
    // A device goes as one piece: its top, with the back folded out flat behind it.
    for (const { side } of other.layout.parts) modules.delete(scoped(id, side));
    const gear = desk.things.find(thing => thing.id === id),
      top = other.layout.parts.find(({ side }) => side === 'top')?.panel;
    if (gear?.kind === 'gear' && top) {
      const { body } = gear.gear;
      modules.set(id, {
        x: top.x + (top.width - body.widthMm) / 2,
        y: top.y - body.heightMm,
        width: body.widthMm,
        height: topDepthMm(body) + body.heightMm,
      });
    }
    // The speakers don't travel: theirs in the room go dark, and those of the picture come up with it.
    if (id !== SPEAKERS) loose.push(id);
    extents.push(other.layout.extent);
  }
  const height = Math.max(...racks.map(({ rows }) => rows.length));
  const rows = Array.from({ length: height }, (_, row) => racks.flatMap(rack => rack.rows[row] ?? []));
  return {
    modules,
    panels: joined.modules,
    rows: [...rows, [...racks.flatMap(rack => rack.desk), ...loose]],
    extent: extents.reduce(union),
    wiring: {
      ...joined.project,
      patch: { paths: [], connections: wiredOnBoard(project, desk, others) },
    },
  };
}

/** The desk's cables, each end at the side of a device that has its jack. */
function wiredOnBoard(project: Patched, desk: DeskScene, others: Board['others']) {
  const onSide = ({ instanceId, portId }: { instanceId: string; portId: string }) => {
    const gear = others.find(other => other.kind === 'gear' && other.thing.id === instanceId);
    const side =
      gear?.kind === 'gear'
        ? gear.layout.parts.find(({ definition }) => definition.ports.some(({ id }) => id === portId))?.side
        : undefined;
    return { instanceId: side ? scoped(instanceId, side) : instanceId, portId };
  };
  return deskPatch(project, desk).patch.connections.map(cable => ({
    ...cable,
    from: onSide(cable.from),
    to: onSide(cable.to),
  }));
}

function sample([a, b, c, d]: readonly [Point, Point, Point, Point]): Point[] {
  return Array.from({ length: CABLE_POINTS }, (_, index) => {
    const t = index / (CABLE_POINTS - 1),
      s = 1 - t,
      at = (axis: 'x' | 'y') =>
        s * s * s * a[axis] + 3 * s * s * t * b[axis] + 3 * s * t * t * c[axis] + t * t * t * d[axis];
    return { x: at('x'), y: at('y') };
  });
}
