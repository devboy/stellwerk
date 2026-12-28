/**
 * What both views get of a desk and what they ask of it. Lengths are millimetres of the desk's top, counted from the
 * middle of the first thing: x to the right, z towards the listener. A scene without a desk is one rack, as ever.
 */
import type { DeskCable, DeskEnd, DeskTag, Gear, Holder, Place, Project, StudioThing } from '../generated/contracts';
import type { CableSide } from '../model/cableInHand.ts';
import type { Footprint, Point } from '../model/desk/outline.ts';
import type { Turn } from './rackGesture.ts';

export type Values = Readonly<Record<string, number | string | boolean>>;

export type ThingView = {
  id: string;
  /** What it is called: the rack's name, or the device's model. */
  name: string;
  /** Where it stands now; the thing in hand stands where it is aimed. */
  place: Place;
  /** What it takes of the desk's top, not turned. */
  footprint: Footprint;
} & (
  | {
      kind: 'rack';
      /** Which of one's racks it is; none before there is a desk to read it from. */ rack: string;
      /** The rack at hand is also the scene's own project. */ project: Project;
    }
  | {
      kind: 'gear';
      gear: Gear;
      /** Only the controls that were set; the others are at their defaults. */ values: Values;
    }
);

export type DeskCableView = DeskCable & {
  /** An end whose jack is gone: the cable lies loose beside that thing. */
  loose: Readonly<Record<CableSide, boolean>>;
  /** As in "MIDI, DIN to 3.5 mm TRS" or "3.5 to 6.35 mm", where there is something to say. */
  words: string | null;
  /** What deserves a second look about it, or null. */
  hint: string | null;
  /** Between the names of its ends: an arrow, or a dash for a plain connection of two pins. */
  joint: '→' | '–';
};

/** A cable in the hand on a desk. While `plugged` is on another thing than the rack at hand, it is drawn from there. */
export type DeskCableInHand = {
  /** The jack its other end is in, or null for one fresh from the holder. */
  plugged: DeskEnd | null;
  color: string;
  /** The kept cable whose end is out, which is not to be drawn as plugged meanwhile. */
  cable: string | null;
};

/** The thing that is being moved; the grid shows while there is one. */
export type ThingInHand = { thing: string; fits: boolean; /** Why it does not fit. */ why: string | null };

/** What lies under the pointer beside the rack at hand. Jacks and modules of that rack are reported as ever. */
export type DeskTarget =
  | { on: 'thing'; thing: string }
  | { on: 'jack' | 'control'; thing: string; instance?: string; id: string }
  | { on: 'cable'; cable: string }
  | { on: 'plug'; cable: string; side: CableSide }
  | { on: 'desk' };

export type DeskState = {
  /** The desk's own id. */
  id: string;
  things: readonly ThingView[];
  /** The id of the thing that is the rack at hand, or null on a desk without one. */
  atHand: string | null;
  cables: readonly DeskCableView[];
  /** The tags the cables name. */
  tags: readonly DeskTag[];
  /**
   * What of the studio on the desk was moved (`place`, in the steps of the grid) or taken off. Without an entry a thing
   * of the studio stands where it always does and steps aside by itself. A click on one reports
   * `{ on: 'thing', thing: studioId(kind) }`.
   */
  studio: readonly StudioThing[];
  /** Where the cable holder is, if not at the left side of the first rack. */
  holder?: Holder;
  /** The chosen thing, which shows its grip. */
  selectedThing: string | null;
  /** A thing that is screwed to a rack: chosen, it has its menu and no grip. */
  fixedThing?: string;
  /** The thing whose body is pointed at, which is named. */
  pointedThing: string | null;
  selectedCable: string | null;
  /** The jack or control chosen on gear. */
  chosen: { thing: string; on: 'jack' | 'control'; id: string } | null;
  /** The device the pointer has come to with the cable in hand, whose back it asks to fold up. */
  pointedBack: string | null;
  /** The device looked at closely: the camera is with it. */
  closeUp: string | null;
  inHand: ThingInHand | null;
  cableInHand: DeskCableInHand | null;
};

export type DeskActions = {
  /** A click, told apart from a drag as on the rack. With a thing in hand, any click puts it down. */
  onDeskClick(target: DeskTarget, shift: boolean): void;
  /** The pointer has come to this device, or to none. */
  onRaiseBack(thing: string | null): void;
  onPointThing(thing: string | null): void;
  /** A double-click on a thing: a device is looked at closely, or left again. */
  onLookAt(thing: string): void;
  /** A drag on this would turn it, or null. */
  deskTurnOf(target: DeskTarget): Turn | null;
  /** A plug of a cable between things is dragged out, whether that cable was chosen before or not. */
  onPullDeskPlug(cable: string, side: CableSide): void;
  /** Takes a thing in hand by its grip. `grip` is where it is held, from its middle, or null for the middle. */
  onTakeThing(thing: string, grip: Point | null): void;
  /** Where the middle of the thing in hand is wanted. It is snapped and judged by the workbench. */
  onAimThing(at: Point): void;
  onPutThing(): void;
  onPutBackThing(): void;
};

export type DeskScene = DeskState & DeskActions;
