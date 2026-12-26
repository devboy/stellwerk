import type * as THREE from 'three';
import { createExternalGear } from '../externalGear.ts';
import type { FaceplateLibrary } from '../faceplates.ts';
import { createHardwareBatches } from '../hardwareBatches.ts';
import { createShapeLibrary } from '../hardwareShapes.ts';
import { createModuleLayer } from '../moduleLayer.ts';
import { createModuleGeometryLibrary, type ModuleKit } from '../moduleObject.ts';
import { createPanelMarkingLibrary } from '../panelMarkings.ts';
import { createSurfaceLibrary } from '../surfaces.ts';

/** Everything modules and gear are made of, and the layers that hold them. */
export function createHardware(faceplates: FaceplateLibrary) {
  const surfaces = createSurfaceLibrary(),
    shapes = createShapeLibrary(),
    markings = createPanelMarkingLibrary(),
    geometry = createModuleGeometryLibrary();
  const kit: ModuleKit = { geometry, surfaces, faceplates, markings },
    batches = createHardwareBatches(shapes, surfaces);
  const modules = createModuleLayer(kit, batches),
    external = createExternalGear(batches);
  return {
    shapes,
    kit,
    batches,
    modules,
    external,
    add(to: THREE.Object3D) {
      to.add(modules.object, external.object, batches.object);
    },
    dispose() {
      modules.dispose();
      external.dispose();
      batches.dispose();
      markings.dispose();
      geometry.dispose();
      surfaces.dispose();
      shapes.dispose();
    },
  };
}
