import type { ModuleKit } from '../moduleObject.ts';
import type { ShapeLibrary } from '../hardwareShapes.ts';
import type { SurfaceLibrary } from '../surfaces.ts';

/** What the desk's own objects are made of: the same as modules and gear. */
export type DeskLibraries = { shapes: ShapeLibrary; surfaces: SurfaceLibrary; kit: ModuleKit };
