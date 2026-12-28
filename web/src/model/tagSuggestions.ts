/** What to offer while a cable is being tagged. */
import { sameName, type Tag } from './tags.ts';

/** A word to pick. One without a colour is no tag here yet; `fresh` is the text itself, which is a tag nowhere. */
export type Suggestion = { name: string; color?: string; fresh?: true };

type Known = {
  /** The tags of the rack at hand and its desk. */
  tags: readonly Tag[];
  /** Names used lately, here or elsewhere, the latest first. */
  recent: readonly string[];
  /** Names there is nothing left to do for, as the cable has them. */
  carried: readonly string[];
};

const has = (names: readonly string[], name: string) => names.some(other => sameName(other, name));

/** How well a name fits the text, 0 the best: the same, begins with it, one of its words does, holds it. Null if not at all. */
function fit(name: string, text: string): number | null {
  const at = name.toLocaleLowerCase().indexOf(text);
  if (at < 0) return null;
  if (at === 0) return name.trim().length === text.length ? 0 : 1;
  return name.toLocaleLowerCase().includes(` ${text}`) ? 2 : 3;
}

/**
 * With nothing typed, what was used lately and then the other tags there are. With a text, the tags here that fit it, then
 * what was used lately elsewhere, and last the text itself if there is no such tag.
 */
export function suggestTags({ tags, recent, carried }: Known, typed: string): Suggestion[] {
  const text = typed.trim().toLocaleLowerCase(),
    byName = (name: string) => tags.find(({ label }) => sameName(label, name));
  const lately = recent.map(name => {
      const tag = byName(name);
      return tag ? { name: tag.label, color: tag.color } : { name };
    }),
    known: Suggestion[] = [
      ...lately,
      ...tags.filter(({ label }) => !has(recent, label)).map(({ label, color }) => ({ name: label, color })),
    ];
  const open = known.filter(({ name }) => !has(carried, name));
  if (!text) return open;
  const fitting = open
    .flatMap(suggestion => {
      const rank = fit(suggestion.name, text);
      return rank === null ? [] : [{ suggestion, rank }];
    })
    // Among those that fit alike, what was used lately stays in front.
    .sort((a, b) => order(a) - order(b))
    .map(({ suggestion }) => suggestion);
  const isTag = has(carried, text) || fitting.some(({ name }) => sameName(name, text));
  return isTag ? fitting : [...fitting, { name: typed.trim(), fresh: true }];
}

/** The same word comes first wherever it was used; after that, what is here comes before what is not. */
const order = ({ suggestion, rank }: { suggestion: Suggestion; rank: number }) =>
  rank && !suggestion.color ? rank + 10 : rank;

/** The names used lately, now that these have been used in this order. */
export const usedLately = (recent: readonly string[], names: readonly string[], most: number): string[] => {
  const latest = names
    .map(name => name.trim())
    .filter(Boolean)
    .reverse();
  return [...latest, ...recent.filter(name => !has(latest, name))].slice(0, most);
};
