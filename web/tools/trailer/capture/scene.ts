// scene.json: what a filmed shot tells the layers over its picture and its sound. Every writer and reader of the file
// takes its shape from here.
import type { Happening } from '../shot.ts';

/** In pixels of the film. */
export type Pixel = readonly [x: number, y: number];

export type SceneEventKind = Happening | 'down' | 'up' | 'key';

export type SceneEvent = {
  frame: number;
  kind: SceneEventKind;
  at: { x: number; y: number };
  key?: string;
};

export type SceneFile = {
  fps: number;
  frames: number;
  width: number;
  height: number;
  events: readonly SceneEvent[];
  /** One entry per frame. */
  tracks: { pointer: readonly (Pixel | null)[] };
  /** The tracks a shot asked for of its own, by name, one entry per frame. */
  extra?: Readonly<Record<string, readonly unknown[]>>;
};
