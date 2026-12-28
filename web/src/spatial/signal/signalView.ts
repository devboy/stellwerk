import { movedPose } from '../../rack3d/cameraLimits.ts';
import { scaled } from '../../design/scale.ts';
import type { CameraPose } from '../../rack3d/cameraRig.ts';
import { createCameraGlide } from '../motion/cameraGlide.ts';
import { createPlayhead } from '../motion/playhead.ts';
import { frameFrom } from '../motion/vantage.ts';
import { NOTHING_NEW, type RackAtHome, type TakeoverView, type ViewKit } from '../takeoverView.ts';
import { createSignalWorld, SIGNAL_VIEW, type SignalWorld } from './signalWorld.ts';

/** The signal world as something to walk into, look around in and leave at any moment. */
export type SignalView = TakeoverView & {
  world: SignalWorld;
  /** Goes there. Does nothing while nothing is patched. */
  enter(rack: RackAtHome | null, animated: boolean): void;
  leave(animated: boolean): void;
  /** Gives the rack to somebody else for a while. The camera stays with whoever has it. */
  standAside(animated: boolean): void;
  /** Whether it has stood aside and not been left since. */
  aside(): boolean;
  /** Takes the rack again as it was; the camera has been brought back by then. */
  comeBack(rack: RackAtHome | null, animated: boolean): void;
  /** Where it is taking the camera, or null while it leaves it alone. */
  heading(): CameraPose | null;
  /** Looks closely at some modules, or at everything there is to see. Returns false while it is closed or closing. */
  look(instanceIds: readonly string[] | null, animated: boolean): boolean;
  keepClear(pixels: number, animated: boolean): void;
  bringForward(cableIds: ReadonlySet<string> | null): void;
  releaseCamera(): void;
  cameraHome(): CameraPose | null;
  dispose(): void;
};

const SECONDS = { in: 1.2, out: 0.8 };
/** What stays free around the modules for names, and for the signals and hints below them, in pixels. */
const WORDS = { left: 56, right: 56, top: 78, bottom: 184 },
  CLOSER = 110,
  /** Between the lowest modules and the bar under them: their names. */
  NAMES_PX = 42;

export function createSignalView(kit: ViewKit, createWorld = createSignalWorld): SignalView {
  const { rig, director, wake, viewport, takeCamera } = kit,
    world = createWorld(kit),
    playhead = createPlayhead(SECONDS.in, SECONDS.out),
    glide = createCameraGlide(rig);
  let wanted = false,
    cameFrom: CameraPose | null = null,
    flowed = 0,
    stale = false,
    travelling = false,
    stoodAside = false;
  let forward: ReadonlySet<string> | null = null,
    /** How much of the bottom of the picture the bars there take. */
    covered = 0;
  const active = () => wanted || playhead.position() > 0;
  const viewOf = (ids: readonly string[] | null) => {
    const { width, height } = viewport(),
      more = ids ? CLOSER : 0,
      part = (words: number, whole: number) => scaled(words + more) / whole;
    const pose = frameFrom(SIGNAL_VIEW, world.corners(ids ?? undefined), width / height, {
      left: part(WORDS.left, width),
      right: part(WORDS.right, width),
      top: part(WORDS.top, height),
      bottom: Math.max(part(WORDS.bottom, height), (covered + scaled(NAMES_PX + more)) / height),
    });
    // The corners are measured from where the rack stands, which on a desk need not be the middle of the world.
    return movedPose(pose, kit.rack.stands());
  };
  const fly = (pose: CameraPose, animated: boolean) => {
    takeCamera();
    glide.to(pose, animated);
    wake();
  };
  const setOff = (there: boolean, animated: boolean) => {
    wanted = there;
    playhead.go(there ? 1 : 0, animated);
    stale = travelling = true;
    wake();
  };

  return {
    world,
    active,
    travelling: () => travelling,
    enter(rack, animated) {
      if (wanted) return;
      stoodAside = false;
      if (rack) world.read(rack.project, rack.caseBounds);
      if (world.empty()) return;
      if (!active()) cameFrom = glide.destination() ?? takeCamera();
      setOff(true, animated);
      fly(viewOf(null), animated);
    },
    leave(animated) {
      stoodAside = false;
      if (!wanted) return;
      setOff(false, animated);
      if (cameFrom && !kit.cameraIsAway()) fly(cameFrom, animated);
    },
    standAside(animated) {
      if (!wanted) return;
      stoodAside = true;
      glide.stop();
      setOff(false, animated);
    },
    aside: () => stoodAside,
    comeBack(rack, animated) {
      if (!stoodAside) return;
      stoodAside = false;
      if (rack) world.read(rack.project, rack.caseBounds);
      if (!world.empty()) setOff(true, animated);
    },
    heading: glide.destination,
    look(ids, animated) {
      if (!wanted) return false;
      fly(viewOf(ids), animated);
      return true;
    },
    refresh({ project, caseBounds }, animated) {
      world.read(project, caseBounds);
      director.refresh();
      if (world.empty()) {
        setOff(false, animated);
        return;
      }
      world.follow(animated);
      stale = travelling = true;
      wake();
    },
    rehang() {
      world.readCables();
      stale = true;
    },
    keepClear(pixels, animated) {
      if (pixels === covered) return;
      const before = viewOf(null);
      covered = pixels;
      // Only a bar that takes more than is free anyway moves the picture.
      const after = viewOf(null),
        moves = after.distance !== before.distance || !after.target.equals(before.target);
      if (wanted && !stoodAside && moves) fly(after, animated);
    },
    bringForward(cableIds) {
      if (
        cableIds === forward ||
        (cableIds && forward && cableIds.size === forward.size && [...cableIds].every(id => forward!.has(id)))
      )
        return;
      forward = cableIds;
      world.bringForward(cableIds);
      if (active()) wake();
    },
    releaseCamera: glide.stop,
    cameraHome: () => (active() || glide.destination() ? cameFrom : null),
    step(seconds, animated) {
      const cameraMoved = glide.step(seconds),
        before = playhead.position();
      if (cameraMoved) wake();
      if (!active() && !stale) return cameraMoved ? { moved: false, redraw: true } : NOTHING_NEW;
      playhead.step(seconds);
      const fading = world.step(seconds, animated),
        changing = director.step(seconds),
        moved = stale || changing || playhead.position() !== before;
      // The light runs as long as the world is open. A hidden tab gets no frames, so it costs nothing there.
      const flowing = animated && active();
      travelling = playhead.position() !== playhead.goal() || changing;
      stale = false;
      if (!moved && !fading && !flowing) return cameraMoved ? { moved: false, redraw: true } : NOTHING_NEW;
      if (flowing) flowed += seconds;
      world.show(playhead.position(), flowed, moved);
      wake();
      return { moved, redraw: true };
    },
    light: world.light,
    keyLight: world.keyLight,
    dispose: world.dispose,
  };
}
