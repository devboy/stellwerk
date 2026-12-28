/**
 * What the desk shows on and above its top while something is done with its things: the squares and the outline of the
 * thing in hand, its lift, and the folded-up back of a device. It hangs in the world in desk coordinates: millimetres
 * from the middle of the first thing, x to the right, z towards the listener, y = 0 the top of the desk.
 */
import * as THREE from 'three';
import type { Point, Rect } from '../../model/desk/outline.ts';
import { yawOf } from '../../model/desk/place.ts';
import type { LitPlace } from '../attention.ts';
import type { DeskState, DeskTarget } from '../../views/desk.ts';
import type { CableAnchor } from '../cableRoute.ts';
import { createFlap } from './flap.ts';
import { createFootprint } from './footprint.ts';
import { createGrid } from './grid.ts';
import type { DeskLibraries } from './libraries.ts';
import { createPlusMark } from './plusMark.ts';
import { createLift } from './lift.ts';

/** Over the desk around the devices their light runs out without an edge. */
const DEVICE_SOFT_MM = 120;

/** What holds all devices of the desk, in its millimetres. */
function gearBounds({ things }: DeskState): THREE.Box3 | null {
  const bounds = new THREE.Box3();
  for (const thing of things) {
    if (thing.kind !== 'gear') continue;
    const { widthMm, heightMm, depthMm } = thing.gear.size,
      { x, z, turn } = thing.place,
      size = new THREE.Box3(
        new THREE.Vector3(-widthMm / 2, 0, -depthMm / 2),
        new THREE.Vector3(widthMm / 2, heightMm, depthMm / 2),
      );
    bounds.union(size.applyMatrix4(new THREE.Matrix4().makeRotationY(yawOf(turn)).setPosition(x, 0, z)));
  }
  return bounds.isEmpty() ? null : bounds;
}

export type DeskOverlay = ReturnType<typeof createDeskOverlay>;

export function createDeskOverlay(libraries: DeskLibraries) {
  const object = new THREE.Group(),
    /** What there only is with a desk; the + there is with a rack alone too. */
    onDesk = new THREE.Group(),
    plus = createPlusMark(),
    grid = createGrid(),
    footprint = createFootprint(),
    lift = createLift(),
    flaps = new Map<string, ReturnType<typeof createFlap>>();
  object.name = 'desk-overlay';
  object.add(onDesk, plus.object);
  onDesk.add(grid.object, footprint.object);
  let last: number | null = null,
    changed = false,
    /** How far up each back was when the cable ends were last hung on it. */
    hung = '',
    /** Where the devices are, while there is a cable that could go into one of them. */
    patched: THREE.Box3 | null = null;

  const drop = (id: string) => {
    const flap = flaps.get(id)!;
    onDesk.remove(flap.object);
    flap.dispose();
    flaps.delete(id);
  };

  const stance = () => [...flaps].map(([id, flap]) => `${id}:${flap.up}`).join();

  const backs = (state: DeskState, raised: readonly string[], moves: boolean) => {
    const things = new Map(state.things.map(thing => [thing.id, thing]));
    for (const up of raised) {
      const thing = flaps.has(up) ? undefined : things.get(up);
      if (thing?.kind === 'gear') {
        const flap = createFlap(libraries, thing.id, thing.gear, thing.values);
        flaps.set(thing.id, flap);
        onDesk.add(flap.object);
      }
    }
    for (const [id, flap] of flaps) {
      const thing = things.get(id);
      if (!thing) {
        drop(id);
        continue;
      }
      flap.place(thing);
      flap.mark({
        cables: state.cables,
        skipped: state.cableInHand?.cable ?? null,
      });
      flap.raise(raised.includes(id), moves);
      if (flap.down) drop(id);
    }
  };

  return {
    object,
    /** Where the + is printed, if anywhere. */
    plus(at: Point | null, near: boolean, moves: boolean) {
      plus.show(at, near, moves);
      changed = true;
    },
    /** `raised` are the devices whose backs stand up, `desk` is the top, `moves` whether the user lets things move. */
    update(state: DeskState | null, raised: readonly string[], desk: Rect, moves: boolean) {
      onDesk.visible = !!state;
      changed = true;
      if (!state) return;
      const { inHand } = state,
        held = inHand ? (state.things.find(({ id }) => id === inHand.thing) ?? null) : null;
      grid.show(held ? desk : null, held?.place ?? null, moves);
      footprint.show(held, !!inHand?.fits);
      lift.carry(held?.id ?? null, moves);
      backs(state, raised, moves);
      patched = state.cableInHand ? gearBounds(state) : null;
      changed = true;
    },
    /** What of it stands in the light while the rest is in dusk. Devices lie flat and away from the lamp, so they need all of it to be read. */
    lit(light: number): LitPlace[] {
      if (!patched) return [];
      const devices = {
        key: 'desk-devices',
        object,
        center: patched.getCenter(new THREE.Vector3()),
        half: patched.getSize(new THREE.Vector3()).multiplyScalar(0.5),
        soft: DEVICE_SOFT_MM,
        light,
      };
      return [devices, ...[...flaps.values()].map(flap => flap.lit(light))];
    },
    /** The fronts of the folded-up backs. */
    panels: () => [...flaps.values()].map(flap => flap.panel),
    /** Where a jack will be on a back that is coming up or stands; null for one on no such back. */
    risenJack: (thing: string, port: string) => flaps.get(thing)?.risen(port) ?? null,
    /** Whether every back has got where it is going. */
    backsStill: () => [...flaps.values()].every(flap => flap.still),
    /** Where the jacks of the folded-up backs are now. They hold for their devices' resting ones. */
    collectAnchors(anchors: Map<string, CableAnchor>) {
      for (const flap of flaps.values()) flap.collectAnchors(anchors);
      hung = stance();
    },
    /**
     * Whether the backs stand otherwise than when the cable ends were hung. Not than when this was last asked: a back
     * can come up, be hung on and be gone again between two frames, and its ends would be left in the air.
     */
    backsMoved: () => stance() !== hung,
    /** How far above the desk a thing is just now; what draws the things lifts them by it. */
    liftOf: (thing: string) => lift.of(thing),
    /** Moves what is under way on to `now`. True as long as the picture has to be drawn again. */
    animate(now: number): boolean {
      // The first frame after standing still is one frame long, however long ago the last one was.
      const ms = last === null ? 16 : Math.min(now - last, 50);
      let moving = lift.step(ms);
      moving = plus.step(ms) || moving;
      moving = grid.step(ms) || moving;
      for (const [id, flap] of flaps) {
        moving = flap.step(ms) || moving;
        if (flap.down) drop(id);
      }
      last = moving ? now : null;
      const draw = moving || changed;
      changed = false;
      return draw;
    },
    /** The jack or plug of a folded-up back that the pointer is on. `ray` is in the world. */
    pick(ray: THREE.Ray, reach: number): { distance: number; target: DeskTarget } | null {
      let best: { distance: number; target: DeskTarget } | null = null;
      for (const [thing, flap] of flaps) {
        const found = flap.pick(ray, reach);
        if (!found || (best && best.distance <= found.distance)) continue;
        const { plug, port } = found.jack;
        best = {
          distance: found.distance,
          target: plug ? { on: 'plug', cable: plug.cable, side: plug.side } : { on: 'jack', thing, id: port.id },
        };
      }
      return best;
    },
    dispose() {
      for (const id of [...flaps.keys()]) drop(id);
      grid.dispose();
      plus.dispose();
      footprint.dispose();
    },
  };
}
