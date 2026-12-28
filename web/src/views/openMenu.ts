/** The menu that stands open over the picture beside what is chosen. There is one at a time, the same in both views. */
import type { ReactNode } from 'react';

export type OpenMenu = {
  /** What it is about. While that is the same, the menu stands where it opened, whatever moves under it. */
  of: string;
  /** What it opens beside: the chosen cable, of several the last, or the chosen thing of the desk. */
  beside: { on: 'cable' | 'thing'; id: string };
  /**
   * One is at work in it, so the picture answers the pointer with nothing but a press: nothing under it is named, lifted
   * or lit.
   */
  holdsPointer: boolean;
  content: ReactNode;
};

/** Whether the picture leaves the pointer alone right now. This is the one place that says so. */
export const pointerHeld = ({ menu }: { menu: OpenMenu | null }): boolean => !!menu?.holdsPointer;
