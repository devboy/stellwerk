import type { Case, Row } from '../generated/contracts.ts';

/**
 * A case in the sizes it can be chosen in. Without `base`, the kind has none to choose. With an `angle` the case is one
 * of two equal halves: `rows` are those of each, and the angle is that of the upper half over the desk.
 */
export type CaseSize = {
  hp: number;
  rows: number;
  base?: boolean;
  angle?: number;
  /** A box that lies on the desk: how deep it is from outside, and how far it rises towards the back. */
  depth?: number;
  tilt?: number;
};

type Range = { min: number; max: number };
export type SizeRange = {
  hp: Range;
  rows: Range;
  /** Widths that are commonly built. */ commonHp: readonly number[];
  angle?: Range;
  depth?: Range & { common: readonly number[] };
  tilts?: readonly number[];
};

/** How one kind of case is made in other sizes. */
export type CaseSizing = {
  range: SizeRange;
  /** Undefined where the banks and rows are not ones this kind can size. */
  sizeOf(value: Case): CaseSize | undefined;
  /** The size of this kind that holds the same as another case. */
  like(value: Case): CaseSize;
  /** The case with these rows in this order, its banks moved to hold them. */
  restacked(value: Case, rows: readonly Row[]): Case;
  /** The bank of the half whose rows come and go with the upright ones. */
  mirrorBank?: string;
  /** The case with the banks and rows of this size, of 3U rows alone. Rows that stay keep their ids. */
  resized(value: Case, size: CaseSize): Case;
  /** How many rows in all a case of this kind can have, fewest first. */
  totals: readonly number[];
  /** The size that has this many rows in all. */
  holding(hp: number, total: number): CaseSize;
};

export const sameSize = (a: CaseSize | undefined, b: CaseSize | undefined) =>
  a?.hp === b?.hp &&
  a?.rows === b?.rows &&
  a?.base === b?.base &&
  a?.angle === b?.angle &&
  a?.depth === b?.depth &&
  a?.tilt === b?.tilt;

/** The rows of a size in words, such as "2 + 2 rows" or "1 row with base". */
export function rowsWords({ rows, base, angle }: CaseSize): string {
  if (angle !== undefined) return `${rows} + ${rows} rows`;
  return `${rows} row${rows === 1 ? '' : 's'}${base ? ' with base' : ''}`;
}

export const span = ({ min, max }: Range): number[] => Array.from({ length: max - min + 1 }, (_, index) => min + index);

export const clamp = (value: number, { min, max }: Range) => Math.min(max, Math.max(min, Math.round(value)));

export const widestHp = ({ rows }: Pick<Case, 'rows'>) => Math.max(...rows.map(row => row.capacityHp));

/**
 * The rows that rows come and go among, top to bottom: those that stand, upright or leaning back a little, and in a case
 * of one plane all of them.
 */
export function uprightRows({ banks, rows }: Case): Row[] {
  const upright = new Set(banks.filter(bank => banks.length === 1 || bank.tiltDeg < 45).map(bank => bank.id));
  return rows.filter(row => upright.has(row.bankId)).sort((a, b) => a.offsetMm - b.offsetMm);
}

export const newRowId = () => `row-${crypto.randomUUID().slice(0, 8)}`;
