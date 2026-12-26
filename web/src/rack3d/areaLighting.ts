import * as THREE from 'three';
import { HAND_SHADOW_GLSL } from './hand/shadow.ts';
import { SHARED_VALUES, shareWithMaterials } from './sharedValues.ts';

/**
 * Light from large sources, worked out inside every standard material. Each source is sampled from several points of its
 * area at once, every point with its own shadow map layer, so one frame already shows soft shadows and ambient occlusion.
 */
export const LAYERS = { key: 8, overhead: 2, ambient: 8 } as const;
export type AreaSource = keyof typeof LAYERS;
export const LAYER_COUNT = LAYERS.key + LAYERS.overhead + LAYERS.ambient;
export const FIRST_LAYER: Record<AreaSource, number> = {
  key: 0,
  overhead: LAYERS.key,
  ambient: LAYERS.key + LAYERS.overhead,
};

const vectors = (count: number) => Array.from({ length: count }, () => new THREE.Vector4());

const shared = shareWithMaterials({
  areaShadowMatrix: Array.from({ length: LAYER_COUNT }, () => new THREE.Matrix4()),
  areaSample: vectors(LAYER_COUNT),
  areaKey: vectors(1),
  areaKeyEven: vectors(1),
  areaKeyAdded: vectors(1),
  areaKeyOwn: vectors(1),
  areaKeyCone: vectors(1),
  areaOverheadTarget: vectors(1),
  areaOverheadColor: vectors(1),
  areaAmbientColor: vectors(1),
});
export const areaLight = {
  /** World to shadow map, per layer. */
  matrices: shared.areaShadowMatrix,
  /** Per layer: the overhead sample's position and intensity, or the direction an ambient sample comes from. */
  samples: shared.areaSample,
  /** Position, intensity. */
  key: shared.areaKey,
  /** From what the key lights to the light, and how far it lights what was added to the desk alike, as the sun would. */
  keyEven: shared.areaKeyEven,
  /** Seen from above, as minX, minZ, maxX, maxZ: what was added, and what the key was made for, which stays as it is. */
  keyAdded: shared.areaKeyAdded,
  keyOwn: shared.areaKeyOwn,
  /** Direction from the target to the light, cosine of the cone's edge. */
  keyCone: shared.areaKeyCone,
  /** Where the overhead light points, and the cosine at which the key's cone reaches full strength. */
  overheadTarget: shared.areaOverheadTarget,
  overheadColor: shared.areaOverheadColor,
  ambientColor: shared.areaAmbientColor,
};

const shadowMap: THREE.Texture[] = [];

/** Must be set before the first standard material is compiled. */
export function setAreaShadowMap(texture: THREE.Texture) {
  shadowMap[0] = texture;
}

/** Turns the sources off for a render that must not see them, such as capturing a neutral environment. */
export function withoutAreaLight<T>(render: () => T): T {
  const lit = [areaLight.key[0]!, areaLight.overheadColor[0]!, areaLight.ambientColor[0]!];
  const kept = lit.map(value => value.clone());
  areaLight.key[0]!.w = 0;
  areaLight.overheadColor[0]!.setScalar(0);
  areaLight.ambientColor[0]!.setScalar(0);
  const result = render();
  lit.forEach((value, index) => value.copy(kept[index]!));
  return result;
}

const declarations = /* glsl */ `
#ifdef STANDARD
  ${SHARED_VALUES}
  uniform highp sampler2DArrayShadow areaShadowMap[ 1 ];
  /** What of the key light reaches this point, shadows and all, for materials that draw a highlight of their own. */
  vec3 areaKeyArrives = vec3( 0.0 );

  float areaVisibility( const in int layer, const in vec3 position ) {
    vec4 projected = areaShadowMatrix[ layer ] * vec4( position, 1.0 );
    vec3 at = projected.xyz / projected.w;
    if ( ! receiveShadow || any( greaterThan( abs( at - 0.5 ), vec3( 0.5 ) ) ) ) return 1.0;
    return texture( areaShadowMap[ 0 ], vec4( at.xy, float( layer ), at.z ) );
  }
  ${HAND_SHADOW_GLSL}
#endif
`;

/** How far the even light fades out around what was added, and in from what the lamp was made for. */
const EVEN_FADE_MM = { out: 350, in: 250 };

const lighting = /* glsl */ `
#if defined( STANDARD ) && defined( RE_Direct )
{
  mat3 toView = mat3( viewMatrix );
  vec3 worldNormal = geometryNormal * toView;
  vec3 worldPosition = cameraPosition - vViewPosition * toView;
  vec3 shadowPosition = worldPosition + nonPerturbedNormal * toView * 0.5;

  vec3 toKey = areaKey[ 0 ].xyz - worldPosition;
  float keyDistance = length( toKey );
  toKey /= keyDistance;
  float keyLight = areaKey[ 0 ].w / pow2( keyDistance ) * smoothstep( areaKeyCone[ 0 ].w, areaOverheadTarget[ 0 ].w, dot( toKey, areaKeyCone[ 0 ].xyz ) );
  if ( areaKeyEven[ 0 ].w > 0.0 ) {
    vec2 toAdded = max( max( areaKeyAdded[ 0 ].xy - worldPosition.xz, worldPosition.xz - areaKeyAdded[ 0 ].zw ), 0.0 );
    vec2 toOwn = max( max( areaKeyOwn[ 0 ].xy - worldPosition.xz, worldPosition.xz - areaKeyOwn[ 0 ].zw ), 0.0 );
    float even = areaKeyEven[ 0 ].w * ( 1.0 - smoothstep( 0.0, ${EVEN_FADE_MM.out}.0, length( toAdded ) ) ) * smoothstep( 0.0, ${EVEN_FADE_MM.in}.0, length( toOwn ) );
    float away = length( areaKeyEven[ 0 ].xyz );
    toKey = normalize( mix( toKey, areaKeyEven[ 0 ].xyz / away, even ) );
    keyLight = mix( keyLight, areaKey[ 0 ].w / pow2( away ), even );
  }
  #ifndef TRANSLUCENT
    keyLight *= step( 0.0, dot( nonPerturbedNormal * toView, toKey ) );
  #endif
  vec2 held = receiveShadow && handMiddle[ 0 ].w > 0.0 ? heldShadow( shadowPosition, nonPerturbedNormal * toView, toKey ) : vec2( 0.0 );
  keyLight *= ( 1.0 - 0.85 * held.x ) * ( 1.0 - 0.55 * held.y );
  if ( keyLight > 0.0 ) {
    float lit = 0.0;
    for ( int i = 0; i < ${LAYERS.key}; i ++ ) lit += areaVisibility( i, shadowPosition );
    if ( lit > 0.0 ) {
      directLight.color = areaKeyArrives = vec3( keyLight * lit / ${LAYERS.key}.0 );
      directLight.direction = toView * toKey;
      directLight.visible = true;
      RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
    }
  }

  // The other two are too broad to leave a highlight of their own beyond what the captured reflections already show.
  vec3 front = vec3( 0.0 ), behind = vec3( 0.0 );
  for ( int i = ${FIRST_LAYER.overhead}; i < ${FIRST_LAYER.overhead + LAYERS.overhead}; i ++ ) {
    vec3 toLight = areaSample[ i ].xyz - worldPosition;
    float squared = dot( toLight, toLight );
    toLight *= inversesqrt( squared );
    vec3 axis = normalize( areaSample[ i ].xyz - areaOverheadTarget[ 0 ].xyz );
    float facing = dot( worldNormal, toLight );
    vec3 arriving = areaOverheadColor[ 0 ].rgb * ( areaSample[ i ].w / squared * smoothstep( 0.5403, 1.0, dot( toLight, axis ) ) * areaVisibility( i, shadowPosition ) );
    front += arriving * max( facing, 0.0 );
    behind += arriving * max( - facing, 0.0 );
  }
  front /= ${LAYERS.overhead}.0; behind /= ${LAYERS.overhead}.0;

  vec3 mirrored = reflect( - geometryViewDir, geometryNormal ) * toView;
  vec3 open = vec3( 0.0 );
  float seen = 0.0, weights = 0.0001;
  for ( int i = ${FIRST_LAYER.ambient}; i < ${FIRST_LAYER.ambient + LAYERS.ambient}; i ++ ) {
    float lit = areaVisibility( i, shadowPosition );
    float facing = dot( worldNormal, areaSample[ i ].xyz ) * lit;
    open.x += max( facing, 0.0 );
    open.y += max( - facing, 0.0 );
    float weight = pow2( max( dot( mirrored, areaSample[ i ].xyz ), 0.0 ) );
    seen += weight * lit;
    weights += weight;
  }
  front += areaAmbientColor[ 0 ].rgb * open.x / ${LAYERS.ambient}.0;
  front *= 1.0 - 0.7 * held.y;
  behind += areaAmbientColor[ 0 ].rgb * open.y / ${LAYERS.ambient}.0;
  reflectedLight.directDiffuse += front * BRDF_Lambert( material.diffuseColor );
  #ifdef TRANSLUCENT
    reflectedLight.directDiffuse += TRANSLUCENT( behind );
  #endif

  vec3 sky = areaAmbientColor[ 0 ].rgb * RECIPROCAL_PI * max( mirrored.y, 0.0 ) * seen / weights;
  reflectedLight.directSpecular += sky * EnvironmentBRDF( geometryNormal, geometryViewDir, material.specularColor, material.specularF90, material.roughness );
  #ifdef USE_CLEARCOAT
    clearcoatSpecularDirect += sky * EnvironmentBRDF( geometryClearcoatNormal, geometryViewDir, material.clearcoatF0, material.clearcoatF90, material.clearcoatRoughness );
  #endif
}
#endif
`;

/** Most room lights never reach a given surface; three.js would still work out their full reflection. */
const REACHES = 'if ( directLight.visible && max3( directLight.color ) > 0.002 ) RE_Direct(';

const chunks = THREE.ShaderChunk;
chunks.lights_pars_begin += declarations;
chunks.lights_fragment_begin = chunks.lights_fragment_begin
  .replaceAll('RE_Direct( directLight,', `${REACHES} directLight,`)
  .replace('IncidentLight directLight;', `IncidentLight directLight;\n${lighting}`);

THREE.ShaderLib.physical!.uniforms.areaShadowMap = { value: shadowMap };
