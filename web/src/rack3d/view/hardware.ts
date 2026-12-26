import type { FaceplateLibrary } from '../faceplates.ts';
import { createShapeLibrary } from '../hardwareShapes.ts';
import { createModuleGeometryLibrary, type ModuleKit } from '../moduleObject.ts';
import { createPanelMarkingLibrary } from '../panelMarkings.ts';
import { createSurfaceLibrary } from '../surfaces.ts';

/** What the modules and gear of every rack are made of. */
export function createHardwareLibraries(faceplates: FaceplateLibrary) {
  const surfaces = createSurfaceLibrary(),
    shapes = createShapeLibrary(),
    markings = createPanelMarkingLibrary(),
    geometry = createModuleGeometryLibrary();
  const kit: ModuleKit = { geometry, surfaces, faceplates, markings };
  return {
    shapes,
    surfaces,
    kit,
    dispose() {
      markings.dispose();
      geometry.dispose();
      surfaces.dispose();
      shapes.dispose();
    },
  };
}
export type HardwareLibraries = ReturnType<typeof createHardwareLibraries>;
