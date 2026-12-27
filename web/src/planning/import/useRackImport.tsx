import { useEffect, useMemo, useState } from 'react';
import { backend } from '../../backend';
import type { Case, Project, Sheet } from '../../generated/contracts';
import { freeAmong, versions } from '../model/workspace';
import { rackNameFor } from '../model/rackSheet';
import { asUtf8Sheet } from '../../files/sheetText';
import type { Workbench } from '../../workbench/api';
import type { Planner } from '../usePlanner';
import { useScenery } from '../ui/useScenery';
import { ImportRackSheet, type Choices } from './ImportRackSheet';

export const RACK_IMPORT = 'planning.import';

type Chosen = {
  file: File;
  text: string;
  /** The case of the rack that was open before any of this was shown. */ open: Case;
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
  const choose = async (brought: File) => {
    const file = await asUtf8Sheet(brought);
    // While a rack to come is shown, the workbench holds that one.
    const open = isOpen && chosen ? chosen.open : workbench.project.case;
    const next = { file, open, text: '', sheet: null, problem: '' };
    setChosen(next);
    setWanted(null);
    setPreview(null);
    openSheet(RACK_IMPORT);
    let read: Partial<Chosen>;
    try {
      read = {
        sheet: await backend().previewRackSheet({ rack: workbench.document?.rack, csv: file }),
        text: await file.text(),
      };
    } catch (cause) {
      read = { problem: cause instanceof Error ? cause.message : String(cause) };
    }
    setChosen(current => (current?.file === file ? { ...current, ...read } : current));
  };
  useEffect(() => {
    if (!isOpen || !wanted || !chosen?.text) return;
    let late = false;
    void backend()
      .buildRackSheet({
        rack: workbench.document?.rack,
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
  const name = chosen ? rackNameFor(chosen.file.name) : '';
  const shown = useMemo(() => preview && { project: preview, marks: [], name }, [preview]);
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
  if (!planner) return { actions: [], sheet: null, start, choose };

  // While the rack to come is shown, the bar names that one and not the open one.
  const title =
    isOpen && preview ? { mark: 'New', text: typed.trim() || name, about: 'A new rack beside yours' } : undefined;
  return {
    actions: [],
    title,
    start,
    choose,
    sheet: workbench.sheet === RACK_IMPORT && (
      <ImportRackSheet
        open={chosen?.open ?? workbench.project.case}
        fileName={chosen?.file.name ?? null}
        sheet={chosen?.sheet ?? null}
        problem={chosen?.problem ?? ''}
        proposal={chosen ? freeAmong(name, versions(planner.workspace)) : ''}
        onFile={file => void choose(file)}
        onLook={(inCase, choices) => setWanted({ inCase, choices })}
        onName={setTyped}
        onStart={async ({ name, inCase, choices }) => {
          if (await planner.importRack(name, inCase, chosen!.text, choices)) openSheet(null);
        }}
        onClose={() => openSheet(null)}
      />
    ),
  };
}
