/** Plugging a cable in, new or at other jacks. It is kept where both ends are: in their rack, else on the desk. */
import {
  DESK_LIMITS,
  MAX_TEXT_BYTES,
  SPEAKERS,
  type Connection,
  type DeskCable,
  type DeskEnd,
  type DeskOp,
  type Endpoint,
  type Project,
} from '../../generated/contracts.ts';
import { PALETTE } from '../cableColor.ts';
import { recolorCables, removeCables, repatchCable } from '../commands.ts';
import { cableHome, endName, sameEnd, type CableHome, type DeskParts } from '../desk/cables.ts';
import { taggedTogether } from '../desk/cableTags.ts';
import { plugStep } from '../desk/plugging.ts';
import { NOTHING_PATCHED } from '../patched.ts';
import { equalEndpoints } from '../projectIndex.ts';
import { tagsOfCable, type Tag } from '../tags.ts';
import { deskEnd, deskParts, deskThings, findCable, rackAtHand, type OpenRack } from './desk.ts';
import { colorRefusal } from './colors.ts';
import { endOf, jackRefusal } from './jacks.ts';
import type { ParamsOf, Refusal } from './list.ts';
import type { Planned, Snapshot } from './plan.ts';
import { noCable, refuse } from './words.ts';

const rackJack = ({ instance, port }: DeskEnd): Endpoint => ({ instanceId: instance!, portId: port });

const deskState = (snapshot: Snapshot) => ({
  things: deskThings(snapshot),
  cables: snapshot.desk.cables,
  tags: snapshot.desk.tags ?? [],
});

/** A cable of the desk keeps what its jacks were called, so that one that is gone can still be named. */
const named = (parts: DeskParts, end: DeskEnd): DeskEnd => ({ ...end, was: endName(parts, end) });

const patchedTitle = (parts: DeskParts, from: DeskEnd, to: DeskEnd) =>
  `Patched ${endName(parts, from)} to ${endName(parts, to)}`;

/** Why the desk cannot take this cable as one more, or null. */
function deskRefusal(snapshot: Snapshot, from: DeskEnd, to: DeskEnd, more: boolean): Refusal | null {
  if (from.thing === SPEAKERS && to.thing === SPEAKERS) return refuse('A cable cannot join the two speakers');
  return more && snapshot.desk.cables.length >= DESK_LIMITS.cables
    ? refuse(`A desk holds up to ${DESK_LIMITS.cables} cables`)
    : null;
}

/** A new cable within a rack: that rack with it, and its id. */
function cabled(
  snapshot: Snapshot,
  rack: string,
  from: DeskEnd,
  to: DeskEnd,
  like: { color?: string; annotation?: string; tags: readonly Tag[] },
) {
  const project = snapshot.racks.get(rack)!,
    next = plugStep({ rack: project, desk: deskState(snapshot), from, to, like, was: null }).rack!(project);
  return { next, id: next.patch.connections.at(-1)!.id };
}

export function plugCable(params: ParamsOf<'plug_cable'>, snapshot: Snapshot): Planned | Refusal {
  const from = endOf(snapshot, params.from);
  if ('refused' in from) return from;
  const to = endOf(snapshot, params.to);
  if ('refused' in to) return to;
  const parts = deskParts(snapshot),
    no = jackRefusal(parts, from, to, snapshot.desk.cables),
    badColor = colorRefusal(params.color);
  if (no) return refuse(no.text);
  if (badColor) return badColor;
  const home = cableHome(deskThings(snapshot), from, to);
  if (home !== 'desk') {
    const like = { color: params.color, tags: snapshot.brings ?? [] },
      { next, id } = cabled(snapshot, home.rack, from, to, like);
    return { racks: new Map([[home.rack, next]]), ops: [], value: id };
  }
  const full = deskRefusal(snapshot, from, to, true);
  if (full) return full;
  const { ops, onDesk } = plugStep({
    rack: rackAtHand(snapshot),
    desk: deskState(snapshot),
    from: named(parts, from),
    to: named(parts, to),
    like: {
      color: params.color ?? PALETTE[snapshot.desk.cables.length % PALETTE.length]!,
      tags: snapshot.brings ?? [],
    },
    was: null,
  });
  return { racks: new Map(), ops, title: patchedTitle(parts, from, to), value: onDesk };
}

export function replugCable(params: ParamsOf<'replug_cable'>, snapshot: Snapshot): Planned | Refusal {
  const found = findCable(snapshot, params.cable);
  if (!found) return noCable(params.cable);
  const stored: Pick<DeskCable, 'from' | 'to'> =
    found.on === 'desk'
      ? found.cable
      : { from: deskEnd(found.rack.thing, found.cable.from), to: deskEnd(found.rack.thing, found.cable.to) };
  const kept = [stored.from, stored.to],
    a = endOf(snapshot, params.from, kept);
  if ('refused' in a) return a;
  const b = endOf(snapshot, params.to, kept);
  if ('refused' in b) return b;
  const badColor = colorRefusal(params.color);
  if (badColor) return badColor;
  const straight = sameEnd(a, stored.from) || sameEnd(b, stored.to),
    swapped = !straight && (sameEnd(a, stored.to) || sameEnd(b, stored.from)),
    id = found.cable.id,
    unmoved =
      (straight && sameEnd(a, stored.from) && sameEnd(b, stored.to)) ||
      (swapped && sameEnd(a, stored.to) && sameEnd(b, stored.from));
  if (unmoved && (params.color ?? found.cable.color) === found.cable.color)
    return { racks: new Map(), ops: [], value: id };
  const parts = deskParts(snapshot),
    no = jackRefusal(parts, a, b, snapshot.desk.cables, found.on === 'desk' ? id : undefined);
  if (no) return refuse(no.text);
  const home = cableHome(deskThings(snapshot), a, b),
    // Within its rack the one end that stays keeps its side; a cable kept anew takes the ends as given.
    stays = found.on === 'rack' && home !== 'desk' && home.rack === found.rack.id,
    [from, to] = stays && swapped ? [b, a] : [a, b];
  return found.on === 'desk'
    ? fromDesk(snapshot, found.cable, from, to, home, params.color)
    : fromRack(snapshot, found.rack, found.cable, from, to, home, params.color);
}

function fromDesk(
  snapshot: Snapshot,
  cable: DeskCable,
  from: DeskEnd,
  to: DeskEnd,
  home: CableHome,
  wanted: string | undefined,
): Planned | Refusal {
  const parts = deskParts(snapshot),
    title = patchedTitle(parts, from, to),
    atHand = rackAtHand(snapshot),
    like = {
      color: wanted ?? cable.color ?? PALETTE[0]!,
      annotation: cable.annotation,
      tags: tagsOfCable(taggedTogether(atHand ?? NOTHING_PATCHED, snapshot.desk), cable.id),
    };
  if (home !== 'desk') {
    // The rack it goes to need not be the one at hand.
    const { next, id } = cabled(snapshot, home.rack, from, to, like);
    return { racks: new Map([[home.rack, next]]), ops: [{ disconnect: { cable: cable.id } }], title, value: id };
  }
  const full = deskRefusal(snapshot, from, to, false);
  if (full) return full;
  const { ops, onDesk } = plugStep({
    rack: atHand,
    desk: deskState(snapshot),
    from: named(parts, from),
    to: named(parts, to),
    like,
    was: { id: cable.id, home: 'desk' },
  });
  return { racks: new Map(), ops, title, value: onDesk };
}

/** Moves the ends that differ, so that the cable keeps its note and tags. */
function repatched(project: Project, cable: Connection, from: Endpoint, to: Endpoint): Project {
  const sides = (['from', 'to'] as const).filter(side => !equalEndpoints(cable[side], { from, to }[side]));
  // With both ends moving, the first must not end up beside the old other end where another cable is already.
  const taken = project.patch.connections.some(
    item =>
      item.id !== cable.id &&
      ((equalEndpoints(item.from, from) && equalEndpoints(item.to, cable.to)) ||
        (equalEndpoints(item.to, from) && equalEndpoints(item.from, cable.to))),
  );
  return (sides.length === 2 && taken ? sides.reverse() : sides).reduce(
    (next, side) => repatchCable(next, cable.id, side, { from, to }[side]),
    project,
  );
}

function fromRack(
  snapshot: Snapshot,
  rack: OpenRack,
  cable: Connection,
  from: DeskEnd,
  to: DeskEnd,
  home: CableHome,
  wanted: string | undefined,
): Planned | Refusal {
  const { id, annotation } = cable,
    color = wanted ?? cable.color ?? PALETTE[0]!,
    like = { color, annotation, tags: tagsOfCable(rack.project, id) };
  if (home !== 'desk' && home.rack === rack.id) {
    const moved = repatched(rack.project, cable, rackJack(from), rackJack(to)),
      next = wanted ? recolorCables(moved, [id], wanted) : moved;
    return { racks: new Map([[rack.id, next]]), ops: [], value: id };
  }
  if (home !== 'desk') {
    const added = cabled(snapshot, home.rack, from, to, like);
    return {
      racks: new Map([
        [rack.id, removeCables(rack.project, [id])],
        [home.rack, added.next],
      ]),
      ops: [],
      value: added.id,
    };
  }
  const full = deskRefusal(snapshot, from, to, true);
  if (full) return full;
  if (annotation && new TextEncoder().encode(annotation).length > MAX_TEXT_BYTES)
    return refuse('The note on this cable is too long for the desk');
  const parts = deskParts(snapshot),
    step = plugStep({
      rack: rack.project,
      desk: deskState(snapshot),
      from: named(parts, from),
      to: named(parts, to),
      like,
      was: { id, home: 'rack' },
    });
  return {
    racks: new Map([[rack.id, step.rack!(rack.project)]]),
    ops: step.ops,
    title: patchedTitle(parts, from, to),
    value: step.onDesk,
  };
}
