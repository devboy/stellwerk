import * as THREE from 'three';

/**
 * Keeps bumpy surfaces from glittering. Bumps about as fine as a pixel would catch the light at random from frame to
 * frame, so what the relief does within a pixel becomes roughness instead.
 */
const PIXEL_FILTER = 0.35;
/** Reads bumps and gloss from smaller mipmaps than colour: a texel of either moves far more light than a texel of paint. */
const BLUR = '1.0';

const chunks = THREE.ShaderChunk;
chunks.normal_fragment_begin += '\nfloat reliefWithinPixel = 0.0;\n';
chunks.normal_fragment_maps = chunks.normal_fragment_maps
  .replace(
    'vec3 mapN = texture2D( normalMap, vNormalMapUv )',
    `vec3 mapN = texture2D( normalMap, vNormalMapUv, ${BLUR} )`,
  )
  .replace(
    'normal = normalize( tbn * mapN );',
    /* glsl */ `normal = normalize( tbn * mapN );
  vec3 acrossX = dFdx( normal ), acrossY = dFdy( normal );
  reliefWithinPixel = ${PIXEL_FILTER} * ( dot( acrossX, acrossX ) + dot( acrossY, acrossY ) );`,
  );
chunks.roughnessmap_fragment = chunks.roughnessmap_fragment.replace(
  'texture2D( roughnessMap, vRoughnessMapUv )',
  `texture2D( roughnessMap, vRoughnessMapUv, ${BLUR} )`,
);
chunks.lights_physical_fragment = chunks.lights_physical_fragment.replace(
  'material.roughness = min( material.roughness, 1.0 );',
  'material.roughness = min( sqrt( sqrt( pow4( material.roughness ) + min( 2.0 * reliefWithinPixel, 0.5 ) ) ), 1.0 );',
);
