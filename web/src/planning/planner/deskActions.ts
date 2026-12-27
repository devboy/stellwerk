import { backend } from '../../backend';
import type { Project } from '../../generated/contracts';
import { sameContent } from '../../model/preserveProjectReferences';
import { download } from '../../workbench/fileActions';
import { allOrNothing } from '../model/allOrNothing';
import { deskName, deskStep, meets, type Member, type RackChoice } from '../model/deskArrival';
import { deleteVersions } from '../model/workspace';
import { noteFile, restateRack } from '../store/planningClient';
import type { Planner } from '../usePlanner';
import type { PlannerContext } from './context';

type DeskActions = Pick<Planner, 'saveDeskFile' | 'openDesk'>;

/** A desk with its racks, out into a file and in from one. */
export function deskFileActions(context: PlannerContext): DeskActions {
  const { latest, store, workspace, openId, attempt, say, settle, show } = context;
  return {
    saveDeskFile: (desk, called) =>
      attempt(async () => {
        await settle(openId);
        const name = download(await backend().saveDeskFile({ desk }), called);
        say(`The desk is in ${name}`);
      }),
    openDesk: (arrival, choices, takesDesk) =>
      attempt(async () => {
        await settle(openId);
        const { file, members } = arrival,
          name = deskName(arrival, rack => workspace.versions.find(({ id }) => id === rack)?.name);
        /** The racks that came in, and the versions the desk's racks are by now. */
        const came = new Map<string, string>(),
          added = new Map<string, string>();
        let step = deskStep(arrival, takesDesk, came, ''),
          changes = false;
        const opened = await allOrNothing(async did => {
          const taken: { id: string; name: string; member: Member; choice: RackChoice }[] = [];
          for (const member of members) {
            const { id, found } = member,
              { relation, target } = found,
              choice = choices.get(id);
            if (relation === 'new' || choice === 'variation') {
              const version = await store.receive(file, relation === 'new' ? 'new' : 'variation', target ?? '', id);
              did(() => store.change(current => deleteVersions(current, [version.id])));
              came.set(id, version.id);
              added.set(version.id, version.name);
            } else if (relation === 'same') await noteFile(file, target!, id);
            else if (choice === 'take')
              taken.push({
                id: target!,
                name: workspace.versions.find(version => version.id === target)?.name ?? found.name,
                member,
                choice,
              });
          }
          step = deskStep(arrival, takesDesk, came, crypto.randomUUID());
          const racks = [];
          /** A rack that was edited while the sheet was open: it is not to be written over. */
          let edited = '';
          for (const { id, name: rack, member } of taken) {
            const arrived = await noteFile(file, id, member.id);
            did(() => restateRack(id, arrived, false));
            const change = (current: Project) => {
              if (sameContent(current, member.seen!)) return member.found.taken!;
              edited = rack;
              return current;
            };
            racks.push({ id, name: rack, change, arrived });
          }
          changes = step.ops.length > 0 || racks.length > 0;
          if (!changes) return true;
          const done = await latest.current.changeTogether({
            ...step,
            title: `${meets(arrival) ? 'Took' : 'Opened'} ${name} from the file`,
            racks,
          });
          if (edited) throw new Error(`${edited} has changed meanwhile. Open the file once more.`);
          return done;
        });
        if (!opened) return false;
        const first = step.members[0]!,
          listed = workspace.versions.find(version => version.id === first);
        await show({ id: first, name: added.get(first) ?? listed!.name, createdAt: '' });
        // Seen as it will be after a reload.
        latest.current.camera({ to: 'rack' });
        say(`${name} ${members.length > 1 ? 'are' : 'is'} here`, changes ? () => latest.current.undo() : undefined);
        return true;
      }),
  };
}
