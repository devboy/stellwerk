import { useRef, type ReactNode } from 'react';
import { useGivingWay } from '../views/useGivingWay';
import { Count, IconButton, MenuButton, type MenuEntry } from '../design';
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
function CountedList({ word, one, list }: { word: string; one: string; list: MenuEntry[] }) {
  return (
    <ThingList label={word} name={`${word}, ${counted(list.length, one)}`} list={list}>
      <span>{word}</span>
      <Count>{list.length}</Count>
    </ThingList>
  );
}

function Name({ thing: { name, go } }: { thing: BarThing }) {
  return (
    <button type="button" className="k-menu-trigger desk-bar__name" onClick={go}>
      <span className="rack-name">{name}</span>
    </button>
  );
}

/** The bar while something else is looked at in place of the desk. */
export const onlyAtHand = (things: BarThings): BarThings => ({
  ...things,
  racks: things.racks.filter(rack => rack.atHand),
  gear: [],
});

/** What stands on the desk: the racks, the gear, and the way to more. The rack at hand brings its own menu. */
export function DeskBar({
  racks,
  gear,
  add,
  atHand,
  onNewRack,
}: BarThings & {
  /** The rack at hand's name. */ atHand: ReactNode;
  /** Names the way to a new rack beside the +. */ onNewRack?(): void;
}) {
  const narrow = useMedia(NARROW);
  const others = racks.filter(rack => !rack.atHand);
  const together = narrow ? others.length + gear.length : 0;
  return (
    <>
      {!narrow && racks.length <= SIDE_BY_SIDE ? (
        racks.map(rack =>
          rack.atHand ? (
            // Beside another name it has to be seen which of the two is at hand.
            // Its name opens its menu, and choosing it brings the camera to it as any name does.
            <span
              key={rack.id}
              className={racks.length > 1 ? 'desk-bar__at-hand' : undefined}
              onClick={event => {
                if ((event.target as Element).closest('[aria-haspopup]')) rack.go();
              }}
            >
              {atHand}
            </span>
          ) : (
            <Name key={rack.id} thing={rack} />
          ),
        )
      ) : (
        <>
          {atHand}
          {!narrow && <CountedList word="Racks" one="rack" list={entries(racks, 'Racks on the desk')} />}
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
              <i />
              {gear.length === 1 ? (
                <Name thing={gear[0]!} />
              ) : (
                <CountedList word="Gear" one="device" list={entries(gear, 'Gear')} />
              )}
            </>
          )}
      <IconButton icon="plus" label={ADD_TO_DESK} keys={['⇧', 'A']} onClick={add} />
      {onNewRack && <NewRackWords onClick={onNewRack} />}
    </>
  );
}

/** The way to a new rack in words, beside the +; a panel that reaches it leaves the + alone to say it. */
function NewRackWords({ onClick }: { onClick(): void }) {
  const button = useRef<HTMLButtonElement>(null);
  useGivingWay(button);
  return (
    <button ref={button} type="button" className="k-menu-trigger desk-bar__new-rack" onClick={onClick}>
      New rack
    </button>
  );
}
