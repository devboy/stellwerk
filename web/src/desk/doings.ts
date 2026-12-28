/** What can be done on the desk right now, by what is chosen and what is in the hands. */
import { isPin } from '../model/leads.ts';
import { SPEAKERS, type DeskCable, type DeskEnd, type Port } from '../generated/contracts.ts';
import type { DeskDoings } from './deskActions.ts';
import type { Standing } from '../model/desk/layout.ts';
import type { Chosen } from './useChosen.ts';

export type Situation = {
  chosen: Chosen;
  standing: readonly Standing[];
  /** The rack at hand, or null. */ atHand: string | null;
  /** There is a desk to show. */
  shown: boolean;
  quiet: boolean;
  lookOnly: boolean;
  /** The device looked at closely. */
  closeUp: string | null;
  hand: 'empty' | 'cable' | 'modules';
  /** The thing in the hand. */
  held: string | null;
  /** The cable of the desk that is out of its jack with one end. */
  moving: DeskCable | null;
  chosenCable: DeskCable | undefined;
  jacksOf(thing: string): readonly Port[];
  valueOf(thing: string, control: string): unknown;
};

export type Acts = {
  choose: DeskDoings['choose'];
  choosing(next: Chosen): void;
  /** Chooses another thing by keys and brings it into the picture. */
  goTo(next: Chosen): void;
  /** Looks closely at a device, or with null steps back. */
  lookAt(thing: string | null): void;
  take(thing: string): void;
  takeAway(thing: string): void;
  /** Whether this thing may be taken off the desk. */
  canTakeAway(thing: string): boolean;
  /** Takes the rack that is this thing to hand. */
  openRack(thing: string): void;
  takeRackAway(): void;
  nudge(x: number, z: number): void;
  turnThing(steps: number): void;
  put(): void;
  takeCable(from: DeskEnd): void;
  plug(into: DeskEnd): void;
  removeCable(id: string): void;
  dropMoving(id: string): void;
  color(cable: string, color: string): void;
  turnControl(at: { thing: string; control: string }, notches: number): void;
  forgetControl(at: { thing: string; control: string }): void;
  frame(): void;
  wholeShown: boolean;
};

export function deskDoings(now: Situation, acts: Acts): DeskDoings {
  const { chosen, standing, held, moving, chosenCable, hand } = now;
  const empty = hand === 'empty' && !held,
    /** A cable can be taken to another thing by keys as well. */
    roams = !held && hand !== 'modules' && !now.lookOnly;
  const device = chosen && 'thing' in chosen ? chosen.thing : null,
    item = standing.find(other => other.thing.id === device);
  const jack: DeskEnd | null = chosen?.on === 'jack' ? { thing: chosen.thing, port: chosen.id } : null;
  const control = chosen?.on === 'control' ? { thing: chosen.thing, control: chosen.id } : null;
  const jacks = device && roams ? now.jacksOf(device) : [];
  const racks = standing.filter(other => other.thing.rack && other.thing.id !== now.atHand);
  /** What the keys go through: all that stands on the desk, and the speakers. A cable stays with its rack. */
  const order = [
    ...standing.filter(other => hand === 'empty' || !racks.includes(other)).map(other => other.thing.id),
    SPEAKERS,
  ];
  return {
    empty: empty && !now.lookOnly,
    quiet: now.quiet,
    roams,
    shown: now.shown,
    rackless: now.atHand === null,
    takeRackAway: now.atHand !== null && acts.canTakeAway(now.atHand) ? acts.takeRackAway : null,
    choose: acts.choose,
    thing:
      roams && item
        ? {
            name: item.name,
            rack: item.thing.rack,
            take: () => acts.take(item.thing.id),
            takeAway: acts.canTakeAway(item.thing.id) ? () => acts.takeAway(item.thing.id) : null,
          }
        : null,
    look: {
      at: empty && item?.thing.gear ? () => acts.lookAt(item.thing.id) : null,
      leave: now.closeUp ? () => acts.lookAt(null) : null,
    },
    nextJack: jacks.length
      ? () => {
          const at = jacks.findIndex(({ id }) => id === jack?.port);
          acts.choosing({ on: 'jack', thing: device!, id: jacks[(at + 1) % jacks.length]!.id });
        }
      : null,
    inHand: held
      ? {
          nudge: acts.nudge,
          turn: acts.turnThing,
          put: acts.put,
          takeAway: acts.canTakeAway(held) ? () => acts.takeAway(held) : null,
        }
      : null,
    cable: {
      pin: !!jack && isPin(now.jacksOf(jack.thing).find(({ id }) => id === jack.port)),
      take: empty && jack ? () => acts.takeCable(jack) : null,
      plug: hand === 'cable' && jack ? () => acts.plug(jack) : null,
      remove:
        hand === 'cable' && moving
          ? () => acts.dropMoving(moving.id)
          : empty && chosenCable
            ? () => acts.removeCable(chosenCable.id)
            : null,
      color: empty && chosenCable ? color => acts.color(chosenCable.id, color) : null,
    },
    control:
      empty && control
        ? {
            turn: notches => acts.turnControl(control, notches),
            forget:
              now.valueOf(control.thing, control.control) !== undefined ? () => acts.forgetControl(control) : null,
          }
        : null,
    places: [
      ...racks.map(({ thing, name }) => ({ id: thing.id, name, go: () => acts.openRack(thing.id) })),
      ...standing
        .filter(other => other.thing.gear)
        .map(({ thing, name }) => ({ id: thing.id, name, go: () => acts.goTo({ on: 'thing', thing: thing.id }) })),
    ],
    nextThing:
      roams && now.shown
        ? () => {
            const next = order[(order.indexOf(device ?? now.atHand ?? '') + 1) % order.length]!;
            if (racks.some(other => other.thing.id === next)) acts.openRack(next);
            else acts.goTo({ on: 'thing', thing: next });
          }
        : null,
    frame: acts.frame,
    wholeShown: acts.wholeShown,
  };
}
