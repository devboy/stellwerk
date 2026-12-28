/** What the planners look up in a snapshot: the things of the desk, the racks on it, and where a module or cable is. */
import type { Connection, DeskCable, DeskEnd, Project, Thing } from '../../generated/contracts.ts';
import { taggedTogether } from '../desk/cableTags.ts';
import type { DeskParts } from '../desk/cables.ts';
import { lieLoose, partsOf, present, standingOf, type Standing } from '../desk/layout.ts';
import { deskOfOne } from '../desk/ownDesk.ts';
import { indexProject } from '../projectIndex.ts';
import { amongTags, type Tag } from '../tags.ts';
import type { Snapshot } from './plan.ts';

/** The rack at hand stands on every desk, also before there is one. */
export const deskThings = ({ desk, rack }: Snapshot): readonly Thing[] =>
  desk.things.some(thing => thing.rack === rack) ? desk.things : [...deskOfOne(rack).things, ...desk.things];

export const deskParts = (snapshot: Snapshot): DeskParts =>
  partsOf(deskThings(snapshot), snapshot.racks, snapshot.gear);

export const standing = (snapshot: Snapshot): Standing[] =>
  lieLoose(
    standingOf(
      present(deskThings(snapshot), snapshot.rack, snapshot.deleted),
      snapshot.gear,
      snapshot.footprints,
      snapshot.nameOf,
    ),
  );

export type OpenRack = { id: string; thing: string; project: Project };

/** The open racks that are there to see, the one at hand first. */
export function openRacks(snapshot: Snapshot): OpenRack[] {
  return present(deskThings(snapshot), snapshot.rack, snapshot.deleted)
    .flatMap(({ id: thing, rack }) => {
      const project = rack ? snapshot.racks.get(rack) : undefined;
      return project ? [{ id: rack!, thing, project }] : [];
    })
    .sort((a, b) => Number(b.id === snapshot.rack) - Number(a.id === snapshot.rack));
}

/** The tags of every open rack and of the desk as one list: those of one name are one tag. */
export function allTags(snapshot: Snapshot): Tag[] {
  const [atHand, ...others] = openRacks(snapshot);
  return others.reduce(
    (all, { project }) => amongTags(all, project.patch.paths),
    taggedTogether(atHand!.project, snapshot.desk).patch.paths,
  );
}

export const rackOfModule = (snapshot: Snapshot, instanceId: string): OpenRack | undefined =>
  openRacks(snapshot).find(({ project }) => indexProject(project).instances.has(instanceId));

export type FoundCable = { on: 'desk'; cable: DeskCable } | { on: 'rack'; rack: OpenRack; cable: Connection };

export function findCable(snapshot: Snapshot, id: string): FoundCable | undefined {
  const [atHand, ...others] = openRacks(snapshot);
  const inRack = (rack: OpenRack | undefined): FoundCable | undefined => {
    const cable = rack?.project.patch.connections.find(item => item.id === id);
    return cable && { on: 'rack', rack: rack!, cable };
  };
  const between = snapshot.desk.cables.find(item => item.id === id);
  return (
    inRack(atHand) ?? (between ? { on: 'desk', cable: between } : others.map(inRack).find(found => found !== undefined))
  );
}

/** A jack of a rack as the desk knows it. */
export const deskEnd = (thing: string, { instanceId, portId }: Connection['from']): DeskEnd => ({
  thing,
  instance: instanceId,
  port: portId,
});
