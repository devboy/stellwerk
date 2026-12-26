import * as THREE from 'three';
import type { ThingView } from '../../views/desk.ts';
import { yawOf } from '../../model/desk/place.ts';
import { DRAW_ORDER } from '../drawOrder.ts';

/** Where it fits, and where not. */
export const FITS = 0xfbfaf6,
  BLOCKED = 0xe8604c;
const ABOVE_MM = 0.8,
  EDGE_MM = 4,
  CORNER_MM = 10;

const vertexShader = `
  uniform vec2 size;
  varying vec2 at;
  void main() {
    at = position.xy * size;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;

const fragmentShader = `
  uniform vec2 size;
  uniform vec3 color;
  uniform float edge;
  uniform float corner;
  varying vec2 at;
  void main() {
    vec2 q = abs(at) - size * 0.5 + corner;
    float distance = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - corner;
    float soft = fwidth(distance);
    float inside = 1.0 - smoothstep(-soft, soft, distance);
    float line = inside * smoothstep(-edge - soft, -edge + soft, distance);
    gl_FragColor = vec4(color, inside * 0.2 + line * 0.7);
    #include <colorspace_fragment>
  }`;

/** The outline of the thing in hand on the desk. */
export function createFootprint() {
  const geometry = new THREE.PlaneGeometry(1, 1),
    uniforms = {
      size: { value: new THREE.Vector2(1, 1) },
      color: { value: new THREE.Color(FITS) },
      edge: { value: EDGE_MM },
      corner: { value: CORNER_MM },
    },
    material = new THREE.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
    }),
    object = new THREE.Mesh(geometry, material);
  object.name = 'desk-footprint';
  object.rotation.order = 'YXZ';
  object.rotation.x = -Math.PI / 2;
  object.renderOrder = DRAW_ORDER.highlight + 1;
  object.visible = false;
  return {
    object,
    show(thing: ThingView | null, fits: boolean) {
      object.visible = !!thing;
      if (!thing) return;
      const {
        footprint: { size: footprint },
        place,
      } = thing;
      object.scale.set(footprint.width, footprint.depth, 1);
      object.position.set(place.x, ABOVE_MM, place.z);
      object.rotation.y = yawOf(place.turn);
      uniforms.size.value.set(footprint.width, footprint.depth);
      uniforms.color.value.set(fits ? FITS : BLOCKED);
      // Where it does not fit it lies under something, and has to be seen all the same.
      material.depthTest = fits;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
