import * as THREE from 'three';
import type { Definition, Instance, Project } from '../../generated/contracts.ts';
import { createCarousel, type CarouselItem } from '../../design/carousel.ts';
import {
  carouselLayout,
  carouselLight,
  type CarouselLayout,
  type CarouselScene,
} from '../../design/layouts/carouselLayout.ts';
import type { Shot } from '../../design/layouts/stage.ts';
import type { LitPlace } from '../../rack3d/attention.ts';
import { panelPlace } from '../../rack3d/attentionFor.ts';
import { panelSize } from '../../rack3d/faceplates.ts';
import type { FollowingCables } from '../followingCables.ts';
import { TIMES, glide } from '../../design/motion.ts';
import { LIT } from '../../design/scene.ts';
import { createPose, frameOf, mixPose, poseOf } from '../motion/pose.ts';
import type { StandIn, StandIns } from './standIns.ts';

export type FoundOnDesk = CarouselScene & {
  project: Project;
  /** Everything the search lists, best first, and which of it is chosen. */
  instances: readonly Instance[];
  chosen: number;
  drawn(instance: Instance): Definition | undefined;
  faceplateOpacity: number;
};

/** What a search has found stands in a row on the desk in front of the rack, and follows the chosen one. */
export type SearchView = {
  object: THREE.Object3D;
  /** Shows these from now on, or fades everything out. Returns where to look from. */
  show(found: FoundOnDesk | null): Shot | null;
  /** Takes the row down at once, for another view that needs the space. */
  close(): void;
  /** Whether anything of the search is, or is about to be, on show. */
  active(): boolean;
  /** Moves on by some seconds. Returns whether anything looks different. */
  step(seconds: number, animated: boolean): boolean;
  /** The light on what is on show. */
  places(): readonly LitPlace[];
  /** Modules of the project that stand here and therefore not where they belong. */
  borrowed(): ReadonlySet<string>;
  /** The listed module the ray meets, as its place in the list. */
  pick(ray: THREE.Ray): number | null;
  /** Pulls the row along by hand, by this part of the picture's width to the left. */
  drag(part: number): void;
  /** Lets go at this speed, in picture widths a second. Returns the place in the list it comes to rest on. */
  release(speed: number): number | null;
  /** The module shown of this kind goes from where it is to where the one in the hand is, and leaves that place to it. */
  give(definitionId: string, into: { id: string; object: THREE.Object3D }): void;
  /** Nothing is in the hand any more, so nothing is on its way there. */
  emptyHand(): void;
  dispose(): void;
};

const FADE_CABLES_SECONDS = 0.2,
  LOADED_SECONDS = 0.2;
/** How bright a panel is while its picture is on the way, as part of what it gets afterwards. */
const WAITING = 0.35;
const upsideDown = new THREE.Matrix4(),
  frame = new THREE.Matrix4(),
  local = new THREE.Ray(),
  inverse = new THREE.Matrix4(),
  hit = new THREE.Vector3();

export function createSearchView({
  standIns,
  cables,
  readRack,
}: {
  standIns: StandIns;
  cables: FollowingCables;
  /** Fixes the cables to where their modules are. */ readRack(): void;
}): SearchView {
  const carousel = createCarousel();
  let found: FoundOnDesk | null = null,
    layout: CarouselLayout | null = null,
    open = false,
    stale = false;
  let listed = new Map<string, { instance: Instance; index: number }>();
  let drawn: FoundOnDesk['drawn'];
  /** What is on show, nearest the middle first. */
  let shown: { key: string; instance: Instance; standIn: StandIn; item: CarouselItem; light: number }[] = [];
  /** How far a module that just got its picture has come up to its light. */
  const loaded = new Map<string, number>();
  let cablesSeen = 1;
  /** The one on its way into the hand. */
  let taken: {
    instance: Instance;
    into: { id: string; object: THREE.Object3D };
    from: THREE.Matrix4;
    part: number;
  } | null = null;
  const start = createPose(),
    end = createPose(),
    between = createPose();

  const towards = (value: number, goal: number, by: number) =>
    value < goal ? Math.min(goal, value + by) : Math.max(goal, value - by);

  /** Carries the taken one on towards the hand, which may move meanwhile. */
  const carry = (standIn: StandIn) => {
    const { object, width, height } = standIn.panel,
      size = { width, height },
      { from, into, part } = taken!;
    into.object.updateWorldMatrix(true, false);
    mixPose(between, poseOf(start, from, size), poseOf(end, into.object.matrixWorld, size), glide(part));
    frameOf(frame, between, size).decompose(object.position, object.quaternion, object.scale);
  };

  /** Puts the stand-ins where the row is. Returns whether any is still coming up. */
  const arrange = (seconds: number, animated: boolean) => {
    const items = [...carousel.items()].sort((a, b) => Math.abs(a.slots) - Math.abs(b.slots));
    // One that changes its place in the list is on its way out and about to come anew; there is only ever one of it.
    const byKey = new Map<string, CarouselItem>();
    for (const item of items) if (item.presence > (byKey.get(item.key)?.presence ?? -1)) byKey.set(item.key, item);
    const wanted = [...byKey.values()].flatMap(item => {
      const instance = listed.get(item.key)?.instance ?? shown.find(({ key }) => key === item.key)?.instance;
      const definition = instance && drawn(instance);
      return instance && definition && instance.id !== taken?.instance.id ? [{ instance, definition, item }] : [];
    });
    const held = taken && { instance: taken.instance, definition: drawn(taken.instance)! };
    const { standIns: present, building } = standIns.present(
      held ? [held, ...wanted] : wanted,
      found?.faceplateOpacity ?? 1,
      found?.project.instances ?? [],
    );
    let rising = building;
    shown = wanted.map(({ instance, item }) => {
      const standIn = present.get(instance.id)!,
        { width, height } = standIn.panel;
      let ready = 0;
      if (standIn.built) {
        // Those that are built as the row opens come out of the dark with it.
        ready = loaded.get(instance.id) ?? (animated ? 0 : 1);
        if (ready < 1) {
          ready = towards(ready, 1, seconds / LOADED_SECONDS);
          rising = true;
        }
        loaded.set(instance.id, ready);
      } else rising = true;
      const scale = layout!.scaleOf({ width, height });
      frameOf(frame, layout!.standing(item, { width, height }, scale), { width, height });
      if (instance.rotationDeg === 180)
        frame.multiply(upsideDown.makeRotationZ(Math.PI).setPosition(width, -height, 0));
      frame.decompose(standIn.panel.object.position, standIn.panel.object.quaternion, standIn.panel.object.scale);
      // What has no light yet, or none any more, isn't drawn at all.
      const light = carouselLight(item.slots, item.presence) * layout!.clear(item.at, width * scale);
      standIn.panel.object.visible = light > 0;
      return { key: instance.id, instance, standIn, item, light: light * (WAITING + (1 - WAITING) * ready) };
    });
    if (held) {
      const standIn = present.get(held.instance.id)!;
      carry(standIn);
      shown.push({
        key: held.instance.id,
        instance: held.instance,
        standIn,
        item: { key: held.instance.id, width: standIn.panel.width, at: 0, slots: 0, presence: 1, leaving: true },
        light: LIT.carried,
      });
    }
    standIns.object.updateWorldMatrix(true, true);
    standIns.follow();
    return rising;
  };
  const clear = () => {
    standIns.clear();
    shown = [];
    loaded.clear();
    listed.clear();
    found = null;
  };
  const arrived = () => {
    if (!taken) return;
    standIns.drop(taken.instance.id);
    shown = shown.filter(({ key }) => key !== taken!.instance.id);
    listed.delete(taken.instance.id);
    taken = null;
    stale = true;
  };

  return {
    object: standIns.object,
    show(next) {
      if (!next) {
        if (open) {
          open = false;
          stale = true;
          carousel.close();
        }
        return null;
      }
      stale = true;
      arrived();
      if (!open && !carousel.active()) {
        readRack();
        cables.read(next.project);
      }
      open = true;
      found = next;
      layout = carouselLayout(next);
      ({ drawn } = next);
      listed = new Map(next.instances.map((instance, index) => [instance.id, { instance, index }]));
      const entries = next.instances.flatMap(instance => {
        const { id } = instance,
          definition = drawn(instance);
        if (!definition) return [];
        const size = panelSize(definition);
        return [{ key: id, width: size.width * layout!.scaleOf(size) }];
      });
      carousel.list(entries, next.instances[next.chosen]?.id ?? null);
      return layout.shot;
    },
    close() {
      if (!this.active()) return;
      this.show(null);
      this.step(0, false);
    },
    active: () => open || carousel.active() || cablesSeen !== 1 || taken !== null,
    step(seconds, animated) {
      if (!this.active() && !stale) return false;
      const moved = carousel.step(seconds, animated),
        goal = open ? 0 : 1,
        fading = cablesSeen !== goal;
      if (fading) cablesSeen = towards(cablesSeen, goal, animated ? seconds / FADE_CABLES_SECONDS : 1);
      if (taken) {
        taken.part = animated ? Math.min(1, taken.part + (seconds * 1000) / TIMES.move) : 1;
        if (taken.part === 1) arrived();
      }
      if (!carousel.active() && !taken) clear();
      const rising = layout && (carousel.active() || taken) ? arrange(seconds, animated) : false;
      // Cables of the rack would hang across the list and the modules, so none is seen while the search is open.
      for (const cable of cables.all()) cable.puppet.fade(cablesSeen);
      if (!open && !carousel.active() && cablesSeen === 1) cables.rest();
      const changed = moved || fading || rising || stale || taken !== null;
      stale = false;
      return changed;
    },
    places: () =>
      shown.map(({ standIn, light }) => ({
        ...panelPlace(standIn.panel, light),
        key: `search:${standIn.panel.instanceId}`,
        direct: true,
      })),
    borrowed: () =>
      new Set([
        ...shown.flatMap(({ key, item }) => (item.presence > 0 ? [key] : [])),
        ...(taken ? [taken.into.id] : []),
      ]),
    pick(ray) {
      let nearest = Infinity,
        index: number | null = null;
      for (const { key, standIn, light } of shown) {
        const place = listed.get(key);
        if (!place || light <= 0 || !standIn.panel.object.visible || key === taken?.instance.id) continue;
        const { object, width, height } = standIn.panel;
        object.updateWorldMatrix(true, false);
        local.copy(ray).applyMatrix4(inverse.copy(object.matrixWorld).invert());
        const along = -local.origin.z / local.direction.z;
        if (!(along > 0)) continue;
        local.at(along, hit);
        if (hit.x < 0 || hit.x > width || hit.y > 0 || hit.y < -height) continue;
        const distance = hit.applyMatrix4(object.matrixWorld).distanceTo(ray.origin);
        if (distance < nearest) {
          nearest = distance;
          index = place.index;
        }
      }
      return index;
    },
    drag(part) {
      if (open && layout) carousel.drag(part * layout.seenWidth);
    },
    release(speed) {
      const key = open && layout ? carousel.release(speed * layout.seenWidth) : null;
      return (key === null ? undefined : listed.get(key)?.index) ?? null;
    },
    give(definitionId, into) {
      // A quick second click takes a module before the row has heard that it was chosen.
      const same = shown.filter(({ standIn }) => standIn.definition.id === definitionId),
        one = same.find(({ key }) => key === carousel.chosen()) ?? same[0];
      if (!one || taken) return;
      one.standIn.panel.object.updateWorldMatrix(true, false);
      taken = { instance: one.instance, into, from: one.standIn.panel.object.matrixWorld.clone(), part: 0 };
      stale = true;
    },
    emptyHand: arrived,
    dispose() {
      standIns.dispose();
    },
  };
}
