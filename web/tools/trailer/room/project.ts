// The camera of a frame laid over a plane of the room: the one transform that takes the plane's flat drawing to where
// the app's own picture has that plane, in true perspective.
import type { World } from './lettering.ts';

export type View = {
  /** World to the camera's picture, four by four, column by column. */
  matrix: readonly number[];
  /** The canvas that shows it, in pixels of the film. */
  canvas: readonly [x: number, y: number, width: number, height: number];
};

export type PlaneFrame = { origin: World; along: World; down: World };

/**
 * The CSS `matrix3d` for an element whose pixels are the plane's millimetres times `density`, its corner at the frame's
 * origin. Null where the origin is not in front of the camera.
 */
export function planeTransform(view: View, { origin, along, down }: PlaneFrame, density = 1): number[] | null {
  const [x, y, width, height] = view.canvas,
    m = view.matrix;
  /** A row of the camera's matrix applied to a direction, or with `w` 1 to a point. */
  const row = (index: number, [a, b, c]: World, w: 0 | 1) =>
    m[index]! * a + m[index + 4]! * b + m[index + 8]! * c + m[index + 12]! * w;
  const column = (vector: World, w: 0 | 1, scale: number) => {
    const clipX = row(0, vector, w),
      clipY = row(1, vector, w),
      clipW = row(3, vector, w);
    return [
      ((width / 2) * (clipX + clipW) + x * clipW) / scale,
      ((height / 2) * (clipW - clipY) + y * clipW) / scale,
      clipW / scale,
    ] as const;
  };
  const u = column(along, 0, density),
    v = column(down, 0, density),
    o = column(origin, 1, 1);
  if (o[2] <= 0) return null;
  // Scaled by the origin's depth, so that the numbers stay near one.
  const [a, b, c] = [u, v, o].map(([px, py, pw]) => [px / o[2], py / o[2], pw / o[2]] as const);
  return [a![0], a![1], 0, a![2], b![0], b![1], 0, b![2], 0, 0, 1, 0, c![0], c![1], 0, 1];
}
