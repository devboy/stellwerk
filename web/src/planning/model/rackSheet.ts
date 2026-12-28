/** A rack from a ModularGrid file before it is saved: the case it is offered and what of it has a place there. */
import type { Candidate, Case, Item, Project, Sheet } from '../../generated/contracts.ts';
import { caseWithRow, newCase } from '../../model/caseChange.ts';
import { uprightRows } from '../../model/caseSizes.ts';
import type { LibraryCase } from '../../model/libraryCases.ts';

/** The smallest usual width that holds the widest row, and at least as many 3U rows as the file has. */
export function proposedSize(
  entry: LibraryCase,
  sheet: Pick<Sheet, 'formats' | 'widestHp'>,
): { hp: number; rows: number } {
  const { range, totals } = entry.sizing,
    wanted = sheet.formats.filter(row => !row.format).length;
  return {
    hp: range.commonHp.find(width => width >= sheet.widestHp) ?? range.hp.max,
    rows: totals.find(rows => rows >= wanted) ?? totals.at(-1)!,
  };
}

/** The case with a 1U row for each one of the file, as far up or down as the file has it. */
function withShallowRows(value: Case, formats: Sheet['formats']): Case {
  const wanted = new Map<string, number>();
  let made = value,
    at = 0;
  for (const { format } of formats) {
    if (format) {
      const nth = (wanted.get(format) ?? 0) + 1;
      wanted.set(format, nth);
      // A case of two halves already has two of a row that was added once.
      if (made.rows.filter(row => row.format === format).length < nth)
        made = caseWithRow(made, Math.min(at, uprightRows(made).length), format);
    }
    at++;
  }
  return made;
}

/** A new case of this kind with this width and these rows. Nothing of a case that is there already goes into it. */
export function caseFor(
  entry: LibraryCase,
  { hp, rows }: { hp: number; rows: number },
  formats: Sheet['formats'],
): Case {
  return withShallowRows(newCase(entry, entry.sizing.holding(hp, rows)), formats);
}

export type Unplaced = {
  name: string;
  /** It reaches past the end of its row, so a wider case has room for more of it. */ pastEnd: boolean;
};

/**
 * The modules of the file that have no place in the rack to come and lie on the desk, with the widths of the modules that
 * were found or picked. `items` are those of the sheet it was built from; it has one instance for each that is not left
 * out, in their order.
 */
export function unplaced(items: readonly Item[], { instances, definitions, case: { rows } }: Project): Unplaced[] {
  const brought = items.filter(({ status }) => status !== 'left-out'),
    widest = Math.max(0, ...rows.map(row => row.capacityHp));
  return instances.flatMap(({ status, definitionId }, index) => {
    if (status !== 'off-rack') return [];
    const { model, hp } = definitions.find(({ id }) => id === definitionId)!,
      item = brought[index]!;
    return [{ name: model, pastEnd: item.xHp + Math.max(item.hp, hp) > widest }];
  });
}

/** So many are named; of more, one fewer and the number of the others. */
const NAMED = 4;

const named = (list: readonly Unplaced[]): string => {
  const names = list.map(({ name }) => name);
  if (names.length > NAMED) names.splice(NAMED - 1, names.length, `${list.length - NAMED + 1} more`);
  const last = names.pop()!;
  return names.length ? `${names.join(', ')} and ${last}` : last;
};

/** What is said before the rack is started of those that will lie on the desk, or null if all have a place. */
export function willLieOnDesk(list: readonly Unplaced[]): string | null {
  if (!list.length) return null;
  return `${named(list)} ${list.length === 1 ? 'does' : 'do'} not fit this case and will lie on the desk.`;
}

/** The same, once the rack is there. */
export function lieOnDesk(list: readonly Unplaced[]): string | null {
  if (!list.length) return null;
  return `${named(list)} did not fit the case and ${list.length === 1 ? 'lies' : 'lie'} on the desk.`;
}

export type Kind = { item: Item; count: number };

/** The modules of the file, those described alike counted together. */
export function kinds(items: readonly Item[]): Kind[] {
  const found = new Map<string, Kind>();
  for (const item of items) {
    const key = `${item.status}:${item.kind}`,
      known = found.get(key);
    if (known) known.count++;
    else found.set(key, { item, count: 1 });
  }
  return [...found.values()];
}

/** What is said of a module that the library does not have in the colour the file names. */
export function otherLook({ askedLook, looks }: Pick<Candidate, 'askedLook' | 'looks'>): string {
  const here = looks?.length ? `only in ${looks.map(name => name.toLowerCase()).join(' or ')}` : 'in one look only';
  return `The library has it ${here}; the file says ${askedLook}.`;
}

/** What an imported rack is called at first. A file's name has the number of the rack at ModularGrid, which is nobody else's to know. */
export const IMPORTED_RACK = 'Rack from ModularGrid';
