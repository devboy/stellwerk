import { PITCH_MM, TRAVEL_LIMITS, type Bank, type Case, type Row } from '../generated/contracts.ts';
import { clamp, newRowId, span, widestHp, type CaseSizing } from './caseSizes.ts';
import { renumbered, stacked, stackHeight } from './rowStack.ts';

export type TravelSize = { hp: number; rows: number; base: boolean };

/** Widths that cases are commonly built in. */
export const COMMON_HP = [84, 104, 126, 168] as const;

export const UPRIGHT_BANK = 'bank-upright';
const ANGLED_BANK = 'bank-angled',
  FLAT_BANK = 'bank-flat';

/** Above the desk, which is at 0: the face of the flat row, and the lower edge of the upright part when it stands alone. */
const FLAT_FACE_MM = 120,
  FOOT_MM = 50;
/** Between the lowest upright row and the base: the lower strip of one body and the upper edge of the other. */
const SEAM_MM = 40;
/** Where the 45 degree row ends below and in front of where it begins. */
const SLOPE_MM = Math.round(PITCH_MM * Math.SQRT1_2 * 100) / 100;

const round = (mm: number) => Math.round(mm * 100) / 100;

const clampTravelSize = ({ hp, rows, base }: TravelSize): TravelSize => ({
  hp: clamp(hp, TRAVEL_LIMITS.hp),
  rows: clamp(rows, TRAVEL_LIMITS.rows),
  base,
});

/** The banks of a case whose upright rows are this high together. */
function banksOf(upright: number, base: boolean): Bank[] {
  const bank = (id: string, label: string, tiltDeg: number, yMm: number, zMm: number, wallDepthMm: number): Bank => ({
    id,
    label,
    tiltDeg,
    xMm: 0,
    yMm: round(yMm),
    zMm: round(zMm),
    wallDepthMm,
  });
  const bottom = base ? FLAT_FACE_MM + SLOPE_MM + SEAM_MM : FOOT_MM;
  const stood = bank(UPRIGHT_BANK, 'Upright', 0, bottom + upright, 0, 140);
  return base
    ? [
        stood,
        bank(ANGLED_BANK, 'Angled', 45, FLAT_FACE_MM + SLOPE_MM, 0, 90),
        bank(FLAT_BANK, 'Flat', 90, FLAT_FACE_MM, SLOPE_MM, 90),
      ]
    : [stood];
}

/** The ids the rows of a new travel case take over, top to bottom: the upright ones, then angled and flat. */
function takenIds({ rows }: TravelSize, previous: Case | undefined): (string | undefined)[] {
  if (!previous) return [];
  // From another kind of case the row of the same number, counted from the top, goes on.
  if (previous.body !== 'travel') return previous.rows.map(row => row.id);
  const idsIn = (bankId: string) =>
    previous.rows
      .filter(row => row.bankId === bankId)
      .sort((a, b) => a.offsetMm - b.offsetMm)
      .map(row => row.id);
  const upright = idsIn(UPRIGHT_BANK);
  // Counted from the bottom, so that a new row is on top.
  return [
    ...Array.from({ length: rows }, (_, index) => upright[upright.length - rows + index]),
    idsIn(ANGLED_BANK)[0],
    idsIn(FLAT_BANK)[0],
  ];
}

/** Banks and rows of a travel case of this size. Rows that stay keep the ids they have in the previous case. */
export function travelCase(size: TravelSize, previous?: Case): { banks: Bank[]; rows: Row[] } {
  const { hp, rows, base } = clampTravelSize(size),
    taken = takenIds({ hp, rows, base }, previous);
  const places = [
    ...Array.from({ length: rows }, (_, index) => ({
      bankId: UPRIGHT_BANK,
      label: `Row ${index + 1}`,
      offsetMm: round(index * PITCH_MM),
    })),
    ...(base
      ? [
          { bankId: ANGLED_BANK, label: 'Angled', offsetMm: 0 },
          { bankId: FLAT_BANK, label: 'Flat', offsetMm: 0 },
        ]
      : []),
  ];
  return {
    banks: banksOf(rows * PITCH_MM, base),
    rows: places.map(({ bankId, label, offsetMm }, index) => ({
      id: taken[index] ?? newRowId(),
      bankId,
      label,
      capacityHp: hp,
      pitchMm: PITCH_MM,
      offsetMm,
    })),
  };
}

/** The size of a travel case, read from its banks and rows. Undefined for a case that has its real one. */
export function travelSize({ body, banks, rows }: Case): TravelSize | undefined {
  if (body !== 'travel') return undefined;
  const upright = rows.filter(row => row.bankId === UPRIGHT_BANK && !row.format);
  return { hp: upright[0]!.capacityHp, rows: upright.length, base: banks.some(bank => bank.id === ANGLED_BANK) };
}

/** A travel case has any width, one to six upright rows, and a base or none. */
export const travelSizing: CaseSizing = {
  range: { ...TRAVEL_LIMITS, commonHp: COMMON_HP },
  sizeOf: travelSize,
  restacked(value, rows) {
    const next = stacked(renumbered(rows, UPRIGHT_BANK, 'Row')),
      base = value.banks.some(bank => bank.id === ANGLED_BANK);
    return { ...value, rows: next, banks: banksOf(stackHeight(next, UPRIGHT_BANK), base) };
  },
  like: value => travelSize(value) ?? { hp: widestHp(value), rows: value.rows.length - 2, base: true },
  // The base adds an angled and a flat row to the upright ones, and is there only where those alone are too few.
  totals: span({ min: TRAVEL_LIMITS.rows.min, max: TRAVEL_LIMITS.rows.max + 2 }),
  holding: (hp, total) =>
    total > TRAVEL_LIMITS.rows.max ? { hp, rows: total - 2, base: true } : { hp, rows: total, base: false },
  resized(value, size) {
    const now = travelSize(value);
    return { ...value, ...travelCase({ ...size, base: size.base ?? now?.base ?? true }, value) };
  },
};
