import * as THREE from 'three';
import type { Project } from '../../generated/contracts.ts';
import { caseOutline } from '../../model/desk/outline.ts';
import type { createCaseKit } from '../body/kit.ts';
import { buildCabinet, type Cabinet } from '../cabinet.ts';
import { caseBlockers, planBeside, rackSolids } from '../deskGear.ts';
import { DRAW_ORDER } from '../drawOrder.ts';
import { createExternalGear, type ExternalGear } from '../externalGear.ts';
import { createHardwareBatches, type HardwareBatches } from '../hardwareBatches.ts';
import type { RowSurface } from '../highlights.ts';
import { createModuleLayer, type ModuleLayer } from '../moduleLayer.ts';
import { solidAt, type Obstacle } from '../obstacles.ts';
import type { PickPanel } from '../picker.ts';
import { blockerAt, type RayBlocker } from '../rayBlockers.ts';
import { mergeStaticMeshes } from '../staticMerge.ts';
import type { Bounds3, RackLayout, SurfaceRect } from '../workspaceLayout.ts';
import type { HardwareLibraries } from './hardware.ts';

/**
 * One rack as the project has it, built: the case, every module where it belongs and the gear beside it. All of it hangs
 * under `object` and is placed in that frame, so the rack can stand anywhere on the desk and face any way.
 */
export type RackModel = {
  object: THREE.Group;
  modules: ModuleLayer;
  external: ExternalGear;
  /** The knobs, jacks and screws of all of them. */
  batches: HardwareBatches;
  /** Builds the case and finds the gear its place. Can pause wherever it yields. Everything below needs it to have run. */
  arrange(): Generator<void, void>;
  /** Builds and places the modules. With `readableOnly`, only those whose prints have arrived. */
  syncModules(readableOnly: boolean): Generator<void, void>;
  /** Takes over the panels of all modules and gear, for pointing at them. */
  adoptPanels(): void;
  readonly isBuilt: boolean;
  readonly cabinet: Cabinet;
  readonly layout: RackLayout;
  /** Changes whenever the case is built anew. */
  readonly caseKey: string;
  /** Changes whenever the case is built anew or the gear lies elsewhere. */
  readonly key: string;
  readonly panels: ReadonlyMap<string, PickPanel>;
  rowSurface: RowSurface;
  /** What the case takes of the world, and where what lies beside it is in the world, along the desk's edges. */
  footprint(): { case: Bounds3; beside: Pick<RackLayout, 'gear' | 'dropArea'> };
  /** What cables must not go through, in the world. */
  solids(): Obstacle[];
  /** What hides what lies behind it from a pointer, in the world. */
  blockers(): RayBlocker[];
  /** Whether the ray meets the body of the case. */
  hitsCase(ray: THREE.Ray): boolean;
  dispose(): void;
};

export type ModelParts = {
  libraries: HardwareLibraries;
  caseKit: ReturnType<typeof createCaseKit>;
  project(): Project;
  faceplateOpacity(): number;
};

const caseKeyOf = ({ case: { body, banks, rows } }: Project) => JSON.stringify([body, banks, rows]);

export function createRackModel({ libraries, caseKit, project, faceplateOpacity }: ModelParts): RackModel {
  const object = new THREE.Group();
  object.name = 'rack-unit';
  const batches = createHardwareBatches(libraries.shapes, libraries.surfaces),
    modules = createModuleLayer(libraries.kit, batches),
    external = createExternalGear(batches);
  // Its instances carry where they are in the world, so it stays at the origin of the world wherever the rack stands.
  batches.object.matrixWorldAutoUpdate = false;
  object.add(modules.object, external.object, batches.object);

  let cabinet: Cabinet | undefined,
    meshes: THREE.Group | undefined,
    caseKey = '',
    key = '';
  let layout: RackLayout | undefined,
    panels = new Map<string, PickPanel>();

  const takeDownCase = () => {
    if (!cabinet || !meshes) return;
    object.remove(cabinet.object, meshes);
    meshes.traverse(child => {
      if (child instanceof THREE.Mesh) child.geometry.dispose();
    });
    cabinet.dispose();
  };
  return {
    object,
    modules,
    external,
    batches,
    *arrange() {
      const shown = project(),
        nextCaseKey = caseKeyOf(shown);
      if (nextCaseKey !== caseKey) {
        takeDownCase();
        caseKey = nextCaseKey;
        cabinet = buildCabinet(shown, caseKit);
        meshes = mergeStaticMeshes(cabinet.object, DRAW_ORDER.case);
        object.add(cabinet.object, meshes);
        yield;
      }
      const next = planBeside(project(), cabinet!, layout);
      const nextKey = `${caseKey}${JSON.stringify([next.dropArea, ...next.gear.values()])}`;
      if (nextKey !== key) {
        key = nextKey;
        layout = next;
      }
    },
    *syncModules(readableOnly) {
      yield* modules.sync({
        project: project(),
        cabinet: cabinet!,
        layout: layout!,
        readableOnly,
        faceplateOpacity: faceplateOpacity(),
      });
    },
    adoptPanels() {
      external.sync(project(), layout!);
      panels = new Map([...modules.panels(), ...external.panels()].map(panel => [panel.instanceId, panel]));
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
    get key() {
      return key;
    },
    get panels() {
      return panels;
    },
    rowSurface(rowId) {
      const row = project().case.rows.find(({ id }) => id === rowId),
        bank = row && cabinet?.bankGroups.get(row.bankId);
      return row && bank
        ? { host: bank, left: cabinet!.bankLeftOffsets.get(row.bankId) ?? 0, top: -row.offsetMm, height: row.pitchMm }
        : null;
    },
    footprint() {
      const { topY, gear, dropArea } = layout!;
      const inWorld = ({ minX, maxX, minZ, maxZ }: SurfaceRect) =>
        caseOutline(
          new THREE.Box3(new THREE.Vector3(minX, topY, minZ), new THREE.Vector3(maxX, topY, maxZ)).applyMatrix4(
            object.matrixWorld,
          ),
        );
      const slots = [...gear].map(([id, { x, z, width, depth }]) => {
        const at = inWorld({ minX: x, maxX: x + width, minZ: z, maxZ: z + depth });
        return [id, { id, x: at.minX, z: at.minZ, width: at.maxX - at.minX, depth: at.maxZ - at.minZ }] as const;
      });
      return {
        case: cabinet!.bounds.clone().applyMatrix4(object.matrixWorld),
        beside: { dropArea: inWorld(dropArea), gear: new Map(slots) },
      };
    },
    solids: () => rackSolids(cabinet!, layout!).map(solid => solidAt(solid, object.matrixWorld)),
    blockers: () => caseBlockers(cabinet!).map(blocker => blockerAt(blocker, object.matrixWorld)),
    // The case's plain meshes are baked together; what has to stay separate is still in the cabinet.
    hitsCase: ray =>
      !!meshes && new THREE.Raycaster(ray.origin, ray.direction).intersectObjects([meshes, cabinet!.object]).length > 0,
    dispose() {
      modules.dispose();
      external.dispose();
      batches.dispose();
      takeDownCase();
    },
  };
}
