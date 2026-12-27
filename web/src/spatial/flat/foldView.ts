import { TIMES } from '../../design/motion.ts';
import type { CameraPose } from '../../rack3d/cameraRig.ts';
import { createPlayhead } from '../motion/playhead.ts';
import { NOTHING_NEW, type RackAtHome, type TakeoverView, type ViewKit } from '../takeoverView.ts';
import { createFlatPassage } from './flatPassage.ts';
import type { FlatView } from '../../rack3d/view/specialViews.ts';
import { planFlat } from './flatPlan.ts';

/** The one movement that joins the rack in the room and the flat view. */
export type FoldView = TakeoverView & {
  /** Where it brings the camera back to, or null while it leaves it alone. */
  cameraHome(): CameraPose | null;
  /** Folds the rack out into the picture the flat view shows. `arrived` is told once, with what is there then. */
  lay(rack: RackAtHome | null, view: FlatView, arrived: (at: 'plan' | 'rack') => void): void;
  /** Folds it up again. If the plan isn't laid out, that is where it starts. */
  raise(rack: RackAtHome | null, view: FlatView, arrived: (at: 'plan' | 'rack') => void): void;
  /** Puts the rack up again in one step, where the two views change without the movement. */
  stand(): void;
};

export function createFoldView(kit: ViewKit): FoldView {
  const { rig, director, wake, takeCamera } = kit,
    passage = createFlatPassage(kit),
    playhead = createPlayhead(TIMES.travel / 1000);
  let home: RackAtHome | null = null,
    seen: FlatView | null = null,
    cameFrom = rig.pose(),
    tell: ((at: 'plan' | 'rack') => void) | null = null,
    stale = false;
  const active = () => playhead.position() > 0 || playhead.goal() > 0;
  const read = (rack: RackAtHome | null, view: FlatView) => {
    home = rack ?? home;
    seen = view;
    if (home) {
      const { project, caseBounds, desk } = home;
      passage.read(project, planFlat(desk?.atHand ?? project, view, desk?.scene), caseBounds, cameFrom);
    }
    stale = true;
  };
  const go = (goal: 0 | 1, arrived: (at: 'plan' | 'rack') => void) => {
    tell = arrived;
    playhead.go(goal, true);
    stale = true;
    wake();
  };

  return {
    active,
    cameraHome: () => (active() ? cameFrom : null),
    travelling: () => playhead.position() !== playhead.goal(),
    lay(rack, view, arrived) {
      if (!active()) cameFrom = takeCamera();
      read(rack, view);
      go(1, arrived);
    },
    raise(rack, view, arrived) {
      if (!active()) {
        cameFrom = takeCamera();
        playhead.hold(1);
      }
      read(rack, view);
      go(0, arrived);
    },
    stand() {
      if (!active()) return;
      tell = null;
      playhead.hold(0);
      stale = true;
      wake();
    },
    refresh(rack) {
      if (seen) read(rack, seen);
      director.refresh();
      wake();
    },
    rehang() {
      if (home && seen) read(null, seen);
    },
    step(seconds) {
      const before = playhead.position();
      playhead.step(seconds);
      if (!stale && playhead.position() === before) return NOTHING_NEW;
      stale = false;
      passage.show(playhead.position());
      if (playhead.position() !== playhead.goal()) wake();
      else if (tell) {
        const arrived = tell;
        tell = null;
        arrived(playhead.position() ? 'plan' : 'rack');
      }
      return { moved: true, redraw: true };
    },
    light: passage.light,
    keyLight: passage.keyLight,
  };
}
