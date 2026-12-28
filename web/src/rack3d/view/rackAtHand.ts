import * as THREE from 'three';
import { createHardwareBatches } from '../hardwareBatches.ts';
import { createModuleLayer } from '../moduleLayer.ts';
import type { HardwareLibraries } from './hardware.ts';
import type { RackModel } from './rackModel.ts';

/**
 * What works on modules asks of the rack at hand. What only a case has, such as its size, is asked of the rack itself,
 * which may not be there.
 */
export type AtHand = Pick<RackModel, 'object' | 'modules' | 'batches' | 'panels' | 'rowSurface' | 'hitsCase'>;

/**
 * The answers while no rack is at hand: no module to find, no row and no case to meet. Its frame is that of the world.
 */
export function createNoRack({ kit, shapes, surfaces }: HardwareLibraries): AtHand & { dispose(): void } {
  const object = new THREE.Group(),
    batches = createHardwareBatches(shapes, surfaces),
    modules = createModuleLayer(kit, batches);
  object.name = 'no-rack';
  return {
    object,
    modules,
    batches,
    panels: new Map(),
    rowSurface: () => null,
    hitsCase: () => false,
    dispose() {
      modules.dispose();
      batches.dispose();
    },
  };
}
