import * as THREE from 'three';
import { litAsOne } from './attention.ts';
import { ADDS_LIGHT } from './displayRange.ts';
import { standard } from './surfaceMaterial.ts';

/** Physical finishes used by the rack hardware. Tinted finishes take their colour per instance. */
export type Finish =
  | 'nickel'
  | 'steel'
  | 'metal'
  | 'plastic'
  | 'clear'
  | 'smoked'
  | 'button'
  | 'rubber'
  | 'brass'
  | 'bore'
  | 'paint'
  | 'circuit'
  | 'touchFill'
  | 'touchEdge'
  | 'glass'
  | 'panelEdge'
  | 'schematicFace';

const FINISHES: Record<Finish, THREE.MeshStandardMaterialParameters> = {
  // Adds only its reflections, so what the display shows stays exactly as printed.
  glass: {
    color: 0x000000,
    metalness: 0,
    roughness: 0.2,
    transparent: true,
    opacity: 0.3,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  },
  nickel: { color: 0xe2e2df, metalness: 1, roughness: 0.24 },
  steel: { color: 0x9a9c9e, metalness: 1, roughness: 0.34 },
  metal: { color: 0xffffff, metalness: 1, roughness: 0.32 },
  plastic: { color: 0xffffff, metalness: 0, roughness: 0.42 },
  button: { color: 0xffffff, metalness: 0, roughness: 0.3 },
  // A lamp behind a clear cap: it gives light of its own, in the cap's colour.
  clear: { color: 0xffffff, metalness: 0, roughness: 0.16, emissive: 0xffffff, emissiveIntensity: 0.55 },
  // Unlit see-through plastic, tinted per part.
  smoked: { color: 0xffffff, metalness: 0, roughness: 0.1, transparent: true, opacity: 0.16, depthWrite: false },
  rubber: { color: 0x0f1011, metalness: 0, roughness: 0.82 },
  brass: { color: 0xc99a4e, metalness: 1, roughness: 0.28 },
  bore: { color: 0x040404, metalness: 0, roughness: 0.95 },
  paint: { color: 0xffffff, metalness: 0, roughness: 0.6 },
  circuit: { color: 0x0b1310, metalness: 0, roughness: 0.55 },
  touchFill: { color: 0xb98242, metalness: 0.6, roughness: 0.4, transparent: true, opacity: 0.14, depthWrite: false },
  touchEdge: { color: 0xd9bf86, metalness: 0.8, roughness: 0.35, transparent: true, opacity: 0.8, depthWrite: false },
  panelEdge: { color: 0xc4c7ca, metalness: 1, roughness: 0.36 },
  schematicFace: { color: 0x2b3a3f, metalness: 0.35, roughness: 0.5 },
};

/** Colours the light a surface gives like the surface itself, so that one material serves lamps of every colour. */
function tintLight(material: THREE.MeshStandardMaterial) {
  const own = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    own.call(material, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
#ifdef USE_COLOR
totalEmissiveRadiance *= vColor.rgb;
#endif`,
    );
  };
}

export type SurfaceLibrary = {
  /** `together` for a batch of many shapes, which needs a material to itself: three.js works out the shader again whenever one goes from batch to mesh. */
  get(finish: Finish, together?: boolean): THREE.MeshStandardMaterial;
  dispose(): void;
};

export function createSurfaceLibrary(): SurfaceLibrary {
  const materials = new Map<string, THREE.MeshStandardMaterial>();
  return {
    get(finish, together = false) {
      const key = `${finish}:${together}`;
      let material = materials.get(key);
      if (!material) {
        material = litAsOne(standard(FINISHES[finish]));
        material.name = finish;
        if (material.blending === THREE.AdditiveBlending)
          material.onBeforeCompile = shader => {
            shader.fragmentShader = ADDS_LIGHT + shader.fragmentShader;
          };
        if (finish === 'clear') tintLight(material);
        materials.set(key, material);
      }
      return material;
    },
    dispose() {
      materials.forEach(material => material.dispose());
      materials.clear();
    },
  };
}
