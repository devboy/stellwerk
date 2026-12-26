import { useState } from 'react';
import { Button, Choice, TextField } from '../design';
import { anchorsOf, type AnchorKind } from './anchors';
import type { CatalogDraft } from './draftMerge';

type Props = {
  draft: CatalogDraft;
  locked: boolean;
  onAdd(kind: AnchorKind, anchor: { id: string; label: string }): void;
  onMessage(message: string): void;
};

/** A new jack or control. Its code is what cables and settings are kept under, so it never changes later. */
export function AddAnchor({ draft, locked, onAdd, onMessage }: Props) {
  const [kind, setKind] = useState<AnchorKind>('port');
  const [id, setId] = useState('');
  const [label, setLabel] = useState('');
  const add = () => {
    const code = id.trim();
    if (
      !/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(code) ||
      anchorsOf(draft, kind).some(anchor => anchor.id === code) ||
      !label.trim()
    ) {
      onMessage(
        `Give it a name, and a code that no other ${kind === 'port' ? 'jack' : 'control'} has: letters, digits, and . _ : -`,
      );
      return;
    }
    onAdd(kind, { id: code, label: label.trim() });
    setId('');
    setLabel('');
  };
  return (
    <details className="catalog-add">
      <summary>Add a jack or control</summary>
      <div className="form-group">
        <Choice<AnchorKind>
          label="What to add"
          value={kind}
          options={[
            { value: 'port', label: 'Jack' },
            { value: 'control', label: 'Control' },
          ]}
          onChange={setKind}
        />
        <div className="form-fields">
          <TextField label="Name" value={label} onChange={setLabel} disabled={locked} />
          <TextField
            label="Code, never changed later"
            value={id}
            onChange={setId}
            placeholder="e.g. cv-in-2"
            disabled={locked}
          />
        </div>
        <Button disabled={locked} onClick={add}>
          Add
        </Button>
      </div>
    </details>
  );
}
