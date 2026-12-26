import * as THREE from 'three';
import { EXTERNAL_BOX, type ExternalGear } from '../rack3d/externalGear.ts';
import { panelSize } from '../rack3d/faceplates.ts';
import type { ModuleLayer } from '../rack3d/moduleLayer.ts';
import type { DirectedRack } from './motion/director.ts';
import { copyPose, createPose, poseOf, type PanelSize, type Pose } from './motion/pose.ts';

/**
 * The modules in the rack and the gear beside it, as things that can be somewhere else for a while. Poses and frames are
 * the rack's own, so that the views don't care where it stands; matrices are of the world, as the objects are.
 */
export type MovableRack = DirectedRack & {
  /** Takes note of where everything belongs. Everything has to be there, with current world matrices. */
  settle(): void;
  ids(): Iterable<string>;
  /** Where a module is seen now, whether it belongs there or not. */
  seenAt(id: string, into: Pose): void;
  size(id: string): PanelSize | null;
  /** How much room it takes to look at: its panel, or for gear the box around that, which has the same middle. */
  outline(id: string): PanelSize | null;
  /** The object a module's jacks are fixed to. */
  object(id: string): THREE.Object3D | null;
  /** Its world matrix when the module is where it belongs. */
  homeMatrix(id: string): THREE.Matrix4 | null;
  /** The matrix its object has when the panel is seen in this frame. The two differ for modules that are mounted upside down. */
  asSeen(id: string, frame: THREE.Matrix4): THREE.Matrix4;
  /** From the middle of its front, as it is seen, into the world as it is now. */
  middleOf(id: string): THREE.Matrix4;
};

type Part = {
  object: THREE.Object3D;
  size: PanelSize;
  outline: PanelSize;
  pose: Pose;
  matrix: THREE.Matrix4;
  turned: boolean;
  place(frame: THREE.Matrix4): void;
  restore(): void;
};

const upsideDown = new THREE.Matrix4(),
  toRack = new THREE.Matrix4(),
  frame = new THREE.Matrix4(),
  middle = new THREE.Matrix4(),
  extent = new THREE.Vector3();

export function createMovableRack(
  modules: ModuleLayer,
  external: ExternalGear,
  stands: () => THREE.Matrix4,
): MovableRack {
  const parts = new Map<string, Part>();
  return {
    settle() {
      parts.clear();
      toRack.copy(stands()).invert();
      for (const {
        instance: { id, rotationDeg },
        definition,
        object: { group },
      } of modules.all()) {
        const size = panelSize(definition),
          place = { kind: 'air' as const, frame: new THREE.Matrix4() };
        frame.multiplyMatrices(toRack, group.matrixWorld);
        if (rotationDeg === 180)
          frame.multiply(upsideDown.makeRotationZ(Math.PI).setPosition(size.width, -size.height, 0));
        parts.set(id, {
          object: group,
          size,
          outline: size,
          turned: rotationDeg === 180,
          pose: poseOf(createPose(), frame, size),
          matrix: group.matrixWorld.clone(),
          place(next) {
            place.frame.multiplyMatrices(stands(), next);
            modules.preview(id, place);
          },
          restore() {
            modules.restore([id]);
          },
        });
      }
      for (const { instanceId, object, width, height } of external.panels()) {
        const size = { width, height },
          outline = { width: width + EXTERNAL_BOX.rim * 2, height: height + EXTERNAL_BOX.rim * 2 },
          matrix = object.matrixWorld.clone(),
          local = object.matrix.clone();
        parts.set(instanceId, {
          object,
          size,
          outline,
          matrix,
          turned: false,
          pose: poseOf(createPose(), frame.multiplyMatrices(toRack, matrix), size),
          place(next) {
            next.decompose(object.position, object.quaternion, object.scale);
          },
          restore() {
            local.decompose(object.position, object.quaternion, object.scale);
          },
        });
      }
    },
    ids: () => parts.keys(),
    seenAt(id, into) {
      const part = parts.get(id);
      if (!part) return;
      this.middleOf(id).premultiply(toRack.copy(stands()).invert()).decompose(into.position, into.quaternion, extent);
      into.scale = extent.x;
    },
    size: id => parts.get(id)?.size ?? null,
    outline: id => parts.get(id)?.outline ?? null,
    object: id => parts.get(id)?.object ?? null,
    homeMatrix: id => parts.get(id)?.matrix ?? null,
    asSeen(id, seen) {
      const part = parts.get(id);
      return part?.turned
        ? seen.clone().multiply(upsideDown.makeRotationZ(Math.PI).setPosition(part.size.width, -part.size.height, 0))
        : seen;
    },
    middleOf(id) {
      const part = parts.get(id);
      if (!part) return middle.identity();
      middle
        .copy(part.object.matrixWorld)
        .multiply(upsideDown.makeTranslation(part.size.width / 2, -part.size.height / 2, 0));
      return part.turned ? middle.multiply(upsideDown.makeRotationZ(Math.PI)) : middle;
    },
    home(id, into) {
      const part = parts.get(id);
      if (part) copyPose(into, part.pose);
      return part?.size ?? null;
    },
    place(id, next) {
      parts.get(id)?.place(next);
    },
    restore(id) {
      parts.get(id)?.restore();
    },
  };
}
