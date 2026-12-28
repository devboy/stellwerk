// What a shot needs so that type can be laid into its room: the camera of every frame, the room's measures, and the
// same moment drawn three more times: what stands in front of the written plane on white and on black, which together
// say how much it covers, and what lies behind it, which says how the plane is lit.
import type { Page } from 'playwright-core';
import { WIDE, type Format } from '../format.ts';
import type { Extras } from '../shot.ts';

/** The plane written on: the face the back wall's pictures hang on, or the top of the desk. */
export type Written = 'wall' | 'desk';

/** How far in front of the written face something begins to stand in front of it, in millimetres. */
const PROUD: Record<Written, number> = { wall: 0.6, desk: 1.2 };

type Plate = { side: 1 | -1; backdrop: number };

const draw =
  (plane: Written, plate: Plate | null) =>
  (page: Page): Promise<void> =>
    page.evaluate(
      ({ plane, plate, proud }) => {
        const camera = window.__stellwerkTest!.camera();
        // The flat view has no room: its plates show nothing apart, and nothing is painted on it.
        if (!camera) return;
        if (!plate) return camera.draw(null);
        const { wallZ, desk } = camera.room(),
          { side, backdrop } = plate,
          wall = plane === 'wall',
          normal: [number, number, number] = wall ? [0, 0, side] : [0, side, 0];
        camera.draw({ normal, constant: -side * ((wall ? wallZ : desk.topY) + proud), backdrop });
      },
      { plane, plate, proud: PROUD[plane] },
    );

/** Where the rack's canvas lies on the page and the matrix that drew it. */
export type Seen = { matrix: number[]; canvas: [x: number, y: number, width: number, height: number] };

export const inRoom = (plane: Written): Extras => ({
  tracks: {
    seen: page =>
      page.evaluate(() => {
        const camera = window.__stellwerkTest!.camera(),
          box = document.querySelector('[data-testid=rack3d-canvas]')?.getBoundingClientRect();
        return camera && box
          ? { matrix: camera.projection(), canvas: [box.x, box.y, box.width, box.height] }
          : { matrix: Array<number>(16).fill(0), canvas: [0, 0, 0, 0] };
      }),
    room: page => page.evaluate(() => window.__stellwerkTest!.camera()?.room() ?? null),
  },
  plates: {
    white: draw(plane, { side: 1, backdrop: 0xffffff }),
    black: draw(plane, { side: 1, backdrop: 0x000000 }),
    behind: draw(plane, { side: -1, backdrop: 0x000000 }),
  },
  restore: draw(plane, null),
});

/**
 * The wide picture with the app in a window small enough that its own menus and names can be read on a phone. A shot with
 * `inNearRoom` is filmed in it.
 */
export const NEAR: Format = { ...WIDE, scale: 2 };

/** `inRoom` for a shot filmed in `NEAR`: the painter of the room reads the canvas in the wide picture's page pixels. */
export function inNearRoom(plane: Written): Extras {
  const room = inRoom(plane),
    ratio = NEAR.scale / WIDE.scale;
  return {
    ...room,
    tracks: {
      ...room.tracks,
      async seen(page) {
        const seen = (await room.tracks!.seen!(page)) as Seen;
        return { ...seen, canvas: seen.canvas.map(length => length * ratio) };
      },
    },
  };
}
