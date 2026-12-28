/** Reads all that a file with a desk holds, and what of one's own it touches. */
import { askGear } from '../../client/gear';
import { pageDesks } from '../../client/store/pageDesks';
import { pageRackList } from '../../client/store/pageRackList';
import type { Desk, DeskEnd, FileContent, Gear, Project } from '../../generated/contracts';
import { lostCables } from '../../model/desk/arrival';
import { endName } from '../../model/desk/cables';
import { deskInSight } from '../../model/desk/inSight';
import { sameContent } from '../../model/preserveProjectReferences';
import { asks, racksOfTwin, type DeskArrival } from '../model/deskArrival';
import { loadVersionNow, readFile } from './planningClient';

export const gearById = async (): Promise<ReadonlyMap<string, Gear>> =>
  new Map((await askGear()).map(device => [device.id, device]));

/** One's own desks as they are seen: a deleted rack is in no file, and what a file brings leaves its place alone. */
async function desksInSight(): Promise<Desk[]> {
  const [{ desks }, deleted] = await Promise.all([pageDesks.desksNow(), pageRackList.deletedRacks()]);
  return desks.map(({ desk }) => deskInSight(desk, deleted));
}

export async function readDeskFile(file: File, found: FileContent): Promise<DeskArrival> {
  const members = await Promise.all(
    (found.members ?? []).map(async ({ id }) => {
      const member = { id, found: await readFile(file, '', id) };
      return asks(member) ? { ...member, seen: await loadVersionNow(member.found.target!) } : member;
    }),
  );
  const [desks, gear] = await Promise.all([desksInSight(), gearById()]);
  return { file, desk: found.desk!, members, desks, gear };
}

/** The first rack of a desk that is here just as this file would bring it, though nothing says that it came from there. */
export async function twinOf(
  { file, desk, desks }: DeskArrival,
  isHere: (rack: string) => boolean,
): Promise<string | null> {
  for (const mine of desks) {
    const racks = racksOfTwin(desk, mine);
    if (!racks || ![...racks.values()].every(isHere)) continue;
    const same = await Promise.all(
      [...racks].map(async ([theirs, own]) => {
        const [{ taken }, now] = await Promise.all([readFile(file, own, theirs), loadVersionNow(own)]);
        return sameContent(taken!, now);
      }),
    );
    if (same.every(Boolean)) return [...racks.values()][0]!;
  }
  return null;
}

/**
 * The names of the cables that lose their jack if this rack is made what the file has: cables of the desk it stands on,
 * named by the jacks they have now.
 */
export async function lostOnDesk(rack: string, seen: Project, next: Project): Promise<string[]> {
  const [desks, gear] = await Promise.all([desksInSight(), gearById()]);
  const desk = desks.find(item => item.things.some(thing => thing.rack === rack));
  if (!desk) return [];
  const others = await Promise.all(
    desk.things.flatMap(thing =>
      thing.rack && thing.rack !== rack
        ? [loadVersionNow(thing.rack).then(project => [thing.rack!, project] as const)]
        : [],
    ),
  );
  const projects = new Map([...others, [rack, seen] as const]),
    parts = { things: desk.things, project: (id: string) => projects.get(id), gear: (id: string) => gear.get(id) };
  const name = (end: DeskEnd) => endName(parts, end);
  return lostCables(desk.cables, parts, rack, next).map(({ from, to }) => `${name(from)} → ${name(to)}`);
}
