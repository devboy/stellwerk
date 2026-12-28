import * as THREE from 'three';
import type { Project } from '../generated/contracts.ts';
import type { LitScene } from '../rack3d/attention.ts';
import type { CableLayer } from '../rack3d/cableLayer.ts';
import type { CameraPose } from '../rack3d/cameraRig.ts';
import type { KeyPlace } from '../rack3d/lighting.ts';
import type { ModuleLayer } from '../rack3d/moduleLayer.ts';
import type { FlatView, Nameplates, ViewsHost } from '../rack3d/view/specialViews.ts';
import { createFoldView } from './flat/foldView.ts';
import { createFollowingCables, type FollowingCables } from './followingCables.ts';
import { createHomecoming } from './home/homecoming.ts';
import { createDirector, type Director } from './motion/director.ts';
import { rackParts } from '../rack3d/view/movable.ts';
import { createMovableRack, type MovableRack } from './movableRack.ts';
import { createSignalView } from './signal/signalView.ts';
import type { SignalWorld } from './signal/signalWorld.ts';
import { NOTHING_NEW, type Progress, type RackAtHome, type TakeoverView, type ViewKit } from './takeoverView.ts';

type Fold = { to: 'plan' | 'rack'; view: FlatView; arrived(at: 'plan' | 'rack'): void };

/** Everything that takes the rack over. A test goes into focus from each of them, so a new one has to be named here. */
export const TAKEOVERS = ['signal', 'flat', 'homecoming'] as const;
export type Takeover = (typeof TAKEOVERS)[number];

/**
 * The views that take the rack over: the signal world and the fold into the flat view, only one of them at a time, and
 * the way home of modules that the project has moved.
 */
export type TakeoverViews = {
  object: THREE.Object3D;
  /** Shared with every other view that moves modules. Only one of them shows cables at a time. */
  director: Director;
  rack: MovableRack;
  cables: FollowingCables;
  signalWorld: SignalWorld;
  /** Enters the signal world or goes back to the rack, from wherever the movement is right now. */
  enterSignal(open: boolean, animated: boolean): void;
  /** While aside, an open view leaves the rack and the camera to somebody else; afterwards it takes the rack again. */
  standAside(aside: boolean, animated: boolean): void;
  /** Whether a view is open that has the rack, or gets it back. */
  waits(): boolean;
  /** Where a view is taking the camera, or null while none does. */
  heading(): CameraPose | null;
  fold(to: 'plan' | 'rack', view: FlatView, arrived: (at: 'plan' | 'rack') => void): boolean;
  /** Whether anything is, or is about to be, away from its place in the rack. */
  active(): boolean;
  travelling(): boolean;
  /** Whether the rack is folded out, or on its way to or from there. The camera belongs to that movement. */
  folded(): boolean;
  /** Looks closely at some modules of the signal world, or at all of it. Returns false if it isn't open. */
  look(instanceIds: readonly string[] | null, animated: boolean): boolean;
  bringForward(cableIds: ReadonlySet<string> | null): void;
  /** Puts a folded rack up again without a movement. */
  stand(): void;
  keepClear(pixels: number, animated: boolean): void;
  followNames(listener: (at: Nameplates) => void): () => void;
  signalOpen(): boolean;
  /** Whether the view that has the rack shows all of the desk. */
  showsDesk(): boolean;
  /**
   * What stands on the desk is about to be arranged anew. Whatever anybody has elsewhere comes home first, so that where
   * it belongs can be noted afresh; whoever had it takes it out again.
   */
  recall(): void;
  /** The rack changed. Everything has to be where it belongs, and gets back to where it was shown. */
  refresh(home: RackAtHome, animated: boolean): void;
  rehang(): void;
  /** Where the camera goes back to from here; null if none of these views has it. */
  cameraHome(): CameraPose | null;
  releaseCamera(): void;
  light(): LitScene | null;
  keyLight(): KeyPlace | null;
  step(seconds: number, animated: boolean): Progress;
  tellPlaces(camera: THREE.PerspectiveCamera, width: number, height: number): void;
  samples(): THREE.Object3D;
  dispose(): void;
};

export type TakeoverHost = Omit<ViewKit, 'rack' | 'cables' | 'director'> & {
  modules: ModuleLayer;
  cables: CableLayer;
  stands(): THREE.Matrix4;
  signalDesk: ViewsHost['signalDesk'];
  props: ViewsHost['props'];
  /** Clears away what else has the rack or stands in front of it, before one of these views takes it over. */
  makeRoom(): void;
};

export function createTakeoverViews({
  modules,
  cables: cableLayer,
  makeRoom,
  stands,
  signalDesk,
  props,
  ...scene
}: TakeoverHost): TakeoverViews {
  const rack = createMovableRack(function* () {
      yield* rackParts(modules);
      yield* signalDesk.parts();
    }, stands),
    cables = createFollowingCables(rack, cableLayer),
    director = createDirector(rack);
  const kit: ViewKit = { ...scene, rack, cables, director };
  const signal = createSignalView(kit),
    flat = createFoldView({
      ...kit,
      takeCamera() {
        const pose = kit.takeCamera();
        signal.releaseCamera();
        return pose;
      },
    });
  const homecoming = createHomecoming(kit),
    // By name, so that a new one can't be missing from the list; homecoming ends by itself and is not among them.
    views: Record<Exclude<Takeover, 'homecoming'>, TakeoverView> = { signal, flat };
  let wished = false,
    waiting: Fold | null = null,
    listener: ((at: Nameplates) => void) | null = null;
  /** The rack is only read when a view is about to need it, and may have been read for another one before. */
  let unread: RackAtHome | null = null,
    lastRead: RackAtHome | null = null;
  /** The first `refresh` comes once the whole picture is laid out; until then there is nothing whose parts to ask for. */
  const shownYet = () => !!(unread || lastRead);
  const takeOver = (): RackAtHome | null => {
    // Whoever asks this early is remembered in `wished` and served by that first `refresh`.
    if (!shownYet()) return null;
    makeRoom();
    // From focus, modules set off from where they are; the places they belong to are known already.
    rack.settle();
    if (!unread) return lastRead;
    lastRead = unread;
    unread = null;
    return lastRead;
  };
  /** The signal world shows everything that is cabled, which on a desk is more than the rack. */
  const wired = (home: RackAtHome | null): RackAtHome | null => home && { ...home, ...signalDesk.wired() };
  /** The flat view draws the whole desk, so all of it goes there together. */
  const flatHome = (home: RackAtHome | null): RackAtHome | null => {
    const { desk } = props(),
      all = desk && home ? signalDesk.wired() : null;
    return all ? { ...home!, ...all, desk: desk! } : home;
  };
  const on = () => Object.values(views).find(view => view.active());
  const foldNow = ({ to, view, arrived }: Fold) => {
    const home = flat.active() ? null : flatHome(takeOver());
    const there = (at: 'plan' | 'rack') => {
      arrived(at);
      if (at === 'rack' && wished) takeovers.enterSignal(true, true);
    };
    if (to === 'plan') flat.lay(home, view, there);
    else flat.raise(home, view, there);
  };
  /** Forgets a fold that still waits for another view to end. */
  const stayUp = () => {
    const fold = waiting;
    waiting = null;
    fold?.arrived('rack');
  };
  const place = new THREE.Vector3();
  const combine = (a: Progress, b: Progress): Progress =>
    a === NOTHING_NEW ? b : b === NOTHING_NEW ? a : { moved: a.moved || b.moved, redraw: a.redraw || b.redraw };

  const takeovers: TakeoverViews = {
    object: signal.world.object,
    director,
    rack,
    cables,
    signalWorld: signal.world,
    signalOpen: signal.active,
    showsDesk: () => signal.active() || flat.active(),
    active: () => !!on() || homecoming.active(),
    travelling: () => on()?.travelling() ?? homecoming.active(),
    folded: flat.active,
    recall() {
      // Homecoming goes on from where modules are seen now.
      homecoming.remember();
      director.recall();
    },
    enterSignal(open, animated) {
      wished = open;
      if (open) stayUp();
      if (!open) signal.leave(animated);
      else if (!flat.active()) signal.enter(signal.active() ? null : wired(takeOver()), animated);
    },
    standAside(aside, animated) {
      if (aside) signal.standAside(animated);
      else if (signal.aside()) signal.comeBack(signal.active() ? null : wired(takeOver()), animated);
    },
    waits: () => wished,
    heading: signal.heading,
    fold(to, view, arrived) {
      const fold = { to, view, arrived },
        ends = signal.active() || homecoming.active();
      if (!flat.active() && ends) {
        // The other view ends first, then the rack unfolds.
        signal.leave(true);
        waiting = fold;
        if (to === 'rack') stayUp();
        return true;
      }
      // What else moves modules may still have them out of their places.
      if (!flat.active() && (!shownYet() || director.busy())) return false;
      foldNow(fold);
      return true;
    },
    stand() {
      stayUp();
      flat.stand();
    },
    look: signal.look,
    keepClear: signal.keepClear,
    bringForward: signal.bringForward,
    releaseCamera: signal.releaseCamera,
    cameraHome: () => flat.cameraHome() ?? signal.cameraHome(),
    refresh(home, animated) {
      unread = home;
      const view = on();
      // Somebody may have asked before there was anything to show.
      if (view) view.refresh(view === signal ? wired(takeOver())! : flatHome(takeOver())!, animated);
      else if (wished && !signal.aside()) takeovers.enterSignal(true, animated);
      else {
        rack.settle();
        // A module in focus stays with the focus, wherever the rack has it now.
        if (director.progress('focus') > 0) return;
        homecoming.begin(home.project, animated);
        scene.wake();
      }
    },
    rehang() {
      (on() ?? homecoming).rehang();
    },
    followNames(next) {
      listener = next;
      scene.wake();
      return () => {
        if (listener === next) listener = null;
      };
    },
    tellPlaces(camera, width, height) {
      const on = (id: string, side: 'below' | 'above') => {
        const at = signal.world.nameplate(id, place, side);
        if (!at) return null;
        at.project(camera);
        return at.z < 1 ? { x: ((at.x + 1) / 2) * width, y: ((1 - at.y) / 2) * height } : null;
      };
      listener?.(id => {
        const below = on(id, 'below'),
          above = below && on(id, 'above');
        return below && above ? { ...below, above: above.y } : null;
      });
    },
    // The signal world may still be taking the camera home after it has closed.
    step(seconds, animated) {
      if (flat.active()) return flat.step(seconds, animated);
      if (waiting && !signal.active() && !homecoming.active()) {
        const fold = waiting;
        waiting = null;
        foldNow(fold);
        return flat.step(seconds, animated);
      }
      const coming = !on() && homecoming.step(seconds);
      if (coming) scene.wake();
      return combine(
        combine(signal.step(seconds, animated), flat.step(seconds, animated)),
        coming ? { moved: true, redraw: true } : NOTHING_NEW,
      );
    },
    keyLight: () => on()?.keyLight() ?? null,
    light: () => on()?.light() ?? null,
    samples: signal.world.samples,
    dispose: signal.dispose,
  };
  return takeovers;
}
