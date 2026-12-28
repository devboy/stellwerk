// What the title layer of a shot draws, as data. Places are pixels of the film, times are frames of the shot.
import type { SceneFile } from '../capture/scene.ts';
import { FRAMES_PER_SECOND } from '../format.ts';

export type Point = readonly [x: number, y: number];
export type Press = { frame: number; at: Point };

/** The film's own pointer. */
export type Cursor = {
  /** Where its tip is, frame by frame; null where there is none. */
  pointer: readonly (Point | null)[];
  /** Every time the button goes down or comes up. */
  presses: readonly Press[];
};

/** `line` says under the name what the thing is. */
export type EndCard = { address: string; line?: string };

export type TitleSheet = {
  width: number;
  height: number;
  frames: number;
  cursor?: Cursor;
  end?: EndCard;
  /** The mark and name on their own ground, before the film. */
  logo?: true;
};

/** The sheet laid over a filmed shot: its length and the hand are the scene's. */
export function laidOver(sheet: TitleSheet, scene: SceneFile): TitleSheet {
  if (scene.fps !== FRAMES_PER_SECOND || scene.width !== sheet.width || scene.height !== sheet.height)
    throw new Error(`the scene is ${scene.width}x${scene.height} at ${scene.fps}, not ${sheet.width}x${sheet.height}`);
  return {
    ...sheet,
    frames: scene.frames,
    cursor: sheet.cursor && {
      pointer: scene.tracks.pointer,
      presses: scene.events
        .filter(event => event.kind === 'down' || event.kind === 'up')
        .map(({ frame, at }) => ({ frame, at: [at.x, at.y] })),
    },
  };
}
