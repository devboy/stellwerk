import { messageOf } from '../../loading/parts.ts';
import { useRef } from 'react';
import { BackendError } from '../../backend/errors';
import type { RackVersion } from '../../generated/contracts';
import type { Feature, Saving, Workbench } from '../../workbench/api';
import { isKnown, needsAsking } from '../model/deskArrival';
import { versions } from '../model/workspace';
import { readDeskFile, twinOf } from '../store/deskFile';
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
      text: messageOf(cause),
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

  const openRack = async (file: File) => {
    const found = await readFile(file),
      { planner } = latest.current;
    if (found.relation === 'new') await planner!.receiveFile(file, 'new', '');
    else if (found.relation === 'same') await planner!.showKnown(file, found.target!);
    else await newer.ask(file, found);
  };
  const openDesk = async (file: File) => {
    const found = await readFile(file),
      arrival = await readDeskFile(file, found),
      { planner } = latest.current;
    if (needsAsking(arrival)) await desks.ask(arrival, found.savedAt);
    else if (isKnown(arrival))
      latest.current.workbench.notify({ text: `You have this desk already, as it is in ${file.name}` });
    else await planner!.openDesk(arrival, new Map(), true);
  };

  const opensExample = async (file: File, title: string) => {
    const found = await readFile(file);
    // One without a desk is a rack like any other.
    if (!found.desk) return openRack(file);
    const arrival = await readDeskFile(file, found),
      { planner } = latest.current;
    const known = new Set(versions(planner!.workspace).map(({ id }) => id)),
      twin = await twinOf(arrival, id => known.has(id));
    if (!twin) return planner!.addExample(arrival, title);
    if (await planner!.showKnown(file, twin)) latest.current.workbench.camera({ to: 'desk' });
  };

  const opens: Feature['opens'] = planner
    ? { rack: openRack, desk: openDesk, project: addProject, modulargrid: importSheet }
    : {};
  const open = workbench.desk,
    rackName = planner?.open?.name;
  const saves: readonly Saving[] = planner
    ? [
        ...(rackName === undefined
          ? []
          : [
              {
                id: 'rack' as const,
                title: 'This rack',
                detail: `${rackName}, with its case, cables, knobs and notes.`,
                name: rackName,
                save: (name: string) => planner.saveRackFile(name),
              },
            ]),
        ...(open
          ? [
              {
                id: 'desk' as const,
                title: 'This desk',
                detail: workbench.rack
                  ? 'Its racks and gear, where they stand and how they are cabled.'
                  : 'Its gear, where it stands and how it is cabled.',
                name: workbench.deskName ?? rackName ?? 'desk',
                save: (name: string) => planner.saveDeskFile(open.id, name),
              },
            ]
          : []),
      ]
    : [];
  return {
    opensExample: planner ? opensExample : undefined,
    actions: planner ? newer.actions : [],
    opens,
    saves,
    sheet: newer.sheet ?? desks.sheet,
  };
}
