import type { Press, PressMeaning, RackTarget, HandFull, DragMeaning, PointerAt, Turn } from '../rackGesture.ts';
import type { PressPhase, PressSurface, ViewDrag } from '../pressMachine.ts';

export type Pressed = {
  phase: 'waiting' | DragMeaning;
  pointerId: number;
  press: Press;
  meaning: PressMeaning;
  target: RackTarget;
  hand: HandFull;
  shift: boolean;
  /** Where the drag was last followed to. */
  last: PointerAt;
  view: ViewDrag | null;
  turn: Turn | null;
};
export type Carried = { phase: 'carry'; pointerId: number; press: Press };

/** The one press there is, and the pointer of the one that was given up last. */
export function createPressHolder(surface: PressSurface) {
  let held: Pressed | Carried | null = null;
  /** A pointer whose press was given up with the button still down. It only points until it is let go. */
  let spent: number | null = null;
  const phase = (): PressPhase => held?.phase ?? 'idle';
  const changed = () => surface.changed?.(phase());
  /** The press is over. A spent pointer stays captured, so that the view hears it being let go. */
  const end = (keepCapture = false) => {
    const ended = held;
    if (!ended) return;
    held = null;
    changed();
    if (!keepCapture) surface.release(ended.pointerId);
  };
  /** Takes back what the press had put on the way. */
  const takeBack = (given: Pressed | Carried) => {
    if (given.phase === 'box') surface.handlers().onBox(null);
    if (given.phase === 'pull') surface.handlers().onDropPlug(null);
    if (given.phase === 'turn') given.turn!.cancel();
  };
  return {
    held: () => held,
    hold(next: Pressed | Carried) {
      held = next;
      changed();
    },
    phase,
    changed,
    end,
    takeBack,
    /** The pointer is lost: the press is over, and the view stays where the drag got it. */
    abandon() {
      const given = held;
      end();
      if (given) takeBack(given);
    },
    spent: (pointerId: number) => spent === pointerId,
    spend(pointerId: number) {
      spent = pointerId;
    },
    /** Forgets that this pointer was spent. Returns whether it was. */
    unspend(pointerId: number) {
      if (spent !== pointerId) return false;
      spent = null;
      return true;
    },
  };
}
export type PressHolder = ReturnType<typeof createPressHolder>;
