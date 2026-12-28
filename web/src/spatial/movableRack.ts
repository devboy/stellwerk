import * as THREE from 'three';
import type { CableAnchor } from '../rack3d/cableRoute.ts';
import type { MovablePart } from '../rack3d/view/movable.ts';
import type { DirectedRack } from './motion/director.ts';
import { copyPose, createPose, poseOf, type PanelSize, type Pose } from './motion/pose.ts';

/**
 * The modules of the rack, and what of the desk joins them, as things that can be somewhere else for a while. Poses and frames are
 * the rack's own, so that the views don't care where it stands; matrices are of the world, as the objects are.
 */
export type MovableRack = DirectedRack & {
  /** Where the rack stands in the world; poses and frames are measured from there. */
  stands(): THREE.Matrix4;
  /**
   * Takes note of where everything belongs, with current world matrices. What has been placed elsewhere keeps the note it
   * has; what has come is noted and what has gone is forgotten.
   */
  settle(): void;
  /** The rack at hand; visitors from the desk are not among them. */
  ids(): Iterable<string>;
  /** Where a module is seen now, whether it belongs there or not. */
  seenAt(id: string, into: Pose): void;
  size(id: string): PanelSize | null;
  /** The object a module's jacks are fixed to. */
  object(id: string): THREE.Object3D | null;
  /** Its world matrix when the module is where it belongs. */
  homeMatrix(id: string): THREE.Matrix4 | null;
  /** The matrix its object has when the panel is seen in this frame. */
  asSeen(id: string, frame: THREE.Matrix4): THREE.Matrix4;
  /** From the middle of its front, as it is seen, into the world as it is now. */
  middleOf(id: string): THREE.Matrix4;
  shrink(id: string): number;
  litByPoint(id: string): boolean;
  /** The room a thing takes up around its panel, in the space of its object. */
  room(id: string): THREE.Box3 | null;
  awayJack(id: string, port: string): CableAnchor | null;
  /** The way the panel with its jacks faces now, in the world. */
  facing(id: string, into: THREE.Quaternion): THREE.Quaternion;
  /** A point of its object, seen on the panel with its jacks. */
  onPanel(id: string, point: THREE.Vector3, into: THREE.Vector3): THREE.Vector3;
};

type Part = MovablePart & { pose: Pose; matrix: THREE.Matrix4 };

const toRack = new THREE.Matrix4(),
  frame = new THREE.Matrix4(),
  middle = new THREE.Matrix4(),
  local = new THREE.Matrix4(),
  turn = new THREE.Quaternion(),
  extent = new THREE.Vector3();

const KNOBS_MM = 40,
  DEEPEST_MM = 250;

export function createMovableRack(
  read: () => Iterable<readonly [string, MovablePart]>,
  stands: () => THREE.Matrix4,
): MovableRack {
  const parts = new Map<string, Part>(),
    /** What has been placed somewhere else and not been put back, by whomever. */
    elsewhere = new Set<string>();
  /** Where a thing belongs is noted only while it is there; what is elsewhere keeps the note it has. */
  const settle = () => {
    const there = [...read()];
    toRack.copy(stands()).invert();
    const noted = there.map(([id, part]): [string, Part] => {
      const known = parts.get(id);
      if (known?.object === part.object && elsewhere.has(id)) return [id, known];
      elsewhere.delete(id);
      const pose = poseOf(
        createPose(),
        frame.multiplyMatrices(toRack, part.object.matrixWorld).multiply(part.panel),
        part.size,
      );
      return [id, { ...part, matrix: part.object.matrixWorld.clone(), pose }];
    });
    parts.clear();
    for (const [id, part] of noted) parts.set(id, part);
  };
  return {
    stands,
    settle,
    ids: () => [...parts].flatMap(([id, part]) => (part.visiting ? [] : [id])),
    seenAt(id, into) {
      if (!parts.has(id)) return;
      this.middleOf(id).premultiply(toRack.copy(stands()).invert()).decompose(into.position, into.quaternion, extent);
      into.scale = extent.x;
    },
    size: id => parts.get(id)?.size ?? null,
    object: id => parts.get(id)?.object ?? null,
    homeMatrix: id => parts.get(id)?.matrix ?? null,
    asSeen(id, seen) {
      const panel = parts.get(id)?.panel;
      return panel ? seen.clone().multiply(panel.clone().invert()) : seen;
    },
    middleOf(id) {
      const part = parts.get(id);
      if (!part) return middle.identity();
      return middle
        .copy(part.object.matrixWorld)
        .multiply(part.panel)
        .multiply(local.makeTranslation(part.size.width / 2, -part.size.height / 2, 0));
    },
    shrink: id => parts.get(id)?.shrink ?? 1,
    litByPoint: id => !!parts.get(id)?.litByPoint,
    room(id) {
      const part = parts.get(id);
      if (!part) return null;
      const { width, height } = part.size,
        // A module is a panel with its knobs; a device or a speaker reaches far behind its face.
        behind = part.litByPoint ? DEEPEST_MM : 1;
      return new THREE.Box3(new THREE.Vector3(0, -height, -behind), new THREE.Vector3(width, 0, KNOBS_MM)).applyMatrix4(
        part.panel,
      );
    },
    awayJack: (id, port) => parts.get(id)?.awayJack?.(port) ?? null,
    facing(id, into) {
      const part = parts.get(id);
      if (!part) return into.identity();
      part.object.getWorldQuaternion(into);
      return part.face ? into.multiply(turn.setFromRotationMatrix(part.face)) : into;
    },
    onPanel(id, point, into) {
      const face = parts.get(id)?.face;
      into.copy(point);
      return face ? into.applyMatrix4(local.copy(face).invert()) : into;
    },
    home(id, into) {
      const part = parts.get(id);
      if (part) copyPose(into, part.pose);
      return part?.size ?? null;
    },
    place(id, next) {
      elsewhere.add(id);
      parts.get(id)?.place(frame.multiplyMatrices(stands(), next));
    },
    restore(id) {
      elsewhere.delete(id);
      parts.get(id)?.restore();
    },
  };
}
