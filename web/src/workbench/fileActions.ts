import type { Project } from '../generated/contracts.ts';
import { backend } from '../backend/index.ts';
import { formatPatchRecall } from '../model/recall.ts';
import type { Action, Workbench } from './api.ts';

export function download(name: string, content: Blob) {
  const url = URL.createObjectURL(content),
    anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const recall = (project: Project) =>
  download('stellwerk-patch-recall.txt', new Blob([formatPatchRecall(project)], { type: 'text/plain;charset=utf-8' }));

/** Everything about files and the longer jobs that have their own sheet. */
export function fileActions({ project, document, openSheet, notify }: Workbench, chooseFile: () => void): Action[] {
  const exportYAML = async () => {
    try {
      const { name, content } = await backend().exportRack({ rack: document?.rack });
      download(name, content);
      notify({ text: 'Project exported. Your own panel pictures are not in the file.' });
    } catch (cause) {
      notify({ text: cause instanceof Error ? cause.message : String(cause), tone: 'problem' });
    }
  };
  return [
    {
      id: 'library',
      title: 'Module library',
      words: 'edit definition import bundle csv',
      group: 'Studio',
      run: () => openSheet('library'),
    },
    { id: 'case', title: 'Case settings', words: 'rows geometry hp', group: 'Studio', run: () => openSheet('case') },
    { id: 'import', title: 'Import a project from YAML', words: 'open file', group: 'Studio', run: chooseFile },
    {
      id: 'export',
      title: 'Export the project as YAML',
      words: 'save file download',
      group: 'Studio',
      run: () => void exportYAML(),
    },
    {
      id: 'recall',
      title: 'Export the patch as text',
      words: 'recall list download',
      group: 'Studio',
      run: () => recall(project),
    },
    {
      id: 'about',
      title: 'About Stellwerk',
      words: 'version source licence licences makers',
      group: 'Studio',
      run: () => openSheet('about'),
    },
    {
      id: 'display',
      title: 'Display',
      words: 'faceplate schematic rulers animations settings studio environment performance',
      group: 'Studio',
      run: () => openSheet('display'),
    },
  ];
}
