import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { createSharedValues } from './sharedValues.ts';

/**
 * The canvas and what is drawn into for it. Edges are smoothed in real light, not in screen colours, or bright ones would
 * keep their stair steps. A browser that can do that inside the canvas gets the picture straight; for others it takes a
 * detour over a target of its own, which costs time and memory.
 */
export type Screen = {
  renderer: THREE.WebGLRenderer;
  /** What the picture is drawn into; null for the canvas itself. */
  target: THREE.WebGLRenderTarget | null;
  /** In pixels. */
  readonly size: THREE.Vector2;
  setSize(width: number, height: number, pixelRatio: number): void;
  /** Brings a finished picture onto the canvas, if it isn't there already. */
  show(): void;
  dispose(): void;
};

const SAMPLES = 4;

/** Newer than the types that come with TypeScript. */
type Context = WebGL2RenderingContext & { drawingBufferStorage?(format: number, width: number, height: number): void };

/** Whether what is written to the canvas is light, which it turns into screen colours itself. */
export const canvasTakesLight = (renderer: THREE.WebGLRenderer) => 'drawingBufferStorage' in renderer.getContext();

/** Throws if WebGL is unavailable. */
export function createScreen(): Screen {
  const straight = 'drawingBufferStorage' in WebGL2RenderingContext.prototype;
  const renderer = new THREE.WebGLRenderer({ antialias: straight, powerPreference: 'high-performance' });
  if (straight) renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  // The canvas has to be opaque, or the page would shine through it.
  renderer.setClearColor(0x000000, 1);
  const gl = renderer.getContext() as Context,
    size = new THREE.Vector2();
  const shared = createSharedValues(gl),
    render = renderer.render.bind(renderer);
  // Whoever draws with this renderer, for the screen, a film or a reflection, finds the values up to date.
  renderer.render = (scene, camera) => {
    shared.publish();
    render(scene, camera);
  };
  const resize = (width: number, height: number, pixelRatio: number) => {
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
    renderer.getDrawingBufferSize(size);
  };
  if (straight)
    return {
      renderer,
      size,
      target: null,
      setSize(width, height, pixelRatio) {
        resize(width, height, pixelRatio);
        gl.drawingBufferStorage!(gl.SRGB8_ALPHA8, size.x, size.y);
      },
      show() {},
      dispose: shared.dispose,
    };

  const target = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    samples: SAMPLES,
    resolveDepthBuffer: false,
  });
  const material = new THREE.ShaderMaterial({
    uniforms: { source: { value: target.texture } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
    fragmentShader:
      'uniform sampler2D source; varying vec2 vUv; void main() { gl_FragColor = vec4( texture2D( source, vUv ).rgb, 1.0 );\n#include <colorspace_fragment>\n }',
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const quad = new FullScreenQuad(material);
  return {
    renderer,
    size,
    target,
    setSize(width, height, pixelRatio) {
      resize(width, height, pixelRatio);
      target.setSize(size.x, size.y);
    },
    show() {
      renderer.setRenderTarget(null);
      quad.render(renderer);
    },
    dispose() {
      shared.dispose();
      target.dispose();
      material.dispose();
      quad.dispose();
    },
  };
}
