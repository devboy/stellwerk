/** A rack and its patch in formats other programs and people read. */
import { messageOf } from '../loading/parts.ts';
import { backend } from '../backend/index.ts';
import { formatPatchRecall } from '../model/recall.ts';
import { patchSteps } from '../planning/model/steps.ts';
import type { Workbench } from '../workbench/api.ts';
import { download } from '../workbench/fileActions.ts';

export type Format = { id: string; title: string; run(): void };

export function otherFormats({ rack, patchName, notify, wiring }: Workbench): readonly Format[] {
  // Both are about a rack; the desk goes into a file of its own.
  if (!rack) return [];
  const { project, document, around } = rack;
  /** The desk's cables from the list the printed sheet is made of. */
  const onDesk = () => {
    const desk = new Set(around.cables.map(({ id }) => id));
    return patchSteps(wiring.project, wiring.rackOf).flatMap(({ cableId, ends, plugs, color, note }) => {
      if (!ends || !desk.has(cableId!)) return [];
      const [from, to] = ends.map(({ module, name }) => `${module} ${name}`);
      return [{ from: from!, to: to!, plugs, color, note }];
    });
  };
  const exportYAML = async () => {
    try {
      const { name, content } = await backend().exportRack({ rack: document?.rack });
      download({ name, content });
      notify({ text: 'Project exported. Your own panel pictures are not in the file.' });
    } catch (cause) {
      notify({ text: messageOf(cause), tone: 'problem' });
    }
  };
  return [
    {
      id: 'recall',
      title: 'The patch as text',
      run: () =>
        void download({
          name: 'stellwerk-patch-recall.txt',
          content: new Blob([formatPatchRecall(project, patchName, onDesk())], { type: 'text/plain;charset=utf-8' }),
        }),
    },
    { id: 'export', title: 'This rack as YAML', run: () => void exportYAML() },
  ];
}
