import type { Case, Row } from '../generated/contracts.ts';
import { clamp, newRowId, uprightRows, widestHp, span, type CaseSize, type CaseSizing } from './caseSizes.ts';
import { renumbered, stacked, stackHeight } from './rowStack.ts';

/** The widest the maker builds, and as few and as many upright rows as its portable cases have: 12U to 18U. */
const HP = { min: 42, max: 168 },
  UPRIGHT = { min: 1, max: 3 },
  COMMON_HP = [84, 104, 126] as const;

const round = (mm: number) => Math.round(mm * 100) / 100;

/** The upright part with this many rows: rows come and go at its top, and it grows from the bottom edge. */
function withUpright(value: Case, count: number): Case {
  const upright = uprightRows(value),
    added = count - upright.length,
    { bankId, pitchMm, capacityHp } = upright[0]!;
  const rows: Row[] = Array.from({ length: count }, (_, index) => ({
    ...(upright[index - added] ?? {
      id: newRowId(),
      bankId,
      label: `Upright ${count - index}`,
      capacityHp,
      pitchMm,
    }),
    offsetMm: round(index * pitchMm),
  }));
  return {
    ...value,
    banks: value.banks.map(bank => (bank.id === bankId ? { ...bank, yMm: round(bank.yMm + added * pitchMm) } : bank)),
    rows: [...rows, ...value.rows.filter(row => row.bankId !== bankId)],
  };
}

/** Sizes of the Case From Lake, whose rows below the upright part stay as they are. */
export function lakeSizing(built: Case): CaseSizing {
  const below = built.rows.length - uprightRows(built).length;
  const range = {
    hp: HP,
    rows: { min: below + UPRIGHT.min, max: below + UPRIGHT.max },
    commonHp: COMMON_HP,
  };
  const threeU = (value: Case) => value.rows.filter(row => !row.format).length;
  const sizeOf = (value: Case): CaseSize | undefined =>
    uprightRows(value).length ? { hp: widestHp(value), rows: threeU(value) } : undefined;
  return {
    range,
    totals: span(range.rows),
    holding: (hp, rows) => ({ hp, rows }),
    sizeOf,
    restacked(value, rows) {
      const { bankId } = uprightRows(value)[0]!,
        next = stacked(renumbered(rows, bankId, 'Upright', 'bottom')),
        grown = stackHeight(next, bankId) - stackHeight(value.rows, bankId);
      return {
        ...value,
        rows: next,
        banks: value.banks.map(bank => (bank.id === bankId ? { ...bank, yMm: round(bank.yMm + grown) } : bank)),
      };
    },
    like: value => ({ hp: clamp(widestHp(value), range.hp), rows: clamp(threeU(value), range.rows) }),
    resized(value, { hp, rows }) {
      const now = sizeOf(value);
      if (!now) return value;
      const upright = uprightRows(value).length,
        wanted = rows === now.rows ? upright : clamp(rows - (now.rows - upright), UPRIGHT);
      const taller = wanted === upright ? value : withUpright(value, wanted);
      const width = clamp(hp, range.hp);
      return hp === now.hp ? taller : { ...taller, rows: taller.rows.map(row => ({ ...row, capacityHp: width })) };
    },
  };
}
