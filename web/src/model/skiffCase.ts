import { PITCH_MM, SKIFF_LIMITS, type Bank, type Case, type Row } from '../generated/contracts.ts';
import { clamp, newRowId, span, widestHp, type CaseSize, type CaseSizing } from './caseSizes.ts';
import { renumbered, stacked, stackHeight } from './rowStack.ts';

/**
 * A skiff: one low box that lies on the desk, flat or raised at the back by a wedge. Its rows share one plane. Its
 * depth is that of the box from outside, and its tilt how far the plane rises towards the back.
 */

export const DECK_BANK = 'bank-deck';

/**
 * The measures of the box around its rows: its walls beyond them at both ends, how far the end cheeks reach beyond the
 * walls, the rim the panels lie in, how much of the depth is not room behind the panels, and its feet.
 */
export const BOX = { rim: 14, cheek: 16, proud: 3, front: 1.5, floor: 10, foot: 8 } as const;
/** Where the back of the box stands, in front of the middle of the desk. */
const BACK_Z_MM = -17.5;

const HP = SKIFF_LIMITS.hp,
  ROWS = SKIFF_LIMITS.rows,
  DEPTH = { min: SKIFF_LIMITS.depthMm.min, max: SKIFF_LIMITS.depthMm.max, common: [45, 60, 75] },
  TILTS = [0, 7, 15] as const,
  COMMON_HP = [62, 84, 104, 126, 168] as const;
const DEFAULTS = { depth: 60, tilt: 0 };

const round = (mm: number) => Math.round(mm * 100) / 100;

/** The one bank of a skiff whose rows are this high together. */
function bankOf(height: number, depth: number, tilt: number): Bank {
  const tiltDeg = 90 - tilt,
    angle = (tiltDeg * Math.PI) / 180;
  const ends = [BOX.rim + BOX.proud, -height - BOX.rim - BOX.proud],
    faces = [BOX.front, BOX.front - depth];
  const corners = ends.flatMap(y =>
    faces.map(z => ({
      y: y * Math.cos(angle) + z * Math.sin(angle),
      z: -y * Math.sin(angle) + z * Math.cos(angle),
    })),
  );
  return {
    id: DECK_BANK,
    label: 'Deck',
    tiltDeg,
    xMm: 0,
    // Its lowest corner stands on the feet, and its back where the desk begins.
    yMm: round(BOX.foot - Math.min(...corners.map(corner => corner.y))),
    zMm: round(BACK_Z_MM - Math.min(...corners.map(corner => corner.z))),
    wallDepthMm: depth - BOX.floor,
  };
}

/** Banks and rows of a skiff of this size, of 3U rows alone. Rows that stay keep the ids they have in `previous`. */
export function skiffCase(size: CaseSize, previous?: Case): { banks: Bank[]; rows: Row[] } {
  const hp = clamp(size.hp, HP),
    rows = clamp(size.rows, ROWS),
    depth = clamp(size.depth ?? DEFAULTS.depth, DEPTH),
    tilt = size.tilt ?? DEFAULTS.tilt;
  // A skiff's own rows are counted from the front, so that a new one is at the back; others from the top.
  const own = previous?.body === 'skiff',
    before = previous?.rows ?? [],
    ids = (own ? [...before].sort((a, b) => b.offsetMm - a.offsetMm) : before).map(row => row.id);
  const taken = Array.from({ length: rows }, (_, index) => ids[own ? rows - 1 - index : index]);
  return {
    banks: [bankOf(rows * PITCH_MM, depth, tilt)],
    rows: taken.map((id, index) => ({
      id: id ?? newRowId(),
      bankId: DECK_BANK,
      label: `Row ${index + 1}`,
      capacityHp: hp,
      pitchMm: PITCH_MM,
      offsetMm: round(index * PITCH_MM),
    })),
  };
}

function sizeOf({ body, banks, rows }: Case): CaseSize | undefined {
  const bank = banks.find(item => item.id === DECK_BANK);
  if (body !== 'skiff' || !bank) return undefined;
  const own = rows.filter(row => !row.format);
  return { hp: own[0]!.capacityHp, rows: own.length, depth: bank.wallDepthMm + BOX.floor, tilt: 90 - bank.tiltDeg };
}

const holding = (hp: number, total: number): CaseSize => ({ hp: clamp(hp, HP), rows: clamp(total, ROWS), ...DEFAULTS });

export const skiffSizing: CaseSizing = {
  range: { hp: HP, rows: ROWS, commonHp: COMMON_HP, depth: DEPTH, tilts: TILTS },
  totals: span(ROWS),
  holding,
  sizeOf,
  like: value => sizeOf(value) ?? holding(widestHp(value), value.rows.filter(row => !row.format).length),
  restacked(value, rows) {
    const next = stacked(renumbered(rows, DECK_BANK, 'Row')),
      { depth, tilt } = sizeOf(value) ?? DEFAULTS;
    return { ...value, rows: next, banks: [bankOf(stackHeight(next, DECK_BANK), depth!, tilt!)] };
  },
  resized(value, size) {
    const now = sizeOf(value);
    return { ...value, ...skiffCase({ depth: now?.depth, tilt: now?.tilt, ...size }, value) };
  },
};
