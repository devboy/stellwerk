import { useState } from 'react';
import type { Feature, Workbench } from '../workbench/api';
import { useMayInterrupt } from '../workbench/useMayInterrupt';
import { KeepingQuestion, OPENING } from './KeepingQuestion';
import { SAVE_PAGE } from '../files/useFiles';
import { useEverythingFile } from './useEverythingFile';
import { useStorageAdvice } from './useStorageAdvice';

/** Everything out into one file and back in, and where the browser alone keeps it, a word about that in time. */
export function useKeeping(workbench: Workbench): Feature {
  const [file, setFile] = useState<File | null>(null);
  const storage = useStorageAdvice(),
    mayRemind = useMayInterrupt(workbench);
  const files = useEverythingFile(workbench, storage);
  const { sheet, openSheet, notify } = workbench;
  const { ask } = storage,
    keep =
      ask &&
      (async () => {
        const granted = await ask();
        notify({ text: `The browser ${granted ? 'keeps your work now' : 'has not promised to keep your work'}` });
      });

  return {
    opens: {
      everything: chosen => {
        setFile(chosen);
        openSheet(OPENING);
      },
    },
    saves: [
      {
        id: 'everything',
        title: 'Everything',
        detail: ['Every rack, saved patch and module of yours.', storage.line].filter(Boolean).join(' '),
        name: `stellwerk-${new Date().toISOString().slice(0, 10)}`,
        save: name => files.save(name),
      },
    ],
    actions: keep
      ? [
          {
            id: 'files.keep',
            title: 'Ask the browser to keep your work',
            words: 'persistent storage safe delete',
            group: 'Studio' as const,
            run: () => void keep(),
          },
        ]
      : [],
    layer: (
      <>
        <KeepingQuestion
          mayRemind={mayRemind}
          sheet={sheet}
          file={file}
          files={files}
          storage={storage}
          onKeep={keep && (() => void keep())}
          onSaveFile={() => openSheet(`${SAVE_PAGE}:everything`)}
          onCancel={() => openSheet(null)}
        />
      </>
    ),
  };
}
