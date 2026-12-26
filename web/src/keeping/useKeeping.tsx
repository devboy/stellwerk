import { useRef, useState } from 'react';
import type { Feature, Workbench } from '../workbench/api';
import { KeepingQuestion, OPENING } from './KeepingQuestion';
import { useEverythingFile } from './useEverythingFile';
import { useStorageAdvice } from './useStorageAdvice';

/** Everything out into one file and back in, and where the browser alone keeps it, a word about that in time. */
export function useKeeping(workbench: Workbench): Feature {
  const [file, setFile] = useState<File | null>(null),
    input = useRef<HTMLInputElement>(null);
  const storage = useStorageAdvice();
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
    actions: [
      {
        id: 'files.saveAll',
        title: 'Save everything to a file',
        detail: storage.line,
        words: 'backup export all racks download',
        group: 'Studio',
        when: () => !files.busy,
        run: () => void files.save(),
      },
      ...(keep
        ? [
            {
              id: 'files.keep',
              title: 'Ask the browser to keep your work',
              words: 'persistent storage safe delete',
              group: 'Studio' as const,
              run: () => void keep(),
            },
          ]
        : []),
      {
        id: 'files.openAll',
        title: 'Open a file with everything…',
        words: 'restore import all backup',
        group: 'Studio',
        run: () => {
          workbench.putBack();
          input.current?.click();
        },
      },
    ],
    layer: (
      <>
        <input
          ref={input}
          type="file"
          accept=".zip,application/zip"
          aria-label="Choose a file with everything"
          hidden
          onChange={event => {
            const chosen = event.target.files?.[0] ?? null;
            event.target.value = '';
            setFile(chosen);
            if (chosen) openSheet(OPENING);
          }}
        />
        <KeepingQuestion
          sheet={sheet}
          file={file}
          files={files}
          storage={storage}
          onKeep={keep && (() => void keep())}
          onCancel={() => openSheet(null)}
        />
      </>
    ),
  };
}
