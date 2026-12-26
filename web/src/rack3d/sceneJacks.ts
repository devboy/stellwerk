import type * as THREE from 'three';
import type { CableAnchor } from './cableRoute.ts';
import { endpointKey } from './cableSeats.ts';
import type { PickPanel } from './picker.ts';

/** A jack of the scene as it is now: of a module, a device, a folded-up back or a speaker. */
export type SceneJack = {
  instanceId: string;
  portId: string;
  /** The front it is on, which its frame and its name are placed by. */
  panel: PickPanel;
  /** Where cables and rings go. */
  seat: CableAnchor | undefined;
  /** The scale its front is shown at. */
  scale: number;
};

/**
 * Every jack by the key of its end. Where two panels have the same jack, the later one counts: the folded-up back of a
 * device stands for the jacks of its resting one. `anchors` says where jacks are, as for cable ends.
 */
export function sceneJacks(
  panels: Iterable<PickPanel>,
  anchors: ReadonlyMap<string, CableAnchor>,
): ReadonlyMap<string, SceneJack> {
  const jacks = new Map<string, SceneJack>();
  const scales = new Map<THREE.Object3D, number>();
  for (const panel of panels) {
    let scale = scales.get(panel.object);
    if (scale === undefined) scales.set(panel.object, (scale = panel.object.matrixWorld.getMaxScaleOnAxis()));
    for (const { kind, id } of panel.sites) {
      if (kind !== 'port') continue;
      const key = endpointKey({ instanceId: panel.instanceId, portId: id });
      jacks.set(key, { instanceId: panel.instanceId, portId: id, panel, seat: anchors.get(key), scale });
    }
  }
  return jacks;
}
