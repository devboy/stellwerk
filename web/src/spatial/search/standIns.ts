import * as THREE from 'three';
import type { Definition, Instance } from '../../generated/contracts.ts';
import { litAsOne } from '../../rack3d/attention.ts';
import { panelSize } from '../../rack3d/faceplates.ts';
import { createHardwareBatches } from '../../rack3d/hardwareBatches.ts';
import type { ShapeLibrary } from '../../rack3d/hardwareShapes.ts';
import { buildModuleObject, type ModuleKit } from '../../rack3d/moduleObject.ts';
import type { PickPanel } from '../../rack3d/picker.ts';

/**
 * A module as the search shows it: its own object, apart from the one in the rack. It has its hardware from the start,
 * and its print as soon as that is there; until it is built it is a plain panel.
 */
export type StandIn = {
  definition: Definition;
  panel: PickPanel;
  built: boolean;
};

/** The stand-ins of a search. Only those asked for are drawn, and a few seen just before are kept for going back. */
export type StandIns = {
  object: THREE.Group;
  /**
   * Makes exactly these present, nearest to the middle first. It builds at most one module each time, so that browsing
   * never waits. Returns them, and whether any is still to be built.
   */
  present(
    wanted: readonly { instance: Instance; definition: Definition }[],
    faceplateOpacity: number,
    /** The modules of the rack, whose prints stay. */
    inRack: readonly Instance[],
  ): { standIns: ReadonlyMap<string, StandIn>; building: boolean };
  /** Takes over the hardware of modules that moved. World matrices must be current. */
  follow(): void;
  /** Takes one of them down, because a module takes its place. */
  drop(key: string): void;
  clear(): void;
  dispose(): void;
};

/** How many of those out of view are kept. */
const KEPT = 12;
/** And of how many that went by before them the prints are kept, so that going back is quick and memory stays small. */
const PRINTS = 48;
const SLAB_MM = 4;

export function createStandIns(kit: ModuleKit, shapes: ShapeLibrary): StandIns {
  const object = new THREE.Group(),
    batches = createHardwareBatches(shapes, kit.surfaces);
  object.name = 'search-stand-ins';
  object.add(batches.object);
  const slab = new THREE.BoxGeometry(1, 1, 1),
    slate = litAsOne(new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.7, metalness: 0.1 }));
  /** In the order they were last asked for. */
  const standIns = new Map<string, StandIn>();
  /** Modules taken down, by their ids, the latest last. */
  const gone = new Map<string, Definition>();
  let inRack: ReadonlySet<string> = new Set();

  const drop = (key: string) => {
    const standIn = standIns.get(key);
    if (!standIn) return;
    standIn.panel.object.removeFromParent();
    batches.delete(key);
    standIns.delete(key);
    const { id } = standIn.definition;
    gone.delete(id);
    gone.set(id, standIn.definition);
  };
  /** Frees the prints of those that went by long ago. */
  const forget = () => {
    if (gone.size <= PRINTS) return;
    const shown = new Set([...standIns.values()].map(({ definition }) => definition.id));
    for (const [id, definition] of [...gone].slice(0, gone.size - PRINTS)) {
      gone.delete(id);
      if (!shown.has(id) && !inRack.has(id)) kit.faceplates.release(definition);
    }
  };
  const placeholder = (key: string, definition: Definition): StandIn => {
    const { width, height } = panelSize(definition),
      group = new THREE.Group(),
      body = new THREE.Mesh(slab, kit.faceplates.material(definition, 1) ?? slate);
    body.position.set(width / 2, -height / 2, -SLAB_MM / 2);
    body.scale.set(width - 0.4, height, SLAB_MM);
    body.castShadow = body.receiveShadow = true;
    group.name = `stand-in:${key}`;
    group.add(body);
    return {
      definition,
      built: false,
      panel: {
        instanceId: key,
        object: group,
        width,
        height,
        sites: [],
        outlines: { ports: new Map(), controls: new Map() },
        movable: false,
      },
    };
  };
  const build = (instance: Instance, definition: Definition, opacity: number): StandIn => {
    const { group, parts, sites, outlines } = buildModuleObject(kit, instance, definition, opacity);
    group.name = `stand-in:${instance.id}`;
    batches.set(instance.id, group, parts);
    return {
      definition,
      built: true,
      panel: { instanceId: instance.id, object: group, ...panelSize(definition), sites, outlines, movable: false },
    };
  };

  return {
    object,
    present(wanted, opacity, rack) {
      inRack = new Set(rack.map(({ definitionId }) => definitionId));
      let mayBuild = true,
        building = false;
      const present = new Map<string, StandIn>();
      for (const { instance, definition } of wanted) {
        const key = instance.id;
        let standIn = standIns.get(key);
        // Asking decides what is loaded first.
        kit.faceplates.isReadable(definition, opacity);
        const stale = !standIn?.built || standIn.definition !== definition;
        // One that is shown with another panel keeps the old one until the new print is there.
        if (stale && standIn?.built && kit.faceplates.awaits(definition, opacity)) building = true;
        else if (stale) {
          if (mayBuild) {
            const panel = standIn?.panel.object;
            drop(key);
            standIn = build(instance, definition, opacity);
            if (panel) {
              standIn.panel.object.position.copy(panel.position);
              standIn.panel.object.quaternion.copy(panel.quaternion);
              standIn.panel.object.scale.copy(panel.scale);
            }
            mayBuild = false;
          } else building = true;
        }
        standIn ??= placeholder(key, definition);
        standIns.delete(key);
        standIns.set(key, standIn);
        standIn.panel.object.visible = true;
        if (standIn.panel.object.parent !== object) object.add(standIn.panel.object);
        present.set(key, standIn);
      }
      const unused = [...standIns.keys()].filter(key => !present.has(key));
      for (const key of unused) standIns.get(key)!.panel.object.visible = false;
      for (const key of unused.slice(0, Math.max(0, unused.length - KEPT))) drop(key);
      forget();
      return { standIns: present, building };
    },
    follow() {
      batches.sync();
    },
    drop,
    clear() {
      for (const key of [...standIns.keys()]) drop(key);
      forget();
      batches.sync();
    },
    dispose() {
      this.clear();
      batches.dispose();
      slab.dispose();
      slate.dispose();
    },
  };
}
