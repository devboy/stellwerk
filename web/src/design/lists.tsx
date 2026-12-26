import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Icon, type IconName } from './icons';
import { IconButton, Tip } from './controls';
import { Keys } from './keys';
import './lists.css';

export type RowContent = {
  title: string;
  /** A few quiet words after the title, on its line. */ note?: string;
  detail?: string;
  /** At the right end: a width, a count. */ fact?: string;
  icon?: IconName;
  picture?: ReactNode;
  keys?: readonly string[];
};

function Row({ title, note, detail, fact, icon, picture, keys, forms }: RowContent & Pick<Result, 'forms'>) {
  return (
    <>
      {picture ? <span className="k-row__picture">{picture}</span> : icon && <Icon name={icon} />}
      <span className="k-row__text">
        <span>
          {title}
          {note && <em>{note}</em>}
        </span>
        {detail && <small>{detail}</small>}
        {forms && (
          <span className="k-row__forms">
            {forms.names.map((name, index) => (
              <span
                key={name}
                data-on={index === forms.on || undefined}
                onClick={event => {
                  event.stopPropagation();
                  forms.choose(index);
                }}
              >
                {name}
              </span>
            ))}
          </span>
        )}
      </span>
      {fact && <span className="k-row__fact">{fact}</span>}
      {keys && <Keys names={keys} />}
    </>
  );
}

/** One line of a list that can be pressed. */
export function ListRow({
  on,
  disabled,
  onClick,
  onPoint,
  ...row
}: RowContent & { on?: boolean; disabled?: boolean; onClick(): void; onPoint?(pointed: boolean): void }) {
  return (
    <button
      type="button"
      className="k-row"
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
      onPointerEnter={() => onPoint?.(true)}
      onPointerLeave={() => onPoint?.(false)}
      onFocus={() => onPoint?.(true)}
      onBlur={() => onPoint?.(false)}
    >
      <Row {...row} />
    </button>
  );
}

export type Result = RowContent & {
  key: string;
  group?: string;
  /** Forms it comes in, one of them on; Tab goes through them. */ forms?: {
    names: readonly string[];
    on: number;
    choose(index: number): void;
  };
};

/** A large search line with what it finds below it. Arrow keys move, Enter picks, Escape leaves. `onFound` tells what is listed and which of it is chosen, so that the scene can show it and choose another, and nothing once the search is gone. With `sideways`, left and right move too where the text cursor can't. */
export function Search<Item extends Result>({
  label,
  placeholder,
  find,
  onPick,
  onFound,
  onClose,
  nothing,
  sideways,
}: {
  label: string;
  placeholder: string;
  find(query: string): readonly Item[];
  onPick(item: Item): void;
  onFound?(items: readonly Item[], chosen: number, choose: (index: number) => void): void;
  onClose(): void;
  nothing?(query: string): ReactNode;
  sideways?: boolean;
}) {
  const id = useId(),
    list = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState(''),
    [chosen, setChosen] = useState(0);
  const items = find(query),
    index = Math.min(chosen, items.length - 1),
    aimed = items[index]?.key,
    listed = items.map(({ key, forms }) => `${key} ${forms?.on ?? ''}`).join('\n');
  useEffect(() => {
    list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' });
  }, [aimed]);
  const tell = useRef(onFound);
  tell.current = onFound;
  useEffect(() => {
    tell.current?.(items, index, setChosen);
  }, [listed, index]);
  useEffect(() => () => tell.current?.([], -1, setChosen), []);
  /** Where the pointer last was: a list that scrolls under one that rests chooses nothing. */
  const pointer = useRef('');
  const press = (event: KeyboardEvent) => {
    const field = sideways && event.target instanceof HTMLInputElement ? event.target : null;
    const by =
      event.key === 'ArrowDown' || (event.key === 'ArrowRight' && field?.selectionEnd === field?.value.length)
        ? 1
        : event.key === 'ArrowUp' || (event.key === 'ArrowLeft' && field?.selectionStart === 0)
          ? -1
          : 0;
    const forms = event.key === 'Tab' && event.target instanceof HTMLInputElement ? items[index]?.forms : undefined;
    if (by && items.length) setChosen((index + by + items.length) % items.length);
    else if (forms) forms.choose((forms.on + (event.shiftKey ? -1 : 1) + forms.names.length) % forms.names.length);
    else if (event.key === 'Enter' && items[index]) onPick(items[index]);
    else if (event.key === 'Escape') onClose();
    else return;
    event.preventDefault();
    event.stopPropagation();
  };
  return (
    <div className="k-search k-ui" role="search" onKeyDown={press}>
      <div className="k-search__line">
        <Icon name="search" size={26} />
        <input
          type="text"
          role="combobox"
          autoFocus
          autoComplete="off"
          spellCheck={false}
          aria-label={label}
          placeholder={placeholder}
          value={query}
          aria-expanded="true"
          aria-controls={`${id}-list`}
          aria-activedescendant={aimed === undefined ? undefined : `${id}-${index}`}
          onChange={event => {
            setQuery(event.target.value);
            setChosen(0);
          }}
        />
        <button type="button" className="k-search__out" onClick={onClose}>
          <Keys names={['Esc']} />
          Back
        </button>
      </div>
      <div ref={list} className="k-search__list" role="listbox" id={`${id}-list`} aria-label={label}>
        {items.map((item, position) => (
          <div key={item.key} role="presentation">
            {item.group && item.group !== items[position - 1]?.group && <p className="k-search__group">{item.group}</p>}
            <div
              className="k-row"
              role="option"
              id={`${id}-${position}`}
              aria-selected={position === index}
              onPointerMove={event => {
                const at = `${event.screenX},${event.screenY}`;
                if (at !== pointer.current) setChosen(position);
                pointer.current = at;
              }}
              onClick={() => onPick(item)}
            >
              <Row {...item} />
            </div>
          </div>
        ))}
        {!items.length && (
          <p className="k-search__nothing">{nothing?.(query) ?? `Nothing here is called “${query}”.`}</p>
        )}
      </div>
    </div>
  );
}

export type MenuEntry = {
  label: string;
  /** Entries that follow each other with the same words here stand together under them. */ group?: string;
  icon?: IconName;
  keys?: readonly string[];
  look?: 'remove';
  disabled?: boolean;
  run(): void;
};

/** A few things to do with one object, right beside it. Whoever shows it places it, and takes it away on `onClose`. */
function ObjectMenu({
  label,
  entries,
  onClose,
  children,
}: {
  label: string;
  entries: readonly MenuEntry[];
  onClose(): void;
  children?: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null),
    all = () => [...root.current!.querySelectorAll<HTMLElement>('[role=menuitem]:not(:disabled)')],
    id = useId();
  // Before the menu leaves the page, so that the focus can still be handed back from it.
  useLayoutEffect(() => {
    const cameFrom = document.activeElement as HTMLElement | null;
    all()[0]?.focus({ preventScroll: true });
    // The button that opens it closes it itself.
    const leave = (event: PointerEvent) => {
      if (!(root.current!.closest('.k-menu-button') ?? root.current!).contains(event.target as Node)) onClose();
    };
    window.addEventListener('pointerdown', leave, true);
    return () => {
      window.removeEventListener('pointerdown', leave, true);
      if (root.current?.contains(document.activeElement)) cameFrom?.focus({ preventScroll: true });
    };
  }, []);
  const groups: MenuEntry[][] = [];
  for (const entry of entries) {
    const last = groups.at(-1);
    if (last && last[0]!.group === entry.group) last.push(entry);
    else groups.push([entry]);
  }
  return (
    <div
      ref={root}
      className="k-menu k-solid k-ui"
      role="menu"
      aria-label={label}
      onKeyDown={event => {
        const by = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0,
          entriesNow = all();
        // Tab goes on to what follows the button.
        if (event.key === 'Tab') {
          onClose();
          return;
        }
        if (event.key === 'Escape') onClose();
        else if (by)
          entriesNow[
            (entriesNow.indexOf(document.activeElement as HTMLElement) + by + entriesNow.length) % entriesNow.length
          ]?.focus();
        else return;
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      {children}
      {groups.map((group, index) => {
        const heading = group[0]!.group;
        return (
          <div
            key={index}
            className="k-menu__group"
            role="group"
            aria-labelledby={heading ? `${id}-${index}` : undefined}
          >
            {heading && <p id={`${id}-${index}`}>{heading}</p>}
            {group.map(({ label: title, look, disabled, run, icon, keys }) => (
              <button
                key={title}
                type="button"
                role="menuitem"
                tabIndex={-1}
                className="k-row"
                data-look={look}
                disabled={disabled}
                onClick={() => {
                  onClose();
                  run();
                }}
              >
                <Row title={title} icon={icon} keys={keys} />
              </button>
            ))}
          </div>
        );
      })}
    </div>
  );
}

/**
 * A button that opens such a menu below itself, for the less frequent things to do with what it stands beside. With
 * `children` it shows them and a chevron, otherwise the sign of `icon`.
 */
export function MenuButton({
  label,
  entries,
  icon = 'more',
  name = label,
  tip,
  align = 'end',
  children,
}: {
  label: string;
  entries: readonly MenuEntry[];
  icon?: IconName;
  /** What the button with `children` is called. */ name?: string;
  tip?: string;
  /** Which end of the menu stays with that of the button. */ align?: 'start' | 'end';
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const opens = {
    'aria-haspopup': 'menu',
    'aria-expanded': open,
    onClick: () => setOpen(was => !was),
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setOpen(true);
      }
    },
  } as const;
  return (
    <span className="k-menu-button" data-align={align}>
      {children ? (
        <Tip text={tip} side="below-start">
          <button type="button" className="k-menu-trigger" aria-label={name} {...opens}>
            {children}
            <Icon name="down" size={16} />
          </button>
        </Tip>
      ) : (
        <IconButton icon={icon} label={label} {...opens} />
      )}
      {open && <ObjectMenu label={label} entries={entries} onClose={() => setOpen(false)} />}
    </span>
  );
}
