import type { RowOnScreen } from '../casing/places.ts';
import { UPRIGHT_BANK } from '../model/travelCase.ts';
import { toScreen, type Camera } from './camera.ts';
import { rowReach, type RackLayout } from './rackLayout.ts';

/** The upright rows as this camera shows them, on a canvas that starts here. */
export function rowsOnScreen(layout: RackLayout, camera: Camera, canvas: { left: number; top: number }): RowOnScreen[] {
  return layout.rows
    .filter(({ row }) => row.bankId === UPRIGHT_BANK)
    .map(item => {
      const { row } = item,
        { x, y, width, height } = rowReach(item);
      const at = (dx: number, dy: number) => {
        const point = toScreen(camera, { x: x + dx, y: y + dy });
        return { x: point.x + canvas.left, y: point.y + canvas.top };
      };
      return { id: row.id, hp: row.capacityHp, corners: [at(0, 0), at(width, 0), at(width, height), at(0, height)] };
    });
}
