import * as THREE from 'three';
import { gpuCaughtUp } from '../../rack3d/gpuFence.ts';
import type { Exposure } from './darkroom.ts';
import type { Developer } from './developer.ts';
import { inPixel, mount, shift } from './lens.ts';
import { createShowPass, createSumPass, createVideoPass } from './passes.ts';
import { color, colorWithDepth, disposeTargets } from './targets.ts';

/** Renders between two waits for the graphics card. */
const SAMPLES_PER_WAIT = 4;
/** Steps of this part of a whole spread evenly, however many there are. */
const GOLDEN = 0.6180339887498949;
/** Fewer samples than this leave stair steps, unless each of them is smoothed by itself. */
const SMOOTH_BY_THEMSELVES = 24;

/** Finished pictures: many renders summed up, developed, and read back as bytes. */
export function createExposer(renderer: THREE.WebGLRenderer, developer: Developer) {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  // Without this the browser cannot add up float pictures.
  gl.getExtension('EXT_float_blend');
  const sum = createSumPass(),
    copy = createShowPass(),
    toVideo = createVideoPass();
  const middle = new THREE.PerspectiveCamera(),
    sampled = new THREE.PerspectiveCamera();
  sampled.matrixAutoUpdate = true;
  const finished = {
    sample: colorWithDepth(THREE.HalfFloatType),
    blurred: color(THREE.HalfFloatType),
    total: color(THREE.FloatType, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }),
    output: color(THREE.UnsignedByteType),
    video: color(THREE.UnsignedByteType),
  };
  let pixels = new Uint8Array(0);
  copy.uniforms.asLight.value = developer.asLight;

  /** Adds up renders of the scene into `total`, each with its own shot of the exposure and shifted within a pixel. */
  const accumulate = async ({ shotAt, size, samples, signal }: Exposure) => {
    const { sample, total } = finished,
      aspect = size.width / size.height;
    renderer.setRenderTarget(total);
    const clearColor = renderer.getClearColor(new THREE.Color()),
      clearAlpha = renderer.getClearAlpha();
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.setClearColor(clearColor, clearAlpha);
    sum.uniforms.weight.value = 1 / samples;
    const autoClear = renderer.autoClear;
    for (let index = 0; index < samples; index += 1) {
      const { stand, lens } = shotAt((0.5 + index * GOLDEN) % 1);
      mount(middle, stand, lens, aspect);
      shift(sampled, middle, inPixel(index), size);
      developer.photograph(sample, sampled);
      sum.uniforms.source.value = developer.soften(
        sample,
        middle,
        lens,
        index * GOLDEN * Math.PI * 2,
        finished.blurred,
      );
      renderer.autoClear = false;
      sum.draw(renderer, total);
      renderer.autoClear = autoClear;
      if (index % SAMPLES_PER_WAIT === SAMPLES_PER_WAIT - 1) {
        renderer.setRenderTarget(null);
        await gpuCaughtUp(gl);
        signal.throwIfAborted();
      }
    }
  };
  /** Brings the developed picture into the layout asked for and reads it. */
  const read = async ({ size, layout }: Exposure) => {
    const { output } = finished;
    let packed = output;
    if (layout === 'NV12') {
      packed = finished.video;
      packed.setSize(size.width / 4, size.height * 1.5);
      toVideo.uniforms.source.value = output.texture;
      toVideo.uniforms.size.value.set(size.width, size.height);
      toVideo.draw(renderer, packed);
    }
    renderer.setRenderTarget(null);
    const bytes = packed.width * packed.height * 4;
    if (pixels.length !== bytes) pixels = new Uint8Array(bytes);
    await renderer.readRenderTargetPixelsAsync(packed, 0, 0, packed.width, packed.height, pixels);
    return pixels;
  };
  const cleanUp = () => {
    for (const target of Object.values(finished)) {
      target.dispose();
      target.setSize(1, 1);
    }
    pixels = new Uint8Array(0);
  };

  return {
    async expose(exposure: Exposure): Promise<Uint8Array<ArrayBuffer>> {
      const { shotAt, caption, size, samples } = exposure,
        { sample, total, output } = finished,
        multisampling = samples < SMOOTH_BY_THEMSELVES ? 4 : 0;
      if (sample.samples !== multisampling) {
        sample.dispose();
        sample.samples = multisampling;
      }
      for (const target of [sample, total, output]) target.setSize(size.width, size.height);
      await accumulate(exposure);
      developer.develop(total.texture, size, shotAt(0.5).look, caption, output)();
      return read(exposure);
    },
    /** Puts the last finished picture on the canvas, as far as the viewport goes. */
    draw() {
      copy.uniforms.source.value = finished.output.texture;
      copy.draw(renderer, null);
    },
    cleanUp,
    dispose() {
      disposeTargets(Object.values(finished));
      for (const pass of [sum, copy, toVideo]) pass.dispose();
      pixels = new Uint8Array(0);
    },
  };
}
