import { TIMES } from '../design/motion.ts';
import * as THREE from 'three';
import type { CableRender } from './cables.ts';

/** Lets cables that weren't in anybody's hand come and go: their plugs are pulled out or pushed in while they fade. */
export type CableTrips = {
  /** A cable that hangs now and wasn't there before. */
  arrive(render: CableRender): void;
  /** Something else moves this cable now. */
  forget(render: CableRender): void;
  /** A cable that is gone from the patch. It belongs to this from now on. */
  leave(render: CableRender): void;
  /** Moves all of them on. Without `animated` they are there or gone at once. Returns whether any is still on its way. */
  step(now: number, animated: boolean): boolean;
  dispose(): void;
};

const LIFT_MM = 42;
type Trip = {
  render: CableRender;
  line: readonly THREE.Vector3[];
  lifted: THREE.Vector3[];
  leaves: boolean;
  since: number | null;
};

export function createCableTrips(): CableTrips {
  const trips = new Map<CableRender, Trip>(),
    lifts: [number, number] = [0, 0];
  const begin = (render: CableRender, leaves: boolean) => {
    const line = render.hanging()?.line;
    if (!line) {
      if (leaves) render.dispose();
      return;
    }
    trips.set(render, { render, line, lifted: line.map(() => new THREE.Vector3()), leaves, since: null });
    if (!leaves) render.fade(0);
  };
  /** Shows a cable with its plugs this far out, from 0 for plugged in to 1. */
  const show = ({ render, line, lifted }: Trip, out: number) => {
    const {
        ends: [start, end],
      } = render.hanging()!,
      last = line.length - 1,
      height = out * LIFT_MM;
    line.forEach((point, index) => {
      const part = index / last;
      lifted[index]!.copy(point)
        .addScaledVector(start.normal, height * (1 - part))
        .addScaledVector(end.normal, height * part);
    });
    lifts[0] = lifts[1] = height;
    render.pose(lifted, [start, end], lifts);
    render.fade(1 - out);
  };
  const finish = (trip: Trip) => {
    trips.delete(trip.render);
    if (trip.leaves) {
      trip.render.object.removeFromParent();
      trip.render.dispose();
      return;
    }
    trip.render.fade(1);
    trip.render.settle(Infinity);
  };
  return {
    arrive(render) {
      begin(render, false);
    },
    leave(render) {
      trips.delete(render);
      begin(render, true);
    },
    forget(render) {
      if (trips.delete(render)) render.fade(1);
    },
    step(now, animated) {
      if (!trips.size) return false;
      for (const trip of trips.values()) {
        trip.since ??= now;
        const part = animated ? Math.min(1, (now - trip.since) / TIMES.move) : 1;
        if (part >= 1) {
          finish(trip);
          continue;
        }
        const eased = trip.leaves ? part * part : (1 - part) ** 3;
        show(trip, eased);
      }
      return true;
    },
    dispose() {
      for (const { render, leaves } of trips.values())
        if (leaves) {
          render.object.removeFromParent();
          render.dispose();
        }
      trips.clear();
    },
  };
}
