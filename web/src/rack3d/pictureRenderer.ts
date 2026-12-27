import { programsReady } from './programsReady.ts';
import * as THREE from 'three';
import type { Pieces } from './backgroundWork.ts';
import { DRAWN_TOGETHER } from './drawOrder.ts';
import { displayFrame } from './displayRange.ts';
import { gpuCaughtUp, shaderBuilt } from './gpuFence.ts';
import { createGpuTimer } from './gpuTimer.ts';
import type { Screen } from './screen.ts';

/**
 * Draws the picture. There is only one kind of frame: a camera pose always gives the same pixels, whether it is passed
 * through or rested on, so nothing can change when a movement starts or stops.
 */
export type PictureRenderer = {
  setSize(width: number, height: number, pixelRatio: number): void;
  draw(scene: THREE.Scene, camera: THREE.PerspectiveCamera): void;
  /**
   * Starts compiling shaders, material by material: for what can be seen of an object, or also for what is hidden in it,
   * which would otherwise be built in the first frame that shows it. The result settles once the driver is done with all of it.
   */
  compile(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    what: THREE.Object3D,
    hidden: boolean,
  ): Pieces<{ finished: Promise<unknown> }>;
  /**
   * Draws every kind of object once, unseen, pausing in between. Some drivers finish a shader only when it is first
   * drawn with, which would otherwise all happen in the first frame.
   */
  warmUp(scene: THREE.Scene, camera: THREE.PerspectiveCamera, unreflected: THREE.Object3D): Pieces<void>;
  stats(): { pixelRatio: number; gpuMs: number | null };
  dispose(): void;
};

export function createPictureRenderer(screen: Screen, exposure: number): PictureRenderer {
  const { renderer, target } = screen;
  const gl = renderer.getContext() as WebGL2RenderingContext;
  /** Like the targets reflections are captured into, which take shaders of their own. */
  const capture = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
  const timer = createGpuTimer(gl);
  /** What leaves its drawing to others needs no shader of its own. */
  const elsewhere = new THREE.Layers();
  elsewhere.set(DRAWN_TOGETHER);

  return {
    setSize(width, height, pixelRatio) {
      screen.setSize(width, height, pixelRatio);
      displayFrame.set(1 / screen.size.x, 1 / screen.size.y, exposure, 1);
    },
    draw(scene, camera) {
      timer.measure(() => {
        renderer.setRenderTarget(target);
        renderer.clear();
        renderer.render(scene, camera);
        screen.show();
      });
    },
    *compile(scene, camera, what, hidden) {
      const users = new Map<string, THREE.Mesh>();
      const use = (child: THREE.Object3D) => {
        if (child instanceof THREE.Mesh && !child.layers.test(elsewhere))
          users.set(
            `${[child.material].flat().map((material: THREE.Material) => material.uuid)}|${child instanceof THREE.InstancedMesh}`,
            child,
          );
      };
      if (hidden) what.traverse(use);
      else what.traverseVisible(use);
      const compiled: Promise<unknown>[] = [];
      for (const mesh of users.values()) {
        // Shaders differ by what they draw into, so the target has to be in place.
        const known = renderer.info.programs?.length;
        renderer.setRenderTarget(target);
        compiled.push(programsReady(renderer, mesh, camera, scene));
        renderer.setRenderTarget(null);
        yield renderer.info.programs?.length === known ? undefined : shaderBuilt(gl);
      }
      return { finished: Promise.all(compiled) };
    },
    *warmUp(scene, camera, unreflected) {
      const hidden: THREE.Mesh[] = [];
      const kindOf = (mesh: THREE.Mesh) => {
        const material = [mesh.material].flat()[0] as THREE.Material & { defines?: Record<string, string> };
        return [
          material.type,
          material.side,
          material.transparent,
          material.blending,
          material.depthWrite,
          material.alphaTest > 0,
          material.customProgramCacheKey(),
          JSON.stringify(material.defines),
          ...Object.keys(material).filter(
            name => (material as unknown as Record<string, unknown>)[name] instanceof THREE.Texture,
          ),
          mesh instanceof THREE.InstancedMesh && !!mesh.instanceColor,
          mesh instanceof THREE.InstancedMesh,
          mesh instanceof THREE.BatchedMesh,
        ].join('|');
      };
      const drawn = new Map<string, THREE.Mesh>(),
        reflected = new Map<string, THREE.Mesh>();
      scene.traverseVisible(child => {
        if (!(child instanceof THREE.Mesh) || child.layers.test(elsewhere)) return;
        hidden.push(child);
        drawn.set(kindOf(child), child);
        let at: THREE.Object3D | null = child;
        while (at && at !== unreflected) at = at.parent;
        if (!at) reflected.set(kindOf(child), child);
      });
      for (const mesh of hidden) mesh.visible = false;
      for (const [output, kinds] of [
        [target, drawn],
        [capture, reflected],
      ] as const)
        for (const mesh of kinds.values()) {
          const culled = mesh.frustumCulled;
          mesh.visible = true;
          mesh.frustumCulled = false;
          renderer.setRenderTarget(output);
          renderer.render(scene, camera);
          renderer.setRenderTarget(null);
          mesh.visible = false;
          mesh.frustumCulled = culled;
          yield gpuCaughtUp(gl);
        }
      for (const mesh of hidden) mesh.visible = true;
    },
    stats: () => ({ pixelRatio: renderer.getPixelRatio(), gpuMs: timer.latest() }),
    dispose() {
      timer.dispose();
      capture.dispose();
    },
  };
}
