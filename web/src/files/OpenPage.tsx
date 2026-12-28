import { useRef, useState } from 'react';
import { Button, Choice, Sheet } from '../design';
import type { FileIdentity } from '../generated/contracts';
import type { ExampleItem } from './exampleList';
import { Examples } from './Examples';
import { when } from '../planning/ui/parts';
import { KINDS } from './kinds';

/** A file that was dropped or chosen; `found` is missing while it is looked at. */
export type Looked = { file: File; found?: FileIdentity; problem?: string };

export type Where = 'alone' | 'beside';

type Props = {
  files: readonly Looked[];
  /** A rack stands on the desk, so that a new one can go beside it; which of the two is chosen. */
  where: Where | null;
  onWhere(where: Where): void;
  onFiles(files: readonly File[]): void;
  onOpen(looked: Looked): void;
  examples: readonly ExampleItem[];
  onExample(name: string): void;
  onCopyExample(name: string): Promise<boolean>;
  onRacks(): void;
  /** No rack is in view, so none of them is another one. */
  rackless: boolean;
  onClose(): void;
};

function Found({ looked: { file, found, problem }, main, onOpen }: { looked: Looked; main: boolean; onOpen(): void }) {
  const words = found && KINDS[found.kind];
  return (
    <section className="files-found" aria-label={file.name}>
      <p className="k-small">{file.name}</p>
      {!words ? (
        <p role="status">{problem ?? 'Looking…'}</p>
      ) : (
        <>
          <p className="k-heading">
            {words.found(found)}
            {found.savedAt ? `, saved ${when(found.savedAt)}` : ''}
          </p>
          <p className="k-small">{words.then}</p>
          {words.go && (
            <Button look={main ? 'main' : undefined} onClick={onOpen}>
              {words.go}
            </Button>
          )}
        </>
      )}
    </section>
  );
}

/** The one way in: drop anything here or choose it, and it says what it found. */
export function OpenPage(props: Props) {
  const { files, where, examples, onWhere, onFiles, onOpen, onExample, onCopyExample, onRacks, rackless, onClose } =
    props;
  const input = useRef<HTMLInputElement>(null),
    [over, setOver] = useState(false);
  const bringsRack = files.some(({ found }) => found && KINDS[found.kind].rack);
  return (
    <Sheet size="beside" title="Open a file" onClose={onClose}>
      <div className="files-page" data-testid="files-open">
        <div
          className="files-drop"
          data-over={over || undefined}
          onDragEnter={() => setOver(true)}
          onDragLeave={event => {
            if (!event.currentTarget.contains(event.relatedTarget as Node)) setOver(false);
          }}
          onDrop={() => setOver(false)}
        >
          <p>Drop a file here</p>
          <Button look={files.length ? undefined : 'main'} onClick={() => input.current!.click()}>
            Choose a file
          </Button>
          <p className="k-small">A rack or desk from Stellwerk, a sheet from ModularGrid, modules</p>
          <input
            ref={input}
            type="file"
            multiple
            hidden
            aria-label="Choose a file"
            onChange={event => {
              const chosen = [...(event.target.files ?? [])];
              event.target.value = '';
              if (chosen.length) onFiles(chosen);
            }}
          />
        </div>
        {files.map((looked, index) => (
          <Found key={`${looked.file.name} ${index}`} looked={looked} main={!index} onOpen={() => onOpen(looked)} />
        ))}
        {bringsRack && where && (
          <div className="files-where">
            <p>A rack stands on your desk. Where does a new one go?</p>
            <Choice<Where>
              label="Where a new rack goes"
              value={where}
              onChange={onWhere}
              options={[
                { value: 'alone', label: 'By itself' },
                { value: 'beside', label: 'Beside it on the desk' },
              ]}
            />
          </div>
        )}
        <Examples items={examples} onChoose={onExample} onCopy={onCopyExample} />
        <footer className="files-more">
          <p className="k-small">
            From ModularGrid: open the rack’s data sheet, export it as CSV, and open that file here.
          </p>
          <Button onClick={onRacks}>{rackless ? 'My racks' : 'My other racks'}</Button>
        </footer>
      </div>
    </Sheet>
  );
}
