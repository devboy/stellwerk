/**
 * Keeps the 3D studio shut on a machine that could not draw it well, or because the user would rather not wait for it.
 * Somebody who asks for 3D all the same gets it, lighter.
 */
import { useSyncExternalStore } from 'react';
import { changePreference } from '../client/preferences';
import { judge, type GraphicsSignals } from './machine';

/** Why it is shut: the machine is too slow for it, or the user did not want to wait. */
export type Held = 'slow' | 'chosen' | null;

let held: Held = null,
  signals: GraphicsSignals | null = null;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const hold = (next: Held) => {
  if (next === held) return;
  held = next;
  listeners.forEach(listener => listener());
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
};

export const useStudioHeld = () => useSyncExternalStore(subscribe, () => held);
