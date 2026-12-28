import { useState } from 'react';
import { Chip, Keys } from '../design';
import { suggestTags } from '../model/tagSuggestions';
import { sameName, tagsOnCables } from '../model/tags';
import type { Workbench } from './api';
import { TagEntry } from './TagEntry';

/** How many tags are offered beside a cable that has none. */
const OFFERED = 3;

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
  const { project, recent } = tags,
    known = project.patch.paths,
    [added, setAdded] = useState<readonly string[]>([]),
    since = (name: string) => added.findIndex(other => sameName(other, name)),
    // The last one put on is the last in the row, and the first to be taken back.
    carried = tagsOnCables(project, cableIds).sort((a, b) => since(a.tag.label) - since(b.tag.label)),
    onAll = carried.filter(({ all }) => all).map(({ tag }) => tag.label);
  const add = (names: readonly string[]) => {
    setAdded(before => [...before.filter(name => !names.some(other => sameName(other, name))), ...names]);
    tags.add(cableIds, names);
  };

  return (
    <div
      className="cable-tags"
      data-open={open || undefined}
      // The keyboard stays with the field, whatever is clicked beside it.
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
        {open && !carried.length && <span className="cable-tags__none">No tags yet</span>}
        {!open &&
          !carried.length &&
          suggestTags({ tags: known, recent, carried: [] }, '')
            .slice(0, OFFERED)
            .map(({ name, color }) => (
              <button
                key={name}
                type="button"
                className="chip-button"
                data-offered
                disabled={!canChange}
                onClick={() => {
                  add([name]);
                  // Seldom is it the only one, so the field is there for the next.
                  onOpen(true);
                }}
              >
                <Chip color={color}>{name}</Chip>
              </button>
            ))}
        {!open && (
          <button type="button" className="chip-button" disabled={!canChange} onClick={() => onOpen(true)}>
            <Chip>
              Tag <Keys names={['S']} />
            </Chip>
          </button>
        )}
      </div>
      {open && (
        <TagEntry
          tags={known}
          recent={recent}
          carried={onAll}
          onAdd={add}
          onTakeBack={() => {
            const last = carried.at(-1);
            if (last) tags.remove(last.tag.id, cableIds);
          }}
          onClose={() => onOpen(false)}
        />
      )}
    </div>
  );
}
