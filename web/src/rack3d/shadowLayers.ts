import { programsReady } from './programsReady.ts';
import * as THREE from 'three';
import { shaderBuilt } from './gpuFence.ts';
import { createShadowCasters } from './shadowCasters.ts';

/** A stack of equally sized shadow maps in one texture, each drawn from its own camera. */
export type ShadowLayers = {
  texture: THREE.Texture;
  /** Takes stock of what casts shadows and where it is. World matrices must be current. Returns whether any of that changed. */
  collect(scene: THREE.Scene): boolean;
  /** How many meshes cast them, which says how long a layer takes to draw. */
  casting(): number;
  /** Draws one layer and writes its world-to-map transform. */
  render(layer: number, camera: THREE.Camera, bias: number, matrix: THREE.Matrix4): void;
  compile(): Promise<unknown>;
  dispose(): void;
};

/** Part of three.js that its type package leaves out. */
type LayerRenderer = {
  setRenderTargetFramebuffer(target: THREE.WebGLRenderTarget, framebuffer: WebGLFramebuffer): void;
};

const TO_MAP = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
export function createShadowLayers(renderer: THREE.WebGLRenderer, size: number, count: number): ShadowLayers {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const casters = createShadowCasters();
  const map = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, map);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.DEPTH_COMPONENT16, size, size, count);
  for (const [name, value] of [
    [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
    [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE],
    [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL],
  ] as const)
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, name, value);
  // three.js cannot draw into the layers of a depth texture itself, so it is handed finished framebuffers.
  const texture = new THREE.Texture();
  (renderer.properties.get(texture) as { __webglTexture?: WebGLTexture }).__webglTexture = map;
  const targets = Array.from({ length: count }, (_, layer) => {
    const framebuffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, map, 0, layer);
    gl.drawBuffers([gl.NONE]);
    const target = new THREE.WebGLRenderTarget(size, size);
    (renderer as unknown as LayerRenderer).setRenderTargetFramebuffer(target, framebuffer);
    return { target, framebuffer };
  });
  renderer.resetState();

  return {
    texture,
    collect: scene => casters.collect(scene),
    casting: casters.count,
    render(layer, camera, bias, matrix) {
      const previous = renderer.getRenderTarget();
      camera.updateMatrixWorld(true);
      renderer.setRenderTarget(targets[layer]!.target);
      renderer.render(casters.scene, camera);
      renderer.setRenderTarget(previous);
      matrix
        .makeTranslation(0, 0, bias)
        .multiply(TO_MAP)
        .multiply(camera.projectionMatrix)
        .multiply(camera.matrixWorldInverse);
    },
    compile() {
      // Shaders differ by whether they draw to the screen, so a layer has to be in place.
      renderer.setRenderTarget(targets[0]!.target);
      const compiled = programsReady(renderer, casters.scene, new THREE.PerspectiveCamera());
      renderer.setRenderTarget(null);
      return compiled.then(() => shaderBuilt(gl));
    },
    dispose() {
      casters.dispose();
      targets.forEach(({ target, framebuffer }) => {
        gl.deleteFramebuffer(framebuffer);
        target.dispose();
      });
      gl.deleteTexture(map);
    },
  };
}
