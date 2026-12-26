import * as THREE from 'three';
import { displayFrame } from '../../rack3d/displayRange.ts';
import { canvasTakesLight } from '../../rack3d/screen.ts';
import type { Size } from '../studio/formats.ts';
import type { Caption } from './caption.ts';
import { blurRadius, type Lens } from './lens.ts';
import type { Look } from './look.ts';
import { createBlurPass, createBrightPass, createFinishPass, createSpreadPass } from './passes.ts';
import { color } from './targets.ts';
import type { Sight } from './darkroom.ts';

const EXPOSURE = 1;
/** Light that spreads is soft, so small pictures of it are plenty. Reach is a share of the picture's height per step. */
const BLOOM = { scale: 0.25, from: 0.3, reach: 0.0016 },
  SPILL = { scale: 0.0625, from: 0.2, reach: 0.0095 };

/**
 * The steps every picture goes through, live or finished: photographing the scene, blurring it as the lens would, and
 * developing it with its look and caption.
 */
export function createDeveloper({ renderer, scene, follow }: Sight) {
  const blur = createBlurPass(),
    bright = createBrightPass(),
    spread = createSpreadPass(),
    finish = createFinishPass();
  const pair = () => [color(THREE.HalfFloatType), color(THREE.HalfFloatType)] as const;
  const glow = pair(),
    spillLight = pair();
  const asLight = canvasTakesLight(renderer) ? 1 : 0;

  const shine = (
    source: THREE.Texture,
    { width, height }: Size,
    targets: typeof glow,
    { scale, from: threshold, reach }: typeof BLOOM,
  ) => {
    const w = Math.max(1, Math.round(width * scale)),
      h = Math.max(1, Math.round(height * scale));
    for (const target of targets) target.setSize(w, h);
    bright.uniforms.source.value = source;
    bright.uniforms.stride.value.set(0.25 / w, 0.25 / h);
    bright.uniforms.threshold.value = threshold;
    bright.draw(renderer, targets[0]);
    for (const [from, to, x, y] of [
      [targets[0], targets[1], (reach * height) / width, 0],
      [targets[1], targets[0], 0, reach],
    ] as const) {
      spread.uniforms.source.value = from.texture;
      spread.uniforms.stride.value.set(x, y);
      spread.draw(renderer, to);
    }
  };

  return {
    asLight,
    /** Materials bring light into the range of a screen themselves, and have to know the size they are drawn at. */
    photograph(target: THREE.WebGLRenderTarget, camera: THREE.PerspectiveCamera) {
      const kept = displayFrame.clone();
      displayFrame.set(1 / target.width, 1 / target.height, EXPOSURE, 1);
      follow(camera);
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(scene, camera);
      displayFrame.copy(kept);
    },
    /** Blurs a render as the lens would and returns the result. `turn` moves the places it looks at, so that they differ between samples. */
    soften(
      seen: THREE.WebGLRenderTarget,
      camera: THREE.PerspectiveCamera,
      lens: Lens,
      turn: number,
      target: THREE.WebGLRenderTarget,
    ) {
      if (lens.stop === null) return seen.texture;
      target.setSize(seen.width, seen.height);
      const { uniforms } = blur,
        aspect = target.width / target.height;
      uniforms.source.value = seen.texture;
      uniforms.depth.value = seen.depthTexture;
      uniforms.optics.value.set(camera.near, camera.far, lens.focusMm, blurRadius(lens, 1e9, aspect));
      uniforms.turn.value = turn;
      uniforms.aspect.value = aspect;
      uniforms.pixel.value = 1 / target.height;
      blur.draw(renderer, target);
      return target.texture;
    },
    /** Prepares the last step, onto a target or with null onto the canvas, and returns what draws it. */
    develop(
      source: THREE.Texture,
      size: Size,
      look: Look,
      caption: Caption | null,
      target: THREE.WebGLRenderTarget | null,
    ) {
      if (look.bloom > 0) shine(source, size, glow, BLOOM);
      if (look.spill > 0) shine(source, size, spillLight, SPILL);
      finish.setLook(look);
      const { uniforms } = finish;
      uniforms.source.value = source;
      uniforms.glow.value = glow[0].texture;
      uniforms.spillLight.value = spillLight[0].texture;
      uniforms.caption.value = caption?.texture ?? null;
      uniforms.captioned.value = caption?.opacity ?? 0;
      // Pixels are read bottom row first, and files want the top one first.
      uniforms.upsideDown.value = target ? 1 : 0;
      uniforms.asLight.value = target ? 0 : asLight;
      return () => finish.draw(renderer, target);
    },
    dispose() {
      for (const target of [...glow, ...spillLight]) target.dispose();
      for (const pass of [blur, bright, spread, finish]) pass.dispose();
    },
  };
}
export type Developer = ReturnType<typeof createDeveloper>;
