import { positionWords } from './knobPosition.ts';
import type { Connection } from '../generated/contracts.ts';
import type { Patched, Placed } from './patched.ts';
import { endpointInfo, unusualCable } from './commands.ts';
import { joinedOutputs } from './stacks.ts';
import { caseWords, sameCase } from './caseChange.ts';
import { indexProject } from './projectIndex.ts';
import type { Tag } from './tags.ts';
import { cableWords } from './names.ts';
import { spotName } from './place.ts';
import { counted } from './counted.ts';

/** The history calls things by their catalogue names. */
const cableName = (project: Patched, cable: Connection) =>
  cableWords(
    {
      module: id => indexProject(project).definitionOf(id)?.model ?? id,
      jack: endpoint => endpointInfo(project, endpoint).port?.label ?? endpoint.portId,
    },
    cable,
  );

function describeCables(before: Patched, after: Patched): string | null {
  const known = new Map(before.patch.connections.map(cable => [cable.id, cable]));
  const kept = new Set(after.patch.connections.map(cable => cable.id));
  const added = after.patch.connections.filter(cable => !known.has(cable.id));
  const removed = before.patch.connections.filter(cable => !kept.has(cable.id));
  const moved = after.patch.connections.filter(cable => {
    const old = known.get(cable.id);
    return old && JSON.stringify([old.from, old.to]) !== JSON.stringify([cable.from, cable.to]);
  });
  const warned = (cable: Connection) => {
    const warning =
      joinedOutputs(after)(cable.from) && !joinedOutputs(before)(cable.from) && !joinedOutputs(before)(cable.to)
        ? 'two outputs are joined here'
        : unusualCable(after, cable);
    return warning ? ` · ${warning}` : '';
  };
  if (added.length === 1) return `Added cable ${cableName(after, added[0]!)}${warned(added[0]!)}`;
  if (removed.length === 1) return `Removed cable ${cableName(before, removed[0]!)}`;
  if (removed.length && !added.length && !moved.length) return `Removed ${counted(removed.length, 'cable')}`;
  if (moved.length === 1) return `Moved cable, now ${cableName(after, moved[0]!)}${warned(moved[0]!)}`;
  if (added.length || removed.length || moved.length)
    return `Changed ${counted([...added, ...removed, ...moved].length, 'cable')}`;
  return null;
}

function describeModules(before: Placed, after: Placed, lead: ReadonlySet<string>): string | null {
  const old = indexProject(before),
    now = indexProject(after);
  const model = (id: string) => (now.definitionOf(id) ?? old.definitionOf(id))?.model ?? 'module';
  const named = (ids: readonly string[]) => (ids.length === 1 ? model(ids[0]!) : counted(ids.length, 'module'));
  const ids = after.instances.map(({ id }) => id);

  const removed = before.instances.filter(({ id }) => !now.instances.has(id));
  if (removed.length) {
    const cables = before.patch.connections.length - after.patch.connections.length;
    const its = removed.length === 1 ? 'its' : 'their';
    return `Removed ${named(removed.map(({ id }) => id))}${cables > 0 ? ` and ${its} ${counted(cables, 'cable')}` : ''}`;
  }
  const added = ids.filter(id => !old.instances.has(id));
  if (added.length) {
    const place = added.length === 1 ? now.placements.get(added[0]!) : undefined;
    return `Added ${named(added)} ${place ? `at ${spotName(now.rows.get(place.rowId), place)}` : added.some(id => now.placements.has(id)) ? 'to the rack' : 'to the desk'}`;
  }
  const moved = ids.filter(id => {
    const from = old.placements.get(id),
      to = now.placements.get(id);
    return to && (from?.rowId !== to.rowId || from.xHp !== to.xHp);
  });
  if (moved.length) {
    const led = moved.filter(id => lead.has(id)),
      main = led.length ? led : moved,
      others = moved.filter(id => !main.includes(id));
    const place = now.placements.get(main[0]!)!;
    const where = main.length === 1 ? ` to ${spotName(now.rows.get(place.rowId), place)}` : '';
    return `Moved ${named(main)}${where}${others.length ? ` · shifted ${counted(others.length, 'neighbor')}` : ''}`;
  }
  const parked = ids.filter(id => old.placements.has(id) && !now.placements.has(id));
  if (parked.length) return `Moved ${named(parked)} to the desk`;
  const changed = (read: (project: typeof now, id: string) => unknown) =>
    ids.filter(id => read(old, id) !== read(now, id));
  const refaced = changed(({ instances }, id) => instances.get(id)?.variant);
  if (refaced.length) return `Changed the panel of ${named(refaced)} to ${now.definitionOf(refaced[0]!)?.variant}`;
  const rotated = changed(({ instances }, id) => instances.get(id)?.rotationDeg ?? 0);
  if (rotated.length) return `Rotated ${named(rotated)}`;
  const locked = changed(({ instances }, id) => !!instances.get(id)?.locked);
  if (locked.length) return `${now.instances.get(locked[0]!)?.locked ? 'Locked' : 'Unlocked'} ${named(locked)}`;
  const noted = changed(({ instances }, id) => instances.get(id)?.notes);
  if (noted.length) return `${now.instances.get(noted[0]!)?.notes ? 'Changed' : 'Cleared'} the note on ${named(noted)}`;
  const menu = changed(({ instances }, id) => JSON.stringify(instances.get(id)?.settings));
  if (menu.length) return `Changed the menu notes of ${named(menu)}`;
  const set = changed(({ instances }, id) => JSON.stringify(instances.get(id)?.values));
  if (set.length !== 1) return set.length ? `Changed settings of ${named(set)}` : null;
  const values = now.instances.get(set[0]!)!.values,
    previous = old.instances.get(set[0]!)!.values;
  const control = now.definitionOf(set[0]!)?.controls.find(({ id }) => values[id] !== previous[id]);
  if (!control) return `Changed settings of ${named(set)}`;
  return values[control.id] === undefined
    ? `Cleared ${named(set)} ${control.label}`
    : `Set ${named(set)} ${control.label} to ${positionWords(control, values[control.id]) ?? values[control.id]}`;
}

function describeTags(before: Patched, after: Patched): string | null {
  const old = new Map(before.patch.paths.map(tag => [tag.id, tag])),
    kept = new Set(after.patch.paths.map(({ id }) => id));
  const removed = before.patch.paths.find(({ id }) => !kept.has(id));
  if (removed) return `Removed tag ${removed.label}`;
  const differs = (read: (tag: Tag) => unknown) =>
    after.patch.paths.find(tag => old.has(tag.id) && read(tag) !== read(old.get(tag.id)!));
  const renamed = differs(({ label }) => label);
  if (renamed) return `Renamed tag ${old.get(renamed.id)!.label} to ${renamed.label}`;
  const recolored = differs(({ color }) => color);
  if (recolored) return `Changed the colour of tag ${recolored.label}`;
  const noted = differs(({ annotation }) => annotation);
  if (noted) return `Changed the note on tag ${noted.label}`;
  /** The tags that some cables got, or lost, and which cables those are. */
  const moved = (from: readonly Tag[], to: readonly Tag[]) => {
    const had = new Map(from.map(tag => [tag.id, tag.connectionIds]));
    const tags = to.flatMap(tag => {
      const cables = tag.connectionIds.filter(id => !had.get(tag.id)?.includes(id));
      return cables.length ? [{ label: tag.label, cables }] : [];
    });
    return tags.length
      ? {
          names: tags.map(({ label }) => label).join(', '),
          cables: counted(new Set(tags.flatMap(({ cables }) => cables)).size, 'cable'),
        }
      : null;
  };
  const tagged = moved(before.patch.paths, after.patch.paths),
    untagged = moved(after.patch.paths, before.patch.paths);
  if (tagged) return `Tagged ${tagged.cables} ${tagged.names}`;
  if (untagged) return `Took ${untagged.names} off ${untagged.cables}`;
  const added = after.patch.paths.find(({ id }) => !old.has(id));
  return added ? `Added tag ${added.label}` : null;
}

function describeCableDetails(before: Patched, after: Patched): string | null {
  const old = new Map(before.patch.connections.map(cable => [cable.id, cable]));
  const differs = (read: (cable: Connection) => unknown) =>
    after.patch.connections.find(cable => old.has(cable.id) && read(cable) !== read(old.get(cable.id)!));
  const recolored = after.patch.connections.filter(
    cable => old.has(cable.id) && cable.color !== old.get(cable.id)!.color,
  );
  if (recolored.length)
    return recolored.length === 1
      ? `Changed the colour of cable ${cableName(after, recolored[0]!)}`
      : `Changed the colour of ${counted(recolored.length, 'cable')}`;
  const noted = differs(({ annotation }) => annotation);
  if (noted) return `${noted.annotation ? 'Changed' : 'Cleared'} the note on cable ${cableName(after, noted)}`;
  return after.patch.connections.some((cable, index) => cable.id !== before.patch.connections[index]?.id)
    ? 'Changed the order of stacked cables'
    : null;
}

/**
 * Names a change to the case, the rack or the patch, or returns null if it touched none of them. `lead` are the modules the user acted
 * on, as opposed to those that only made room.
 */
export function describeChange(before: Placed, after: Placed, lead: ReadonlySet<string> = new Set()): string | null {
  // A new case takes modules to the desk with it, so it is what names the change.
  if (before.case && after.case && !sameCase(before.case, after.case)) return caseWords(after.case);
  const removedModule = after.instances.length < before.instances.length;
  return (
    (removedModule ? null : describeCables(before, after)) ??
    describeModules(before, after, lead) ??
    describeTags(before, after) ??
    describeCableDetails(before, after)
  );
}
