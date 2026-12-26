import {
  useDeferredValue,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { Icon, type IconName } from './icons';
import { IconButton, Tip } from './controls';
import { Keys } from './keys';
import './lists.css';
import { useStretch } from './useStretch';

export type RowContent = {
  title: string;
  /** A few quiet words after the title, on its line. */ note?: string;
  detail?: string;
  /** At the right end: a width, a count. */ fact?: ReactNode;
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

/** Rows of which exactly one is chosen, marked by a dot. The arrow keys move the choice, Enter goes on with the form. */
export function RadioRows<Value extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: Value;
  options: readonly { value: Value; title: string; detail: string }[];
  onChange(value: Value): void;
}) {
  const group = useRef<HTMLDivElement>(null);
  // The chosen row has the keyboard from the start, unless something asks to be typed into.
  useEffect(() => {
    if (!(document.activeElement instanceof HTMLInputElement))
      group.current!.querySelector<HTMLElement>('[aria-checked=true]')?.focus({ preventScroll: true });
  }, []);
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      return group.current!.closest('form')?.requestSubmit();
    }
    const way = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[event.key];
    if (!way) return;
    event.preventDefault();
    event.stopPropagation();
    const next = (options.findIndex(option => option.value === value) + way + options.length) % options.length;
    onChange(options[next]!.value);
    group.current!.querySelectorAll<HTMLElement>('[role=radio]')[next]!.focus();
  };
  return (
    <div ref={group} role="radiogroup" aria-label={label} onKeyDown={onKeyDown}>
      {options.map(option => (
        <button
          key={option.value}
          type="button"
          role="radio"
          className="k-row"
          aria-checked={option.value === value}
          tabIndex={option.value === value ? 0 : -1}
          onClick={() => onChange(option.value)}
        >
          <span className="k-radio" aria-hidden />
          <span className="k-row__text">
            <span>{option.title}</span>
            <small>{option.detail}</small>
          </span>
        </button>
      ))}
    </div>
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
  // The letter shows at once; what a long list finds for it follows without holding up the next one.
  const found = useDeferredValue(query);
  const items = useMemo(() => find(found), [find, found]),
    index = Math.min(chosen, items.length - 1),
    aimed = items[index]?.key,
    listed = useMemo(() => items.map(({ key, forms }) => `${key} ${forms?.on ?? ''}`).join('\n'), [items]);
  /** Heights of the lines that have been built; one not built yet is taken to be like a plain one of its kind. */
  const heights = useRef(new Map<string, number>()),
    lines = useRef<HTMLDivElement>(null);
  const { from, to, before, after, reveal } = useStretch(
    list,
    lines,
    items.length,
    line =>
      heights.current.get(items[line]!.key) ??
      52 + (items[line]!.forms ? 26 : 0) + (items[line]!.group !== items[line - 1]?.group ? 36 : 0),
  );
  useLayoutEffect(() => reveal(index), [aimed, index]);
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
    // A key that takes from the list means the list of what is in the field, also if that is not shown yet.
    const current = found === query ? items : find(query),
      at = Math.min(chosen, current.length - 1);
    const forms = event.key === 'Tab' && event.target instanceof HTMLInputElement ? current[at]?.forms : undefined;
    if (by && current.length) setChosen((at + by + current.length) % current.length);
    else if (forms) forms.choose((forms.on + (event.shiftKey ? -1 : 1) + forms.names.length) % forms.names.length);
    else if (event.key === 'Enter' && current[at]) onPick(current[at]);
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
        <div ref={lines} role="presentation" style={{ paddingTop: before, paddingBottom: after }}>
          {items.slice(from, to).map((item, offset) => {
            const position = from + offset;
            return (
              <div
                key={item.key}
                role="presentation"
                ref={line => {
                  if (line?.offsetHeight) heights.current.set(item.key, line.offsetHeight);
                }}
              >
                {item.group && item.group !== items[position - 1]?.group && (
                  <p className="k-search__group">{item.group}</p>
                )}
                <div
                  className="k-row"
                  role="option"
                  id={`${id}-${position}`}
                  aria-posinset={position + 1}
                  aria-setsize={items.length}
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
            );
          })}
        </div>
        {!items.length && (
          <p className="k-search__nothing">{nothing?.(found) ?? `Nothing here is called “${found}”.`}</p>
        )}
      </div>
    </div>
  );
}

export type MenuEntry = {
  /** Tells entries with the same words apart. */ id?: string;
  label: string;
  /** Entries that follow each other with the same words here stand together under them. */ group?: string;
  icon?: IconName;
  keys?: readonly string[];
  look?: 'remove';
  disabled?: boolean;
  /** A quiet line under the label. */ detail?: string;
  /** A few quiet words at the right end. */ fact?: string;
  /** Has a tick while true. */ checked?: boolean;
  /** Belongs to the one above it. */ inset?: boolean;
  /** One of many things to choose from, which typing narrows down once there are many. */ find?: boolean;
  run(byPointer?: boolean): void;
};

/** How many things to choose from are listed before a menu offers to narrow them down. */
const MANY = 8;

/** Whether every word typed begins a word of the name. */
const fits = (name: string, typed: string) => {
  const words = name.toLocaleLowerCase().split(/\s+/);
  return typed
    .toLocaleLowerCase()
    .split(/\s+/)
    .every(part => words.some(word => word.startsWith(part)));
};

/** An entry with a tick of its own: one of many has it in front, something switched on at the end. */
function MenuRow({ label, detail, icon, keys, fact, checked, find }: MenuEntry) {
  const tick = <Icon name="check" size={16} />;
  return (
    <Row
      title={label}
      detail={detail}
      icon={icon}
      keys={keys}
      picture={find ? <span className="k-menu__tick">{checked && tick}</span> : undefined}
      fact={!find && checked !== undefined ? <span className="k-menu__tick">{checked && tick}</span> : fact}
    />
  );
}

/** A few things to do with one object, right beside it. Whoever shows it places it, and takes it away on `onClose`. */
function ObjectMenu({
  label,
  entries,
  find,
  onClose,
}: {
  label: string;
  entries: readonly MenuEntry[];
  /** What the field says that narrows many entries down. */ find?: string;
  onClose(): void;
}) {
  const root = useRef<HTMLDivElement>(null),
    field = useRef<HTMLInputElement>(null),
    all = () => [...root.current!.querySelectorAll<HTMLElement>('[role^=menuitem]:not(:disabled)')],
    id = useId();
  const [typed, setTyped] = useState('');
  const many = !!find && entries.filter(entry => entry.find).length > MANY,
    query = typed.trim(),
    listed = query ? entries.filter(entry => !entry.find || fits(entry.label, query)) : entries;
  // Before the menu leaves the page, so that the focus can still be handed back from it.
  useLayoutEffect(() => {
    const cameFrom = document.activeElement as HTMLElement | null;
    (root.current!.querySelector<HTMLElement>('[role=menuitemradio][aria-checked=true]') ?? all()[0])?.focus({
      preventScroll: true,
    });
    root.current!.querySelector('[aria-checked=true]')?.scrollIntoView({ block: 'nearest' });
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
  const choose = ({ run }: MenuEntry, byPointer = false) => {
    // The keyboard goes back to the button that opened it. A pointer leaves it nowhere, so that Enter means the screen again.
    if (byPointer) (document.activeElement as HTMLElement | null)?.blur();
    onClose();
    run(byPointer);
  };
  const press = (event: KeyboardEvent) => {
    const by = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0,
      entriesNow = all(),
      at = entriesNow.indexOf(document.activeElement as HTMLElement),
      isLetter = event.key.length === 1 && event.key !== ' ' && !event.metaKey && !event.ctrlKey && !event.altKey;
    // Tab goes on to what follows the button.
    if (event.key === 'Tab') {
      onClose();
      return;
    }
    if (event.key === 'Escape') onClose();
    else if (by)
      entriesNow[at < 0 && by < 0 ? entriesNow.length - 1 : (at + by + entriesNow.length) % entriesNow.length]?.focus();
    else if (event.key === 'Enter' && event.target === field.current) {
      const first = listed.find(entry => entry.find);
      if (first) choose(first);
    } else if (isLetter && many) {
      // The letter goes into the field, which has the keyboard before it is typed.
      field.current!.focus();
      event.stopPropagation();
      return;
    } else if (isLetter) {
      const named = listed.find(
        ({ keys, disabled }) => !disabled && keys?.length === 1 && keys[0]!.toLowerCase() === event.key.toLowerCase(),
      );
      if (!named) return;
      choose(named);
    } else return;
    event.preventDefault();
    event.stopPropagation();
  };
  const groups: MenuEntry[][] = [];
  for (const entry of listed) {
    const last = groups.at(-1);
    if (last && last[0]!.group === entry.group) last.push(entry);
    else groups.push([entry]);
  }
  return (
    <div ref={root} className="k-menu k-solid k-ui" role="menu" aria-label={label} onKeyDown={press}>
      {many && (
        <input
          ref={field}
          className="k-menu__find"
          type="text"
          aria-label={find}
          placeholder={find}
          autoComplete="off"
          spellCheck={false}
          value={typed}
          onChange={event => setTyped(event.target.value)}
        />
      )}
      {groups.map((group, index) => {
        const heading = group[0]!.group,
          choices = group[0]!.find;
        return (
          <div
            key={index}
            className="k-menu__group"
            data-choices={choices || undefined}
            role="group"
            aria-labelledby={heading ? `${id}-${index}` : undefined}
          >
            {heading && <p id={`${id}-${index}`}>{heading}</p>}
            {group.map(entry => (
              <button
                key={entry.id ?? entry.label}
                type="button"
                role={entry.checked === undefined ? 'menuitem' : entry.find ? 'menuitemradio' : 'menuitemcheckbox'}
                aria-checked={entry.checked}
                tabIndex={-1}
                className="k-row"
                data-look={entry.look}
                data-inset={entry.inset || undefined}
                disabled={entry.disabled}
                onClick={event => choose(entry, event.detail > 0)}
              >
                <MenuRow {...entry} />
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
  find,
  onOpen,
  children,
}: {
  label: string;
  entries: readonly MenuEntry[];
  icon?: IconName;
  /** What the button with `children` is called. */ name?: string;
  tip?: string;
  /** Which end of the menu stays with that of the button. */ align?: 'start' | 'end';
  /** What the field says that narrows many entries down. */ find?: string;
  onOpen?(): void;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const show = (wanted: boolean) => {
    if (wanted && !open) onOpen?.();
    setOpen(wanted);
  };
  const opens = {
    'aria-haspopup': 'menu',
    'aria-expanded': open,
    onClick: () => show(!open),
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        show(true);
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
      {open && <ObjectMenu label={label} entries={entries} find={find} onClose={() => setOpen(false)} />}
    </span>
  );
}
