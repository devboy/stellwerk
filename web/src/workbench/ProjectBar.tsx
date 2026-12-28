import { useEffect, useRef, useState } from 'react';
import { Icon, Logo, MenuButton, useIsCut, type MenuEntry } from '../design';
import { useRackName } from '../client/rackNames';
import type { Project } from '../generated/contracts';
import type { Action, Feature, Workbench } from './api';
import { rackInBar } from './visiting';
import { menuEntries, rackMenu, STUDIO_MENU, visitMenu } from './projectMenus';
import { DeskBar, DeskName, type BarThings } from '../desk/DeskBar';
import { sizeOf } from '../model/caseChange';
import { counted } from '../model/counted';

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
  workbench: { rack, shown, deskName },
  title: given,
  state,
  sign,
  actions,
  desk,
}: {
  workbench: Workbench;
  desk: BarThings;
  title: Feature['title'];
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
  return (
    <header className="top-left k-bar k-ui" data-covers="top" data-home>
      <Logo />
      <i />
      <DeskBar
        {...desk}
        atHand={
          heading === undefined ? (
            <DeskName name={title.text} mark={title.mark} gear={desk.gear} />
          ) : title.naming ? (
            <RackName key={title.text} name={title.text} {...title.naming} />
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

/** The name of the rack being typed where it stands. Enter or leaving the field keeps it, Escape the old one. */
function RackName({ name, onName, onClose }: { name: string } & NonNullable<NonNullable<Feature['title']>['naming']>) {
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
    if (keep && wanted && wanted !== name) onName(wanted);
    onClose();
  };
  return (
    <h1 data-testid="rack-name">
      <input
        ref={field}
        className="rack-naming"
        type="text"
        aria-label="Name of the rack"
        value={typed}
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
