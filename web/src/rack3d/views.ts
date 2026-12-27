import type { Endpoint } from '../generated/contracts.ts';
import * as THREE from 'three';
import type { Project } from '../generated/contracts.ts';
import { bodyOf } from './body/bodies.ts';
import type { CameraPose } from './cameraRig.ts';
import type { WorkspaceLayout } from './workspaceLayout.ts';

export type RackView = 'isometric' | 'front' | 'side';
export type Framing =
  | { kind: 'rack'; view: RackView }
  | { kind: 'studio' }
  | { kind: 'module'; id: string }
  | { kind: 'modules'; ids: readonly string[] }
  | { kind: 'holder' }
  | { kind: 'home' }
  /** All that stands on the desk, seen from in front of it. */
  | { kind: 'desk' }
  /** One thing on the desk, from its own front. */
  | { kind: 'thing'; id: string }
  /** Something that arrived on the desk, with its nearest neighbour. */
  | { kind: 'added'; id: string }
  /** Jacks anywhere on the desk. */
  | { kind: 'jacks'; jacks: readonly Endpoint[] }
  | { kind: 'found' };

/**
 * The rack with the cable holder beside it, the modules on the desk and what stands next to it: where everything begins,
 * and where the camera comes home to.
 */
export const HOME_VIEW = { yaw: 0.2, pitch: 0.26, margin: 1.04 };
/** The whole desk is looked down on, so that what stands further back is seen too. */
export const DESK_VIEW = { yaw: 0.12, pitch: 0.55, margin: 1.06 };
/** A device is flat, so it is looked at from above its front. */
export const THING_VIEW = { yaw: 0.06, pitch: 0.95, margin: 1.15 };

export const RACK_VIEWS: Record<RackView, { yaw: number; pitch: number; margin: number }> = {
  isometric: { yaw: 0.34, pitch: 0.28, margin: 1.12 },
  front: { yaw: 0, pitch: 0, margin: 1.12 },
  side: { yaw: 1.24, pitch: 0.12, margin: 1.12 },
};

/** What a view of the case has to show, without anything standing around it. */
export const rackBounds = (project: Project): THREE.Box3 => bodyOf(project.case).bounds(project.case);

/** This view of the case, from as far above as the case asks for. */
export const viewOf = <View extends { pitch: number }>(project: Project, view: View): View => ({
  ...view,
  pitch: Math.max(view.pitch, bodyOf(project.case).lookDown ?? 0),
});

/** Up to this height above the floor the establishing shot has a case in the picture. */
const STUDIO_HOLDS_MM = 1500;

/** The establishing shot: a standing listener's three-quarter view with the desk, speakers, rug and ceiling lines. */
export function studioPose(layout: WorkspaceLayout, aspect: number): CameraPose {
  const { desk, floorY, caseTop } = layout;
  // A case that reaches higher than the shot was made for is looked at from further back and a little higher.
  const taller = Math.max(0, caseTop - floorY - STUDIO_HOLDS_MM);
  const horizontal = THREE.MathUtils.degToRad(88);
  const fov = THREE.MathUtils.clamp(
    THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(horizontal / 2) / Math.max(aspect, 0.4))),
    38,
    72,
  );
  return {
    target: new THREE.Vector3((desk.minX + desk.maxX) / 2 - 10, floorY + 905 + taller / 2, desk.minZ + 440),
    yaw: 0.27,
    pitch: 0.235,
    distance: 1650 + taller * 2,
    fov,
  };
}
