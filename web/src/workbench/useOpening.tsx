import { useEffect, useRef } from 'react';
import type { Feature, Workbench } from './api';

/** The files Stellwerk knows by their ending. */
const KINDS = ['.stellwerk', '.zip', '.yaml', '.yml', '.json', '.csv', '.txt'];
const isKnown = ({ name }: File) => KINDS.some(ending => name.toLowerCase().endsWith(ending));
const holdsFiles = (event: DragEvent) =>
  !!event.dataTransfer?.types.includes('Files') && !(event.target instanceof HTMLInputElement);

/** One way in for every file, chosen or dropped on the page. The feature whose kind it is takes it. */
export function useOpening(workbench: Workbench, features: readonly Feature[]): Feature {
  const input = useRef<HTMLInputElement>(null),
    latest = useRef({ workbench, features });
  latest.current = { workbench, features };
  const open = async (file: File) => {
    for (const feature of latest.current.features) if (await feature.opens?.(file)) return;
    latest.current.workbench.notify({ text: `Stellwerk can’t open ${file.name}`, tone: 'problem' });
  };
  useEffect(() => {
    const over = (event: DragEvent) => {
      if (holdsFiles(event)) event.preventDefault();
    };
    const drop = (event: DragEvent) => {
      // A place that takes files of its own has had it already.
      if (!holdsFiles(event) || event.defaultPrevented) return;
      // Whatever it is, the browser must not leave the page to show it.
      event.preventDefault();
      const file = [...event.dataTransfer!.files].find(isKnown);
      if (file) void open(file);
    };
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, []);
  return {
    actions: [
      {
        id: 'files.open',
        title: 'Open…',
        words: 'file import rack project restore backup everything yaml stellwerk',
        group: 'Studio',
        run: () => {
          workbench.putBack();
          input.current?.click();
        },
      },
    ],
    layer: (
      <input
        ref={input}
        type="file"
        accept={KINDS.join()}
        aria-label="Choose a file"
        hidden
        onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void open(file);
        }}
      />
    ),
  };
}
