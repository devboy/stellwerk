import { useRef, useState } from 'react';

/** A project file on its way in: chosen, asked about, and taken over. */
export function useProjectImport(importFile: (file: File) => Promise<boolean>, onImported: () => void) {
  const [file, setFile] = useState<File | null>(null);
  const input = useRef<HTMLInputElement>(null);
  return {
    file,
    input,
    choose: setFile,
    ask: () => input.current?.click(),
    async confirm() {
      if (!file || !(await importFile(file))) return;
      setFile(null);
      onImported();
    },
  };
}
export type ProjectImport = ReturnType<typeof useProjectImport>;
