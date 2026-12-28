/** A desk with its racks as it came in a file, what is chosen about it, and what that amounts to here. */
import type { Desk, DeskOp, FileContent, Gear, Project } from '../../generated/contracts.ts';
import { asHere, deskDifferences, deskOps, meetingDesk, type DeskDifference } from '../../model/desk/arrival.ts';
import { deskTitle, devicesOn } from '../../model/desk/deskTitle.ts';
import { emptyDesk } from '../../model/desk/ownDesk.ts';

/** What becomes of one rack of the file: the file's takes one's own place, or stands beside it, or stays out. */
export type RackChoice = 'take' | 'variation' | 'keep';

/** One rack of the file: what was found out about it, and, where one's own differs, how that stands now. */
export type Member = { id: string; found: FileContent; seen?: Project };

export type DeskArrival = {
  file: File;
  /** Theirs, as it is in the file. */
  desk: Desk;
  members: readonly Member[];
  /** One's own desks and the gear there is, to hold theirs against and to name what is on them. */
  desks: readonly Desk[];
  gear: ReadonlyMap<string, Gear>;
};

/** Whether one's own rack and the file's differ, so that there is something to choose. */
export const asks = ({ found }: Member) =>
  found.relation === 'further' || found.relation === 'older' || found.relation === 'both';

/** What is offered first: what takes nothing of one's own away unseen. A locked rack can't be taken over at all. */
export function proposed({ found }: Member, locked: boolean): RackChoice {
  if (found.relation === 'further') return locked ? 'variation' : 'take';
  return found.relation === 'both' ? 'variation' : 'keep';
}

/** A rack that is not here yet goes by this until it has come in. */
export const unread = (member: string) => `file:${member}`;

/** What the desk of the file is called, with its racks under the names they have here. */
export const deskName = ({ desk, gear, members }: DeskArrival, here: (rack: string) => string | undefined) =>
  deskTitle({
    name: desk.name,
    racks: members.map(({ found }) => (found.target && here(found.target)) || found.name),
    devices: devicesOn(desk, gear),
  });

/** Which of one's desks theirs is about, or null if it comes as a desk of its own. */
export const meets = ({ desks, members }: DeskArrival) =>
  meetingDesk(desks, new Set(members.flatMap(({ found }) => found.target ?? [])));

/**
 * Theirs as it would stand here. `came` are the racks that have come in from the file by now. On one's own desk a rack
 * that was here stays itself; a new desk shows their state, also where that came in as a variation.
 */
export function deskHere(
  arrival: DeskArrival,
  came: ReadonlyMap<string, string> = new Map(),
  id = 'theirs',
): { mine: Desk | null; next: Desk } {
  const mine = meets(arrival);
  const rackHere = (theirs: string) => {
    const { found } = arrival.members.find(member => member.id === theirs)!,
      own = found.target;
    return (mine ? (own ?? came.get(theirs)) : (came.get(theirs) ?? own)) ?? unread(theirs);
  };
  return { mine, next: asHere(arrival.desk, mine, id, rackHere) };
}

/** What taking their desk changes on one's own; none for a desk that comes as a new one. */
export function onOwnDesk(arrival: DeskArrival): DeskDifference[] {
  const { mine, next } = deskHere(arrival);
  return mine ? deskDifferences(mine, next) : [];
}

/** The changes of the desk for what was chosen, and the desk they are made on. */
export function deskStep(arrival: DeskArrival, takesDesk: boolean, came: ReadonlyMap<string, string>, id: string) {
  const { mine, next } = deskHere(arrival, came, id),
    before = mine ?? emptyDesk(id);
  const ops: DeskOp[] = takesDesk || !mine ? deskOps(before, next) : [];
  return { desk: before.id, ops, members: next.things.flatMap(thing => thing.rack ?? []) };
}

/** Whether opening it would change anything of one's own, which is then shown first. */
export const needsAsking = (arrival: DeskArrival) => arrival.members.some(asks) || onOwnDesk(arrival).length > 0;

/** Whether nothing at all of it is new here. */
export const isKnown = (arrival: DeskArrival) =>
  arrival.members.every(({ found }) => found.relation === 'same') && !!meets(arrival) && !onOwnDesk(arrival).length;

/**
 * The racks of one's own desk that stand where the file's do, by theirs, if that desk is still as it would come from the
 * file. Whether the racks are, too, is not seen from here.
 */
export function racksOfTwin(theirs: Desk, mine: Desk): ReadonlyMap<string, string> | null {
  const ownRack = new Map(mine.things.map(({ id, rack }) => [id, rack])),
    here = new Map<string, string>();
  for (const { id, rack } of theirs.things) {
    if (!rack) continue;
    const own = ownRack.get(id);
    if (!own) return null;
    here.set(rack, own);
  }
  const asTheirs = asHere(theirs, mine, mine.id, rack => here.get(rack)!);
  return deskOps(mine, asTheirs).length ? null : here;
}
