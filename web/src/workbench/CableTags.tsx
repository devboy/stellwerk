import { useState } from 'react';
import { Chip, Keys, TextField } from '../design';
import { NAME_LENGTH } from '../model/limits';
import { findTag, namesIn, tagsOnCables, type Tag } from '../model/tags';
import type { Workbench } from './api';

/** How many tags are offered beside the cable, and in the open field. */
const OFFERED = 3,
  LISTED = 8;

/** The tags of one or several cables, of the rack or of the desk, as chips, and the field that adds more. */
export function CableTags({
  workbench: { tags, canChange },
  cableIds,
  open,
  onOpen,
}: {
  workbench: Workbench;
  cableIds: readonly string[];
  open: boolean;
  onOpen(open: boolean): void;
}) {
  const [text, setText] = useState(''),
    { project } = tags;
  const carried = tagsOnCables(project, cableIds),
    before = tags.offered(cableIds);
  const onAll = new Set(carried.filter(({ all }) => all).map(({ tag }) => tag.id));
  const wanted = text.trim().toLocaleLowerCase(),
    exact = wanted ? findTag(project, wanted) : undefined;
  const offered = [...before, ...project.patch.paths.filter(tag => !before.includes(tag))].filter(
    ({ id, label }) => !onAll.has(id) && label.toLocaleLowerCase().includes(wanted),
  );
  const add = (names: readonly string[]) => {
    if (names.length) tags.add(cableIds, names);
  };
  const offer = ({ id, label, color }: Tag) => (
    <button
      key={id}
      type="button"
      className="chip-button"
      data-offered={before.some(tag => tag.id === id) ? 'before' : ''}
      disabled={!canChange}
      onClick={() => {
        add([label]);
        setText('');
      }}
    >
      <Chip color={color}>{label}</Chip>
    </button>
  );

  return (
    <div
      className="cable-tags"
      onMouseDown={event => {
        if (!(event.target instanceof HTMLInputElement)) event.preventDefault();
      }}
    >
      <div className="cable-menu__row">
        {carried.map(({ tag: { id, label, color, connectionIds }, all }) => (
          <Chip
            key={id}
            color={color}
            tone={all ? 'on' : 'partly'}
            removeLabel={`Remove ${label}`}
            onRemove={() => tags.remove(id, cableIds)}
          >
            {all ? (
              label
            ) : (
              <button type="button" className="chip-button" title="Add to all" onClick={() => add([label])}>
                {label}{' '}
                <small>
                  {cableIds.filter(cable => connectionIds.includes(cable)).length} of {cableIds.length}
                </small>
              </button>
            )}
          </Chip>
        ))}
        {!open && !carried.length && offered.slice(0, OFFERED).map(offer)}
        {!open && (
          <button type="button" className="chip-button" disabled={!canChange} onClick={() => onOpen(true)}>
            <Chip>
              Tag <Keys names={['S']} />
            </Chip>
          </button>
        )}
      </div>
      {open && (
        <>
          <TextField
            label="Tag"
            placeholder="Any word"
            autoFocus
            autoComplete="off"
            maxLength={NAME_LENGTH}
            value={text}
            onChange={next => {
              if (!next.includes(',')) {
                setText(next);
                return;
              }
              add(namesIn(next));
              setText('');
            }}
            onKeyDown={event => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === 'Escape') {
                setText('');
                onOpen(false);
              } else if (event.key === 'Enter') {
                add(wanted ? [text.trim()] : before.map(({ label }) => label));
                setText('');
              } else if (event.key === 'Backspace' && !text && carried.length) {
                if (!event.repeat) tags.remove(carried.at(-1)!.tag.id, cableIds);
              } else return;
              event.preventDefault();
              event.stopPropagation();
            }}
          />
          <div className="cable-menu__row">
            {offered.slice(0, LISTED).map(offer)}
            {wanted && !exact && (
              <button
                type="button"
                className="chip-button"
                onClick={() => {
                  add([text.trim()]);
                  setText('');
                }}
              >
                <Chip>New: {text.trim()}</Chip>
              </button>
            )}
          </div>
          {!wanted && before.length > 0 && (
            <p className="k-small cable-tags__take">↵ takes over {before.map(({ label }) => label).join(', ')}</p>
          )}
        </>
      )}
    </div>
  );
}
