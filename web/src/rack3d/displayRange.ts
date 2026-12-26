import * as THREE from 'three';
import { SHARED_VALUES, shareWithMaterials } from './sharedValues.ts';

/**
 * Brings light into the range a screen can show inside every material, before multisampling averages the edges. Averaged
 * the other way round, a bright edge keeps its stair steps however many samples it has.
 */
const shared = shareWithMaterials({ displayFrame: [new THREE.Vector4(1, 1, 1, 1)] });
/** One over the drawing size in pixels, for the vignette; exposure; 0 while capturing raw light. */
export const displayFrame = shared.displayFrame[0]!;

/** Lets a render keep the scene's real light, for use as light itself. */
export function withRawLight<T>(render: () => T): T {
  displayFrame.w = 0;
  const result = render();
  displayFrame.w = 1;
  return result;
}

/** Marks a material that only adds light to what is behind it, which has been through the curve's dark end already. */
export const ADDS_LIGHT = '#define ADDS_LIGHT\n';

const declarations = /* glsl */ `
${SHARED_VALUES}
/** Khronos Neutral, as in three.js. */
vec3 displayed( vec3 light ) {
  vec2 fromCenter = gl_FragCoord.xy * displayFrame[ 0 ].xy - 0.5;
  light *= displayFrame[ 0 ].z * ( 1.0 - 0.34 * smoothstep( 0.18, 0.75, dot( fromCenter, fromCenter ) * 1.6 ) );
  #ifndef ADDS_LIGHT
    float darkest = min( light.r, min( light.g, light.b ) );
    light -= darkest < 0.08 ? darkest - 6.25 * darkest * darkest : 0.04;
  #endif
  float peak = max( light.r, max( light.g, light.b ) );
  if ( peak < 0.76 ) return light;
  float shownPeak = 1.0 - 0.0576 / ( peak - 0.52 );
  return mix( light * shownPeak / peak, vec3( shownPeak ), 1.0 - 1.0 / ( 0.15 * ( peak - shownPeak ) + 1.0 ) );
}
/** A grain too fine to see: less than one step of a screen colour, wherever on the scale it is. It keeps soft gradients from showing bands. */
vec3 grained( vec3 light ) {
  #ifdef ADDS_LIGHT
    return light;
  #endif
  float grain = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) - 0.5;
  return light + max( vec3( 0.0774 ), 1.46 * sqrt( max( light, 0.0 ) ) + 0.82 * light ) * grain / 255.0;
}
`;

for (const name of ['physical', 'basic'] as const) {
  const shader = THREE.ShaderLib[name]!;
  shader.fragmentShader = shader.fragmentShader
    .replace('void main() {', `${declarations}\nvoid main() {`)
    .replace(
      '#include <opaque_fragment>',
      '#include <opaque_fragment>\n if ( displayFrame[ 0 ].w > 0.5 ) gl_FragColor.rgb = grained( displayed( gl_FragColor.rgb ) );',
    );
}
