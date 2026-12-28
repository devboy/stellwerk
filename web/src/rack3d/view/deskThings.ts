import type * as THREE from 'three';
import type { Place, Project } from '../../generated/contracts.ts';
import type { DeskScene, ThingView } from '../../views/desk.ts';
import type { createCaseKit } from '../body/kit.ts';
import { createGearUnit, type GearUnit } from './gearUnit.ts';
import type { HardwareLibraries } from './hardware.ts';
import { createRackModel, type RackModel } from './rackModel.ts';
import type { Unit } from './unit.ts';

/** Something that stands on the desk, where it stands. Null is the id of a rack that has no desk. */
export type Standing = { id: string | null; place: Place } & (
  { kind: 'rack'; unit: RackModel } | { kind: 'gear'; unit: GearUnit }
);

/**
 * What stands on the desk, built. One unit for each thing, kept as long as the thing is there, so that taking another
 * rack at hand builds nothing anew.
 */
export type DeskThings = {
  /** All of it as the desk has it now, the first thing first. */
  update(): readonly Standing[];
  /** The same as last worked out. */
  standing(): readonly Standing[];
  /** The rack that everything about one rack works on; null on a desk without one. */
  hand(): RackModel | null;
  /** The one with this id. */
  of(thing: string): Standing | undefined;
  dispose(): void;
};

export type DeskThingParts = {
  /** What all units hang in. */
  instruments: THREE.Object3D;
  libraries: HardwareLibraries;
  caseKit: ReturnType<typeof createCaseKit>;
  /** `project` is that of the rack at hand, null without one. */
  props(): { project: Project | null; faceplateOpacity: number; desk: DeskScene | null };
  /** Another rack is at hand now. */
  onHand(): void;
};

type Built = { id: string | null; view: ThingView | null } & (
  { kind: 'rack'; unit: RackModel } | { kind: 'gear'; unit: GearUnit }
);

export function createDeskThings({ instruments, libraries, caseKit, props, onHand }: DeskThingParts): DeskThings {
  const buildRack = (id: string | null): Built & { kind: 'rack' } => {
    const project = props().project;
    const built: Built & { kind: 'rack' } = {
      id,
      view: null,
      kind: 'rack',
      unit: createRackModel({
        libraries,
        caseKit,
        // The one at hand shows the project as the view has it, which can be another state of it than the stored one.
        // While the one at hand is leaving, its view still says what it showed.
        project: () =>
          built === hand || built.view?.kind !== 'rack' ? (props().project ?? project!) : built.view.project,
        faceplateOpacity: () => props().faceplateOpacity,
        onDesk: () => built.view?.footprint,
      }),
    };
    instruments.add(built.unit.object);
    return built;
  };
  const buildGear = (view: ThingView): Built => {
    const built: Built & { kind: 'gear' } = {
      id: view.id,
      view,
      kind: 'gear',
      unit: createGearUnit({
        libraries,
        device() {
          const shown = built.view as ThingView & { kind: 'gear' };
          return { id: shown.id, gear: shown.gear, values: shown.values };
        },
      }),
    };
    instruments.add(built.unit.object);
    return built;
  };
  const takeAway = ({ unit }: Built) => {
    instruments.remove(unit.object);
    unit.dispose();
  };

  type BuiltRack = Built & { kind: 'rack' };
  const alone = (rack: BuiltRack): Standing => ({ id: null, place: { x: 0, z: 0 }, kind: 'rack', unit: rack.unit });
  let hand: BuiltRack | null = props().project ? buildRack(null) : null;
  let built: readonly Built[] = hand ? [hand] : [],
    standing: readonly Standing[] = hand ? [alone(hand)] : [];

  return {
    update() {
      const { desk, project } = props(),
        before = new Map(built.map(item => [item.id, item])),
        was = hand;
      let next: Built[];
      if (!desk) {
        hand = project ? (hand ?? buildRack(null)) : null;
        if (hand) {
          hand.id = null;
          hand.view = null;
        }
        next = hand ? [hand] : [];
        standing = hand ? [alone(hand)] : [];
      } else {
        // A rack that had no desk until now is the one at hand on it.
        const lone = before.get(null);
        if (lone && desk.atHand !== null && !before.has(desk.atHand)) {
          before.delete(null);
          before.set(desk.atHand, Object.assign(lone, { id: desk.atHand }));
        }
        next = desk.things.map(view => {
          const known = before.get(view.id);
          if (known?.kind === view.kind) return Object.assign(known, { view });
          return view.kind === 'gear' ? buildGear(view) : Object.assign(buildRack(view.id), { view });
        });
        hand = next.find((item): item is BuiltRack => item.id === desk.atHand && item.kind === 'rack') ?? null;
        standing = next.map((item, index): Standing => ({ ...item, place: desk.things[index]!.place }));
      }
      const kept = new Set(next);
      for (const item of built) if (!kept.has(item)) takeAway(item);
      built = next;
      if (hand !== was) onHand();
      return standing;
    },
    standing: () => standing,
    hand: () => hand?.unit ?? null,
    of: thing => standing.find(({ id }) => id === thing),
    dispose() {
      for (const item of built) takeAway(item);
    },
  };
}
