import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Chip, TextField } from '../design';
import { NAME_LENGTH } from '../model/limits';
import { suggestTags } from '../model/tagSuggestions';
import { namesIn, sameName, type Tag } from '../model/tags';

const LISTED = 12;

type Props = {
  /** The tags there are here. */
  tags: readonly Tag[];
  /** Names used lately, here or elsewhere, the latest first. */
  recent: readonly string[];
  /** Names that are on it already. */
  carried: readonly string[];
  onAdd(names: readonly string[]): void;
  /** Takes the last one off again. */
  onTakeBack(): void;
  onClose(): void;
};

/**
 * The one field tags are typed in, with what could be meant below it. It stays after each tag, empty and with the keyboard,
 * so that several follow one another. It is as high with nothing to offer as with a lot, so that nothing around it moves.
 */
export function TagEntry({ tags, recent, carried, onAdd, onTakeBack, onClose }: Props) {
  const id = useId(),
    list = useRef<HTMLDivElement>(null);
  const [text, setText] = useState(''),
    [aimed, setAimed] = useState(-1),
    /** Added, but not on the cable yet: offered no more, or they would flash up in between. */
    [onTheWay, setOnTheWay] = useState<readonly string[]>([]);
  const arrived = carried.join('\n');
  useEffect(() => setOnTheWay(names => names.filter(name => !carried.some(has => sameName(has, name)))), [arrived]);
  const offered = suggestTags({ tags, recent, carried: [...carried, ...onTheWay] }, text).slice(0, LISTED),
    chosen = offered[aimed];

  const write = (next: string) => {
    setText(next);
    setAimed(next.trim() ? 0 : -1);
  };
  const add = (names: readonly string[]) => {
    write('');
    if (!names.length) return;
    setOnTheWay(before => [...before, ...names]);
    onAdd(names);
  };
  const aim = (by: number) => {
    const next = aimed < 0 && by < 0 ? offered.length - 1 : (aimed + by + offered.length) % offered.length;
    setAimed(next);
    list.current?.children[next]?.scrollIntoView({ block: 'nearest' });
  };
  const press = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape') onClose();
    else if (event.key === 'Enter') add(chosen ? [chosen.name] : []);
    else if (event.key === 'Tab' && !event.shiftKey && chosen) add([chosen.name]);
    else if (event.key === 'ArrowDown' && offered.length) aim(1);
    else if (event.key === 'ArrowUp' && offered.length) aim(-1);
    else if (event.key === 'Backspace' && !text) {
      if (!event.repeat) onTakeBack();
    } else return;
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <div className="tag-entry">
      <TextField
        label="Tag"
        placeholder="Any word"
        role="combobox"
        aria-expanded={!!offered.length}
        aria-controls={id}
        aria-autocomplete="list"
        aria-activedescendant={chosen && `${id}-${aimed}`}
        autoFocus
        autoComplete="off"
        maxLength={NAME_LENGTH}
        value={text}
        onChange={next => (next.includes(',') ? add(namesIn(next)) : write(next))}
        onKeyDown={press}
      />
      <div ref={list} id={id} className="tag-entry__list" role="listbox" aria-label="Tags to pick">
        {offered.map(({ name, color, fresh }, index) => (
          <button
            key={fresh ? '' : name}
            id={`${id}-${index}`}
            type="button"
            role="option"
            aria-selected={index === aimed}
            tabIndex={-1}
            className="chip-button"
            onClick={() => add([name])}
          >
            <Chip color={color}>{fresh ? `New: ${name}` : name}</Chip>
          </button>
        ))}
      </div>
      <p className="k-small tag-entry__keys">
        {chosen
          ? `↵ or ⇥ adds ${chosen.name}`
          : offered.length
            ? '↓ picks one, or type any word'
            : '↵ adds what you type'}
      </p>
    </div>
  );
}
