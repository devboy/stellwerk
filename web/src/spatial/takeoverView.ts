import type * as THREE from 'three';
import type { Project } from '../generated/contracts.ts';
import type { Patched } from '../model/patched.ts';
import type { LitScene } from '../rack3d/attention.ts';
import type { CameraPose, CameraRig } from '../rack3d/cameraRig.ts';
import type { KeyPlace } from '../rack3d/lighting.ts';
import type { DeskScene } from '../views/desk.ts';
import type { FollowingCables } from './followingCables.ts';
import type { MovableRack } from './movableRack.ts';
import type { Director } from './motion/director.ts';

/** The rack as it is in the project, with everything where it belongs. */
export type RackAtHome = {
  project: Patched;
  /** The rack at hand by itself; null without one. */
  rack: Project | null;
  caseBounds: THREE.Box3;
  /** Where all of a desk takes part, what it was read from; the project is its whole wiring then. */
  desk?: DeskScene;
};

/** A view that takes the rack over, driven once per frame while it is active, and not at all otherwise. */
export type TakeoverView = {
  /** Whether it has anything away from its place, or is about to. */
  active(): boolean;
  /** Whether modules are on their way right now. */
  travelling(): boolean;
  /** The rack changed under it. Everything is where it belongs and gets back to where it was shown. */
  refresh(rack: RackAtHome, animated: boolean): void;
  /** Cables hang differently now. */
  rehang(): void;
  /** Moves on by some seconds. Tells what of the picture is out of date. */
  step(seconds: number, animated: boolean): Progress;
  light(): LitScene;
  keyLight(): KeyPlace;
};
export type Progress = { moved: boolean; redraw: boolean };
export const NOTHING_NEW: Progress = { moved: false, redraw: false };

/** What every such view works with. */
export type ViewKit = {
  rack: MovableRack;
  cables: FollowingCables;
  director: Director;
  rig: CameraRig;
  updateMatrices(): void;
  viewport(): { width: number; height: number };
  /** Asks for the next `step`. */
  wake(): void;
  /** Whether somebody has sent the camera elsewhere meanwhile, who then keeps it. */
  cameraIsAway(): boolean;
  /** Takes the camera from whoever has it. Returns where it is, or where it would have come to rest. */
  takeCamera(): CameraPose;
};
