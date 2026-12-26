import * as THREE from 'three';
import { areaLight } from '../../rack3d/areaLighting.ts';
import type { LentScene } from '../../rack3d/lentScene.ts';
import { NEUTRAL_LOOK, type Look } from '../darkroom/look.ts';

export type MoodId = 'studio' | 'golden' | 'night' | 'afterglow' | 'gallery';

/** How the room is lit, as factors of its ordinary light, and how the picture is finished to match. */
export type Mood = {
  id: MoodId;
  name: string;
  description: string;
  /** The large lamp in front, the light lines above, and the light from all around. */
  key: number;
  overhead: number;
  ambient: number;
  ambientTint: THREE.ColorRepresentation;
  /** What surfaces mirror of the room. */
  reflections: number;
  /** The lamps that belong to the room: spots on the brick, desk lamp, floor lamp. */
  roomLamps: number;
  /** Lamps, light lines and displays as they are seen themselves. */
  shining: number;
  /** How far cables shine in their own colours. */
  cables: number;
  /** The studio around the rack, or a plain bright sweep. */
  room: boolean;
  look: Look;
};

export const MOODS: readonly Mood[] = [
  {
    id: 'studio',
    name: 'Studio',
    description: 'The studio as it is',
    key: 1,
    overhead: 1,
    ambient: 1,
    ambientTint: 0xffffff,
    reflections: 1,
    roomLamps: 1,
    shining: 1,
    cables: 0,
    room: true,
    look: { ...NEUTRAL_LOOK, contrast: 0.18, saturation: 0.05, bloom: 0.1 },
  },
  {
    id: 'golden',
    name: 'Golden hour',
    description: 'Low, warm light',
    key: 1.12,
    overhead: 0.25,
    ambient: 0.55,
    ambientTint: 0xffd9b0,
    reflections: 0.75,
    roomLamps: 1.25,
    shining: 1,
    cables: 0,
    room: true,
    look: { warmth: 0.62, contrast: 0.3, saturation: 0.08, bloom: 0.3, spill: 0 },
  },
  {
    id: 'night',
    name: 'Night session',
    description: 'Only the lamps are on',
    key: 0.66,
    overhead: 0.35,
    ambient: 0.5,
    ambientTint: 0xb4c6ff,
    reflections: 0.7,
    roomLamps: 0.9,
    shining: 1,
    cables: 0.12,
    room: true,
    look: { warmth: -0.06, contrast: 0.2, saturation: 0.12, bloom: 0.4, spill: 1.2 },
  },
  {
    id: 'afterglow',
    name: 'Afterglow',
    description: 'Dark, and the cables shine',
    key: 0.24,
    overhead: 0.3,
    ambient: 0.15,
    ambientTint: 0x7f9cff,
    reflections: 0.8,
    roomLamps: 0.12,
    shining: 0.2,
    cables: 0.28,
    room: true,
    look: { warmth: -0.1, contrast: 0.12, saturation: 0.2, bloom: 0.95, spill: 34 },
  },
  {
    id: 'gallery',
    name: 'Gallery',
    description: 'A plain, bright background',
    key: 1,
    overhead: 1,
    ambient: 1,
    ambientTint: 0xffffff,
    reflections: 1,
    roomLamps: 1,
    shining: 1,
    cables: 0,
    room: false,
    look: { ...NEUTRAL_LOOK, contrast: 0.12, saturation: 0.04 },
  },
];
export const moodOf = (id: MoodId): Mood => MOODS.find(mood => mood.id === id)!;

/** The light of a borrowed scene. Every mood starts from the ordinary light, never from the previous mood. */
export type Lamps = { set(mood: Mood): void; restore(): void };

type Shining = THREE.MeshBasicMaterial | THREE.MeshStandardMaterial;
const emits = (material: THREE.Material): material is Shining =>
  (material instanceof THREE.MeshBasicMaterial &&
    Math.max(material.color.r, material.color.g, material.color.b) > 1.5) ||
  (material instanceof THREE.MeshStandardMaterial &&
    material.emissiveIntensity > 0 &&
    Math.max(material.emissive.r, material.emissive.g, material.emissive.b) > 0);

export function createLamps({ scene }: Pick<LentScene, 'scene'>): Lamps {
  let kept: (() => void)[] = [];
  const keep = <Target extends object, Key extends keyof Target>(target: Target, key: Key) => {
    const value = target[key];
    kept.push(() => {
      target[key] = value;
    });
    return value;
  };
  const keepColor = (color: { clone(): unknown; copy(value: never): unknown }) => {
    const value = color.clone();
    kept.push(() => {
      color.copy(value as never);
    });
  };
  const restore = () => {
    for (const undo of kept) undo();
    kept = [];
  };
  return {
    restore,
    set(mood) {
      restore();
      const [key, overhead, ambient] = [areaLight.key[0]!, areaLight.overheadColor[0]!, areaLight.ambientColor[0]!];
      for (const value of [key, overhead, ambient]) keepColor(value);
      const tint = new THREE.Color(mood.ambientTint);
      key.w *= mood.key;
      overhead.multiplyScalar(mood.overhead);
      ambient.set(
        ambient.x * tint.r * mood.ambient,
        ambient.y * tint.g * mood.ambient,
        ambient.z * tint.b * mood.ambient,
        ambient.w,
      );
      scene.environmentIntensity = keep(scene, 'environmentIntensity') * mood.reflections;
      const seen = new Set<THREE.Material>();
      const visit = (child: THREE.Object3D) => {
        // Cables shine by their own measure.
        if (child.name === 'patch-cables') return;
        for (const inner of child.children) visit(inner);
        if (child instanceof THREE.Light) child.intensity = keep(child, 'intensity') * mood.roomLamps;
        if (!(child instanceof THREE.Mesh)) return;
        for (const material of [child.material].flat() as THREE.Material[]) {
          if (seen.has(material) || !emits(material)) continue;
          seen.add(material);
          if (material instanceof THREE.MeshBasicMaterial) {
            keepColor(material.color);
            material.color.multiplyScalar(mood.shining);
          } else material.emissiveIntensity = keep(material, 'emissiveIntensity') * mood.shining;
        }
      };
      visit(scene);
    },
  };
}
