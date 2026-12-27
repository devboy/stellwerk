import * as THREE from 'three';
import type { Definition, Instance, Project, Row } from '../generated/contracts.ts';
import { HP_MM } from '../generated/contracts.ts';
import { indexProject } from '../model/projectIndex.ts';
import type { Cabinet } from './cabinet.ts';
import type { CableAnchor } from './cableRoute.ts';
import { HAND_LAYER } from './hand/shadow.ts';
import { endpointKey } from './cableSeats.ts';
import { DRAW_ORDER } from './drawOrder.ts';
import { createDrawnTogether } from './drawnTogether.ts';
import { panelSize } from './faceplates.ts';
import type { HardwareBatches } from './hardwareBatches.ts';
import {
  buildModuleObject,
  hardwareOf,
  isParked,
  MODULE_DEPTH_MM,
  skinModule,
  type ModuleKit,
  type ModuleObject,
} from './moduleObject.ts';
import type { PickPanel } from './picker.ts';
import type { RackLayout } from './workspaceLayout.ts';

/** Where a module is: mounted in a row, lying face up beside the case, or in the air. `lift` holds it off, in millimetres. */
export type ModulePlace =
  | { kind: 'row'; row: Row; xHp: number; lift?: number }
  | { kind: 'desk'; x: number; z: number; lift?: number }
  /** `frame` has its origin at the top left corner of the panel as it is seen, in the world. */
  | { kind: 'air'; frame: THREE.Matrix4 };
export type PlacedModule = { instance: Instance; definition: Definition; place: ModulePlace; object: ModuleObject };

export type ModuleLayerInput = {
  project: Project;
  cabinet: Cabinet;
  layout: RackLayout;
  faceplateOpacity: number;
  /** Leaves out modules whose artwork is not readable yet, for a caller that will come back for them. */
  readableOnly?: boolean;
};

export type ModuleLayer = {
  object: THREE.Group;
  /** The bare panels of all modules, drawn with one call. Belongs beside `object`. */
  blanks: THREE.Object3D;
  /** Brings the modules in line with the project, yielding after each one it had to build. */
  sync(input: ModuleLayerInput): Generator<void, void>;
  get(id: string): PlacedModule | undefined;
  all(): Iterable<PlacedModule>;
  /** Shows a module somewhere else without changing where it belongs. */
  preview(id: string, place: ModulePlace): void;
  /** Puts previewed modules back where they belong. */
  restore(ids: Iterable<string>): void;
  /** Where the top left corner of a module's panel is now, turned or not. */
  seen(id: string, into: THREE.Matrix4): THREE.Matrix4;
  /** Takes exactly these out of the room's shadows, because the hand casts theirs. */
  hold(ids: ReadonlySet<string>): void;
  panels(): PickPanel[];
  /** Keeps exactly these out of sight, while something else shows them elsewhere. */
  withhold(ids: ReadonlySet<string>): void;
  collectAnchors(anchors: Map<string, CableAnchor>): void;
  dispose(): void;
};

/**
 * Everything about a module that its hardware is built from. A change here rebuilds it; anything else restyles it, or,
 * where only the knobs stand elsewhere, turns them.
 */
function buildKey(instance: Instance, definition: Definition) {
  return JSON.stringify([
    definition.hp,
    definition.panelHeightMm,
    definition.ports,
    definition.controls,
    definition.panelAsset,
    definition.screws,
    definition.finish,
    definition.standIn,
  ]);
}

export function createModuleLayer(kit: ModuleKit, batches: HardwareBatches): ModuleLayer {
  const object = new THREE.Group();
  object.name = 'parked-modules';
  const modules = new Map<
    string,
    PlacedModule & { key: string; source: readonly [Instance, Definition]; printed: boolean; leave(): void }
  >();
  const blanks = createDrawnTogether(kit.surfaces.get('panelEdge', true), {
    renderOrder: DRAW_ORDER.blank,
    receiveShadow: true,
    room: { meshes: 128, points: 1 << 13, corners: 1 << 13 },
  });
  const blankOf = (group: THREE.Group) => group.getObjectByName('module-blank') as THREE.Mesh;
  let cabinet: Cabinet | undefined;
  let deskY = 0;
  let withheld: ReadonlySet<string> = new Set();

  const inAir = new THREE.Matrix4();
  /** A panel turned upside down where it is; turning it again turns it back. */
  const turnedOver = (width: number, height: number) =>
    new THREE.Matrix4().makeRotationZ(Math.PI).setPosition(width, -height, 0);
  const put = ({ instance, definition, object: { group } }: PlacedModule, place: ModulePlace) => {
    const { width, height } = panelSize(definition);
    const flipped = instance.rotationDeg === 180;
    group.visible = !withheld.has(instance.id);
    if (place.kind === 'air') {
      // Every module in the air hangs in `object`, which goes where its rack goes.
      inAir.copy(object.matrixWorld).invert().multiply(place.frame);
      if (flipped) inAir.multiply(turnedOver(width, height));
      inAir.decompose(group.position, group.quaternion, group.scale);
      if (group.parent !== object) object.add(group);
      return;
    }
    group.scale.setScalar(1);
    if (place.kind === 'row') {
      const bank = cabinet?.bankGroups.get(place.row.bankId);
      if (!bank) return;
      group.rotation.set(0, 0, flipped ? Math.PI : 0);
      group.position.set(
        (cabinet!.bankLeftOffsets.get(place.row.bankId) ?? 0) + place.xHp * HP_MM + (flipped ? width : 0),
        -place.row.offsetMm - (flipped ? height : 0),
        place.lift ?? 0,
      );
      if (group.parent !== bank) bank.add(group);
      return;
    }
    group.rotation.set(-Math.PI / 2, 0, flipped ? Math.PI : 0);
    group.position.set(
      place.x + (flipped ? width : 0),
      deskY + MODULE_DEPTH_MM + (place.lift ?? 0),
      place.z + (flipped ? height : 0),
    );
    if (group.parent !== object) object.add(group);
  };
  const remove = (id: string) => {
    const module = modules.get(id);
    if (!module) return;
    module.object.group.removeFromParent();
    module.leave();
    batches.delete(id);
    modules.delete(id);
  };

  const panelOf = ({ instance, definition, object: { group, sites, outlines } }: PlacedModule): PickPanel => ({
    instanceId: instance.id,
    object: group,
    ...panelSize(definition),
    sites,
    outlines,
    movable: true,
  });

  return {
    object,
    blanks: blanks.object,
    *sync(input) {
      cabinet = input.cabinet;
      deskY = input.layout.topY;
      const { drawn, placements, rows } = indexProject(input.project);
      const wanted = new Set<string>();
      for (const instance of input.project.instances) {
        let definition = drawn(instance);
        if (!definition) continue;
        const placement = placements.get(instance.id);
        const row = placement && rows.get(placement.rowId);
        const slot = isParked(instance, !!placement) ? input.layout.gear.get(instance.id) : undefined;
        const place: ModulePlace | null =
          placement && row
            ? { kind: 'row', row, xHp: placement.xHp }
            : slot
              ? { kind: 'desk', x: slot.x, z: slot.z }
              : null;
        if (!place) continue;
        wanted.add(instance.id);

        // A module that gets another look keeps the old one until the new print is there, so that it is never empty.
        const before = modules.get(instance.id)?.source[1];
        if (
          before &&
          before !== definition &&
          before.hp === definition.hp &&
          kit.faceplates.awaits(definition, input.faceplateOpacity)
        )
          definition = before;

        // A module is built again when its print arrives.
        const printed = kit.faceplates.isReadable(definition, input.faceplateOpacity);
        if (input.readableOnly && !printed) continue;
        const known = modules.get(instance.id);
        const unchanged =
          known &&
          known.printed === printed &&
          ((known.source[0] === instance && known.source[1] === definition) ||
            known.key === buildKey(instance, definition));
        let module: PlacedModule;
        if (unchanged) {
          if (known.source[0].values !== instance.values) {
            Object.assign(known.object, hardwareOf(definition, instance));
            batches.pose(instance.id, known.object.parts);
          }
          module = Object.assign(known, { instance, definition, place, source: [instance, definition] as const });
          skinModule(kit, known.object.group, definition, input.faceplateOpacity);
        } else {
          remove(instance.id);
          module = {
            instance,
            definition,
            place,
            object: buildModuleObject(kit, instance, definition, input.faceplateOpacity),
          };
          modules.set(instance.id, {
            ...module,
            leave: blanks.add(blankOf(module.object.group)),
            printed,
            source: [instance, definition],
            key: buildKey(instance, definition),
          });
          batches.set(instance.id, module.object.group, module.object.parts);
        }
        put(module, place);
        if (!unchanged) yield;
      }
      for (const id of [...modules.keys()]) if (!wanted.has(id)) remove(id);
    },
    get: id => modules.get(id),
    all: () => modules.values(),
    preview(id, place) {
      const module = modules.get(id);
      if (module) put(module, place);
    },
    restore(ids) {
      for (const id of ids) {
        const module = modules.get(id);
        if (module) put(module, module.place);
      }
    },
    seen(id, into) {
      const module = modules.get(id);
      if (!module) return into.identity();
      const {
          instance,
          definition,
          object: { group },
        } = module,
        { width, height } = panelSize(definition);
      group.updateWorldMatrix(true, false);
      into.copy(group.matrixWorld);
      return instance.rotationDeg === 180 ? into.multiply(turnedOver(width, height)) : into;
    },
    hold(ids) {
      for (const {
        instance,
        object: { group },
      } of modules.values()) {
        const apart = ids.has(instance.id),
          blank = blankOf(group);
        if (blank.castShadow === !apart) continue;
        blank.castShadow = !apart;
        blank.layers[apart ? 'enable' : 'disable'](HAND_LAYER);
      }
      batches.hold(ids);
    },
    panels: () => [...modules.values()].map(panelOf),
    withhold(ids) {
      withheld = ids;
      for (const {
        instance,
        object: { group },
      } of modules.values())
        group.visible = !withheld.has(instance.id);
    },
    collectAnchors(anchors) {
      for (const {
        instance,
        object: { group, sites },
      } of modules.values())
        collectSiteAnchors(anchors, instance.id, group, sites);
    },
    dispose() {
      for (const id of [...modules.keys()]) remove(id);
      blanks.dispose();
    },
  };
}

const seated = new WeakMap<THREE.Object3D, { at: THREE.Matrix4; anchors: [string, CableAnchor][] }>();

/** Adds the seat position, outward direction and socket of every jack on a panel. Its world matrix must be current. Only a panel that has moved is worked out anew. */
export function collectSiteAnchors(
  anchors: Map<string, CableAnchor>,
  instanceId: string,
  host: THREE.Object3D,
  sites: Readonly<ModuleObject['sites']>,
) {
  let known = seated.get(host);
  if (!known?.at.equals(host.matrixWorld)) {
    const normal = new THREE.Vector3(0, 0, 1).transformDirection(host.matrixWorld);
    known = {
      at: host.matrixWorld.clone(),
      anchors: sites.flatMap((site): [string, CableAnchor][] =>
        site.kind !== 'port'
          ? []
          : [
              [
                endpointKey({ instanceId, portId: site.id }),
                {
                  position: new THREE.Vector3(site.x, site.y, site.seat).applyMatrix4(host.matrixWorld),
                  normal,
                  ...(site.socket && { socket: site.socket }),
                },
              ],
            ],
      ),
    };
    seated.set(host, known);
  }
  for (const [key, anchor] of known.anchors) anchors.set(key, anchor);
}
