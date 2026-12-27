import { createGlide } from './glide.ts';
import type { Lit } from './lighting.ts';
import type { WorkspaceLayout } from './workspaceLayout.ts';

/** What the surroundings and their light are laid out by. */
export type Setting = { layout: WorkspaceLayout; lit: Lit };

/** Keeps the surroundings laid out for what is shown: `layOut` is told of every setting they are to be seen in. */
export type FollowedSetting = {
  /**
   * How it belongs from now on. While the same is open the surroundings glide there; for anything else, named by
   * `opened`, they are laid out at once, as if it had been the first.
   */
  to(setting: Setting, opened: string): void;
  /** As far as the surroundings have got. */
  shown(): Setting;
  /** Moves on. Returns whether anything moved. */
  step(seconds: number, animated: boolean): boolean;
  /** Names the room as its reflections show it, once it stands still. Things that only stand elsewhere change nothing. */
  atRest(): string | null;
};

export function followSetting(layOut: (setting: Setting) => void): FollowedSetting {
  let way = createGlide<Setting>(),
    open: string | undefined,
    key = '';
  return {
    to(setting, opened) {
      const next = JSON.stringify(setting),
        elsewhere = opened !== open;
      if (next === key && !elsewhere) return;
      key = next;
      if (elsewhere) {
        open = opened;
        way = createGlide<Setting>();
      }
      way.to(setting);
      if (elsewhere) layOut(way.shown());
    },
    shown: () => way.shown(),
    step(seconds, animated) {
      if (!way.step(seconds, animated)) return false;
      layOut(way.shown());
      return true;
    },
    atRest() {
      if (way.moving()) return null;
      const { desk, room, rug, deskLamp } = way.shown().layout;
      return JSON.stringify([desk, room, rug, !!deskLamp]);
    },
  };
}
