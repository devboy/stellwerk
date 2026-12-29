import * as THREE from 'three';
import { JACKET_RADIUS } from '../../rack3d/cableBody.ts';
import { KINDS, jacketOf, lightOf, travelled, wrap, type KindDescription, type SignalKind } from './signalKinds.ts';

/**
 * What a cable wears in the signal world: a jacket like clear resin with light travelling inside. How that light moves
 * comes from the description of its kind, baked into a strip of texture that repeats along the cable.
 */
export type StreamCoat = {
  jacket: THREE.Material;
  light: THREE.Color;
  /** The air around the jacket that catches some of its light. */
  halo: THREE.Material;
  /** `strength` from 0 for a plain cable to 1; `level` is how much of its light is left while others matter more; `seconds` moves the light along; `length` is that of the cable, in millimetres; `heightPx` that of the picture. */
  show(strength: number, level: number, seconds: number, length: number, heightPx: number): void;
  /** How brightly the jack at its far end shows what arrives there right now, 0 to 1. */
  arrival(): number;
  dispose(): void;
};
export type StreamLook = {
  color: string;
  kind: SignalKind;
  /** Runs from the `to` end to the `from` end. */ reversed: boolean;
  /** Without a known direction the pattern stands still. */ certain: boolean;
  /**
   * Set where the stream is to be widened: how thick the cable is that it lies on. It is then drawn as wide as a patch
   * cable at least, and never too thin to be seen.
   */
  widenFromMm?: number;
};

const TEXELS = 512;
/** How far the halo reaches beyond the jacket, how far a line of light can sway inside it, and how strong the halo is. */
const HALO_MM = 3,
  SWAY_MM = 0.55,
  HALO = 0.09;
/** A line that sways is held at both ends like a string, over this length. */
const ENDS_MM = 45;
/** What is left of the colour of the jacket itself, next to its light. */
const BODY = { lit: 0.22, dim: 0.06 };
/** How solid the jacket of a cable stays that is only there to show what else there is. */
const FAINT = 0.3;
/** By how much a cable that is asked for is thicker, so that a chain of them reads from afar. */
const HEAVIER_MM = 1.1;
/**
 * A widened stream is drawn no thinner than this to either side of its middle, in CSS pixels, however small the thing
 * stands: on a large desk the leads that run from a device to itself are all there is to see of its patch.
 */
const LEAST_PX = 1.7;

/** Red is light and green the place of its line across. Its smaller copies average fine detail away before it could flicker. */
function createShape({ periodMm, shade }: KindDescription): THREE.DataTexture {
  const data = new Uint8Array(TEXELS * 4);
  for (let texel = 0; texel < TEXELS; texel += 1) {
    const { light, sway } = shade(((texel + 0.5) / TEXELS) * periodMm);
    data.set(
      [light, (sway + 1) / 2, 0, 1].map(value => Math.round(value * 255)),
      texel * 4,
    );
  }
  const texture = new THREE.DataTexture(data, TEXELS, 1);
  texture.wrapS = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
const shapes = new Map<SignalKind, THREE.DataTexture>();
const shapeOf = (kind: SignalKind) => shapes.get(kind) ?? shapes.set(kind, createShape(KINDS[kind])).get(kind)!;
/** The strips are shared by all coats and outlive them. */
export function disposeShapes() {
  for (const shape of shapes.values()) shape.dispose();
  shapes.clear();
}

const common = /* glsl */ `
uniform sampler2D streamShape;
uniform vec4 stream; // strength, millimetres travelled, length, period
`;
const vertex = /* glsl */ `
attribute float cableAlong;
uniform float streamWay; // 1, or -1 where the signal runs from the far end
varying float vPlace;
`;
const placeVertex = 'vPlace = streamWay > 0.0 ? cableAlong : stream.z - cableAlong;';
/** How far a widened stream stands out beyond what its cable and its weight make of it. */
const widening = /* glsl */ `
uniform float streamWeight;
uniform vec3 streamWiden; // radius of the cable, how far it is widened from 0 to 1, height of the picture in pixels
float widened() {
  if ( streamWiden.y <= 0.0 ) return 0.0;
  float pixel = -2.0 * ( modelViewMatrix * vec4( position, 1.0 ) ).z / ( projectionMatrix[ 1 ][ 1 ] * streamWiden.z );
  float radius = streamWiden.x + streamWeight;
  return max( 0.0, max( ${JACKET_RADIUS} + streamWeight, ${LEAST_PX} * pixel ) - radius ) * streamWiden.y;
}
`;
const fragment =
  'varying float vPlace;\nvec4 streamAt() { return texture( streamShape, vec2( ( vPlace - stream.y ) / stream.w, 0.5 ) ); }';

/** How much of a cable is left beside others that matter more, from 0 to 1. Its jacket and its plugs go by it alike. */
export const presenceOf = (level: number) => Math.min(1, level / 0.5);

export function createStreamCoat({ color, kind, reversed, certain, widenFromMm }: StreamLook): StreamCoat {
  const description = KINDS[kind];
  const stream = { value: new THREE.Vector4(0, 0, 1, description.periodMm) };
  const uniforms = {
    stream,
    streamShape: { value: shapeOf(kind) },
    streamWay: { value: reversed ? -1 : 1 },
    streamLine: { value: new THREE.Vector2(description.lineMm, description.around) },
  };
  const body = { value: 1 },
    weight = { value: 0 },
    widen = { value: new THREE.Vector3(widenFromMm ?? 0, 0, 1) };
  const light = lightOf(color),
    core = light.clone().lerp(new THREE.Color(1, 1, 1), 0.4);
  const jacket = new THREE.MeshPhysicalMaterial({
    color: jacketOf(color),
    transparent: true,
    roughness: 0.46,
    clearcoat: 0.25,
    clearcoatRoughness: 0.4,
  });
  jacket.customProgramCacheKey = () => 'signal-stream';
  jacket.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms, {
      streamLight: { value: light },
      streamCore: { value: core },
      streamBody: body,
      streamWeight: weight,
      streamWiden: widen,
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${common}${vertex}${widening}`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\n${placeVertex}\ntransformed += objectNormal * ( streamWeight + widened() );`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\n${common}${fragment}\nuniform vec3 streamLight, streamCore; uniform float streamBody; uniform vec2 streamLine; // width, light beside it`,
      )
      .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= streamBody;')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        {
          vec4 shade = streamAt();
          // How far this point is beside the middle of the cable, as it is seen.
          vec2 way = normalize( vec2( dFdx( vPlace ), dFdy( vPlace ) ) + vec2( 1e-6, 0.0 ) );
          float beside = dot( normal.xy, vec2( -way.y, way.x ) ) * ${JACKET_RADIUS};
          float swing = ${SWAY_MM} * clamp( min( vPlace, stream.z - vPlace ) / ${ENDS_MM}.0, 0.0, 1.0 );
          // Never finer than a pixel, or it would flicker from far away.
          float width = max( streamLine.x, 0.7 * fwidth( beside ) );
          float line = exp( -pow( ( beside - ( 2.0 * shade.g - 1.0 ) * swing ) / width, 2.0 ) ) * min( 1.0, 1.4 * streamLine.x / width );
          float glow = shade.r * stream.x * mix( line, 1.0, streamLine.y ), facing = saturate( dot( normal, normalize( vViewPosition ) ) );
          totalEmissiveRadiance += mix( streamLight, streamCore, min( glow, 1.0 ) ) * glow * ( 0.8 + 1.9 * facing );
        }`,
      );
  };
  const halo = new THREE.ShaderMaterial({
    uniforms: { ...uniforms, streamLight: { value: light }, streamWeight: weight, streamWiden: widen },
    vertexShader: `${common}${vertex}${widening}
      varying float vSpill;
      varying vec3 vNormalSeen, vSeen;
      void main() {
        ${placeVertex}
        // Blurred, so that the glow fades out where the light itself stops.
        vSpill = textureLod( streamShape, vec2( ( vPlace - stream.y ) / stream.w, 0.5 ), log2( max( 1.0, 12.0 * ${TEXELS}.0 / stream.w ) ) ).r;
        vec4 at = modelViewMatrix * vec4( position + normal * ( ${HALO_MM}.0 + widened() ), 1.0 );
        vNormalSeen = normalMatrix * normal;
        vSeen = -at.xyz;
        gl_Position = projectionMatrix * at;
      }`,
    fragmentShader: `
      uniform vec4 stream;
      uniform vec3 streamLight;
      varying float vSpill;
      varying vec3 vNormalSeen, vSeen;
      void main() {
        float facing = clamp( dot( normalize( vNormalSeen ), normalize( vSeen ) ), 0.0, 1.0 );
        gl_FragColor = vec4( streamLight * ( ${HALO} * stream.x * vSpill * pow( facing, 3.0 ) ), 1.0 );
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  return {
    jacket,
    halo,
    light,
    show(strength, level, seconds, length, heightPx) {
      stream.value.set(strength * level, certain ? travelled(description, seconds) : 0, length, description.periodMm);
      body.value = 1 + (BODY.dim + (BODY.lit - BODY.dim) * level - 1) * strength;
      jacket.opacity = 1 - (1 - FAINT) * strength * (1 - presenceOf(level));
      // Only what is asked for is brighter than a patch at rest.
      weight.value = HEAVIER_MM * strength * Math.max(0, level - 0.8) * 5;
      widen.value.set(widenFromMm ?? 0, widenFromMm === undefined ? 0 : strength, heightPx);
    },
    arrival: () => (certain ? description.arrival(wrap(stream.value.z - stream.value.y, description.periodMm)) : 0),
    dispose() {
      jacket.dispose();
      halo.dispose();
    },
  };
}
