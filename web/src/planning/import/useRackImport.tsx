import { useState } from 'react';
import { backend } from '../../backend';
import type { Sheet } from '../../generated/contracts';
import { freeAmong, versions } from '../model/workspace';
import { rackNameFor } from '../model/rackSheet';
import type { Action, Workbench } from '../../workbench/api';
import type { Planner } from '../usePlanner';
import { ImportRackSheet } from './ImportRackSheet';
import { useCsvDrop } from './useCsvDrop';

export const RACK_IMPORT = 'planning.import';

type Chosen = { file: File; sheet: Sheet | null; problem: string; serial: number };

/** A whole rack from ModularGrid: its file, the look at it, and the start of a new rack. */
export function useRackImport(workbench: Workbench, planner: Planner | null) {
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const { openSheet } = workbench;
  const choose = async (file: File) => {
    const serial = (chosen?.serial ?? 0) + 1;
    setChosen({ file, sheet: null, problem: '', serial });
    openSheet(RACK_IMPORT);
    let read: Partial<Chosen>;
    try {
      read = { sheet: await backend().previewRackSheet({ rack: workbench.document?.rack, csv: file }) };
    } catch (cause) {
      read = { problem: cause instanceof Error ? cause.message : String(cause) };
    }
    setChosen(current => (current?.file === file ? { ...current, ...read } : current));
  };
  useCsvDrop(file => {
    if (planner) void choose(file);
  });
  const start = () => {
    setChosen(null);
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
        open={workbench.project.case}
        sheet={chosen?.sheet ?? null}
        problem={chosen?.problem ?? ''}
        proposal={chosen ? freeAmong(rackNameFor(chosen.file.name), versions(planner.workspace)) : ''}
        onFile={file => void choose(file)}
        onStart={async ({ name, inCase, choices }) => {
          if (await planner.importRack(name, inCase, await chosen!.file.text(), choices)) openSheet(null);
        }}
        onClose={() => openSheet(null)}
      />
    ),
  };
}
