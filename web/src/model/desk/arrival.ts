/**
 * A desk from a file beside one's own: which desk it meets, how it stands here, what differs, and the changes that make
 * one's own the same. It knows nothing of files or views.
 */
import {
  type Desk,
  type DeskCable,
  type DeskEnd,
  type DeskOp,
  type Project,
  type Thing,
} from '../../generated/contracts.ts';
import { portAt, sameEnd, type DeskParts } from './cables.ts';
import { tagsOfDesk } from './cableTags.ts';

/** Of one's desks the one that holds most of the racks theirs are here; theirs meets none if none holds any. */
export function meetingDesk(desks: readonly Desk[], racks: ReadonlySet<string>): Desk | null {
  let best: Desk | null = null,
    most = 0;
  for (const desk of desks) {
    const held = desk.things.filter(thing => thing.rack && racks.has(thing.rack)).length;
    if (held > most) [best, most] = [desk, held];
  }
  return best;
}

/** Which of one's things each of theirs is: a rack by the rack, gear by its name on the desk, or else by its kind. */
function matched(theirs: readonly Thing[], mine: readonly Thing[]): ReadonlyMap<string, string> {
  const found = new Map<string, string>(),
    taken = new Set<string>();
  const match = (fits: (their: Thing, my: Thing) => boolean) => {
    for (const their of theirs) {
      const my = !found.has(their.id) && mine.find(item => !taken.has(item.id) && fits(their, item));
      if (!my) continue;
      found.set(their.id, my.id);
      taken.add(my.id);
    }
  };
  match((their, my) => !!their.rack && their.rack === my.rack);
  match((their, my) => !!their.gear && their.id === my.id && their.gear === my.gear);
  match((their, my) => !!their.gear && their.gear === my.gear);
  return found;
}

/**
 * Their desk as it is to stand here, in the place of `mine` or else as a new one with this id: its racks under the names
 * they have here, and what is on both under one's own ids.
 */
export function asHere(theirs: Desk, mine: Desk | null, id: string, rackHere: (theirs: string) => string): Desk {
  const things = theirs.things.map(thing => (thing.rack ? { ...thing, rack: rackHere(thing.rack) } : thing)),
    ids = matched(things, mine?.things ?? []),
    own = (their: string) => ids.get(their) ?? their;
  const end = (at: DeskEnd) => ({ ...at, thing: own(at.thing) });
  return {
    ...theirs,
    id: mine?.id ?? id,
    things: things.map(thing => ({ ...thing, id: own(thing.id) })),
    cables: theirs.cables.map(cable => ({ ...cable, from: end(cable.from), to: end(cable.to) })),
    // A desk without a name, or one that says nothing about the studio, leaves one's own as it is.
    name: theirs.name ?? mine?.name,
    studio: theirs.studio ?? mine?.studio,
    holder: theirs.holder ?? mine?.holder,
  };
}

const sameValues = (a: Thing['values'] = {}, b: Thing['values'] = {}) =>
  Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([key, value]) => b[key] === value);
const sameSpot = (a: Thing, b: Thing) => a.place.x === b.place.x && a.place.z === b.place.z;
const sameWay = (a: DeskCable, b: DeskCable) => sameEnd(a.from, b.from) && sameEnd(a.to, b.to);
/** What differs between two states of a desk, thing by thing and cable by cable. */
export type DeskDifference =
  | { kind: 'added'; thing: Thing }
  | { kind: 'gone'; thing: Thing }
  | { kind: 'swapped'; thing: Thing; before: Thing }
  | { kind: 'moved'; thing: Thing; before: Thing }
  | { kind: 'turned'; thing: Thing; before: Thing }
  | { kind: 'set'; thing: Thing; before: Thing }
  | { kind: 'plugged'; cable: DeskCable }
  | { kind: 'unplugged'; cable: DeskCable }
  | { kind: 'restyled'; cable: DeskCable }
  /** The tags, or which cables carry them. */
  | { kind: 'retagged' }
  | { kind: 'renamed'; name: string };

export function deskDifferences(before: Desk, after: Desk): DeskDifference[] {
  const found: DeskDifference[] = [];
  const was = new Map(before.things.map(thing => [thing.id, thing])),
    stands = new Set(after.things.map(thing => thing.id));
  for (const thing of before.things) if (!stands.has(thing.id)) found.push({ kind: 'gone', thing });
  for (const thing of after.things) {
    const old = was.get(thing.id);
    if (!old) {
      found.push({ kind: 'added', thing });
      continue;
    }
    if (old.rack !== thing.rack) found.push({ kind: 'swapped', thing, before: old });
    if (!sameSpot(old, thing)) found.push({ kind: 'moved', thing, before: old });
    else if ((old.place.turn ?? 0) !== (thing.place.turn ?? 0)) found.push({ kind: 'turned', thing, before: old });
    if (!sameValues(old.values, thing.values)) found.push({ kind: 'set', thing, before: old });
  }
  const plugged = new Map(before.cables.map(cable => [cable.id, cable]));
  for (const cable of after.cables) {
    const old = plugged.get(cable.id);
    plugged.delete(cable.id);
    if (old && sameWay(old, cable)) {
      if ((old.color ?? '') !== (cable.color ?? '') || (old.annotation ?? '') !== (cable.annotation ?? ''))
        found.push({ kind: 'restyled', cable });
      continue;
    }
    if (old) found.push({ kind: 'unplugged', cable: old });
    found.push({ kind: 'plugged', cable });
  }
  for (const cable of plugged.values()) found.push({ kind: 'unplugged', cable });
  if (tagOps(before, after).length) found.push({ kind: 'retagged' });
  if ((before.name ?? '') !== (after.name ?? '')) found.push({ kind: 'renamed', name: after.name ?? '' });
  return found;
}

/** The changes that make `before` what `after` is, as one step of the desk. */
export function deskOps(before: Desk, after: Desk): DeskOp[] {
  const found = deskDifferences(before, after);
  const of = <Kind extends DeskDifference['kind']>(kind: Kind) =>
    found.filter((item): item is Extract<DeskDifference, { kind: Kind }> => item.kind === kind);
  const set = ({ thing, before: old }: Extract<DeskDifference, { kind: 'set' }>): DeskOp => ({
    set: {
      thing: thing.id,
      values: thing.values,
      forget: Object.keys(old.values ?? {}).filter(control => !(control in (thing.values ?? {}))),
    },
  });
  // A thing that is taken away takes its cables, so those that go are pulled first, and new ones plugged in last.
  const leaving = new Set(of('gone').map(({ thing }) => thing.id));
  return [
    ...of('unplugged').map(({ cable }): DeskOp => ({ disconnect: { cable: cable.id } })),
    ...[...leaving].map((thing): DeskOp => ({ takeAway: { thing } })),
    ...of('swapped').map(({ thing }): DeskOp => ({ swap: { thing: thing.id, rack: thing.rack! } })),
    ...[...of('moved'), ...of('turned')].map(({ thing }): DeskOp => ({
      place: { thing: thing.id, place: thing.place },
    })),
    ...of('set').map(set),
    ...of('added').map(({ thing }): DeskOp => ({ put: { thing } })),
    ...of('plugged').map(({ cable: { tags: _, ...cable } }): DeskOp => ({ connect: { cable } })),
    ...of('restyled').map(({ cable }): DeskOp => ({
      style: { cable: cable.id, color: cable.color, annotation: cable.annotation },
    })),
    // Once all cables are plugged in, so that a new one gets its tags too.
    ...tagOps(before, after),
    ...studioOps(before, after),
    ...(JSON.stringify(before.holder) === JSON.stringify(after.holder) ? [] : [{ holder: after.holder ?? {} }]),
    ...of('renamed').map(({ name }): DeskOp => ({ rename: { name } })),
  ];
}

/** What makes the tags of one desk those of the other, each with the cables it is on there. */
function tagOps(before: Desk, after: Desk): DeskOp[] {
  const stands = new Map(after.cables.map(cable => [cable.id, cable])),
    // One that is pulled out has lost its tags by then, also where it is plugged in again elsewhere.
    left = before.cables.filter(cable => stands.has(cable.id) && sameWay(cable, stands.get(cable.id)!)),
    were = new Map(tagsOfDesk({ ...before, cables: left }).map(tag => [tag.id, JSON.stringify(tag)])),
    are = tagsOfDesk(after),
    stays = new Set(are.map(({ id }) => id));
  return [
    ...[...were.keys()].filter(id => !stays.has(id)).map((tag): DeskOp => ({ dropTag: { tag } })),
    ...are.filter(tag => were.get(tag.id) !== JSON.stringify(tag)).map((tag): DeskOp => ({ tag: { tag } })),
  ];
}

/** What of the studio stands differently; a thing with no word left about it goes back to where it always stands. */
function studioOps({ studio: before = [] }: Desk, { studio: after = [] }: Desk): DeskOp[] {
  return [...new Set([...before, ...after].map(({ kind }) => kind))].flatMap(kind => {
    const was = before.find(item => item.kind === kind),
      is = after.find(item => item.kind === kind);
    return JSON.stringify(was) === JSON.stringify(is) ? [] : [{ studio: is ?? { kind } }];
  });
}

/** The differences in plain words. `thing` and `end` name what is on either desk. */
export function deskWords(
  after: Desk,
  differences: readonly DeskDifference[],
  thing: (thing: Thing) => string,
  end: (end: DeskEnd) => string,
): string[] {
  const way = ({ from, to }: DeskCable) => `${end(from)} → ${end(to)}`;
  return differences.map(item => {
    switch (item.kind) {
      case 'added':
        return `${thing(item.thing)} is new on the desk`;
      case 'gone':
        return `${thing(item.thing)} is gone from the desk`;
      case 'swapped':
        return `${thing(item.thing)} stands where ${thing(item.before)} stood`;
      case 'moved':
        return `${thing(item.thing)} is moved`;
      case 'turned':
        return `${thing(item.thing)} is turned`;
      case 'set':
        return `Knobs of ${thing(item.thing)} are set differently`;
      case 'plugged':
        return `New cable: ${way(item.cable)}`;
      case 'unplugged':
        return `Cable gone: ${way(item.cable)}`;
      case 'restyled':
        return `Another colour or note: ${way(item.cable)}`;
      case 'retagged':
        return 'The cables on the desk have other tags';
      case 'renamed':
        return `The desk is called ${item.name}`;
    }
  });
}

/** The cables of the desk that have their jack with the rack as it is, and would not with the rack as it is to be. */
export function lostCables(cables: readonly DeskCable[], parts: DeskParts, rack: string, next: Project): DeskCable[] {
  const changed: DeskParts = { ...parts, project: id => (id === rack ? next : parts.project(id)) };
  return cables.filter(cable => [cable.from, cable.to].some(at => !!portAt(parts, at) && portAt(changed, at) === null));
}
