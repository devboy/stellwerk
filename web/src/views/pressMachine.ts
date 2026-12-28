import type { Lead } from '../model/leads.ts';
import type { Endpoint } from '../generated/contracts.ts';
import type { CableInHand } from '../model/cableInHand.ts';
import { callingOff } from './press/callOff.ts';
import { createPressClicks } from './press/clicks.ts';
import { broughtIn, followDrag } from './press/drag.ts';
import { createPressHolder } from './press/holder.ts';
import { endCarry, endPress } from './press/release.ts';
import {
  beginPress,
  meaningOfPress,
  type DragMeaning,
  type HandFull,
  type PointerAt,
  type RackHandlers,
  type RackTarget,
} from './rackGesture.ts';
import type { SceneProps } from './scene.ts';
import type { ScreenBox } from '../overlays/placement.ts';

/** A pointer event, as far as a press cares about it. Places are in client pixels. */
export type PointerSample = PointerAt & {
  pointerId: number;
  time: number;
  button: number;
  buttons: number;
  shiftKey: boolean;
  isPrimary: boolean;
};

export type PressHandlers = RackHandlers & Pick<SceneProps, 'onBox' | 'onFocus' | 'onPullPlug' | 'onDragInstead'>;

/** The view while a drag moves it. */
export type ViewDrag = {
  move(dx: number, dy: number, at: PointerAt): void;
  /** Goes back to where it was when the drag began. */
  restore(): void;
};

/** What a press needs from the view it happens on. */
export type PressSurface = {
  hand(): HandFull;
  /** The colour and kind of the cable in the hand while neither of its ends is in a jack. */
  looseCable(): { color: string; lead?: Lead } | null;
  pullsPlugs(): boolean;
  /** Space is held down. */
  panning(): boolean;
  /** What is here. `grabbable` is false for what is only close by, which a drag doesn't take along. */
  aim(at: PointerAt, shift: boolean): { target: RackTarget; grabbable: boolean };
  handlers(): PressHandlers;
  /** A drag begins to move the view. */
  grabView(by: 'camera' | 'pan'): ViewDrag;
  modulesIn(box: ScreenBox): readonly string[];
  /** A second click where there is nothing to act on. */
  doubleClickBeside(at: PointerAt): void;
  /** A plug on its way has moved. */
  pulled?(at: PointerAt): void;
  /** What a press from a grip carries is let go here; it has to be here before that is read. */
  arrive?(at: PointerAt): void;
  /** A plug is about to go into this jack. */
  pushIn?(jack: Endpoint): void;
  capture(pointerId: number): void;
  release(pointerId: number): void;
  changed?(phase: PressPhase): void;
};

/** `waiting` may still become a click; `carry` goes on from a grip with what that took. */
export type PressPhase = 'idle' | 'waiting' | DragMeaning | 'carry';

export type PressMachine = {
  phase(): PressPhase;
  /** Whether a press has the pointer to itself, so that nothing is pointed at anew. */
  holds(): boolean;
  /** A button went down on the view. Returns whether that began a press. */
  down(at: PointerSample): boolean;
  /** To be told every move as it arrives; `follow` then brings the drag along. Returns false while another pointer is pressing. */
  move(at: PointerSample): boolean;
  /** Brings the drag up to here, as often as the view likes. Returns false while no press has the pointer, so that it only points. */
  follow(at: PointerAt): boolean;
  /** Returns whether this ended a press. */
  up(at: PointerSample): boolean;
  /** The browser has called the pointer off. */
  cancel(pointerId: number): void;
  lostCapture(pointerId: number, buttons: number): void;
  /** The window lost the focus: the view may not hear of the button coming up, so a pulled plug goes back. */
  windowLeft(): void;
  /** Let go over something that lies on the view, or outside the window. To be told after the view's own `up`. */
  releasedElsewhere(pointerId: number): void;
  /** What the press has in hand goes back to where it was, and the press is over. Returns false if it had done nothing yet. */
  escape(): boolean;
  /**
   * Goes on with a press that began on a grip; letting go somewhere else puts down what it took. Returns false if the
   * press is not for the grip, which then must take nothing: it is the second click of a double-click.
   */
  grip(pointerId: number, start: PointerAt, time: number): boolean;
  /** Whether letting go here would mean something. A plug that was hardly pulled only goes back. */
  meansSomething(at: PointerAt): boolean;
  /** To be told whenever the hand is filled or emptied. */
  cableChanged(kind: CableInHand['kind'] | null): void;
};

/**
 * One press of a pointer on a view of the rack, from the button going down to it coming up again: a click, a second click,
 * a drag that moves the view, turns a knob, draws a box or pulls a plug, or the way on from a grip. One pointer at a time.
 */
export function createPressMachine(surface: PressSurface): PressMachine {
  const holder = createPressHolder(surface),
    clicks = createPressClicks(surface);
  let lastAt: PointerAt | null = null,
    hadCable = false;

  const follow = (at: PointerAt): boolean => {
    const held = holder.held();
    if (!held || held.phase === 'carry') return false;
    followDrag(surface, held, at, holder.changed);
    return true;
  };

  return {
    phase: holder.phase,
    follow,
    holds: () => holder.phase() !== 'idle' && holder.phase() !== 'carry',
    down(at) {
      // A button can only go down again after it was up, whether or not that was heard.
      holder.unspend(at.pointerId);
      if (holder.held() || !at.isPrimary || at.button > 2) return false;
      const { target, grabbable } = surface.aim(at, at.shiftKey),
        hand = surface.hand();
      const secondary = at.button !== 0,
        panning = surface.panning(),
        turn = hand === 'empty' && !at.shiftKey && !secondary && !panning ? surface.handlers().turnOf(target) : null;
      const meaning = meaningOfPress({
        target,
        hand,
        shift: at.shiftKey,
        secondary,
        panning,
        turns: !!turn,
        pulls: grabbable && surface.pullsPlugs(),
      });
      lastAt = at;
      surface.capture(at.pointerId);
      holder.hold({
        phase: 'waiting',
        pointerId: at.pointerId,
        press: beginPress(at, at.time),
        meaning,
        target,
        hand,
        shift: at.shiftKey,
        last: at,
        view: null,
        turn,
      });
      return true;
    },
    move(at) {
      const held = holder.held();
      if (held && held.pointerId !== at.pointerId) return false;
      if (!at.buttons) holder.unspend(at.pointerId);
      clicks.count.moved(at);
      lastAt = at;
      if (!held) {
        const pulling = holder.spent(at.pointerId) ? null : broughtIn(surface, at);
        if (pulling) holder.hold(pulling);
      } else if (held.phase === 'carry') held.press.move(at);
      // Only a button that is up ends the press; a capture taken away while it is down doesn't.
      else if (!at.buttons) holder.abandon();
      return true;
    },
    up(at) {
      if (holder.unspend(at.pointerId)) return true;
      const held = holder.held();
      if (!held || held.pointerId !== at.pointerId) return false;
      if (held.phase === 'carry') endCarry(surface, holder, clicks, held, at);
      else endPress(surface, holder, clicks, held, at);
      return true;
    },
    ...callingOff(surface, holder),
    grip(pointerId, start, time) {
      holder.unspend(pointerId);
      // The first click of a double-click has just shown the grip under the pointer. The second is still meant for the module.
      if (clicks.second(start, time)) return false;
      surface.capture(pointerId);
      clicks.count.took(start);
      holder.hold({ phase: 'carry', pointerId, press: beginPress(start, 0) });
      return true;
    },
    meansSomething(at) {
      const held = holder.held();
      return held?.phase !== 'pull' || held.press.pulledAway(at);
    },
    cableChanged(kind) {
      // A cable that starts where the pointer is was not aimed there by a click, so the next one doesn't put it back.
      if (kind === 'new' && !hadCable && lastAt) clicks.count.took(lastAt);
      hadCable = kind !== null;
    },
  };
}
