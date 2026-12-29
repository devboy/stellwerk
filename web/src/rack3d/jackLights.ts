import * as THREE from 'three';
import { INNER_RING, type JackRing } from '../model/jackRing.ts';
import type { CableAnchor } from './cableRoute.ts';
import { DRAW_ORDER } from './drawOrder.ts';
import { ringRadiusMm } from './hardwareParts.ts';
import { RING, ringBreaksTable } from './ringBreaks.ts';

/** A jack with the scale its module is shown at. */
export type LitJack = { seat: CableAnchor; scale: number; ring: JackRing };

/** Quiet rings around the jacks a cable in hand can go into, all in one draw call. */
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
attribute vec4 kind;
uniform float viewport;
varying vec2 at;
varying vec4 ringKind;
varying float perPixel, radius;
void main() {
  radius = size;
  ringKind = kind;
  vec3 side = normalize( abs( facing.y ) < 0.9 ? cross( vec3( 0.0, 1.0, 0.0 ), facing ) : cross( vec3( 1.0, 0.0, 0.0 ), facing ) );
  vec3 up = cross( facing, side );
  at = corner * radius * 1.4;
  vec4 seen = modelViewMatrix * vec4( center + facing * 0.7 + side * at.x + up * at.y, 1.0 );
  perPixel = -seen.z * 2.0 / ( projectionMatrix[ 1 ][ 1 ] * viewport );
  gl_Position = projectionMatrix * seen;
}`;
const table = ringBreaksTable();

/** How the shader is told the form of a ring. */
const FORM_CODES: Readonly<Record<JackRing['form'], number>> = { in: 0, out: 1, both: -1 };

/**
 * `ringKind` is: the form, completes the cable, has a plug in it, stands in a rack that is not worked on. An input is
 * ringed by a whole line, an output by the same line in pieces, which lie fixed on the jack and do not turn with the
 * picture, and a jack that goes both ways by a second whole line inside the first.
 */
const fragmentShader = /* glsl */ `
varying vec2 at;
varying vec4 ringKind;
varying float perPixel, radius;
uniform float density;
uniform sampler2D breaks;
float stroke( float away, float width, float soft ) { return 1.0 - smoothstep( width, width + soft, away ); }
void main() {
  float out_ = ringKind.x, strong = ringKind.y, stacked = ringKind.z, elsewhere = ringKind.w;
  float width = max( 0.2, perPixel * 0.34 ), away = abs( length( at ) - radius );
  if ( out_ < -0.5 ) away = min( away, abs( length( at ) - radius * ${INNER_RING} ) );
  float pieces = 1.0;
  if ( out_ > 0.5 ) {
    // How far the gaps are open goes by the ring's size on screen, see ringBreaks.
    float across = radius / perPixel * density / ${table.reach.toFixed(1)};
    vec2 open_ = texture2D( breaks, vec2( ( across * ${table.steps - 1}.0 + 0.5 ) / ${table.steps}.0, 0.5 ) ).rg;
    // A pixel of this very fragment, which a tilted panel makes longer.
    float pixel = max( length( fwidth( at ) ) * 0.7, 1e-4 );
    float step_ = ${(2 * Math.PI) / RING.gaps}, turn = atan( at.y, at.x ) / step_;
    float gap = min( max( step_ * radius * ${(1 - RING.filled).toFixed(2)}, pixel * ${RING.narrowestGap} ), step_ * radius * 0.8 );
    // The gaps lie at whole turns, fixed on the jack; every second one is all that a small ring has.
    float nearest = floor( turn + 0.5 ), away_ = abs( turn - nearest ) * step_ * radius;
    float broken = 1.0 - stroke( away_, gap * 0.5 - pixel * 0.5, pixel ) * ( mod( nearest, 2.0 ) < 0.5 ? 1.0 : open_.r );
    pieces = mix( ${RING.filled}, broken, open_.g );
  }
  float line = stroke( away, width, perPixel ) * pieces;
  // Rings that are only a few pixels wide would be a white carpet on a full desk, so they fade from far off: those of
  // the rack at hand only so far that its options still show from the first view.
  float near = smoothstep( mix( 0.6, 1.6, elsewhere ), mix( 2.2, 3.4, elsewhere ), radius / perPixel );
  // Another rack may be all free jacks, so from far off its rings only hint at them. Blending is in linear light,
  // where a little alpha already shows as much.
  float quiet = mix( mix( 0.85, 0.05, elsewhere ), mix( 1.0, 0.5, elsewhere ), smoothstep( 6.0, 18.0, radius / perPixel ) );
  // The plug in a jack already says that it is taken, so its ring only steps back.
  quiet *= mix( 1.0, 0.55, stacked );
  float rim = ( 1.0 - smoothstep( width + perPixel, width + perPixel * 2.2, away ) ) * 0.3 * strong * pieces * ( 1.0 - elsewhere );
  float alpha = max( line * mix( 0.46, 0.9, strong ), rim ) * near * quiet;
  if ( alpha < 0.01 ) discard;
  gl_FragColor = vec4( mix( vec3( 0.0 ), vec3( 0.98, 0.98, 0.96 ), line ), alpha );
}`;

export function createJackLights(): JackLights {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('corner', new THREE.Float32BufferAttribute([-1, -1, 1, -1, 1, 1, -1, 1], 2));
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(12), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.instanceCount = 0;
  const breaks = new THREE.DataTexture(table.data, table.steps, 1, THREE.RGFormat);
  breaks.magFilter = breaks.minFilter = THREE.LinearFilter;
  breaks.needsUpdate = true;
  const uniforms = { viewport: { value: 1 }, density: { value: 1 }, breaks: { value: breaks } };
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
        .map(({ seat: { position }, ring }) =>
          [...position.toArray().map(value => value.toFixed(1)), ...Object.values(ring)].join(),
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
          new THREE.InstancedBufferAttribute(
            new Float32Array(jacks.map(({ scale, seat }) => scale * ringRadiusMm(seat.socket))),
            1,
          ),
        );
      }
      if (jacks.length)
        geometry.setAttribute(
          'kind',
          new THREE.InstancedBufferAttribute(
            new Float32Array(
              jacks.flatMap(({ ring }) => [
                FORM_CODES[ring.form],
                +(ring.strength === 'strong'),
                +ring.stacked,
                +ring.elsewhere,
              ]),
            ),
            4,
          ),
        );
      geometry.instanceCount = jacks.length;
      return true;
    },
    setViewport(height, pixelRatio) {
      uniforms.viewport.value = Math.max(1, height);
      uniforms.density.value = pixelRatio;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      breaks.dispose();
    },
  };
}
