import { Ask, Button } from '../design';
import type { Workbench } from '../workbench/api';
import type { EverythingFile } from './useEverythingFile';
import type { StorageAdvice } from './useStorageAdvice';

export const OPENING = 'files.replace';

type Props = {
  sheet: Workbench['sheet'];
  file: File | null;
  files: EverythingFile;
  storage: StorageAdvice;
  /** Asks the browser to keep the work, where that takes a press of the user. */
  onKeep?(): void;
  /** Whether a reminder may show now. */
  mayRemind: boolean;
  /** Leads to the page that saves a file. */
  onSaveFile(): void;
  onCancel(): void;
};

/** The one question there is about the files at a time: before opening one, after it, or about the browser's storage. */
export function KeepingQuestion({
  sheet,
  file,
  files,
  storage: { said, kept, dismiss },
  onKeep,
  mayRemind,
  onSaveFile,
  onCancel,
}: Props) {
  const { busy, opened } = files;
  if (sheet === OPENING && file)
    return (
      <Ask title={`Open ${file.name}?`} text="It takes the place of every rack and saved patch here." turn="first">
        <Button disabled={busy} onClick={() => void files.save()}>
          Save mine first
        </Button>
        <Button look="main" disabled={busy} onClick={() => void files.open(file)}>
          {busy ? 'Opening' : 'Replace everything'}
        </Button>
        <Button keys={['Esc']} onClick={onCancel}>
          Cancel
        </Button>
      </Ask>
    );
  if (sheet) return null;
  if (opened)
    return (
      <Ask title={`Opened ${opened}`} text="What was here before is set aside.">
        <Button disabled={busy} onClick={() => void files.undoOpening()}>
          Undo
        </Button>
        <Button look="main" onClick={files.accept}>
          Keep it
        </Button>
      </Ask>
    );
  if (!said || !mayRemind) return null;
  const text = {
    full: 'Soon nothing more can be saved. Save everything to a file, then free some space.',
    forgets: 'Safari deletes what a page keeps after seven days without a visit.',
    remind: `${kept ? '' : 'The browser has not promised to keep it, and may delete it when space runs short. '}Save everything to a file now and then.`,
  }[said];
  return (
    <Ask
      turn="later"
      title={said === 'full' ? 'This browser is nearly full' : 'Your work is only in this browser'}
      text={text}
    >
      <Button look="main" disabled={busy} onClick={onSaveFile}>
        Save a file
      </Button>
      {said === 'remind' && onKeep && <Button onClick={onKeep}>Ask to keep it</Button>}
      <Button onClick={dismiss}>Not now</Button>
    </Ask>
  );
}
