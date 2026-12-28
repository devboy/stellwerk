import type { Page } from 'playwright-core';
import type { Driver } from './capture/driver.ts';
import type { Format } from './format.ts';
import type { DeskPlan } from './rack/deskFile.ts';

/**
 * A jack by the names the desk's plan uses: `module.jack` of the rack at hand (the first), `rack/module.jack` of
 * another, `device.jack` of a device.
 */
export type JackName = `${string}.${string}`;

/** Somewhere in the picture. `x` and `y` are parts of its width and height; everything else is looked up in the app. */
export type Place =
  | { jack: JackName; beside?: readonly [right: number, down: number] }
  | { module: string; beside?: readonly [right: number, down: number] }
  | { x: number; y: number };

/** Where the camera looks and from where: `seen` is how many millimetres fit into the height of the picture there. */
export type CameraKey = {
  /** In beats from the start of the shot. Before the first key the app has the camera. */
  at: number;
  look: JackName | readonly [x: number, y: number, z: number];
  /** How far from there the middle of the picture lies, in millimetres as the camera sees right and up. */
  shift?: readonly [right: number, up: number];
  yaw: number;
  pitch: number;
  seen: number;
};

/** What a gesture means to the film, so that a sound can answer it. */
export type Happening = 'take' | 'plug' | 'place' | 'view';

/** What a film takes of each frame beside the scene itself. */
export type Extras = {
  /** By name: what is read off the app in every frame, into the scene file. */
  tracks?: Readonly<Record<string, (page: Page) => Promise<unknown>>>;
  /** By name: the same moment pictured again as the app is told to draw it, into `scene.<name>.mp4`. */
  plates?: Readonly<Record<string, (page: Page) => Promise<void>>>;
  /** Leaves the app drawing as it did, after the plates. */
  restore?: (page: Page) => Promise<void>;
};

/** What the hand does, at frames of the shot. Where it moves, the frame named is the one it arrives on. */
export type Gesture =
  /** The pointer is there from this frame on, without having travelled: how it first appears, or a time-lapse. */
  | { does: 'jump'; at: number; to: Place }
  /** A move that ends here on this frame. `width` is the size of what it aims for, in pixels of the page. */
  | { does: 'reach'; arrive: number; to: Place; width?: number }
  /**
   * The button goes down `held` frames before and comes up on this frame. `lands` says when and where what was in the
   * hand has arrived, which is later.
   */
  | { does: 'click'; at: number; held?: number; means?: Happening; lands?: { at: number; on: Place } }
  /** `unheard` leaves it out of the scene file: housekeeping that nothing answers. */
  | { does: 'key'; at: number; key: string; means?: Happening; unheard?: true; lands?: { at: number; on: Place } }
  | { does: 'leave'; at: number };

export type Shot = {
  /** The folder of its take, and what the hand's small irregularities are drawn from without a `seed`. */
  name: string;
  /** Fixes the hand's small irregularities, so that its ways stay as they are. */
  seed?: number;
  frames: number;
  /** Frames played before the first and not filmed; gestures there have negative frames. */
  lead?: number;
  desk: DeskPlan;
  /** From these frames on the picture is of another desk, with the same camera and hand. */
  steps?: readonly { at: number; desk: DeskPlan }[];
  /** How the app is laid out for it, where not as for the wide film. */
  format?: Format;
  /** Pictures taken per frame. */
  samples?: number;
  /** What becomes of them: `mean` makes one of each frame's, motion blur; `all` keeps every one, to be slowed by as much. */
  keep?: 'mean' | 'all';
  /** The part of a frame's time over which its samples are taken, up to the frame's own time; without, all of it. */
  shutter?: number;
  /** Choices of the app's own settings, by the names it keeps them under. */
  settings?: Readonly<Record<string, unknown>>;
  /**
   * Whether the app's bars are in the picture, all of them or none. `but-names` takes the bars out and leaves the names
   * the signal diagram writes under its modules, which are part of the diagram.
   */
  bars?: boolean | 'but-names';
  /** `false` where the hand works unseen: the app gets its input, and no pointer is drawn. */
  pointer?: boolean;
  /** Brings the app to where the shot begins, unfilmed. */
  setup?: (driver: Driver) => Promise<void>;
  /** The way of the camera, from key to key. Without one, the app has the camera. */
  camera?: readonly CameraKey[];
  gestures: readonly Gesture[];
  /** The plug that has to be home on a frame: the jack it goes into. The take is refused when it is not. */
  seats?: { jack: JackName; frame: number };
  /** How many cables are drawn when it ends. The take is refused when a click missed. */
  cables?: number;
  /** Cables that have to be in when it ends, each by the jacks at its two ends. The take is refused otherwise. */
  patched?: readonly (readonly [from: JackName, to: JackName])[];
  extras?: Extras;
};
