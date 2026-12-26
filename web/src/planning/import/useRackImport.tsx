import { useEffect, useMemo, useState } from 'react';
import { backend } from '../../backend';
import type { Case, Project, Sheet } from '../../generated/contracts';
import { freeAmong, versions } from '../model/workspace';
import { rackNameFor } from '../model/rackSheet';
import type { Action, Workbench } from '../../workbench/api';
import type { Planner } from '../usePlanner';
import { useScenery } from '../ui/useScenery';
import { ImportRackSheet, type Choices } from './ImportRackSheet';
import { useCsvDrop } from './useCsvDrop';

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
  const choose = async (file: File) => {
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
    whole: true,
    cables: isOpen ? [] : null,
    light: { look: 'choose', instanceIds: [] },
  });
  // Another size of case has to come back into the picture as a whole.
  const size = preview && preview.case.rows.map(row => row.capacityHp).join();
  useEffect(() => {
    if (isOpen && size !== null) workbench.camera({ to: 'rack' });
  }, [size]);
  useCsvDrop(file => {
    if (planner) void choose(file);
  });
  const start = () => {
    setChosen(null);
    setPreview(null);
    openSheet(RACK_IMPORT);
  };
  if (!planner) return { actions: [], sheet: null, start };

  const actions: Action[] = [
    {
      id: 'planning.import',
      title: 'Import a rack from ModularGrid…',
      words: 'csv data sheet file modular grid',
      group: 'Plan',
      run: start,
    },
  ];
  return {
    actions,
    start,
    sheet: workbench.sheet === RACK_IMPORT && (
      <ImportRackSheet
        open={chosen?.open ?? workbench.project.case}
        fileName={chosen?.file.name ?? null}
        sheet={chosen?.sheet ?? null}
        problem={chosen?.problem ?? ''}
        proposal={chosen ? freeAmong(name, versions(planner.workspace)) : ''}
        onFile={file => void choose(file)}
        onLook={(inCase, choices) => setWanted({ inCase, choices })}
        onStart={async ({ name, inCase, choices }) => {
          if (await planner.importRack(name, inCase, chosen!.text, choices)) openSheet(null);
        }}
        onClose={() => openSheet(null)}
      />
    ),
  };
}
