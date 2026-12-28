/**
 * Keeps the 3D studio shut on a machine that could not draw it well, or because the user would rather not wait for it.
 * Somebody who asks for 3D all the same gets it, lighter. A picture borrows it: nothing of what was chosen changes, and
 * the view is the user's own again once it is given back.
 */
import { useSyncExternalStore } from 'react';
import { changePreference } from '../client/preferences.ts';
import { judge, type GraphicsSignals } from './machine.ts';

/** Why it is shut: the machine is too slow for it, or the user did not want to wait. */
export type Held = 'slow' | 'chosen' | null;

let held: Held = null,
  borrowers = 0,
  lookers = 0,
  signals: GraphicsSignals | null = null;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const tell = () => listeners.forEach(listener => listener());
const hold = (next: Held) => {
  if (next === held) return;
  held = next;
  tell();
};

/** Whether the user has asked for 3D on this slow machine before. */
const ACCEPTED = 'slow3D';
const accepted = () => {
  let was = false;
  changePreference(ACCEPTED, false, now => (was = now));
  return was;
};

export const studioGate = {
  /** Takes in what was found out about the machine; later findings add to the earlier ones. */
  learn(found: Partial<GraphicsSignals>) {
    signals = { context: true, renderer: '', drawMs: 0, ...signals, ...found };
    if (judge(signals) === 'slow' && !accepted()) hold('slow');
  },
  /** The user would rather not wait. */
  leave: () => hold('chosen'),
  /** The user wants 3D after all. On a slow machine it comes with the lighter choices of the display settings. */
  open() {
    if (held === 'slow') {
      changePreference(ACCEPTED, false, () => true);
      changePreference('sharpness3D', 'full', () => 'lighter');
      changePreference('studioEnvironment', true, () => false);
    }
    hold(null);
  },
  /** Why the view is kept flat, also while the studio is borrowed. */
  held: () => held,
  borrowed: () => borrowers > 0,
  /** Whether 3D is to be seen for as long as it is borrowed. */
  seen: () => lookers > 0,
  /**
   * Has the studio built until it is given back by calling what this returns: unseen behind what covers it, or `seen`
   * where the picture is framed in the 3D view itself.
   */
  borrow(seen = false): () => void {
    borrowers += 1;
    lookers += Number(seen);
    tell();
    let out = true;
    return () => {
      if (!out) return;
      out = false;
      borrowers -= 1;
      lookers -= Number(seen);
      tell();
    };
  },
};

export const useStudioHeld = () => useSyncExternalStore(subscribe, studioGate.held);
export const useStudioSeen = () => useSyncExternalStore(subscribe, studioGate.seen);
export const useStudioBorrowed = () => useSyncExternalStore(subscribe, studioGate.borrowed);
