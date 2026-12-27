import type { Definition } from '../generated/contracts.ts';
import { formatOf } from '../model/rowFormat.ts';
import { matchModule } from '../model/moduleMatch.ts';

/** Widths people think in: a utility, a small voice or effect, a full voice, a centrepiece. */
export const WIDTHS = [
  { id: 'narrow', label: 'Up to 8 HP', from: 0, to: 8 },
  { id: 'medium', label: '9 to 20 HP', from: 9, to: 20 },
  { id: 'wide', label: 'Over 20 HP', from: 21, to: Infinity },
] as const;
export type WidthId = (typeof WIDTHS)[number]['id'];
export type LibraryFilter = { query: string; maker: string; width: WidthId | '' };

const byName = new Intl.Collator().compare;

export const makers = (definitions: readonly Definition[]) =>
  [...new Set(definitions.map(({ manufacturer }) => manufacturer))].sort(byName);

/** The modules that every word of the query is found in, as in every search, and that match the chosen maker and width; by name. */
export function filterLibrary(
  definitions: readonly Definition[],
  { query, maker, width }: LibraryFilter,
): Definition[] {
  const words = query.toLocaleLowerCase().split(/\s+/).filter(Boolean),
    range = WIDTHS.find(({ id }) => id === width);
  return definitions
    .filter(definition => {
      const { manufacturer, model, variant, does = [], description, id, hp } = definition,
        format = formatOf(definition);
      return (
        (!maker || manufacturer === maker) &&
        (!range || (hp >= range.from && hp <= range.to)) &&
        matchModule(words, { names: [model, variant, id], maker: manufacturer, kinds: does, description, format }) !==
          null
      );
    })
    .sort((a, b) => byName(a.model, b.model));
}
