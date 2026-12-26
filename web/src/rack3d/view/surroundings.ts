import * as THREE from 'three';
import type { Place } from '../../generated/contracts.ts';
import { caseOutline, frameAt, middleOf } from '../../model/desk/outline.ts';
import type { CableStand } from '../cableStand.ts';
import { furnitureBlockers } from '../deskGear.ts';
import { solidAt, tabletop, type Obstacle } from '../obstacles.ts';
import { partSolids } from '../partObstacles.ts';
import type { Picker } from '../picker.ts';
import type { Room } from '../room.ts';
import { planWorkspace, type WorkspaceLayout } from '../workspaceLayout.ts';
import type { RackModel } from './rackModel.ts';

/** A rack and where it stands on the desk. The middle of the first one is the middle of the desk. */
export type Standing = { rack: RackModel; place: Place };

/** Everything that is no rack's own: the desk, the room around it and the cable holder, fitted to what stands there. */
export type Surroundings = {
  /** Builds every rack, stands it at its place and fits the rest around them. Can pause wherever it yields. */
  arrange(): Generator<void, void>;
  readonly layout: WorkspaceLayout;
  /** The space the cable holder takes in the world. It is screwed to the first rack and goes where that goes. */
  holderBounds(): THREE.Box3;
  /** What cables must not go through: the racks, the desk and the cable holder. */
  readonly obstacles: readonly Obstacle[];
  /** What cables hang over while no module moves: all obstacles and the knobs. */
  restingObstacles(): readonly Obstacle[];
  /** The same as last worked out. */
  readonly hungOver: readonly Obstacle[];
};

export type SurroundingParts = {
  racks(): readonly Standing[];
  stand: CableStand;
  /** What the cable holder hangs in. */
  holder: THREE.Object3D;
  room: Room;
  picker: Picker;
  studioVisible(): boolean;
};

export function createSurroundings({
  racks,
  stand,
  holder,
  room,
  picker,
  studioVisible,
}: SurroundingParts): Surroundings {
  let layout: WorkspaceLayout | undefined,
    key = '',
    obstacles: Obstacle[] = [];
  let resting: { key: string; solids: Obstacle[] } = { key: '', solids: [] };

  /** The world is the frame of the first rack; the others are turned about their middle and put where their place says. */
  const putInPlace = (all: readonly Standing[]) => {
    const [first] = all,
      origin = middleOf(caseOutline(first!.rack.cabinet.bounds));
    for (const { rack, place } of all) {
      const { x, z, yaw } = frameAt(caseOutline(rack.cabinet.bounds), place, origin);
      rack.object.position.set(x, first!.rack.layout.topY - rack.layout.topY, z);
      rack.object.rotation.y = yaw;
      rack.object.updateMatrixWorld(true);
    }
    holder.position.copy(first!.rack.object.position);
    holder.quaternion.copy(first!.rack.object.quaternion);
    holder.updateMatrixWorld(true);
  };

  return {
    *arrange() {
      const all = racks();
      for (const { rack } of all) yield* rack.arrange();
      putInPlace(all);
      const [first, ...others] = all.map(({ rack }) => rack.footprint());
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
      );
      const nextKey = JSON.stringify([next.desk, ...all.map(({ rack, place }) => [rack.key, place])]);
      if (nextKey !== key) {
        key = nextKey;
        layout = next;
        stand.arrange(all[0]!.rack.cabinet, next.desk.topY);
        obstacles = [
          ...all.flatMap(({ rack }) => rack.solids()),
          tabletop(next.desk, next.desk.topY),
          solidAt(stand.obstacle(), holder.matrixWorld),
        ];
      }
      const { min, max } = first!.case;
      yield* room.arrange(
        layout!,
        new THREE.Vector3((min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2),
        studioVisible(),
      );
      picker.setBlockers([
        ...all.flatMap(({ rack }) => rack.blockers()),
        ...(studioVisible() ? furnitureBlockers(layout!) : []),
      ]);
    },
    get layout() {
      return layout!;
    },
    holderBounds: () => stand.bounds().applyMatrix4(holder.matrixWorld),
    get obstacles() {
      return obstacles;
    },
    restingObstacles() {
      const panels = racks().flatMap(({ rack }) => [...rack.panels.values()]);
      // Working this out is only worth it if something cables could rest on has moved.
      const key = panels
        .map(
          ({ instanceId, object }) =>
            `${instanceId}:${object.matrixWorld.elements.map(value => value.toFixed(2)).join()}`,
        )
        .join('|');
      if (key !== resting.key || resting.solids[0] !== obstacles[0])
        resting = { key, solids: [...obstacles, partSolids(panels)] };
      return resting.solids;
    },
    get hungOver() {
      return resting.solids;
    },
  };
}
