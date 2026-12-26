import { STOPS } from '../darkroom/lens.ts';
import { FILM_FORMATS, FORMATS, type Enlargement, type FormatId } from '../studio/formats.ts';
import { MOODS, moodOf, type MoodId } from '../studio/moods.ts';
import type { FilmId } from '../film/films.ts';
import type { Of } from '../studio/subjects.ts';

export type Kind = 'photo' | 'film';
/** All cables, or those of one tag by its position. */
export type Highlight = 'all' | number;
/** From everything sharp to the softest background. */
export const OPENINGS: readonly (number | null)[] = [null, ...[...STOPS].reverse()];

export type Settings = {
  kind: Kind;
  /** Offered only where more than the rack at hand stands on the desk. */
  of: Of;
  format: FormatId;
  mood: MoodId;
  highlight: Highlight;
  addedPictures: boolean;
  captioned: boolean;
  title: string;
  detail: string;
  times: Enlargement;
  film: FilmId;
  seconds: number;
  /** Whether what lies behind and in front of a film's subject is soft. */ soft: boolean;
};

export const START: Omit<Settings, 'title' | 'detail'> = {
  kind: 'photo',
  of: 'desk',
  format: '4:5',
  mood: 'studio',
  highlight: 'all',
  addedPictures: true,
  captioned: false,
  times: 1,
  film: 'around',
  seconds: 10,
  soft: true,
};

export const nearestOpening = (stop: number | null) =>
  stop === null
    ? null
    : OPENINGS.reduce((best, next) =>
        next !== null && (best === null || Math.abs(Math.log(next / stop)) < Math.abs(Math.log(best / stop)))
          ? next
          : best,
      );

/** The formats a photo or a film can be had in. */
export const formatsOf = (kind: Kind): readonly FormatId[] =>
  kind === 'film' ? FILM_FORMATS : FORMATS.map(({ id }) => id);

export const after = <Item>(items: readonly Item[], now: Item) => items[(items.indexOf(now) + 1) % items.length]!;

/** What the keys that go round a choice change. */
export const nextLight = ({ mood }: Settings): Partial<Settings> => ({ mood: after(MOODS, moodOf(mood)).id });
export const nextFormat = ({ kind, format }: Settings): Partial<Settings> => ({
  format: after(formatsOf(kind), format),
});
export const nextTag = ({ highlight }: Settings, tags: number): Partial<Settings> => ({
  highlight: after<Highlight>(['all', ...Array.from({ length: tags }, (_, index) => index)], highlight),
});
