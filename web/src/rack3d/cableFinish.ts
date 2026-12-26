import * as THREE from 'three';
import { withOwnLight } from './attention.ts';
import { createRubber } from './cableRubber.ts';
import { coated, define, standard } from './surfaceMaterial.ts';

/** What the parts of one cable are painted with. */
export type CablePaint = {
  /** The colour of its sheath and mouldings, as much in dusk as the cable is. */
  color: THREE.Color;
  /** How much light is left on it, which its metal and the shine of its sheath go by. */
  light: number;
  /** How much of its colour it gives off itself. */
  emission: number;
  /** How much of the studio's light it keeps while the rack is in dusk: 0 for as little as the rack. */
  ownLight: number;
  /** How solid the sheath and the plugs are, from 1 for solid. */
  sheath: number;
  plug: number;
};

/** The materials of a cable: the rubber of its sheath, and the moulding and the metal of its plugs. */
export type CableFinish = {
  jacket: THREE.MeshStandardMaterial;
  moulding: THREE.MeshStandardMaterial;
  metal: THREE.MeshStandardMaterial;
  /** Writes one cable's paint into them. */
  dye(paint: CablePaint): void;
};

const BARE = new THREE.Color(0xd3d1ca);

/** Cable materials always blend, so dimming one never makes the renderer compile another shader. */
function setOpacity(material: THREE.Material, opacity: number) {
  material.opacity = opacity;
  blend(material, opacity < 1);
}

function blend(material: THREE.Material, seeThrough: boolean) {
  material.depthWrite = !seeThrough;
  // Nothing shows through a solid one, which spares the graphics card what is hidden behind it.
  material.blending = seeThrough ? THREE.NormalBlending : THREE.NoBlending;
}

/** Lays down the depth of what is see-through first, so only its nearest surface shows and layers don't add up. */
export const createSilhouette = () => new THREE.MeshBasicMaterial({ transparent: true, colorWrite: false });

export function createCableFinish(): CableFinish {
  const { material: jacket, light: sheen } = createRubber({ transparent: true });
  const moulding = coated({ transparent: true, roughness: 0.5, clearcoat: 0.18, clearcoatRoughness: 0.45 });
  const metal = standard({ transparent: true, color: BARE, metalness: 1, roughness: 0.2 });
  const ownLight = withOwnLight([jacket, moulding, metal]);
  for (const material of [jacket, moulding, metal]) setOpacity(material, 1);
  return {
    jacket,
    moulding,
    metal,
    dye({ color, light, emission, ownLight: own, sheath, plug }) {
      setOpacity(jacket, sheath);
      setOpacity(moulding, plug);
      setOpacity(metal, plug);
      for (const material of [jacket, moulding]) {
        material.color.copy(color);
        material.emissive.copy(color).multiplyScalar(emission);
      }
      metal.color.copy(BARE).multiplyScalar(light);
      sheen.value = light;
      ownLight.value = own;
    },
  };
}

/** Texels that one cable's paint takes: colour and light, then emission, own light and how solid sheath and plugs are. */
export const PAINT_TEXELS = 2;

export function writePaint(
  { color, light, emission, ownLight, sheath, plug }: CablePaint,
  into: Float32Array,
  at: number,
) {
  into[at] = color.r;
  into[at + 1] = color.g;
  into[at + 2] = color.b;
  into[at + 3] = light;
  into[at + 4] = emission;
  into[at + 5] = ownLight;
  into[at + 6] = sheath;
  into[at + 7] = plug;
}

const vertex = /* glsl */ `
#ifdef USE_INSTANCING
  attribute vec4 cablePaint;
  attribute vec4 cableShine;
#else
  uniform highp sampler2D cablePaints;
#endif
varying vec4 vCablePaint;
varying vec4 vCableShine;
varying float vCableSolid;
`;
const vertexMain = /* glsl */ `
#ifdef USE_INSTANCING
  vCablePaint = cablePaint;
  vCableShine = cableShine;
  vCableSolid = cableShine.w;
#else
  int cable = gl_VertexID / CABLE_VERTICES;
  vCablePaint = texelFetch( cablePaints, ivec2( 0, cable ), 0 );
  vCableShine = texelFetch( cablePaints, ivec2( 1, cable ), 0 );
  vCableSolid = vCableShine.z;
#endif
`;
// What the shaders of a cable take from its own materials otherwise.
const fragment = /* glsl */ `
varying vec4 vCablePaint;
varying vec4 vCableShine;
varying float vCableSolid;
#define cableLight vCablePaint.a
#define ownLight vCableShine.y
`;

/** Lets materials that draw many cables at once show what is behind them, each cable as much as its paint says. */
export function drawnSeeThrough({ jacket, moulding, metal }: CableFinish) {
  for (const material of [jacket, moulding, metal]) blend(material, true);
}

/**
 * Lets one set of materials draw many cables at once, each in its own paint. Parts that are instanced bring it in
 * `cablePaint` and `cableShine`; a geometry of many sheaths, one after the other, has it looked up in `paints`.
 */
export function paintedPerPart(finish: CableFinish, paints: { value: THREE.DataTexture | null }, vertices: number) {
  finish.jacket.color.set(0xffffff);
  finish.moulding.color.set(0xffffff);
  for (const material of [finish.jacket, finish.moulding, finish.metal]) {
    const metal = material === finish.metal;
    define(material, { CABLE_VERTICES: vertices, ...(metal && { CABLE_METAL: '' }) });
    const own = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
      own.call(material, shader, renderer);
      shader.uniforms.cablePaints = paints;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${vertex}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${vertexMain}`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${fragment}`)
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
  #ifdef CABLE_METAL
    diffuseColor.rgb *= vCablePaint.a;
  #else
    diffuseColor.rgb *= vCablePaint.rgb;
  #endif
  diffuseColor.a *= vCableSolid;`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
  #ifndef CABLE_METAL
    totalEmissiveRadiance += vCablePaint.rgb * vCableShine.x;
  #endif`,
        );
    };
  }
}
