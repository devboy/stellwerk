import { useEffect, useRef, useState } from 'react';
import { backend } from '../backend';
import { onSavedHere } from '../backend/windows';
import { withoutLink } from '../share/link/address';
import { download } from '../workbench/fileActions';
import type { Workbench } from '../workbench/api';
import type { StorageAdvice } from './useStorageAdvice';

/** Carries the name of an opened file over the reload that shows it. */
const OPENED = 'stellwerk.opened';
const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));

/** Everything out into one file, and a file in the place of everything, with a way back until something is changed. */
export function useEverythingFile(workbench: Workbench, record: Pick<StorageAdvice, 'savedToFile' | 'openedFile'>) {
  const [busy, setBusy] = useState(false),
    [opened, setOpened] = useState(() => window.sessionStorage.getItem(OPENED));
  const latest = useRef(workbench);
  latest.current = workbench;

  // The way back is offered until something is changed, which it would take along.
  useEffect(() => {
    window.sessionStorage.removeItem(OPENED);
    return onSavedHere(() => setOpened(null));
  }, []);

  /** Puts other contents in the place of everything, and loads it all again, as what is on screen is from before. */
  const replace = async (work: () => Promise<void>, then: string | null) => {
    setBusy(true);
    try {
      await work();
      if (then) window.sessionStorage.setItem(OPENED, then);
      withoutLink();
      window.location.reload();
    } catch (cause) {
      setBusy(false);
      latest.current.openSheet(null);
      latest.current.notify({ text: messageOf(cause), tone: 'problem' });
    }
  };

  return {
    busy,
    /** The name of the file that was just opened, while that can still be undone. */
    opened,
    accept: () => setOpened(null),
    open: (file: File) =>
      replace(async () => {
        await backend().openEverything({ archive: file });
        record.openedFile(file.lastModified);
      }, file.name),
    undoOpening: () => replace(() => backend().undoOpening(), null),
    /** `chosen` is what the file is to be called, without its ending. */
    async save(chosen?: string) {
      setBusy(true);
      try {
        const name = download(await backend().saveEverything(), chosen);
        record.savedToFile();
        latest.current.notify({ text: `Everything is in ${name}` });
      } catch (cause) {
        latest.current.notify({ text: messageOf(cause), tone: 'problem' });
      } finally {
        setBusy(false);
      }
    },
  };
}
export type EverythingFile = ReturnType<typeof useEverythingFile>;
