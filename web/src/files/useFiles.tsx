import { messageOf } from '../loading/parts.ts';
import { useEffect, useRef, useState } from 'react';
import { backend } from '../backend';
import { linkTo } from '../share/link/address';
import { pageOfLinks } from '../share/link/page';
import type { Action, Feature, Saving, Workbench } from '../workbench/api';
import { exampleItems, type ExampleItem } from './exampleList';
import { useExamples } from './useExamples';
import { otherFormats } from './formats';
import { asUtf8Sheet } from './sheetText';
import { OpenPage, type Looked, type Where } from './OpenPage';
import { SavePage } from './SavePage';
import './files.css';

/** The two pages; after the colon stands what is chosen on them as they open. */
export const OPEN_PAGE = 'files.load',
  SAVE_PAGE = 'files.save';
const ORDER: readonly Saving['id'][] = ['rack', 'desk', 'everything'];

const holdsFiles = (event: DragEvent) =>
  !!event.dataTransfer?.types.includes('Files') && !(event.target instanceof HTMLInputElement);

/**
 * Every file goes through here, in and out. What a file is, is told by what is in it; the features say what they take
 * and what they can save.
 */
export function useFiles(workbench: Workbench, features: readonly Feature[]): Feature {
  const [files, setFiles] = useState<readonly Looked[]>([]),
    [where, setWhere] = useState<Where>('alone'),
    [examples, setExamples] = useState<readonly ExampleItem[]>([]);
  const { sheet, openSheet } = workbench,
    latest = useRef({ workbench, features });
  latest.current = { workbench, features };
  const page = sheet?.split(':')[0],
    chosen = sheet?.split(':')[1];

  const look = async (brought: File) => {
    let file = brought;
    const tell = (looked: Looked) => setFiles(all => all.map(item => (item.file === brought ? looked : item)));
    try {
      file = await asUtf8Sheet(brought);
      tell({ file, found: await backend().identifyFile({ file }) });
    } catch (cause) {
      tell({ file, problem: messageOf(cause) });
    }
  };
  const take = (brought: readonly File[]) => {
    latest.current.workbench.putBack();
    setFiles(brought.map(file => ({ file })));
    latest.current.workbench.openSheet(OPEN_PAGE);
    for (const file of brought) void look(file);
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
      take([...event.dataTransfer!.files]);
    };
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, []);
  useEffect(() => {
    if (page === OPEN_PAGE) setWhere(chosen === 'beside' ? 'beside' : 'alone');
  }, [sheet]);
  const problem = (cause: unknown) => latest.current.workbench.notify({ text: messageOf(cause), tone: 'problem' });
  const listExamples = () =>
    void backend()
      .loadExamples()
      .then(found => setExamples(exampleItems(found.examples)), problem);
  useEffect(() => {
    if (page === OPEN_PAGE) listExamples();
  }, [page]);
  // Of several files the others wait until the questions about one are answered.
  const waiting = useRef(false);
  useEffect(() => {
    if (sheet !== null || !waiting.current) return;
    waiting.current = false;
    openSheet(OPEN_PAGE);
  }, [sheet]);

  const open = async (looked: Looked) => {
    const kind = looked.found!.kind,
      // Module files go to the library, which belongs to the workbench itself.
      handler =
        kind === 'modules'
          ? workbench.rack
            ? workbench.openModuleFile
            : undefined
          : features.find(feature => feature.opens?.[kind])?.opens![kind];
    if (!handler) return workbench.notify({ text: 'This cannot be opened right now', tone: 'problem' });
    const rest = files.filter(item => item !== looked);
    setFiles(rest);
    waiting.current = rest.length > 0;
    openSheet(null);
    // A desk without a rack takes it also while the desk is not kept yet.
    if (workbench.desk || !workbench.rack) workbench.putNextRackOnDesk(where === 'beside');
    try {
      await handler(looked.file);
    } catch (cause) {
      problem(cause);
    }
  };
  const choose = useExamples(workbench, features);
  const copyLink = async (example: string) => {
    const address = linkTo(pageOfLinks(), { example });
    try {
      await navigator.clipboard.writeText(address);
      return true;
    } catch {
      workbench.notify({ text: `The browser did not let the app copy. The link is ${address}`, tone: 'problem' });
      return false;
    }
  };
  const close = () => {
    setFiles([]);
    waiting.current = false;
    openSheet(null);
  };

  const savings = features
    .flatMap(feature => feature.saves ?? [])
    .sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id));
  return {
    actions: [
      {
        id: OPEN_PAGE,
        title: 'Open…',
        words:
          'load import restore backup file drop rack desk project yaml csv modulargrid module bundle stellwerk zip',
        group: 'Studio',
        run: () => {
          workbench.putBack();
          setFiles([]);
          openSheet(OPEN_PAGE);
        },
      },
      {
        id: SAVE_PAGE,
        title: 'Save a file…',
        words: 'export download backup share send hand over rack desk everything yaml text csv stellwerk',
        group: 'Studio',
        run: () => openSheet(SAVE_PAGE),
      },
      ...(workbench.rack
        ? ([
            {
              id: 'files.saveRack',
              title: 'Save this rack to a file',
              inMenu: 'Save a file…',
              words: 'export download share send',
              group: 'Plan',
              run: () => openSheet(`${SAVE_PAGE}:rack`),
            },
          ] satisfies Action[])
        : []),
    ],
    examples: { items: examples, load: listExamples, open: choose },
    layer:
      page === OPEN_PAGE ? (
        <OpenPage
          files={files}
          // Without a rack there is none to stand beside, so nothing is asked.
          where={workbench.desk && workbench.rack ? where : null}
          onWhere={setWhere}
          rackless={!workbench.rack}
          onFiles={take}
          onOpen={looked => void open(looked)}
          examples={examples}
          onExample={name => {
            openSheet(null);
            void choose(name);
          }}
          onCopyExample={copyLink}
          onRacks={() =>
            latest.current.features
              .flatMap(f => f.actions)
              .find(a => a.id === 'planning.racks')
              ?.run()
          }
          onClose={close}
        />
      ) : page === SAVE_PAGE && savings.length ? (
        <SavePage
          key={sheet}
          savings={savings}
          first={(chosen as Saving['id'] | undefined) ?? 'rack'}
          formats={otherFormats(workbench)}
          onClose={() => openSheet(null)}
        />
      ) : null,
  };
}
