import * as THREE from 'three';
import type { Project } from '../../generated/contracts.ts';
import type { LentScene } from '../../rack3d/lentScene.ts';
import { studioPose } from '../../rack3d/views.ts';
import { focusFor, rangeSeen } from '../darkroom/depthOfField.ts';
import { verticalFov, type Lens, type Stand } from '../darkroom/lens.ts';
import type { ShotId } from './shotList.ts';
import {
  bundleSubject,
  busiestModule,
  busiestThing,
  cableLines,
  facesOf,
  moduleSubject,
  rackFaces,
  rackSubject,
  thingSubject,
  wholeOf,
  type Of,
  type Subject,
  type Whole,
} from './subjects.ts';

/** Where the camera stands and which lens is on it. The light and the finish belong to the mood. */
export type View = { stand: Stand; lens: Lens };
type Setup = (
  scene: LentScene,
  /** The rack's; null on a desk without one. */
  project: Project | null,
  aspect: number,
  selectedId: string | null,
  whole: Whole,
) => View | null;

/** From which side something is looked at: angles in radians, seen from the subject. */
export type Side = { yaw: number; pitch: number };
export const direction = ({ yaw, pitch }: Side) =>
  new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
const sideOf = (towards: THREE.Vector3): Side => ({
  yaw: Math.atan2(towards.x, towards.z),
  pitch: Math.asin(THREE.MathUtils.clamp(towards.y, -1, 1)),
});

type Composition = {
  focalMm: number;
  stop: number | null;
  /** How much of the picture the subject may take up. */
  fill: number;
  /** Where the middle of the subject lies, as a share of half the picture from its centre. */
  offset?: readonly [number, number];
};

/** Backs off from a subject until all of it fits, and places it in the picture. */
export function compose(
  { points }: Pick<Subject, 'points'>,
  side: Side,
  aspect: number,
  { focalMm, stop, fill, offset = [0, 0] }: Composition,
): View {
  const towards = direction(side),
    forward = towards.clone().negate();
  const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize(),
    up = new THREE.Vector3().crossVectors(right, forward);
  const middle = new THREE.Box3().setFromPoints([...points]).getCenter(new THREE.Vector3());
  const tanUp = Math.tan(THREE.MathUtils.degToRad(verticalFov(focalMm, aspect)) / 2),
    tanSide = tanUp * aspect;
  const target = middle.clone(),
    relative = new THREE.Vector3();
  let distance = 100;
  // Near things move more than far ones when the camera steps aside, so the middle is found in a few rounds.
  for (let round = 0; round < 12; round += 1) {
    const seen = points.map(point => {
      relative.copy(point).sub(target);
      return { x: relative.dot(right), y: relative.dot(up), depth: relative.dot(towards) };
    });
    distance = Math.max(
      120,
      ...seen.map(({ x, y, depth }) => depth + Math.max(Math.abs(x) / tanSide, Math.abs(y) / tanUp) / fill),
    );
    const at = (axis: 'x' | 'y', tan: number) => {
      const shown = seen.map(point => point[axis] / (tan * (distance - point.depth)));
      return ((Math.min(...shown) + Math.max(...shown)) / 2) * tan * distance;
    };
    target.addScaledVector(right, at('x', tanSide)).addScaledVector(up, at('y', tanUp));
  }
  target.addScaledVector(right, -offset[0] * tanSide * distance).addScaledVector(up, -offset[1] * tanUp * distance);
  const eye = target.clone().addScaledVector(towards, distance);
  return { stand: { eye, target, rollRad: 0 }, lens: { focalMm, stop, focusMm: middle.distanceTo(eye) } };
}

const tall = (aspect: number) => aspect < 0.9;

/** Focuses and closes the lens as far as it takes to keep these points sharp. Its own opening is the widest. */
function keepSharp(view: View, points: readonly THREE.Vector3[], aspect: number): View {
  const { stand, lens } = view,
    range = rangeSeen(points, stand, lens.focalMm, aspect);
  return range && lens.stop !== null ? { stand, lens: focusFor(range, lens.focalMm, lens.stop, aspect) } : view;
}
const middleOf = ({ points }: Subject) => new THREE.Box3().setFromPoints([...points]).getCenter(new THREE.Vector3());

/** All of what is shown, with its cables. */
const allOf = (whole: Whole) => [...whole.faces(), ...whole.cables()];
/** A desk lies flat; this much further from above its things are seen. */
const above = ({ wide }: Whole, pitch: number) => (wide ? pitch + 0.22 : pitch);

/** The cables of a bundle and what they are plugged into: the rack's modules, or without one the things of the desk. */
function bundled(scene: LentScene, project: Project | null, { points }: Subject): THREE.Vector3[] {
  const ids = [...scene.cables()]
    .filter(
      ([
        ,
        {
          plugs: { from, to },
        },
      ]) => points.some(point => point.equals(from.position) || point.equals(to.position)),
    )
    .map(([id]) => id);
  return [...endsOf(scene, project, ids), ...cableLines(scene, ids)];
}

function endsOf(scene: LentScene, project: Project | null, cableIds: readonly string[]): THREE.Vector3[] {
  if (project) {
    const patched = project.patch.connections.filter(({ id }) => cableIds.includes(id));
    return facesOf(
      scene,
      patched.flatMap(({ from, to }) => [from.instanceId, to.instanceId]),
    );
  }
  const { things, cables } = scene.table()!;
  const plugged = new Set(cables.filter(({ id }) => cableIds.includes(id)).flatMap(({ from, to }) => [from, to]));
  return things.filter(({ id }) => plugged.has(id)).flatMap(({ points }) => points);
}

const SETUPS: Record<ShotId, Setup> = {
  hero: (_, __, aspect, ___, whole) => {
    const body = whole.body(!tall(aspect)),
      // A desk has room around it; one rack fills its picture.
      room = whole.wide ? 0.92 : 1,
      frame = ({ yaw, pitch }: Side, focalMm: number, fill: number, offset: [number, number]) =>
        keepSharp(
          compose(body, { yaw, pitch: above(whole, pitch) }, aspect, {
            focalMm,
            stop: 2,
            fill: fill * room,
            offset: whole.wide ? [0, offset[1] / 2] : offset,
          }),
          allOf(whole),
          aspect,
        );
    // A tall picture takes a desk from its end, so that it runs into the depth instead of across.
    if (whole.wide && tall(aspect)) return frame({ yaw: -1.02, pitch: 0.34 }, 50, 1, [0, -0.08]);
    // A story is so narrow that the rack only fills it when seen from further above.
    if (aspect < 0.7) return frame({ yaw: -0.34, pitch: 0.56 }, 50, 1.06, [0.02, -0.04]);
    if (tall(aspect)) return frame({ yaw: -0.42, pitch: 0.3 }, 50, 0.9, [-0.06, -0.12]);
    return frame({ yaw: 0.3, pitch: 0.3 }, 40, 0.9, [0, -0.03]);
  },
  front: (_, __, aspect, ___, whole) =>
    keepSharp(
      compose(whole.body(false), { yaw: 0, pitch: above(whole, 0.42) }, aspect, { focalMm: 85, stop: 4, fill: 0.9 }),
      allOf(whole),
      aspect,
    ),
  cables: (scene, project, aspect) => {
    const bundle = bundleSubject(scene);
    if (!bundle) return null;
    const middle = middleOf(bundle),
      around = [-1, 1].flatMap(x => [-1, 1].map(y => middle.clone().add(new THREE.Vector3(x * 105, y * 70 + 20, 0))));
    return keepSharp(
      compose({ points: around }, { yaw: 0.62, pitch: 0.36 }, aspect, { focalMm: 85, stop: 2.8, fill: 0.95 }),
      bundled(scene, project, bundle),
      aspect,
    );
  },
  low: (_, __, aspect, ___, whole) =>
    keepSharp(
      compose(whole.body(true), { yaw: -0.62, pitch: above(whole, 0.1) }, aspect, {
        focalMm: 35,
        stop: 2,
        // Nothing of a desk is cut off.
        fill: tall(aspect) && !whole.wide ? 1.12 : 0.9,
        offset: [0, -0.1],
      }),
      allOf(whole),
      aspect,
    ),
  along: (scene, project, aspect, _, whole) => {
    const bundle = bundleSubject(scene),
      focus = bundle ? middleOf(bundle) : middleOf(whole.body(false));
    const near = [-1, 1].flatMap(z => [-1, 1].map(y => focus.clone().add(new THREE.Vector3(0, y * 70 + 25, z * 110))));
    return keepSharp(
      compose({ points: near }, { yaw: 1.18, pitch: 0.24 }, aspect, {
        focalMm: 85,
        stop: 2,
        fill: 0.9,
        offset: [0, -0.1],
      }),
      bundle ? bundled(scene, project, bundle) : allOf(whole),
      aspect,
    );
  },
  module: (scene, project, aspect, selectedId, whole) => {
    // A chosen device is photographed as a chosen module is, and without a rack the busiest one stands for none chosen.
    const chosen = selectedId ? thingSubject(scene, selectedId) : null;
    const device = chosen ?? (project ? null : thingSubject(scene, busiestThing(scene.table()!) ?? ''));
    if (device) {
      const { yaw, pitch } = sideOf(device.facing);
      return keepSharp(
        compose(device, { yaw: yaw + 0.3, pitch }, aspect, { focalMm: 85, stop: 4, fill: 0.86 }),
        [...device.points, ...whole.cables()],
        aspect,
      );
    }
    const id = selectedId ?? (project && (busiestModule(project) ?? project.case.placements[0]?.instanceId)) ?? '',
      subject = moduleSubject(scene, id);
    if (!subject) return null;
    const { yaw, pitch } = sideOf(subject.facing);
    return keepSharp(
      compose(subject, { yaw: yaw + 0.3, pitch: Math.min(1.25, pitch * 0.82 + 0.1) }, aspect, {
        focalMm: 85,
        stop: 4,
        fill: 0.86,
      }),
      facesOf(scene, [id]),
      aspect,
    );
  },
  above: (_, __, aspect, ___, whole) =>
    compose(whole.body(!tall(aspect)), { yaw: 0, pitch: 1.02 }, aspect, {
      focalMm: 50,
      stop: null,
      fill: 0.92,
    }),
  studio: (scene, _, aspect) => {
    const { target, yaw, pitch, distance } = studioPose(scene.layout, aspect),
      towards = direction({ yaw, pitch });
    const eye = target.clone().addScaledVector(towards, tall(aspect) ? distance * 1.35 : distance * 1.1);
    return {
      stand: { eye, target, rollRad: 0 },
      lens: { focalMm: tall(aspect) ? 28 : 24, stop: null, focusMm: distance },
    };
  },
};

/** Sets up a prepared shot. Null if there is nothing of its kind to photograph. */
export const setUp = (
  id: ShotId,
  scene: LentScene,
  project: Project | null,
  aspect: number,
  selectedId: string | null = null,
  of: Of = 'desk',
): View | null => SETUPS[id](scene, project, aspect, selectedId, wholeOf(scene, project, of));
/** The one that always works. */
export const heroShot = (scene: LentScene, project: Project | null, aspect: number, of: Of = 'desk'): View =>
  setUp('hero', scene, project, aspect, null, of)!;
