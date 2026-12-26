import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import type { Look } from './look.ts';

const vertexShader = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 1.0, 1.0 ); }';
const flat = { vertexShader, depthTest: false, depthWrite: false, toneMapped: false } as const;

/** One drawing over the whole target. */
export type Pass<Uniforms extends Record<string, THREE.IUniform>> = {
  uniforms: Uniforms;
  draw(renderer: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget | null): void;
  dispose(): void;
};

function pass<Uniforms extends Record<string, THREE.IUniform>>(
  uniforms: Uniforms,
  fragmentShader: string,
  more: THREE.ShaderMaterialParameters = {},
): Pass<Uniforms> {
  const material = new THREE.ShaderMaterial({ ...flat, ...more, uniforms, fragmentShader }),
    quad = new FullScreenQuad(material);
  return {
    uniforms,
    draw(renderer, target) {
      renderer.setRenderTarget(target);
      quad.render(renderer);
    },
    dispose() {
      material.dispose();
      quad.dispose();
    },
  };
}

/** Adds one sample to the sum of all. */
export const createSumPass = () =>
  pass(
    { source: { value: null as THREE.Texture | null }, weight: { value: 1 } },
    'uniform sampler2D source; uniform float weight; varying vec2 vUv; void main() { gl_FragColor = vec4( texture2D( source, vUv ).rgb * weight, 1.0 ); }',
    {
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      transparent: true,
    },
  );

/** The blur of the lens. It gathers what would spread over each pixel; lengths are shares of the picture's height, so every size looks the same. */
export const createBlurPass = () =>
  pass(
    {
      source: { value: null as THREE.Texture | null },
      depth: { value: null as THREE.Texture | null },
      /** Near and far plane, focus distance, and the blur of something infinitely far away as a share of the height. */
      optics: { value: new THREE.Vector4() },
      /** Turns the places it looks at. */ turn: { value: 0 },
      aspect: { value: 1 },
      pixel: { value: 1 / 1000 },
    },
    /* glsl */ `
  uniform sampler2D source, depth; uniform vec4 optics; uniform float turn, aspect, pixel; varying vec2 vUv;
  const float LARGEST = 0.035;
  float away( vec2 at ) { float z = texture2D( depth, at ).r * 2.0 - 1.0; return 2.0 * optics.x * optics.y / ( optics.y + optics.x - z * ( optics.y - optics.x ) ); }
  float blurAt( float d ) { return min( abs( d - optics.z ) / d * optics.w, LARGEST ); }
  const int TAPS = 72;
  void main() {
    float here = away( vUv ), own = blurAt( here ), widest = own;
    for ( int i = 0; i < 24; i ++ ) {
      float radius = LARGEST * sqrt( ( float( i ) + 0.5 ) / 24.0 ), angle = turn + float( i ) * 2.39996323;
      float there = away( vUv + vec2( cos( angle ) / aspect, sin( angle ) ) * radius ), spread = blurAt( there );
      if ( there < here && spread > radius * 0.8 ) widest = max( widest, spread );
    }
    vec3 sum = texture2D( source, vUv ).rgb; float total = 1.0;
    if ( widest > pixel * 0.6 ) for ( int i = 0; i < TAPS; i ++ ) {
      float radius = widest * sqrt( ( float( i ) + 0.5 ) / float( TAPS ) ), angle = turn + float( i ) * 2.39996323;
      vec2 at = vUv + vec2( cos( angle ) / aspect, sin( angle ) ) * radius;
      float there = away( at ), spread = blurAt( there );
      // What lies behind a sharp edge must not shine over it.
      if ( there > here ) spread = min( spread, own * 1.5 );
      sum += mix( sum / total, texture2D( source, at ).rgb, smoothstep( radius - pixel, radius + pixel, spread ) ); total += 1.0;
    }
    gl_FragColor = vec4( sum / total, 1.0 );
  }`,
  );

/** Turns screen colours back into light, for a canvas that makes screen colours of light itself. */
const forCanvas = /* glsl */ `
  uniform float asLight;
  vec4 written( vec3 shown ) { return vec4( asLight > 0.5 ? mix( shown / 12.92, pow( ( max( shown, 0.0 ) + 0.055 ) / 1.055, vec3( 2.4 ) ), step( 0.04045, shown ) ) : shown, 1.0 ); }`;

/** Shows a finished picture, which lies with its first row on top. */
export const createShowPass = () =>
  pass(
    { source: { value: null as THREE.Texture | null }, asLight: { value: 0 } },
    `${forCanvas} uniform sampler2D source; varying vec2 vUv; void main() { gl_FragColor = written( texture2D( source, vec2( vUv.x, 1.0 - vUv.y ) ).rgb ); }`,
  );

/**
 * Lays a finished picture out the way films store it: brightness for every pixel, then colour for every four, in the
 * narrower range of television. Browsers can do this too, but not all of them in a way that every phone shows correctly.
 * Four bytes share one pixel of the target, which is a quarter as wide and half as high again as the picture.
 */
export const createVideoPass = () =>
  pass(
    { source: { value: null as THREE.Texture | null }, size: { value: new THREE.Vector2() } },
    /* glsl */ `
  uniform sampler2D source; uniform vec2 size;
  vec3 at( ivec2 place ) { return texelFetch( source, place, 0 ).rgb; }
  float brightness( vec3 color ) { return ( 16.0 + 219.0 * dot( color, vec3( 0.2126, 0.7152, 0.0722 ) ) ) / 255.0; }
  vec2 tint( ivec2 corner ) {
    vec3 color = ( at( corner ) + at( corner + ivec2( 1, 0 ) ) + at( corner + ivec2( 0, 1 ) ) + at( corner + ivec2( 1, 1 ) ) ) * 0.25;
    float light = dot( color, vec3( 0.2126, 0.7152, 0.0722 ) );
    return ( 128.0 + 224.0 * vec2( ( color.b - light ) / 1.8556, ( color.r - light ) / 1.5748 ) ) / 255.0;
  }
  void main() {
    ivec2 here = ivec2( gl_FragCoord.xy ), height = ivec2( 0, int( size.y ) );
    if ( here.y < height.y ) { ivec2 first = ivec2( here.x * 4, here.y ); gl_FragColor = vec4( brightness( at( first ) ), brightness( at( first + ivec2( 1, 0 ) ) ), brightness( at( first + ivec2( 2, 0 ) ) ), brightness( at( first + ivec2( 3, 0 ) ) ) ); }
    else { ivec2 first = ivec2( here.x * 4, ( here.y - height.y ) * 2 ); gl_FragColor = vec4( tint( first ), tint( first + ivec2( 2, 0 ) ) ); }
  }`,
  );

/** Halves a picture, keeping only what is bright. */
export const createBrightPass = () =>
  pass(
    {
      source: { value: null as THREE.Texture | null },
      stride: { value: new THREE.Vector2() },
      threshold: { value: 0 },
    },
    /* glsl */ `
  uniform sampler2D source; uniform vec2 stride; uniform float threshold; varying vec2 vUv;
  void main() {
    vec3 sum = vec3( 0.0 );
    for ( int x = -1; x <= 1; x += 2 ) for ( int y = -1; y <= 1; y += 2 ) sum += texture2D( source, vUv + vec2( x, y ) * stride ).rgb;
    sum *= 0.25;
    float peak = max( sum.r, max( sum.g, sum.b ) );
    gl_FragColor = vec4( sum * smoothstep( threshold, threshold + 0.35, peak ), 1.0 );
  }`,
  );

export const createSpreadPass = () =>
  pass(
    { source: { value: null as THREE.Texture | null }, stride: { value: new THREE.Vector2() } },
    /* glsl */ `
  uniform sampler2D source; uniform vec2 stride; varying vec2 vUv;
  void main() {
    vec3 sum = vec3( 0.0 ); float total = 0.0;
    for ( int i = -12; i <= 12; i ++ ) { float weight = exp( - float( i * i ) / 50.0 ); sum += texture2D( source, vUv + stride * float( i ) ).rgb * weight; total += weight; }
    gl_FragColor = vec4( sum / total, 1.0 );
  }`,
  );

/** Turns light into the finished picture: look, caption, screen colours and a grain too fine to see that prevents bands. */
export const createFinishPass = () => {
  const finish = pass(
    {
      source: { value: null as THREE.Texture | null },
      glow: { value: null as THREE.Texture | null },
      spillLight: { value: null as THREE.Texture | null },
      spill: { value: 0 },
      caption: { value: null as THREE.Texture | null },
      look: { value: new THREE.Vector4() },
      captioned: { value: 0 },
      upsideDown: { value: 0 },
      asLight: { value: 0 },
    },
    /* glsl */ `${forCanvas}
    uniform sampler2D source, glow, spillLight, caption; uniform vec4 look; uniform float spill, captioned, upsideDown; varying vec2 vUv;
    float grain( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) ); }
    vec3 toScreen( vec3 c ) { return mix( c * 12.92, 1.055 * pow( max( c, vec3( 0.0 ) ), vec3( 0.41666 ) ) - 0.055, step( 0.0031308, c ) ); }
    void main() {
      vec2 at = upsideDown > 0.5 ? vec2( vUv.x, 1.0 - vUv.y ) : vUv;
      vec3 color = texture2D( source, at ).rgb;
      if ( spill > 0.0 ) color *= 1.0 + texture2D( spillLight, at ).rgb * spill;
      if ( look.w > 0.0 ) color = 1.0 - ( 1.0 - min( color, 1.0 ) ) * ( 1.0 - min( texture2D( glow, at ).rgb * look.w, 1.0 ) );
      color *= mix( vec3( 1.0 ), look.x > 0.0 ? vec3( 1.13, 1.0, 0.80 ) : vec3( 0.84, 0.98, 1.16 ), abs( look.x ) );
      color = max( mix( vec3( dot( color, vec3( 0.2126, 0.7152, 0.0722 ) ) ), color, 1.0 + look.z ), 0.0 );
      vec3 shown = clamp( toScreen( color ), 0.0, 1.0 );
      shown = mix( shown, shown * shown * ( 3.0 - 2.0 * shown ), look.y );
      vec4 text = texture2D( caption, at ) * captioned;
      shown = shown * ( 1.0 - text.a ) + text.rgb;
      gl_FragColor = written( shown + ( grain( gl_FragCoord.xy ) - 0.5 ) / 255.0 );
    }`,
  );
  return {
    ...finish,
    setLook({ warmth, contrast, saturation, bloom, spill }: Look) {
      finish.uniforms.spill.value = spill;
      finish.uniforms.look.value.set(warmth, contrast, saturation, bloom);
    },
  };
};
