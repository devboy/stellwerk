import { useEffect, useRef } from 'react';

const holdsFiles = (event: DragEvent) =>
  !!event.dataTransfer?.types.includes('Files') && !(event.target instanceof HTMLInputElement);

/** A CSV file dropped anywhere on the page. Fields that take files themselves keep what is dropped on them. */
export function useCsvDrop(onFile: (file: File) => void) {
  const latest = useRef(onFile);
  latest.current = onFile;
  useEffect(() => {
    const over = (event: DragEvent) => {
      if (holdsFiles(event)) event.preventDefault();
    };
    const drop = (event: DragEvent) => {
      if (!holdsFiles(event)) return;
      // Whatever it is, the browser must not leave the page to show it.
      event.preventDefault();
      const file = [...event.dataTransfer!.files].find(({ name }) => /\.(csv|txt)$/i.test(name));
      if (file) latest.current(file);
    };
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, []);
}
