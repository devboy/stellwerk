import * as THREE from 'three';
import type { Project } from '../../generated/contracts.ts';
import type { createCaseKit } from '../body/kit.ts';
import { buildCabinet, type Cabinet } from '../cabinet.ts';
import type { CableStand } from '../cableStand.ts';
import { cableObstacles, planDesk, pointerBlockers } from '../deskGear.ts';
import { DRAW_ORDER } from '../drawOrder.ts';
import type { ExternalGear } from '../externalGear.ts';
import type { RowSurface } from '../highlights.ts';
import type { ModuleLayer } from '../moduleLayer.ts';
import type { Obstacle } from '../obstacles.ts';
import { partSolids } from '../partObstacles.ts';
import type { PickPanel, Picker } from '../picker.ts';
import type { Room } from '../room.ts';
import { mergeStaticMeshes } from '../staticMerge.ts';
import type { WorkspaceLayout } from '../workspaceLayout.ts';
import type { Scene3DProps } from './updates.ts';

/** The rack as the project has it, built: the case, the desk beside it, and every module where it belongs. */
export type RackModel = {
  /** Builds the case and the room around it. Can pause wherever it yields. Everything below needs it to have run. */
  arrangeSurroundings(): Generator<void, void>;
  /** Builds and places the modules. With `readableOnly`, only those whose prints have arrived. */
  syncModules(readableOnly: boolean): Generator<void, void>;
  /** Takes over the panels of all modules and gear, for pointing at them. */
  adoptPanels(): void;
  readonly isBuilt: boolean;
  readonly cabinet: Cabinet;
  readonly layout: WorkspaceLayout;
  /** Changes whenever the case is built anew. */
  readonly caseKey: string;
  readonly panels: ReadonlyMap<string, PickPanel>;
  rowSurface: RowSurface;
  /** What cables must not go through: the case, the desk and the cable holder. */
  readonly obstacles: readonly Obstacle[];
  /** What cables hang over while no module moves: all obstacles and the knobs. */
  restingObstacles(): readonly Obstacle[];
  /** The same as last worked out. */
  readonly hungOver: readonly Obstacle[];
  /** Whether the ray meets the body of the case. */
  hitsCase(ray: THREE.Ray): boolean;
  dispose(): void;
};

export type ModelParts = {
  rack: THREE.Group;
  caseKit: ReturnType<typeof createCaseKit>;
  modules: ModuleLayer;
  external: ExternalGear;
  stand: CableStand;
  room: Room;
  picker: Picker;
  props(): Scene3DProps;
};

const caseKeyOf = ({ case: { body, banks, rows } }: Project) => JSON.stringify([body, banks, rows]);

export function createRackModel({
  rack,
  caseKit,
  modules,
  external,
  stand,
  room,
  picker,
  props,
}: ModelParts): RackModel {
  let cabinet: Cabinet | undefined,
    meshes: THREE.Group | undefined,
    caseKey = '';
  let layout: WorkspaceLayout | undefined,
    layoutKey = '';
  let obstacles: Obstacle[] = [],
    panels = new Map<string, PickPanel>();
  let resting: { key: string; solids: Obstacle[] } = { key: '', solids: [] };

  const takeDownCase = () => {
    if (!cabinet || !meshes) return;
    rack.remove(cabinet.object, meshes);
    meshes.traverse(child => {
      if (child instanceof THREE.Mesh) child.geometry.dispose();
    });
    cabinet.dispose();
  };
  return {
    *arrangeSurroundings() {
      const { project, studioEnvironment = true } = props(),
        nextCaseKey = caseKeyOf(project);
      if (nextCaseKey !== caseKey) {
        takeDownCase();
        caseKey = nextCaseKey;
        cabinet = buildCabinet(project, caseKit);
        meshes = mergeStaticMeshes(cabinet.object, DRAW_ORDER.case);
        rack.add(cabinet.object, meshes);
        yield;
      }
      const nextLayout = planDesk(project, cabinet!, layout);
      const nextLayoutKey = `${caseKey}${JSON.stringify([nextLayout.desk, ...nextLayout.gear.values()])}`;
      if (nextLayoutKey !== layoutKey) {
        layoutKey = nextLayoutKey;
        layout = nextLayout;
        stand.arrange(cabinet!, layout.desk.topY);
        obstacles = [...cableObstacles(cabinet!, layout), stand.obstacle()];
      }
      yield* room.arrange(layout!, cabinet!, studioEnvironment);
      picker.setBlockers(pointerBlockers(cabinet!, layout!, studioEnvironment));
    },
    *syncModules(readableOnly) {
      const { project, presentation } = props();
      yield* modules.sync({
        project,
        cabinet: cabinet!,
        layout: layout!,
        readableOnly,
        faceplateOpacity: presentation?.faceplateOpacity ?? 1,
      });
    },
    adoptPanels() {
      external.sync(props().project, layout!);
      panels = new Map([...modules.panels(), ...external.panels()].map(panel => [panel.instanceId, panel]));
      picker.setPanels([...panels.values()]);
    },
    get isBuilt() {
      return cabinet !== undefined;
    },
    get cabinet() {
      return cabinet!;
    },
    get layout() {
      return layout!;
    },
    get caseKey() {
      return caseKey;
    },
    get panels() {
      return panels;
    },
    rowSurface(rowId) {
      const row = props().project.case.rows.find(({ id }) => id === rowId),
        bank = row && cabinet?.bankGroups.get(row.bankId);
      return row && bank
        ? { host: bank, left: cabinet!.bankLeftOffsets.get(row.bankId) ?? 0, top: -row.offsetMm, height: row.pitchMm }
        : null;
    },
    get obstacles() {
      return obstacles;
    },
    restingObstacles() {
      // Working this out is only worth it if something cables could rest on has moved.
      const key = [...panels.values()]
        .map(
          ({ instanceId, object }) =>
            `${instanceId}:${object.matrixWorld.elements.map(value => value.toFixed(2)).join()}`,
        )
        .join('|');
      if (key !== resting.key || resting.solids[0] !== obstacles[0])
        resting = { key, solids: [...obstacles, partSolids(panels.values())] };
      return resting.solids;
    },
    get hungOver() {
      return resting.solids;
    },
    // The case's plain meshes are baked together; what has to stay separate is still in the cabinet.
    hitsCase: ray =>
      !!meshes && new THREE.Raycaster(ray.origin, ray.direction).intersectObjects([meshes, cabinet!.object]).length > 0,
    dispose: takeDownCase,
  };
}
