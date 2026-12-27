/**
 * The one way to wait for shaders. three's own compileAsync asks every material for its program until it is built: one
 * that is disposed meanwhile, or got none, makes it throw inside a timer and leaves its promise unsettled for good, so
 * that whoever waits for it shows nothing.
 */
import type * as THREE from 'three';

type Compiler = {
  compile(scene: THREE.Object3D, camera: THREE.Camera, target?: THREE.Scene | null): Set<THREE.Material>;
  properties: { get(material: THREE.Material): unknown };
  getContext(): { isContextLost(): boolean };
};
type Built = { currentProgram?: { isReady(): boolean } };

const POLL_MS = 10;
let told = false;

/**
 * Compiles what `scene` needs and resolves once there is nothing left to wait for. It never rejects: a picture with a
 * shader missing is better than none, so what goes wrong is logged once and the view goes on with what it has.
 */
export function programsReady(
  renderer: Compiler,
  scene: THREE.Object3D,
  camera: THREE.Camera,
  target?: THREE.Scene,
): Promise<void> {
  return new Promise(resolve => {
    const failed = (error: unknown) => {
      if (!told) console.error('Shaders could not be prepared', error);
      told = true;
      resolve();
    };
    try {
      const waiting = renderer.compile(scene, camera, target);
      const poll = () => {
        try {
          // A lost card never says that anything is built.
          if (!renderer.getContext().isContextLost())
            for (const material of waiting) {
              const { currentProgram } = renderer.properties.get(material) as Built;
              // Without a program there is nothing to wait for: it was disposed, or never drawn.
              if (!currentProgram || currentProgram.isReady()) waiting.delete(material);
            }
          else waiting.clear();
          if (waiting.size) setTimeout(poll, POLL_MS);
          else resolve();
        } catch (error) {
          failed(error);
        }
      };
      poll();
    } catch (error) {
      failed(error);
    }
  });
}
