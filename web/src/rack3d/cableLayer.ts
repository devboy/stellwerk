import * as THREE from 'three';
import type { Connection } from '../generated/contracts.ts';
import type { CableSide } from '../model/cableInHand.ts';
import type { CableEmphasis } from '../views/cableEmphasis.ts';
import type { Point3 } from '../hardware/rope.ts';
import type { CableBody } from './cableBody.ts';
import { jacketDistance, type PickCable } from './cablePicker.ts';
import type { CableAnchor } from './cableRoute.ts';
import type { RimLook } from './cableRim.ts';
import { createCableShading, type CableShading, type Floor, type ShadedCable } from './cableShading.ts';
import { createCableFactory, type CableFactory, type CableMotion, type CableRender, type CableSet } from './cables.ts';
import { anchorIn, obstaclesIn, type CableFrame } from './cableFrames.ts';
import { createCableTrips } from './cableTrips.ts';
import { endpointKey, seatKey, type CableSeats } from './cableSeats.ts';
import type { Obstacle } from './obstacles.ts';

/** A cable that was just plugged in, as it hung in the user's hand. */
export type HandedCable = { cableId: string; points: readonly Point3[]; lifts: readonly [number, number] };

export type CableLayerInput = {
  connections: readonly Connection[];
  /** Which desk the cables are on. Those of another one are all new, and none is seen leaving or arriving. */
  desk: string;
  /** What a cable is, whatever it is called just now: one that only got another id is left as it hangs. */
  identity(id: string): string;
  /** The frame each cable lives in; null is the desk's, which is the world. */
  frame(connection: Connection): CableFrame | null;
  /** Cables with an end on a thing that is being carried. Between things they only stretch after it for now. */
  stretched: ReadonlySet<string>;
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

/** What is in one frame: its cables, drawn and shaded together, all moved by one matrix. */
type Space = CableSet & {
  group: THREE.Group;
  shading: CableShading;
  inverse: THREE.Matrix4;
  /** Counts how often it has moved. */
  moved: number;
  floors: readonly Floor[];
  floorsKey: string;
  obstacles: Map<readonly Obstacle[], readonly Obstacle[]>;
};

type Cable = {
  identity: string;
  space: Space;
  render: CableRender;
  routeIndex: number;
  jacks: string;
  look: string;
  /** What it was hung over: the obstacles themselves between things, the shape of its thing within one. */
  over: readonly Obstacle[] | string | null;
  /** Its line as the world has it, worked out again once it or its frame has changed. */
  inWorld: { revision: number; moved: number; centers: THREE.Vector3[] } | null;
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
  /**
   * Works out how waiting cables hang, for as long as there is time. Returns whether any of them changed. `unseen` says
   * that nothing looks at them before the last one hangs: they are then shaded once, at that point.
   */
  hang(budgetMs: number, when?: { unseen: boolean }): boolean;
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
  /** Says that whoever poses the cables has all of them on their way, or has no longer. */
  pass(on: boolean): void;
  stats(): {
    count: number;
    missing: string[];
    highlighted: number;
    /** How many times it has worked out how a cable hangs. At rest it stands still. */
    hung: number;
  };
  dispose(): void;
};

const FADE_S = 0.14;
const IDENTITY = new THREE.Matrix4();

/** A level surface as a frame sees it. Things only turn about the upright, a quarter at a time. */
function floorIn(inverse: THREE.Matrix4, { minX, maxX, minZ, maxZ, y }: Floor): Floor {
  const a = new THREE.Vector3(minX, y, minZ).applyMatrix4(inverse),
    b = new THREE.Vector3(maxX, y, maxZ).applyMatrix4(inverse);
  const round = (value: number) => Math.round(value * 10) / 10;
  return {
    minX: round(Math.min(a.x, b.x)),
    maxX: round(Math.max(a.x, b.x)),
    minZ: round(Math.min(a.z, b.z)),
    maxZ: round(Math.max(a.z, b.z)),
    y: round(a.y),
  };
}

/**
 * The one rule for when a cable is worked out anew: its plugs sit elsewhere in its frame, or what it hangs over is
 * another. Where its frame stands, what it is called and which rack is at hand play no part.
 */
export const hangsAnew = (
  known: Pick<Cable, 'hungFrom' | 'over'> | undefined,
  start: CableAnchor,
  end: CableAnchor,
  over: Cable['over'],
) => !known || !sameSeat(known.hungFrom.from, start) || !sameSeat(known.hungFrom.to, end) || known.over !== over;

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
  const spaces = new Map<string, Space>(),
    cables = new Map<string, Cable>();
  const spaceFor = (frame: CableFrame | null) => {
    const key = frame?.key ?? 'desk';
    let space = spaces.get(key);
    if (!space) {
      const group = new THREE.Group(),
        set = factory.createSet(),
        shading = createCableShading(factory.contacts);
      group.matrixAutoUpdate = false;
      group.add(shading.object, set.together);
      object.add(group);
      space = {
        ...set,
        group,
        shading,
        inverse: new THREE.Matrix4(),
        moved: 0,
        floors: [],
        floorsKey: '',
        obstacles: new Map(),
      };
      spaces.set(key, space);
    }
    return space;
  };
  /** Takes each space to where its frame is now, with the surfaces under it as they are seen from there. */
  const place = (space: Space, matrix: THREE.Matrix4, floors: readonly Floor[]) => {
    const carried = !space.group.matrix.equals(matrix);
    if (carried) {
      space.group.matrix.copy(matrix);
      space.group.matrixWorldNeedsUpdate = true;
      space.inverse.copy(matrix).invert();
      space.moved += 1;
    }
    space.obstacles.clear();
    // While it is carried about, its cables keep the shadows they have.
    if (carried && space.floorsKey) return;
    const seen = floors.map(floor => floorIn(space.inverse, floor)),
      key = JSON.stringify(seen);
    if (key === space.floorsKey) return;
    space.floorsKey = key;
    space.floors = seen;
  };
  const localObstacles = (space: Space, obstacles: readonly Obstacle[]) => {
    let local = space.obstacles.get(obstacles);
    if (!local) space.obstacles.set(obstacles, (local = obstaclesIn(space.group.matrix, space.inverse, obstacles)));
    return local;
  };
  const inWorld = (cable: Cable) => {
    const { render, space } = cable;
    if (cable.inWorld?.revision !== render.revision || cable.inWorld.moved !== space.moved)
      cable.inWorld = {
        revision: render.revision,
        moved: space.moved,
        centers: render.centers.map(point => point.clone().applyMatrix4(space.group.matrix)),
      };
    return cable.inWorld.centers;
  };
  /** All of them are on their way from one view to another. */
  let passing = false;
  /** Those that can be seen shade each other and what lies under them, frame by frame. */
  const shade = () => {
    for (const space of spaces.values()) {
      const seen: ShadedCable[] = [];
      for (const cable of cables.values())
        if (cable.space === space && cable.shown && cable.render.object.visible) seen.push(cable.render);
      space.shading.update(seen, space.floors, passing);
    }
  };
  /** The same cables, found by what draws them. */
  const byRender = new WeakMap<CableRender, Cable>();
  /** What still has to be hung, by cable; told the id the cable has when its turn comes. */
  const waiting = new Map<string, (id: string) => void>();
  const movedAt = new Map<string, number>();
  let missing: string[] = [],
    animatedAt = 0;
  /** The cables that are there from the beginning don't arrive one by one. */
  let deskShown: string | undefined;
  let started = false,
    hung = 0;

  const remove = (id: string) => {
    const cable = cables.get(id);
    if (!cable) return;
    // The user's own hand has taken it out already, and what isn't drawn has no way to go.
    if (cable.shown && cable.render.object.visible && !cable.held) trips.leave(cable.render);
    else {
      trips.forget(cable.render);
      cable.render.object.removeFromParent();
      cable.render.dispose();
    }
    cables.delete(id);
    movedAt.delete(id);
    waiting.delete(id);
  };
  /** Takes every cable away at once, as when the first one is yet to be hung. */
  const clear = () => {
    // Those on their way out as well.
    trips.dispose();
    for (const { render } of cables.values()) {
      render.object.removeFromParent();
      render.dispose();
    }
    cables.clear();
    waiting.clear();
    movedAt.clear();
    started = false;
  };
  /** Takes over the cables that are called differently now. */
  const rename = (connections: readonly Connection[], identity: (id: string) => string) => {
    const known = new Map([...cables].map(([id, cable]) => [cable.identity, id]));
    const moved = connections.flatMap(({ id }) => {
      const was = known.get(identity(id));
      if (was === undefined || was === id) return [];
      return [[id, was, cables.get(was)!, waiting.get(was), movedAt.get(was)] as const];
    });
    // All are taken out before any is put back, as one may take the name another had.
    for (const [, was] of moved) {
      cables.delete(was);
      waiting.delete(was);
      movedAt.delete(was);
    }
    for (const [id, , cable, route, startedAt] of moved) {
      cables.set(id, cable);
      if (route) waiting.set(id, route);
      if (startedAt !== undefined) movedAt.set(id, startedAt);
    }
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
    sync({ desk, connections, identity, frame, stretched, seats, obstacles, floors, inHand, handed, loose }) {
      missing = [];
      const placed = new Set<Space>();
      if (desk !== deskShown) clear();
      deskShown = desk;
      rename(connections, identity);
      const present = new Set(connections.map(({ id }) => id));
      for (const id of [...cables.keys()]) if (!present.has(id)) remove(id);
      for (const connection of connections) {
        const { id } = connection,
          own = frame(connection),
          space = spaceFor(own);
        if (!placed.has(space)) place(space, own?.matrix ?? IDENTITY, floors);
        placed.add(space);
        // One whose ends came to be in another frame is made anew there.
        if (cables.get(id) && cables.get(id)!.space !== space) remove(id);
        const known = cables.get(id);
        if (id === inHand) {
          if (known) known.render.object.visible = false;
          waiting.delete(id);
          continue;
        }
        const seated = [seats.plugs.get(seatKey(id, 'from')), seats.plugs.get(seatKey(id, 'to'))] as const;
        const [start, end] = seated.map(anchor => anchor && anchorIn(space.inverse, anchor));
        if (!start || !end) {
          missing.push(id);
          if (known) known.render.object.visible = false;
          continue;
        }
        const look = connection.color ?? '#c68d57';
        const stays = !!known && sameSeat(known.hungFrom.from, start) && sameSeat(known.hungFrom.to, end),
          jacks = `${endpointKey(connection.from)}|${endpointKey(connection.to)}`;
        const render = known?.render ?? space.create(),
          routeIndex = known?.routeIndex ?? freeRouteIndex();
        const over = own ? own.shape : obstacles,
          around = localObstacles(space, obstacles),
          dragged = !own && stretched.has(id);
        if (!known) {
          space.group.add(render.object);
          render.object.visible = false;
        }
        const swinging = known && render.swinging(),
          swings = known && render.hanging() && loose.ids.has(id);
        if (swings) {
          render.swing(start, end, localObstacles(space, loose.obstacles), loose.swings);
          render.inLight(true);
          movedAt.delete(id);
          waiting.delete(id);
        } else if (handed?.cableId === id) {
          const points = handed.points.map(({ x, y, z }) => new THREE.Vector3(x, y, z).applyMatrix4(space.inverse));
          render.receive(points, handed.lifts, start, end, routeIndex, around);
          movedAt.set(id, performance.now());
          waiting.delete(id);
        } else if (swinging) {
          // Its modules have arrived. It swings on until its turn to be hung, as working out how takes a while.
          waiting.set(id, id => {
            // What stands out may have changed while it waited.
            render.inLight(cables.get(id)!.standsOut);
            render.receive(render.swinging() ?? render.centers, [0, 0], start, end, routeIndex, around);
            movedAt.set(id, performance.now());
          });
        } else if (known && dragged && render.object.visible) {
          // It hangs properly once the thing is down.
          if (!stays) render.stretch(start, end);
          waiting.delete(id);
        } else if (!known || hangsAnew(known, start, end, over)) {
          // A plug that only came to sit higher or lower in its stack lets the cable follow smoothly.
          const restacked = known && render.object.visible && !stays && known.jacks === jacks && known.over === over;
          const line = restacked ? render.centers.map(point => point.clone()) : null;
          if (!line) render.stretch(start, end);
          waiting.set(id, id => {
            if (line) render.receive(line, [0, 0], start, end, routeIndex, around);
            else render.route(start, end, routeIndex, around);
            render.object.visible = true;
            if (known || !started) movedAt.set(id, performance.now());
            else trips.arrive(render);
          });
        }
        // One that has a line to hang by is drawn; a new one only once it has been hung.
        if (render.hanging()) render.object.visible = true;
        if (known?.look !== look) render.style(look);
        const entry: Cable = {
          identity: identity(id),
          space,
          render,
          routeIndex,
          hungFrom: stays ? known.hungFrom : { from: start, to: end },
          jacks,
          look,
          // A stretched one has still to be hung over what is there once it is down.
          over: dragged ? null : over,
          inWorld: known?.inWorld ?? null,
          level: known?.level ?? 1,
          wanted: known?.wanted ?? 1,
          shown: known?.shown ?? true,
          standsOut: known?.standsOut ?? false,
          plugs: { from: start, to: end },
          rim: known?.rim ?? null,
          held: known?.held ?? null,
        };
        cables.set(id, entry);
        byRender.set(render, entry);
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
        if (visible) cable.space.group.add(cable.render.object);
        else cable.render.object.removeFromParent();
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
    hang(budgetMs, { unseen } = { unseen: false }) {
      started ||= waiting.size === 0;
      const until = performance.now() + budgetMs,
        before = waiting.size;
      for (const [id, route] of waiting) {
        route(id);
        waiting.delete(id);
        hung += 1;
        if (performance.now() >= until) break;
      }
      // Shading compares all cables with one another, so what nobody sees yet is not shaded again with every one.
      if (before > 0 && !(unseen && waiting.size)) shade();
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
      for (const [id, cable] of cables) {
        const { render, plugs, held, shown, space } = cable;
        if (!shown || !render.object.visible) continue;
        const on = held ?? plugs;
        yield {
          id,
          centers: inWorld(cable),
          plugs: { from: anchorIn(space.group.matrix, on.from), to: anchorIn(space.group.matrix, on.to) },
        };
      }
    },
    plugUnder(ray) {
      const raycaster = new THREE.Raycaster();
      raycaster.ray.copy(ray);
      // Whatever draws them, their own meshes are what is pointed at.
      raycaster.layers.enableAll();
      let met: { cableId: string; side: CableSide; distance: number } | null = null,
        jacket = Infinity;
      for (const [cableId, cable] of cables) {
        const { render, shown } = cable;
        if (!shown || !render.object.visible) continue;
        jacket = Math.min(jacket, jacketDistance(ray, inWorld(cable)));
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
    line(id) {
      const cable = cables.get(id);
      return cable ? inWorld(cable) : null;
    },
    pass(on) {
      passing = on;
    },
    puppets: () =>
      new Map(
        [...cables]
          .filter(([, { shown }]) => shown)
          .map(([id, { render, plugs, space }]) => {
            const { line = [], ends = [plugs.from, plugs.to] } = render.hanging() ?? {},
              { matrix } = space.group,
              // It may be called differently by the time it is moved.
              cable = () => byRender.get(render);
            return [
              id,
              {
                object: render.object,
                emphasis: render.emphasis,
                inLight: render.inLight,
                glow: render.glow,
                dress: render.dress,
                fade: render.fade,
                line: line.map(point => point.clone().applyMatrix4(matrix)),
                plugs: { from: anchorIn(matrix, ends[0]), to: anchorIn(matrix, ends[1]) },
                pose(points, on, lifts) {
                  const own = cable(),
                    local = [anchorIn(space.inverse, on[0]), anchorIn(space.inverse, on[1])] as const;
                  if (own) {
                    if (!own.held) trips.forget(render);
                    own.held = { from: local[0], to: local[1] };
                  }
                  render.pose(
                    points.map(({ x, y, z }) => new THREE.Vector3(x, y, z).applyMatrix4(space.inverse)),
                    local,
                    lifts,
                  );
                },
                rest() {
                  const own = cable();
                  if (own?.render !== render) return;
                  own.held = null;
                  render.object.visible = !!render.hanging() && !missing.includes(id);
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
      hung,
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
      for (const { shading } of spaces.values()) shading.dispose();
      spaces.clear();
      factory.dispose();
    },
  };
}
