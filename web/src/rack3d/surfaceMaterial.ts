import * as THREE from 'three';

/**
 * A shader is built for every mix of maps, sides and code that materials come with, and each takes a noticeable moment
 * before it is first drawn with. So everything seen from both sides shares one shader, which does what only some of it
 * needs, with plain maps where a surface has none. The rack and the desk get no plain maps: at 4K, every one that a
 * pixel has to follow costs frame time, which is worth more than the shaders saved.
 */
const plain = (...rgb: readonly number[]) =>
  Object.assign(
    new THREE.DataTexture(
      new Uint16Array([...rgb, 1].map(value => THREE.DataUtils.toHalfFloat(value))),
      1,
      1,
      THREE.RGBAFormat,
      THREE.HalfFloatType,
    ),
    { needsUpdate: true },
  );
const WHITE = plain(1, 1, 1);

/** What is done with light by some of the surfaces seen from both sides. */
export type BothSides = {
  /** How much of it comes through from the far side, so that a leaf seen against a lamp glows instead of going black. */
  through?: number;
  /** Lit from within: brightest where one looks straight into opal glass, or around the bulb behind a fabric shade. */
  glow?: 'glass' | 'fabric';
};

const GLOW = { glass: 1, fabric: 2 };

function seenFromBothSides(material: THREE.MeshStandardMaterial, { through = 0, glow }: BothSides) {
  // Cuts nothing away where there is no leaf; being tested at all is what the leaves need.
  material.alphaTest ||= 0.01;
  // Its edge is smoothed by how much of a pixel is covered, and everything has to do that to share the shader.
  material.alphaToCoverage = true;
  const uniforms = { through: { value: through }, glow: { value: glow ? GLOW[glow] : 0 } };
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n varying float vUp;\n varying vec3 vAround;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vUp = uv.y;\n vAround = objectNormal;');
    const lights = THREE.ShaderChunk.lights_physical_pars_fragment.replace(
      'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );',
      `reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
      float behind = saturate( -dot( geometryNormal, directLight.direction ) );
      reflectedLight.directDiffuse += TRANSLUCENT( behind * directLight.color );`,
    );
    // The soft light from around the room takes TRANSLUCENT for what comes through from behind, too.
    shader.fragmentShader =
      `#define TRANSLUCENT( light ) ( through * 0.55 * ( light ) * BRDF_Lambert( material.diffuseColor * vec3( 1.15, 1.25, 0.6 ) ) )
${shader.fragmentShader}`
        .replace(
          '#include <common>',
          '#include <common>\n uniform float through, glow;\n varying float vUp;\n varying vec3 vAround;',
        )
        // Half covered where the texture says just enough; three.js would shrink every leaf by half a pixel, and divides by zero where there is none.
        .replace(
          '#include <alphatest_fragment>',
          `diffuseColor.a = saturate( ( diffuseColor.a - alphaTest ) / max( fwidth( diffuseColor.a ), 1e-4 ) + 0.5 );
      if ( diffuseColor.a == 0.0 ) discard;`,
        )
        .replace('#include <lights_physical_pars_fragment>', lights)
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
      if ( glow > 1.5 ) totalEmissiveRadiance *= 0.2 + 0.75 * exp( -pow( ( vUp - 0.4 ) / 0.27, 2.0 ) );
      else if ( glow > 0.5 ) {
        // Opal glass: brightest through its middle, fading to the rim, and never quite even.
        vec3 n = normalize( vAround );
        float clouded = sin( 5.0 * n.x + 2.0 * sin( 4.0 * n.y ) ) * sin( 6.0 * n.y + 2.0 * sin( 5.0 * n.z + n.x ) );
        float facing = saturate( dot( normal, normalize( vViewPosition ) ) );
        // Far off in a dark room it is only a soft spot of light, without the edge that would make a flat disc of it.
        float dusk = 1.0 - attentionRoom[ 0 ].x;
        diffuseColor.rgb *= 1.0 - dusk;
        totalEmissiveRadiance *= mix( mix( 0.2, 1.05, pow( facing, 1.6 ) ), pow( facing, 4.0 ), dusk ) * ( 1.0 + 0.07 * clouded - 0.12 * n.y );
      }`,
        );
  };
}

/** Makes a lit material share its shader with the others, for those that come from elsewhere. */
export function shared<Material extends THREE.MeshStandardMaterial>(material: Material, sides?: BothSides): Material {
  if (material.side === THREE.DoubleSide) {
    material.map ??= WHITE;
    material.roughnessMap ??= WHITE;
    seenFromBothSides(material, sides ?? {});
  }
  return material;
}

export const standard = (parameters: THREE.MeshStandardMaterialParameters, sides?: BothSides) =>
  shared(new THREE.MeshStandardMaterial(parameters), sides);
/** Adds to what a material's shader is built with. */
export function define(
  material: THREE.Material & { defines?: Record<string, unknown> },
  more: Record<string, unknown>,
) {
  material.defines = { ...material.defines, ...more };
}

/** A surface under a layer of clear lacquer. */
export const coated = (parameters: THREE.MeshPhysicalMaterialParameters) =>
  shared(new THREE.MeshPhysicalMaterial(parameters));
