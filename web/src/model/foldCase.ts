import { FOLD_LIMITS, PITCH_MM, TRAVEL_LIMITS, type Bank, type Case, type Row } from '../generated/contracts.ts';
import { clamp, newRowId, span, widestHp, type CaseSize, type CaseSizing } from './caseSizes.ts';
import { COMMON_HP } from './travelCase.ts';
import { renumbered, stacked, stackHeight } from './rowStack.ts';

/**
 * A case in two equal halves, hinged at the back of the lower one, which lies flat. The upper one is the same box turned
 * about that hinge until it stands, so that turned down again it covers the lower one exactly.
 */

export const UPPER_BANK = 'bank-upper',
  LOWER_BANK = 'bank-lower';

/** The room behind the panels of each half. */
export const FOLD_DEPTH_MM = 70;
/**
 * The measures of a half, around its bank: the walls beyond the rows, at both ends alike; the back board behind the
 * room; and how far the edges stand proud of the rim the panels lie in.
 */
export const HALF = { rim: 16, back: 13, front: 1.5, edge: 1.5 } as const;
export const FOOT_MM = 10;

const round = (mm: number) => Math.round(mm * 100) / 100;

/** Over the desk, which is at 0: the face of the lower half, whose back stands on its feet. */
const FACE_MM = FOOT_MM + HALF.edge + HALF.back + FOLD_DEPTH_MM;
/** The line the upper half turns about: where the two rims meet at the back. */
export const HINGE = { y: FACE_MM + HALF.front + HALF.edge, z: -(HALF.rim + HALF.edge) };

export const DEFAULT_ANGLE = 80;
const ANGLE = { min: 90 - FOLD_LIMITS.tiltDeg.max, max: 90 };

/** The banks of a case whose halves are this high inside. */
function banksOf(height: number, angle: number): Bank[] {
  const tiltDeg = 90 - angle,
    tilt = (tiltDeg * Math.PI) / 180;
  // Where the bank has to be for the lower edge of the upper rim to lie on the hinge.
  const reach = height + HALF.rim + HALF.edge,
    proud = HALF.front + HALF.edge;
  const bank = (id: string, label: string, tiltDeg: number, yMm: number, zMm: number): Bank => ({
    id,
    label,
    tiltDeg,
    xMm: 0,
    yMm: round(yMm),
    zMm: round(zMm),
    wallDepthMm: FOLD_DEPTH_MM,
  });
  return [
    bank(
      UPPER_BANK,
      'Upper half',
      tiltDeg,
      HINGE.y + reach * Math.cos(tilt) - proud * Math.sin(tilt),
      HINGE.z - reach * Math.sin(tilt) - proud * Math.cos(tilt),
    ),
    bank(LOWER_BANK, 'Lower half', 90, FACE_MM, 0),
  ];
}

/** The ids the rows of a new folding case take over: those of the upper half from the top, then of the lower one. */
function takenIds(rows: number, previous: Case | undefined): (string | undefined)[] {
  if (!previous) return [];
  // From another kind of case the row of the same number, counted from the top, goes on.
  if (previous.body !== 'fold') return previous.rows.map(row => row.id);
  const idsIn = (bankId: string) =>
    previous.rows
      .filter(row => row.bankId === bankId)
      .sort((a, b) => a.offsetMm - b.offsetMm)
      .map(row => row.id);
  const upper = idsIn(UPPER_BANK),
    lower = idsIn(LOWER_BANK);
  // A new row is the upper one's topmost and the lower one's frontmost, away from the hinge.
  return [
    ...Array.from({ length: rows }, (_, index) => upper[upper.length - rows + index]),
    ...Array.from({ length: rows }, (_, index) => lower[index]),
  ];
}

/** Banks and rows of a folding case of this size. Rows that stay keep the ids they have in the previous case. */
export function foldCase(size: CaseSize, previous?: Case): { banks: Bank[]; rows: Row[] } {
  const hp = clamp(size.hp, TRAVEL_LIMITS.hp),
    rows = clamp(size.rows, FOLD_LIMITS.rows),
    angle = clamp(size.angle ?? DEFAULT_ANGLE, ANGLE),
    taken = takenIds(rows, previous);
  return {
    banks: banksOf(rows * PITCH_MM, angle),
    rows: [UPPER_BANK, LOWER_BANK].flatMap((bankId, half) =>
      Array.from({ length: rows }, (_, index) => ({
        id: taken[half * rows + index] ?? newRowId(),
        bankId,
        label: `${half ? 'Lower' : 'Upper'} ${index + 1}`,
        capacityHp: hp,
        pitchMm: PITCH_MM,
        offsetMm: round(index * PITCH_MM),
      })),
    ),
  };
}

function sizeOf({ body, banks, rows }: Case): CaseSize | undefined {
  const upper = banks.find(bank => bank.id === UPPER_BANK);
  if (body !== 'fold' || !upper) return undefined;
  const own = rows.filter(row => row.bankId === UPPER_BANK && !row.format);
  return { hp: own[0]!.capacityHp, rows: own.length, angle: 90 - upper.tiltDeg };
}

/** The size that holds this many rows: both halves alike, so an odd number leaves the last row empty. */
const holding = (hp: number, total: number): CaseSize => ({
  hp: clamp(hp, TRAVEL_LIMITS.hp),
  rows: clamp(Math.ceil(total / 2), FOLD_LIMITS.rows),
  angle: DEFAULT_ANGLE,
});

/** A folding case has any width, one to three rows in each half, and stands open from 60 to 90 degrees. */
export const foldSizing: CaseSizing = {
  range: { hp: TRAVEL_LIMITS.hp, rows: FOLD_LIMITS.rows, commonHp: COMMON_HP, angle: ANGLE },
  totals: span(FOLD_LIMITS.rows).map(rows => rows * 2),
  holding,
  sizeOf,
  mirrorBank: LOWER_BANK,
  restacked(value, rows) {
    const next = stacked(renumbered(renumbered(rows, UPPER_BANK, 'Upper'), LOWER_BANK, 'Lower')),
      upper = value.banks.find(bank => bank.id === UPPER_BANK)!;
    return { ...value, rows: next, banks: banksOf(stackHeight(next, UPPER_BANK), 90 - upper.tiltDeg) };
  },
  like: value => sizeOf(value) ?? holding(widestHp(value), value.rows.length),
  resized: (value, size) => ({ ...value, ...foldCase({ angle: sizeOf(value)?.angle, ...size }, value) }),
};
