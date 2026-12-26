import { backend } from '../../backend';
import { download } from '../../workbench/fileActions';
import { deskName, deskStep, meets, type RackChoice } from '../model/deskArrival';
import { noteFile, restateRack } from '../store/planningClient';
import type { Planner } from '../usePlanner';
import type { PlannerContext } from './context';

type DeskActions = Pick<Planner, 'saveDeskFile' | 'openDesk'>;

/** A desk with its racks, out into a file and in from one. */
export function deskFileActions(context: PlannerContext): DeskActions {
  const { latest, store, workspace, openId, attempt, say, settle, show } = context;
  return {
    saveDeskFile: desk =>
      attempt(async () => {
        await settle(openId);
        const { name, content } = await backend().saveDeskFile({ desk });
        download(name, content);
        say(`The desk is in ${name}`);
      }),
    openDesk: (arrival, choices, takesDesk) =>
      attempt(async () => {
        await settle(openId);
        const { file, members } = arrival,
          name = deskName(arrival, rack => workspace.versions.find(({ id }) => id === rack)?.name);
        /** The racks that came in, and the versions the desk's racks are by now. */
        const came = new Map<string, string>(),
          added = new Map<string, string>(),
          taken: { id: string; name: string; member: string; choice: RackChoice }[] = [];
        for (const { id, found } of members) {
          const { relation, target } = found,
            choice = choices.get(id);
          if (relation === 'new' || choice === 'variation') {
            const version = await store.receive(file, relation === 'new' ? 'new' : 'variation', target ?? '', id);
            came.set(id, version.id);
            added.set(version.id, version.name);
          } else if (relation === 'same') await noteFile(file, target!, id);
          else if (choice === 'take')
            taken.push({
              id: target!,
              name: workspace.versions.find(version => version.id === target)?.name ?? found.name,
              member: id,
              choice,
            });
        }
        const step = deskStep(arrival, takesDesk, came, crypto.randomUUID());
        const racks = [];
        for (const { id, name: rack, member } of taken) {
          const project = members.find(item => item.id === member)!.found.taken!;
          racks.push({ id, name: rack, change: () => project, arrived: await noteFile(file, id, member) });
        }
        if (step.ops.length || racks.length) {
          const done = await latest.current.changeTogether({
            ...step,
            title: `${meets(arrival) ? 'Took' : 'Opened'} ${name} from the file`,
            racks,
          });
          if (!done) {
            for (const { id, arrived } of racks) await restateRack(id, arrived, false);
            return false;
          }
        }
        const first = step.members[0]!,
          listed = workspace.versions.find(version => version.id === first);
        await show({ id: first, name: added.get(first) ?? listed!.name, createdAt: '' });
        latest.current.camera({ to: 'desk' });
        say(`${name} is here`, step.ops.length || racks.length ? () => latest.current.undo() : undefined);
        return true;
      }),
  };
}
