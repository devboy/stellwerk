import * as THREE from 'three';
import { createRope, pointAlong, type Point3, type Rope } from '../hardware/rope.ts';
import { createCableBatch } from './cableBatch.ts';
import { createCableBody, plugTail, ropeEnd, type CableBody } from './cableBody.ts';
import { createCableRims, type CableRims } from './cableRim.ts';
import { createContactShadows, type ContactShadows } from './contactShadows.ts';
import { CABLE_CLEARANCE, routeCable, type CableAnchor } from './cableRoute.ts';
import type { Obstacle } from './obstacles.ts';
import { createPlugShapes } from './plugShapes.ts';

/** A cable that connects two jacks: it hangs at rest between them, and gets there smoothly from wherever it was. */
export type CableRender = Pick<
  CableBody,
  | 'object'
  | 'centers'
  | 'revision'
  | 'opacity'
  | 'press'
  | 'plugMeshes'
  | 'pose'
  | 'style'
  | 'emphasis'
  | 'inLight'
  | 'glow'
  | 'rim'
  | 'dress'
  | 'fade'
  | 'dispose'
> & {
  /** Hangs the cable between two jacks. */
  route(start: CableAnchor, end: CableAnchor, routeIndex: number, obstacles?: readonly Obstacle[]): void;
  /** Hangs it like `route`, but starts from the line it had in the user's hand; `lifts` say how far its plugs were out. */
  receive(
    from: readonly Point3[],
    lifts: readonly [number, number],
    start: CableAnchor,
    end: CableAnchor,
    routeIndex: number,
    obstacles?: readonly Obstacle[],
  ): void;
  /** Moves the ends of a routed cable and bends the rest along, as a stand-in until it is routed again. */
  stretch(start: CableAnchor, end: CableAnchor): void;
  settle(elapsedMs: number, motion?: CableMotion): boolean;
  /** Lets a routed cable hang and swing between jacks that move, until it is routed or received again. */
  swing(start: CableAnchor, end: CableAnchor, obstacles: readonly Obstacle[], swings: boolean): void;
  /** The line it swings along now, or null. */
  swinging(): readonly Point3[] | null;
  /** Lets a swinging cable go on. Returns whether it still moves. */
  step(seconds: number): boolean;
  /** How it hangs, whatever is drawn now: its line and what its plugs sit on. */
  hanging(): { line: readonly THREE.Vector3[]; ends: readonly [CableAnchor, CableAnchor] } | null;
};
/** Which movements to play: the sway after a module moved, and the way from the user's hand to its final shape. */
export type CableMotion = { sways: boolean; arrives: boolean };
/** Cables that are drawn together, and so have to be in one frame. */
export type CableSet = {
  create(): CableRender;
  /** Draws the cables made with `create`; it belongs where they are. */
  together: THREE.Object3D;
};
export type CableFactory = {
  createSet(): CableSet;
  createBody(): CableBody;
  rims: CableRims;
  contacts: ContactShadows;
  /** One of each thing cables are drawn with, for building the shaders before they are needed. */
  samples(): readonly THREE.Object3D[];
  dispose(): void;
};

const SWAY_MS = 300;
const PUSH_IN_MS = 170;
const SETTLE_MS = 520;

type State = {
  route: THREE.Vector3[];
  ends: readonly [CableAnchor, CableAnchor];
  obstacles: readonly Obstacle[];
  amplitude: number;
  from: { points: Point3[]; lifts: readonly [number, number] } | null;
};

function createCable(body: CableBody, leave: () => void): CableRender {
  let state: State | undefined,
    loose: { rope: Rope; ends: readonly [CableAnchor, CableAnchor] } | null = null;
  let prior: readonly [CableAnchor, CableAnchor] | undefined;
  let disposed = false;

  const atRest = ({ route, ends }: State) => body.pose(route, ends);
  const swaying = ({ route, ends, obstacles }: State, sway: number) =>
    body.pose(
      route.map((point, index) => {
        const t = index / (route.length - 1),
          moved = point.clone();
        moved.y -= sway * 16 * t * t * (1 - t) * (1 - t);
        for (const obstacle of obstacles) obstacle.pushOut(moved, CABLE_CLEARANCE);
        return moved;
      }),
      ends,
    );
  const arriving = ({ route, ends, obstacles, from }: State, elapsedMs: number) => {
    const pushed = THREE.MathUtils.smoothstep(elapsedMs / PUSH_IN_MS, 0, 1),
      settled = THREE.MathUtils.smootherstep(elapsedMs / SETTLE_MS, 0, 1);
    const lifts = from!.lifts.map(lift => lift * (1 - pushed)) as [number, number];
    const tails = ends.map((end, index) => plugTail(end, lifts[index])),
      last = route.length - 1;
    const points = route.map((rest, index) => {
      const point = new THREE.Vector3().copy(from!.points[index] as THREE.Vector3).lerp(rest, settled);
      if (index > 1 && index < last - 1) for (const obstacle of obstacles) obstacle.pushOut(point, CABLE_CLEARANCE);
      return point;
    });
    // The jacket stays on its plugs while those are still being pushed in.
    const pull = tails.map((tail, index) => tail.position.clone().sub(points[index ? last : 0]!));
    points.forEach((point, index) =>
      point
        .addScaledVector(pull[0]!, Math.max(0, 1 - index / 6))
        .addScaledVector(pull[1]!, Math.max(0, 1 - (last - index) / 6)),
    );
    body.pose(points, ends, lifts);
  };
  const hang = (start: CableAnchor, end: CableAnchor, routeIndex: number, obstacles: readonly Obstacle[]) =>
    routeCable(plugTail(start), plugTail(end), routeIndex, obstacles);

  return {
    object: body.object,
    centers: body.centers,
    plugMeshes: body.plugMeshes,
    pose: body.pose,
    glow: body.glow,
    style: body.style,
    emphasis: body.emphasis,
    inLight: body.inLight,
    rim: body.rim,
    dress: body.dress,
    fade: body.fade,
    get revision() {
      return body.revision;
    },
    get opacity() {
      return body.opacity;
    },
    press: body.press,
    hanging: () =>
      loose ? { line: body.centers, ends: loose.ends } : state ? { line: state.route, ends: state.ends } : null,
    route(start, end, routeIndex, obstacles = []) {
      if (disposed) return;
      const moved = prior
        ? Math.max(prior[0].position.distanceTo(start.position), prior[1].position.distanceTo(end.position))
        : 0;
      prior = [start, end].map(({ position, normal }) => ({ position: position.clone(), normal })) as [
        CableAnchor,
        CableAnchor,
      ];
      loose = null;
      state = {
        route: hang(start, end, routeIndex, obstacles),
        ends: [start, end],
        obstacles,
        amplitude: Math.min(7, moved * 0.12),
        from: null,
      };
      atRest(state);
    },
    receive(from, lifts, start, end, routeIndex, obstacles = []) {
      if (disposed) return;
      prior = [start, end];
      const route = hang(start, end, routeIndex, obstacles);
      state = {
        route,
        ends: [start, end],
        obstacles,
        amplitude: 0,
        from: { points: route.map((_, index) => pointAlong(from, index / (route.length - 1))), lifts },
      };
      loose = null;
      arriving(state, 0);
    },
    stretch(start, end) {
      if (disposed || !state) return;
      const [head, tail] = [plugTail(start), plugTail(end)],
        { route } = state,
        last = route.length - 1;
      const atStart = head.position.clone().sub(route[0]!),
        atEnd = tail.position.clone().sub(route[last]!);
      state = {
        ...state,
        ends: [start, end],
        amplitude: 0,
        from: null,
        route: route.map((point, index) =>
          point
            .clone()
            .addScaledVector(atStart, 1 - index / last)
            .addScaledVector(atEnd, index / last),
        ),
      };
      atRest(state);
    },
    swing(start, end, obstacles, swings) {
      if (disposed || !state) return;
      const pushOut = (point: Point3) => {
        for (const obstacle of obstacles) obstacle.pushOut(point, CABLE_CLEARANCE);
      };
      loose ??= {
        rope: createRope({ start: ropeEnd(start), end: ropeEnd(end), from: body.centers, swings, pushOut }),
        ends: [start, end],
      };
      loose.ends = [start, end];
      loose.rope.holdStart(ropeEnd(start));
      loose.rope.holdEnd(ropeEnd(end));
    },
    swinging: () => loose && loose.rope.points,
    step(seconds) {
      if (disposed || !loose?.rope.step(seconds)) return false;
      body.pose(loose.rope.points, loose.ends);
      return true;
    },
    settle(elapsedMs, { sways, arrives } = { sways: true, arrives: true }) {
      if (disposed || !state) return false;
      const duration = state.from ? SETTLE_MS : SWAY_MS;
      if (elapsedMs >= duration || (state.from ? !arrives : !sways || state.amplitude === 0)) {
        state.from = null;
        atRest(state);
        return false;
      }
      if (state.from) arriving(state, elapsedMs);
      else {
        const progress = THREE.MathUtils.clamp(elapsedMs / SWAY_MS, 0, 1);
        swaying(state, state.amplitude * Math.sin(progress * Math.PI * 2) * Math.sin(progress * Math.PI));
      }
      return true;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      leave();
      body.dispose();
    },
  };
}

/**
 * Creates cables that share plug shapes, rims, contact shadows and whatever draws them together; the factory owns those,
 * each cable owns the rest.
 */
export function createCableFactory(): CableFactory {
  const shapes = createPlugShapes(),
    rims = createCableRims(),
    contacts = createContactShadows();
  const batches: ReturnType<typeof createCableBatch>[] = [];
  const createBatch = () => {
    const batch = createCableBatch(shapes, contacts);
    batches.push(batch);
    return batch;
  };
  const createBody = () => createCableBody(shapes, rims, contacts);
  let alone: CableBody | null = null,
    sampled: ReturnType<typeof createBatch> | null = null;
  return {
    createSet() {
      const batch = createBatch();
      return {
        create() {
          const body = createBody();
          return createCable(body, batch.add(body.look));
        },
        together: batch.object,
      };
    },
    createBody,
    rims,
    contacts,
    samples: () => [(alone ??= createBody()).object, ...(sampled ??= createBatch()).samples()],
    dispose() {
      alone?.dispose();
      for (const batch of batches) batch.dispose();
      shapes.dispose();
      rims.dispose();
      contacts.dispose();
    },
  };
}
