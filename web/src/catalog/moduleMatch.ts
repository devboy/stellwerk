/** How words are found in what the library knows about a module. The same for every search over modules. */

import { MODULE_KIND_NAMES, type Definition } from '../generated/contracts.ts';
import type { RowFormat } from '../model/rowFormat.ts';

export type ModuleKind = NonNullable<Definition['does']>[number];

export type ModuleText = {
  /** What it is called: the model, its variant, or whatever else it goes by. The first is what it is listed as. */
  names: readonly string[];
  maker: string;
  /** What the module does, from `does`; a module of the user's own may have none. */
  kinds: readonly ModuleKind[];
  description?: string;
  /** Of a module of 1U, which "1u" asks for. */
  format?: RowFormat;
};

/** Where a module was found, best first. With several words it is where the weakest of them was found. */
export const FIELDS = ['name', 'maker', 'kind', 'description'] as const;
export type Field = (typeof FIELDS)[number];

export type Match = {
  field: Field;
  /** Within a field: 0 if it begins with the words, 1 if each begins a word of it, 2 if one is only somewhere in it. */
  rank: number;
  /** Why it was found, for one that isn't found without its description. */
  excerpt: string | null;
};

/** A text that tells how the entry was made, not what the module does. Nothing is found by it. */
const IMPORT_NOTE = /\b(?:CAD|registered|registration)\b/i;
/** What an abbreviation in a description stands for: whoever asks for a filter means a VCF, too. */
const STANDS_FOR = [
  ['vcf', 'filter'],
  ['vco', 'oscillator'],
  ['vca', 'amplifier'],
] as const;
/** About how much of a description is shown before and after what was found in it. */
const EXCERPT = { before: 14, length: 44 };

/** Plural and singular alike: "drums" is "drum", "utilities" is "utility". The first letters of a word stay as they are. */
const stem = (word: string): string => (word.length > 3 ? word.replace(/ies$/, 'y').replace(/s$/, '') : word);

/** The words that find each kind: its key and the words of its label, which "and" is not. */
const KIND_WORDS = Object.fromEntries(
  (Object.entries(MODULE_KIND_NAMES) as [ModuleKind, string][]).map(([kind, label]) => [
    kind,
    [
      kind,
      ...label
        .toLocaleLowerCase()
        .split(' ')
        .filter(word => word !== 'and'),
    ].map(stem),
  ]),
) as Record<ModuleKind, string[]>;

/** Where a word begins a word of a text, or -1. In descriptions only that counts: "fil" finds "filter", not "profile". */
function wordStart(text: string, word: string): number {
  for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + 1))
    if (at === 0 || !/[\p{L}\p{N}]/u.test(text[at - 1]!)) return at;
  return -1;
}

/** Where a description tells of a word, in full or abbreviated, or -1. */
function toldAt(description: string, word: string): number {
  const at = wordStart(description, word);
  if (at >= 0) return at;
  for (const [short, long] of STANDS_FOR)
    if (long.startsWith(word) && wordStart(description, short) >= 0) return wordStart(description, short);
  return -1;
}

/** The stretch of a description around a place in it, in whole words. */
function excerptAt(description: string, at: number): string {
  let from = Math.max(0, at - EXCERPT.before),
    to = Math.min(description.length, from + EXCERPT.length);
  while (from > 0 && from < at && description[from - 1] !== ' ') from += 1;
  while (to < description.length && description[to] !== ' ') to += 1;
  return `${from ? '…' : ''}${description.slice(from, to).trim()}${to < description.length ? '…' : ''}`;
}

/** The texts of a library are gone through again with every letter typed, so each is lowered once. */
const lowered = new Map<string, string>();
function lower(text: string): string {
  let known = lowered.get(text);
  if (known === undefined) lowered.set(text, (known = text.toLocaleLowerCase()));
  return known;
}

/** Null unless every word is found somewhere. Words are in lower case. */
export function matchModule(
  words: readonly string[],
  { names, maker, kinds, description = '', format }: ModuleText,
): Match | null {
  const own = names.map(lower),
    by = lower(maker);
  const told = IMPORT_NOTE.test(description) ? '' : description,
    tells = lower(told);
  let field = 0,
    excerptFrom = -1;
  for (const word of words) {
    if (own.some(name => name.includes(word))) continue;
    if (by.includes(word)) {
      field = Math.max(field, FIELDS.indexOf('maker'));
      continue;
    }
    const wanted = stem(word);
    if ((format && word === '1u') || kinds.some(kind => KIND_WORDS[kind].some(known => known.startsWith(wanted)))) {
      field = Math.max(field, FIELDS.indexOf('kind'));
      continue;
    }
    const at = toldAt(tells, word);
    if (at < 0) return null;
    if (excerptFrom < 0) excerptFrom = at;
    field = FIELDS.indexOf('description');
  }
  const found = FIELDS[field]!;
  if (found === 'description') return { field: found, rank: 0, excerpt: excerptAt(told, excerptFrom) };
  const listed = found === 'maker' ? by : own[0]!,
    everything = [...own, by];
  const rank =
    !words.length || listed.startsWith(words.join(' '))
      ? 0
      : words.every(word => everything.some(text => wordStart(text, word) >= 0))
        ? 1
        : 2;
  return { field: found, rank, excerpt: null };
}
