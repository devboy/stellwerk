import { programsReady } from './programsReady.ts';
import * as THREE from 'three';
import { gpuCaughtUp } from './gpuFence.ts';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/** Image-based light for the scene: captured from the studio itself, or a neutral photo box when the studio is off. */
export type EnvironmentMaps = {
  neutral(): THREE.Texture;
  /** No light at all, in the format of a studio capture: materials compiled with one also work with the other. */
  dark(): THREE.Texture;
  captureStudio(scene: THREE.Scene, eye: THREE.Vector3): THREE.Texture;
  /** Compiles the shaders a capture draws with, without holding up the main thread. */
  compileStudio(scene: THREE.Scene): Promise<unknown>;
  dispose(): void;
};

const CAPTURE_SIZE = 512;

/**
 * Captured light has no idea what stands in its way: used at full strength it fills every shadow. Reflections keep all
 * of it, while most of its diffuse part comes from the shadowed ambient light in areaLighting.ts instead.
 */
const DIFFUSE_SHARE = 0.12;
THREE.ShaderChunk.lights_fragment_maps = THREE.ShaderChunk.lights_fragment_maps.replace(
  'iblIrradiance += getIBLIrradiance( geometryNormal );',
  `iblIrradiance += ${DIFFUSE_SHARE} * getIBLIrradiance( geometryNormal );`,
);

/**
 * three.js reads a reflection from two sizes of the same map and works out twice where on it to look. The direction is the
 * same for both, so once is enough.
 */
const chunks = THREE.ShaderChunk,
  lookup = chunks.cube_uv_reflection_fragment,
  from = lookup.indexOf('vec3 color0 = bilinearCubeUV(');
chunks.cube_uv_reflection_fragment = /* glsl */ `${lookup.slice(0, from)}
  vec3 way = abs( sampleDir );
  bool alongX = way.x > way.z && way.x > way.y, alongZ = ! alongX && way.x <= way.z && way.z > way.y;
  float main = alongX ? sampleDir.x : alongZ ? sampleDir.z : sampleDir.y, side = main > 0.0 ? 1.0 : - 1.0;
  vec2 onFace = alongX ? vec2( side * sampleDir.z, sampleDir.y ) : alongZ ? vec2( - side * sampleDir.x, sampleDir.y ) : vec2( - sampleDir.x, - side * sampleDir.z );
  onFace = 0.5 * ( onFace / abs( main ) + 1.0 );
  // Six faces lie in two rows of three. Sizes below the smallest one are blurred copies of it, side by side.
  vec2 cell = vec2( alongX ? 0.0 : alongZ ? 2.0 : 1.0, main > 0.0 ? 0.0 : 1.0 );
  vec2 size = vec2( mipInt, mipInt + 1.0 ), copies = max( cubeUV_minMipLevel - size, 0.0 ), pixels = exp2( max( size, cubeUV_minMipLevel ) );
  vec4 at = onFace.xyxy * ( pixels.xxyy - 2.0 ) + 1.0 + cell.xyxy * pixels.xxyy;
  at.xz += copies * 3.0 * cubeUV_minTileSize;
  at.yw += 4.0 * ( exp2( CUBEUV_MAX_MIP ) - pixels );
  at *= vec2( CUBEUV_TEXEL_WIDTH, CUBEUV_TEXEL_HEIGHT ).xyxy;
  return vec4( mix( texture2D( envMap, at.xy ).rgb, texture2D( envMap, at.zw ).rgb, mipF ), 1.0 );
}
#endif
`;

export function createEnvironmentMaps(renderer: THREE.WebGLRenderer): EnvironmentMaps {
  const generator = new THREE.PMREMGenerator(renderer);
  const capture = (scene: THREE.Scene, eye = new THREE.Vector3()) =>
    generator.fromScene(scene, 0, 20, 12000, { size: CAPTURE_SIZE, position: eye });
  let neutral: THREE.WebGLRenderTarget | undefined;
  let dark: THREE.WebGLRenderTarget | undefined;
  let studio: THREE.WebGLRenderTarget | undefined;
  const darkMap = () => (dark ??= capture(new THREE.Scene())).texture;
  return {
    neutral() {
      if (!neutral) {
        const room = new RoomEnvironment();
        neutral = generator.fromScene(room, 0.03);
        room.dispose();
      }
      return neutral.texture;
    },
    dark: darkMap,
    compileStudio(scene) {
      // Shaders differ by what they draw into and how tones are mapped there, so both are as in a capture.
      const probe = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }),
        toneMapping = renderer.toneMapping;
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.setRenderTarget(probe);
      const compiled = programsReady(renderer, scene, new THREE.PerspectiveCamera());
      renderer.setRenderTarget(null);
      renderer.toneMapping = toneMapping;
      // Where the driver compiles side by side, a program can report itself ready before the card has all of it.
      return compiled
        .then(() => gpuCaughtUp(renderer.getContext() as WebGL2RenderingContext))
        .finally(() => probe.dispose());
    },
    captureStudio(scene, eye) {
      // The first pass sees direct light only; feeding it back once adds the room's own bounce.
      scene.environment = darkMap();
      const direct = capture(scene, eye);
      scene.environment = direct.texture;
      const bounced = capture(scene, eye);
      direct.dispose();
      studio?.dispose();
      studio = bounced;
      return studio.texture;
    },
    dispose() {
      neutral?.dispose();
      dark?.dispose();
      studio?.dispose();
      generator.dispose();
    },
  };
}
