import { useState, type FormEvent } from 'react';
import { Button, RadioChoice, Sheet, TextField } from '../design';
import type { Saving } from '../workbench/api';
import { fileName } from './fileName';
import type { Format } from './formats';

type Props = {
  savings: readonly Saving[];
  /** What is chosen when the page opens. */ first: Saving['id'];
  formats: readonly Format[];
  onClose(): void;
};

/** The one way out: what goes into the file, what the file is called, and the button. */
export function SavePage({ savings, first, formats, onClose }: Props) {
  const [chosen, setChosen] = useState(first),
    [typed, setTyped] = useState<string | null>(null),
    [busy, setBusy] = useState(false);
  const saving = savings.find(({ id }) => id === chosen) ?? savings[0]!,
    name = typed ?? fileName(saving.name);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    void Promise.resolve(saving.save(fileName(name))).finally(() => {
      setBusy(false);
      onClose();
    });
  };
  return (
    <Sheet size="beside" title="Save a file" onClose={onClose}>
      <form className="files-page" data-testid="files-save" onSubmit={submit}>
        <p>Your work is saved by itself. A file is a copy to keep, or to give to somebody.</p>
        <RadioChoice
          look="rows"
          label="What goes into the file"
          value={saving.id}
          options={savings.map(({ id, title, detail }) => ({ value: id, label: title, detail }))}
          onChange={id => {
            setChosen(id);
            setTyped(null);
          }}
        />
        <TextField label="File name" type="text" value={name} maxLength={80} autoComplete="off" onChange={setTyped} />
        <Button look="main" submit disabled={busy}>
          Save
        </Button>
        {formats.length > 0 && (
          <footer className="files-more">
            <p className="k-small">Other formats</p>
            <div className="files-formats">
              {formats.map(({ id, title, run }) => (
                <Button key={id} onClick={run}>
                  {title}
                </Button>
              ))}
            </div>
          </footer>
        )}
      </form>
    </Sheet>
  );
}
