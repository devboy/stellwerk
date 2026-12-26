import { useEffect, useRef, useState } from 'react';
import { Icon, Logo, MenuButton, useIsCut, type MenuEntry } from '../design';
import { patchName } from '../model/patchName';
import type { Action, Feature, Workbench } from './api';
import { menuEntries, RACK_MENU, STUDIO_MENU } from './projectMenus';

/** What there is to say about saving. */
export type SaveState = { text: string; problem?: boolean };

/** Who this is, which rack is open and in which state, and the two menus. */
export function ProjectBar({
  workbench: { document, project },
  title,
  state,
  actions,
}: {
  workbench: Workbench;
  title: Feature['title'];
  state: SaveState | null;
  actions: readonly Action[];
}) {
  return (
    <header className="top-left k-bar k-ui" data-covers="top">
      <Logo />
      <i />
      {title?.naming ? (
        <RackName key={title.text} name={title.text} {...title.naming} />
      ) : (
        <RackMenu
          {...(title ?? { text: document?.name ?? patchName(project.name) })}
          entries={[...(title?.racks ?? []), ...menuEntries(RACK_MENU, actions)]}
        />
      )}
      {state && (
        <span className="rack-state" role="status" data-problem={state.problem || undefined}>
          {state.text}
        </span>
      )}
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
  onMenu,
  entries,
}: NonNullable<Feature['title']> & { entries: readonly MenuEntry[] }) {
  const words = useRef<HTMLSpanElement>(null),
    cut = useIsCut(words);
  const spoken = `${mark ? `${mark} ` : ''}${text}${locked ? ', locked' : ''}, rack menu`;
  return (
    <h1 data-testid="rack-menu">
      <MenuButton
        label="Rack"
        name={spoken}
        align="start"
        tip={cut ? text : undefined}
        entries={entries}
        find="Find a rack"
        onOpen={onMenu}
      >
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
