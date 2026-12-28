import type { Action, Workbench } from './api.ts';

/** Hands a file to the user, under the name chosen for it if there is one, and gives the name it went by. */
export function download({ name, content }: { name: string; content: Blob }, chosen?: string): string {
  const called = chosen ? chosen + name.slice(name.lastIndexOf('.')) : name;
  const url = URL.createObjectURL(content),
    anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = called;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return called;
}

/** The longer jobs that have their own sheet. */
export function fileActions({ openSheet, rack }: Workbench): Action[] {
  return [
    ...(rack
      ? ([
          {
            id: 'library',
            title: 'Module library',
            words: 'edit definition import bundle',
            group: 'Studio',
            run: () => openSheet('library'),
          },
          {
            id: 'case',
            title: 'Case settings',
            words: 'rows geometry hp',
            group: 'Studio',
            run: () => openSheet('case'),
          },
        ] satisfies Action[])
      : []),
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
