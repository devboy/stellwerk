import type * as THREE from 'three';

/** A body keeps the inner faces of its walls this far outside the dark room, where they would otherwise share a plane. */
export const CAVITY_CLEAR_MM = 0.5;

/** Finishes and fixed parts shared by every size, so that a case built anew compiles no shader and uploads no texture twice. */
export type CaseKit = {
  material<Made extends THREE.Material>(name: string, create: () => Made): Made;
  geometry(name: string, create: () => THREE.BufferGeometry): THREE.BufferGeometry;
  /** Whether a geometry outlives the case it was used in. */
  keeps(geometry: THREE.BufferGeometry): boolean;
  dispose(): void;
};

export function createCaseKit(): CaseKit {
  const materials = new Map<string, THREE.Material>(),
    geometries = new Map<string, THREE.BufferGeometry>(),
    kept = new Set<THREE.BufferGeometry>();
  return {
    material<Made extends THREE.Material>(name: string, create: () => Made) {
      let material = materials.get(name) as Made | undefined;
      if (!material) materials.set(name, (material = create()));
      return material;
    },
    geometry(name, create) {
      let geometry = geometries.get(name);
      if (!geometry) {
        geometries.set(name, (geometry = create()));
        kept.add(geometry);
      }
      return geometry;
    },
    keeps: geometry => kept.has(geometry),
    dispose() {
      materials.forEach(material => {
        for (const value of Object.values(material))
          if ((value as THREE.Texture | null)?.isTexture) (value as THREE.Texture).dispose();
        material.dispose();
      });
      geometries.forEach(geometry => geometry.dispose());
      materials.clear();
      geometries.clear();
      kept.clear();
    },
  };
}
