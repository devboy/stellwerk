import { useEffect, useRef, useState } from 'react';
import type { Action } from './api';
import { actionFor, isTyping, operatesFocus } from './keys';

const LABELS_AFTER_MS = 260;

/**
 * The only place where the keyboard leads to an action. Text fields keep all their keys. Returns whether the keys are to
 * be named on the screen, because the one that lists them is held down.
 */
export function useKeys(actions: readonly Action[]): boolean {
  const [labels, setLabels] = useState(false),
    latest = useRef(actions);
  latest.current = actions;
  useEffect(() => {
    let timer: number | undefined,
      tapped: Action | null = null;
    const letGo = () => {
      window.clearTimeout(timer);
      tapped = null;
      setLabels(false);
    };
    const press = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || operatesFocus(event)) return;
      if (isTyping(event.target)) {
        // A field without a meaning of its own for Escape is left together with what it belongs to.
        if (event.key !== 'Escape') return;
        (event.target as HTMLElement).blur();
      }
      const action = actionFor(latest.current, event);
      if (!action) return;
      event.preventDefault();
      if (event.repeat && !action.repeats) return;
      if (!action.labelsWhenHeld) {
        action.run();
        return;
      }
      letGo();
      tapped = action;
      timer = window.setTimeout(() => {
        tapped = null;
        setLabels(true);
      }, LABELS_AFTER_MS);
    };
    const release = () => {
      const action = tapped;
      letGo();
      action?.run();
    };
    window.addEventListener('keydown', press);
    window.addEventListener('keyup', release);
    window.addEventListener('blur', letGo);
    return () => {
      letGo();
      window.removeEventListener('keydown', press);
      window.removeEventListener('keyup', release);
      window.removeEventListener('blur', letGo);
    };
  }, []);
  return labels;
}
