// Words that stand in the room, as data, and where they are in it: on the face the pictures hang on, or lying on the
// desk.
import type { FilmRoom } from '../../../src/rack3d/view/filmPlates.ts';

export type World = readonly [x: number, y: number, z: number];

/** Where the middle of the first letters' baseline is, in the world's millimetres. */
type Spot =
  | { on: 'wall'; at: readonly [x: number, y: number] }
  /** `yaw` is that of the camera the line is to be read by. */
  | { on: 'desk'; at: readonly [x: number, z: number]; yaw: number };

export type Lettering = Spot & {
  text: string;
  /** The height of the type in the world. */
  size: number;
  /** As a percentage of the face's normal width. */
  stretch?: number;
  /** The frame of the shot from which it is there, whole; without, the first. */
  from?: number;
  /** The frame from which it is gone, where something that is not of the room would come to lie over it. */
  until?: number;
  /** For a patch whose own colour is darker than the plane's usual, so that the paint on it is as white. */
  gain?: number;
  /** The colour the paint comes to where it is brightest, of 255; without, near white. */
  ink?: readonly [r: number, g: number, b: number];
};

/** A lettering with its plane laid out: the point it stands on and the ways its line and its lines run. */
export type Laid = Omit<Lettering, 'on' | 'at' | 'yaw'> & { at: World; along: World; down: World };

export function laidIn(room: FilmRoom, lettering: Lettering): Laid {
  if (lettering.on === 'wall') {
    const { on, at, ...line } = lettering;
    return { ...line, at: [at[0], at[1], room.wallZ], along: [1, 0, 0], down: [0, -1, 0] };
  }
  const { on, at, yaw, ...line } = lettering;
  return {
    ...line,
    at: [at[0], room.desk.topY, at[1]],
    along: [Math.cos(yaw), 0, -Math.sin(yaw)],
    down: [Math.sin(yaw), 0, Math.cos(yaw)],
  };
}
