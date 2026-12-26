import * as THREE from 'three';
import { LINES } from '../design/scene.ts';

/** The bright edge around a cable that is selected or pointed at, in the same colours as the frames on panels. */
export type RimLook = 'selected' | 'hovered' | 'held';
const LOOKS: Record<RimLook, { color: number; layers: readonly { pixels: number; dark: boolean }[] }> = {
  selected: {
    color: LINES.edge,
    layers: [
      { pixels: 4, dark: true },
      { pixels: 2.9, dark: false },
      { pixels: 0.8, dark: true },
    ],
  },
  held: {
    color: LINES.edge,
    layers: [
      { pixels: 4.6, dark: true },
      { pixels: 3.4, dark: false },
    ],
  },
  hovered: {
    color: LINES.edge,
    layers: [
      { pixels: 2.6, dark: true },
      { pixels: 1.8, dark: false },
      { pixels: 0.6, dark: true },
    ],
  },
};

export type CableRims = {
  /** The shells to draw around a mesh, outermost first. `dark` is for a cable a bright edge would outshine. */
  materials(look: RimLook, dark?: boolean): readonly THREE.Material[];
  setViewport(height: number): void;
  dispose(): void;
};

/**
 * Draws only the inside of a slightly larger shell. It leaves no depth behind, and the cables with an edge are drawn
 * after all shells, so that nothing but one line around all of them shows, however many parts they are made of.
 */
export function createCableRims(): CableRims {
  const viewport = { value: 1 };
  const create = (color: THREE.Color, pixels: number) =>
    new THREE.ShaderMaterial({
      uniforms: { viewport, pixels: { value: pixels }, color: { value: color } },
      vertexShader: `uniform float viewport, pixels;
      void main() {
        vec4 at = modelViewMatrix * vec4( position, 1.0 );
        float perPixel = -at.z * 2.0 / ( projectionMatrix[ 1 ][ 1 ] * viewport );
        at.xyz += normalize( normalMatrix * normal ) * perPixel * pixels;
        gl_Position = projectionMatrix * at;
      }`,
      fragmentShader: 'uniform vec3 color; void main() { gl_FragColor = vec4( color, 1.0 ); }',
      side: THREE.BackSide,
      depthWrite: false,
      toneMapped: false,
    });
  const dark = new THREE.Color(0.006, 0.006, 0.006);
  const edged = (bright: (color: number) => number) =>
    new Map(
      (Object.keys(LOOKS) as RimLook[]).map(look => [
        look,
        LOOKS[look].layers.map(layer =>
          create(layer.dark ? dark : new THREE.Color(bright(LOOKS[look].color)), layer.pixels),
        ),
      ]),
    );
  const all = edged(color => color),
    muted = edged(() => LINES.muted);
  return {
    materials: (look, onDark) => (onDark ? muted : all).get(look)!,
    setViewport(height) {
      viewport.value = Math.max(1, height);
    },
    dispose() {
      for (const materials of [...all.values(), ...muted.values()])
        for (const material of materials) material.dispose();
    },
  };
}
