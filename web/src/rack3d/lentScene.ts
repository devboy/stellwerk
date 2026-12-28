import * as THREE from 'three';
import type { Project } from '../generated/contracts.ts';
import type { ScenePresentation } from '../views/scene.ts';
import type { CableLayer, CablePuppet } from './cableLayer.ts';
import type { CameraPose } from './cameraRig.ts';
import type { RackLighting } from './lighting.ts';
import type { PickPanel } from './picker.ts';
import type { WorkspaceLayout } from './workspaceLayout.ts';

/** How the rack is shown to whoever borrowed it, whatever the user has selected or in hand. */
export type Costume = {
  presentation: ScenePresentation;
  studioEnvironment: boolean;
  /** Another state of the rack to show than the user's own. */
  project?: Project;
};

/** The signal world at any moment of the way there; see `spatial/signal/signalWorld.ts`. */
export type LentSignals = {
  /** `progress` leads from the rack at 0 to the signal world at 1; `seconds` is how long its light has been running. */
  show(progress: number, seconds: number): void;
  /** The corners of all modules, or of some, and the middles of all, once they are in place, the middles in the order of the signal. */
  corners(instanceIds?: readonly string[]): THREE.Vector3[];
  path(): THREE.Vector3[];
  moduleIds(): readonly string[];
  /** Where the name of a module goes now. */
  nameplate(instanceId: string, into: THREE.Vector3): THREE.Vector3 | null;
  /** Everything is back in the rack. */
  end(): void;
};

/** One thing on the desk: what it is called and the corners of what it takes. */
export type LentThing = {
  id: string;
  name: string;
  atHand: boolean;
  points: readonly THREE.Vector3[];
  /** Set for gear. */
  device?: { maker: string; model: string };
};
/** A cable from one thing of the desk to another, or to the speakers, under the id its puppet has. */
export type LentDeskCable = {
  id: string;
  from: string;
  to: string;
  color?: string;
  /** What its two ends are plugged into. */
  names: readonly [string, string];
  /** Between those names: an arrow, or a dash for a plain connection of two pins. */
  joint: '→' | '–';
  tags: readonly string[];
};
/** The desk with all on it, as it is when the scene is lent. */
export type LentTable = {
  things: readonly LentThing[];
  cables: readonly LentDeskCable[];
  chosen: string | null;
};

/**
 * The scene in the hands of someone who takes pictures of it. Meanwhile the view draws nothing, moves nothing and hears
 * no pointer, and its own camera, size and quality stay as they are.
 */
export type LentScene = {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  /** Where the user was looking from. */
  pose: CameraPose;
  layout: WorkspaceLayout;
  /** The modules by instance, with where their faces are. */
  panels(): ReadonlyMap<string, PickPanel>;
  cables(): ReadonlyMap<string, CablePuppet>;
  /** Changes how the rack is shown, and resolves once every part of that is there. */
  dress(costume: Costume): Promise<void>;
  /** Loads the prints that any of these cameras sees closely enough to need their originals. */
  sharpen(cameras: readonly THREE.PerspectiveCamera[], heightPx: number): Promise<void>;
  /** Has to know the camera before every picture. */
  follow(camera: THREE.PerspectiveCamera): void;
  /** Null while there is one rack alone. */
  table(): LentTable | null;
  /** Null while nothing is patched. */
  signals(): LentSignals | null;
  /** Draws all shadows anew, after something in the scene has moved. */
  castShadows(): void;
  /** The same a few at a time, for a picture that goes on meanwhile. Returns whether some are still to be drawn. */
  castShadowsBit(moved: boolean): boolean;
  /** Puts everything back and lets the view go on where it was. */
  giveBack(): void;
};

/** What the view lets others do with its parts. */
export type Lender = {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  cables: CableLayer;
  pose(): CameraPose;
  layout(): WorkspaceLayout;
  panels(): ReadonlyMap<string, PickPanel>;
  table(): LentTable | null;
  lighting(): RackLighting;
  collectShadowCasters(): void;
  follow(camera: THREE.PerspectiveCamera): void;
  signals(): LentSignals | null;
  /** Shows the rack this way from now on, or the user's own way again. */
  wear(costume: Costume | null): void;
  /** Continues whatever is still loading. Returns whether there is more to come. */
  load(): boolean;
  /** Asks for prints as sharp as the cameras need them. */
  sharpen(cameras: readonly THREE.PerspectiveCamera[], heightPx: number): void;
};

const nextTask = () =>
  new Promise<void>(resolve => {
    setTimeout(resolve, 2);
  });

export function lendScene(lender: Lender): LentScene {
  const { renderer, scene, cables } = lender;
  let returned = false;
  const everythingLoaded = async () => {
    while (!returned && lender.load()) await nextTask();
  };
  const castShadowsBit = (moved: boolean) => {
    if (moved) {
      scene.updateMatrixWorld();
      lender.collectShadowCasters();
      lender.lighting().markStale();
    }
    return lender.lighting().update();
  };
  const castShadows = () => {
    if (castShadowsBit(true)) while (lender.lighting().update());
  };
  return {
    renderer,
    scene,
    castShadows,
    castShadowsBit,
    follow: lender.follow,
    signals: lender.signals,
    pose: lender.pose(),
    layout: lender.layout(),
    panels: lender.panels,
    table: lender.table,
    cables: cables.puppets,
    async dress(costume) {
      lender.wear(costume);
      await everythingLoaded();
      if (!returned) castShadows();
    },
    async sharpen(cameras, heightPx) {
      lender.sharpen(cameras, heightPx);
      await everythingLoaded();
    },
    giveBack() {
      if (returned) return;
      returned = true;
      for (const puppet of cables.puppets().values()) puppet.rest();
      lender.wear(null);
    },
  };
}
