import { useEffect, useRef, useState } from 'react';
import { Icon, Logo, MenuButton, useIsCut, type MenuEntry } from '../design';
import { useRackName } from '../client/rackNames';
import type { Project } from '../generated/contracts';
import type { Action, Feature, Workbench } from './api';
import { rackInBar } from './visiting';
import { deskMenu, menuEntries, rackMenu, STUDIO_MENU, visitMenu } from './projectMenus';
import { DeskBar, DeskName, DeskTitle, type BarThings } from '../desk/DeskBar';
import { sizeOf } from '../model/caseChange';
import { counted } from '../model/counted';
import { deskTitle } from '../model/desk/deskTitle';

/** What there is to say about saving. */
export type SaveState = { text: string; problem?: boolean };

/** A rack's menu says whose it is, and how large. */
function headingOf(name: string, { instances, case: inCase }: Project) {
  const size = sizeOf(inCase),
    modules = counted(instances.length, 'module');
  return [name, modules, size && `${size.hp} HP`].filter(Boolean).join(' · ');
}

/** Who this is, what stands on the desk and in which state the rack at hand is, and the main menu. */
export function ProjectBar({
  workbench: { rack, shown, deskName, namedDesk, desk: keptDesk },
  title: given,
  namingDesk,
  state,
  sign,
  actions,
  desk,
}: {
  workbench: Workbench;
  desk: BarThings;
  title: Feature['title'];
  namingDesk: Feature['namingDesk'];
  state: SaveState | null;
  sign: Feature['sign'];
  actions: readonly Action[];
}) {
  // Without a rack in view, and none that is only looked at, the bar names the desk and has no menu of a rack.
  const rackName = useRackName(rack?.id ?? ''),
    { title, project } = rackInBar({
      shown,
      title: given,
      rackName: rack ? rackName : (deskName ?? rackName),
      project: rack?.project,
    }),
    heading = project && headingOf(title.text, project);
  const naming = namingDesk && (
    <BarName
      key={keptDesk?.id}
      testId="desk-naming"
      label="Name of the desk"
      name={namedDesk ?? ''}
      unnamed={deskTitle({ racks: desk.racks.map(({ name }) => name), devices: desk.gear.map(({ name }) => name) })}
      {...namingDesk}
    />
  );
  return (
    <header className="top-left k-bar k-ui" data-covers="top" data-home>
      <Logo />
      <i />
      {namedDesk !== null && (
        <>
          {naming || (
            <DeskTitle
              name={namedDesk}
              mark={shown?.visit ? given?.mark : undefined}
              entries={menuEntries(
                shown?.visit
                  ? visitMenu(namedDesk)
                  : deskMenu(actions.flatMap(({ id }) => (id.startsWith('planning.desk.open.') ? [id] : []))),
                actions,
              )}
            />
          )}
          <i className="desk-title__rule" />
        </>
      )}
      {namedDesk === null && naming}
      <DeskBar
        {...desk}
        titled={namedDesk !== null}
        atHand={
          heading === undefined ? (
            <DeskName name={title.text} mark={title.mark} gear={desk.gear} />
          ) : title.naming ? (
            <BarName key={title.text} testId="rack-name" label="Name of the rack" name={title.text} {...title.naming} />
          ) : (
            <RackMenu
              mark={title.mark}
              text={title.text}
              locked={title.locked}
              entries={menuEntries(
                shown?.visit
                  ? visitMenu(heading)
                  : rackMenu(
                      heading,
                      actions.some(({ id }) => id === 'desk.rack.takeoff'),
                      actions.flatMap(({ id, inMenu }) => (id.startsWith('planning.open.') && inMenu ? [id] : [])),
                    ),
                actions,
              )}
            />
          )
        }
      />
      {state && (
        <span className="rack-state" role="status" data-problem={state.problem || undefined}>
          {state.text}
        </span>
      )}
      {sign}
      <i />
      <span data-testid="project-menu">
        <MenuButton label="Menu" icon="menu" align="start" entries={menuEntries(STUDIO_MENU, actions)} />
      </span>
    </header>
  );
}

/** The name of the rack in view, which opens the racks to switch to and what can be done with this one. */
function RackMenu({
  mark,
  text,
  locked,
  entries,
}: Pick<NonNullable<Feature['title']>, 'mark' | 'text' | 'locked'> & { entries: readonly MenuEntry[] }) {
  const words = useRef<HTMLSpanElement>(null),
    cut = useIsCut(words);
  const spoken = `${mark ? `${mark} ` : ''}${text}${locked ? ', locked' : ''}, rack menu`;
  return (
    <h1 data-testid="rack-menu">
      <MenuButton label="Rack" name={spoken} align="start" tip={cut ? text : undefined} entries={entries}>
        {mark && <span className="rack-mark">{mark}</span>}
        {locked && <Icon name="lock" size={18} />}
        <span ref={words} className="rack-name">
          {text}
        </span>
      </MenuButton>
    </h1>
  );
}

/**
 * A name being typed where it stands. Enter or leaving the field keeps it, Escape the old one. With `unnamed`, what it
 * is called without a name, the field may be left empty.
 */
function BarName({
  testId,
  label,
  name,
  unnamed,
  onName,
  onClose,
}: {
  testId: string;
  label: string;
  name: string;
  unnamed?: string;
  onName(name: string): void;
  onClose(): void;
}) {
  const [typed, setTyped] = useState(name),
    field = useRef<HTMLInputElement>(null),
    done = useRef(false);
  useEffect(() => {
    field.current!.focus({ preventScroll: true });
    field.current!.select();
  }, []);
  const end = (keep: boolean) => {
    if (done.current) return;
    done.current = true;
    const wanted = typed.trim();
    if (keep && wanted !== name && (wanted || unnamed !== undefined)) onName(wanted);
    onClose();
  };
  return (
    <h1 data-testid={testId}>
      <input
        ref={field}
        className="rack-naming"
        type="text"
        aria-label={label}
        value={typed}
        placeholder={unnamed}
        maxLength={200}
        autoComplete="off"
        spellCheck={false}
        onChange={event => setTyped(event.target.value)}
        onBlur={() => end(true)}
        onKeyDown={event => {
          if (event.key !== 'Enter' && event.key !== 'Escape') return;
          event.preventDefault();
          event.stopPropagation();
          end(event.key === 'Enter');
        }}
      />
    </h1>
  );
}
