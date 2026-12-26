import * as THREE from 'three';
import type { Size } from '../studio/formats.ts';
import type { Caption } from './caption.ts';
import { createDeveloper } from './developer.ts';
import { createExposer } from './exposer.ts';
import { mount, type Lens, type Stand } from './lens.ts';
import type { Look } from './look.ts';
import { color, colorWithDepth, disposeTargets } from './targets.ts';

export type Shot = { stand: Stand; lens: Lens; look: Look };
export type Exposure = {
  /** The shot at a moment of the exposure, from 0 to 1. */
  shotAt(moment: number): Shot;
  caption: Caption | null;
  size: Size;
  samples: number;
  /** Four bytes of red, green, blue and nothing for a picture, or the layout films use. */
  layout: 'RGBA' | 'NV12';
  signal: AbortSignal;
};
/** A place in the window, in CSS pixels from its top left. */
export type Place = Size & { left: number; top: number };

/**
 * Takes pictures of a scene. The live picture is one render with the blur of the lens; finished ones average many
 * such renders at their real size. Both blur in the same way, so a file looks like what was seen, only smoother.
 * Averaging views from all over the lens would be truer to a real camera, but thin cables close to it dissolve that way.
 */
export type Darkroom = {
  /** Draws the live picture into a part of the canvas and clears the rest, with no more pixels than `most` has. */
  preview(shot: Shot, caption: Caption | null, window: Size, place: Place, most?: Size): void;
  /** Takes one finished picture and returns its pixels, top row first. They are only valid until the next one is taken. */
  expose(exposure: Exposure): Promise<Uint8Array<ArrayBuffer>>;
  /** Shows the last finished picture in a part of the canvas, while the next one is being taken. */
  showFinished(window: Size, place: Place): void;
  /** Lets go of everything that was only needed for finished pictures. */
  cleanUp(): void;
  dispose(): void;
};

const SURROUND = new THREE.Color(0x07090a);
/** Renders that make a still picture smooth. */
export const STILL_SAMPLES = 32;

/** What is photographed. It hears of every camera before it is seen through it. */
export type Sight = {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  follow(camera: THREE.PerspectiveCamera): void;
};

export function createDarkroom(sight: Sight): Darkroom {
  const { renderer } = sight;
  const developer = createDeveloper(sight),
    exposer = createExposer(renderer, developer);
  const middle = new THREE.PerspectiveCamera();
  const live = { seen: colorWithDepth(THREE.HalfFloatType, { samples: 4 }), blurred: color(THREE.HalfFloatType) };

  /** Draws into one part of the canvas and leaves the rest dark. */
  const onCanvas = (window: Size, place: Place, show: () => void) => {
    const clearColor = renderer.getClearColor(new THREE.Color()),
      clearAlpha = renderer.getClearAlpha();
    renderer.setRenderTarget(null);
    renderer.setClearColor(SURROUND, 1);
    renderer.clear();
    renderer.setClearColor(clearColor, clearAlpha);
    renderer.setViewport(place.left, window.height - place.top - place.height, place.width, place.height);
    show();
    renderer.setViewport(0, 0, window.width, window.height);
  };

  return {
    preview(shot, caption, window, place, most) {
      const ratio = Math.min(renderer.getPixelRatio(), most ? most.height / place.height : Infinity),
        size = { width: Math.round(place.width * ratio), height: Math.round(place.height * ratio) },
        aspect = place.width / place.height;
      live.seen.setSize(size.width, size.height);
      mount(middle, shot.stand, shot.lens, aspect);
      developer.photograph(live.seen, middle);
      const source = developer.soften(live.seen, middle, shot.lens, 0, live.blurred);
      onCanvas(window, place, developer.develop(source, size, shot.look, caption, null));
    },
    showFinished: (window, place) => onCanvas(window, place, exposer.draw),
    expose: exposer.expose,
    cleanUp: exposer.cleanUp,
    dispose() {
      disposeTargets(Object.values(live));
      developer.dispose();
      exposer.dispose();
    },
  };
}
