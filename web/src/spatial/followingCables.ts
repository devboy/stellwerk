import * as THREE from 'three';
import type { Patched } from '../model/patched.ts';
import { plugTail } from '../rack3d/cableBody.ts';
import type { CableLayer, CablePuppet } from '../rack3d/cableLayer.ts';
import type { CableAnchor } from '../rack3d/cableRoute.ts';
import type { MovableRack } from './movableRack.ts';

type Pair<Item> = readonly [Item, Item];

/** A cable whose plugs stay in their jacks wherever their modules go. */
export type FollowingCable = {
  id: string;
  /** Its place in the patch, for whoever wants neighbours to differ. */
  index: number;
  puppet: CablePuppet;
  instanceIds: Pair<string>;
  /** What its plugs sit on, in the space of their modules. */
  jacks: Pair<CableAnchor>;
  /** Where those are once the modules have left their places: the same, unless a jack moves on its own thing. */
  away: Pair<CableAnchor>;
  /** The same in the world, as last drawn. */
  seats: Pair<CableAnchor>;
  /** The line it was last drawn along, from its `from` end, and how long that is. */
  points: readonly THREE.Vector3[];
  length: number;
};

export type FollowingCables = {
  /** Fixes all cables to their modules. Every module has to be known to the rack, and every cable has to hang. */
  read(project: Patched): void;
  all(): Iterable<FollowingCable>;
  get(id: string): FollowingCable | undefined;
  /**
   * Gives a cable a line of its own for when its modules are somewhere else, from tail to tail of its plugs. It is bent
   * along to wherever they really are, just as the way it hangs is.
   */
  shape(id: string, line: readonly THREE.Vector3[] | null): void;
  /** Whether it has been given such a line. */
  shaped(id: string): boolean;
  /** Draws a cable where its modules are now: as it hangs at 0, along its own line at 1. World matrices must be current. */
  draw(cable: FollowingCable, freed: number): void;
  /** All of them are on their way, or have arrived. */
  pass(on: boolean): void;
  /** Hangs all of them back as they were. */
  rest(): void;
};

type Cable = FollowingCable & {
  tails: Pair<CableAnchor>;
  points: THREE.Vector3[];
  hanging: readonly THREE.Vector3[];
  free: readonly THREE.Vector3[] | null;
};

export function createFollowingCables(rack: MovableRack, cables: CableLayer): FollowingCables {
  const known = new Map<string, Cable>(),
    hung = new THREE.Vector3();

  /** Bends a line along so that it runs between these ends. */
  const bend = (into: THREE.Vector3, line: readonly THREE.Vector3[], [start, end]: Pair<CableAnchor>, part: number) => {
    const last = line.length - 1,
      place = part * last,
      index = Math.min(last - 1, Math.floor(place)),
      first = line[0]!,
      final = line[last]!,
      rest = 1 - part;
    into.lerpVectors(line[index]!, line[index + 1]!, place - index);
    into.x += (start.position.x - first.x) * rest + (end.position.x - final.x) * part;
    into.y += (start.position.y - first.y) * rest + (end.position.y - final.y) * part;
    into.z += (start.position.z - first.z) * rest + (end.position.z - final.z) * part;
    return into;
  };

  return {
    read(project) {
      const puppets = cables.puppets(),
        before = new Map(known);
      known.clear();
      project.patch.connections.forEach(({ id, from, to }, index) => {
        const puppet = puppets.get(id);
        if (!puppet?.line.length) return;
        const local = (instanceId: string, anchor: CableAnchor) => toLocal(anchor, rack.homeMatrix(instanceId)),
          { plugs, line } = puppet;
        const jacks = [local(from.instanceId, plugs.from), local(to.instanceId, plugs.to)] as const;
        known.set(id, {
          id,
          index,
          puppet,
          instanceIds: [from.instanceId, to.instanceId],
          jacks,
          away: [
            rack.awayJack(from.instanceId, from.portId) ?? jacks[0],
            rack.awayJack(to.instanceId, to.portId) ?? jacks[1],
          ],
          seats: [copyAnchor(plugs.from), copyAnchor(plugs.to)],
          tails: [copyAnchor(plugs.from), copyAnchor(plugs.to)],
          hanging: line,
          points: line.map(() => new THREE.Vector3()),
          free: before.get(id)?.free ?? null,
          length: 0,
        });
      });
    },
    all: () => known.values(),
    get: id => known.get(id),
    shape(id, line) {
      const cable = known.get(id);
      if (cable) cable.free = line;
    },
    shaped: id => !!known.get(id)?.free,
    draw(cable, freed) {
      const own = cable as Cable,
        { seats, tails, jacks, away, instanceIds, hanging, free, points, puppet } = own;
      for (let side = 0; side < 2; side += 1) {
        const object = rack.object(instanceIds[side]!),
          jack = jacks[side]!,
          moved = away[side]!;
        if (object)
          toWorld(seats[side]!, moved === jack || freed <= 0 ? jack : between(jack, moved, freed), object.matrixWorld);
        plugTail(seats[side]!, 0, tails[side]);
      }
      const last = points.length - 1;
      own.length = 0;
      for (let index = 0; index <= last; index += 1) {
        const point = points[index]!,
          part = index / last;
        bend(point, hanging, tails, part);
        if (free && freed > 0) point.lerp(bend(hung, free, tails, part), freed);
        if (index) own.length += point.distanceTo(points[index - 1]!);
      }
      puppet.pose(points, seats);
    },
    pass: cables.pass,
    rest() {
      for (const { puppet } of known.values()) puppet.rest();
    },
  };
}

const inverse = new THREE.Matrix4();
const mid = { position: new THREE.Vector3(), normal: new THREE.Vector3() };
/** A jack on its way from one place on its thing to another. */
function between(a: CableAnchor, b: CableAnchor, part: number): CableAnchor {
  mid.position.lerpVectors(a.position, b.position, part);
  mid.normal.lerpVectors(a.normal, b.normal, part).normalize();
  return mid;
}
const copyAnchor = ({ position, normal, exit, socket }: CableAnchor): CableAnchor => ({
  position: position.clone(),
  normal: normal.clone(),
  ...(exit && { exit: exit.clone() }),
  ...(socket && { socket }),
});
function toLocal(anchor: CableAnchor, home: THREE.Matrix4 | null): CableAnchor {
  const local = copyAnchor(anchor);
  if (home) toWorld(local, anchor, inverse.copy(home).invert());
  return local;
}
/** Takes what a plug sits on along with its module. */
function toWorld(into: CableAnchor, { position, normal, exit }: CableAnchor, matrix: THREE.Matrix4): CableAnchor {
  into.position.copy(position).applyMatrix4(matrix);
  into.normal.copy(normal).transformDirection(matrix);
  if (exit) into.exit!.copy(exit).transformDirection(matrix);
  return into;
}
export const anchorIn = (jack: CableAnchor, matrix: THREE.Matrix4) => toWorld(copyAnchor(jack), jack, matrix);
