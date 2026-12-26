import * as THREE from 'three';
import { standard } from './surfaceMaterial.ts';

/** How wide the line of light along a sheath is, in radii of the cable, and how bright the key and the sky draw it. */
const LINE = 0.24,
  KEY_SHINE = 0.11,
  SKY_SHINE = 0.17;
/** What is left of the light at the very edge of a sheath, and where something presses on it. */
const EDGE = 0.34,
  PRESSED = 0.78;
/** A dark sheath is lost on a dark panel, so its flanks give back a little light: how much, and up to which colour. */
const RIM = 0.09,
  DARK = [0.03, 0.1] as const;

const declarations = /* glsl */ `
#ifndef cableLight
  uniform float cableLight;
#endif
varying vec3 vCableTangent;
varying float vCableShade;
/** Where a source from this side draws its line on a sheath. Never finer than a pixel, or it would flicker from far away. */
float sheathLine( const in vec3 from, const in vec3 view, const in vec3 along, const in vec3 side, const in float across, const in float pixel ) {
  vec3 between = normalize( from + view ), square = between - along * dot( between, along );
  float aligned = max( length( square ), 1e-3 ), width = max( ${LINE}, pixel * 0.8 );
  float off = ( across - dot( square, side ) / aligned ) / width;
  return exp( - off * off ) * sqrt( ${LINE} / width ) * pow( min( aligned, 1.0 ), 5.0 );
}
`;

const shading = /* glsl */ `
{
  vec3 view = normalize( vViewPosition ), along = normalize( vCableTangent ), side = normalize( cross( along, view ) );
  float across = dot( normal, side ), pixel = fwidth( across ), open = 1.0 - ${PRESSED} * vCableShade;
  // Rounder than light alone would make a tube of its size: its flanks turn away from everything.
  float form = mix( ${EDGE}, 1.0, pow( saturate( dot( normal, view ) ), 0.7 ) ) * open;
  reflectedLight.directDiffuse *= form;
  reflectedLight.indirectDiffuse *= form;
  reflectedLight.directSpecular *= open;
  reflectedLight.indirectSpecular *= form;
  float dim = 1.0 - smoothstep( ${DARK[0]}, ${DARK[1]}, max( diffuseColor.r, max( diffuseColor.g, diffuseColor.b ) ) );
  // The less of it there is to see, the more of that little.
  float flank = pow( 1.0 - saturate( dot( normal, view ) ), 1.5 ) / max( diffuseColor.a, 0.4 );
  reflectedLight.directSpecular += vec3( ${RIM} * dim * flank * cableLight );
  vec3 toKey = normalize( ( viewMatrix * vec4( areaKey[ 0 ].xyz, 1.0 ) ).xyz + vViewPosition ), up = viewMatrix[ 1 ].xyz;
  vec3 shine = areaKeyArrives * ( ${KEY_SHINE} * sheathLine( toKey, view, along, side, across, pixel ) )
    + areaAmbientColor[ 0 ].rgb * ( ${SKY_SHINE} * sheathLine( up, view, along, side, across, pixel ) );
  reflectedLight.directSpecular += shine * ( open * cableLight );
}
`;

/**
 * What a patch cable's sheath is made of: soft rubber, rounded by its shading and a line of light along it, darker where
 * something presses on it. Its geometry needs `cableTangent` and `cableShade`. `light` is how much of it shines.
 */
export function createRubber(parameters: THREE.MeshStandardMaterialParameters): {
  material: THREE.MeshStandardMaterial;
  light: { value: number };
} {
  const light = { value: 1 };
  const material = standard({ roughness: 0.56, ...parameters });
  material.customProgramCacheKey = () => 'cable-rubber';
  material.onBeforeCompile = shader => {
    shader.uniforms.cableLight = light;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec3 cableTangent;\nattribute float cableShade;\nvarying vec3 vCableTangent;\nvarying float vCableShade;',
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvCableTangent = normalMatrix * cableTangent;\nvCableShade = cableShade;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${declarations}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${shading}`);
  };
  return { material, light };
}
