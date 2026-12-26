import type { Gear } from '../generated/contracts.ts';
import { gearFace, type GearSide } from '../model/gearFace.ts';
import type { Bounds } from './camera';

/** The case around a face, and what parts the back from the top: the back lies above, as if leaned over. */
const RIM_MM = 6;
const FOLD_MM = 10;

export type GearPart = { side: GearSide; definition: ReturnType<typeof gearFace>; panel: Bounds; plate: Bounds };
export type GearLayout = { parts: readonly GearPart[]; extent: Bounds };

export function gearLayout(gear: Gear): GearLayout {
  let y = 0;
  const width = gear.body.widthMm + 2 * RIM_MM;
  const parts = (['back', 'top'] as const).map((side): GearPart => {
    const definition = gearFace(gear, side),
      plate = { x: 0, y, width, height: definition.panelHeightMm + 2 * RIM_MM };
    y += plate.height + FOLD_MM;
    return {
      side,
      definition,
      plate,
      panel: { x: RIM_MM, y: plate.y + RIM_MM, width: gear.body.widthMm, height: definition.panelHeightMm },
    };
  });
  return { parts, extent: { x: 0, y: 0, width, height: y - FOLD_MM } };
}
