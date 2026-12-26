import type { Project } from '../../generated/contracts.ts';
import type { FollowingCables } from '../followingCables.ts';
import type { MovableRack } from '../movableRack.ts';
import type { Director } from '../motion/director.ts';
import { copyPose, createPose, type Pose } from '../motion/pose.ts';

/**
 * Lets modules travel when the project puts them somewhere else: after undo and redo, in another version, or in an
 * older state. The project is always shown as it is; only the way there is made visible.
 */
export type Homecoming = {
  /** Remembers where every module is seen, before the rack changes. */
  remember(): void;
  /** The rack has changed and everything is where it belongs now. Sends modules that were seen elsewhere on their way. */
  begin(project: Project, animated: boolean): void;
  active(): boolean;
  /** Cables hang differently now. */
  rehang(): void;
  /** Returns whether anything moved. */
  step(seconds: number): boolean;
};

/** Closer than this a module has just been put down there and needs no way of its own. */
const NEAR_MM = 32,
  NEAR_TURN = 0.05;

export function createHomecoming({
  rack,
  cables,
  director,
  updateMatrices,
}: {
  rack: MovableRack;
  cables: FollowingCables;
  director: Director;
  updateMatrices(): void;
}): Homecoming {
  const seen = new Map<string, Pose>(),
    home = createPose();
  let project: Project | null = null,
    away: ReadonlySet<string> = new Set();
  const readCables = () => {
    if (project) cables.read(project);
  };

  return {
    remember() {
      const before = new Set(seen.keys());
      for (const id of rack.ids()) {
        const pose = seen.get(id) ?? createPose();
        rack.seenAt(id, pose);
        seen.set(id, pose);
        before.delete(id);
      }
      for (const id of before) seen.delete(id);
    },
    begin(next, animated) {
      const from = new Map<string, Pose>();
      if (animated)
        for (const [id, pose] of seen) {
          if (
            rack.home(id, home) &&
            (home.position.distanceTo(pose.position) > NEAR_MM || home.quaternion.angleTo(pose.quaternion) > NEAR_TURN)
          )
            from.set(id, copyPose(createPose(), pose));
        }
      if (!from.size && !away.size) return;
      away = new Set(from.keys());
      if (!from.size) {
        // Everybody has got home while the rack changed once more.
        director.show('takeover', null, false);
        director.step(0);
        updateMatrices();
        project = null;
        cables.rest();
        return;
      }
      project = next;
      readCables();
      director.show('takeover', { modules: from }, false);
      director.show('takeover', null, animated);
    },
    active: () => away.size > 0,
    rehang: readCables,
    step(seconds) {
      if (!away.size) return false;
      director.step(seconds);
      updateMatrices();
      if (director.progress('takeover') === 0) {
        away = new Set();
        project = null;
        cables.rest();
        return true;
      }
      for (const cable of cables.all()) if (cable.instanceIds.some(id => away.has(id))) cables.draw(cable, 0);
      return true;
    },
  };
}
