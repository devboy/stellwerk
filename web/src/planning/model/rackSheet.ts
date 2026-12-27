/** A rack from a ModularGrid file before it is saved: the case it is offered and what of it has a place there. */
import type { Candidate, Case, Item, Sheet } from '../../generated/contracts.ts';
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

/** How many modules of the file go on the desk in this case. */
export function onDesk({ items, formats }: Sheet, into: Case): number {
  // The rows of each format take the rows of the file in that format, from the top.
  const taken = new Map<string | undefined, number>();
  const rows = formats.map(({ format }) => {
    const nth = taken.get(format) ?? 0;
    taken.set(format, nth + 1);
    return into.rows.filter(row => row.format === format)[nth];
  });
  return items.filter(item => {
    if (item.status === 'left-out') return false;
    const row = rows[item.row - 1];
    return (
      item.overlaps ||
      !row ||
      item.xHp + item.hp > row.capacityHp ||
      (!!item.module && item.module.format !== row.format)
    );
  }).length;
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

export function rackNameFor(fileName: string): string {
  const number = /rack[_ -]?(\d+)/i.exec(fileName)?.[1];
  if (number) return `Rack ${number}`;
  return fileName.replace(/\.[^.]*$/, '').trim() || 'Imported rack';
}
