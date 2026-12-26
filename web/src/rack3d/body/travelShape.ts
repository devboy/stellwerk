import type { Case } from '../../generated/contracts.ts';
import { HP_MM } from '../../generated/contracts.ts';
import { UPRIGHT_BANK } from '../../model/travelCase.ts';
import type { CabinetOutline } from '../cabinet.ts';
import { PANEL_HEIGHT_MM, type ProfilePoint } from '../cabinetProfile.ts';
import { panelHeightOf } from '../../model/rowFormat.ts';

/**
 * The measures of the travel case, read from its banks: a flight case around the upright rows, and under it, with a
 * base, a second one for the angled and the flat row. A 168 HP case with four rows is 900 x 620 x 160 mm, the base
 * 930 mm wide and 420 mm deep. Other sizes keep the thickness of everything.
 */

/** How far the upright part and the base reach beyond the rows, on each side. */
const SIDE_MM = 23.3,
  BASE_SIDE_MM = 38;
/** Above the top row and below the pitch of the lowest one: the black strip and the aluminium edge. */
const TOP_MM = 43,
  BOTTOM_MM = 38;
/** The laminate faces in front of and behind the rows. */
export const BACK_MM = -156,
  FRONT_MM = 1.5;
/** How far the aluminium edges stand proud of the laminate. */
export const EDGE_MM = 1.5;
export const FOOT_HEIGHT_MM = 12;
/** In front of the flat row: its black strip and the front board. */
const FRONT_STRIP_MM = 36;
/** How far the sides of the base rise above the module faces. */
const LIP_MM = 6;

export type Upright = {
  halfWidth: number;
  rowsWidth: number;
  top: number;
  bottom: number;
  rowsTop: number;
  panelsBottom: number;
};
export type Base = {
  halfWidth: number;
  /** Where the upright part stands on it. */
  deck: number;
  front: number;
  flatY: number;
  /** Where the flat panels end at the front. */
  panelsFront: number;
  /** The sides, anticlockwise in y/z from the lower back. */
  profile: ProfilePoint[];
};
/** Everything is measured from the middle of the case, which lies where its banks say: `x`. */
export type TravelShape = { x: number; upright: Upright; base?: Base; outlines: CabinetOutline[] };

export function travelShape({ banks, rows }: Case): TravelShape {
  const spanOf = (bankId: string) =>
    Math.max(...rows.filter(row => row.bankId === bankId).map(row => row.offsetMm + row.pitchMm));
  const uprightBank = banks.find(({ id }) => id === UPRIGHT_BANK)!;
  const rowsWidth = Math.max(...rows.map(row => row.capacityHp)) * HP_MM;
  const span = spanOf(UPRIGHT_BANK),
    lowest = rows.filter(row => row.bankId === UPRIGHT_BANK).reduce((a, b) => (b.offsetMm > a.offsetMm ? b : a));
  const upright: Upright = {
    halfWidth: rowsWidth / 2 + SIDE_MM,
    rowsWidth,
    top: uprightBank.yMm + TOP_MM,
    bottom: uprightBank.yMm - span - BOTTOM_MM,
    rowsTop: uprightBank.yMm,
    panelsBottom: uprightBank.yMm - span + lowest.pitchMm - panelHeightOf(lowest.format),
  };
  const flat = banks.find(({ tiltDeg }) => tiltDeg === 90),
    angled = banks.find(({ tiltDeg }) => tiltDeg === 45);
  const x = uprightBank.xMm;
  const outline = (points: ProfilePoint[], halfWidth: number): CabinetOutline => ({
    points,
    minX: x - halfWidth - EDGE_MM,
    maxX: x + halfWidth + EDGE_MM,
  });
  const box = (bottom: number, top: number): ProfilePoint[] => [
    { y: bottom, z: BACK_MM - EDGE_MM },
    { y: bottom, z: FRONT_MM },
    { y: top, z: FRONT_MM },
    { y: top, z: BACK_MM - EDGE_MM },
  ];
  // Standing alone it has its feet under it; on the base it begins where the base ends.
  const outlines = [outline(box(flat ? upright.bottom : 0, upright.top + EDGE_MM), upright.halfWidth)];
  if (!flat || !angled) return { x, upright, outlines };

  const halfWidth = rowsWidth / 2 + BASE_SIDE_MM,
    deck = upright.bottom;
  const front = flat.zMm + spanOf(flat.id) + FRONT_STRIP_MM,
    lipY = flat.yMm + LIP_MM;
  const tilt = (angled.tiltDeg * Math.PI) / 180;
  /** Where the sides, `LIP_MM` above the face of the angled row, are at this height. */
  const slopeZ = (y: number) => angled.zMm + (LIP_MM - Math.sin(tilt) * (y - angled.yMm)) / Math.cos(tilt);
  const profile: ProfilePoint[] = [
    { y: FOOT_HEIGHT_MM, z: BACK_MM },
    { y: FOOT_HEIGHT_MM, z: front },
    { y: lipY, z: front },
    { y: lipY, z: slopeZ(lipY) },
    { y: deck, z: slopeZ(deck) },
    { y: deck, z: BACK_MM },
  ].reverse();
  const base: Base = { halfWidth, deck, front, flatY: flat.yMm, panelsFront: flat.zMm + PANEL_HEIGHT_MM, profile };
  // Cables rest on the faces of the rows, not on the rims beside them.
  outlines.push(
    outline(
      [
        { y: 0, z: BACK_MM - EDGE_MM },
        { y: 0, z: front + EDGE_MM },
        { y: flat.yMm + EDGE_MM, z: front + EDGE_MM },
        { y: flat.yMm + EDGE_MM, z: flat.zMm },
        { y: deck, z: angled.zMm },
        { y: deck, z: BACK_MM - EDGE_MM },
      ].reverse(),
      halfWidth,
    ),
  );
  return { x, upright, base, outlines };
}
