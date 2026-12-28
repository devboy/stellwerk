/** What the bar of a phone offers. A phone only looks: at what is shown, at what else there is, and from where. */
import type { BarThing, BarThings } from '../desk/DeskBar.tsx';
import type { ExampleItem } from '../files/exampleList.ts';
import type { Feature } from './api.ts';

type State = {
  /** What the rack in view is called, and what a feature says of it. */
  title: NonNullable<Feature['title']>;
  /** What came from a link is in view, and none of the examples is. */
  linked: boolean;
  examples: readonly ExampleItem[];
  desk: Pick<BarThings, 'racks' | 'gear'>;
  /** Brings the camera back to the whole of it. */
  whole(): void;
};

/** One place the camera can be sent to. */
export type Place = Pick<BarThing, 'id' | 'name' | 'atHand' | 'go'>;

export type PhoneOffer = {
  name: string;
  mark?: string;
  about?: string;
  examples: readonly (ExampleItem & { shown: boolean })[];
  /** The whole desk and then each thing on it; nothing while one thing alone stands there. */
  places: readonly Place[];
};

/** The racks of an example are called by its title, or begin with it. */
const isFrom = (rack: string, { title }: ExampleItem) => rack === title || rack.startsWith(`${title} `);

export function phoneOffer({ title, linked, examples, desk, whole }: State): PhoneOffer {
  const things = [...desk.racks, ...desk.gear];
  return {
    name: title.text,
    mark: title.mark,
    about: title.about,
    examples: examples.map(item => ({ ...item, shown: !linked && isFrom(title.text, item) })),
    places: things.length > 1 ? [{ id: 'desk.whole', name: 'The whole desk', go: whole }, ...things] : [],
  };
}
