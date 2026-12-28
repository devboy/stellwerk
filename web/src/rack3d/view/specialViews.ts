/**
 * What the rack asks of its special views, such as the signal world, a module in focus or the row of a search, and what
 * it gives them to work with. The views themselves are built on the rack, in `spatial/`.
 */
import type * as THREE from 'three';
import type { Camera, Size } from '../../rack2d/camera.ts';
import type { SceneProps } from '../../views/scene.ts';
import type { LitScene } from '../attention.ts';
import type { CableLayer } from '../cableLayer.ts';
import type { CloseShot } from '../cameraLimits.ts';
import type { CameraPose, CameraRig } from '../cameraRig.ts';
import type { SignalDesk } from './signalDesk.ts';
import type { HardwareBatches } from '../hardwareBatches.ts';
import type { ShapeLibrary } from '../hardwareShapes.ts';
import type { LentSignals } from '../lentScene.ts';
import type { KeyPlace } from '../lighting.ts';
import type { ModuleLayer } from '../moduleLayer.ts';
import type { ModuleKit } from '../moduleObject.ts';

/** How the flat view is looked at: its camera and its size on the screen. */
export type FlatView = { camera: Camera; size: Size };
/** Where the names of modules belong in the picture, in pixels. Null while a module is out of sight. */
/** Where a module's name goes on the picture: under it at `y`, or over it, ending at `above`. */
export type Nameplates = (instanceId: string) => { x: number; y: number; above: number } | null;

/** The signal world, for whoever opens it and writes its words. */
export type SignalPort = {
  /** Goes there or back to the rack, from wherever the movement is right now. */
  enter(open: boolean, animated: boolean): void;
  /** Looks closely at some modules, or at everything there is to see. */
  look(instanceIds: readonly string[] | null, animated: boolean): void;
  /** What lies over the bottom of the picture, in pixels; the modules and their names are framed above it. */
  keepClear(pixels: number, animated: boolean): void;
  /** Tells one listener with every frame where names belong. Returns how to stop it. */
  followNames(listener: (at: Nameplates) => void): () => void;
};

/** A module in focus stands in front of the rack with those it is patched to and the cables between them. */
export type CloseUp = { modules: ReadonlySet<string>; cables: ReadonlySet<string> };

/** What the special views have to say about the camera. */
export type ViewCamera = {
  /** The rack is folded out flat, or on its way there or back. */
  folded(): boolean;
  travelling(): boolean;
  /** Sends a view back to showing all of itself. Returns false if none is open that could. */
  overview(animated: boolean): boolean;
  release(): void;
  /** Where the camera goes back to once the view is done with it. */
  home(): CameraPose | null;
  /** How much space a view takes beyond the rack. */
  bounds(): THREE.Box3 | null;
  /** Where to look from at a module brought close, or null if there is no such module. */
  closeUp(instanceId: string, animated: boolean): CloseShot | null;
  /** The same for the module that is close now, which a change of the rack can move. */
  closeUpShot(): CloseShot | null;
  /** Where to look from at what a search found. */
  found(): CameraPose | null;
  /** Where a view is taking the camera, or null while none does. */
  heading(): CameraPose | null;
  /** Whether a view is open that has the rack, or gets it back. */
  waits(): boolean;
};

/** What of the picture a step of the views has put out of date. */
export type ViewStep = {
  /** Modules of the rack moved. */
  moved: boolean;
  redraw: boolean;
  /** The row of a search changed. It stands apart, so nothing of the rack follows it. */
  searched: boolean;
  /** Where the key light has to be from now on; undefined where nothing changed about that. */
  keyLight?: KeyPlace | null;
};

/** The special views, as the rack drives them. */
export type SpecialViews = {
  /** What they add to the world, and what they add to the rack. */
  objects: { world: THREE.Object3D; rack: THREE.Object3D };
  camera: ViewCamera;
  signal: SignalPort;
  /** Folds the rack out into the flat view, or up again. Returns false if that isn't possible now, and does nothing then. */
  fold(to: 'plan' | 'rack', view: FlatView, arrived: (at: 'plan' | 'rack') => void): boolean;
  /** Puts a folded rack up again in one step. */
  stand(): void;

  /** The rack is about to change. */
  remember(): void;
  /** What stands on the desk is about to be arranged anew, so whatever a view has elsewhere comes home first. */
  recall(): void;
  /** A module taken from the search goes into the hand from where it stood there. */
  handOver(): void;
  /** The rack changed. Everything is where it belongs and gets back to where a view had it. */
  refresh(): void;
  /** Lets the modules a search found stand in front of the rack. Everything else has to be where it belongs. */
  showFound(): void;
  /** Moves on by some seconds. `hung` says that cables hang differently now. */
  step(seconds: number, animated: boolean, hung: boolean): ViewStep;

  /** Whether a view has taken the rack over, with its own camera, light and places for the modules. */
  takesOver(): boolean;
  /** Whether the open view shows everything on the desk, not the rack at hand alone. */
  showsDesk(): boolean;
  /** Whether any module of the rack is, or is about to be, away from its place. */
  away(): boolean;
  /** Whether a module has stayed behind in the dark while the signal world is open. */
  inDark(instanceId: string): boolean;
  /** Whether a view has the rack, or anything of its own in front of it. */
  occupied(): boolean;
  /** Whether modules are on their way right now. */
  travelling(): boolean;
  /** Whether a module in focus, or one on its way back, is away from its place. */
  focusing(): boolean;
  /** Set while a module is in focus. */
  closeUp(): CloseUp | null;
  /** The space a module in focus and its neighbours take once they are in place. */
  focusBounds(): THREE.Box3 | null;
  /** What stands beside the module in focus, while it has a place in the picture at all. */
  besideFocus(): readonly string[] | 'travelling' | null;
  /** What a view that lights the picture itself has in the light, or null. */
  ownLight(): LitScene | null;
  /** The rack's own light with whatever a view adds to it. */
  relight(lit: LitScene): LitScene;
  /** Brings some cables forward while the others go dim. Null treats all alike. */
  bringForward(cableIds: ReadonlySet<string> | null): void;
  tellPlaces(camera: THREE.PerspectiveCamera, width: number, height: number): void;
  /** Puts the rack at rest for a film of the signal world. Null while nothing is patched. */
  lendSignals():
    | (Omit<LentSignals, 'show' | 'end'> & {
        show(progress: number, seconds: number): { light: LitScene; key: KeyPlace | null };
      })
    | null;
  /** One of each material that only the views use. */
  samples(): THREE.Object3D;
  dispose(): void;
};

/** What the rack gives its special views to work with. */
export type ViewsHost = {
  /** Where the rack at hand stands in the world. What the views lay out is in its frame. */
  stands(): THREE.Matrix4;
  /** What of the desk takes part in the signal flow beside the rack at hand. */
  signalDesk: Pick<SignalDesk, 'parts' | 'wired'>;
  modules: ModuleLayer;
  cables: CableLayer;
  rig: CameraRig;
  canvas: HTMLCanvasElement;
  kit: ModuleKit;
  shapes: ShapeLibrary;
  unfold: HardwareBatches['unfold'];
  props(): SceneProps;
  caseBounds(): THREE.Box3;
  /** Where a row of found modules can stand. */
  desk(): { topY: number; caseFrontZ: number; centerX: number };
  viewport(): { width: number; height: number };
  updateMatrices(): void;
  /** Puts modules that are still on their way where they are going, before a view takes them from there. */
  arrive(): void;
  /** Asks for the next step. */
  wake(): void;
  /** Takes the camera for a view. Returns where it is, or where it was about to come to rest. */
  takeCamera(): CameraPose;
  /** Whether somebody has sent the camera elsewhere meanwhile, who then keeps it. */
  cameraIsAway(): boolean;
  /** No view has the camera. */
  cameraReturns(): void;
  /** Whether the pointer may use the row of a search. */
  pointerIsFree(): boolean;
};
