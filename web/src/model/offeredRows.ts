import { SHALLOW_PITCH_MM, type Case, type Placement } from '../generated/contracts.ts';
import { caseWithRow, entryOf, takesRow } from './caseChange.ts';
import { newRowId, uprightRows, widestHp } from './caseSizes.ts';
import type { ShallowFormat } from './rowFormat.ts';
import { withRow } from './rowStack.ts';

/**
 * While a 1U module is in the hand and no row takes it, the case makes room for one at every place it can go. These rows
 * are in no saved case: the one a module is put into comes into the case with it.
 */

const OFFERED = 'offered:',
  TWIN = '~';

export const isOffered = (rowId: string) => rowId.startsWith(OFFERED);

/** The case with an empty row of this format offered at every place; itself where it takes none. */
export function withOfferedRows(value: Case, format: ShallowFormat): Case {
  const entry = entryOf(value);
  if (!entry || !takesRow(value, format)) return value;
  let offered = value;
  // From the bottom, so that the places above keep their numbers.
  for (let at = uprightRows(value).length; at >= 0; at--) {
    const row = {
      id: `${OFFERED}${at}`,
      bankId: '',
      label: 'New 1U row',
      capacityHp: widestHp({ rows: uprightRows(value) }),
      pitchMm: SHALLOW_PITCH_MM,
      offsetMm: 0,
      format,
    };
    offered = withRow(offered, entry.sizing, at, row, `${row.id}${TWIN}`);
  }
  return offered;
}

/** The case with the offered rows that these places are in, and the places in the ids those rows then have. */
export function takenUp(value: Case, shown: Case, placements: readonly Placement[]) {
  const used = new Map(
    placements.flatMap(({ rowId }) => {
      const format = shown.rows.find(row => row.id === rowId)?.format;
      return isOffered(rowId) && format ? [[Number.parseInt(rowId.slice(OFFERED.length), 10), format] as const] : [];
    }),
  );
  const ids = new Map<string, string>();
  let made = value;
  for (const [at, format] of [...used].sort(([a], [b]) => b - a)) {
    const id = newRowId(),
      twinId = newRowId();
    made = caseWithRow(made, at, format, { id, twinId });
    ids.set(`${OFFERED}${at}`, id).set(`${OFFERED}${at}${TWIN}`, twinId);
  }
  return { made, placements: placements.map(place => ({ ...place, rowId: ids.get(place.rowId) ?? place.rowId })) };
}
