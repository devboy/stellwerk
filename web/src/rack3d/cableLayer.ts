import * as THREE from 'three';
import type { Connection } from '../generated/contracts.ts';
import type { CableSide } from '../model/cableInHand.ts';
import type { CableEmphasis } from '../views/cableEmphasis.ts';
import type { Point3 } from '../hardware/rope.ts';
import type { CableBody } from './cableBody.ts';
import { jacketDistance, type PickCable } from './cablePicker.ts';
import type { CableAnchor } from './cableRoute.ts';
import type { RimLook } from './cableRim.ts';
import { createCableShading, type Floor } from './cableShading.ts';
import { createCableFactory, type CableFactory, type CableMotion, type CableRender } from './cables.ts';
import { createCableTrips } from './cableTrips.ts';
import { endpointKey, seatKey, type CableSeats } from './cableSeats.ts';
import type { Obstacle } from './obstacles.ts';

/** A cable that was just plugged in, as it hung in the user's hand. */
export type HandedCable = { cableId: string; points: readonly Point3[]; lifts: readonly [number, number] };

export type CableLayerInput = {
  connections: readonly Connection[];
  seats: CableSeats;
  obstacles: readonly Obstacle[];
  /** Level surfaces under the rack, which cables resting on them shade. */
  floors: readonly Floor[];
  /** The cable in the user's hand, which is drawn there. */
  inHand: string | null;
  handed: HandedCable | null;
  /** Cables at modules that are being moved. They hang loosely, and only rest on the largest things. */
  loose: { ids: ReadonlySet<string>; obstacles: readonly Obstacle[]; swings: boolean };
};

type Cable = {
  render: CableRender;
  routeIndex: number;
  jacks: string;
  look: string;
  obstacles: readonly Obstacle[];
  /** How much it stands out now, and how much it should. */
  level: number;
  wanted: number;
  shown: boolean;
  /** One of those that stand out while others are faded. */
  standsOut: boolean;
  plugs: Record<CableSide, CableAnchor>;
  rim: RimLook | null;
  /** What its plugs sat on when it was last hung. */
  hungFrom: Record<CableSide, CableAnchor>;
  /** What its plugs sit on while someone else moves it. */
  held: Record<CableSide, CableAnchor> | null;
};

/** A cable moved by someone other than the project. */
export type CablePuppet = Pick<CableBody, 'object' | 'pose' | 'emphasis' | 'inLight' | 'glow' | 'dress' | 'fade'> & {
  /** How it hangs between its jacks, from its `from` end, and what its plugs sit on. */
  line: readonly THREE.Vector3[];
  plugs: Record<CableSide, CableAnchor>;
  /** Hangs it back as it was. */
  rest(): void;
};

export type CableLayer = {
  object: THREE.Group;
  factory: CableFactory;
  /** Follows the project. Cables whose ends moved are bent along at once and hang properly after `hang`. */
  sync(input: CableLayerInput): void;
  /** Lets some cables stand out and leaves others out. Returns whether anything changed. */
  emphasise(emphasis: CableEmphasis): boolean;
  /** Puts a bright edge around these cables and no others. Returns whether anything changed. */
  setRims(rims: ReadonlyMap<string, RimLook>): boolean;
  /** Works out how waiting cables hang, for as long as there is time. Returns whether any of them changed. */
  hang(budgetMs: number): boolean;
  /** How many cables still wait for that. */
  waiting(): number;
  /** Advances the short movements after a change and reports whether any cable is still moving. */
  animate(now: number, motion: CableMotion): boolean;
  /** The cables that can be pointed at. */
  pickable(): Iterable<PickCable>;
  /** The plug a ray meets exactly as it is drawn, unless it meets a cable before it. */
  plugUnder(ray: THREE.Ray): { cableId: string; side: CableSide; distance: number } | null;
  /** The line a cable hangs along now, from its `from` end. */
  line(id: string): readonly THREE.Vector3[] | null;
  /** The cables for someone who moves them. Each has to be put to rest afterwards. */
  puppets(): ReadonlyMap<string, CablePuppet>;
  stats(): { count: number; missing: string[]; highlighted: number };
  dispose(): void;
};

const FADE_S = 0.14;

const near = (a: THREE.Vector3, b: THREE.Vector3) =>
  Math.abs(a.x - b.x) < 1e-4 && Math.abs(a.y - b.y) < 1e-4 && Math.abs(a.z - b.z) < 1e-4;
const sameSeat = (a: CableAnchor, b: CableAnchor) =>
  near(a.position, b.position) &&
  near(a.normal, b.normal) &&
  (a.exit && b.exit ? near(a.exit, b.exit) : a.exit === b.exit);

export function createCableLayer(): CableLayer {
  const object = new THREE.Group();
  object.name = 'patch-cables';
  const factory = createCableFactory(),
    trips = createCableTrips();
  const shading = createCableShading(factory.contacts);
  object.add(shading.object, factory.together);
  let floors: readonly Floor[] = [];
  const cables = new Map<string, Cable>();
  /** Those that can be seen shade each other and what lies under them. */
  const shade = () =>
    shading.update(
      [...cables.values()].flatMap(({ render, shown }) => (shown && render.object.visible ? [render] : [])),
      floors,
    );
  const waiting = new Map<string, () => void>();
  const movedAt = new Map<string, number>();
  let missing: string[] = [],
    animatedAt = 0;
  /** The cables that are there from the beginning don't arrive one by one. */
  let started = false;

  const remove = (id: string) => {
    const cable = cables.get(id);
    if (!cable) return;
    // The user's own hand has taken it out already, and what isn't drawn has no way to go.
    if (cable.shown && cable.render.object.visible && !cable.held) trips.leave(cable.render);
    else {
      trips.forget(cable.render);
      object.remove(cable.render.object);
      cable.render.dispose();
    }
    cables.delete(id);
    movedAt.delete(id);
    waiting.delete(id);
  };
  /** Cables differ a little in how they hang. Each keeps its own way, whatever is added or removed around it. */
  const freeRouteIndex = () => {
    const used = new Set([...cables.values()].map(({ routeIndex }) => routeIndex));
    let index = 0;
    while (used.has(index)) index += 1;
    return index;
  };

  return {
    object,
    factory,
    sync({ connections, seats, obstacles, floors: under, inHand, handed, loose }) {
      floors = under;
      missing = [];
      const present = new Set(connections.map(({ id }) => id));
      for (const id of [...cables.keys()]) if (!present.has(id)) remove(id);
      for (const connection of connections) {
        const { id } = connection,
          known = cables.get(id);
        if (id === inHand) {
          if (known) known.render.object.visible = false;
          waiting.delete(id);
          continue;
        }
        const start = seats.plugs.get(seatKey(id, 'from')),
          end = seats.plugs.get(seatKey(id, 'to'));
        if (!start || !end) {
          missing.push(id);
          if (known) known.render.object.visible = false;
          continue;
        }
        const look = connection.color ?? '#c68d57';
        const stays = !!known && sameSeat(known.hungFrom.from, start) && sameSeat(known.hungFrom.to, end),
          jacks = `${endpointKey(connection.from)}|${endpointKey(connection.to)}`;
        const render = known?.render ?? factory.create(),
          routeIndex = known?.routeIndex ?? freeRouteIndex();
        if (!known) {
          object.add(render.object);
          render.object.visible = false;
        }
        const swinging = known && render.swinging(),
          swings = known && render.hanging() && loose.ids.has(id);
        if (swings) {
          render.swing(start, end, loose.obstacles, loose.swings);
          render.inLight(true);
          movedAt.delete(id);
          waiting.delete(id);
        } else if (handed?.cableId === id) {
          render.receive(handed.points, handed.lifts, start, end, routeIndex, obstacles);
          render.object.visible = true;
          movedAt.set(id, performance.now());
          waiting.delete(id);
        } else if (swinging) {
          // Its modules have arrived. It swings on until its turn to be hung, as working out how takes a while.
          waiting.set(id, () => {
            // What stands out may have changed while it waited.
            render.inLight(cables.get(id)!.standsOut);
            render.receive(render.swinging() ?? render.centers, [0, 0], start, end, routeIndex, obstacles);
            movedAt.set(id, performance.now());
          });
        } else if (!known || !stays || known.obstacles !== obstacles) {
          // A plug that only came to sit higher or lower in its stack lets the cable follow smoothly.
          const restacked =
            known && render.object.visible && !stays && known.jacks === jacks && known.obstacles === obstacles;
          const line = restacked ? render.centers.map(point => point.clone()) : null;
          if (!line) render.stretch(start, end);
          waiting.set(id, () => {
            if (line) render.receive(line, [0, 0], start, end, routeIndex, obstacles);
            else render.route(start, end, routeIndex, obstacles);
            render.object.visible = true;
            if (known || !started) movedAt.set(id, performance.now());
            else trips.arrive(render);
          });
        } else if (!waiting.has(id)) render.object.visible = true;
        if (known?.look !== look) render.style(look);
        cables.set(id, {
          render,
          routeIndex,
          hungFrom: stays ? known.hungFrom : { from: start, to: end },
          jacks,
          look,
          obstacles,
          level: known?.level ?? 1,
          wanted: known?.wanted ?? 1,
          shown: known?.shown ?? true,
          standsOut: known?.standsOut ?? false,
          plugs: { from: start, to: end },
          rim: known?.rim ?? null,
          held: known?.held ?? null,
        });
      }
    },
    emphasise({ lit, shown }) {
      let changed = false;
      for (const [id, cable] of cables) {
        const wanted = !lit || lit.has(id) ? 1 : 0,
          visible = !shown || shown.has(id),
          standsOut = !!lit?.has(id);
        if (wanted === cable.wanted && visible === cable.shown && standsOut === cable.standsOut) continue;
        if (standsOut !== cable.standsOut) cable.render.inLight(standsOut);
        cable.standsOut = standsOut;
        cable.wanted = wanted;
        cable.shown = visible;
        if (visible) object.add(cable.render.object);
        else object.remove(cable.render.object);
        changed = true;
      }
      return changed;
    },
    setRims(rims) {
      let changed = false;
      for (const [id, cable] of cables) {
        const rim = rims.get(id) ?? null;
        if (rim === cable.rim) continue;
        cable.rim = rim;
        cable.render.rim(rim);
        changed = true;
      }
      return changed;
    },
    hang(budgetMs) {
      started ||= waiting.size === 0;
      const until = performance.now() + budgetMs,
        before = waiting.size;
      for (const [id, route] of waiting) {
        route();
        waiting.delete(id);
        if (performance.now() >= until) break;
      }
      if (before > 0) shade();
      return before > 0;
    },
    waiting: () => waiting.size,
    animate(now, motion) {
      for (const [id, startedAt] of movedAt) {
        // Someone else moves it; it hangs as it should once it is put to rest.
        if (cables.get(id)?.held) {
          movedAt.delete(id);
          continue;
        }
        if (!cables.get(id)?.render.settle(now - startedAt, motion)) movedAt.delete(id);
      }
      const seconds = Math.min(0.05, (now - animatedAt) / 1000);
      animatedAt = now;
      let fading = false;
      for (const cable of cables.values()) {
        if (cable.level === cable.wanted) continue;
        const step = seconds / FADE_S;
        cable.level =
          !motion.arrives || Math.abs(cable.wanted - cable.level) <= step
            ? cable.wanted
            : cable.level + Math.sign(cable.wanted - cable.level) * step;
        cable.render.emphasis(cable.level);
        fading = true;
      }
      let swinging = false;
      for (const { render, held } of cables.values()) if (!held && render.step(seconds)) swinging = true;
      const travelling = trips.step(now, motion.arrives);
      shade();
      return movedAt.size > 0 || fading || swinging || travelling;
    },
    *pickable() {
      for (const [id, { render, plugs, held, shown }] of cables)
        if (shown && render.object.visible) yield { id, centers: render.centers, plugs: held ?? plugs };
    },
    plugUnder(ray) {
      const raycaster = new THREE.Raycaster();
      raycaster.ray.copy(ray);
      // Whatever draws them, their own meshes are what is pointed at.
      raycaster.layers.enableAll();
      let met: { cableId: string; side: CableSide; distance: number } | null = null,
        jacket = Infinity;
      for (const [cableId, { render, shown }] of cables) {
        if (!shown || !render.object.visible) continue;
        jacket = Math.min(jacket, jacketDistance(ray, render.centers));
        for (const [side, end] of [
          ['from', 'start'],
          ['to', 'end'],
        ] as const) {
          const [hit] = raycaster.intersectObjects([...render.plugMeshes(end)], false);
          if (hit && hit.distance < (met?.distance ?? Infinity)) met = { cableId, side, distance: hit.distance };
        }
      }
      return met && met.distance <= jacket ? met : null;
    },
    line: id => cables.get(id)?.render.centers ?? null,
    puppets: () =>
      new Map(
        [...cables]
          .filter(([, { shown }]) => shown)
          .map(([id, { render, plugs }]) => {
            const { line = [], ends = [plugs.from, plugs.to] } = render.hanging() ?? {},
              cable = () => cables.get(id);
            return [
              id,
              {
                object: render.object,
                emphasis: render.emphasis,
                inLight: render.inLight,
                glow: render.glow,
                dress: render.dress,
                fade: render.fade,
                line: line.map(point => point.clone()),
                plugs: { from: ends[0], to: ends[1] },
                pose(points, on, lifts) {
                  const own = cable();
                  if (own && own.held?.from !== on[0]) {
                    trips.forget(render);
                    own.held = { from: on[0], to: on[1] };
                  }
                  render.pose(points, on, lifts);
                },
                rest() {
                  const own = cable();
                  if (own?.render !== render) return;
                  own.held = null;
                  render.object.visible = !waiting.has(id) && !missing.includes(id);
                  render.dress(null);
                  render.emphasis(own.level);
                  render.inLight(own.standsOut);
                  render.glow(0);
                  render.fade(1);
                  render.settle(Infinity);
                },
              },
            ];
          }),
      ),
    stats: () => ({
      count: cables.size,
      missing,
      highlighted: [...cables.values()].filter(({ shown, wanted }) => shown && wanted === 1).length,
    }),
    dispose() {
      for (const { render } of cables.values()) {
        trips.forget(render);
        render.dispose();
      }
      cables.clear();
      trips.dispose();
      shading.dispose();
      factory.dispose();
    },
  };
}
