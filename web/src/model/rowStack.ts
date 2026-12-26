import type { Case, Row } from '../generated/contracts.ts';
import { newRowId, uprightRows, type CaseSizing } from './caseSizes.ts';

/**
 * Rows coming into and going out of a case one by one, at any place of its upright part. 1U rows are this layer alone:
 * the sizes of a case are counted in 3U rows, and whatever is resized keeps its 1U rows. In a case of two halves, the
 * row at the same distance from the hinge comes and goes with it.
 */

const round = (mm: number) => Math.round(mm * 100) / 100;

/** The rows of every bank one below the other, in the order they are given. */
export function stacked(rows: readonly Row[]): Row[] {
  const reached = new Map<string, number>();
  return rows.map(row => {
    const offset = reached.get(row.bankId) ?? 0;
    reached.set(row.bankId, offset + row.pitchMm);
    return { ...row, offsetMm: round(offset) };
  });
}

export const stackHeight = (rows: readonly Row[], bankId: string) =>
  rows.reduce((sum, row) => sum + (row.bankId === bankId ? row.pitchMm : 0), 0);

/** Rows that are called by their place, as `Row 2`, are counted again; names of the user's own stay. */
export function renumbered(rows: readonly Row[], bankId: string, word: string, from: 'top' | 'bottom' = 'top'): Row[] {
  const counted = rows.filter(row => row.bankId === bankId && !row.format),
    byDefault = new RegExp(`^${word} \\d+$`);
  return rows.map(row => {
    const at = counted.indexOf(row);
    // A row that has just come has no name yet.
    if (at < 0 || (row.label && !byDefault.test(row.label))) return row;
    return { ...row, label: `${word} ${from === 'top' ? at + 1 : counted.length - at}` };
  });
}

const inBank = (value: Case, bankId: string | undefined) =>
  value.rows.filter(row => row.bankId === bankId).sort((a, b) => a.offsetMm - b.offsetMm);

/** The upright rows and those of the other half that go with them, both from the top, and all others. */
function parts(value: Case, sizing: CaseSizing) {
  const upright = uprightRows(value),
    mirrored = inBank(value, sizing.mirrorBank),
    theirs = new Set([...upright, ...mirrored].map(({ id }) => id));
  return { upright, mirrored, others: value.rows.filter(({ id }) => !theirs.has(id)) };
}

/** The row of the other half that goes with this one. */
export function twinOf(value: Case, sizing: CaseSizing, rowId: string): Row | undefined {
  const { upright, mirrored } = parts(value, sizing),
    at = upright.findIndex(({ id }) => id === rowId);
  return at < 0 ? undefined : mirrored[mirrored.length - 1 - at];
}

/** The case with this row before the upright one at index `at`, counted from the top. */
export function withRow(value: Case, sizing: CaseSizing, at: number, row: Row, twinId = newRowId()): Case {
  const { upright, mirrored, others } = parts(value, sizing);
  const next = upright.toSpliced(at, 0, { ...row, bankId: upright[0]!.bankId }),
    other = sizing.mirrorBank
      ? mirrored.toSpliced(upright.length - at, 0, { ...row, id: twinId, bankId: sizing.mirrorBank })
      : [];
  return sizing.restacked(value, [...next, ...other, ...others]);
}

export function withoutRow(value: Case, sizing: CaseSizing, rowId: string): Case {
  const twin = twinOf(value, sizing, rowId)?.id;
  return sizing.restacked(
    value,
    value.rows.filter(({ id }) => id !== rowId && id !== twin),
  );
}

/** The upright rows without those of 1U, as the sizes of a case count them. */
export function threeUOnly(value: Case, sizing: CaseSizing): Case {
  const { upright, mirrored, others } = parts(value, sizing);
  if (![...upright, ...mirrored].some(row => row.format)) return value;
  return sizing.restacked(value, [
    ...upright.filter(row => !row.format),
    ...mirrored.filter(row => !row.format),
    ...others,
  ]);
}

/**
 * A case of 3U rows with the 1U rows of `source`, which is of the kind `from` sizes. One that was on top stays on top; any other keeps as many 3U rows below
 * it, so that rows which come and go at the top don't move it.
 */
export function withShallowRowsOf(value: Case, sizing: CaseSizing, source: Case, sourceSizing = sizing): Case {
  const from = parts(source, sourceSizing);
  const shallow = from.upright.flatMap((row, index) => {
    if (!row.format) return [];
    const above = from.upright.slice(0, index).filter(other => !other.format).length;
    const below = from.upright.slice(index).filter(other => !other.format).length;
    return [{ row, twin: from.mirrored[from.mirrored.length - 1 - index]?.id, top: !above, below }];
  });
  if (!shallow.length) return value;
  const { upright } = parts(value, sizing),
    count = upright.length,
    { capacityHp } = upright[0]!;
  return shallow.reduce((made, { row, twin, top, below }, placed) => {
    const at = (top ? 0 : Math.max(0, count - below)) + placed;
    return withRow(made, sizing, at, { ...row, capacityHp }, twin);
  }, value);
}
