import * as THREE from 'three';
import type { Gear } from '../../generated/contracts.ts';
import type { Rect } from '../../model/desk/outline.ts';
import type { Values } from '../../views/desk.ts';
import { standOf } from '../gear/body.ts';
import { buildGearObject, type GearObject } from '../gear/object.ts';
import { createHardwareBatches } from '../hardwareBatches.ts';
import { describePanelHardware } from '../hardwareParts.ts';
import { panelSize } from '../faceplates.ts';
import { endpointKey } from '../cableSeats.ts';
import { collectSiteAnchors } from '../moduleLayer.ts';
import { extrudedSolid, solidAt } from '../obstacles.ts';
import type { PickPanel } from '../picker.ts';
import { blockerAt, extrusionBlocker } from '../rayBlockers.ts';
import type { HardwareLibraries } from './hardware.ts';
import type { Unit } from './unit.ts';

/** Cables cross a top on top of its knobs, not through them. */
const KNOB_CLEARANCE = 9;

export type GearUnit = Unit & {
  /** The sides as panels of modules, for whoever draws their prints sharper. */
  prints(): readonly { definition: GearObject['sides'][number]['definition']; panel: PickPanel }[];
};

export type GearParts = {
  libraries: HardwareLibraries;
  device(): { id: string; gear: Gear; values: Values };
};

/** One device as the desk has it, built: its body, its sides and whatever is turned on it. */
export function createGearUnit({ libraries, device }: GearParts): GearUnit {
  const object = new THREE.Group();
  object.name = 'gear-unit';
  const batches = createHardwareBatches(libraries.shapes, libraries.surfaces);
  // Its instances carry where they are in the world, so it stays at the origin of the world wherever the device stands.
  batches.object.matrixWorldAutoUpdate = false;
  object.add(batches.object);

  let built: { gear: Gear; values: Values; object: GearObject } | undefined,
    panels = new Map<string, PickPanel>();

  const takeDown = () => {
    if (!built) return;
    object.remove(built.object.object);
    for (const { side } of built.object.sides) batches.delete(side);
    built.object.dispose();
  };
  const gear = () => built!.gear;
  const outline = (): Rect => {
    const { widthMm, depthMm } = gear().size;
    return { minX: -widthMm / 2, maxX: widthMm / 2, minZ: -depthMm / 2, maxZ: depthMm / 2 };
  };
  /** The body from its side: the back upright, the top sloping down to the front. */
  const profile = () => {
    const { body, size } = gear(),
      { topY, backZ } = standOf(body, size.depthMm),
      drop = body.heightMm - (body.frontHeightMm ?? body.heightMm);
    return {
      points: [
        { y: 0, z: backZ },
        { y: topY, z: backZ },
        { y: topY - drop, z: backZ + body.depthMm },
        { y: 0, z: backZ + body.depthMm },
      ],
      minX: -body.widthMm / 2,
      maxX: body.widthMm / 2,
      topY,
    };
  };

  return {
    object,
    batches,
    *arrange() {
      const next = device();
      if (built?.gear !== next.gear) {
        takeDown();
        built = {
          gear: next.gear,
          values: next.values,
          object: buildGearObject(libraries.kit, next.gear, next.values),
        };
        object.add(built.object.object);
        for (const { side, group, parts } of built.object.sides) batches.set(side, group, parts);
        yield;
      } else if (built.values !== next.values) {
        built.values = next.values;
        for (const { side, definition } of built.object.sides)
          batches.pose(side, describePanelHardware(definition, { values: next.values }).parts);
      }
    },
    *sync() {
      // A print that has arrived since the side was built goes onto it now.
      for (const { definition, group } of built!.object.sides) {
        const print = libraries.kit.faceplates.material(definition, 1);
        if (print) (group.getObjectByName('gear-face') as THREE.Mesh).material = print;
      }
    },
    adoptPanels() {
      const { id } = device();
      panels = new Map(
        built!.object.sides.map(({ side, definition, group, sites, outlines }) => [
          side,
          { instanceId: id, object: group, ...panelSize(definition), sites, outlines, movable: false },
        ]),
      );
    },
    get panels() {
      return panels;
    },
    get key() {
      return gear().id;
    },
    outline,
    floor: 0,
    footprint() {
      const { heightMm } = gear().size,
        { minX, maxX, minZ, maxZ } = outline();
      const box = new THREE.Box3(
        new THREE.Vector3(minX, 0, minZ),
        new THREE.Vector3(maxX, heightMm, maxZ),
      ).applyMatrix4(object.matrixWorld);
      return {
        case: box,
        beside: { gear: new Map(), dropArea: { minX: box.min.x, maxX: box.max.x, minZ: box.min.z, maxZ: box.max.z } },
      };
    },
    collectAnchors(anchors) {
      const { id } = device();
      for (const { group, sites, definition } of built!.object.sides) {
        collectSiteAnchors(anchors, id, group, sites);
        for (const { id: portId, socket } of definition.ports) {
          const anchor = anchors.get(endpointKey({ instanceId: id, portId }));
          if (anchor) anchor.socket = socket;
        }
      }
    },
    solids() {
      const { points, minX, maxX } = profile();
      return [solidAt(extrudedSolid(points, minX, maxX, KNOB_CLEARANCE), object.matrixWorld)];
    },
    blockers() {
      const { points, minX, maxX } = profile();
      return [blockerAt(extrusionBlocker(points, minX, maxX), object.matrixWorld)];
    },
    prints: () => built!.object.sides.map(({ side, definition }) => ({ definition, panel: panels.get(side)! })),
    dispose() {
      takeDown();
      batches.dispose();
    },
  };
}
