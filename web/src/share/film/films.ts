import * as THREE from 'three';
import { JACKET_RADIUS } from '../../rack3d/cableBody.ts';
import { createNames } from '../../model/names.ts';
import type { CaptionText } from '../darkroom/caption.ts';
import { verticalFov, type Stand } from '../darkroom/lens.ts';
import type { MoodId } from '../studio/moods.ts';
import type { Visit } from '../studio/set.ts';
import { compose, direction, heroShot, type Side, type View } from '../studio/shots.ts';
import { cableLines, faceGrid, rackFaces, wholeOf, type Of } from '../studio/subjects.ts';
import { firstPart, revealCable } from './cableReveal.ts';
import { createNameplate } from './nameplates.ts';
import { deskRoute, rackRoute } from './route.ts';

/** Where the camera stands, its lens, and the widest it may be opened. Focus and opening follow from what has to be sharp. */
export type Framing = { stand: Stand; focalMm: number; widest: number };
export type Words = CaptionText & { opacity: number };

/** One film as a pure function of time: the same second always gives the same picture, however long it takes to draw. */
export type FilmPlan = {
  view(seconds: number): Framing;
  /** What has to be sharp at that second: faceplates, cables, names. */
  sharp(seconds: number): readonly THREE.Vector3[];
  /** Puts everything where it is at that second. Returns whether shadows have to be drawn anew. */
  stage(seconds: number): boolean;
  /** What is written into the picture, if the film tells something itself. */
  words?(seconds: number): Words | null;
};
export type FilmOptions = { aspect: number; seconds: number; among: ReadonlySet<string> | null; of: Of };
export type FilmId = 'around' | 'patching' | 'signal' | 'world';
export type Film = {
  id: FilmId;
  name: string;
  /** What it is called without a rack. */
  onDesk?: string;
  /** It is made of the rack's own parts, so there is none without one. */
  needsRack?: true;
  description: string;
  seconds: number;
  mood: MoodId;
  plan(visit: Visit, options: FilmOptions): FilmPlan | null;
};

export const FILM_SECONDS = { min: 5, max: 20 } as const;

const { lerp, smoothstep, smootherstep } = THREE.MathUtils;

/** Runs evenly, with a soft start and a soft end. */
function glide(part: number, soft = 0.18): number {
  const t = THREE.MathUtils.clamp(part, 0, 1),
    full = 1 - soft;
  if (t < soft) return (t * t) / (2 * soft * full);
  if (t > full) return 1 - (1 - t) ** 2 / (2 * soft * full);
  return (t - soft / 2) / full;
}

/** A camera that swings around one point from one side to another. */
function arc(middle: View, from: Side & { closer: number }, to: Side & { closer: number }): (part: number) => Framing {
  const {
      stand: { target, eye },
      lens,
    } = middle,
    distance = eye.distanceTo(target);
  return part => {
    const away = distance * lerp(from.closer, to.closer, part);
    const position = direction({ yaw: lerp(from.yaw, to.yaw, part), pitch: lerp(from.pitch, to.pitch, part) })
      .multiplyScalar(away)
      .add(target);
    return { stand: { eye: position, target, rollRad: 0 }, focalMm: lens.focalMm, widest: lens.stop! };
  };
}

const isTall = (aspect: number) => aspect < 0.9;
/** The same points at every second, for a film whose subject stays. */
const always = (points: readonly THREE.Vector3[]) => () => points;

const around: Film = {
  id: 'around',
  name: 'Around the rack',
  onDesk: 'Around the desk',
  description: 'One slow move from side to side',
  seconds: 10,
  mood: 'golden',
  plan({ scene, project }, { aspect, seconds, of }) {
    const whole = wholeOf(scene, project, of);
    const middle = compose(whole.body(false), { yaw: 0, pitch: whole.wide ? 0.46 : 0.28 }, aspect, {
      focalMm: 50,
      stop: 2,
      fill: isTall(aspect) ? 0.88 : 0.74,
      offset: [0, isTall(aspect) ? -0.08 : -0.04],
    });
    const swing = arc(middle, { yaw: -0.72, pitch: 0.16, closer: 0.94 }, { yaw: 0.58, pitch: 0.38, closer: 1 });
    return {
      view: second => swing(glide(second / seconds)),
      sharp: always([...whole.faces(), ...whole.cables()]),
      stage: () => false,
    };
  },
};

const PATCHING = { before: 0.7, after: 2, longest: 1.5, shortest: 0.7 };

const patching: Film = {
  id: 'patching',
  name: 'Patching itself',
  description: 'Cable by cable, until the patch is complete',
  seconds: 12,
  mood: 'studio',
  plan({ scene, project }, { aspect, seconds, among, of }) {
    const whole = wholeOf(scene, project, of),
      between = whole.wide ? (scene.table()?.cables.map(({ id }) => id) ?? []) : [];
    const byTag = new Set(project?.patch.paths.flatMap(({ connectionIds }) => connectionIds)),
      puppets = scene.cables();
    const order = [
      ...new Set([...byTag, ...(project?.patch.connections.map(({ id }) => id) ?? []), ...between]),
    ].filter(id => puppets.has(id) && (!among || among.has(id)));
    if (!order.length) return null;
    const time = seconds - PATCHING.before - PATCHING.after,
      each = THREE.MathUtils.clamp((time / order.length) * 2.6, PATCHING.shortest, Math.min(PATCHING.longest, time));
    const pause = order.length > 1 ? (time - each) / (order.length - 1) : 0;
    // Seen from further above, the rack fills more of a tall picture.
    const tall = isTall(aspect),
      middle = compose(whole.body(!tall), { yaw: 0.1, pitch: tall || whole.wide ? 0.6 : 0.36 }, aspect, {
        focalMm: 50,
        stop: 2.8,
        fill: tall && !whole.wide ? 1.02 : 0.88,
        offset: [0, tall ? 0 : -0.04],
      });
    const swing = arc(
      middle,
      { yaw: 0.52, pitch: tall ? 0.78 : 0.5, closer: 0.74 },
      { yaw: 0, pitch: tall ? 0.5 : 0.3, closer: 1 },
    );
    const progressOf = (index: number, second: number) =>
      THREE.MathUtils.clamp((second - PATCHING.before - index * pause) / each, 0, 1);
    let shown = order.map(() => -1);
    for (const [id, { object }] of puppets) object.visible = !order.includes(id) && !among;
    return {
      view: second => swing(glide(second / seconds)),
      sharp: always([...whole.faces(), ...cableLines(scene, order)]),
      stage(second) {
        const next = order.map((_, index) => progressOf(index, second));
        const moved = next.map((progress, index) => progress !== shown[index]);
        order.forEach((id, index) => {
          if (moved[index]) revealCable(puppets.get(id)!, next[index]!);
        });
        shown = next;
        return moved.some(Boolean);
      },
    };
  },
};

/** What the light runs along: a cable, or the way through a module to the next one. */
type Stretch = { points: readonly THREE.Vector3[]; cableId: string | null; from: number; to: number };
const SIGNAL = {
  stations: 6,
  before: 0.7,
  after: 2.4,
  through: 0.55,
  calm: 0.55,
  away: 430,
  /** Things are larger than modules and further apart, and a cable behind them is looked at from over them. */
  overDesk: { away: 820, pitch: 0.95 },
  side: { yaw: 0.26, pitch: 0.62 } satisfies Side,
};
/** Drawn just outside the jacket, bright enough for the finish to let it shine. */
const LIGHT = { radius: JACKET_RADIUS * 1.32, strength: 3.2 };

/** Fills cables with light from one end, up to a point that moves along. */
function createLight(parent: THREE.Object3D, color: string) {
  const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(LIGHT.strength) }),
    mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  parent.add(mesh);
  return {
    fill(line: readonly THREE.Vector3[], part: number) {
      const points = firstPart(line, part);
      mesh.visible = part > 0 && points.length > 1;
      if (!mesh.visible) return;
      mesh.geometry.dispose();
      mesh.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), points.length * 3, LIGHT.radius, 14);
    },
  };
}

const signal: Film = {
  id: 'signal',
  name: 'Following a signal',
  description: 'From one to the next, along the cables',
  seconds: 14,
  mood: 'night',
  plan({ scene, project, props }, { aspect, seconds, among, of }) {
    const puppets = scene.cables(),
      whole = wholeOf(scene, project, of),
      overDesk = whole.wide ? deskRoute(scene, among, SIGNAL.stations) : [],
      path = overDesk.length || !project ? overDesk : rackRoute(scene, project, among, SIGNAL.stations);
    if (!path.length) return null;
    const travel = seconds - SIGNAL.before - SIGNAL.after - SIGNAL.through * (path.length - 1);
    // Long cables take longer, but not in proportion: a short one would flash by.
    const weights = path.map(({ id }) => Math.sqrt(new THREE.CatmullRomCurve3([...puppets.get(id)!.line]).getLength())),
      total = weights.reduce((sum, weight) => sum + weight, 0);
    const stretches: Stretch[] = [];
    let at = SIGNAL.before;
    path.forEach(({ id }, index) => {
      const { line } = puppets.get(id)!,
        before = stretches.at(-1);
      if (before) {
        stretches.push({ points: [before.points.at(-1)!, line[0]!], cableId: null, from: at, to: at + SIGNAL.through });
        at += SIGNAL.through;
      }
      const time = (travel * weights[index]!) / total;
      stretches.push({ points: line, cableId: id, from: at, to: at + time });
      at += time;
    });
    const placeAt = (second: number) => {
      const stretch = stretches.find(({ to }) => second <= to) ?? stretches.at(-1)!;
      const { points, from, to } = stretch,
        along = smoothstep(second, from, to) * (points.length - 1),
        index = Math.min(points.length - 2, Math.floor(along));
      return points[index]!.clone().lerp(points[index + 1]!, along - index);
    };
    /** The camera follows calmly: it goes where the light is on average over a moment. */
    const calmPlaceAt = (second: number) => {
      const sum = new THREE.Vector3();
      let total = 0;
      for (let step = -10; step <= 10; step += 1) {
        const weight = Math.exp(-(step * step) / 40);
        sum.addScaledVector(placeAt(second + (step / 10) * SIGNAL.calm * 1.6), weight);
        total += weight;
      }
      return sum.divideScalar(total);
    };
    const ending = heroShot(scene, project, aspect, of),
      distance = overDesk.length ? SIGNAL.overDesk.away : SIGNAL.away,
      pitch = overDesk.length ? SIGNAL.overDesk.pitch : SIGNAL.side.pitch,
      last = stretches.at(-1)!.to;
    const lights = path.map(({ id, color }) => ({ id, light: createLight(props, color ?? '#ffffff') }));
    const ids = new Set(path.map(({ id }) => id));
    for (const [id, cable] of puppets) cable.emphasis(ids.has(id) ? 1 : 0);
    let still = false;
    const stretchAt = (second: number) =>
      path.findIndex(({ id }) => second <= stretches.find(({ cableId }) => cableId === id)!.to + SIGNAL.through / 2);
    // The modules of the case stay sharp throughout.
    const always = [...rackFaces(scene, project), ...cableLines(scene, ids)];
    const sharp = path.map(({ faces }) => [...always, ...faces]);
    return {
      sharp: second => sharp[stretchAt(second)] ?? always,
      view(second) {
        const target = calmPlaceAt(second),
          turn = SIGNAL.side.yaw * Math.cos((second / seconds) * Math.PI * 1.2);
        const eye = direction({ yaw: turn, pitch }).multiplyScalar(distance).add(target),
          back = smootherstep(second, last + 0.1, seconds - 0.25);
        return {
          stand: { eye: eye.lerp(ending.stand.eye, back), target: target.lerp(ending.stand.target, back), rollRad: 0 },
          focalMm: lerp(60, ending.lens.focalMm, back),
          widest: 2.8,
        };
      },
      stage(second) {
        for (const { id, light } of lights) {
          const { points, from, to } = stretches.find(({ cableId }) => cableId === id)!;
          light.fill(points, smoothstep(second, from, to));
        }
        const first = !still;
        still = true;
        return first;
      },
      words(second) {
        const cable = path[stretchAt(second)];
        if (!cable) return null;
        const { from, to } = stretches.find(({ cableId }) => cableId === cable.id)!;
        const opacity = Math.min(
          smoothstep(second, from - 0.25, from + 0.1),
          1 - smoothstep(second, to - 0.05, to + SIGNAL.through / 2),
        );
        return { title: cable.title, detail: cable.detail, opacity };
      },
    };
  },
};

/** Out of the rack, along the signal, and home again, so that the film can run in a loop. */
/** How far below a module its name hangs, as the signal world has it. */
const NAME_BELOW_MM = 9;
const WORLD = {
  still: 0.7,
  out: 3.2,
  home: 2.4,
  side: { yaw: 0.34, pitch: 0.07 } satisfies Side,
  /** How much of its height a picture shows of a world too wide for it. */ part: 0.8,
};

const world: Film = {
  id: 'world',
  needsRack: true,
  name: 'Signal world',
  description: 'The patch leaves the rack and shows how its signals flow',
  seconds: 15,
  mood: 'studio',
  plan({ scene, project, props }, { aspect, seconds, among }) {
    const signals = scene.signals();
    if (!signals || !project) return null;
    for (const [id, cable] of scene.cables()) cable.emphasis(!among || among.has(id) ? 1 : 0);
    // The patch leaves the rack at hand, so that is what it starts from.
    const rack = heroShot(scene, project, aspect, 'rack'),
      corners = signals.corners(),
      whole = compose({ points: corners }, WORLD.side, aspect, { focalMm: 40, stop: 4, fill: 0.9 });
    const names = createNames(project),
      plates = signals.moduleIds().map(id => ({ id, plate: createNameplate(props, names.module(id)) })),
      at = new THREE.Vector3();
    const arrived = WORLD.still + WORLD.out,
      leaves = seconds - WORLD.home - WORLD.still,
      middle = whole.stand.target,
      right = new THREE.Vector3(Math.cos(WORLD.side.yaw), 0, -Math.sin(WORLD.side.yaw));
    const heights = corners.map(({ y }) => y),
      tan = Math.tan(THREE.MathUtils.degToRad(verticalFov(whole.lens.focalMm, aspect)) / 2),
      far = whole.stand.eye.distanceTo(middle);
    // The camera is as close as the height allows and passes along whatever does not fit beside each other.
    const away = Math.min(far, ((Math.max(...heights) - Math.min(...heights)) * WORLD.part) / 2 / tan + 200),
      across = corners.map(corner => corner.clone().sub(middle).dot(right)),
      beside = away * tan * aspect * 0.7;
    const [first, last] = [Math.min(0, Math.min(...across) + beside), Math.max(0, Math.max(...across) - beside)];
    const inWorld = (second: number): View => {
      const along = glide((second - WORLD.still - WORLD.out * 0.5) / (leaves + 0.6 - WORLD.still - WORLD.out * 0.5)),
        target = middle.clone().addScaledVector(right, lerp(first, last, along));
      const eye = direction({
        yaw: lerp(WORLD.side.yaw + 0.22, WORLD.side.yaw - 0.26, along),
        pitch: lerp(0.15, 0.04, along),
      })
        .multiplyScalar(away)
        .add(target);
      return { stand: { eye, target, rollRad: 0 }, lens: whole.lens };
    };
    const progressAt = (second: number) =>
      Math.min(1, Math.max(0, (second - WORLD.still) / WORLD.out)) *
      (1 - Math.min(1, Math.max(0, (second - leaves) / WORLD.home)));
    const inRack = [...rackFaces(scene, project), ...cableLines(scene)];
    // Out there, each module has its name a little below it.
    const outThere = plates.flatMap(({ id, plate }) => {
      const [bottomLeft, topLeft, bottomRight, topRight] = signals.corners([id]);
      if (!topRight) return [];
      const below = bottomLeft!
        .clone()
        .add(bottomRight!)
        .divideScalar(2)
        .addScaledVector(topLeft!.clone().sub(bottomLeft!).normalize(), -NAME_BELOW_MM);
      return [...faceGrid(bottomLeft!, topLeft!, bottomRight!, topRight), ...plate.outline(below, WORLD.side.yaw)];
    });
    // On the way, everything is between the two places.
    const underway = [...inRack, ...outThere];
    let shownProgress = -1;
    return {
      view(second) {
        const there =
            smootherstep(second, WORLD.still, arrived + 0.4) *
            (1 - smootherstep(second, leaves, seconds - WORLD.still * 0.4)),
          away = inWorld(second);
        return {
          stand: {
            eye: rack.stand.eye.clone().lerp(away.stand.eye, there),
            target: rack.stand.target.clone().lerp(away.stand.target, there),
            rollRad: 0,
          },
          focalMm: lerp(rack.lens.focalMm, away.lens.focalMm, there),
          widest: lerp(rack.lens.stop ?? 4, away.lens.stop ?? 4, there),
        };
      },
      sharp(second) {
        const progress = progressAt(second);
        return progress <= 0 ? inRack : progress >= 1 ? outThere : underway;
      },
      stage(second) {
        const progress = progressAt(second);
        signals.show(progress, second);
        // A name is there while its module passes the middle of the picture.
        const {
          stand: { target },
        } = inWorld(second);
        for (const { id, plate } of plates) {
          const place = signals.nameplate(id, at),
            aside = place ? Math.abs(at.clone().sub(target).dot(right)) / beside : Infinity;
          plate.place(at, WORLD.side.yaw, smoothstep(progress, 0.85, 1) * (1 - smoothstep(aside, 0.95, 1.35)));
        }
        const moved = progress !== shownProgress;
        shownProgress = progress;
        return moved;
      },
    };
  },
};

export const FILMS: readonly Film[] = [around, patching, signal, world];
export const filmOf = (id: FilmId): Film => FILMS.find(film => film.id === id)!;
