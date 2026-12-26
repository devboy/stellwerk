import { useEffect, useState } from 'react';
import { ColorRow } from './ColorRow';
import { Button, Keys, TextField } from '../design';
import { annotateCable, recolorCables, removeCables, connectionWords, unusualCable } from '../model/commands';
import { createNames } from '../model/names';
import { joinedOutputs } from '../model/stacks';
import type { Workbench } from './api';
import { CableTags } from './CableTags';
import { useSavedText } from '../views/useSavedText';
import type { MenuField } from './useSelection';
import './workbench.css';

/** What a cable is, right beside it: colour, tags and note. For several cables, what can be done to all of them. */
export function CableMenu({
  workbench,
  cableIds,
  field,
}: {
  workbench: Workbench;
  /** The selected ones; the menu stands at the last. */ cableIds: readonly string[];
  field: { field: MenuField; serial: number } | null;
}) {
  const { project, change } = workbench,
    cableId = cableIds.at(-1)!,
    cable = project.patch.connections.find(({ id }) => id === cableId)!,
    one = cableIds.length === 1;
  const [editing, setEditing] = useState<MenuField | null>(field?.field ?? null);
  useEffect(() => {
    if (field) setEditing(field.field);
  }, [field?.serial]);
  const names = createNames(project);
  const note = useSavedText(cable.annotation ?? '', text => change(current => annotateCable(current, cableId, text)));
  const end = (side: 'from' | 'to') => `${names.place(cable[side])}`;
  const warning =
    one && (joinedOutputs(project)(cable.from) ? 'two outputs are joined here' : unusualCable(project, cable));
  const plugs = one ? connectionWords(project, cable) : null;
  // Several cables have a colour here only if they all have the same one.
  const color = project.patch.connections
    .filter(({ id }) => cableIds.includes(id))
    .every(other => other.color === cable.color)
    ? cable.color
    : undefined;
  const colors = (
    <ColorRow value={color} onPick={next => void change(current => recolorCables(current, cableIds, next))} />
  );
  const remove = (
    <Button look="remove" keys={['⌫']} onClick={() => void change(current => removeCables(current, cableIds))}>
      Remove
    </Button>
  );
  const tags = (
    <CableTags
      workbench={workbench}
      cableIds={cableIds}
      open={editing === 'tags'}
      onOpen={open => setEditing(open ? 'tags' : null)}
    />
  );
  return (
    <div
      className="cable-menu k-solid k-ui"
      role="group"
      aria-label={
        one ? [`Cable ${end('from')} to ${end('to')}`, plugs].filter(Boolean).join(', ') : `${cableIds.length} cables`
      }
      data-testid="cable-menu"
    >
      {!one ? (
        <>
          <p className="cable-menu__name">{cableIds.length} cables</p>
          {colors}
          {tags}
          <div className="cable-menu__row cable-menu__foot">{remove}</div>
        </>
      ) : (
        <>
          <p className="cable-menu__name">
            <span>{end('from')}</span>
            <i aria-hidden="true">→</i>
            <span>{end('to')}</span>
          </p>
          {plugs && <p className="cable-menu__plugs">{plugs}</p>}
          {warning && <p className="cable-menu__warning">{warning[0]!.toUpperCase() + warning.slice(1)}</p>}
          {colors}
          {tags}
          {editing === 'note' ? (
            <TextField
              label="Note"
              autoFocus
              placeholder="What is it for?"
              {...note}
              onBlur={() => {
                note.onBlur();
                setEditing(null);
              }}
            />
          ) : (
            <div className="cable-menu__row cable-menu__foot">
              <button type="button" className="cable-menu__note" onClick={() => setEditing('note')}>
                {cable.annotation || (
                  <>
                    Note <Keys names={['N']} />
                  </>
                )}
              </button>
              {remove}
            </div>
          )}
        </>
      )}
    </div>
  );
}
