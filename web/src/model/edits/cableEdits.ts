/** Removing, colouring and tagging cables, of the racks and of the desk in one step. */
import type { DeskCable, DeskOp, Project } from '../../generated/contracts.ts';
import { recolorCables, removeCables } from '../commands.ts';
import { counted } from '../counted.ts';
import { tagsOfDesk, tagStep, taggedTogether, type TagEdit } from '../desk/cableTags.ts';
import { NAME_LENGTH } from '../limits.ts';
import { NOTHING_PATCHED, type Patched } from '../patched.ts';
import { assignTag, findTag, sameName, tagCables } from '../tags.ts';
import { colorRefusal } from './colors.ts';
import { allTags, findCable, openRacks, type OpenRack } from './desk.ts';
import type { ParamsOf, Refusal } from './list.ts';
import type { Planned, Snapshot } from './plan.ts';
import { noCable, refuse } from './words.ts';

type Chosen = { desk: DeskCable[]; racks: { rack: OpenRack; ids: string[] }[] };

function chosen(snapshot: Snapshot, cables: readonly string[]): Chosen | Refusal {
  const desk: DeskCable[] = [],
    racks = new Map<string, Chosen['racks'][number]>();
  for (const id of new Set(cables)) {
    const found = findCable(snapshot, id);
    if (!found) return noCable(id);
    if (found.on === 'desk') desk.push(found.cable);
    else {
      let held = racks.get(found.rack.id);
      if (!held) racks.set(found.rack.id, (held = { rack: found.rack, ids: [] }));
      held.ids.push(id);
    }
  }
  return { desk, racks: [...racks.values()] };
}

/** The racks that become another by this. */
const changed = (
  racks: Chosen['racks'],
  change: (project: Project, ids: readonly string[]) => Project,
): Map<string, Project> =>
  new Map(
    racks.flatMap(({ rack, ids }) => {
      const next = change(rack.project, ids);
      return next === rack.project ? [] : [[rack.id, next] as const];
    }),
  );

export function unplugCables({ cables }: ParamsOf<'unplug_cable'>, snapshot: Snapshot): Planned | Refusal {
  const found = chosen(snapshot, cables);
  if ('refused' in found) return found;
  const count = new Set(cables).size;
  return {
    racks: changed(found.racks, removeCables),
    ops: found.desk.map(({ id }) => ({ disconnect: { cable: id } })),
    ...(found.desk.length && {
      title: count === 1 ? 'Removed the cable' : `Removed ${counted(count, 'cable')}`,
    }),
  };
}

export function colorCables({ cables, color }: ParamsOf<'color_cable'>, snapshot: Snapshot): Planned | Refusal {
  const badColor = colorRefusal(color);
  if (badColor) return badColor;
  const found = chosen(snapshot, cables);
  if ('refused' in found) return found;
  const styled: DeskOp[] = found.desk
    .filter(cable => cable.color !== color)
    // A style sets both, so the note is said again.
    .map(({ id, annotation }) => ({ style: { cable: id, color, annotation } }));
  const racks = changed(found.racks, (project, ids) => recolorCables(project, ids, color)),
    count =
      styled.length +
      found.racks.reduce(
        (sum, { rack, ids }) =>
          sum + rack.project.patch.connections.filter(item => ids.includes(item.id) && item.color !== color).length,
        0,
      );
  return {
    racks,
    ops: styled,
    ...(styled.length && {
      title: count === 1 ? 'Coloured the cable' : `Changed the colour of ${counted(count, 'cable')}`,
    }),
  };
}

/** The rack whose tags are read and changed as one with the desk's: the one at hand, if it is concerned. */
function tagRack({ desk, racks }: Chosen, snapshot: Snapshot): OpenRack | undefined {
  const held = racks.find(({ rack }) => rack.id === snapshot.rack) ?? (desk.length ? undefined : racks[0]);
  return held?.rack ?? openRacks(snapshot)[0];
}

/** One change of tags on cables of any rack and of the desk. */
function retagged(
  found: Chosen,
  snapshot: Snapshot,
  edit: <P extends Patched>(project: P, ids: readonly string[]) => P,
): Planned {
  const home = tagRack(found, snapshot),
    others = found.racks.filter(({ rack }) => rack.id !== home?.id),
    ids = [
      ...found.racks.flatMap(({ rack, ids }) => (rack.id === home?.id ? ids : [])),
      ...found.desk.map(({ id }) => id),
    ],
    onHome: TagEdit = tagged => edit(tagged, ids),
    step = tagStep(home?.project ?? null, snapshot.desk, onHome),
    racks = changed(others, edit);
  if (home && step.rack) racks.set(home.id, step.rack(home.project));
  return { racks, ops: step.ops, ...(step.ops.length && { title: step.title }) };
}

export function tagCable({ cables, tags }: ParamsOf<'tag_cable'>, snapshot: Snapshot): Planned | Refusal {
  const found = chosen(snapshot, cables);
  if ('refused' in found) return found;
  if (tags.some(name => name.trim().length > NAME_LENGTH))
    return refuse(`A tag's name has at most ${NAME_LENGTH} characters`);
  return retagged(found, snapshot, (project, ids) => tagCables(project, ids, tags));
}

export function untagCable({ cables, tag }: ParamsOf<'untag_cable'>, snapshot: Snapshot): Planned | Refusal {
  const found = chosen(snapshot, cables);
  if ('refused' in found) return found;
  const home = tagRack(found, snapshot),
    lists = [
      taggedTogether(home?.project ?? NOTHING_PATCHED, snapshot.desk),
      ...found.racks.map(({ rack }) => rack.project),
    ].map(project => project.patch.paths),
    // A tag of the desk that the rack has too goes by the rack's id in the one list, and may still be asked for by its own.
    named =
      [...lists, tagsOfDesk(snapshot.desk), allTags(snapshot)].flat().find(({ id }) => id === tag) ??
      lists.flat().find(({ label }) => sameName(label, tag));
  if (!named) return refuse(`There is no tag "${tag}"`, 'unchanged');
  return retagged(found, snapshot, (project, ids) =>
    assignTag(project, findTag(project, named.label)?.id ?? '', ids, false),
  );
}
