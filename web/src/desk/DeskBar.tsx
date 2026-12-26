import type { ReactNode } from 'react';
import { IconButton, MenuButton, type MenuEntry } from '../design';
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

type ListProps = { label: string; name: string; list: MenuEntry[]; align?: 'start' | 'end' };

function ThingList({ label, name, list, align = 'start' }: ListProps) {
  return (
    <span className="desk-bar__list">
      <MenuButton label={label} name={name} align={align} entries={list}>
        <span>{label}</span>
      </MenuButton>
    </span>
  );
}

function Name({ thing: { name, go } }: { thing: BarThing }) {
  return (
    <button type="button" className="k-menu-trigger desk-bar__name" onClick={go}>
      <span className="rack-name">{name}</span>
    </button>
  );
}

/** What stands on the desk: the racks, the gear, and the way to more. The rack at hand brings its own menu. */
export function DeskBar({
  racks,
  gear,
  add,
  atHand,
}: BarThings & { /** The rack at hand's name. */ atHand: ReactNode }) {
  const narrow = useMedia(NARROW);
  const others = racks.filter(rack => !rack.atHand);
  const together = narrow ? others.length + gear.length : 0;
  return (
    <>
      {!narrow && racks.length <= SIDE_BY_SIDE ? (
        racks.map(rack =>
          rack.atHand ? (
            // Beside another name it has to be seen which of the two is at hand.
            <span key={rack.id} className={racks.length > 1 ? 'desk-bar__at-hand' : undefined}>
              {atHand}
            </span>
          ) : (
            <Name key={rack.id} thing={rack} />
          ),
        )
      ) : (
        <>
          {atHand}
          {!narrow && (
            <ThingList
              label={`${racks.length} racks`}
              name={`${racks.length} racks on the desk`}
              list={entries(racks, 'Racks on the desk')}
            />
          )}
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
            />
          )
        : gear.length > 0 && (
            <>
              <i />
              {gear.length === 1 ? (
                <Name thing={gear[0]!} />
              ) : (
                <ThingList label={`Gear ${gear.length}`} name="Gear on the desk" list={entries(gear, 'Gear')} />
              )}
            </>
          )}
      <IconButton icon="plus" label={ADD_TO_DESK} keys={['⇧', 'A']} onClick={add} />
    </>
  );
}
