import { arrangementOf } from '../cableFrames.ts';
import * as THREE from 'three';
import { frameAt, middleOf, type Point, type Rect } from '../../model/desk/outline.ts';
import type { DeskScene } from '../../views/desk.ts';
import { DESK_GRID } from '../../generated/contracts.ts';
import { yawOf } from '../../model/desk/place.ts';
import type { CableStand } from '../cableStand.ts';
import { furnitureBlockers } from '../deskGear.ts';
import { solidAt, tabletop, type Obstacle } from '../obstacles.ts';
import { partSolids } from '../partObstacles.ts';
import type { Lit } from '../lighting.ts';
import type { Picker } from '../picker.ts';
import type { Room } from '../room.ts';
import { planWorkspace, type WorkspaceLayout } from '../workspaceLayout.ts';
import { studioSet } from '../../model/desk/decor.ts';
import { studioBodies, withStudio, type StudioBody } from './deskStudio.ts';
import type { DeskThings, Standing } from './deskThings.ts';
import type { SpeakerJacks } from './speakerJacks.ts';

/** Everything that is no thing's own: the desk, the room around it and the cable holder, fitted to what stands there. */
export type Surroundings = {
  /** Builds everything that stands, puts it in its place and fits the rest around it. Can pause wherever it yields. */
  arrange(): Generator<void, void>;
  readonly layout: WorkspaceLayout;
  /** Where the middle of the first thing is in the world, from which the places on the desk count. */
  readonly origin: Point;
  /** The top of the desk, counted from that middle. */
  top(): Rect;
  /** Holds things this high above the desk. Returns whether any of them moved. */
  lift(above: (thing: string) => number): boolean;
  /** The space the cable holder takes in the world. It is screwed to the first rack and goes where that goes. */
  holderBounds(): THREE.Box3;
  /** Whether the holder stands on the desk by itself instead. */
  /** The things of the studio on the desk that can be moved, while there is a desk. */
  studio(): StudioBody[];
  holderApart(): boolean;
  /** Takes the jacks of the speakers along while the room glides. */
  follow(): void;
  /** Takes the jacks of faded speakers out of the picture with them. */
  hideSpeakers(gone: readonly boolean[]): void;
  /** Names what stands around, as far as a thing's own cables care; see `arrangementOf`. */
  readonly arranged: string;
  /** What cables must not go through: the things, the desk and the cable holder. */
  readonly obstacles: readonly Obstacle[];
  /** What cables hang over while nothing moves: all obstacles and the knobs. */
  restingObstacles(): readonly Obstacle[];
  /** The same as last worked out. */
  readonly hungOver: readonly Obstacle[];
};

export type SurroundingParts = {
  things: DeskThings;
  stand: CableStand;
  /** What the cable holder hangs in. */
  holder: THREE.Object3D;
  speakers: SpeakerJacks;
  /** What the desk shows on its own top, in the desk's own millimetres. */
  overlay: THREE.Object3D;
  room: Room;
  picker: Picker;
  desk(): DeskScene | null;
  studioVisible(): boolean;
  /** Names what is open, so that the room glides only while that stays the same. */
  opened(): string;
};

/** The light is made for the first thing; everything else is added to it. */
function litBy(first: THREE.Box3, others: readonly THREE.Box3[]): Lit {
  const added = others.length ? others.reduce((box, taken) => box.union(taken), new THREE.Box3()) : null,
    { x, y, z } = (added ?? first).clone().union(first).getCenter(new THREE.Vector3());
  return { own: first, added, middle: { x, y, z } };
}

export function createSurroundings({
  things,
  stand,
  holder,
  speakers,
  overlay,
  room,
  picker,
  desk,
  studioVisible,
  opened,
}: SurroundingParts): Surroundings {
  let layout: WorkspaceLayout | undefined,
    key = '',
    origin: Point = { x: 0, z: 0 },
    lit: Lit,
    obstacles: Obstacle[] = [],
    arranged = '';
  let resting: { key: string; solids: Obstacle[] } = { key: '', solids: [] };

  /** The world is the frame of the first thing; all are turned about their middle and put where their place says. */
  const putInPlace = (all: readonly Standing[]) => {
    const first = all[0]!.unit;
    origin = middleOf(first.outline());
    for (const { unit, place } of all) {
      const { x, z, yaw } = frameAt(unit.outline(), place, origin);
      unit.object.position.set(x, first.floor - unit.floor, z);
      // All of it, as a view may have a device elsewhere, smaller and tilted, and the room is measured from here.
      unit.object.rotation.set(0, yaw, 0);
      unit.object.scale.setScalar(1);
      unit.object.updateMatrixWorld(true);
    }
    putUpHolder(all);
  };

  /** The frame the holder hangs or stands in: that of the first rack, or of the spot on the desk its stand was put on. */
  const putUpHolder = (all: readonly Standing[]) => {
    const rack = all.find(item => item.kind === 'rack')!.unit,
      stand = desk()?.holder?.stand;
    if (stand) {
      holder.position.set(origin.x + stand.x * DESK_GRID.stepMm, 0, origin.z + stand.z * DESK_GRID.stepMm);
      holder.rotation.set(0, yawOf(stand.turn), 0);
    } else {
      holder.position.copy(rack.object.position);
      holder.quaternion.copy(rack.object.quaternion);
    }
    holder.updateMatrixWorld(true);
  };

  const setup = () => ({ right: desk()?.holder?.right, apart: !!desk()?.holder?.stand });

  return {
    *arrange() {
      const all = things.update();
      for (const { unit } of all) yield* unit.arrange();
      putInPlace(all);
      const [first, ...others] = all.map(({ unit }) => unit.footprint());
      const shown = desk();
      const next = planWorkspace(
        first!.case,
        first!.beside,
        others.flatMap(({ case: taken, beside }) => [
          taken,
          ...[...beside.gear.values()].map(({ x, z, width, depth }) => ({
            min: { x, y: taken.min.y, z },
            max: { x: x + width, y: taken.min.y, z: z + depth },
          })),
        ]),
        studioSet(shown?.studio, origin),
      );
      const nextKey = JSON.stringify([
        next.desk,
        shown?.studio,
        shown?.holder,
        ...all.map(({ unit, place }) => [unit.key, place]),
      ]);
      // While a thing is moved, cables go on resting on what they did; all of them hang anew once it is down.
      if (!layout || (nextKey !== key && !shown?.inHand)) {
        key = nextKey;
        // The light stays where it is while a thing is carried about under it.
        lit = litBy(
          first!.case,
          others.map(({ case: taken }) => taken),
        );
        const rack = all.find(item => item.kind === 'rack')!.unit;
        stand.arrange(rack.cabinet, next.desk.topY, setup());
        arranged = arrangementOf(
          next.desk.topY,
          all.map(({ unit }) => unit.key),
        );
        obstacles = [
          ...all.flatMap(({ unit }) => unit.solids()),
          tabletop(next.desk, next.desk.topY),
          solidAt(stand.obstacle(), holder.matrixWorld),
        ];
      }
      // The desk and the room are fitted to the first thing, and stay put while one is carried about on them.
      // What of the studio is carried follows the hand.
      layout = layout && shown?.inHand ? withStudio(layout, next) : next;
      overlay.position.set(origin.x, next.desk.topY, origin.z);
      overlay.updateMatrixWorld(true);
      yield* room.arrange(layout, lit, studioVisible(), opened());
      // The speakers can be patched once there is a desk.
      // The speakers are part of the surroundings: without those there is nothing their jacks would be on.
      speakers.show(!!shown && studioVisible());
      speakers.arrange(layout);
      picker.setBlockers([
        ...all.flatMap(({ unit }) => unit.blockers()),
        ...(studioVisible() ? furnitureBlockers(layout) : []),
      ]);
    },
    hideSpeakers: gone => void speakers.hide(gone),
    follow() {
      speakers.arrange(room.shown());
    },
    get layout() {
      return layout!;
    },
    get origin() {
      return origin;
    },
    top() {
      const { minX, maxX, minZ, maxZ } = layout!.desk;
      return { minX: minX - origin.x, maxX: maxX - origin.x, minZ: minZ - origin.z, maxZ: maxZ - origin.z };
    },
    lift(above) {
      const all = things.standing(),
        floor = all[0]!.unit.floor;
      let moved = false;
      for (const { id, unit } of all) {
        const y = floor - unit.floor + (id === null ? 0 : above(id));
        if (unit.object.position.y === y) continue;
        unit.object.position.y = y;
        unit.object.updateMatrixWorld(true);
        moved = true;
      }
      return moved;
    },
    studio: () =>
      desk() && layout
        ? studioBodies(
            layout,
            studioVisible() ? room.studioThing : null,
            stand.frame().applyMatrix4(holder.matrixWorld),
          )
        : [],
    holderApart: () => stand.apart(),
    holderBounds: () => stand.bounds().applyMatrix4(holder.matrixWorld),
    get obstacles() {
      return obstacles;
    },
    get arranged() {
      return arranged;
    },
    restingObstacles() {
      const panels = things.standing().flatMap(({ unit }) => [...unit.panels.values()]);
      // Working this out is only worth it if something cables could rest on has moved.
      const moved = panels
        .map(
          ({ instanceId, object }) =>
            `${instanceId}:${object.matrixWorld.elements.map(value => value.toFixed(2)).join()}`,
        )
        .join('|');
      if (moved !== resting.key || resting.solids[0] !== obstacles[0])
        resting = { key: moved, solids: [...obstacles, partSolids(panels)] };
      return resting.solids;
    },
    get hungOver() {
      return resting.solids;
    },
  };
}
