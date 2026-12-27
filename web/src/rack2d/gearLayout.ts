import { HP_MM, type Gear } from '../generated/contracts.ts';
import { carries, caseSides, gearFace, type GearSide } from '../hardware/gearFace.ts';
import type { Bounds } from './camera';

/** The case around a face, and what parts one face from the next: the back lies above the top, as if leaned over. */
const RIM_MM = 6;
const FOLD_MM = 10;

export type GearPart = { side: string; definition: ReturnType<typeof gearFace>; panel: Bounds; plate: Bounds };
export type GearLayout = { parts: readonly GearPart[]; extent: Bounds; color: string; corner: number };

const laid = new WeakMap<Gear, GearLayout>();

/** One layout for each device, so that its faces stay the same objects. */
export function gearLayout(gear: Gear): GearLayout {
  let layout = laid.get(gear);
  if (!layout) laid.set(gear, (layout = lay(gear)));
  return layout;
}

function lay(gear: Gear): GearLayout {
  let y = 0;
  const across = gear.body.widthMm + 2 * RIM_MM;
  // The raised back has every jack straight above where it really is, so left stays left. A bare side is not laid out.
  const sides: GearSide[] = [
    'raised',
    ...caseSides(gear).filter(side => side !== 'back' && (side === 'top' || carries(gear[side]!))),
  ];
  const parts = sides.map((side): GearPart => {
    const definition = gearFace(gear, side),
      panelWidth = definition.hp * HP_MM,
      width = panelWidth + 2 * RIM_MM,
      // A side wall lies on the side it is on.
      plate = { x: side === 'right' ? across - width : 0, y, width, height: definition.panelHeightMm + 2 * RIM_MM };
    y += plate.height + FOLD_MM;
    return {
      side,
      definition,
      plate,
      panel: { x: plate.x + RIM_MM, y: plate.y + RIM_MM, width: panelWidth, height: definition.panelHeightMm },
    };
  });
  const { color, edgeMm = 3 } = gear.body;
  return { parts, extent: { x: 0, y: 0, width: across, height: y - FOLD_MM }, color, corner: edgeMm };
}
