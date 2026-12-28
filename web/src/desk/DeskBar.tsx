import { useRef, type ReactNode } from 'react';
import { Count, IconButton, KindIcon, MenuButton, useIsCut, type Kind, type MenuEntry } from '../design';
import { counted } from '../model/counted.ts';
import { useMedia } from '../workbench/useMedia';
import { ADD_TO_DESK } from './words.ts';

/** One thing that stands on the desk, as the bar at the top names it and goes to it. */
export type BarThing = { id: string; name: string; atHand?: boolean; go(): void };
export type BarThings = {
  racks: readonly BarThing[];
  gear: readonly BarThing[];
  /** Opens the choice of what else can stand there. */
  add(): void;
};

/** Where the names no longer fit beside each other. */
const NARROW = '(max-width: 900px)';
/** So many racks stand side by side; more are one list. */
const SIDE_BY_SIDE = 2;

const entries = (things: readonly BarThing[], group: string): MenuEntry[] =>
  things.map(({ id, name, atHand, go }) => ({ id, group, label: name, checked: atHand, find: true, run: go }));

type ListProps = { label: string; name: string; list: MenuEntry[]; align?: 'start' | 'end'; children: ReactNode };

function ThingList({ label, name, list, align = 'start', children }: ListProps) {
  return (
    <span className="desk-bar__list">
      <MenuButton label={label} name={name} align={align} entries={list}>
        {children}
      </MenuButton>
    </span>
  );
}

/** Things of one sort that are too many to name: the word for them and how many there are. */
function CountedList({ word, one, kind, list }: { word: string; one: string; kind: Kind; list: MenuEntry[] }) {
  return (
    <ThingList label={word} name={`${word}, ${counted(list.length, one)}`} list={list}>
      <KindIcon kind={kind} size={18} />
      <span>{word}</span>
      <Count>{list.length}</Count>
    </ThingList>
  );
}

function Name({ thing: { name, go }, kind }: { thing: BarThing; kind: Kind }) {
  return (
    <button type="button" className="k-menu-trigger desk-bar__name" onClick={go}>
      <KindIcon kind={kind} size={18} />
      <span className="rack-name">{name}</span>
    </button>
  );
}

/**
 * What a desk without a rack goes by, where the name of the rack at hand stands: it opens the devices. An empty desk has
 * none, so it is only said.
 */
export function DeskName({ name, mark, gear }: { name: string; mark?: string; gear: readonly BarThing[] }) {
  const words = (
    <>
      <KindIcon kind="desk" size={18} />
      {mark && <span className="rack-mark">{mark}</span>}
      <span className="rack-name">{name}</span>
    </>
  );
  return (
    <h1 data-testid="desk-name">
      {gear.length ? (
        <MenuButton
          label="Gear"
          name={`${name}, the devices on the desk`}
          align="start"
          entries={entries(gear, 'Gear')}
        >
          {words}
        </MenuButton>
      ) : (
        <span className="desk-bar__empty">{words}</span>
      )}
    </h1>
  );
}

/** The name the user gave the desk, in front of what stands on it. It opens what is about the desk as a whole. */
export function DeskTitle({ name, mark, entries }: { name: string; mark?: string; entries: readonly MenuEntry[] }) {
  const words = useRef<HTMLSpanElement>(null),
    cut = useIsCut(words);
  return (
    <h1 className="desk-title" data-testid="desk-title">
      <MenuButton
        label="Desk"
        name={`${mark ? `${mark} ` : ''}${name}, desk menu`}
        align="start"
        tip={cut ? name : undefined}
        entries={entries}
      >
        <KindIcon kind="desk" />
        {mark && <span className="rack-mark">{mark}</span>}
        <span ref={words} className="rack-name">
          {name}
        </span>
      </MenuButton>
    </h1>
  );
}

/** What stands on the desk: the racks, the gear, and the way to more. The rack at hand brings its own menu. */
export function DeskBar({
  racks,
  gear,
  add,
  atHand,
  titled,
}: BarThings & {
  /** The name of the rack at hand, or of a desk without one. */ atHand: ReactNode;
  /** The desk's name stands in front, so what is on it is held together. */ titled?: boolean;
}) {
  const narrow = useMedia(NARROW);
  const plus = <IconButton icon="plus" label={ADD_TO_DESK} keys={['⇧', 'A']} onClick={add} />;
  const devices =
    gear.length === 1 ? (
      <Name thing={gear[0]!} kind="device" />
    ) : (
      <CountedList word="Gear" one="device" kind="device" list={entries(gear, 'Gear')} />
    );
  // Without a rack the desk's name stands for all of it, and opens the list of devices; a title has said it already.
  if (!racks.length)
    return (
      <>
        {titled ? gear.length > 0 && <span className="desk-bar__group">{devices}</span> : atHand}
        {plus}
      </>
    );
  const others = racks.filter(rack => !rack.atHand);
  const together = narrow ? others.length + gear.length : 0;
  const beside = racks.length > 1 || (titled && gear.length > 0);
  const things = (
    <>
      {!narrow && racks.length <= SIDE_BY_SIDE ? (
        racks.map(rack =>
          rack.atHand ? (
            // Beside another name it has to be seen which of the two is at hand.
            // Its name opens its menu, and choosing it brings the camera to it as any name does.
            <span
              key={rack.id}
              className={beside ? 'desk-bar__at-hand' : undefined}
              onClick={event => {
                if ((event.target as Element).closest('[aria-haspopup]')) rack.go();
              }}
            >
              {atHand}
            </span>
          ) : (
            <Name key={rack.id} thing={rack} kind="rack" />
          ),
        )
      ) : (
        <>
          {beside && titled ? <span className="desk-bar__at-hand">{atHand}</span> : atHand}
          {!narrow && <CountedList word="Racks" one="rack" kind="rack" list={entries(racks, 'Racks on the desk')} />}
        </>
      )}
      {narrow
        ? together > 0 && (
            <ThingList
              label={`+${together}`}
              name="What else is on the desk"
              // It stands near the right edge of a narrow window.
              align="end"
              list={[...entries(others, 'Racks'), ...entries(gear, 'Gear')]}
            >
              <span>+{together}</span>
            </ThingList>
          )
        : gear.length > 0 && (
            <>
              {!titled && <i />}
              {devices}
            </>
          )}
    </>
  );
  return (
    <>
      {titled ? <span className="desk-bar__group">{things}</span> : things}
      {plus}
    </>
  );
}
