import {
  createClickCounter,
  jackOf,
  moduleOf,
  performClick,
  type ClickMeaning,
  type PointerAt,
  type RackTarget,
} from '../rackGesture.ts';
import type { PointerSample, PressSurface } from '../pressMachine.ts';
import type { Pressed } from './holder.ts';

/** What presses that did not become a drag do, and which of them belong together as a double-click. */
export function createPressClicks(surface: PressSurface) {
  const count = createClickCounter();
  /** The module of the last first click, which a second one goes to. */
  let firstModule: string | null = null;
  const click = (meaning: ClickMeaning | null, target: RackTarget, shift: boolean) => {
    const jack = jackOf(target);
    if (meaning === 'plug-in' && jack) surface.pushIn?.(jack);
    performClick(surface.handlers(), meaning, target, shift);
  };
  return {
    count,
    click,
    clicked({ target, meaning, hand, shift }: Pressed, at: PointerSample) {
      const which = count(at, at.time, hand),
        module = moduleOf(target);
      if (which === 'first') firstModule = shift ? null : module;
      if (surface.hand() !== hand) return;
      if (which === 'second' && module && !shift) surface.handlers().onFocus(module);
      else if (which === 'second' && target.on === 'nothing' && !shift) surface.doubleClickBeside(at);
      else if (which !== 'ignored') click(meaning.click, target, shift);
    },
    /** Whether a press at this moment would be the second click of the one before; then it goes to the module of that one. */
    second(start: PointerAt, time: number): boolean {
      if (!count.second(start, time)) return false;
      if (firstModule) surface.handlers().onFocus(firstModule);
      return true;
    },
  };
}
export type PressClicks = ReturnType<typeof createPressClicks>;
