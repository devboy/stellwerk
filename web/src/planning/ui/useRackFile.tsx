import { useRef } from 'react';
import { BackendError } from '../../backend/errors';
import type { FileContent, RackVersion } from '../../generated/contracts';
import type { Action, Feature, Workbench } from '../../workbench/api';
import { isKnown, needsAsking } from '../model/deskArrival';
import { versions } from '../model/workspace';
import { readDeskFile } from '../store/deskFile';
import { readFile } from '../store/planningClient';
import type { Planner } from '../usePlanner';
import { useDeskFileSheet } from './useDeskFileSheet';
import { useNewerSheet } from './useNewerSheet';

/** The rack a new one was made from, as far as their names tell: "Low End" for "Low End 2". */
const namesake = (all: readonly RackVersion[], added: RackVersion) =>
  all.find(
    ({ id, name }) =>
      id !== added.id && added.name.startsWith(`${name} `) && /^\d+$/.test(added.name.slice(name.length + 1)),
  );

/**
 * One rack as a file for somebody else, and racks that come in one: a .stellwerk file, a project file or a list from
 * ModularGrid. A rack that is here already is shown beside the file's before anything changes.
 */
export function useRackFile(workbench: Workbench, planner: Planner | null, importSheet: (file: File) => unknown) {
  const newer = useNewerSheet(workbench, planner),
    desks = useDeskFileSheet(workbench, planner),
    latest = useRef({ workbench, planner });
  latest.current = { workbench, planner };

  const problem = (cause: unknown) =>
    latest.current.workbench.notify({
      text: cause instanceof BackendError || cause instanceof Error ? cause.message : String(cause),
      tone: 'problem',
    });

  /** A project file doesn't say which rack it is, so the user may, once. */
  const addProject = async (file: File) => {
    const added = await latest.current.planner!.addFile(file);
    const known = added && namesake(versions(latest.current.planner!.workspace), added);
    if (!known) return;
    latest.current.workbench.notify({
      text: `${added.name} is in your racks`,
      action: {
        label: `This is a newer ${known.name}`,
        run: () =>
          void readFile(file, known.id)
            .then(found => newer.ask(file, found, added.id))
            .catch(problem),
      },
    });
  };

  /** What is done with a zip, by what it says it is. False leaves it to another feature. */
  const byKind: Record<FileContent['kind'], (file: File, found: FileContent) => Promise<boolean>> = {
    rack: async (file, found) => {
      const { planner } = latest.current;
      if (found.relation === 'new') await planner!.receiveFile(file, 'new', '');
      else if (found.relation === 'same') await planner!.showKnown(file, found.target!);
      else await newer.ask(file, found);
      return true;
    },
    everything: async () => false,
    desk: async (file, found) => {
      const arrival = await readDeskFile(file, found);
      const { planner } = latest.current;
      if (needsAsking(arrival)) await desks.ask(arrival, found.savedAt);
      else if (isKnown(arrival))
        latest.current.workbench.notify({ text: `You have this desk already, as it is in ${file.name}` });
      else await planner!.openDesk(arrival, found.name || file.name, new Map(), true);
      return true;
    },
  };

  const opens: Feature['opens'] = async file => {
    const { planner, workbench } = latest.current;
    if (!planner) return false;
    workbench.putBack();
    if (/\.(csv|txt)$/i.test(file.name)) importSheet(file);
    else if (/\.(ya?ml|json)$/i.test(file.name)) {
      workbench.openSheet(null);
      await addProject(file);
    } else if (/\.(stellwerk|zip)$/i.test(file.name)) {
      try {
        const found = await readFile(file);
        return await byKind[found.kind](file, found);
      } catch (cause) {
        problem(cause);
      }
    } else return false;
    return true;
  };

  const actions: Action[] = [
    {
      id: 'files.saveRack',
      title: 'Save this rack to a file',
      words: 'send share hand over export stellwerk download',
      group: 'Plan',
      run: () => void planner!.saveRackFile(),
    },
    ...(workbench.desk
      ? [
          {
            id: 'files.saveDesk',
            title: 'Save this desk to a file',
            words: 'send share hand over export stellwerk download',
            group: 'Plan',
            run: () => void planner!.saveDeskFile(workbench.desk!.id),
          } satisfies Action,
        ]
      : []),
  ];
  return { actions: planner ? [...actions, ...newer.actions] : [], opens, sheet: newer.sheet ?? desks.sheet };
}
