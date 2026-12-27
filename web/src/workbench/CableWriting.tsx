import { useEffect, useState } from 'react';
import { Button, Keys, TextField } from '../design';
import { useSavedText } from '../views/useSavedText';
import type { Workbench } from './api';
import { CableTags } from './CableTags';
import type { MenuField } from './useSelection';

type Props = {
  workbench: Workbench;
  cableIds: readonly string[];
  /** The field asked for with a key. */
  field: { field: MenuField; serial: number } | null;
  /** Only one cable at a time has a note. */
  note?: { text: string; save(text: string): Promise<boolean> };
  onRemove(): void;
};

const unsaved = () => Promise.resolve(false);

/** What the user has written on cables, in the menu of any cable: the tags, the note, and the foot under them. */
export function CableWriting({ workbench, cableIds, field, note, onRemove }: Props) {
  const [editing, setEditing] = useState<MenuField | null>(field?.field ?? null);
  useEffect(() => {
    if (field) setEditing(field.field);
  }, [field?.serial]);
  const written = useSavedText(note?.text ?? '', note?.save ?? unsaved);
  return (
    <>
      <CableTags
        workbench={workbench}
        cableIds={cableIds}
        open={editing === 'tags'}
        onOpen={open => setEditing(open ? 'tags' : null)}
      />
      {note && editing === 'note' ? (
        <TextField
          label="Note"
          autoFocus
          placeholder="What is it for?"
          {...written}
          onBlur={() => {
            written.onBlur();
            setEditing(null);
          }}
        />
      ) : (
        <div className="cable-menu__row cable-menu__foot">
          {note && (
            <button type="button" className="cable-menu__note" onClick={() => setEditing('note')}>
              {note.text || (
                <>
                  Note <Keys names={['N']} />
                </>
              )}
            </button>
          )}
          <Button look="remove" keys={['⌫']} onClick={onRemove}>
            Remove
          </Button>
        </div>
      )}
    </>
  );
}
