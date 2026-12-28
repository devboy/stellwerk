import { NOTHING_PATCHED } from '../model/patched';
import { useState } from 'react';
import { Button, IconButton, Swatch, TextArea, TextField } from '../design';
import { createNames } from '../model/names';
import { NAME_LENGTH } from '../model/limits';
import { changeTag, findTag, joinTags, leavesCables, removeTag, type Tag } from '../model/tags';
import type { Workbench } from './api';
import { ColorRow } from './ColorRow';
import { useSavedText } from '../views/useSavedText';
import { cableJoint } from '../model/leads';

/** A cable between things on the desk, as far as a list says what it is. */
export type DeskLine = { id: string; color: string; title: string };

function TagEditor({
  workbench: { rack, tags, tagFilter },
  between,
  tag,
}: {
  workbench: Workbench;
  between: readonly DeskLine[];
  tag: Tag;
}) {
  const [into, setInto] = useState<Tag | null>(null);
  // Taking a name another tag has would join the two, so that is asked first.
  const name = useSavedText(
    tag.label,
    label => {
      const other = findTag(tags.project, label, tag.id);
      setInto(other ?? null);
      return other ? Promise.resolve(true) : tags.change(current => changeTag(current, tag.id, { label }));
    },
    { required: true },
  );
  const note = useSavedText(tag.annotation, annotation =>
    tags.change(current => changeTag(current, tag.id, { annotation })),
  );
  const project = rack?.project ?? NOTHING_PATCHED,
    names = createNames(project),
    cables: DeskLine[] = [
      ...project.patch.connections.map(cable => ({
        id: cable.id,
        color: cable.color ?? '',
        title: `${names.place(cable.from)} ${cableJoint(project, cable)} ${names.place(cable.to)}`,
      })),
      ...between,
    ];
  const join = (other: Tag) => {
    const shown = tagFilter.ids.includes(tag.id);
    void tags
      .change(current => joinTags(current, tag.id, other.id), `Joined tag ${tag.label} into ${other.label}`)
      .then(done => {
        if (done && shown) tagFilter.show(other.id);
      });
  };
  return (
    <div className="tag-editor">
      <TextField label="Name" {...name} maxLength={NAME_LENGTH} />
      {into && (
        <div className="tag-editor__join" role="alert">
          <span>
            There is a tag “{into.label}” already. Join “{tag.label}” into it?
          </span>
          <Button look="main" onClick={() => join(into)}>
            Join
          </Button>
          <Button onClick={() => setInto(null)}>Cancel</Button>
        </div>
      )}
      <ColorRow
        value={tag.color}
        onPick={color => void tags.change(current => changeTag(current, tag.id, { color }))}
      />
      <TextArea label="Note" {...note} rows={2} maxLength={2000} />
      <details>
        <summary>Choose cables</summary>
        {cables.map(cable => (
          <label key={cable.id} className="tag-choice">
            <input
              type="checkbox"
              checked={tag.connectionIds.includes(cable.id)}
              onChange={event => {
                if (event.target.checked) tags.add([cable.id], [tag.label]);
                else tags.remove(tag.id, [cable.id]);
              }}
            />
            <Swatch color={cable.color} name="" />
            {cable.title}
          </label>
        ))}
      </details>
      <Button look="remove" icon="remove" onClick={() => void tags.change(current => removeTag(current, tag.id))}>
        Delete the tag
      </Button>
    </div>
  );
}

/** All tags with their number of cables. A click shows only theirs; each further one narrows that down. */
export function TagList({
  workbench,
  between,
  editing,
  onEdit,
}: {
  workbench: Workbench;
  /** The cables between things on the desk. */
  between: readonly DeskLine[];
  editing: string | null;
  onEdit(id: string | null): void;
}) {
  const { showCables, tagFilter } = workbench,
    { project } = workbench.tags;
  return (
    <ul className="tag-list" aria-label="Tags">
      {project.patch.paths.map(tag => {
        const chosen = tagFilter.ids.includes(tag.id);
        return (
          <li
            key={tag.id}
            onPointerEnter={() => showCables(new Set(tag.connectionIds))}
            onPointerLeave={() => showCables(null)}
          >
            <div className="tag-list__row">
              <button
                type="button"
                className="tag-list__tag"
                aria-pressed={chosen}
                disabled={!chosen && !leavesCables(project, tagFilter.ids, tag.id)}
                title={tag.annotation || undefined}
                onClick={() => {
                  showCables(null);
                  tagFilter.toggle(tag.id);
                }}
              >
                <Swatch color={tag.color} name="" />
                <span>{tag.label}</span>
                <small>{tag.connectionIds.length}</small>
              </button>
              <IconButton
                icon="edit"
                label={`Change ${tag.label}`}
                side="left"
                on={editing === tag.id}
                onClick={() => onEdit(editing === tag.id ? null : tag.id)}
              />
            </div>
            {editing === tag.id ? (
              <TagEditor workbench={workbench} between={between} tag={tag} />
            ) : (
              chosen && tag.annotation && <p className="k-small">{tag.annotation}</p>
            )}
          </li>
        );
      })}
    </ul>
  );
}
