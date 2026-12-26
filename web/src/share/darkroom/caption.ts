import * as THREE from 'three';
import { FONT, INK } from '../../design/canvas.ts';
import type { Size } from '../studio/formats.ts';

/** Two lines of text in the lower left of a picture, drawn at the picture's own size. */
export type Caption = { texture: THREE.Texture; opacity: number; dispose(): void };
export type CaptionText = { title: string; detail: string };

/** Sizes as shares of the picture's shorter edge. */
const MARGIN = 0.06,
  TITLE = 0.052,
  DETAIL = 0.031,
  GAP = 0.02,
  SHADE = 0.24;
/** Instagram lays its own controls over the lowest part of a picture that fills a phone. */
const PHONE = { aspect: 0.65, keptFree: 0.21 };

/** Sets the font as large as the text allows, because words are never cut off. */
function fit(context: CanvasRenderingContext2D, text: string, weight: number, size: number, width: number): void {
  context.font = `${weight} ${size}px ${FONT}`;
  const needed = context.measureText(text).width;
  if (needed > width) context.font = `${weight} ${(size * width) / needed}px ${FONT}`;
}

export function createCaption({ title, detail }: CaptionText, { width, height }: Size): Caption | null {
  const canvas = document.createElement('canvas'),
    context = canvas.getContext('2d');
  if (!context || !title.trim()) return null;
  canvas.width = width;
  canvas.height = height;
  const unit = Math.min(width, height),
    left = unit * MARGIN,
    bottom = height - (width / height < PHONE.aspect ? height * PHONE.keptFree : left),
    room = width - 2 * left,
    top = bottom - unit * SHADE;
  const shade = context.createLinearGradient(0, top, 0, bottom);
  shade.addColorStop(0, 'rgb(0 0 0 / 0)');
  shade.addColorStop(1, 'rgb(0 0 0 / 0.55)');
  context.fillStyle = shade;
  context.fillRect(0, top, width, height - top);
  context.textBaseline = 'alphabetic';
  context.fillStyle = INK.strong;
  fit(context, detail, 500, unit * DETAIL, room);
  context.fillText(detail, left, bottom);
  context.letterSpacing = `${-unit * TITLE * 0.012}px`;
  fit(context, title, 650, unit * TITLE, room);
  context.fillText(title, left, detail ? bottom - unit * (DETAIL + GAP) : bottom);
  const texture = new THREE.CanvasTexture(canvas);
  texture.premultiplyAlpha = true;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  return { texture, opacity: 1, dispose: () => texture.dispose() };
}

/** Draws captions one after another and keeps the last one, as words that stay the same are drawn once. */
export function createCaptioner(): {
  of(words: (CaptionText & { opacity: number }) | null, size: Size): Caption | null;
  dispose(): void;
} {
  let caption: Caption | null = null,
    written = '';
  return {
    of(words, size) {
      if (!words || words.opacity <= 0) return null;
      const key = [words.title, words.detail, size.width, size.height].join('\n');
      if (key !== written) {
        caption?.dispose();
        caption = createCaption(words, size);
        written = key;
      }
      if (caption) caption.opacity = words.opacity;
      return caption;
    },
    dispose() {
      caption?.dispose();
      caption = null;
      written = '';
    },
  };
}
