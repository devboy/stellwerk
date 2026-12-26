import type { PressMachine, PressSurface } from '../pressMachine.ts';
import type { PressHolder } from './holder.ts';

/** The ways a press ends other than by the button coming up. */
export function callingOff(
  surface: PressSurface,
  holder: PressHolder,
): Pick<PressMachine, 'cancel' | 'lostCapture' | 'windowLeft' | 'releasedElsewhere' | 'escape'> {
  const holds = (pointerId: number) => holder.held()?.pointerId === pointerId;
  return {
    cancel(pointerId) {
      holder.unspend(pointerId);
      if (holds(pointerId)) holder.abandon();
    },
    lostCapture(pointerId, buttons) {
      if (holder.spent(pointerId)) {
        if (!buttons) holder.unspend(pointerId);
        return;
      }
      const held = holder.held();
      if (held?.pointerId !== pointerId || (buttons && !['carry', 'pull', 'turn'].includes(held.phase))) return;
      if (buttons) holder.spend(pointerId);
      holder.abandon();
    },
    windowLeft() {
      const held = holder.held();
      if (held?.phase !== 'pull') return;
      holder.spend(held.pointerId);
      holder.abandon();
    },
    releasedElsewhere(pointerId) {
      if (!holder.unspend(pointerId) && holds(pointerId) && holder.phase() === 'pull') holder.abandon();
    },
    escape() {
      const given = holder.held();
      if (!given) return false;
      holder.spend(given.pointerId);
      holder.end(true);
      if (given.phase === 'carry') {
        if (surface.hand() === 'empty') return false;
        surface.handlers().onPutBack();
        return true;
      }
      holder.takeBack(given);
      given.view?.restore();
      // A press that had done nothing yet leaves Escape to mean what it always does.
      return given.phase !== 'waiting';
    },
  };
}
