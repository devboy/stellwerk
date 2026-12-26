import * as THREE from 'three';
import type { Rect } from '../../model/desk/outline.ts';
import { DRAW_ORDER } from '../drawOrder.ts';
import { createEased } from './motion.ts';

/** The largest square in which the smallest box is still about one cell deep. */
export const CELL_MM = 50;
const ABOVE_MM = 0.4;

const vertexShader = `
  varying vec2 at;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    at = (position.xy * vec2(1.0, -1.0)) * scale + centre;
    gl_Position = projectionMatrix * viewMatrix * world;
  }`;

/** A line one pixel wide at any angle; where the squares get too small to be told apart it fades and does not shimmer. */
const fragmentShader = `
  uniform float opacity;
  uniform float cell;
  varying vec2 at;
  void main() {
    vec2 across = max(fwidth(at), vec2(1e-4));
    vec2 off = abs(fract(at / cell - 0.5) - 0.5) * cell / across;
    vec2 line = (1.0 - clamp(off - 0.2, 0.0, 1.0)) * smoothstep(3.0, 9.0, cell / across);
    float cover = max(line.x, line.y) * opacity;
    if (cover < 0.004) discard;
    gl_FragColor = vec4(1.0, 0.98, 0.94, cover);
    #include <colorspace_fragment>
  }`;

/** The squares on the desk while a thing is in the hand. */
export function createGrid() {
  const geometry = new THREE.PlaneGeometry(1, 1),
    uniforms = {
      opacity: { value: 0 },
      cell: { value: CELL_MM },
      scale: { value: new THREE.Vector2(1, 1) },
      centre: { value: new THREE.Vector2() },
    },
    material = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: `uniform vec2 scale; uniform vec2 centre;${vertexShader}`,
      fragmentShader,
      transparent: true,
      depthWrite: false,
    }),
    object = new THREE.Mesh(geometry, material);
  object.name = 'desk-grid';
  object.rotation.x = -Math.PI / 2;
  object.position.y = ABOVE_MM;
  object.renderOrder = DRAW_ORDER.highlight;
  object.visible = false;
  const shown = createEased(60);
  return {
    object,
    /** Over this much of the desk, or gone. */
    show(desk: Rect | null, moves: boolean) {
      if (desk) {
        const width = desk.maxX - desk.minX,
          depth = desk.maxZ - desk.minZ,
          x = (desk.minX + desk.maxX) / 2,
          z = (desk.minZ + desk.maxZ) / 2;
        object.scale.set(width, depth, 1);
        object.position.set(x, ABOVE_MM, z);
        uniforms.scale.value.set(width, depth);
        uniforms.centre.value.set(x, z);
        object.visible = true;
      }
      shown.aim(desk ? 0.3 : 0, moves);
    },
    /** True while it is fading. */
    step(ms: number) {
      shown.step(ms);
      uniforms.opacity.value = shown.value;
      object.visible = shown.value > 0 || !shown.there;
      return !shown.there;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
