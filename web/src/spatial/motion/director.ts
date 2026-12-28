import * as THREE from 'three';
import { TIMES } from '../../design/motion.ts';
import { createPlayhead, type Playhead } from './playhead.ts';
import { copyPose, createPose, frameOf, type PanelSize, type Pose } from './pose.ts';
import { ALL_ALONG, travel, within, type Timing } from './travel.ts';

/** Who may move modules. A later one moves them on from wherever the earlier ones have them. */
const OWNERS = ['takeover', 'focus'] as const;
export type Owner = (typeof OWNERS)[number];

/** Where some modules belong while their owner shows them. All others stay with the rack. */
export type Layout = {
  modules: ReadonlyMap<string, Pose>;
  timing?: ReadonlyMap<string, Timing>;
  /** Modules that are new here are in their place at once and leave the entrance to the light. Those already here still move. */
  appears?: boolean;
};

/** The rack, as far as the director has to know it. */
export type DirectedRack = {
  /** Where a module belongs, or null if there is no such module. */
  home(id: string, into: Pose): PanelSize | null;
  /** Shows a module in a frame that has its origin at the top left corner of the panel as it is seen. */
  place(id: string, frame: THREE.Matrix4): void;
  /** Puts a module back exactly where it belongs. */
  restore(id: string): void;
};

/** Moves modules between layouts. Everything can be changed while it moves, and at rest nothing is computed. */
export type Director = {
  /** Lets an owner arrange modules, or gives them all back. */
  show(owner: Owner, layout: Layout | null, animated: boolean): void;
  /** Holds an owner's layout part of the way in, from 0 for the rack to 1. */
  hold(owner: Owner, progress: number): void;
  progress(owner: Owner): number;
  /** Moves on by some seconds. Returns whether anything has to be shown again. */
  step(seconds: number): boolean;
  /** The rack itself changed: modules came, went or belong elsewhere. */
  refresh(): void;
  /** Puts every module back for now, as where it belongs is about to change. The next step takes them out again. */
  recall(): void;
  /** Whether any module is away from where it belongs. */
  busy(): boolean;
  /** Where a module is now. */
  poseOf(id: string, into: Pose): Pose | null;
};

const LAYOUT_SECONDS = TIMES.travel / 1000,
  CHANGE_SECONDS = TIMES.travel / 1000;

/** One module in an owner's layout. `joined` takes it in or out while the layout stays; `shift` moves it to a new place. */
type Guest = { target: Pose; before: Pose; joined: Playhead; shift: Playhead; timing: Timing };
type Floor = { progress: Playhead; guests: Map<string, Guest> };

const shifted = createPose(),
  below = createPose();

export function createDirector(rack: DirectedRack): Director {
  const floors = new Map<Owner, Floor>(
    OWNERS.map(owner => [owner, { progress: createPlayhead(LAYOUT_SECONDS), guests: new Map() }]),
  );
  const away = new Map<string, { frame: THREE.Matrix4; pose: Pose }>();
  let stale = false;

  const targetOf = ({ target, before, shift }: Guest) =>
    shift.position() >= 1 ? target : travelTo(before, target, shift.position());
  const travelTo = (from: Pose, to: Pose, part: number) => travel(shifted, from, to, part);

  /** Works out where a module is, from the rack upwards through everyone who moves it. */
  const locate = (id: string, into: Pose): PanelSize | null => {
    const size = rack.home(id, into);
    if (!size) return null;
    for (const { progress, guests } of floors.values()) {
      const guest = guests.get(id);
      if (!guest) continue;
      const part = Math.min(within(guest.timing, progress.position()), guest.joined.position());
      if (part > 0) travel(into, copyPose(below, into), targetOf(guest), part);
    }
    return size;
  };
  const isAway = (id: string) => {
    for (const { progress, guests } of floors.values()) {
      const guest = guests.get(id);
      if (guest && progress.position() > guest.timing.start && guest.joined.position() > 0) return true;
    }
    return false;
  };
  const place = () => {
    stale = false;
    for (const id of away.keys())
      if (!isAway(id)) {
        rack.restore(id);
        away.delete(id);
      }
    for (const { guests } of floors.values())
      for (const id of guests.keys()) {
        if (!isAway(id)) continue;
        let shown = away.get(id);
        if (!shown) away.set(id, (shown = { frame: new THREE.Matrix4(), pose: createPose() }));
        const size = locate(id, shown.pose);
        if (size) rack.place(id, frameOf(shown.frame, shown.pose, size));
        else away.delete(id);
      }
  };

  return {
    show(owner, layout, animated) {
      const { progress, guests } = floors.get(owner)!,
        open = progress.position() > 0;
      progress.go(layout ? 1 : 0, animated && !layout?.appears);
      stale = true;
      if (!layout) return;
      for (const [id, guest] of guests) if (!layout.modules.has(id)) guest.joined.go(0, animated);
      for (const [id, target] of layout.modules) {
        const known = guests.get(id),
          timing = layout.timing?.get(id) ?? ALL_ALONG;
        if (!known) {
          const joined = createPlayhead(CHANGE_SECONDS, CHANGE_SECONDS, open && animated && !layout.appears ? 0 : 1);
          joined.go(1, animated);
          guests.set(id, {
            target: copyPose(createPose(), target),
            before: createPose(),
            joined,
            shift: createPlayhead(CHANGE_SECONDS, CHANGE_SECONDS, 1),
            timing,
          });
          continue;
        }
        known.joined.go(1, animated);
        if (
          known.target.position.equals(target.position) &&
          known.target.quaternion.equals(target.quaternion) &&
          known.target.scale === target.scale
        )
          continue;
        copyPose(known.before, targetOf(known));
        copyPose(known.target, target);
        known.shift.hold(open && animated ? 0 : 1);
        known.shift.go(1, animated);
        if (!open) known.timing = timing;
      }
    },
    hold(owner, progress) {
      const floor = floors.get(owner)!;
      if (floor.progress.position() === progress && floor.progress.goal() === progress) return;
      floor.progress.hold(progress);
      stale = true;
    },
    progress: owner => floors.get(owner)!.progress.position(),
    step(seconds) {
      let moved = stale;
      for (const { progress, guests } of floors.values()) {
        const before = progress.position();
        progress.step(seconds);
        if (progress.position() !== before) moved = true;
        for (const [id, { joined, shift }] of guests) {
          const wasIn = joined.position(),
            wasAt = shift.position();
          joined.step(seconds);
          shift.step(seconds);
          if (joined.position() !== wasIn || shift.position() !== wasAt) moved = true;
          if (joined.position() === 0 && joined.goal() === 0) guests.delete(id);
        }
        if (progress.position() === 0 && progress.goal() === 0) guests.clear();
      }
      if (moved) place();
      return moved;
    },
    refresh() {
      if (away.size) {
        stale = true;
      }
    },
    recall() {
      if (!away.size) return;
      for (const id of away.keys()) rack.restore(id);
      away.clear();
      stale = true;
    },
    busy: () => away.size > 0,
    poseOf: (id, into) => locate(id, into) && into,
  };
}
