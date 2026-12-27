import * as THREE from 'three';
import type { CableAnchor } from './cableRoute.ts';
import { DRAW_ORDER } from './drawOrder.ts';
import { JACK_RING_MM } from './hardwareParts.ts';

/** A jack with the scale its module is shown at. */
export type LitJack = { seat: CableAnchor; scale: number };

/** Quiet rings around the jacks a cable in hand would usually go into, all in one draw call. */
export type JackLights = {
  object: THREE.Object3D;
  /** Lights exactly these. Returns whether the picture changed. */
  show(jacks: readonly LitJack[]): boolean;
  setViewport(height: number, pixelRatio: number): void;
  dispose(): void;
};

const vertexShader = /* glsl */ `
attribute vec2 corner;
attribute vec3 center, facing;
attribute float size;
uniform float viewport;
varying vec2 at;
varying float perPixel, radius;
void main() {
  radius = size;
  vec3 side = normalize( abs( facing.y ) < 0.9 ? cross( vec3( 0.0, 1.0, 0.0 ), facing ) : cross( vec3( 1.0, 0.0, 0.0 ), facing ) );
  vec3 up = cross( facing, side );
  at = corner * radius * 1.4;
  vec4 seen = modelViewMatrix * vec4( center + facing * 0.7 + side * at.x + up * at.y, 1.0 );
  perPixel = -seen.z * 2.0 / ( projectionMatrix[ 1 ][ 1 ] * viewport );
  gl_Position = projectionMatrix * seen;
}`;
const fragmentShader = /* glsl */ `
varying vec2 at;
varying float perPixel, radius;
void main() {
  // From far away the rings would only be noise.
  float near = smoothstep( 1.6, 3.4, radius / perPixel );
  float width = max( 0.26, perPixel * 0.42 ), away = abs( length( at ) - radius );
  float line = 1.0 - smoothstep( width, width + perPixel, away ), rim = ( 1.0 - smoothstep( width + perPixel, width + perPixel * 2.2, away ) ) * 0.55;
  float alpha = max( line * 0.86, rim ) * near;
  if ( alpha < 0.01 ) discard;
  gl_FragColor = vec4( mix( vec3( 0.0 ), vec3( 0.98, 0.98, 0.96 ), line ), alpha );
}`;

export function createJackLights(): JackLights {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('corner', new THREE.Float32BufferAttribute([-1, -1, 1, -1, 1, 1, -1, 1], 2));
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(12), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.instanceCount = 0;
  const uniforms = { viewport: { value: 1 } };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
  const object = new THREE.Mesh(geometry, material);
  object.name = 'jack-lights';
  object.frustumCulled = false;
  object.renderOrder = DRAW_ORDER.highlight - 1;
  let shown = '';
  return {
    object,
    show(jacks) {
      const key = jacks
        .map(({ seat: { position } }) =>
          position
            .toArray()
            .map(value => value.toFixed(1))
            .join(),
        )
        .join('|');
      if (key === shown) return false;
      shown = key;
      // The renderer never draws more instances than the first attributes it saw had, until the geometry is disposed.
      // That also frees the buffers of the attributes that are replaced here.
      geometry.dispose();
      if (jacks.length) {
        geometry.setAttribute(
          'center',
          new THREE.InstancedBufferAttribute(
            new Float32Array(jacks.flatMap(({ seat: { position } }) => position.toArray())),
            3,
          ),
        );
        geometry.setAttribute(
          'facing',
          new THREE.InstancedBufferAttribute(
            new Float32Array(jacks.flatMap(({ seat: { normal } }) => normal.toArray())),
            3,
          ),
        );
        geometry.setAttribute(
          'size',
          new THREE.InstancedBufferAttribute(new Float32Array(jacks.map(({ scale }) => scale * JACK_RING_MM)), 1),
        );
      }
      geometry.instanceCount = jacks.length;
      return true;
    },
    setViewport(height) {
      uniforms.viewport.value = Math.max(1, height);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
