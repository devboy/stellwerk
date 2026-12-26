import { useState } from 'react';
import { Button, TextField } from '../design';
import type { Definition } from '../generated/contracts';
import { blankLibraryDefinition, freeID, moduleID } from '../model/libraryDraft';

export function NewModule({
  definitions,
  disabled,
  onCreate,
}: {
  definitions: readonly Definition[];
  disabled: boolean;
  onCreate(definition: Definition): void;
}) {
  const [maker, setMaker] = useState('');
  const [model, setModel] = useState('');
  return (
    <form
      className="library-create"
      onSubmit={event => {
        event.preventDefault();
        const manufacturer = maker.trim(),
          name = model.trim();
        if (manufacturer && name)
          onCreate(blankLibraryDefinition(freeID(moduleID(manufacturer, name), definitions), manufacturer, name));
      }}
    >
      <TextField label="Maker" value={maker} onChange={setMaker} required autoFocus />
      <TextField label="Model" value={model} onChange={setModel} required />
      <Button submit look="main" disabled={disabled}>
        Create
      </Button>
    </form>
  );
}
