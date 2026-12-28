import { messageOf } from '../../loading/parts.ts';
import { useEffect, useMemo, useRef, useState } from 'react';
import { backend } from '../../backend';
import type { Case, Project, Sheet } from '../../generated/contracts';
import { freeAmong, libraryRack, versions } from '../model/workspace';
import { rackOfVersion } from '../store/planningClient';
import { IMPORTED_RACK, lieOnDesk, unplaced } from '../model/rackSheet';
import { asUtf8Sheet } from '../../files/sheetText';
import type { Workbench } from '../../workbench/api';
import type { Planner } from '../usePlanner';
import { useScenery } from '../ui/useScenery';
import { startRack } from '../ui/startRack';
import { ImportRackSheet, type Choices } from './ImportRackSheet';

export const RACK_IMPORT = 'planning.import';

type Chosen = {
  file: File;
  text: string;
  sheet: Sheet | null;
  problem: string;
};
type Wanted = { inCase: Case; choices: Choices };

/** A whole rack from ModularGrid: its file, the look at it, and the start of a new rack. */
export function useRackImport(workbench: Workbench, planner: Planner | null) {
  const [chosen, setChosen] = useState<Chosen | null>(null),
    [wanted, setWanted] = useState<Wanted | null>(null),
    [preview, setPreview] = useState<Project | null>(null);
  const { openSheet } = workbench,
    isOpen = workbench.sheet === RACK_IMPORT;
  const [typed, setTyped] = useState('');
  /** The modules of the file are looked for with the library of this rack. */
  const library = () => rackOfVersion(libraryRack(workbench.rack?.id ?? null));
  const choose = async (brought: File) => {
    const file = await asUtf8Sheet(brought);
    const next = { file, text: '', sheet: null, problem: '' };
    setChosen(next);
    setWanted(null);
    setPreview(null);
    openSheet(RACK_IMPORT);
    let read: Partial<Chosen>;
    try {
      read = {
        sheet: await backend().previewRackSheet({ rack: library(), csv: file }),
        text: await file.text(),
      };
    } catch (cause) {
      read = { problem: messageOf(cause) };
    }
    setChosen(current => (current?.file === file ? { ...current, ...read } : current));
  };
  useEffect(() => {
    if (!isOpen || !wanted || !chosen?.text) return;
    let late = false;
    void backend()
      .buildRackSheet({
        rack: library(),
        csv: chosen.text,
        case: wanted.inCase,
        choices: wanted.choices,
      })
      .then(({ project }) => {
        if (!late) setPreview(project);
      })
      .catch(cause => console.error(cause));
    return () => {
      late = true;
    };
  }, [isOpen, wanted, chosen?.text]);
  const shown = useMemo(
    () => preview && { project: { ...preview, name: IMPORTED_RACK }, marks: [], name: IMPORTED_RACK },
    [preview],
  );
  useScenery(workbench, isOpen, {
    shown,
    cables: isOpen ? [] : null,
    light: { look: 'choose', instanceIds: [] },
  });
  // Another size of case has to come back into the picture as a whole.
  const size = preview && preview.case.rows.map(row => row.capacityHp).join();
  useEffect(() => {
    if (isOpen && size !== null) workbench.camera({ to: 'rack' });
  }, [size]);
  const start = () => {
    setChosen(null);
    setPreview(null);
    openSheet(RACK_IMPORT);
  };
  const latest = useRef(planner);
  latest.current = planner;
  if (!planner) return { actions: [], sheet: null, start, choose };

  // While the rack to come is shown, the bar names that one and not the open one.
  const title =
    isOpen && preview
      ? { mark: 'New', text: typed.trim() || IMPORTED_RACK, project: preview, about: 'A new rack beside yours' }
      : undefined;
  return {
    actions: [],
    title,
    start,
    choose,
    sheet: workbench.sheet === RACK_IMPORT && (
      <ImportRackSheet
        fileName={chosen?.file.name ?? null}
        sheet={chosen?.sheet ?? null}
        problem={chosen?.problem ?? ''}
        proposal={freeAmong(IMPORTED_RACK, versions(planner.workspace))}
        preview={preview}
        onFile={file => void choose(file)}
        onLook={(inCase, choices) => setWanted({ inCase, choices })}
        onName={setTyped}
        onStart={async ({ name, inCase, choices }) => {
          const done = await startRack(
            workbench,
            () => latest.current!,
            () => planner.importRack(name, inCase, chosen!.text, choices),
            preview && lieOnDesk(unplaced(chosen!.sheet!.items, preview)),
          );
          if (done) openSheet(null);
        }}
        onClose={() => openSheet(null)}
      />
    ),
  };
}
