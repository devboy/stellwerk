import type { Case, Row } from '../generated/contracts.ts';

/** A case in the sizes it can be chosen in. Without `base`, the kind has none to choose. */
export type CaseSize = { hp: number; rows: number; base?: boolean };

type Range = { min: number; max: number };
export type SizeRange = { hp: Range; rows: Range; /** Widths that are commonly built. */ commonHp: readonly number[] };

/** How one kind of case is made in other sizes. */
export type CaseSizing = {
  range: SizeRange;
  /** Undefined where the banks and rows are not ones this kind can size. */
  sizeOf(value: Case): CaseSize | undefined;
  /** The size of this kind that holds the same as another case. */
  like(value: Case): CaseSize;
  /** The case with the banks and rows of this size. Rows that stay keep their ids. */
  resized(value: Case, size: CaseSize): Case;
};

export const sameSize = (a: CaseSize | undefined, b: CaseSize | undefined) =>
  a?.hp === b?.hp && a?.rows === b?.rows && a?.base === b?.base;

export const clamp = (value: number, { min, max }: Range) => Math.min(max, Math.max(min, Math.round(value)));

export const widestHp = ({ rows }: Case) => Math.max(...rows.map(row => row.capacityHp));

/** The rows that stand upright, top to bottom. */
export function uprightRows({ banks, rows }: Case): Row[] {
  const upright = new Set(banks.filter(bank => bank.tiltDeg === 0).map(bank => bank.id));
  return rows.filter(row => upright.has(row.bankId)).sort((a, b) => a.offsetMm - b.offsetMm);
}

export const newRowId = () => `row-${crypto.randomUUID().slice(0, 8)}`;
