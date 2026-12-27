/** A rack and its patch in formats other programs and people read. */
import { backend } from '../backend/index.ts';
import { formatPatchRecall } from '../model/recall.ts';
import type { Workbench } from '../workbench/api.ts';
import { download } from '../workbench/fileActions.ts';

export type Format = { id: string; title: string; run(): void };

export function otherFormats({ project, document, patchName, notify }: Workbench): readonly Format[] {
  const exportYAML = async () => {
    try {
      const { name, content } = await backend().exportRack({ rack: document?.rack });
      download({ name, content });
      notify({ text: 'Project exported. Your own panel pictures are not in the file.' });
    } catch (cause) {
      notify({ text: cause instanceof Error ? cause.message : String(cause), tone: 'problem' });
    }
  };
  return [
    {
      id: 'recall',
      title: 'The patch as text',
      run: () =>
        void download({
          name: 'stellwerk-patch-recall.txt',
          content: new Blob([formatPatchRecall(project, patchName)], { type: 'text/plain;charset=utf-8' }),
        }),
    },
    { id: 'export', title: 'This rack as YAML', run: () => void exportYAML() },
  ];
}
