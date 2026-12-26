/**
 * What can be somewhere else for a while, as the views that move things know it: a module, gear beside a rack, a device
 * or the speakers, each seen as a flat panel.
 */
import * as THREE from 'three';
import type { CableAnchor } from '../cableRoute.ts';
import { EXTERNAL_BOX, type ExternalGear } from '../externalGear.ts';
import { panelSize } from '../faceplates.ts';
import type { ModuleLayer } from '../moduleLayer.ts';

type PanelSize = { width: number; height: number };

/** Something that stands somewhere and is seen as a flat panel, which the views can have somewhere else for a while. */
export type MovablePart = {
  object: THREE.Object3D;
  size: PanelSize;
  /** How much room it takes to look at, where that is more than its panel. */
  outline?: PanelSize;
  /** The top left corner of its panel, as it is seen, in the space of its object. */
  panel: THREE.Matrix4;
  /** The plane its jacks lie in once it has left its place, where that is not its object's own. */
  face?: THREE.Matrix4;
  /** How much smaller than it is it stands among others. */
  shrink?: number;
  /** Where a jack is once it has left its place, in the space of its object, where that is elsewhere. */
  awayJack?(port: string): CableAnchor | null;
  /** It stands elsewhere on the desk, and only comes along where the desk is shown as a whole. */
  visiting?: boolean;
  /** Shows it with its panel in this frame of the world. */
  place(seen: THREE.Matrix4): void;
  /** Puts it back exactly where it belongs. */
  restore(): void;
};

const local = new THREE.Matrix4();
/** Moves an object, whatever it hangs under, so that it stands like this in the world. */
export function standAt(object: THREE.Object3D, world: THREE.Matrix4) {
  local.copy(object.parent!.matrixWorld).invert().multiply(world).decompose(object.position, object.quaternion, object.scale);
}

const WHOLE = new THREE.Matrix4();

/** The modules of a rack and the gear beside it, under the ids its cables know them by. */
export function* rackParts(
  modules: ModuleLayer,
  external: ExternalGear,
  scoped: (id: string) => string = id => id,
): Iterable<readonly [string, MovablePart]> {
  for (const {
    instance: { id, rotationDeg },
    definition,
    object: { group },
  } of modules.all()) {
    const size = panelSize(definition),
      place = { kind: 'air' as const, frame: new THREE.Matrix4() };
    yield [
      scoped(id),
      {
        object: group,
        size,
        panel:
          rotationDeg === 180 ? new THREE.Matrix4().makeRotationZ(Math.PI).setPosition(size.width, -size.height, 0) : WHOLE,
        place(seen) {
          place.frame.copy(seen);
          modules.preview(id, place);
        },
        restore: () => modules.restore([id]),
      },
    ];
  }
  for (const { instanceId, object, width, height } of external.panels()) {
    const home = object.matrix.clone();
    yield [
      scoped(instanceId),
      {
        object,
        size: { width, height },
        outline: { width: width + EXTERNAL_BOX.rim * 2, height: height + EXTERNAL_BOX.rim * 2 },
        panel: WHOLE,
        place: seen => standAt(object, seen),
        restore: () => void home.decompose(object.position, object.quaternion, object.scale),
      },
    ];
  }
}
