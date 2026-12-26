/** What a click on something beside the rack at hand means, by what is in the hand and what is chosen. */
import type { DeskCable, DeskEnd, Thing } from '../generated/contracts.ts';
import type { CableSide } from '../model/cableInHand.ts';
import type { DeskTarget } from '../views/desk.ts';
import type { Chosen } from './useChosen.ts';

export type ClickMeaning =
  | { do: 'put' }
  | { do: 'keep-module' }
  | { do: 'plug'; end: DeskEnd }
  | { do: 'miss' }
  | { do: 'open'; thing: string }
  | { do: 'choose'; chosen: Chosen }
  /** A control is chosen, and a switch goes on to its next position. */
  | { do: 'click-control'; thing: string; control: string }
  | { do: 'pull'; cable: DeskCable; side: CableSide };

type Situation = {
  /** A thing is in the hand. */
  holdsThing: boolean;
  hand: 'empty' | 'cable' | 'modules';
  chosen: Chosen;
  rack: string;
  thing(id: string): Thing | undefined;
  cable(id: string): DeskCable | undefined;
  /** Whether the jack at this end is gone. */
  gone(end: DeskEnd): boolean;
};

export function meaningOfClick(target: DeskTarget, now: Situation): ClickMeaning {
  if (now.holdsThing) return { do: 'put' };
  if (now.hand === 'modules') return { do: 'keep-module' };
  const cable = target.on === 'cable' || target.on === 'plug' ? now.cable(target.cable) : undefined;
  if (now.hand === 'cable') {
    if (target.on === 'jack')
      return { do: 'plug', end: { thing: target.thing, instance: target.instance, port: target.id } };
    // A plug in a jack stands for that jack.
    return target.on === 'plug' && cable ? { do: 'plug', end: cable[target.side] } : { do: 'miss' };
  }
  switch (target.on) {
    case 'thing': {
      const thing = now.thing(target.thing);
      if (thing?.rack && thing.rack !== now.rack) return { do: 'open', thing: thing.id };
      return { do: 'choose', chosen: thing?.gear ? { on: 'thing', thing: thing.id } : null };
    }
    case 'jack':
      return { do: 'choose', chosen: { on: 'jack', thing: target.thing, id: target.id } };
    case 'control':
      return { do: 'click-control', thing: target.thing, control: target.id };
    case 'cable':
    case 'plug': {
      if (!cable) return { do: 'choose', chosen: null };
      // A plug of the chosen cable, or one that hangs loose, comes out.
      const again = now.chosen?.on === 'cable' && now.chosen.cable === cable.id;
      if (target.on === 'plug' && (again || now.gone(cable[target.side])))
        return { do: 'pull', cable, side: target.side };
      return { do: 'choose', chosen: { on: 'cable', cable: cable.id } };
    }
    case 'desk':
      return { do: 'choose', chosen: null };
  }
}
