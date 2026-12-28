import type { Lead } from '../model/leads.ts';
import type { Endpoint } from '../generated/contracts.ts';
import type { CableSide } from '../model/cableInHand.ts';
import type { CableTarget, PlugTarget } from '../model/patchTarget.ts';
import type { DeskTarget } from './desk.ts';

type OnModule = { instanceId: string };
/** What lies under the pointer. A part of a module is on that module. */
export type RackTarget =
  | ({ on: 'panel' } & OnModule)
  | ({ on: 'jack' | 'control'; id: string } & OnModule)
  | PlugTarget
  | CableTarget
  /** A lead in the holder; without `lead` it is one of the cable holder's patch cables or whatever is brought back to it. */
  | { on: 'holder'; color: string; lead?: Lead }
  /** Something of the desk beside the rack at hand. */
  | { on: 'desk'; at: DeskTarget }
  | { on: 'nothing' };

/** A knob, slider or switch being turned by a drag that began on it. */
export type Turn = {
  /** So far the pointer is from where the drag began. */
  by(dx: number, dy: number): void;
  /** Let go: what it stands at now counts. */
  end(): void;
  cancel(): void;
};

/** What the user has in hand decides what a click does. There are no modes besides it. */
export type HandFull = 'empty' | 'cable' | 'modules' | 'thing';
export type DragMeaning = 'camera' | 'pan' | 'box' | 'pull' | 'turn';
export type ClickMeaning =
  | 'select'
  | 'extend'
  | 'select-part'
  | 'select-cable'
  | 'extend-cable'
  | 'clear'
  | 'take-loose'
  | 'plug-in'
  | 'miss-jack'
  | 'put-back'
  | 'put-down'
  | 'desk';
export type PressMeaning = { drag: DragMeaning; click: ClickMeaning | null };

export type PressInput = {
  target: RackTarget;
  hand: HandFull;
  shift?: boolean;
  secondary?: boolean;
  /** Space is held down. */
  panning?: boolean;
  /** Plugs may be pulled out now, so nothing else is being looked at. */
  pulls?: boolean;
  /** What is here can be turned, so a drag turns it. */
  turns?: boolean;
};

function clickWithEmptyHand(target: RackTarget, shift: boolean): ClickMeaning | null {
  if (target.on === 'holder') return 'take-loose';
  if (target.on === 'desk') return 'desk';
  if (shift) return target.on === 'plug' || target.on === 'cable' ? 'extend-cable' : moduleOf(target) ? 'extend' : null;
  switch (target.on) {
    case 'nothing':
      return 'clear';
    case 'panel':
      return 'select';
    case 'jack':
    case 'control':
      return 'select-part';
    case 'plug':
    case 'cable':
      return 'select-cable';
  }
}

function clickWithCable(target: RackTarget): ClickMeaning {
  if (target.on === 'holder') return 'put-back';
  if (target.on === 'desk') return 'desk';
  // A click that just misses a jack must not cost the user the cable in hand.
  return target.on === 'jack' || target.on === 'plug' ? 'plug-in' : 'miss-jack';
}

/**
 * The one rule for what the pointer does, in 2D and in 3D. A drag moves the camera or draws a box, with two exceptions: a
 * knob of the module that is looked at closely is turned, and a plug, or a cable from the holder, comes along while the
 * button is held, and goes back unless it is let go right on a jack or on a plug in it. With an empty hand a click only selects; what is selected shows a grip, and only that or a key
 * picks it up. With a full hand a click puts it down.
 */
export function meaningOfPress({
  target,
  hand,
  shift = false,
  secondary = false,
  panning = false,
  pulls = false,
  turns = false,
}: PressInput): PressMeaning {
  if (secondary || panning) return { drag: 'pan', click: null };
  if (hand === 'cable') return { drag: 'camera', click: clickWithCable(target) };
  if (hand === 'modules' || hand === 'thing') return { drag: 'camera', click: 'put-down' };
  return {
    drag: shift
      ? 'box'
      : turns
        ? 'turn'
        : pulls && (target.on === 'plug' || target.on === 'holder' || deskPlug(target))
          ? 'pull'
          : 'camera',
    click: clickWithEmptyHand(target, shift),
  };
}

/** A plug of a cable between things. */
const deskPlug = (target: RackTarget) => target.on === 'desk' && target.at.on === 'plug';

/** Whether someone who drags like this expects the thing itself to come along, where only the camera moves. */
export const wantsToMove = (target: RackTarget, hand: HandFull, { drag }: PressMeaning) =>
  drag === 'camera' && hand === 'empty' && target.on !== 'plug' && moduleOf(target) !== null;

export type RackCursor = 'crosshair' | 'pointer' | 'grab' | 'grabbing' | 'default';

/** Announces what a click here would do. */
export function cursorOver(target: RackTarget, hand: HandFull): RackCursor {
  if (hand === 'modules' || hand === 'thing') return 'grabbing';
  if (hand === 'cable')
    return target.on === 'jack' || target.on === 'plug' ? 'crosshair' : target.on === 'holder' ? 'pointer' : 'default';
  return target.on === 'plug' || target.on === 'holder' || deskPlug(target)
    ? 'grab'
    : target.on === 'panel' || target.on === 'nothing' || (target.on === 'desk' && target.at.on === 'thing')
      ? 'default'
      : 'pointer';
}

/** The jack a target belongs to, if any. */
export function jackOf(target: RackTarget): Endpoint | null {
  if (target.on === 'plug') return target.endpoint;
  return target.on === 'jack' ? { instanceId: target.instanceId, portId: target.id } : null;
}

/** The cable a target belongs to, if any: one of the rack at hand, or one between things on the desk. */
export function cableUnder(target: RackTarget): string | null {
  if (target.on === 'desk') return target.at.on === 'cable' || target.at.on === 'plug' ? target.at.cable : null;
  return target.on === 'cable' || target.on === 'plug' ? target.cableId : null;
}

/** The module a target is on, if any. */
export function moduleOf(target: RackTarget): string | null {
  return target.on === 'plug' ? target.endpoint.instanceId : 'instanceId' in target ? target.instanceId : null;
}

/** Everything that pointing at the rack can lead to. Both views call the same ones. */
export type RackHandlers = {
  onSelect(instanceId: string, extend: boolean): void;
  onSelectPart(part: Extract<RackTarget, { id: string }>): void;
  onSelectCable(cableId: string, extend: boolean): void;
  onClear(): void;
  onTakeLoose(color: string, lead?: Lead): void;
  /** `again` asks for another cable afterwards. */
  onPlugIn(jack: Endpoint, again: boolean): void;
  /** A plug that was dragged is let go: it goes into this jack, or back, but never stays in the hand. */
  onDropPlug(jack: Endpoint | null): void;
  onMissedJack(): void;
  /** A drag on this would turn it, or null. Nothing turns until the drag does. */
  turnOf(target: RackTarget): Turn | null;
  onPutBack(): void;
  onPutDown(): void;
  /** A click on the desk beside the rack at hand; only a view that shows a desk finds one. */
  onDeskClick?(at: DeskTarget, shift: boolean): void;
};

export function performClick(handlers: RackHandlers, click: ClickMeaning | null, target: RackTarget, shift = false) {
  const jack = jackOf(target),
    module = moduleOf(target);
  switch (click) {
    case null:
      return;
    case 'clear':
      return handlers.onClear();
    case 'miss-jack':
      return handlers.onMissedJack();
    case 'put-back':
      return handlers.onPutBack();
    case 'put-down':
      return handlers.onPutDown();
    case 'desk':
      if (target.on === 'desk') handlers.onDeskClick?.(target.at, shift);
      return;
    case 'select':
    case 'extend':
      if (module) handlers.onSelect(module, click === 'extend');
      return;
    case 'select-part':
      if (target.on === 'jack' || target.on === 'control') handlers.onSelectPart(target);
      return;
    case 'select-cable':
    case 'extend-cable':
      if (target.on === 'plug' || target.on === 'cable')
        handlers.onSelectCable(target.cableId, click === 'extend-cable');
      return;
    case 'take-loose':
      if (target.on === 'holder') handlers.onTakeLoose(target.color, target.lead);
      return;
    case 'plug-in':
      if (jack) handlers.onPlugIn(jack, shift);
      return;
  }
}

type Pulling = Pick<RackHandlers, 'onDropPlug' | 'onTakeLoose' | 'onDeskClick'> & {
  onPullPlug(cableId: string, side: CableSide): void;
};

/** Takes along what a drag began on. */
export function pullFrom(handlers: Pulling, from: RackTarget) {
  if (from.on === 'plug') handlers.onPullPlug(from.cableId, from.side);
  else if (from.on === 'holder') handlers.onTakeLoose(from.color, from.lead);
  else if (from.on === 'desk' && from.at.on === 'plug') handlers.onPullPlug(from.at.cable, from.at.side);
}

/** What ends a press that began on a grip: only what puts the thing somewhere, or back on the holder. */
export const endsCarrying = (click: ClickMeaning | null, target: RackTarget) =>
  click === 'plug-in' ||
  click === 'put-down' ||
  click === 'put-back' ||
  (click === 'desk' && target.on === 'desk' && target.at.on === 'jack');

/** Lets go of it. A cable that hardly left the holder was meant to be clicked and stays in the hand. */
export function letGo(handlers: Pulling, from: RackTarget, target: RackTarget, away: boolean) {
  if (!away && from.on === 'holder') return;
  // On a jack of another thing the desk plugs it in, as a click would.
  if (away && target.on === 'desk' && target.at.on === 'jack') handlers.onDeskClick?.(target.at, false);
  else handlers.onDropPlug(jackToDropOn(target, away));
}

/** The jack a dragged plug goes into when it is let go here, or null if it goes back. */
export const jackToDropOn = (target: RackTarget, away: boolean): Endpoint | null => (away ? jackOf(target) : null);

const CLICK_TRAVEL_PX = 5;
const CLICK_MS = 500;
/**
 * So far a plug has to be dragged before letting it go can mean another jack. It sticks out, so a neighbour may lie right
 * behind it. After that the neighbour can be reached too, but not where the drag began.
 */
const PULLED_PX = 16;

export type PointerAt = { x: number; y: number };

/** Tells a click from a drag. Once a press has become a drag it stays one, even if it ends where it began. */
export type Press = {
  start: PointerAt;
  /** Returns whether this press is a drag by now. */
  move(at: PointerAt): boolean;
  /** Whether it went far enough to have been meant. */
  pulledAway(at: PointerAt): boolean;
  /** Whether letting go here and now makes the press a click. */
  isClick(at: PointerAt, time: number): boolean;
};

export function beginPress(start: PointerAt, time: number): Press {
  let travel = 0;
  const follow = (at: PointerAt) => {
    travel = Math.max(travel, Math.hypot(at.x - start.x, at.y - start.y));
  };
  return {
    start,
    move(at) {
      follow(at);
      return travel >= CLICK_TRAVEL_PX;
    },
    pulledAway(at) {
      follow(at);
      return travel >= PULLED_PX && Math.hypot(at.x - start.x, at.y - start.y) >= CLICK_TRAVEL_PX;
    },
    isClick(at, now) {
      follow(at);
      return travel < CLICK_TRAVEL_PX && now - time < CLICK_MS;
    },
  };
}

/** A drag that comes over the picture with a cable from the holder at the edge. It has left that already. */
export const beginBroughtIn = (start: PointerAt, time: number): Press => ({
  ...beginPress(start, time),
  move: () => true,
  pulledAway: () => true,
  isClick: () => false,
});

const DOUBLE_MS = 380;

/** So far the pointer has to go after taking something at a grip before a click puts it anywhere. */
const LEAVES_GRIP_PX = 8;

export type ClickCounter = {
  (at: PointerAt, time: number, hand: HandFull): 'first' | 'second' | 'ignored';
  /** Whether a press here would be the second click of a double-click that began with an empty hand. It counts as that click. */
  second(at: PointerAt, time: number): boolean;
  /** Something was taken by its grip here. */
  took(at: PointerAt): void;
  moved(at: PointerAt): void;
};

/**
 * Tells a second click from a first one at the same place. While the hand is full, or was at the first click, the second
 * one doesn't count, so that a double-click never puts something down and then acts on what is there now. Nor does any
 * click where something was just taken by its grip: whatever lies under a grip was never aimed at.
 */
export function createClickCounter(): ClickCounter {
  let last: { at: PointerAt; time: number; hand: HandFull } | null = null,
    grip: PointerAt | null = null;
  const moved = (at: PointerAt) => {
    if (grip && Math.hypot(at.x - grip.x, at.y - grip.y) >= LEAVES_GRIP_PX) grip = null;
  };
  const againAt = (at: PointerAt, time: number) =>
    last && time - last.time < DOUBLE_MS && Math.hypot(at.x - last.at.x, at.y - last.at.y) < CLICK_TRAVEL_PX
      ? last
      : null;
  const count = (at: PointerAt, time: number, hand: HandFull) => {
    moved(at);
    if (grip && hand !== 'empty') return 'ignored';
    const again = againAt(at, time);
    last = again ? null : { at, time, hand };
    return !again ? 'first' : again.hand === 'empty' && hand === 'empty' ? 'second' : 'ignored';
  };
  const second = (at: PointerAt, time: number) => {
    if (againAt(at, time)?.hand !== 'empty') return false;
    last = null;
    return true;
  };
  return Object.assign(count, {
    second,
    took: (at: PointerAt) => {
      grip = at;
    },
    moved,
  });
}
