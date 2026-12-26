/** A rack from a ModularGrid file before it is saved: the case it is offered and what of it has a place there. */
import type { Case, Item, Sheet } from '../../generated/contracts.ts';
import { sizedCase, otherCase } from '../../model/caseChange.ts';
import type { LibraryCase } from '../../model/libraryCases.ts';

/** The smallest usual width that holds the widest row, and at least as many rows as the file has. */
export function proposedSize(
  entry: LibraryCase,
  sheet: Pick<Sheet, 'rows' | 'widestHp'>,
): { hp: number; rows: number } {
  const { range, totals } = entry.sizing;
  return {
    hp: range.commonHp.find(width => width >= sheet.widestHp) ?? range.hp.max,
    rows: totals.find(rows => rows >= sheet.rows) ?? totals.at(-1)!,
  };
}

/** An empty case of this kind with this width and as many rows, with the finish and supplies of the open one where they are the same kind. */
export function caseFor(open: Case, entry: LibraryCase, { hp, rows }: { hp: number; rows: number }): Case {
  const size = entry.sizing.holding(hp, rows);
  return { ...sizedCase(otherCase({ ...open, placements: [] }, entry), size), placements: [] };
}

/** How many modules of the file go on the desk in this case. */
export function onDesk({ items }: Sheet, into: Case): number {
  return items.filter(item => {
    if (item.status === 'left-out') return false;
    const row = into.rows[item.row - 1];
    return item.overlaps || !row || item.xHp + item.hp > row.capacityHp;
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

export function rackNameFor(fileName: string): string {
  const number = /rack[_ -]?(\d+)/i.exec(fileName)?.[1];
  if (number) return `Rack ${number}`;
  return fileName.replace(/\.[^.]*$/, '').trim() || 'Imported rack';
}
