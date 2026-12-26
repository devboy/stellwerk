/**
 * What the list of versions means to a musician: racks, and under each the variations of it. A variation is a copy of a
 * rack or of another of its variations.
 */
import type { PlanningWorkspace, RackVersion } from '../../generated/contracts.ts';
import { freeAmong, versions } from './workspace.ts';

export type RackFamily = { rack: RackVersion; variations: RackVersion[] };

/** The rack this is a variation of, or itself. A variation whose rack is deleted stands for itself. */
export function rackOf({ versions: all }: PlanningWorkspace, version: RackVersion): RackVersion {
  const byId = new Map(all.map(item => [item.id, item]));
  let rack = version;
  for (let from = byId.get(version.fromId ?? ''); from; from = byId.get(from.fromId ?? ''))
    if (!from.deletedAt) rack = from;
  return rack;
}

/** What opens in the place of a deleted one: the rack it was a variation of, or else the first rack. */
export function instead(workspace: PlanningWorkspace, deleted: RackVersion): RackVersion {
  const rack = rackOf(workspace, deleted);
  return rack === deleted ? rackFamilies(workspace)[0]!.rack : rack;
}

/** Every rack with its variations, in the order they were made. */
export function rackFamilies(workspace: PlanningWorkspace): RackFamily[] {
  const living = versions(workspace).map(version => ({ version, rack: rackOf(workspace, version) }));
  return living
    .filter(({ version, rack }) => rack === version)
    .map(({ rack }) => ({
      rack,
      variations: living.filter(item => item.rack === rack && item.version !== rack).map(({ version }) => version),
    }));
}

/** What goes when this is deleted: a variation alone, a rack with its variations. */
export function goesWith(workspace: PlanningWorkspace, id: string): RackVersion[] {
  const family = rackFamilies(workspace).find(({ rack }) => rack.id === id);
  return family ? [family.rack, ...family.variations] : versions(workspace).filter(version => version.id === id);
}

/** Whether a rack is left without it. */
export const canDelete = (workspace: PlanningWorkspace, id: string) =>
  goesWith(workspace, id).length < versions(workspace).length &&
  rackFamilies(workspace).some(({ rack }) => rack.id !== id);

/** The rack to open in the place of those that go: the one the deleted variation is of, or else the rack beside it. */
export function besideDeleted(workspace: PlanningWorkspace, id: string): RackVersion {
  const families = rackFamilies(workspace),
    at = families.findIndex(({ rack, variations }) => rack.id === id || variations.some(item => item.id === id)),
    family = families[at]!;
  return family.rack.id !== id ? family.rack : (families[at - 1] ?? families[at + 1]!).rack;
}

/** What was deleted together, the latest last. Each group is named by the rack in it, the others went with it. */
export function deletedGroups(workspace: PlanningWorkspace): RackFamily[] {
  const groups = new Map<string, RackVersion[]>();
  for (const version of workspace.versions)
    if (version.deletedAt) groups.set(version.deletedAt, [...(groups.get(version.deletedAt) ?? []), version]);
  return [...groups]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, group]) => {
      const rack = group.find(({ fromId }) => !group.some(({ id }) => id === fromId)) ?? group[0]!;
      return { rack, variations: group.filter(version => version !== rack) };
    });
}

/** "Night Shift 2" for a copy of "Night Shift", and "Night Shift 3" for a copy of that one. */
export function duplicateName(name: string, others: readonly { name: string }[]): string {
  const stem = /^(.*\S) \d+$/.exec(name)?.[1];
  return freeAmong(stem && others.some(other => other.name === stem) ? stem : name, others);
}
